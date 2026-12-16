import { active, day, isBlocked, pending, type Entry } from './model.ts';
import { dateAfter } from './workflow.ts';
import { dayPlan, type Slot } from './today.ts';
import { duration, startTime } from './planning.ts';
import { totalTime } from './productivity.ts';
import type { Schedule } from './schedule.ts';

export interface Block {
  taskId: string;
  start: string;
  minutes: number;
}
export type Plans = Record<string, Block[]>;
export const clock = (at: number) => new Date(at).toTimeString().slice(0, 5);
const at = (date: string, time: string) => new Date(date + 'T' + time).getTime();
const minute = 60000;
export const validDate = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  day(0, at(value, '12:00')) === value;
const validBlock = (b: Block) =>
  !!b &&
  typeof b.taskId === 'string' &&
  !!b.taskId &&
  typeof b.start === 'string' &&
  /^([01]\d|2[0-3]):[0-5]\d$/.test(b.start) &&
  Number.isInteger(b.minutes) &&
  b.minutes > 0 &&
  b.minutes < 1440;

export function readPlans(raw: unknown, today: string): Plans {
  const plans: Plans = {};
  if (!raw || typeof raw !== 'object') return plans;
  for (const [date, blocks] of Object.entries(raw)) {
    if (
      validDate(date) &&
      date >= today &&
      Array.isArray(blocks) &&
      blocks.length &&
      blocks.every(validBlock)
    ) {
      plans[date] = blocks.map(({ taskId, start, minutes }) => ({ taskId, start, minutes }));
    }
  }
  return plans;
}

export function nextWorkday(date: string, settings: Schedule) {
  for (let i = 1; i <= 7; i++) {
    const next = dateAfter(date, i);
    if (settings.days.includes(new Date(next + 'T12:00').getDay())) return next;
  }
  return date;
}
export function initialDate(now: number, settings: Schedule) {
  const today = day(0, now);
  return settings.days.includes(new Date(now).getDay()) && clock(now) < settings.end
    ? today
    : nextWorkday(today, settings);
}

export function meetingsFor(items: Entry[], date: string) {
  const start = at(date, '00:00');
  return items.filter(
    (x) =>
      x.kind === 'Reunión' &&
      active(x) &&
      pending(x) &&
      x.meetingState !== 'Pendiente de seguimiento' &&
      x.time &&
      (x.date === date || (x.date < date && startTime(x) + duration(x) * minute > start))
  );
}

const eligible = (x: Entry, date: string) =>
  x.kind === 'Tarea' &&
  active(x) &&
  pending(x) &&
  x.date &&
  x.date <= date &&
  (!x.start || x.start <= date);
export function planningDay(
  items: Entry[],
  index: Map<string, Entry>,
  date: string,
  settings: Schedule
) {
  const meetings = meetingsFor(items, date);
  const tasks = items.filter((x) => eligible(x, date));
  const hours = dayPlan(
    tasks,
    meetings,
    index,
    at(date, '00:00'),
    settings.start,
    settings.end,
    settings
  );
  return {
    ...hours,
    date,
    index,
    meetings,
    blockedTasks: tasks.filter((x) => isBlocked(x, index)),
  };
}
type PlanningDay = ReturnType<typeof planningDay>;

export function reviewBlocks(
  context: PlanningDay,
  blocks: Block[],
  earliest = 0,
  accepted: Block[] = []
) {
  const spans = blocks.map((b) => {
    const from = at(context.date, b.start);
    return {
      ...b,
      from,
      until: from + Number(b.minutes) * minute,
      task: context.index.get(b.taskId),
    };
  });
  return spans.map((span, i) => {
    const { task, from, until } = span;
    let issue = '';
    if (!task || !eligible(task, context.date))
      issue = 'La tarea ya no está pendiente para este día.';
    else if (isBlocked(task, context.index)) issue = 'La tarea está bloqueada.';
    else if (!validBlock(span)) issue = 'Completa la hora y los minutos enteros.';
    else if (
      from < earliest &&
      !accepted.some(
        (b) => b.taskId === span.taskId && b.start === span.start && b.minutes === span.minutes
      )
    )
      issue = 'El inicio ya pasó. Cambia la hora.';
    else if (!context.slots.some((s) => from >= s.start && until <= s.end))
      issue = 'Fuera de jornada o coincide con una reunión o descanso.';
    else if (spans.some((other, j) => j !== i && from < other.until && other.from < until))
      issue = 'Se cruza con otro bloque.';
    return { ...span, issue, completed: task?.kind === 'Tarea' && task.done };
  });
}

export function candidates(context: PlanningDay, assigned: boolean, reserved: Map<string, number>) {
  return context.ready
    .filter((task) => assigned || !task.person)
    .map((task) => {
      const remaining = task.estimate
        ? Math.max(0, Math.ceil(task.estimate - totalTime(task) / 60))
        : 25;
      const elsewhere = reserved.get(task.id) ?? 0;
      return { task, remaining, elsewhere, minutes: Math.max(0, remaining - elsewhere) };
    });
}

// Keep the input slots intact so changes can be discarded and regenerated.
export function propose(tasks: { task: Entry; minutes: number }[], slots: Slot[]) {
  const free = slots.map((s) => ({ ...s }));
  const blocks: Block[] = [];
  for (const { task, minutes } of tasks) {
    let left = minutes;
    for (const slot of free) {
      if (!left) break;
      const size = Math.floor((slot.end - slot.start) / minute);
      if (size < Math.min(5, left)) continue;
      const take = Math.min(size, left);
      blocks.push({ taskId: task.id, start: clock(slot.start), minutes: take });
      slot.start += take * minute;
      left -= take;
    }
  }
  return blocks.sort((a, b) => a.start.localeCompare(b.start));
}
