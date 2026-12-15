import { ref, computed } from 'vue';
import { seed, type Entry } from '../model';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  browserSessionPersistence,
  browserLocalPersistence,
  setPersistence,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  terminate,
  clearIndexedDbPersistence,
  collection,
  onSnapshot,
  setDoc,
  deleteDoc,
  doc,
  writeBatch,
} from 'firebase/firestore';
const env = import.meta.env;
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  appId: env.VITE_FIREBASE_APP_ID,
};
const owner = env.VITE_OWNER_UID;
export const demo =
  import.meta.env.DEV &&
  (import.meta.env.MODE === 'demo' || (!owner && !Object.values(config).some(Boolean)));
export const cached = ref(false);
const waiting = ref(0);
const hasPending = ref(false);
export const unsynced = computed(() => hasPending.value || waiting.value > 0);
export const syncFailure = ref('');
export const failed = ref<Entry[]>([]);
const acknowledgements = new Map<string, () => void>();
export const offlineKey = 'daily.offline.' + config.projectId + '.' + owner;
export const draftKey = demo ? 'daily.draft.demo' : 'daily.draft.' + config.projectId + '.' + owner;
export function offlineEnabled() {
  try {
    return !demo && localStorage.getItem(offlineKey) === '1';
  } catch {
    return false;
  }
}
export const items = ref<Entry[]>([]),
  state = ref('Cargando…'),
  error = ref('');
const key = 'daily.demo.v1';
const app = !demo && owner && Object.values(config).every(Boolean) ? initializeApp(config) : null;
const auth = app ? getAuth(app) : null;
const persistent = offlineEnabled();
const db = app
  ? persistent
    ? initializeFirestore(app, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      })
    : getFirestore(app)
  : null;
const records = db ? collection(db, 'users', owner, 'entries') : null;
export async function changeOffline(enabled: boolean) {
  if (unsynced.value) throw Error('Todavía hay cambios por sincronizar.');
  if (!enabled && db) {
    stop();
    await terminate(db);
    try {
      await clearIndexedDbPersistence(db);
    } catch {
      state.value =
        'Cierra las demás pestañas de Daily y vuelve a cargar para borrar la caché de Firestore.';
      throw Error('No se pudo vaciar la caché.');
    }
  }
  if (enabled) localStorage.setItem(offlineKey, '1');
  else localStorage.removeItem(offlineKey);
  location.reload();
}

let stop = () => {};
if (demo) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') ?? seed();
    if (!Array.isArray(saved)) throw Error('Formato no válido');
    items.value = saved;
    state.value = 'ready';
  } catch {
    state.value = 'No se pudo abrir la demo local.';
  }
} else if (auth && records) {
  onAuthStateChanged(auth, (user) => {
    stop();
    items.value = [];
    hasPending.value = false;
    if (!user) {
      failed.value = [];
      syncFailure.value = '';
      state.value = 'login';
      return;
    }
    if (user.uid !== owner) {
      state.value = 'login';
      error.value = 'Acceso denegado.';
      void signOut(auth);
      return;
    }
    state.value = 'Sincronizando…';
    stop = onSnapshot(
      records,
      { includeMetadataChanges: true },
      (s) => {
        cached.value = s.metadata.fromCache;
        hasPending.value = !!s.metadata.hasPendingWrites;
        items.value = s.docs.map((d) => ({ ...d.data(), id: d.id }) as Entry);
        if (!navigator.onLine || cached.value) {
          for (const item of items.value) acknowledgements.get(item.id + '-' + item.updated)?.();
        }
        state.value = 'ready';
      },
      () => {
        items.value = [];
        state.value = 'No se pudo leer Firestore. Verifica el UID y las reglas.';
      }
    );
  });
} else state.value = 'Falta configurar Firebase y el UID del propietario.';
export async function login(email: string, password: string, trusted = false) {
  if (!auth) return;
  error.value = '';
  try {
    await setPersistence(auth, trusted ? browserLocalPersistence : browserSessionPersistence);
    await signInWithEmailAndPassword(auth, email.trim(), password);
  } catch {
    error.value = 'No se pudo iniciar sesión. Revisa tus datos y la conexión.';
  }
}
export async function logout() {
  if (auth) {
    error.value = '';
    if (unsynced.value) throw Error('Sincronización pendiente');
    await signOut(auth);
    try {
      for (const key of Object.keys(sessionStorage))
        if (key.startsWith(draftKey + '.')) sessionStorage.removeItem(key);
    } catch {}
    if (offlineEnabled()) await changeOffline(false);
  }
}
export async function save(item: Entry, remove = false, occurrence?: Entry | Entry[]) {
  const data = { ...item, updated: Date.now() };
  const extra = occurrence ? (Array.isArray(occurrence) ? occurrence : [occurrence]) : [];
  if (demo) {
    const next = items.value.filter((x) => x.id !== item.id);
    next.unshift(...extra);
    if (!remove) next.unshift(data);
    localStorage.setItem(key, JSON.stringify(next));
    items.value = next;
  } else if (records && auth?.currentUser?.uid === owner) {
    const target = doc(records, item.id);
    let write: Promise<void>;
    if (extra.length) {
      const batch = writeBatch(records.firestore);
      batch.set(target, data, { merge: true });
      for (const next of extra) batch.set(doc(records, next.id), next);
      write = batch.commit();
    } else write = remove ? deleteDoc(target) : setDoc(target, data, { merge: true });
    if (!persistent || remove) return write;
    // Resolve locally only after Firestore has emitted this write into the persistent cache.
    const id = item.id + '-' + data.updated;
    let local = false;
    const applied = new Promise<void>((resolve) =>
      acknowledgements.set(id, () => {
        local = true;
        resolve();
      })
    );
    waiting.value++;
    const committed = write
      .catch((e) => {
        if (!local) throw e;
        syncFailure.value =
          'No se pudo sincronizar «' + item.title + '». Revisa el registro y tus permisos.';
        const retry = { ...item };
        if (extra.length && retry.seriesId === item.id) delete retry.seriesId;
        if (extra.length && retry.nextTask === extra[0].id) delete retry.nextTask;
        failed.value = [...failed.value.filter((x) => x.id !== item.id), retry];
      })
      .finally(() => {
        waiting.value--;
        acknowledgements.delete(id);
      });
    await Promise.race([applied, committed]);
    acknowledgements.delete(id);
  } else throw Error('Sin acceso');
}
