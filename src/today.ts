import { day, isBlocked, type Entry } from './model.ts';
import { startTime, duration } from './planning.ts';
import { totalTime } from './productivity.ts';

export const modules = {
  stats: 'Indicadores',
  priorities: 'Prioridades',
  capacity: 'Tiempo disponible',
  focus: 'Mi enfoque',
  agenda: 'Agenda de hoy',
  team: 'Seguimientos del equipo',
  reviews: 'Reuniones por cerrar',
  projects: 'Proyectos activos',
  notes: 'Notas recientes',
};
export type ModuleId = keyof typeof modules;
export const moduleIds = Object.keys(modules) as ModuleId[];

export const defaultDashboard = () => ({
  order: [...moduleIds],
  hidden: [] as ModuleId[],
  start: '08:00',
  end: '17:00',
});
export function readDashboard(value: unknown) {
  const fallback = defaultDashboard();
  if (!value || typeof value !== 'object') return fallback;
  const data = value as Partial<typeof fallback>;
  const valid = (id: ModuleId) => moduleIds.includes(id);
  const order = Array.isArray(data.order)
    ? [...new Set([...data.order.filter(valid), ...moduleIds])]
    : fallback.order;
  const hidden = Array.isArray(data.hidden) ? [...new Set(data.hidden.filter(valid))] : [];
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  const validHours =
    data.start && data.end && time.test(data.start) && time.test(data.end) && data.start < data.end;
  return {
    order,
    hidden: hidden.length === order.length ? [] : hidden,
    start: validHours ? data.start! : fallback.start,
    end: validHours ? data.end! : fallback.end,
  };
}
export function dayPlan(
  tasks: Entry[],
  meetings: Entry[],
  index: Map<string, Entry>,
  now: number,
  start: string,
  end: string
) {
  const local = (time: string) => {
    const [hour, minute] = time.split(':').map(Number);
    return new Date(now).setHours(hour, minute, 0, 0);
  };
  const beginning = Math.max(local(start), Math.ceil(now / 60000) * 60000);
  const closing = local(end);
  const ordered = meetings.filter((x) => x.time).sort((a, b) => startTime(a) - startTime(b));
  const next = ordered.find((x) => startTime(x) >= now);
  let cursor = beginning;
  const slots: { start: number; end: number }[] = [];
  // Count overlapping meetings only once, clipped to the remaining working day.
  for (const meeting of ordered) {
    const from = startTime(meeting);
    const until = from + duration(meeting) * 60000;
    if (from >= closing) break;
    if (from > cursor) slots.push({ start: cursor, end: from });
    cursor = Math.max(cursor, until);
  }
  if (cursor < closing) slots.push({ start: cursor, end: closing });
  const available = Math.floor(slots.reduce((sum, slot) => sum + slot.end - slot.start, 0) / 60000);
  const ready = tasks.filter((task) => !isBlocked(task, index));
  const rank = (priority: string) => ['Alta', 'Media', 'Baja'].indexOf(priority);
  const today = day(0, now);
  ready.sort(
    (a, b) =>
      Number(b.date < today) - Number(a.date < today) ||
      rank(a.priority) - rank(b.priority) ||
      a.date.localeCompare(b.date)
  );
  return {
    next,
    countdown: next ? Math.ceil((startTime(next) - now) / 60000) : 0,
    slots,
    available,
    blocked: tasks.length - ready.length,
    focus: ready.slice(0, 3),
    unknown: ready.filter((x) => !x.estimate).length,
    estimated: Math.ceil(
      ready.reduce(
        (total, x) => total + Math.max(0, Number(x.estimate || 0) * 60 - totalTime(x)),
        0
      ) / 60
    ),
  };
}
