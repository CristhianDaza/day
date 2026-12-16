import { day, isBlocked, pending, type Entry } from './model.ts';
import { teamTasks, totalTime, durationText } from './productivity.ts';
import { absenceOn, defaultSchedule } from './schedule.ts';
import { dayPlan } from './today.ts';
import { meetingsFor } from './dayPlanner.ts';

export const minutesLabel = (minutes: number) => (minutes ? durationText(minutes * 60) : '0 min');
export const remainingMinutes = (task: Entry) =>
  Math.max(0, Math.ceil(Number(task.estimate || 0) - totalTime(task) / 60));
export const shortDate = (date: string) => date.slice(5).split('-').reverse().join('/');

interface CapacityDay {
  date: string;
  minutes: number;
  reason: string;
}

function calendar(
  person: Entry,
  dates: string[],
  now: number,
  meetings: Entry[],
  index: Map<string, Entry>
) {
  const schedule = person.availability?.schedule ?? defaultSchedule();
  return dates.map((date, i) => {
    if (absenceOn(person.availability, date)) return { date, minutes: 0, reason: 'Ausencia' };
    const start = i === 0 ? now : new Date(date + 'T00:00').getTime();
    const plan = dayPlan(
      [],
      meetingsFor(meetings, date),
      index,
      start,
      schedule.start,
      schedule.end,
      schedule
    );
    return { date, minutes: plan.available, reason: plan.working ? '' : 'No laborable' };
  });
}

// Allocate divisible estimates in deadline order. Later availability cannot cover an earlier deadline.
export function assessLoad(days: CapacityDay[], tasks: Entry[]) {
  const slots = days.map((d) => ({ ...d, used: 0 }));
  let demand = 0;
  let shortfall = 0;
  let unknown = 0;
  const gaps: { task: Entry; missing: number }[] = [];
  let firstMiss = '';
  const priority = ['Alta', 'Media', 'Baja'];
  for (const task of [...tasks].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      priority.indexOf(a.priority) - priority.indexOf(b.priority) ||
      a.id.localeCompare(b.id)
  )) {
    if (!task.estimate) unknown++;
    let remaining = remainingMinutes(task);
    demand += remaining;
    const deadline = task.date < days[0].date ? days[0].date : task.date;
    for (const slot of slots) {
      if (!remaining || slot.date > deadline) break;
      if (task.start && slot.date < task.start) continue;
      const used = Math.min(remaining, slot.minutes - slot.used);
      slot.used += used;
      remaining -= used;
    }
    if (remaining) {
      gaps.push({ task, missing: remaining });
      shortfall += remaining;
      if (!firstMiss) firstMiss = deadline;
    }
  }
  const capacity = days.reduce((sum, d) => sum + d.minutes, 0);
  return {
    slots,
    gaps,
    capacity,
    demand,
    shortfall,
    unknown,
    firstMiss,
    margin: Math.max(0, capacity - demand),
  };
}

export function teamCapacity(
  items: Entry[],
  people: Entry[],
  index: Map<string, Entry>,
  now: number,
  period: number
) {
  const dates = Array.from({ length: period }, (_, i) => day(i, now));
  const end = dates[dates.length - 1];
  const tasks = teamTasks(items).filter((x) => pending(x) && x.date && x.date <= end);
  const meetings = items.filter((x) => x.kind === 'Reunión' && x.person);
  const rows = people
    .map((person) => {
      const assigned = tasks.filter((x) => x.person === person.id);
      const days = calendar(
        person,
        dates,
        now,
        meetings.filter((x) => x.person === person.id),
        index
      );
      return {
        person,
        days,
        assigned,
        blocked: assigned.filter((x) => isBlocked(x, index)).length,
        ...assessLoad(days, assigned),
      };
    })
    .sort((a, b) => b.shortfall - a.shortfall || b.demand - a.demand);
  return { dates, tasks, rows };
}
export type CapacityRow = ReturnType<typeof teamCapacity>['rows'][number];
export function loadLabel(load: ReturnType<typeof assessLoad>) {
  if (load.shortfall) return 'Sobrecarga · ' + minutesLabel(load.shortfall);
  if (!load.capacity) return 'Sin disponibilidad';
  if (!load.margin) return 'Sin margen';
  return minutesLabel(load.margin) + ' de margen';
}
export function assignmentOptions(rows: CapacityRow[], task: Entry) {
  return rows
    .filter((r) => r.person.id !== task.person)
    .map((row) => {
      const after = assessLoad(row.days, [...row.assigned, task]);
      return { row, after };
    })
    .sort(
      (a, b) =>
        a.after.shortfall - b.after.shortfall ||
        a.after.unknown - b.after.unknown ||
        b.after.margin - a.after.margin
    );
}
