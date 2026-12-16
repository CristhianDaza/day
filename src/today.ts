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
export type Slot = { start: number; end: number };
const minute = 60000;
export function freeSlots(
  slots: Slot[],
  earliest: number,
  occupied: { from: number; until: number }[]
) {
  const ordered = [...occupied].sort((a, b) => a.from - b.from);
  const result: Slot[] = [];
  for (const slot of slots) {
    let start = Math.max(slot.start, Math.ceil(earliest / minute) * minute);
    for (const block of ordered) {
      if (block.from >= slot.end) break;
      if (block.from > start) result.push({ start, end: block.from });
      start = Math.max(start, block.until);
    }
    if (start < slot.end) result.push({ start, end: slot.end });
  }
  return result;
}

export const availableMinutes = (slots: Slot[]) =>
  slots.reduce((sum, s) => sum + (s.end - s.start) / minute, 0);

export function dayPlan(
  tasks: Entry[],
  meetings: Entry[],
  index: Map<string, Entry>,
  now: number,
  start: string,
  end: string,
  calendar?: Pick<Schedule, 'days' | 'breaks'>,
  reservations: { from: number; until: number; taskId: string }[] = []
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
  const breaks = working
    ? (calendar?.breaks ?? []).map((p) => ({ from: local(p.start), until: local(p.end) }))
    : [];
  const busy = ordered
    .map((meeting) => ({
      from: startTime(meeting),
      until: startTime(meeting) + duration(meeting) * 60000,
    }))
    .concat(breaks, reservations);
  const slots = freeSlots([{ start: beginning, end: closing }], now, busy);
  const available = Math.floor(availableMinutes(slots));
  const ready = tasks.filter((task) => !isBlocked(task, index));
  const rank = (priority: string) => ['Alta', 'Media', 'Baja'].indexOf(priority);
  const today = day(0, now);
  ready.sort(
    (a, b) =>
      Number(b.date < today) - Number(a.date < today) ||
      rank(a.priority) - rank(b.priority) ||
      a.date.localeCompare(b.date)
  );
  const reserved = new Map<string, number>();
  for (const { taskId, from, until } of reservations) {
    const seconds = Math.max(0, Math.min(closing, until) - Math.max(beginning, from)) / 1000;
    reserved.set(taskId, (reserved.get(taskId) ?? 0) + seconds);
  }
  return {
    ready,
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
        (total, x) =>
          total +
          Math.max(0, Number(x.estimate || 0) * 60 - totalTime(x) - (reserved.get(x.id) ?? 0)),
        0
      ) / 60
    ),
  };
}
