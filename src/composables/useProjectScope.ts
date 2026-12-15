import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useDaily } from '../stores/daily';
export function useProjectScope() {
  const store = useDaily(),
    route = useRoute(),
    router = useRouter();
  return computed({
    get: () => store.projects.find((x) => x.id === route.query.proyecto)?.id ?? '',
    set: (value: string) => {
      void router.replace({ query: { ...route.query, proyecto: value || undefined } });
    },
  });
}
