import { ref } from 'vue';
import { seed, type Entry } from '../model';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  browserSessionPersistence,
  setPersistence,
} from 'firebase/auth';
import {
  getFirestore,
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
export const items = ref<Entry[]>([]),
  state = ref('Cargando…'),
  error = ref('');
const key = 'daily.demo.v1';
const app = !demo && owner && Object.values(config).every(Boolean) ? initializeApp(config) : null;
const auth = app ? getAuth(app) : null;
const records = app ? collection(getFirestore(app), 'users', owner, 'entries') : null;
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
    if (!user) {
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
        items.value = s.docs.map((d) => ({ ...d.data(), id: d.id }) as Entry);
        state.value = 'ready';
      },
      () => {
        items.value = [];
        state.value = 'No se pudo leer Firestore. Verifica el UID y las reglas.';
      }
    );
  });
} else state.value = 'Falta configurar Firebase y el UID del propietario.';
export async function login(email: string, password: string) {
  if (!auth) return;
  error.value = '';
  try {
    await setPersistence(auth, browserSessionPersistence);
    await signInWithEmailAndPassword(auth, email.trim(), password);
  } catch {
    error.value = 'No se pudo iniciar sesión. Revisa tus datos y la conexión.';
  }
}
export async function logout() {
  if (auth) {
    error.value = '';
    await signOut(auth);
  }
}
export async function save(item: Entry, remove = false, occurrence?: Entry) {
  const data = { ...item, updated: Date.now() };
  if (demo) {
    const next = items.value.filter((x) => x.id !== item.id);
    if (occurrence) next.unshift(occurrence);
    if (!remove) next.unshift(data);
    localStorage.setItem(key, JSON.stringify(next));
    items.value = next;
  } else if (records && auth?.currentUser?.uid === owner) {
    const target = doc(records, item.id);
    if (occurrence) {
      const batch = writeBatch(records.firestore);
      batch.set(target, data, { merge: true });
      batch.set(doc(records, occurrence.id), occurrence);
      await batch.commit();
    } else await (remove ? deleteDoc(target) : setDoc(target, data, { merge: true }));
  } else throw Error('Sin acceso');
}
