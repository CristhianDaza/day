import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { cached, conflicts, demo, draftKey, state } from '../services/records';
import {
  preview,
  validRule,
  missingTarget,
  type Rule,
  type RuleEvent,
  actions,
} from '../automations';
import { useDaily } from './daily';
import { useDashboard } from './dashboard';

interface Config {
  rules: Rule[];
  seen: string[];
  history: RuleEvent[];
  creating?: { key: string; id: string };
}
const key = draftKey + '.automations.v1';
const empty = (): Config => ({ rules: [], seen: [], history: [] });
export const useAutomations = defineStore('automations', () => {
  const store = useDaily();
  const dashboard = useDashboard();
  const config = ref<Config>(empty());
  const running = ref(false);
  const restoring = ref(false);
  const error = ref('');
  let previous: string | null = null;

  function reload() {
    try {
      const raw = localStorage.getItem(key);
      if (raw === previous) return true;
      const value: Config = raw === null ? empty() : JSON.parse(raw);
      if (
        !Array.isArray(value.rules) ||
        !value.rules.every(validRule) ||
        new Set(value.rules.map((r) => r.id)).size !== value.rules.length ||
        !Array.isArray(value.seen) ||
        !value.seen.every((s) => typeof s === 'string') ||
        !Array.isArray(value.history) ||
        !value.history.every(
          (e) =>
            e &&
            typeof e.recordId === 'string' &&
            typeof e.ruleId === 'string' &&
            Number.isFinite(e.at) &&
            Object.hasOwn(actions, e.action)
        ) ||
        (value.creating &&
          (!/^auto_[a-f0-9-]{36}$/.test(value.creating.id) ||
            typeof value.creating.key !== 'string'))
      ) {
        error.value = 'No se pudieron leer las automatizaciones de este navegador.';
        return false;
      }
      config.value = value;
      previous = raw;
      return true;
    } catch {
      error.value = 'No se pudieron leer las automatizaciones de este navegador.';
      return false;
    }
  }
  reload();
  function save(next: Config) {
    try {
      if (previous !== localStorage.getItem(key)) {
        reload();
        error.value = 'Las reglas cambiaron en otra pestaña. Revisa la lista antes de continuar.';
        return false;
      }
      const raw = JSON.stringify(next);
      localStorage.setItem(key, raw);
      previous = raw;
      config.value = next;
      error.value = '';
      return true;
    } catch {
      error.value =
        'No se pudieron guardar las automatizaciones. Revisa el almacenamiento del navegador.';
      return false;
    }
  }
  const rules = computed(() => config.value.rules);
  const history = computed(() => config.value.history);
  const enabled = computed(() => rules.value.filter((r) => r.enabled));
  const seen = computed(() => new Set(config.value.seen));
  const waiting = computed(
    () =>
      restoring.value ||
      state.value !== 'ready' ||
      !!store.editor ||
      store.pending.size > 0 ||
      !!conflicts.value.length ||
      !!store.failed.length ||
      !!store.syncFailure ||
      store.unsynced ||
      (!demo && (cached.value || !store.online))
  );
  function changes(rule: Rule) {
    return preview(
      rule,
      { items: store.items, index: store.index, workdays: dashboard.settings.days, now: store.now },
      seen.value
    );
  }
  function put(rule: Rule) {
    if (running.value || !validRule(rule)) return false;
    if (rule.enabled && missingTarget(rule, store.index)) return false;
    const next = rules.value.filter((r) => r.id !== rule.id);
    const pos = rules.value.findIndex((r) => r.id === rule.id);
    next.splice(pos < 0 ? next.length : pos, 0, { ...rule });
    return save({ ...config.value, rules: next });
  }
  function remove(id: string) {
    if (running.value) return false;
    const next = {
      ...config.value,
      rules: rules.value.filter((r) => r.id !== id),
      seen: config.value.seen.filter((s) => !s.startsWith(id + ':')),
      history: history.value.filter((e) => e.ruleId !== id),
    };
    if (next.creating?.key.startsWith(id + ':')) delete next.creating;
    return save(next);
  }
  async function execute(only?: string) {
    if (!reload() || waiting.value) return;
    let count = 0;
    for (const rule of enabled.value) {
      if (only && only !== rule.id) continue;
      for (const change of changes(rule)) {
        if (waiting.value || config.value.rules.find((r) => r.id === rule.id) !== rule) return;
        const record = change.record;
        let alreadyCreated = false;
        if (change.create) {
          // Reserve the same ID before writing so a reload between both saves cannot recreate the task.
          const reservation = config.value.creating;
          if (reservation?.key === change.key) record.id = reservation.id;
          else {
            record.id = 'auto_' + record.id;
            if (!save({ ...config.value, creating: { key: change.key, id: record.id } })) return;
          }
          alreadyCreated = store.index.has(record.id);
        } else if (store.index.get(record.id)?.updated !== record.updated) continue;
        if (!alreadyCreated && !(await store.persist(record, ''))) {
          error.value =
            'No se pudo ejecutar «' + rule.name + '». Revisa la tarea y vuelve a intentarlo.';
          return;
        }
        const event = { ruleId: rule.id, at: store.now, action: rule.action, recordId: record.id };
        const next = {
          ...config.value,
          seen: [...config.value.seen, change.key],
          history: [event, ...history.value].slice(0, 40),
        };
        if (next.creating?.key === change.key) delete next.creating;
        if (!save(next)) return;
        count++;
      }
    }
    if (count)
      store.notify(
        count === 1 ? 'Automatización aplicada' : count + ' acciones automáticas aplicadas'
      );
    return count;
  }
  async function run(only?: string) {
    if (running.value || waiting.value) return;
    running.value = true;
    try {
      error.value = '';
      return navigator.locks
        ? await navigator.locks.request(key, () => execute(only))
        : await execute(only);
    } catch {
      error.value = 'No se pudo completar la revisión de reglas.';
    } finally {
      running.value = false;
    }
  }
  return {
    rules,
    history,
    enabled,
    restoring,
    waiting,
    running,
    error,
    changes,
    put,
    remove,
    run,
    reload,
  };
});
