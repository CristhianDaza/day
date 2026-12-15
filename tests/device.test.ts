// @vitest-environment jsdom
import { it, expect, vi, afterEach, beforeEach } from 'vitest';
vi.mock('../src/services/records', () => ({ draftKey: 'test.device' }));
beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it('solo informa una actualización si hay una versión previa en uso', async () => {
  const { monitorVersion, updateReady } = await import('../src/services/install');
  const worker = { controller: null as object | null };
  vi.stubGlobal('navigator', { serviceWorker: worker });
  const registration = Object.assign(new EventTarget(), {
    waiting: {},
    installing: Object.assign(new EventTarget(), { state: 'installed' }),
  });
  monitorVersion(registration as unknown as ServiceWorkerRegistration);
  expect(updateReady.value).toBe(false);
  worker.controller = {};
  registration.dispatchEvent(new Event('updatefound'));
  registration.installing.dispatchEvent(new Event('statechange'));
  expect(updateReady.value).toBe(true);
});
it('respeta la decisión de no dar permiso para notificaciones', async () => {
  vi.stubGlobal('Notification', { requestPermission: async () => 'denied', permission: 'denied' });
  const service = await import('../src/services/notifications');
  await service.changeNotifications();
  expect(service.enabled.value).toBe(false);
  expect(service.notificationError.value).toContain('permiso');
});
it('muestra cada aviso una sola vez, con consentimiento y sin contenido de la tarea', async () => {
  const showNotification = vi.fn();
  vi.stubGlobal('Notification', {
    requestPermission: async () => 'granted',
    permission: 'granted',
  });
  vi.stubGlobal('navigator', {
    serviceWorker: { getRegistration: async () => ({ showNotification }) },
  });
  const service = await import('../src/services/notifications');
  const send = () => service.notifyDevice('task-1', 'Tienes una tarea por revisar.');
  await send();
  expect(showNotification).not.toHaveBeenCalled();
  await service.changeNotifications();
  await send();
  await send();
  expect(showNotification).toHaveBeenCalledExactlyOnceWith(
    'Daily',
    expect.objectContaining({ tag: 'task-1', body: 'Tienes una tarea por revisar.' })
  );
  await service.changeNotifications();
  await service.notifyDevice('task-2', 'Aviso');
  expect(showNotification).toHaveBeenCalledTimes(1);
});

it('conserva la invitación de instalación previa al inicio de sesión sin precargar la app', async () => {
  const register = vi.fn();
  vi.stubGlobal('navigator', { serviceWorker: { register } });
  vi.stubEnv('PROD', true);
  try {
    const service = await import('../src/services/install');
    service.listenForInstall();
    const prompt = vi.fn();
    window.dispatchEvent(
      Object.assign(new Event('beforeinstallprompt'), {
        prompt,
        userChoice: Promise.resolve({ outcome: 'accepted' }),
      })
    );
    expect(register).not.toHaveBeenCalled();
    await service.install();
    expect(prompt).toHaveBeenCalledOnce();
    expect(service.invitation.value).toBeUndefined();
  } finally {
    vi.unstubAllEnvs();
  }
});
