import { day } from './model.ts';
import { noticeTypes, type Notice, type NoticeType } from './notificationCenter.ts';

export interface NoticeSettings {
  hidden: NoticeType[];
  quiet: boolean;
  start: string;
  end: string;
  digest: boolean;
  digestTime: string;
}
export const defaultNotices = (): NoticeSettings => ({
  hidden: [],
  quiet: false,
  start: '22:00',
  end: '07:00',
  digest: false,
  digestTime: '08:00',
});
const time = (s: unknown): s is string =>
  typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export function noticeError(settings: NoticeSettings) {
  if (
    settings.quiet &&
    (!time(settings.start) || !time(settings.end) || settings.start === settings.end)
  )
    return 'Elige un inicio y un fin distintos para el silencio.';
  if (settings.digest && !time(settings.digestTime)) return 'Elige la hora del resumen.';
  return '';
}
export function readNoticeSettings(input: Partial<NoticeSettings> | null) {
  const defaults = defaultNotices();
  if (!input) return defaults;
  const result: NoticeSettings = {
    hidden: Array.isArray(input.hidden)
      ? [...new Set(input.hidden.filter((k) => Object.hasOwn(noticeTypes, k)))]
      : [],
    quiet:
      input.quiet === true && time(input.start) && time(input.end) && input.start !== input.end,
    start: time(input.start) ? input.start : defaults.start,
    end: time(input.end) ? input.end : defaults.end,
    digest: input.digest === true && time(input.digestTime),
    digestTime: time(input.digestTime) ? input.digestTime : defaults.digestTime,
  };
  return result;
}
const localTime = (now: number) => new Date(now).toTimeString().slice(0, 5);
export function isQuiet(settings: NoticeSettings, now: number) {
  if (!settings.quiet || settings.start === settings.end) return false;
  const { start, end } = settings;
  const hour = localTime(now);
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}
export function digestDue(settings: NoticeSettings, now: number) {
  return settings.digest && localTime(now) >= settings.digestTime;
}
// Today's due date becomes overdue at midnight. The pause follows that same deadline.
export const pauseKey = (row: Notice) =>
  row.type === 'deadline' ? row.id.replace(/:(today|late)$/, '') : row.id;
export function splitNotices(
  rows: Notice[],
  hidden: NoticeType[],
  delays: Record<string, number>,
  now: number
) {
  const visible: Notice[] = [];
  const later: Notice[] = [];
  for (const row of rows) {
    if (hidden.includes(row.type)) continue;
    if (delays[pauseKey(row)] > now) later.push(row);
    else visible.push(row);
  }
  later.sort((a, b) => delays[pauseKey(a)] - delays[pauseKey(b)]);
  return { visible, later };
}
export function summarizeNotices(rows: Notice[]) {
  const counts = new Map<NoticeType, number>();
  let total = 0;
  for (const row of rows) {
    if (row.activity) continue;
    counts.set(row.type, (counts.get(row.type) ?? 0) + 1);
    total++;
  }
  return {
    total,
    groups: Array.from(counts, ([type, count]) => ({ type, count, label: noticeTypes[type] })),
  };
}
export function tomorrowMorning(now: number) {
  return new Date(day(1, now) + 'T09:00').getTime();
}
export function pauseLabel(until: number, today: string) {
  const date = day(0, until);
  return (date === today ? 'Hoy' : date.split('-').reverse().join('/')) + ' · ' + localTime(until);
}
