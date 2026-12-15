// @vitest-environment jsdom
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { entry } from '../src/model';

const f = vi.hoisted(() => ({
  auth: { currentUser: null as { uid: string } | null },
  signOut: vi.fn(),
  onAuthStateChanged: vi.fn(),
  onSnapshot: vi.fn(),
  stop: vi.fn(),
  setDoc: vi.fn(),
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
}));
vi.mock('firebase/firestore', () => ({
  getFirestore: () => ({}),
  collection: (_: unknown, ...parts: string[]) => parts.join('/'),
  doc: (base: string, id: string) => base + '/' + id,
  onSnapshot: f.onSnapshot,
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
  f.auth.currentUser = null;
  f.onSnapshot.mockReturnValue(f.stop);
  keys.forEach((k) => vi.stubEnv(k, ''));
});
afterEach(() => vi.unstubAllEnvs());
async function connect() {
  keys.forEach((k) => vi.stubEnv(k, 'fake-owner'));
  const records = await import('../src/services/records');
  const auth = (uid: string | null) => {
    f.auth.currentUser = uid ? { uid } : null;
    f.onAuthStateChanged.mock.calls[0][1](f.auth.currentUser);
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
  await reloaded.save(x, true);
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
  auth('other');
  expect(f.signOut).toHaveBeenCalledOnce();
  expect(f.onSnapshot).not.toHaveBeenCalled();
  await expect(records.save(entry('Nota'))).rejects.toThrow('Sin acceso');
  expect(f.setDoc).not.toHaveBeenCalled();
});
it('usa la ruta privada, conserva campos y deja de escuchar al cerrar sesión', async () => {
  const { records, auth } = await connect();
  auth('fake-owner');
  const [path, options, success] = f.onSnapshot.mock.calls[0];
  expect(path).toBe('users/fake-owner/entries');
  expect(options.includeMetadataChanges).toBe(true);
  const x = entry('Tarea', 'Uno');
  success({ metadata: { fromCache: false }, docs: [{ id: x.id, data: () => x }] });
  expect(records.state.value).toBe('ready');
  await records.save(x);
  expect(f.setDoc).toHaveBeenCalledWith(
    path + '/' + x.id,
    expect.objectContaining({ title: 'Uno' }),
    { merge: true }
  );
  await records.save(x, true);
  expect(f.deleteDoc).toHaveBeenCalledWith(path + '/' + x.id);
  auth(null);
  expect(f.stop).toHaveBeenCalledOnce();
  expect(records.state.value).toBe('login');
  expect(records.items.value).toHaveLength(0);
});
it('informa errores de acceso y de sincronización', async () => {
  const { records, auth } = await connect();
  auth(null);
  f.signInWithEmailAndPassword.mockRejectedValueOnce(new Error());
  await records.login(' test@example.org ', 'test');
  expect(records.error.value).toContain('No se pudo iniciar');
  auth('fake-owner');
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
