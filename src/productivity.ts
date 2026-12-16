import { active, entry, day, pending, isBlocked, type Entry, type WorkLog } from './model.ts';
import { dateAfter, oneOnOne } from './workflow.ts';

export function makeTemplate(): Entry {
  return { ...entry('Nota'), blueprint: 'Tarea' };
}
export function useTemplate(source: Entry, today: string): Entry {
  const kind = source.blueprint!;
  return {
    ...entry(
      kind,
      source.title,
      kind === 'Nota' ? '' : today,
      source.project,
      source.person,
      source.details
    ),
    ...(kind === 'Tarea'
      ? {
          priority: source.priority,
          steps: (source.steps ?? []).map((step) => ({
            ...step,
            id: crypto.randomUUID(),
            done: false,
          })),
        }
      : {}),
    ...(kind === 'Reunión'
      ? { duration: source.duration || 30, template: source.template || '' }
      : {}),
    ...(kind === 'Nota' && source.document
      ? { document: source.document, references: source.references ?? [] }
      : {}),
  };
}
export function makeSprint(today: string, project = ''): Entry {
  return {
    ...entry('Nota', '', '', project),
    sprint: {
      start: today,
      end: dateAfter(today, 13),
      goal: '',
      tasks: [],
      wins: '',
      improve: '',
      actions: '',
    },
  };
}
export function teamTasks(items: Entry[], project = '') {
  const all = new Map(items.map((x) => [x.id, x]));
  return items.filter((x) => {
    if (
      x.kind !== 'Tarea' ||
      !active(x) ||
      x.taskState === 'Cancelada' ||
      x.excludeDaily ||
      (project && x.project !== project)
    )
      return false;
    const origin = x.meetingId ? all.get(x.meetingId) : null;
    return !x.meetingId || !!(origin && !oneOnOne(origin) && !origin.excludeDaily);
  });
}
export function workload(
  tasks: Entry[],
  people: Entry[],
  today: string,
  index = new Map(tasks.map((x) => [x.id, x]))
) {
  const groups = new Map<string, Entry[]>(people.map((p) => [p.id, []]));
  for (const x of tasks.filter(pending)) {
    const key = groups.has(x.person) ? x.person : '';
    const rows = groups.get(key) ?? [];
    rows.push(x);
    groups.set(key, rows);
  }
  return Array.from(groups, ([id, rows]) => ({
    id,
    rows,
    person: people.find((x) => x.id === id),
    late: rows.filter((x) => x.date < today).length,
    blocked: rows.filter((x) => isBlocked(x, index)).length,
    estimate: rows.reduce((total, x) => total + Number(x.estimate || 0), 0),
    unknown: rows.filter((x) => !x.estimate).length,
  })).sort((a, b) => b.rows.length - a.rows.length);
}
export function totalTime(x: Entry) {
  return (x.logs ?? []).reduce((sum, log) => sum + log.seconds, 0);
}
export function durationText(seconds: number) {
  const h = Math.floor(seconds / 3600),
    m = Math.floor((seconds % 3600) / 60),
    s = Math.floor(seconds % 60);
  return [h ? h + ' h' : '', m ? m + ' min' : '', s || (!h && !m) ? s + ' s' : '']
    .filter(Boolean)
    .join(' ');
}
export function logTime(x: Entry, log: WorkLog) {
  if (
    x.kind !== 'Tarea' ||
    log.seconds <= 0 ||
    !Number.isSafeInteger(log.seconds) ||
    x.logs?.some((l) => l.id === log.id)
  )
    return x;
  return { ...x, logs: [log, ...(x.logs ?? [])] };
}
export type FocusMode = 'Pomodoro' | 'Descanso' | 'Libre';
export type FocusSession = {
  id: string;
  task: string;
  mode: FocusMode;
  limit: number;
  elapsed: number;
  runningSince: number | null;
  started: number;
};
export function newSession(
  mode: FocusMode,
  task: string,
  minutes: number,
  now = Date.now()
): FocusSession {
  return {
    id: crypto.randomUUID(),
    mode,
    task: mode === 'Descanso' ? '' : task,
    limit: mode === 'Libre' ? 0 : minutes * 60000,
    elapsed: 0,
    runningSince: now,
    started: now,
  };
}
export function elapsed(session: FocusSession, now: number) {
  const duration =
    session.elapsed + (session.runningSince === null ? 0 : Math.max(0, now - session.runningSince));
  return session.limit ? Math.min(session.limit, duration) : duration;
}
export function pauseSession(session: FocusSession, now: number): FocusSession {
  return { ...session, elapsed: elapsed(session, now), runningSince: null };
}
export function clockText(ms: number) {
  const seconds = Math.floor(ms / 1000);
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60];
  if (seconds >= 3600) parts.unshift(Math.floor(seconds / 3600));
  return parts.map((x) => String(x).padStart(2, '0')).join(':');
}
export function workToday(items: Entry[], today: string) {
  return items
    .flatMap((task) =>
      task.kind === 'Tarea' && active(task)
        ? (task.logs ?? []).filter((log) => day(0, log.at) === today).map((log) => ({ log, task }))
        : []
    )
    .sort((a, b) => b.log.at - a.log.at);
}
