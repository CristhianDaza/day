import { watchEffect } from 'vue';
import { enabled, notifyDevice } from '../services/notifications';
import { useDaily } from '../stores/daily';
import { useNotificationCenter } from '../stores/notificationCenter';

// Keep device notifications scoped to the signed-in workspace.
export function useDeviceNotices() {
  const store = useDaily();
  const center = useNotificationCenter();
  watchEffect(() => {
    if (!enabled.value || center.quiet) return;
    if (center.announceDigest)
      void notifyDevice('digest-' + store.today, 'Tu resumen diario de pendientes está listo.');
    for (const row of center.notices) {
      const delayed = center.until(row);
      if (row.type === 'reminder' && 'record' in row.target) {
        const at = delayed || row.at;
        if (store.now - at < 3600000)
          void notifyDevice(row.target.record + '-' + at, 'Tienes una tarea por revisar.');
      } else if (row.type === 'focus' && delayed && store.now - delayed < 3600000) {
        void notifyDevice('focus-' + row.id + '-' + delayed, 'Revisa tu sesión de enfoque.');
      }
    }
  });
}
