import { defineStore } from 'pinia';
import { sections } from '../navigation';
import { useLocalSettings } from '../composables/useLocalSettings';
export const useNavigation = defineStore('navigation', () => {
  const defaults = () => ({ stars: [] as string[], closed: [] as string[] });
  const { settings, error } = useLocalSettings('navigation.v1', defaults, (raw) => {
    const data = raw as Partial<ReturnType<typeof defaults>>;
    return {
      stars: Array.isArray(data?.stars)
        ? sections.filter((s) => data.stars!.includes(s.path)).map((s) => s.path)
        : [],
      closed: Array.isArray(data?.closed) ? data.closed.filter((s) => typeof s === 'string') : [],
    };
  });

  return { settings, error };
});
