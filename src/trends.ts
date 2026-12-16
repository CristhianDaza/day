import { active, day, pending, type Entry } from './model.ts';
import { validDate } from './dayPlanner.ts';
import { blockedMinutes, monday, plusMonths } from './planning.ts';
import { dateAfter } from './workflow.ts';

export type Interval = 'month' | 'week';
export function periodStart(date: string, interval: Interval) {
  return interval === 'month' ? date.slice(0, 7) + '-01' : monday(date);
}
export function offsetPeriod(start: string, interval: Interval, n: number) {
  return interval === 'month' ? plusMonths(start, n) : dateAfter(start, 7 * n);
}
export function periodEnd(start: string, interval: Interval) {
  return dateAfter(offsetPeriod(start, interval, 1), -1);
}
const blank = () => ({
  completed: 0,
  due: 0,
  remaining: 0,
  late: 0,
  held: 0,
  blocked: 0,
  tracked: 0,
  estimated: 0,
  unknown: 0,
});
type Counts = ReturnType<typeof blank>;
const fields = Object.keys(blank()) as (keyof Counts)[];
export type Breakdown = { project: string; counts: Counts; priorities: string[] };
export type Closure = { start: string; at: number; projects: Breakdown[] };
export type History = Record<string, Closure>;

// Group by project as it was at capture time. Never persist names, notes or full records.
function breakdown(
  items: Entry[],
  start: string,
  end: string,
  now: number,
  priorities: string[] = []
) {
  const today = day(0, now);
  const within = (date: string) => date >= start && date <= end;
  const rows = new Map<string, Breakdown>();
  const chosen = new Set(priorities);
  for (const item of items) {
    if (item.kind !== 'Tarea' && item.kind !== 'Reunión') continue;
    const row = rows.get(item.project) ?? {
      project: item.project,
      counts: blank(),
      priorities: [] as string[],
    };
    if (item.kind === 'Tarea' && chosen.has(item.id)) row.priorities.push(item.id);
    if (active(item) && item.taskState !== 'Cancelada' && item.meetingState !== 'Cancelada') {
      const counts = row.counts;
      if (item.kind === 'Reunión') {
        if (item.done && within(item.date)) counts.held++;
      } else {
        if (item.done && within(item.completedAt == null ? item.date : day(0, item.completedAt)))
          counts.completed++;
        if (within(item.date)) {
          counts.due++;
          if (pending(item)) {
            counts.remaining++;
            if (item.date < today) counts.late++;
          }
          if (item.estimate) counts.estimated += item.estimate;
          else counts.unknown++;
        }
        if (item.history?.length) counts.blocked += blockedMinutes(item, start, end, now);
        for (const log of item.logs ?? [])
          if (within(day(0, log.at))) counts.tracked += log.seconds;
      }
    }
    rows.set(item.project, row);
  }
  return [...rows.values()].filter(
    (row) => row.priorities.length || fields.some((k) => row.counts[k] > 0)
  );
}
export function captureWeek(
  items: Entry[],
  start: string,
  at: number,
  priorities: string[]
): Closure {
  return { start, at, projects: breakdown(items, start, dateAfter(start, 6), at, priorities) };
}
export function aggregate(rows: Breakdown[]) {
  const result = blank();
  for (const row of rows) for (const field of fields) result[field] += row.counts[field];
  result.blocked = Math.round(result.blocked);
  return result;
}
export function parseHistory(raw: unknown): History {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Historial inválido');
  const history: History = {};
  for (const [start, entry] of Object.entries(raw as History)) {
    if (
      !validDate(start) ||
      monday(start) !== start ||
      entry?.start !== start ||
      !Number.isSafeInteger(entry.at) ||
      entry.at <= 0 ||
      entry.at > 8640000000000000 ||
      !Array.isArray(entry.projects)
    )
      throw Error('Cierre inválido');
    const seen = new Set<string>();
    const ids = new Set<string>();
    for (const row of entry.projects) {
      if (
        typeof row?.project !== 'string' ||
        seen.has(row.project) ||
        !Array.isArray(row.priorities) ||
        !fields.every((k) => Number.isFinite(row.counts?.[k]) && row.counts[k] >= 0)
      )
        throw Error('Proyecto inválido');
      seen.add(row.project);
      for (const id of row.priorities) {
        if (typeof id !== 'string' || !id || ids.has(id)) throw Error('Prioridad inválida');
        ids.add(id);
      }
    }
    history[start] = entry;
  }
  return history;
}
export function followPriorities(
  rows: Breakdown[],
  target: string,
  index: ReadonlyMap<string, Entry>,
  today: string
) {
  const end = dateAfter(target, 6);
  let achieved = 0,
    missing = 0,
    total = 0;
  for (const row of rows)
    for (const id of row.priorities) {
      total++;
      const task = index.get(id);
      if (!task || task.kind !== 'Tarea' || task.deletedAt) {
        missing++;
        continue;
      }
      if (!task.done) continue;
      const closed = task.completedAt == null ? task.date : day(0, task.completedAt);
      if (closed && closed <= end && closed <= today) achieved++;
    }
  return { total, achieved, missing };
}
export function trendSeries(
  items: Entry[],
  history: History,
  last: string,
  interval: Interval,
  project: string | null,
  now: number
) {
  const today = day(0, now);
  const index = new Map(items.map((item) => [item.id, item]));
  const matches = (row: { project: string }) => project === null || row.project === project;
  const filtered = items.filter(matches);
  // Include one extra period so the earliest visible bar also has a comparison.
  const count = interval === 'month' ? 6 : 8;
  return Array.from({ length: count + 1 }, (_, i) => {
    const start = offsetPeriod(last, interval, i - count);
    const end = periodEnd(start, interval);
    const counts = aggregate(breakdown(filtered, start, end, now));
    const priority = { achieved: 0, total: 0, missing: 0 };
    for (const close of Object.values(history)) {
      const target = dateAfter(close.start, 7);
      if (target < start || target > end || target > today) continue;
      const result = followPriorities(close.projects.filter(matches), target, index, today);
      priority.total += result.total;
      priority.achieved += result.achieved;
      priority.missing += result.missing;
    }
    return {
      start,
      end,
      ...counts,
      ...priority,
      fulfillment: priority.total ? Math.round((100 * priority.achieved) / priority.total) : null,
    };
  });
}
