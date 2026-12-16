import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';

const key = 'daily.preferences.v1';
export const accents = {
  violet: 'Violeta',
  blue: 'Azul',
  teal: 'Jade',
  rose: 'Rosa',
  amber: 'Ámbar',
};
type Accent = keyof typeof accents;
const defaults = {
  name: 'Cris Daza',
  theme: 'dark',
  accent: 'violet' as Accent,
  compact: false,
  collapsed: false,
};
function load(): typeof defaults {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '{}');
    return {
      name: typeof value?.name === 'string' ? value.name : defaults.name,
      theme: ['light', 'dark', 'system'].includes(value?.theme)
        ? String(value.theme)
        : defaults.theme,
      accent:
        typeof value?.accent === 'string' && Object.hasOwn(accents, value.accent)
          ? (value.accent as Accent)
          : defaults.accent,
      compact: value?.compact === true,
      collapsed: value?.collapsed === true,
    };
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
      document.documentElement.dataset.accent = value.accent;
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
