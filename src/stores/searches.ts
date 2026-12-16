import { ref } from 'vue';
import { defineStore } from 'pinia';
import { draftKey } from '../services/records';
import { normalize } from '../model';
import { useLocalSettings } from '../composables/useLocalSettings';
import { readViews, type SavedView } from '../savedViews';
import { searchFilters, canSaveSearch, type SearchFilters } from '../search';

const limit = 8;
function keyOf(f: SearchFilters) {
  return JSON.stringify({ ...f, q: normalize(f.q ?? '') });
}
export const useSearches = defineStore('searches', () => {
  const { settings, error } = useLocalSettings<SavedView[]>(
    'views.buscar.v1',
    () => [],
    (raw) => readViews('buscar', raw)
  );
  const recent = ref<SearchFilters[]>([]);
  const historyError = ref(false);
  const key = 'daily.search.' + draftKey;
  try {
    const rows = JSON.parse(sessionStorage.getItem(key) ?? '[]');
    if (Array.isArray(rows))
      recent.value = rows.map(searchFilters).filter(canSaveSearch).slice(0, limit);
  } catch {
    historyError.value = true;
  }
  function update(rows: SearchFilters[]) {
    recent.value = rows;
    try {
      if (rows.length) sessionStorage.setItem(key, JSON.stringify(rows));
      else sessionStorage.removeItem(key);
      historyError.value = false;
    } catch {
      historyError.value = true;
    }
  }
  function remember(input: unknown) {
    const filters = searchFilters(input);
    if (!canSaveSearch(filters)) return;
    update([filters, ...recent.value.filter((f) => keyOf(f) !== keyOf(filters))].slice(0, limit));
  }
  function forget(index?: number) {
    update(index === undefined ? [] : recent.value.filter((_, i) => i !== index));
  }
  return { settings, error, recent, historyError, remember, forget };
});
