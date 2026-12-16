import { defineStore } from 'pinia';
import { computed } from 'vue';
import { useDaily } from './daily';
import { useLocalSettings } from '../composables/useLocalSettings';
import { monday } from '../planning';
import { dateAfter } from '../workflow';
import {
  emptyReview,
  readReviews,
  weeklyPriorities,
  type Reviews,
  type ReviewProgress,
} from '../weeklyReview';

export const useWeeklyReview = defineStore('weeklyReview', () => {
  const store = useDaily();
  const { settings, error } = useLocalSettings<Reviews>(
    'weeklyReview.v1',
    () => ({}),
    (raw) => readReviews(raw, store.today)
  );
  const current = computed(() => monday(store.today));
  const previous = computed(() => dateAfter(current.value, -7));
  function progress(start: string) {
    return settings.value[start] ?? emptyReview();
  }
  function priorities(start: string) {
    return weeklyPriorities(progress(start).priorities, store.index);
  }
  function update(start: string, changes: Partial<ReviewProgress>) {
    settings.value = readReviews(
      { ...settings.value, [start]: { ...progress(start), ...changes } },
      store.today
    );
  }
  return { settings, current, previous, progress, priorities, update, error };
});
