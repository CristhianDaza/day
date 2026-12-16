import { defineStore } from 'pinia';
import { ref, onScopeDispose } from 'vue';
import { draftKey } from '../services/records';
import {
  defaultNotices,
  noticeError,
  readNoticeSettings,
  type NoticeSettings,
} from '../noticePreferences';

const key = draftKey + '.noticeSettings.v1';
interface LocalNotices {
  settings: NoticeSettings;
  delays: Record<string, number>;
  dismissed: string;
}
const defaults = (): LocalNotices => ({ settings: defaultNotices(), delays: {}, dismissed: '' });
export const useNoticePreferences = defineStore('noticePreferences', () => {
  const data = ref(defaults());
  const error = ref(false);
  function load() {
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? 'null');
      const delays: Record<string, number> = {};
      for (const [id, stamp] of Object.entries(value?.delays ?? {})) {
        if (
          id.includes(':') &&
          typeof stamp === 'number' &&
          Number.isSafeInteger(stamp) &&
          stamp > 0 &&
          stamp < 8640000000000000
        )
          delays[id] = stamp;
      }
      data.value = {
        settings: readNoticeSettings(value?.settings),
        delays,
        dismissed: typeof value?.dismissed === 'string' ? value.dismissed : '',
      };
      error.value = false;
    } catch {
      error.value = true;
    }
  }
  load();
  function sync(event: StorageEvent) {
    if (event.key === key || event.key === null) load();
  }
  window.addEventListener('storage', sync);
  onScopeDispose(() => window.removeEventListener('storage', sync));
  function write(change: Partial<LocalNotices>) {
    const next = { ...data.value, ...change };
    try {
      localStorage.setItem(key, JSON.stringify(next));
      data.value = next;
      error.value = false;
      return true;
    } catch {
      error.value = true;
      return false;
    }
  }
  function save(settings: NoticeSettings) {
    if (noticeError(settings)) return false;
    return write({ settings: readNoticeSettings(settings) });
  }
  function dismiss(date: string) {
    return write({ dismissed: date });
  }
  function delay(id: string, until: number, active: Set<string>) {
    const delays = Object.fromEntries(
      Object.entries(data.value.delays).filter(([k]) => active.has(k))
    );
    if (until) delays[id] = until;
    else delete delays[id];
    return write({ delays });
  }
  return { data, error, save, dismiss, delay, reload: load };
});
