import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';

const key = 'daily.preferences.v1';
const defaults = { name: 'Cris Daza', theme: 'dark', compact: false, collapsed: false };
function load() {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(key) ?? '{}') } as typeof defaults;
  } catch {
    return { ...defaults };
  }
}
export const usePreferences = defineStore('preferences', () => {
  const settings = ref(load());
  const storageError = ref(false);
  const name = computed(() => settings.value.name.trim() || 'Mi espacio');
  const initials = computed(() =>
    name.value
      .split(/\s+/)
      .slice(0, 2)
      .map((x) => x[0])
      .join('')
      .toUpperCase()
  );
  watch(
    settings,
    (value) => {
      document.documentElement.dataset.theme = value.theme;
      document.documentElement.classList.toggle('compact', value.compact);
      try {
        localStorage.setItem(key, JSON.stringify(value));
        storageError.value = false;
      } catch {
        storageError.value = true;
      }
    },
    { deep: true, immediate: true }
  );
  return { settings, name, initials, storageError };
});
