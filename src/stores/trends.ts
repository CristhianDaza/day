import { defineStore } from 'pinia';
import { onScopeDispose, ref } from 'vue';
import { draftKey } from '../services/records';
import { captureWeek, parseHistory, type History } from '../trends';
import { useDaily } from './daily';

const key = draftKey + '.weeklyHistory.v1';
export const useTrends = defineStore('trends', () => {
  const store = useDaily();
  const history = ref<History>({});
  const error = ref('');
  function read() {
    return parseHistory(JSON.parse(localStorage.getItem(key) ?? '{}'));
  }
  function load() {
    try {
      history.value = read();
      error.value = '';
    } catch {
      error.value = 'No se pudo leer el historial de cierres de este navegador.';
    }
  }
  load();
  function sync(event: StorageEvent) {
    if (event.key === key || event.key === null) load();
  }
  window.addEventListener('storage', sync);
  onScopeDispose(() => window.removeEventListener('storage', sync));
  function capture(start: string, priorities: string[]) {
    try {
      const current = read();
      if (current[start]?.at !== history.value[start]?.at) {
        history.value = current;
        error.value = 'El cierre cambió en otra pestaña. Revísalo antes de volver a guardarlo.';
        return false;
      }
      const next = { ...current, [start]: captureWeek(store.items, start, store.now, priorities) };
      localStorage.setItem(key, JSON.stringify(next));
      history.value = next;
      error.value = '';
      return true;
    } catch {
      error.value =
        'No se pudo guardar el cierre. Revisa el almacenamiento del navegador y vuelve a intentarlo.';
      return false;
    }
  }
  return { history, error, capture, reload: load };
});
