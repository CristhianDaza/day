export const kinds = ['Tarea', 'Proyecto', 'Persona', 'Reunión', 'Nota'] as const;
export type Kind = (typeof kinds)[number];
export const taskStates = [
  'Por hacer',
  'En progreso',
  'En revisión',
  'Bloqueada',
  'Completada',
  'Cancelada',
] as const;
export type TaskState = (typeof taskStates)[number];
export const templates = {
  Daily: ['Avances desde ayer', 'Plan para hoy', 'Bloqueos'],
  Planning: ['Objetivo del sprint', 'Capacidad del equipo', 'Asignaciones'],
  Retrospectiva: ['¿Qué salió bien?', '¿Qué podemos mejorar?', 'Acciones'],
  Refinamiento: ['Requisitos', 'Preguntas abiertas', 'Estimaciones'],
  '1:1': ['¿Cómo te sientes?', 'Seguimiento de acuerdos', 'Objetivos y apoyo'],
  ['Reunión técnica']: ['Contexto', 'Alternativas', 'Decisión'],
};
export type Template = keyof typeof templates;
export const templateNames = Object.keys(templates) as Template[];
export type Step = { id: string; title: string; done: boolean };
export const meetingStates = [
  'Programada',
  'En curso',
  'Reprogramada',
  'Pendiente de seguimiento',
  'Finalizada',
  'Cancelada',
] as const;
export type MeetingState = (typeof meetingStates)[number];
export function entry(kind: Kind, title = '', date = '', project = '', person = '', details = '') {
  return {
    id: crypto.randomUUID() as string,
    kind,
    title,
    date,
    project,
    person,
    details,
    done: false,
    priority: 'Media',
    time: '',
    updated: Date.now(),
  };
}
export type Decision = {
  status: 'Propuesta' | 'Aceptada' | 'Rechazada' | 'Sustituida';
  date: string;
  context: string;
  alternatives: string;
  rationale: string;
  consequences: string;
};
export type NoteVersion = {
  at: number;
  title: string;
  details: string;
  document: string;
  references: string[];
  decision: Decision | null;
};
export type WorkLog = {
  id: string;
  at: number;
  seconds: number;
  mode: 'Pomodoro' | 'Libre' | 'Manual';
};
export type Goal = {
  id: string;
  title: string;
  action: string;
  target: string;
  progress: number | '';
};
export type Sprint = {
  start: string;
  end: string;
  goal: string;
  tasks: string[];
  wins: string;
  improve: string;
  actions: string;
};
export type Entry = ReturnType<typeof entry> & {
  calendarLink?: { eventId: string; etag: string; signature: string };
  github?: { repo: string; number: number; type: 'PR' | 'Issue' };
  inbox?: boolean;
  blueprint?: 'Tarea' | 'Reunión' | 'Nota';
  logs?: WorkLog[];
  growth?: Goal[];
  availability?: import('./schedule.ts').Availability;
  tracking?: 'Riesgo' | 'Deuda técnica' | '';
  mitigation?: string;
  sprint?: Sprint;
  document?: string;
  references?: string[];
  versions?: NoteVersion[];
  decision?: Decision | null;
  duration?: number | '';
  repeatMeeting?: 'Diaria' | 'Semanal' | 'Mensual' | '';
  repeatCount?: number | '';
  seriesId?: string;
  taskState?: TaskState;
  excludeDaily?: boolean;
  photo?: string;
  steps?: Step[];
  tags?: string[];
  start?: string;
  estimate?: number | '';
  blocker?: string;
  dependency?: string;
  reminder?: string;
  recurrence?: 'Diaria' | 'Semanal' | 'Mensual' | '';
  nextTask?: string;
  history?: { at: number; description: string; blocked?: boolean }[];
  meetingId?: string;
  agreementId?: string;
  template?: Template | '';
  agreements?: Step[];
  members?: string[];
  target?: string;
  color?: string;
  role?: string;
  technologies?: string;
  goals?: string;
  strengths?: string;
  privateNotes?: string;
  followUp?: string;
  meetingState?: MeetingState;
  completedAt?: number | null;
  favorite?: boolean;
  archived?: boolean;
  deletedAt?: number | null;
};
export function day(offset = 0, timestamp = Date.now()) {
  const now = new Date(timestamp);
  now.setDate(now.getDate() + offset);
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}
export function scheduled(kind: Kind) {
  return kind === 'Tarea' || kind === 'Reunión';
}
export function active(item: Entry) {
  return !item.deletedAt && !item.archived;
}
export function meetingState(item: Entry): MeetingState {
  return item.done ? 'Finalizada' : (item.meetingState ?? 'Programada');
}
export function setMeetingState(item: Entry, value: MeetingState, now = Date.now()): Entry {
  const done = value === 'Finalizada';
  return {
    ...item,
    meetingState: value,
    done,
    completedAt: done ? (item.completedAt ?? now) : null,
  };
}
export function taskState(x: Entry): TaskState {
  return x.done ? 'Completada' : (x.taskState ?? 'Por hacer');
}
export function setTaskState(x: Entry, value: TaskState, now = Date.now()): Entry {
  const done = value === 'Completada';
  return {
    ...x,
    taskState: value,
    done,
    completedAt: done ? (x.done ? (x.completedAt ?? null) : now) : null,
  };
}
export function pending(item: Entry) {
  return !item.done && item.meetingState !== 'Cancelada' && item.taskState !== 'Cancelada';
}
export function isBlocked(task: Entry, index: ReadonlyMap<string, Entry>) {
  return (
    task.kind === 'Tarea' &&
    pending(task) &&
    (taskState(task) === 'Bloqueada' || (!!task.dependency && !index.get(task.dependency)?.done))
  );
}
export function byDate(a: Entry, b: Entry) {
  return (
    Number(a.done) - Number(b.done) ||
    (a.date || 'z').localeCompare(b.date || 'z') ||
    a.time.localeCompare(b.time) ||
    b.updated - a.updated
  );
}
export function agenda(items: Entry[], today: string) {
  return items
    .filter(
      (x) =>
        active(x) &&
        pending(x) &&
        x.meetingState !== 'Pendiente de seguimiento' &&
        x.date &&
        ((x.kind === 'Tarea' && x.date <= today) || (x.kind === 'Reunión' && x.date === today))
    )
    .sort(byDate);
}
export function completedOn(x: Entry, date: string) {
  return x.done && (x.completedAt == null ? x.date : day(0, x.completedAt)) === date;
}
export function toggleDone(x: Entry, now = Date.now()): Entry {
  if (x.kind === 'Reunión') return setMeetingState(x, x.done ? 'Programada' : 'Finalizada', now);
  return setTaskState(x, x.done ? 'Por hacer' : 'Completada', now);
}
export function changeKind(x: Entry, kind: Kind, today: string): Entry {
  const linked = kind !== 'Persona' && kind !== 'Proyecto';
  return {
    ...entry(kind, x.title, '', '', '', x.details),
    id: x.id,
    updated: x.updated,
    ...(x.favorite ? { favorite: true } : {}),
    kind,
    date: scheduled(kind) ? x.date || today : '',
    project: linked ? x.project : '',
    person: linked ? x.person : '',
    priority: kind === 'Tarea' ? x.priority : 'Media',
    time: kind === 'Reunión' ? x.time : '',
  };
}
export function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}
export function searchFields(x: Entry, index: ReadonlyMap<string, Entry>) {
  return [
    x.title,
    x.details,
    x.tracking,
    x.mitigation,
    x.sprint?.goal,
    x.sprint?.actions,
    ...Object.values(x.decision ?? {}),
    x.references?.map((id) => index.get(id)?.title).join(' '),
    x.tags?.join(' '),
    x.role,
    x.technologies,
    x.steps?.map((s) => s.title).join(' '),
    index.get(x.project)?.title,
    index.get(x.person)?.title,

    x.agreements?.map((s) => s.title).join(' '),
    x.blocker,
  ].filter((field): field is string => !!field);
}
export function search(items: Entry[], index: Map<string, Entry>, text: string) {
  const q = normalize(text);
  if (!q) return [];
  return items
    .filter((x) => active(x) && normalize(searchFields(x, index).join(' ')).includes(q))
    .sort(byDate);
}
export function summarize(items: Entry[], today: string) {
  const due = agenda(items, today);
  const tasks = due.filter((x) => x.kind === 'Tarea');
  const done = items.filter((x) => active(x) && x.kind === 'Tarea' && completedOn(x, today));
  const total = done.length + tasks.length;
  return {
    tasks,
    done,
    total,
    progress: total ? Math.round((done.length * 100) / total) : 0,
    late: tasks.filter((x) => x.date < today),
    meetings: due.filter((x) => x.kind === 'Reunión'),
    followUps: items
      .filter(
        (x) =>
          active(x) &&
          x.kind === 'Reunión' &&
          pending(x) &&
          (x.meetingState === 'Pendiente de seguimiento' || (x.date && x.date < today))
      )
      .sort(byDate),
  };
}
export function seed(): Entry[] {
  const a = entry('Proyecto', 'Portal de clientes'),
    b = entry('Proyecto', 'Plataforma de pagos');
  const p = entry('Persona', 'Laura Gómez', '', '', '', 'Frontend · Vue'),
    q = entry('Persona', 'Andrés Ruiz', '', '', '', 'Backend · Node.js');
  return [
    a,
    b,
    { ...p, role: 'Frontend', technologies: 'Vue · TypeScript', followUp: day(2) },
    { ...q, role: 'Backend', technologies: 'Node.js' },
    {
      ...entry('Tarea', 'Revisar la propuesta de arquitectura', day(-1), a.id, p.id),
      priority: 'Alta',
      taskState: 'En revisión',
      tags: ['Arquitectura'],
    },
    {
      ...entry('Tarea', 'Preparar el plan del sprint', day(), a.id),
      taskState: 'En progreso',
      steps: [
        { id: crypto.randomUUID(), title: 'Revisar capacidad', done: true },
        { id: crypto.randomUUID(), title: 'Acordar prioridades', done: false },
      ],
    },
    {
      ...entry('Tarea', 'Validar el flujo de reintentos', day(), b.id, q.id),
      taskState: 'Bloqueada',
      blocker: 'Falta confirmar el límite de reintentos',
    },
    { ...entry('Tarea', 'Compartir acuerdos del equipo', day()), done: true },
    entry('Tarea', 'Revisar métricas de rendimiento', day(1), a.id),
    { ...entry('Reunión', 'Daily del equipo', day(), a.id), time: '09:00' },
    {
      ...entry(
        'Reunión',
        '1:1 con Laura',
        day(),
        '',
        p.id,
        '¿Qué te está bloqueando?\n¿En qué puedo ayudarte?'
      ),
      time: '11:30',
      template: '1:1',
      agreements: [
        { id: crypto.randomUUID(), title: 'Revisar el plan de aprendizaje', done: false },
      ],
    },
    { ...entry('Reunión', 'Refinamiento técnico', day(), b.id), time: '15:00' },
    entry(
      'Nota',
      'Decisiones de arquitectura',
      '',
      a.id,
      '',
      'Registrar el contexto, las alternativas y la decisión.'
    ),
    entry(
      'Nota',
      'Ideas para la retrospectiva',
      '',
      '',
      '',
      '¿Qué podemos simplificar en el próximo sprint?'
    ),
  ];
}
