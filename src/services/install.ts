import { ref, shallowRef } from 'vue';
interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
export const invitation = shallowRef<InstallEvent>();
export const installed = ref(window.matchMedia?.('(display-mode: standalone)').matches ?? false);
export const workerStatus = ref('');
export const updateReady = ref(false);
export function monitorVersion(registration: ServiceWorkerRegistration) {
  const check = () => {
    if (registration.waiting && navigator.serviceWorker.controller) updateReady.value = true;
  };
  check();
  const observe = () => {
    const installing = registration.installing;
    installing?.addEventListener('statechange', () => {
      if (installing.state === 'installed') check();
    });
  };
  observe();
  registration.addEventListener('updatefound', observe);
  let last = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - last >= 15 * 60 * 1000) {
      last = Date.now();
      void registration.update().catch(() => {});
    }
  });
}
export function listenForInstall() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    invitation.value = event as InstallEvent;
  });
  window.addEventListener('appinstalled', () => {
    installed.value = true;
    invitation.value = undefined;
  });
}
export function enableInstall() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker
    .register('/sw.js')
    .then(async (registration) => {
      monitorVersion(registration);
      await navigator.serviceWorker.ready;
      workerStatus.value = 'Aplicación disponible sin conexión.';
    })
    .catch(() => {
      workerStatus.value = 'No se pudo preparar el inicio sin conexión.';
    });
}
export async function install() {
  const prompt = invitation.value;
  if (!prompt) return;
  invitation.value = undefined;
  try {
    await prompt.prompt();
    await prompt.userChoice;
  } catch {
    workerStatus.value = 'Usa la opción de instalación del navegador.';
  }
}
