import { ref, shallowRef } from 'vue';
interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
export const invitation = shallowRef<InstallEvent>();
export const installed = ref(window.matchMedia?.('(display-mode: standalone)').matches ?? false);
export const workerStatus = ref('');
export function enableInstall() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    invitation.value = event as InstallEvent;
  });
  window.addEventListener('appinstalled', () => {
    installed.value = true;
    invitation.value = undefined;
  });
  navigator.serviceWorker
    .register('/sw.js')
    .then(async () => {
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
