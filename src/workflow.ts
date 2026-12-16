import {
  active,
  isBlocked,
  byDate,
  completedOn,
  day,
  entry,
  pending,
  setTaskState,
  taskState,
  templates,
  type Entry,
  type Step,
  type Template,
} from './model.ts';

export function dateAfter(date: string, days: number) {
  return day(days, new Date(date + 'T12:00').getTime());
}
export function shiftTask(x: Entry, date: string): Entry {
  const delta = Math.round((Date.parse(date) - Date.parse(x.date)) / 86400000);
  return {
    ...x,
    date,
    ...(x.start ? { start: dateAfter(x.start, delta) } : {}),
    ...(x.reminder
      ? { reminder: dateAfter(x.reminder.slice(0, 10), delta) + x.reminder.slice(10) }
      : {}),
  };
}
export function duplicateTask(x: Entry): Entry {
  const {
    nextTask,
    history,
    logs,
    github,
    calendarLink,
    meetingId,
    agreementId,
    deletedAt,
    archived,
    ...source
  } = x;
  return {
    ...setTaskState(source, 'Por hacer'),
    id: crypto.randomUUID(),
    title: ('Copia de ' + x.title).slice(0, 150),
    favorite: false,
    blocker: '',
    steps: (x.steps ?? []).map((s) => ({ ...s, id: crypto.randomUUID(), done: false })),
    updated: Date.now(),
  };
}
export function nextOccurrence(task: Entry) {
  if (task.kind !== 'Tarea' || !task.done || !task.recurrence || task.nextTask) return;
  let date = dateAfter(task.date, task.recurrence === 'Diaria' ? 1 : 7);
  if (task.recurrence === 'Mensual') {
    const next = new Date(task.date + 'T12:00');
    const current = next.getDate();
    next.setMonth(next.getMonth() + 2, 0);
    next.setDate(Math.min(current, next.getDate()));
    date = day(0, next.getTime());
  }
  return { ...shiftTask(duplicateTask(task), date), title: task.title, dependency: '' };
}
export function validateTask(x: Entry, index: Map<string, Entry>) {
  if (x.start && x.start > x.date)
    return 'La fecha de inicio debe ser anterior o igual al vencimiento.';
  const seen = new Set([x.id]);
  let id = x.dependency;
  while (id) {
    if (seen.has(id)) return 'La dependencia forma un ciclo. Elige otra tarea.';
    seen.add(id);
    const parent = index.get(id);
    if (!parent || parent.kind !== 'Tarea' || parent.deletedAt)
      return 'Elige una dependencia disponible.';
    if (id === x.dependency && x.done && !parent.done)
      return 'Completa primero la tarea de la que depende.';
    id = parent.dependency;
  }
  return '';
}
export function withHistory(x: Entry, old?: Entry, now = Date.now()): Entry {
  const changes: string[] = [];
  if (!old) changes.push('Tarea creada');
  else {
    if (taskState(old) !== taskState(x)) changes.push(taskState(old) + ' → ' + taskState(x));
    if (old.date !== x.date) changes.push('Vencimiento ' + x.date);
    if (old.logs?.length !== x.logs?.length) changes.push('Tiempo registrado');
    if (old.priority !== x.priority) changes.push('Prioridad ' + x.priority);
    if (old.person !== x.person) changes.push('Responsable actualizado');
    if (old.project !== x.project) changes.push('Proyecto actualizado');
    if (old.archived !== x.archived || old.deletedAt !== x.deletedAt)
      changes.push(x.deletedAt ? 'En papelera' : x.archived ? 'Archivada' : 'Restaurada');
    if (!changes.length && old.favorite === x.favorite) changes.push('Tarea editada');
  }
  if (!changes.length) return x;
  return {
    ...x,
    history: [
      {
        at: now,
        blocked: active(x) && taskState(x) === 'Bloqueada',
        description: changes.join(' · '),
      },
      ...(old?.history ?? []),
    ].slice(0, 40),
  };
}
export function oneOnOne(x: Entry) {
  return (
    x.kind === 'Reunión' && (x.template === '1:1' || (!x.template && /^1\s*:\s*1\b/.test(x.title)))
  );
}
export function fromTemplate(name: Template, person?: Entry, date = day()): Entry {
  return {
    ...entry(
      'Reunión',
      person ? '1:1 con ' + person.title : name,
      date,
      '',
      person?.id ?? '',
      templates[name].join('\n\n') + '\n'
    ),
    template: name,
  };
}
export function agreementTask(meeting: Entry, step: Step, date: string): Entry {
  return {
    ...entry('Tarea', step.title, date, meeting.project, meeting.person),
    meetingId: meeting.id,
    agreementId: step.id,
    excludeDaily: oneOnOne(meeting),
  };
}
export function projectStats(
  project: Entry,
  tasks: Entry[],
  today: string,
  index = new Map(tasks.map((x) => [x.id, x]))
) {
  const planned = tasks.filter((x) => taskState(x) !== 'Cancelada');
  const complete = planned.filter((x) => x.done).length;
  const late = planned.filter((x) => pending(x) && x.date < today).length;
  const blocked = planned.filter((x) => isBlocked(x, index)).length;
  const members = [
    ...new Set([...(project.members ?? []), ...tasks.map((x) => x.person).filter(Boolean)]),
  ];
  return {
    project,
    complete,
    late,
    blocked,
    members,
    people: members.length,
    total: planned.length,
    progress: planned.length ? Math.round((100 * complete) / planned.length) : 0,
  };
}
export function previousWorkday(today: string, days: readonly number[] = [1, 2, 3, 4, 5]) {
  for (let offset = 1; offset <= 7; offset++) {
    const date = dateAfter(today, -offset);
    if (days.includes(new Date(date + 'T12:00').getDay())) return date;
  }
  return dateAfter(today, -1);
}
export function dailyReport(
  items: Entry[],
  today: string,
  project = '',
  since = dateAfter(today, -1)
) {
  const all = new Map(items.map((x) => [x.id, x]));
  const yesterday = dateAfter(today, -1);
  const days = [yesterday];
  // A weekly schedule can place the previous working day up to seven days back.
  while (days.length < 7 && days[0] > since) days.unshift(dateAfter(days[0], -1));
  const visible = items
    .filter(
      (x) =>
        active(x) &&
        (!project || x.project === project) &&
        !x.excludeDaily &&
        (x.kind === 'Tarea' || x.kind === 'Reunión') &&
        !oneOnOne(x) &&
        !(x.meetingId && oneOnOneSource(x.meetingId))
    )
    .sort(byDate);
  function oneOnOneSource(id: string) {
    const meeting = all.get(id);
    return !meeting || oneOnOne(meeting);
  }
  const finished = visible.filter((x) => days.some((date) => completedOn(x, date)));
  const open = visible.filter(pending);
  const blockers = open.filter((x) => isBlocked(x, all));
  const blocked = new Set(blockers.map((x) => x.id));
  const plan = open.filter(
    (x) =>
      !blocked.has(x.id) &&
      (x.kind === 'Reunión'
        ? x.date === today && x.meetingState !== 'Pendiente de seguimiento'
        : x.date <= today || taskState(x) === 'En progreso' || taskState(x) === 'En revisión')
  );
  const title = (x: Entry) => (x.kind === 'Reunión' && x.time ? x.time + ' · ' + x.title : x.title);
  return [
    {
      label:
        days.length === 1
          ? '¿Qué hice ayer?'
          : 'Avances desde el ' + days[0].split('-').reverse().join('/'),
      lines: finished.map(title),
      empty: 'Sin cierres registrados.',
    },
    { label: '¿Qué haré hoy?', lines: plan.map(title), empty: 'Sin actividades previstas.' },
    {
      label: '¿Qué me bloquea?',
      lines: blockers.map((x) => {
        const reason =
          taskState(x) === 'Bloqueada' && x.blocker
            ? x.blocker
            : x.dependency && !all.get(x.dependency)?.done
              ? 'Dependencia pendiente'
              : '';
        return x.title + (reason ? ' — ' + reason : '');
      }),
      empty: 'Sin bloqueos registrados.',
    },
  ];
}
export function reportText(groups: ReturnType<typeof dailyReport>) {
  return groups
    .map(
      (g) => g.label + '\n' + (g.lines.length ? g.lines.map((l) => '• ' + l).join('\n') : g.empty)
    )
    .join('\n\n');
}
