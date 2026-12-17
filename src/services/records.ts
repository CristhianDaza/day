import { ref, computed } from 'vue';
import { createActivityLog, type Origin } from './activityLog';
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
  VersionConflict,
  validateVersion,
  nextStamp,
  sameRecord,
  projectChanges,
  type Conflict,
  type Mutation,
} from './sync';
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
export const cached = ref(false),
  syncFailure = ref(''),
  failed = ref<Entry[]>([]),
  conflicts = ref<Conflict[]>([]);
const waiting = ref(0),
  hasPending = ref(false),
  queue = ref<Mutation[]>([]);
export const unsynced = computed(
  () => hasPending.value || waiting.value > 0 || !!queue.value.length
);
export const offlineKey = 'daily.offline.' + config.projectId + '.' + owner;
export const draftKey = demo ? 'daily.draft.demo' : 'daily.draft.' + config.projectId + '.' + owner;
export const activityLog = createActivityLog('daily.activity.v1.' + draftKey);
const outbox = offlineKey + '.changes.';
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
let db: ReturnType<typeof import('./database').database> | undefined;
let remote = new Map<string, Entry>();
let stop = () => {};
let flushing = false;
let generation = 0;
const authorized = () => !!auth?.currentUser && auth.currentUser.uid === owner;
function render() {
  items.value = projectChanges(remote, queue.value);
}
function loadQueue() {
  if (!persistent) return;
  queue.value = Object.keys(localStorage)
    .filter((k) => k.startsWith(outbox))
    .map((k) => JSON.parse(localStorage.getItem(k)!));
}
function enqueue(change: Mutation) {
  const existing = queue.value.find((x) => x.record.id === change.record.id);
  if (existing) {
    if (flushing || (change.extra.length && existing.extra.length))
      throw Error('Sincroniza primero');
    change.expected = existing.expected;
    if (!change.extra.length) change.extra = existing.extra;
  }
  localStorage.setItem(outbox + change.record.id, JSON.stringify(change));
  loadQueue();
  render();
}
function dequeue(change: Mutation) {
  const key = outbox + change.record.id;
  const stored = localStorage.getItem(key);
  if (stored && sameRecord(JSON.parse(stored).record, change.record)) localStorage.removeItem(key);
  loadQueue();
  render();
}
function reportConflict(change: Mutation, remote: Entry | null) {
  conflicts.value = [
    ...conflicts.value.filter((c) => c.change.record.id !== change.record.id),
    { change, remote },
  ];
}
export async function flush() {
  if (flushing || !authorized() || !db || !navigator.onLine || cached.value || !queue.value.length)
    return;
  flushing = true;
  const epoch = generation;
  try {
    for (const change of [...queue.value]) {
      if (!authorized() || epoch !== generation) return;
      if (conflicts.value.some((c) => c.change.record.id === change.record.id)) continue;
      try {
        await writeCommitted([change], 'sincronización');
        if (epoch !== generation) return;
        // The listener can deliver the committed snapshot just after the transaction resolves.
        const previous = remote.get(change.record.id);
        if ((previous?.updated ?? null) === change.expected)
          remote.set(change.record.id, change.record);
        for (const x of change.extra) if (!remote.has(x.id)) remote.set(x.id, x);
        dequeue(change);
      } catch (e) {
        if (e instanceof VersionConflict) {
          // A second tab may have committed this exact queued change.
          if (sameRecord(e.remote, change.record)) {
            remote.set(change.record.id, change.record);
            dequeue(change);
          } else reportConflict(change, e.remote);
        } else {
          syncFailure.value =
            'Hay cambios locales por enviar. Comprueba tu conexión y vuelve a intentar.';
          return;
        }
      }
    }
    syncFailure.value = '';
  } finally {
    flushing = false;
  }
}
export async function resolveConflict(conflict: Conflict, useLocal: boolean) {
  const { change, remote: latest } = conflict;
  if (useLocal) {
    if (!latest || change.remove || (!demo && (!db || !authorized() || !navigator.onLine)))
      throw Error('No se puede reemplazar');
    const record = { ...change.record, updated: nextStamp(latest.updated) };
    try {
      const changes = [{ ...change, record, expected: latest.updated }];
      await writeCommitted(changes, 'conflicto');
    } catch (e) {
      if (e instanceof VersionConflict) reportConflict(change, e.remote);
      throw e;
    }
  }
  if (queue.value.some((x) => x.record.id === change.record.id)) dequeue(change);
  conflicts.value = conflicts.value.filter((c) => c.change.record.id !== change.record.id);
}
export async function changeOffline(enabled: boolean) {
  if (unsynced.value || conflicts.value.length) throw Error('Todavía hay cambios por sincronizar.');
  if (!enabled && db) {
    stop();
    try {
      await db.clear();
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
if (demo) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') ?? seed();
    if (!Array.isArray(saved)) state.value = 'No se pudo abrir la demo local.';
    else {
      items.value = saved;
      activityLog.load();
      activityLog.prune(new Map(items.value.map((item) => [item.id, item])));
      state.value = 'ready';
    }
  } catch {
    state.value = 'No se pudo abrir la demo local.';
  }
} else if (auth && app) {
  onAuthStateChanged(auth, async (user) => {
    const epoch = ++generation;
    stop();
    items.value = [];
    remote = new Map();
    hasPending.value = false;
    queue.value = [];
    conflicts.value = [];
    if (!user || user.uid !== owner) activityLog.clear();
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
    activityLog.load();
    state.value = 'Sincronizando…';
    try {
      const { database } = await import('./database');
      if (epoch !== generation) return;
      db ??= database(app, owner, persistent);
      loadQueue();
      stop = db.listen(
        (rows, fromCache, pending, changed) => {
          if (epoch !== generation) return;
          cached.value = fromCache;
          hasPending.value = pending;
          if (!fromCache && !pending) activityLog.prune(rows);
          remote = rows;
          if (changed) render();
          state.value = 'ready';
          void flush();
        },
        () => {
          items.value = [];
          state.value = 'No se pudo leer Firestore. Verifica el UID y las reglas.';
        }
      );
    } catch {
      state.value = 'No se pudo iniciar Firestore. Recarga Daily y revisa el almacenamiento local.';
    }
  });
  if (persistent) {
    window.addEventListener('online', flush);
    window.addEventListener('storage', (event) => {
      if (!authorized() || !event.key?.startsWith(outbox)) return;
      loadQueue();
      render();
      void flush();
    });
  }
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
export async function identity() {
  if (!authorized()) throw Error('Inicia sesión con tu cuenta de Daily.');
  return auth!.currentUser!.getIdToken();
}
export async function logout() {
  if (!auth) return;
  error.value = '';
  if (unsynced.value || conflicts.value.length) throw Error('Sincronización pendiente');
  await signOut(auth);
  activityLog.clear();
  try {
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith(draftKey + '.')) sessionStorage.removeItem(key);
  } catch {}
  if (offlineEnabled()) await changeOffline(false);
}
function demoWrite(changes: Mutation[]) {
  const saved: Entry[] = JSON.parse(localStorage.getItem(key) ?? 'null') ?? items.value;
  const current = new Map(saved.map((x) => [x.id, x]));
  for (const change of changes) validateVersion(change, current.get(change.record.id) ?? null);
  const changed = new Set(changes.map((x) => x.record.id));
  const next = [
    ...changes.flatMap((x) => (x.remove ? [] : [x.record, ...x.extra])),
    ...saved.filter((x) => !changed.has(x.id)),
  ];
  localStorage.setItem(key, JSON.stringify(next));
  items.value = next;
  return changes.map((c) => current.get(c.record.id) ?? null);
}
async function writeCommitted(changes: Mutation[], origin: Origin) {
  const epoch = generation;
  const previous = demo ? demoWrite(changes) : await db!.commit(changes);
  if (epoch === generation) activityLog.record(changes, previous, origin);
}
export async function commitRecords(changes: Mutation[], origin: Origin = 'registro') {
  if (
    !changes.length ||
    unsynced.value ||
    conflicts.value.length ||
    (!demo && (cached.value || !navigator.onLine))
  )
    throw Error('Sincroniza antes de aplicar los cambios.');
  if (demo) return writeCommitted(changes, origin);
  if (!db || !authorized()) throw Error('Sin acceso');
  waiting.value++;
  try {
    await writeCommitted(changes, origin);
  } finally {
    waiting.value--;
  }
}
export async function save(item: Entry, remove = false, occurrence?: Entry | Entry[]) {
  const current = items.value.find((x) => x.id === item.id);
  const expected = current || remove ? item.updated : null;
  const change: Mutation = {
    record: { ...item, updated: nextStamp(item.updated) },
    expected,
    remove,
    extra: occurrence ? (Array.isArray(occurrence) ? occurrence : [occurrence]) : [],
  };
  async function persistChange() {
    if (demo) return writeCommitted([change], 'registro');
    if (!db || !authorized()) throw Error('Sin acceso');
    if (
      conflicts.value.some((c) => c.change.record.id === item.id) ||
      queue.value.some((x) => x.extra.some((y) => y.id === item.id))
    )
      throw Error('Conflicto pendiente');
    if (
      persistent &&
      (!navigator.onLine || cached.value || queue.value.some((c) => c.record.id === item.id))
    ) {
      if (remove) throw Error('La eliminación definitiva requiere conexión');
      enqueue(change);
      void flush();
      return;
    }
    waiting.value++;
    try {
      // A reserved automation ID can be retried after a reload. Check for an existing task first.
      if (expected === null && !remove && !item.id.startsWith('auto_')) {
        const epoch = generation;
        await db.create(change);
        if (epoch === generation) activityLog.record([change], [null], 'registro');
      } else await writeCommitted([change], 'registro');
    } catch (e) {
      if (
        persistent &&
        !remove &&
        (!navigator.onLine || cached.value) &&
        !(e instanceof VersionConflict)
      ) {
        enqueue(change);
        return;
      }
      throw e;
    } finally {
      waiting.value--;
    }
  }
  try {
    await persistChange();
  } catch (e) {
    if (e instanceof VersionConflict) {
      if (demo) items.value = JSON.parse(localStorage.getItem(key) ?? '[]');
      reportConflict(change, e.remote);
    }
    throw e;
  }
}
