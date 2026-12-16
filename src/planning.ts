import {
  active,
  day,
  pending,
  scheduled,
  entry,
  completedOn,
  isBlocked,
  type Entry,
} from './model.ts';
import { dateAfter, oneOnOne } from './workflow.ts';

export type Period = 'Día' | 'Semana' | 'Mes';
export function monday(date: string) {
  const index = new Date(date + 'T12:00').getDay();
  return dateAfter(date, -((index + 6) % 7));
}
export function range(date: string, period: Period) {
  const start =
    period === 'Mes' ? date.slice(0, 7) + '-01' : period === 'Semana' ? monday(date) : date;
  const last = new Date(start + 'T12:00');
  if (period === 'Mes') last.setMonth(last.getMonth() + 1, 0);
  const count = period === 'Mes' ? last.getDate() : period === 'Semana' ? 7 : 1;
  return Array.from({ length: count }, (_, i) => dateAfter(start, i));
}
export function plusMonths(date: string, count: number) {
  const value = new Date(date + 'T12:00');
  const d = value.getDate();
  value.setMonth(value.getMonth() + count + 1, 0);
  value.setDate(Math.min(d, value.getDate()));
  return day(0, value.getTime());
}
export function repeatMeetings(x: Entry): Entry[] {
  if (x.kind !== 'Reunión' || !x.repeatMeeting || x.seriesId || !pending(x)) return [];
  const count = Number(x.repeatCount);
  if (!Number.isInteger(count) || count < 2 || count > 12)
    throw Error('Cantidad de reuniones no válida');
  return Array.from({ length: count - 1 }, (_, i) => {
    const date =
      x.repeatMeeting === 'Mensual'
        ? plusMonths(x.date, i + 1)
        : dateAfter(x.date, (i + 1) * (x.repeatMeeting === 'Semanal' ? 7 : 1));
    return {
      ...entry('Reunión', x.title, date, x.project, x.person),
      seriesId: x.id,
      excludeDaily: !!x.excludeDaily,
      time: x.time,
      duration: x.duration || 30,
      template: x.template || '',
      meetingState: 'Programada',
    };
  });
}
export function startTime(x: Entry) {
  return new Date(x.date + 'T' + (x.time || '00:00')).getTime();
}
export function duration(x: Entry) {
  return Number(x.duration) || 30;
}
export function overlap(a: Entry, b: Entry) {
  if (
    a.id === b.id ||
    a.kind !== 'Reunión' ||
    b.kind !== 'Reunión' ||
    !active(a) ||
    !active(b) ||
    !pending(a) ||
    !pending(b)
  )
    return false;
  return (
    startTime(a) < startTime(b) + duration(b) * 60000 &&
    startTime(b) < startTime(a) + duration(a) * 60000
  );
}
export function visibleEvents(items: Entry[]) {
  return items
    .filter(
      (x) =>
        active(x) &&
        scheduled(x.kind) &&
        x.date &&
        x.meetingState !== 'Cancelada' &&
        x.taskState !== 'Cancelada'
    )
    .sort((a, b) => startTime(a) - startTime(b));
}
function timed(iso: number) {
  return new Date(iso)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}
function escapeText(text: string) {
  return text
    .replaceAll('\\', '\\\\')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/[,;]/g, (v) => '\\' + v);
}
function fold(line: string) {
  let part = '',
    result = '',
    size = 0;
  for (const char of line) {
    const length = new TextEncoder().encode(char).length;
    if (size + length > 75) {
      result += part + '\r\n';
      part = ' ';
      size = 1;
    }
    part += char;
    size += length;
  }
  return result + part;
}
export function publicEvents(rows: Entry[], index: Map<string, Entry>) {
  return visibleEvents(rows).filter(
    (x) =>
      !x.excludeDaily &&
      !oneOnOne(x) &&
      (!x.meetingId ||
        (index.has(x.meetingId) &&
          !index.get(x.meetingId)?.excludeDaily &&
          !oneOnOne(index.get(x.meetingId)!)))
  );
}
export function iCalendar(events: Entry[], stamp = Date.now()) {
  const rows = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Daily//Agenda//ES',
    'CALSCALE:GREGORIAN',
  ];
  for (const x of events) {
    rows.push(
      'BEGIN:VEVENT',
      'UID:' + escapeText(x.id) + '@daily.local',
      'DTSTAMP:' + timed(stamp),
      'SUMMARY:' + escapeText(x.title)
    );
    if (x.kind === 'Tarea')
      rows.push(
        'DTSTART;VALUE=DATE:' + x.date.replaceAll('-', ''),
        'DTEND;VALUE=DATE:' + dateAfter(x.date, 1).replaceAll('-', ''),
        'TRANSP:TRANSPARENT'
      );
    else
      rows.push(
        'DTSTART:' + timed(startTime(x)),
        'DTEND:' + timed(startTime(x) + duration(x) * 60000)
      );
    rows.push('END:VEVENT');
  }
  return [...rows, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
// History is newest first. Older entries lack state, so only count observed intervals.
export function blockedMinutes(task: Entry, start: string, end: string, now: number) {
  const first = new Date(start + 'T00:00').getTime();
  let until = Math.min(now, new Date(dateAfter(end, 1) + 'T00:00').getTime());
  let total = 0;
  for (const change of task.history ?? []) {
    if (until <= first) break;
    if (change.at >= until) continue;
    if (change.blocked) total += until - Math.max(first, change.at);
    until = change.at;
  }
  return total / 60000;
}
export function weeklyStats(
  items: Entry[],
  date: string,
  today: string,
  project = '',
  now = Date.now()
) {
  const days = range(date, 'Semana');
  const start = days[0],
    end = days[6];
  const current = visibleEvents(items).filter((x) => !project || x.project === project);
  const tasks = current.filter((x) => x.kind === 'Tarea');
  const due = tasks.filter((x) => days.includes(x.date));
  const completed = tasks.filter((x) => days.some((d) => completedOn(x, d)));
  const meetings = current.filter((x) => x.kind === 'Reunión' && days.includes(x.date));
  const held = meetings.filter((x) => x.done);
  const index = new Map(items.map((x) => [x.id, x]));
  const blocked = tasks.filter((x) => isBlocked(x, index));
  const late = tasks.filter((x) => pending(x) && x.date < today);
  const agreements = tasks.filter((x) => pending(x) && x.meetingId);
  const bars = days.map((d) => ({
    date: d,
    closed: completed.filter((x) => completedOn(x, d)).length,
    meetings: held.filter((x) => x.date === d).length,
  }));
  const grouping = new Map<string, { project: string; total: number; done: number }>();
  for (const x of due) {
    const row = grouping.get(x.project) ?? { project: x.project, total: 0, done: 0 };
    row.total++;
    if (x.done) row.done++;
    grouping.set(x.project, row);
  }
  const hours = Math.round(held.reduce((total, x) => total + duration(x), 0) / 6) / 10;
  const blockedTotal = Math.round(
    tasks.reduce((sum, x) => sum + blockedMinutes(x, start, end, now), 0)
  );
  return {
    start,
    end,
    due,
    completed,
    meetings,
    held,
    blocked,
    late,
    agreements,
    bars,
    hours,
    blockedTotal,
    projects: [...grouping.values()],
  };
}
export function weeklySummary(
  stats: ReturnType<typeof weeklyStats>,
  index: Map<string, Entry>,
  project = ''
) {
  const safe = (xs: Entry[]) => publicEvents(xs, index);
  const list = (title: string, xs: Entry[]) =>
    [title, ...(xs.length ? xs.map((x) => '• ' + x.title) : ['Sin registros.'])].join('\n');
  return [
    'Informe semanal · ' + stats.start + ' — ' + stats.end,
    project ? index.get(project)?.title : '',
    list('Tareas completadas', safe(stats.completed)),
    list('Reuniones realizadas', safe(stats.held)),
    list('Bloqueos actuales', safe(stats.blocked)),
    list('Vencidas pendientes', safe(stats.late)),
    list('Compromisos abiertos', safe(stats.agreements)),
  ]
    .filter(Boolean)
    .join('\n\n');
}
export function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type: type + ';charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
