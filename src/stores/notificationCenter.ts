import { computed, ref, onScopeDispose } from 'vue';
import { defineStore } from 'pinia';
import { draftKey } from '../services/records';
import { buildNotices, type Notice } from '../notificationCenter';
import { digestDue, isQuiet, pauseKey, splitNotices, summarizeNotices } from '../noticePreferences';
import { useNoticePreferences } from './noticePreferences';
import { useDaily } from './daily';
import { useDayPlans } from './dayPlans';
import { useAutomations } from './automations';
import { useFocus } from './focus';

const key = draftKey + '.noticeReads.v1';
export const useNotificationCenter = defineStore('notificationCenter', () => {
  const store = useDaily();
  const plans = useDayPlans();
  const automations = useAutomations();
  const focus = useFocus();
  const error = ref(false);
  // Only exceptions to the default read state need local storage.
  const exceptions = ref(new Set<string>());
  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(key) ?? '[]');
      if (!Array.isArray(data) || data.some((value) => typeof value !== 'string')) {
        error.value = true;
        return;
      }
      exceptions.value = new Set(data);
      error.value = false;
    } catch {
      error.value = true;
    }
  }
  load();
  function sync(e: StorageEvent) {
    if (e.key === key || e.key === null) load();
  }
  window.addEventListener('storage', sync);
  onScopeDispose(() => window.removeEventListener('storage', sync));

  const preferences = useNoticePreferences();
  const plan = computed(() => plans.review(store.today));
  const all = computed(() =>
    buildNotices({
      now: store.now,
      index: store.index,
      items: store.items,
      plan: plan.value,
      events: automations.history,
      rules: new Map(automations.rules.map((r) => [r.id, r.name])),
      automationError: !!automations.error,
      finishedSession: focus.finished ? focus.session?.id : undefined,
    })
  );
  const settings = computed(() => preferences.data.settings);
  const quiet = computed(() => isQuiet(settings.value, store.now));
  const split = computed(() =>
    splitNotices(all.value, settings.value.hidden, preferences.data.delays, store.now)
  );
  const notices = computed(() => split.value.visible);
  const later = computed(() => split.value.later);
  const reminders = computed(() =>
    quiet.value
      ? []
      : notices.value.flatMap((row) => {
          if (row.type !== 'reminder' || !('record' in row.target)) return [];
          const item = store.index.get(row.target.record);
          return item ? [item] : [];
        })
  );
  const digest = computed(() =>
    digestDue(settings.value, store.now) ? summarizeNotices(notices.value) : null
  );
  const announceDigest = computed(
    () => !!digest.value?.total && !quiet.value && preferences.data.dismissed !== store.today
  );
  function until(row: Notice) {
    return preferences.data.delays[pauseKey(row)] ?? 0;
  }
  function snooze(row: Notice, stamp: number) {
    if (!Number.isSafeInteger(stamp) || (stamp !== 0 && stamp <= store.now) || row.activity)
      return false;
    const active = new Set(all.value.map(pauseKey));
    if (!active.has(pauseKey(row)) || !preferences.delay(pauseKey(row), stamp, active))
      return false;
    if (isRead(row)) mark([row], false);
    return true;
  }
  function isRead(row: Notice) {
    return (row.type === 'completed') !== exceptions.value.has(row.id);
  }
  const unread = computed(() => notices.value.filter((n) => !isRead(n)).length);
  function mark(rows: Notice[], read: boolean) {
    const live = new Set(all.value.map((n) => n.id));
    const next = new Set([...exceptions.value].filter((id) => live.has(id)));
    for (const row of rows) {
      if (!live.has(row.id)) continue;
      if ((row.type === 'completed') === read) next.delete(row.id);
      else next.add(row.id);
    }
    exceptions.value = next;
    try {
      localStorage.setItem(key, JSON.stringify([...next]));
      error.value = false;
    } catch {
      error.value = true;
    }
  }
  function readReminder(id: string) {
    const alert = notices.value.find(
      (row) => row.type === 'reminder' && 'record' in row.target && row.target.record === id
    );
    if (alert && !isRead(alert)) mark([alert], true);
  }
  return {
    notices,
    later,
    quiet,
    reminders,
    digest,
    announceDigest,
    snooze,
    until,
    unread,
    error,
    isRead,
    mark,
    readReminder,
    reload: load,
  };
});
