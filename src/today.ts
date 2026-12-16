import { day, isBlocked, type Entry } from './model.ts';
import { startTime, duration } from './planning.ts';
import { defaultSchedule, readSchedule, type Schedule } from './schedule.ts';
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
  ...defaultSchedule(),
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
  return {
    order,
    hidden: hidden.length === order.length ? [] : hidden,
    ...readSchedule(data),
  };
}
export function dayPlan(
  tasks: Entry[],
  meetings: Entry[],
  index: Map<string, Entry>,
  now: number,
  start: string,
  end: string,
  calendar?: Pick<Schedule, 'days' | 'breaks'>
) {
  const local = (time: string) => {
    const [hour, minute] = time.split(':').map(Number);
    return new Date(now).setHours(hour, minute, 0, 0);
  };
  const beginning = Math.max(local(start), Math.ceil(now / 60000) * 60000);
  const working = !calendar || calendar.days.includes(new Date(now).getDay());
  const closing = working ? local(end) : beginning;
  const ordered = meetings.filter((x) => x.time).sort((a, b) => startTime(a) - startTime(b));
  const next = ordered.find((x) => startTime(x) >= now);
  let cursor = beginning;
  const slots: { start: number; end: number }[] = [];
  const breaks = working
    ? (calendar?.breaks ?? []).map((p) => ({ from: local(p.start), until: local(p.end) }))
    : [];
  const busy = ordered
    .map((meeting) => ({
      from: startTime(meeting),
      until: startTime(meeting) + duration(meeting) * 60000,
    }))
    .concat(breaks)
    .sort((a, b) => a.from - b.from);
  // Merge overlapping breaks and meetings inside the remaining working day.
  for (const { from, until } of busy) {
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
    working,
    breaks,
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
