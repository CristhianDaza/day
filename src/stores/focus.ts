import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { useDaily } from './daily';
import { draftKey } from '../services/records';
import { isQuiet } from '../noticePreferences';
import { useNoticePreferences } from './noticePreferences';
import { notifyDevice } from '../services/notifications';
import { active, pending, isBlocked, type Entry } from '../model';
import {
  newSession,
  pauseSession,
  elapsed,
  clockText,
  logTime,
  type FocusMode,
  type FocusSession,
} from '../productivity';

const key = draftKey + '.focus';
function restore(): FocusSession | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (
      value &&
      typeof value.id === 'string' &&
      ['Pomodoro', 'Libre', 'Descanso'].includes(value.mode) &&
      Number.isFinite(value.started) &&
      Number.isFinite(value.elapsed) &&
      Number.isFinite(value.limit) &&
      (value.runningSince === null || Number.isFinite(value.runningSince))
    )
      return value;
  } catch {}
  return null;
}
export const useFocus = defineStore('focus', () => {
  const store = useDaily();
  const preferences = useNoticePreferences();
  const session = ref<FocusSession | null>(restore());
  const taskId = ref(session.value?.task ?? '');
  const mode = ref<FocusMode>(session.value?.mode ?? 'Pomodoro');
  const minutes = ref(25),
    rest = ref(5),
    now = ref(Date.now()),
    saving = ref(false),
    zen = ref(false),
    storageError = ref(false);
  const task = computed(() => store.index.get(session.value?.task || taskId.value));
  const spent = computed(() => (session.value ? elapsed(session.value, now.value) : 0));
  const limit = computed(
    () =>
      session.value?.limit ??
      (mode.value === 'Libre'
        ? 0
        : Number(mode.value === 'Pomodoro' ? minutes.value : rest.value) * 60000)
  );
  const finished = computed(() => !!session.value && !!limit.value && spent.value >= limit.value);
  const clock = computed(() =>
    clockText(limit.value ? Math.ceil((limit.value - spent.value) / 1000) * 1000 : spent.value)
  );
  watch(
    session,
    (value) => {
      try {
        if (value) sessionStorage.setItem(key, JSON.stringify(value));
        else sessionStorage.removeItem(key);
        storageError.value = false;
      } catch {
        storageError.value = true;
      }
    },
    { flush: 'sync' }
  );
  function tick() {
    const current = session.value;
    if (!current || current.runningSince === null) return;
    now.value = Date.now();
    if (finished.value) {
      session.value = pauseSession(current, now.value);
      const message =
        current.mode === 'Descanso'
          ? 'Terminó el descanso.'
          : 'Tiempo cumplido. Guarda tu sesión en Enfoque.';
      const { settings } = preferences.data;
      if (!settings.hidden.includes('focus') && !isQuiet(settings, now.value)) {
        store.notify(message);
        void notifyDevice('focus-' + current.id, message);
      }
    }
  }
  function start() {
    if (session.value || saving.value) return;
    if (
      mode.value !== 'Descanso' &&
      (!task.value || task.value.kind !== 'Tarea' || !active(task.value) || !pending(task.value))
    )
      return;
    const duration = mode.value === 'Descanso' ? rest.value : minutes.value;
    if (mode.value !== 'Libre' && (!Number.isInteger(duration) || duration < 1 || duration > 180))
      return;
    now.value = Date.now();
    session.value = newSession(mode.value, taskId.value, duration, now.value);
  }
  function quickStart(item: Entry) {
    const current = store.index.get(item.id);
    if (
      session.value ||
      saving.value ||
      !current ||
      !active(current) ||
      !pending(current) ||
      current.kind !== 'Tarea' ||
      isBlocked(current, store.index)
    )
      return;
    taskId.value = item.id;
    mode.value = 'Pomodoro';
    if (!Number.isInteger(minutes.value) || minutes.value < 1 || minutes.value > 180)
      minutes.value = 25;
    start();
    if (session.value) store.notify('Pomodoro iniciado · ' + minutes.value + ' min');
  }
  function toggle() {
    const current = session.value;
    if (!current || saving.value || finished.value) return;
    now.value = Date.now();
    session.value =
      current.runningSince === null
        ? { ...current, runningSince: now.value }
        : pauseSession(current, now.value);
  }
  function reset() {
    if (saving.value) return;
    session.value = null;
    zen.value = false;
  }
  async function finish() {
    const current = session.value;
    if (!current || saving.value) return;
    if (current.mode === 'Descanso') {
      reset();
      mode.value = 'Pomodoro';
      return;
    }
    now.value = Date.now();
    session.value = pauseSession(current, now.value);
    const seconds = Math.floor(spent.value / 1000);
    const item = store.index.get(current.task);
    if (!item || !active(item) || item.kind !== 'Tarea' || !seconds) return;
    saving.value = true;
    const next = logTime(item, {
      id: current.id,
      at: current.started,
      seconds,
      mode: current.mode,
    });
    const ok = item === next || (await store.persist(next, 'Tiempo registrado'));
    saving.value = false;
    if (ok) {
      const offerBreak = finished.value;
      reset();
      if (offerBreak) mode.value = 'Descanso';
    }
  }
  return {
    session,
    taskId,
    task,
    mode,
    minutes,
    rest,
    saving,
    zen,
    storageError,
    spent,
    limit,
    finished,
    clock,
    start,
    quickStart,
    tick,
    toggle,
    finish,
    reset,
  };
});
