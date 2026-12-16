import { ref, watch, type Ref } from 'vue';
import { draftKey } from '../services/records';

export function useLocalSettings<T>(name: string, defaults: () => T, parse: (raw: unknown) => T) {
  const key = draftKey + '.' + name;
  const error = ref(false);
  const settings = ref(defaults()) as Ref<T>;
  try {
    const value = localStorage.getItem(key);
    if (value !== null) settings.value = parse(JSON.parse(value));
  } catch {
    error.value = true;
  }
  watch(
    settings,
    (value) => {
      try {
        localStorage.setItem(key, JSON.stringify(value));
        error.value = false;
      } catch {
        error.value = true;
      }
    },
    { deep: true, flush: 'sync' }
  );
  return { settings, error };
}
