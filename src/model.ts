export const kinds = ['Tarea', 'Proyecto', 'Persona', 'Reunión', 'Nota'] as const;
export type Kind = (typeof kinds)[number];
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
    id: crypto.randomUUID(),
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
export type Entry = ReturnType<typeof entry> & {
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
export function pending(item: Entry) {
  return !item.done && item.meetingState !== 'Cancelada';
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
  return { ...x, done: !x.done, completedAt: x.done ? null : now };
}
export function changeKind(x: Entry, kind: Kind, today: string): Entry {
  const linked = kind !== 'Persona' && kind !== 'Proyecto';
  const changed: Entry = {
    ...x,
    kind,
    date: scheduled(kind) ? x.date || today : '',
    project: linked ? x.project : '',
    person: linked ? x.person : '',
    priority: kind === 'Tarea' ? x.priority : 'Media',
    time: kind === 'Reunión' ? x.time : '',
  };
  if (kind !== 'Reunión' && changed.meetingState) {
    delete changed.meetingState;
    changed.done = false;
    changed.completedAt = null;
  }
  return changed;
}
export function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}
export function search(items: Entry[], index: Map<string, Entry>, text: string) {
  const q = normalize(text);
  if (!q) return [];
  return items
    .filter(
      (x) =>
        active(x) &&
        normalize(
          [x.title, x.details, index.get(x.project)?.title, index.get(x.person)?.title].join(' ')
        ).includes(q)
    )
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
    p,
    q,
    {
      ...entry('Tarea', 'Revisar la propuesta de arquitectura', day(-1), a.id, p.id),
      priority: 'Alta',
    },
    entry('Tarea', 'Preparar el plan del sprint', day(), a.id),
    entry('Tarea', 'Validar el flujo de reintentos', day(), b.id, q.id),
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
