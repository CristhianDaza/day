// @vitest-environment jsdom
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { entry } from '../src/model';

const f = vi.hoisted(() => ({
  auth: { currentUser: null as { uid: string } | null },
  signOut: vi.fn(),
  onAuthStateChanged: vi.fn(),
  onSnapshot: vi.fn(),
  stop: vi.fn(),
  batchSet: vi.fn(),
  commit: vi.fn(),
  setDoc: vi.fn(),
  run: vi.fn(),
  get: vi.fn(),
  txSet: vi.fn(),
  txDelete: vi.fn(),
  deleteDoc: vi.fn(),
  initializeApp: vi.fn(() => ({})),
  setPersistence: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
}));
vi.mock('firebase/app', () => ({ initializeApp: f.initializeApp }));
vi.mock('firebase/auth', () => ({
  getAuth: () => f.auth,
  signOut: f.signOut,
  onAuthStateChanged: f.onAuthStateChanged,
  setPersistence: f.setPersistence,
  signInWithEmailAndPassword: f.signInWithEmailAndPassword,
  browserSessionPersistence: 'session',
  browserLocalPersistence: 'local',
}));
vi.mock('firebase/firestore', () => ({
  runTransaction: f.run,
  getFirestore: () => ({}),
  initializeFirestore: vi.fn(() => ({})),
  persistentLocalCache: vi.fn(() => ({})),
  persistentMultipleTabManager: vi.fn(() => ({})),
  collection: (_: unknown, ...parts: string[]) => parts.join('/'),
  doc: (base: string, id: string) => base + '/' + id,
  onSnapshot: f.onSnapshot,
  writeBatch: () => ({ set: f.batchSet, commit: f.commit }),
  setDoc: f.setDoc,
  deleteDoc: f.deleteDoc,
}));
const keys = [
  'VITE_OWNER_UID',
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
];
beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  f.auth.currentUser = null;
  f.onSnapshot.mockReturnValue(f.stop);
  f.get.mockResolvedValue({ exists: () => false });
  f.run.mockImplementation(async (_, cb) => cb({ get: f.get, set: f.txSet, delete: f.txDelete }));
  keys.forEach((k) => vi.stubEnv(k, ''));
});
afterEach(() => vi.unstubAllEnvs());
async function connect() {
  keys.forEach((k) => vi.stubEnv(k, 'fake-owner'));
  const records = await import('../src/services/records');
  const auth = async (uid: string | null) => {
    f.auth.currentUser = uid ? { uid } : null;
    await f.onAuthStateChanged.mock.calls[0][1](f.auth.currentUser);
  };
  return { records, auth };
}
it('crea, persiste, vuelve a cargar y elimina en demo local', async () => {
  const local = await import('../src/services/records');
  expect(local.demo).toBe(true);
  const x = entry('Nota', 'Demo');
  await local.save(x);
  vi.resetModules();
  const reloaded = await import('../src/services/records');
  expect(reloaded.items.value[0].id).toBe(x.id);
  await reloaded.save(reloaded.items.value[0], true);
  expect(reloaded.items.value.some((y) => y.id === x.id)).toBe(false);
  expect(f.initializeApp).not.toHaveBeenCalled();
});
it('no sobrescribe una demo local dañada', async () => {
  localStorage.setItem('daily.demo.v1', '{');
  const local = await import('../src/services/records');
  expect(local.state.value).toContain('No se pudo');
  expect(localStorage.getItem('daily.demo.v1')).toBe('{');
});
it('no inicia la demo si hay configuración parcial', async () => {
  vi.stubEnv('VITE_OWNER_UID', 'fake-owner');
  const local = await import('../src/services/records');
  expect(local.demo).toBe(false);
  expect(local.state.value).toContain('Falta configurar');
});
it('no inicia la demo en producción aunque no haya configuración', async () => {
  vi.stubEnv('DEV', false);
  const local = await import('../src/services/records');
  expect(local.demo).toBe(false);
  expect(local.items.value).toHaveLength(0);
});
it('rechaza el acceso y las escrituras de otra cuenta', async () => {
  const { records, auth } = await connect();
  await auth('other');
  expect(f.signOut).toHaveBeenCalledOnce();
  expect(f.onSnapshot).not.toHaveBeenCalled();
  await expect(records.save(entry('Nota'))).rejects.toThrow('Sin acceso');
  expect(f.setDoc).not.toHaveBeenCalled();
});
it('usa la ruta privada, conserva campos y deja de escuchar al cerrar sesión', async () => {
  const { records, auth } = await connect();
  await auth('fake-owner');
  const [path, options, success] = f.onSnapshot.mock.calls[0];
  expect(path).toBe('users/fake-owner/entries');
  expect(options.includeMetadataChanges).toBe(true);
  const x = entry('Tarea', 'Uno');
  const snap = { id: x.id, exists: () => true, data: () => x };
  f.get.mockResolvedValue(snap);
  success({ metadata: { fromCache: false }, docChanges: () => [{ type: 'added', doc: snap }] });
  expect(records.state.value).toBe('ready');
  await records.save(x);
  expect(f.txSet).toHaveBeenCalledWith(
    path + '/' + x.id,
    expect.objectContaining({ title: 'Uno' })
  );
  await records.save(x, true);
  expect(f.txDelete).toHaveBeenCalledWith(path + '/' + x.id);
  await auth(null);
  expect(f.stop).toHaveBeenCalledOnce();
  expect(records.state.value).toBe('login');
  expect(records.items.value).toHaveLength(0);
});
it('informa errores de acceso y de sincronización', async () => {
  const { records, auth } = await connect();
  await auth(null);
  f.signInWithEmailAndPassword.mockRejectedValueOnce(new Error());
  await records.login(' test@example.org ', 'test');
  expect(records.error.value).toContain('No se pudo iniciar');
  await auth('fake-owner');
  f.onSnapshot.mock.calls[0][3]();
  expect(records.state.value).toContain('No se pudo leer Firestore');
});
it('permite elegir la demo sin inicializar Firebase aunque exista configuración', async () => {
  vi.stubEnv('MODE', 'demo');
  keys.forEach((k) => vi.stubEnv(k, 'fake-owner'));
  const local = await import('../src/services/records');
  expect(local.demo).toBe(true);
  expect(f.initializeApp).not.toHaveBeenCalled();
  expect(local.items.value.length).toBeGreaterThan(0);
});

it('persiste el cierre y la siguiente tarea en un único lote de Firestore', async () => {
  const { records, auth } = await connect();
  await auth('fake-owner');
  const following = entry('Tarea', 'Continuación', '2026-12-16');
  const done = { ...entry('Tarea', 'Repetir', '2026-12-15'), done: true, nextTask: following.id };
  await records.save(done, false, following);
  expect(f.batchSet).toHaveBeenCalledTimes(2);
  expect(f.batchSet).toHaveBeenCalledWith('users/fake-owner/entries/' + following.id, following);
  expect(f.commit).toHaveBeenCalledOnce();
  expect(f.setDoc).not.toHaveBeenCalled();
});
it('en demo persiste las dos ocurrencias o ninguna si se agota el espacio', async () => {
  const records = await import('../src/services/records');
  const previous = records.items.value;
  const following = entry('Tarea', 'Mañana', '2026-12-16');
  const done = { ...entry('Tarea', 'Hoy', '2026-12-15'), done: true, nextTask: following.id };
  const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw new Error('quota');
  });
  try {
    await expect(records.save(done, false, following)).rejects.toThrow('quota');
    expect(records.items.value).toBe(previous);
    await records.save(done, false, following);
    expect(
      JSON.parse(localStorage.getItem('daily.demo.v1')!)
        .slice(0, 2)
        .map((x: { id: string }) => x.id)
    ).toEqual([done.id, following.id]);
  } finally {
    storage.mockRestore();
  }
});

it('confirma la escritura local sin afirmar que ya se sincronizó', async () => {
  localStorage.setItem('daily.offline.fake-owner.fake-owner', '1');
  const { records, auth } = await connect();
  await auth('fake-owner');
  const snapshot = f.onSnapshot.mock.calls[0][2];
  snapshot({ metadata: { fromCache: true }, docChanges: () => [] });
  const x = entry('Nota', 'Sin red');
  await records.save(x);
  expect(records.items.value[0].title).toBe('Sin red');
  expect(records.activityLog.events.value).toHaveLength(0);
  expect(records.unsynced.value).toBe(true);
  await expect(records.logout()).rejects.toThrow('pendiente');
  snapshot({ metadata: { fromCache: false }, docChanges: () => [] });
  await new Promise((r) => setTimeout(r, 0));
  expect(f.txSet).toHaveBeenCalledOnce();
  expect(records.activityLog.events.value[0].origin).toBe('sincronización');
  expect(records.unsynced.value).toBe(false);
});
it('crea una serie en un único lote de Firestore', async () => {
  const { records, auth } = await connect();
  await auth('fake-owner');
  await records.save(entry('Reunión', 'Inicial'), false, [
    entry('Reunión', 'Dos'),
    entry('Reunión', 'Tres'),
  ]);
  expect(f.batchSet).toHaveBeenCalledTimes(3);
  expect(f.commit).toHaveBeenCalledOnce();
});

it('conserva el contenido para recuperar si el servidor rechaza una escritura local', async () => {
  localStorage.setItem('daily.offline.fake-owner.fake-owner', '1');
  const { records, auth } = await connect();
  await auth('fake-owner');
  const snapshot = f.onSnapshot.mock.calls[0][2];
  snapshot({ metadata: { fromCache: true }, docChanges: () => [] });
  const note = entry('Nota', 'Reintentar', '', '', '', 'Cambio local');
  await records.save(note);
  f.run.mockRejectedValueOnce(new Error('denied'));
  snapshot({ metadata: { fromCache: false }, docChanges: () => [] });
  await new Promise((r) => setTimeout(r, 0));
  expect(records.unsynced.value).toBe(true);
  expect(records.items.value[0].details).toBe(note.details);
  expect(records.syncFailure.value).toContain('cambios locales');
  await records.flush();
  expect(records.unsynced.value).toBe(false);
});

it('solo recuerda la sesión de Firebase con consentimiento del usuario', async () => {
  const { records } = await connect();
  await records.login('correo@example.com', 'demo');
  expect(f.setPersistence).toHaveBeenLastCalledWith(f.auth, 'session');
  await records.login('correo@example.com', 'demo', true);
  expect(f.setPersistence).toHaveBeenLastCalledWith(f.auth, 'local');
});

it('detecta una edición concurrente y vuelve a comprobar al resolver el conflicto', async () => {
  const { records, auth } = await connect();
  await auth('fake-owner');
  const old = entry('Nota', 'Inicial'),
    remote = { ...old, title: 'Remota', updated: old.updated + 10 };
  const snapshot = f.onSnapshot.mock.calls[0][2];
  snapshot({
    metadata: { fromCache: false },
    docChanges: () => [{ type: 'added', doc: { id: old.id, data: () => old } }],
  });
  f.get.mockResolvedValue({ exists: () => true, id: old.id, data: () => remote });
  await expect(records.save({ ...old, title: 'Mi edición' })).rejects.toThrow('cambió');
  expect(f.txSet).not.toHaveBeenCalled();
  expect(records.conflicts.value[0].remote?.title).toBe('Remota');
  await records.resolveConflict(records.conflicts.value[0], true);
  expect(f.txSet).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ title: 'Mi edición' })
  );
  expect(records.conflicts.value).toHaveLength(0);
});
it('evita reprocesar los datos cuando solo cambia la información de sincronización', async () => {
  const { records, auth } = await connect();
  await auth('fake-owner');
  const x = entry('Tarea', 'Uno'),
    y = entry('Tarea', 'Dos');
  const snapshot = f.onSnapshot.mock.calls[0][2];
  snapshot({
    metadata: { fromCache: true },
    docChanges: () => [x, y].map((t) => ({ type: 'added', doc: { id: t.id, data: () => t } })),
  });
  const rows = records.items.value;
  snapshot({ metadata: { fromCache: false }, docChanges: () => [] });
  expect(records.items.value).toBe(rows);
  expect(records.cached.value).toBe(false);
  snapshot({
    metadata: { fromCache: false },
    docChanges: () => [
      { type: 'modified', doc: { id: y.id, data: () => ({ ...y, title: 'Editado' }) } },
    ],
  });
  expect(records.items.value[0]).toBe(rows[0]);
  expect(records.items.value[1].title).toBe('Editado');
});

it('reconoce el mismo cambio enviado por otra pestaña aunque Firestore reordene los campos', async () => {
  localStorage.setItem('daily.offline.fake-owner.fake-owner', '1');
  const { records, auth } = await connect();
  await auth('fake-owner');
  const snapshot = f.onSnapshot.mock.calls[0][2];
  snapshot({ metadata: { fromCache: true }, docChanges: () => [] });
  await records.save(entry('Nota', 'Sin conexión'));
  const queued = records.items.value[0];
  const reordered = Object.fromEntries(Object.entries(queued).reverse());
  f.get.mockResolvedValue({ exists: () => true, id: queued.id, data: () => reordered });
  snapshot({ metadata: { fromCache: false }, docChanges: () => [] });
  await vi.waitFor(() => expect(records.unsynced.value).toBe(false));
  expect(records.conflicts.value).toHaveLength(0);
  expect(f.txSet).not.toHaveBeenCalled();
  expect(records.items.value[0]).toEqual(queued);
});

it('comprueba la versión de una creación automática antes de escribir en Firebase', async () => {
  const { records, auth } = await connect();
  await auth('fake-owner');
  const task = {
    ...entry('Tarea', 'Seguimiento', '2026-12-15'),
    id: 'auto_' + crypto.randomUUID(),
  };
  await records.save(task);
  expect(f.get).toHaveBeenCalledTimes(1);
  expect(f.txSet).toHaveBeenCalledTimes(1);
  expect(f.setDoc).not.toHaveBeenCalled();
  f.get.mockResolvedValueOnce({
    exists: () => true,
    data: () => ({ ...task, title: 'Otra versión' }),
  });
  await expect(records.save(task)).rejects.toThrow('cambió');
  expect(f.txSet).toHaveBeenCalledTimes(1);
});

it('valida todo el lote antes de escribir en Firestore y exige datos sincronizados', async () => {
  const { records, auth } = await connect();
  await auth('fake-owner');
  const ideas = ['A', 'B'].map((title) => ({ ...entry('Nota', title), inbox: true }));
  const changes = ideas.map((x) => ({
    record: { ...x, inbox: false, updated: x.updated + 1 },
    expected: x.updated,
    remove: false,
    extra: [],
  }));
  const snapshot = (x: (typeof ideas)[number]) => ({ id: x.id, exists: () => true, data: () => x });
  records.cached.value = true;
  await expect(records.commitRecords(changes)).rejects.toThrow('Sincroniza');
  expect(f.run).not.toHaveBeenCalled();
  records.cached.value = false;
  f.get
    .mockResolvedValueOnce(snapshot(ideas[0]))
    .mockResolvedValueOnce(snapshot({ ...ideas[1], updated: ideas[1].updated + 1 }));
  await expect(records.commitRecords(changes)).rejects.toThrow('cambió');
  expect(f.txSet).not.toHaveBeenCalled();
  expect(records.unsynced.value).toBe(false);
  f.get.mockResolvedValueOnce(snapshot(ideas[0])).mockResolvedValueOnce(snapshot(ideas[1]));
  await records.commitRecords(changes);
  expect(f.run).toHaveBeenCalledTimes(2);
  expect(f.txSet).toHaveBeenCalledTimes(2);
  expect(f.txDelete).not.toHaveBeenCalled();
  expect(records.unsynced.value).toBe(false);
});

it('usa la versión realmente leída en Firestore, valida de nuevo al deshacer y limpia la sesión', async () => {
  const { records, auth } = await connect();
  await auth('fake-owner');
  const { undoPlan } = await import('../src/activity');
  const old = entry('Nota', 'Inicial');
  const snapshot = (x: typeof old) => ({ id: x.id, exists: () => true, data: () => x });
  f.onSnapshot.mock.calls[0][2]({
    metadata: { fromCache: false },
    docChanges: () => [{ type: 'added', doc: snapshot(old) }],
  });
  const server = { ...old, title: 'Versión del servidor' };
  f.get.mockResolvedValueOnce(snapshot(server));
  await records.save({ ...old, title: 'Edición' });
  const [event] = records.activityLog.events.value;
  expect(event.rows[0].before).toEqual(server);
  const after = event.rows[0].after;
  const changes = undoPlan(event, new Map([[after.id, after]]));
  f.get.mockResolvedValueOnce(snapshot({ ...after, title: 'Cambio posterior' }));
  await expect(records.commitRecords(changes, 'deshacer')).rejects.toThrow('cambió');
  expect(records.activityLog.events.value).toHaveLength(1);
  expect(f.txSet).toHaveBeenCalledOnce();
  f.get.mockResolvedValueOnce(snapshot(after));
  await records.commitRecords(changes, 'deshacer');
  expect(records.activityLog.events.value[0].origin).toBe('deshacer');
  expect(f.txSet.mock.calls[1][1].title).toBe(server.title);
  await records.logout();
  expect(records.activityLog.events.value).toEqual([]);
  expect(sessionStorage.length).toBe(0);
});
it('mantiene el guardado cuando falla el almacenamiento del historial', async () => {
  const records = await import('../src/services/records');
  const x = entry('Nota', 'Guardada');
  const original = Storage.prototype.setItem;
  const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    key,
    value
  ) {
    if (key.startsWith('daily.activity.')) throw Error('quota');
    return original.call(this, key, value);
  });
  try {
    await records.save(x);
    expect(records.items.value[0].id).toBe(x.id);
    expect(records.activityLog.events.value[0].rows[0].after.id).toBe(x.id);
    expect(records.activityLog.warning.value).toContain('recargar');
  } finally {
    spy.mockRestore();
  }
});
it('limita el historial, conserva versiones independientes y descarta eventos inválidos de la sesión', async () => {
  const { createActivityLog } = await import('../src/services/activityLog');
  const log = createActivityLog('test-log');
  for (let i = 0; i < 104; i++) {
    const record = entry('Nota', 'Nota ' + i);
    log.record([{ record, remove: false, extra: [], expected: null }], [null], 'registro');
    record.title = 'Otro título';
  }
  expect(log.events.value).toHaveLength(100);
  expect(log.events.value[0].rows[0].after.title).toBe('Nota 103');
  const saved = JSON.parse(sessionStorage.getItem('test-log')!);
  saved[1].rows[0].after.id = '../ruta';
  sessionStorage.setItem('test-log', JSON.stringify(saved));
  const reloaded = createActivityLog('test-log');
  reloaded.load();
  expect(reloaded.events.value).toHaveLength(99);
  expect(reloaded.warning.value).toContain('dañadas');
});
