import { defineStore } from 'pinia';
import { ref } from 'vue';
import { draftKey } from '../services/records';
import { planningDay, readPlans, reviewBlocks, type Block, type Plans } from '../dayPlanner';
import { useDashboard } from './dashboard';
import { useDaily } from './daily';

export const useDayPlans = defineStore('dayPlans', () => {
  const store = useDaily();
  const dashboard = useDashboard();
  const key = draftKey + '.plans.v1';
  const plans = ref<Plans>({});
  const error = ref('');
  try {
    plans.value = readPlans(JSON.parse(localStorage.getItem(key) ?? '{}'), store.today);
  } catch {
    error.value = 'No se pudieron leer los planes de este navegador.';
  }

  function context(date: string) {
    return planningDay(store.current, store.index, date, dashboard.settings);
  }
  function review(date: string) {
    const blocks = plans.value[date];
    return blocks ? reviewBlocks(context(date), blocks) : [];
  }
  function reservedElsewhere(date: string) {
    const totals = new Map<string, number>();
    for (const other of Object.keys(plans.value)) {
      if (other === date || other < store.today) continue;
      for (const row of review(other)) {
        if (row.issue || row.until <= store.now) continue;
        const minutes = Math.ceil((row.until - Math.max(row.from, store.now)) / 60000);
        totals.set(row.taskId, (totals.get(row.taskId) ?? 0) + minutes);
      }
    }
    return totals;
  }
  function replace(date: string, blocks: Block[]) {
    if (
      date < store.today ||
      reviewBlocks(context(date), blocks, store.now, plans.value[date]).some((row) => row.issue)
    )
      return false;
    const next = readPlans({ ...plans.value, [date]: blocks }, store.today);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      plans.value = next;
      error.value = '';
      return true;
    } catch {
      error.value =
        'No se pudo guardar en este navegador. Revisa el almacenamiento y vuelve a intentarlo.';
      return false;
    }
  }
  return { plans, error, context, review, reservedElsewhere, replace };
});
