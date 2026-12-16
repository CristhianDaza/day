import { ref } from 'vue';
import { draftKey } from './records';

const key = draftKey + '.notifications';
export const supported =
  typeof Notification !== 'undefined' && typeof Notification.requestPermission === 'function';
function read() {
  try {
    return supported && Notification.permission === 'granted' && localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}
export const enabled = ref(read());
export const notificationError = ref('');
export async function changeNotifications() {
  notificationError.value = '';
  if (!supported) return;
  try {
    const allow = !enabled.value;
    if (allow && (await Notification.requestPermission()) !== 'granted') {
      notificationError.value = 'Revisa el permiso de notificaciones en tu navegador.';
      return;
    }
    if (allow) localStorage.setItem(key, '1');
    else localStorage.removeItem(key);
    enabled.value = allow;
  } catch {
    notificationError.value = 'No se pudo cambiar el permiso en este dispositivo.';
  }
}
const shown = new Set<string>();
export async function notifyDevice(tag: string, body: string) {
  if (!enabled.value || !supported || shown.has(tag) || !read()) return;
  // Keep the daily summary separate so a long list of reminders cannot evict it.
  const digest = tag.startsWith('digest-');
  const storageKey = key + (digest ? '.digest' : '.shown');
  let recent: string[] = [];
  try {
    recent = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    if (!Array.isArray(recent)) recent = [];
    if (recent.includes(tag)) return;
  } catch {}
  shown.add(tag);
  try {
    const options = { body, tag, icon: '/daily-192.png' };
    const registration = await navigator.serviceWorker?.getRegistration?.();
    if (registration?.showNotification) await registration.showNotification('Daily', options);
    else {
      const notification = new Notification('Daily', options);
      notification.onclick = () => {
        notification.close();
        window.focus();
        window.dispatchEvent(
          new CustomEvent('daily-notice', {
            detail: digest ? 'digest' : tag.startsWith('focus-'),
          })
        );
      };
    }
    try {
      // Other notifications may have completed while this one awaited the service worker.
      const latest = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
      if (Array.isArray(latest)) recent = latest;
      localStorage.setItem(
        storageKey,
        JSON.stringify(digest ? [tag] : [...recent.slice(-99), tag])
      );
    } catch {}
  } catch {
    notificationError.value =
      'El dispositivo no pudo mostrar el aviso. Revisa los permisos o usa Daily instalada.';
  }
}
