import { computed } from 'vue';
import { defineStore } from 'pinia';
import { sections, defaultNavigation, isSection, readDock } from '../navigation';
import { useLocalSettings } from '../composables/useLocalSettings';

export const useNavigation = defineStore('navigation', () => {
  const { settings, error } = useLocalSettings('navigation.v1', defaultNavigation, (raw) => {
    const data = raw as Partial<ReturnType<typeof defaultNavigation>>;
    return {
      essential: data?.essential === true,
      home: isSection(data?.home) ? data.home : '/',
      dock: readDock(data?.dock),
      stars: Array.isArray(data?.stars) ? [...new Set(data.stars.filter(isSection))] : [],
      closed: Array.isArray(data?.closed)
        ? [...new Set(data.closed.filter((s) => typeof s === 'string'))]
        : [],
    };
  });
  const shortcuts = computed(() =>
    settings.value.stars.map((path) => sections.find((s) => s.path === path)!)
  );
  function toggleStar(path: string) {
    if (!isSection(path)) return;
    const { stars, closed } = settings.value;
    if (stars.includes(path)) settings.value.stars = stars.filter((s) => s !== path);
    else {
      settings.value.closed = closed.filter((s) => s !== 'Accesos rápidos');
      settings.value.stars = [...stars, path];
    }
  }
  function moveStar(index: number, step: -1 | 1) {
    const stars = [...settings.value.stars];
    if (!stars[index] || !stars[index + step]) return;
    stars.splice(index + step, 0, ...stars.splice(index, 1));
    settings.value.stars = stars;
  }
  return { settings, error, shortcuts, toggleStar, moveStar };
});
