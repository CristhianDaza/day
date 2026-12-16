import { day, normalize, type Entry } from './model.ts';
import { nextStamp, sameRecord, type Mutation } from './services/sync.ts';
import type { Activity, Revision } from './services/activityLog.ts';
import { weekdays } from './schedule.ts';
import { validateTask } from './workflow.ts';
import { chunks } from './backup.ts';

export function actionLabel(event: Activity) {
  const { before, after } = event.rows[0];
  switch (event.origin) {
    case 'bandeja':
      return 'Organización de ideas';
    case 'respaldo':
      return 'Restauración de respaldo';
    case 'deshacer':
      return 'Cambio deshecho';
    case 'conflicto':
      return 'Conflicto resuelto';
    case 'sincronización':
      return 'Cambio sincronizado';
  }
  if (!before) return event.rows.length > 1 ? 'Creación en serie' : 'Creación';
  if (after.deletedAt && !before.deletedAt) return 'Envío a la papelera';
  if (after.archived && !before.archived) return 'Archivo';
  if ((before.deletedAt && !after.deletedAt) || (before.archived && !after.archived))
    return 'Restauración';
  if (before.kind !== after.kind || before.inbox !== after.inbox) return 'Conversión';
  if (before.done !== after.done) return after.done ? 'Finalización' : 'Reapertura';
  if (!!before.favorite !== !!after.favorite)
    return after.favorite ? 'Añadido a favoritos' : 'Retirado de favoritos';
  return 'Edición';
}

export const emptyFilters = () => ({ query: '', from: '', to: '', project: '', kind: '' });
export function projectId(item: Entry) {
  return item.kind === 'Proyecto' ? item.id : item.project;
}
export function matchesActivity(event: Activity, filters: ReturnType<typeof emptyFilters>) {
  const date = day(0, event.at);
  if ((filters.from && date < filters.from) || (filters.to && date > filters.to)) return false;
  const query = normalize(filters.query);
  return event.rows.some(({ before, after }) =>
    [before, after].some(
      (item) =>
        item &&
        (!filters.project || projectId(item) === filters.project) &&
        (!filters.kind ||
          (filters.kind === 'Bandeja' ? item.inbox : !item.inbox && item.kind === filters.kind)) &&
        (!query || normalize(item.title).includes(query))
    )
  );
}

const labels: Partial<Record<keyof Entry, string>> = {
  title: 'Título',
  kind: 'Tipo',
  details: 'Detalles',
  date: 'Fecha',
  time: 'Hora',
  person: 'Responsable',
  project: 'Proyecto',
  done: 'Completado',
  priority: 'Prioridad',
  favorite: 'Favorito',
  deletedAt: 'Papelera',
  archived: 'Archivado',
  inbox: 'En Bandeja',
  document: 'Contenido de la nota',
  references: 'Referencias',
  decision: 'Decisión',
  sprint: 'Sprint',
  steps: 'Subtareas',
  taskState: 'Estado de tarea',
  meetingState: 'Estado de reunión',
  reminder: 'Recordatorio',
  tags: 'Etiquetas',
  start: 'Inicio',
  estimate: 'Estimación',
  dependency: 'Dependencia',
  blocker: 'Bloqueo',
  recurrence: 'Repetición',
  nextTask: 'Siguiente tarea',
  logs: 'Tiempo registrado',
  completedAt: 'Cierre',
  duration: 'Duración',
  agreements: 'Acuerdos',
  members: 'Equipo',
  role: 'Rol',
  privateNotes: 'Notas privadas',
  technologies: 'Tecnologías',
  goals: 'Objetivos',
  strengths: 'Fortalezas',
  followUp: 'Seguimiento',
  photo: 'Foto',
  target: 'Meta',
  color: 'Color',
  tracking: 'Seguimiento',
  mitigation: 'Mitigación',
  excludeDaily: 'Excluir de Mi Daily',
  blueprint: 'Plantilla',
  template: 'Agenda',
  availability: 'Disponibilidad',
  growth: 'Desarrollo',
  meetingId: 'Reunión',
  agreementId: 'Acuerdo',
  seriesId: 'Serie',
  repeatMeeting: 'Frecuencia',
  repeatCount: 'Repeticiones',
  github: 'GitHub',
  calendarLink: 'Google Calendar',
};
function display(field: keyof Entry, item: Entry | null, index: Map<string, Entry>): string {
  const value = item?.[field];
  if (value == null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (typeof value === 'number' && (field === 'completedAt' || field === 'deletedAt'))
    return new Date(value).toLocaleString('es-CO');
  if (field === 'photo') return 'Foto de perfil';
  if (field === 'calendarLink') return 'Evento vinculado';
  if (field === 'document') return item?.details || 'Nota con formato';
  if (
    ['project', 'person', 'meetingId', 'dependency', 'nextTask', 'seriesId'].includes(field) &&
    typeof value === 'string'
  )
    return index.get(value)?.title ?? 'Registro no disponible';
  if (Array.isArray(value))
    return (
      value
        .map((part) => {
          if (typeof part === 'string')
            return field === 'tags' ? part : (index.get(part)?.title ?? 'Registro no disponible');
          if ('done' in part) return (part.done ? '✓ ' : '○ ') + part.title;
          if ('seconds' in part) return part.mode + ' · ' + part.seconds + ' s';
          if ('target' in part)
            return part.title + ' · ' + part.action + ' · ' + part.progress + ' / ' + part.target;
          return JSON.stringify(part);
        })
        .join('\n') || '—'
    );
  if (typeof value === 'object') {
    if ('repo' in value) return value.repo + ' · ' + value.type + ' #' + value.number;
    if ('schedule' in value) {
      const schedule = value.schedule;
      return [
        weekdays
          .filter((d) => schedule.days.includes(d.id))
          .map((d) => d.name)
          .join(', '),
        schedule.start + ' – ' + schedule.end,
        ...schedule.breaks.map((b) => 'Descanso · ' + b.start + ' – ' + b.end),
        ...value.absences.map((a) => 'Ausencia · ' + a.start + ' – ' + a.end),
      ].join('\n');
    }
    if ('tasks' in value)
      return [
        value.start + ' – ' + value.end,
        value.goal,
        ...value.tasks.map((id) => index.get(id)?.title ?? 'Tarea no disponible'),
        value.wins,
        value.improve,
        value.actions,
      ]
        .filter(Boolean)
        .join('\n');
    if ('status' in value)
      return [
        value.status,
        value.date,
        value.context,
        value.alternatives,
        value.rationale,
        value.consequences,
      ]
        .filter(Boolean)
        .join('\n');
  }
  return String(value);
}
export function differences({ before, after }: Revision, index: Map<string, Entry>) {
  const fields = Object.keys(labels) as (keyof Entry)[];
  return fields
    .filter((field) => {
      const a = before?.[field],
        b = after[field];
      if (!before && (!b || (Array.isArray(b) && !b.length))) return false;
      if (field === 'document' && before?.details !== after.details) return false;
      return JSON.stringify(a) !== JSON.stringify(b);
    })
    .map((field) => ({
      field,
      label: labels[field],
      before: display(field, before, index),
      after: display(field, after, index),
    }));
}

function links(item: Entry) {
  return [
    item.project,
    item.person,
    item.meetingId,
    item.dependency,
    item.nextTask,
    ...(item.members ?? []),
    ...(item.sprint?.tasks ?? []),
    ...(item.references ?? []),
  ].filter((id): id is string => !!id);
}

// Evaluate the whole projected state so a series can be moved to the trash together.
export function undoPlan(event: Activity, index: Map<string, Entry>) {
  const records = new Map(index);
  const changed = new Set<string>();
  const removed = new Set<string>();
  const changes: Mutation[] = [];
  for (const { before, after } of event.rows) {
    const current = index.get(after.id);
    if (changed.has(after.id) || !current || !sameRecord(current, after))
      throw Error(
        '«' +
          after.title +
          '» cambió después o ya no está disponible. No se puede deshacer esta operación.'
      );
    changed.add(after.id);
    const updated = nextStamp(after.updated);
    if (!before && after.deletedAt) throw Error('El registro creado ya está en la papelera.');
    const record = before ? { ...before, updated } : { ...after, deletedAt: updated, updated };
    if (record.deletedAt || record.kind !== after.kind || (record.inbox && !after.inbox))
      removed.add(record.id);
    records.set(record.id, record);
    changes.push({ record, expected: after.updated, remove: false, extra: [], match: after });
  }
  for (const item of records.values()) {
    if (changed.has(item.id) && item.deletedAt) continue;
    const references = links(item);
    if (references.some((id) => removed.has(id)))
      throw Error(
        '«' +
          item.title +
          '» tiene un vínculo que quedaría roto. Revisa sus relaciones antes de deshacer.'
      );
    if (!changed.has(item.id)) {
      if (
        item.kind === 'Tarea' &&
        item.done &&
        item.dependency &&
        changed.has(item.dependency) &&
        !records.get(item.dependency)?.done &&
        index.get(item.dependency)?.done
      )
        throw Error('«' + item.title + '» ya se completó y depende de esta tarea.');
      continue;
    }
    if (
      references.some((id) => !records.has(id) || records.get(id)?.deletedAt) ||
      (item.project && records.get(item.project)?.kind !== 'Proyecto') ||
      (item.person && records.get(item.person)?.kind !== 'Persona') ||
      (item.meetingId && records.get(item.meetingId)?.kind !== 'Reunión') ||
      item.members?.some((id) => records.get(id)?.kind !== 'Persona') ||
      item.sprint?.tasks.some((id) => records.get(id)?.kind !== 'Tarea')
    )
      throw Error('Falta un registro vinculado a «' + item.title + '». Restáuralo primero.');
    if (item.kind === 'Tarea') {
      const issue = validateTask(item, records);
      if (issue) throw Error(issue);
      if (
        item.agreementId &&
        [...records.values()].some(
          (other) =>
            other.id !== item.id &&
            other.agreementId === item.agreementId &&
            other.meetingId === item.meetingId
        )
      )
        throw Error('Ya hay una tarea para este acuerdo.');
    }
  }
  if (chunks(changes.map(({ match, ...change }) => change)).length > 1)
    throw Error('Los cambios superan el tamaño de una operación segura.');
  return changes;
}
