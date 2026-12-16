import { captureEntry, parseCapture, type CaptureDraft } from './capture.ts';
import { active, day, normalize, type Entry } from './model.ts';
import { validDate } from './dayPlanner.ts';
import { overlap } from './planning.ts';
import { withHistory } from './workflow.ts';
import { chunks } from './backup.ts';
import { nextStamp, sameRecord, type Mutation } from './services/sync.ts';

export type Destination = CaptureDraft['kind'] | 'Nota' | 'Bandeja';
export interface IdeaPlan {
  source: Entry;
  draft: CaptureDraft;
  destination: Destination;
  included: boolean;
  notes: string[];
}

export function prepareIdea(idea: Entry, items: Entry[], today: string): IdeaPlan {
  const { draft, notes } = parseCapture(idea.title, day(0, idea.updated), items, today);
  for (const field of ['project', 'person'] as const) {
    if (!idea[field]) continue;
    if (draft[field] && draft[field] !== idea[field]) {
      notes.push(
        field === 'project'
          ? 'Se conservó el proyecto original.'
          : 'Se conservó la persona original.'
      );
    }
    draft[field] = idea[field];
  }
  return { source: { ...idea }, draft, notes, destination: draft.kind, included: true };
}

export interface BulkFields {
  project: string | null;
  person: string | null;
  date: string;
  destination: Destination | null;
}

export function assignIdeas(plans: IdeaPlan[], fields: BulkFields) {
  for (const plan of plans) {
    if (!plan.included) continue;
    if (fields.destination) plan.destination = fields.destination;
    if (fields.project !== null) plan.draft.project = fields.project;
    if (fields.person !== null) plan.draft.person = fields.person;
    if (fields.date && scheduledIdea(plan)) plan.draft.date = fields.date;
  }
}
export function scheduledIdea(plan: IdeaPlan) {
  return plan.destination === 'Tarea' || plan.destination === 'Reunión';
}

function resultOf({ source, draft, destination }: IdeaPlan): Entry {
  const { project, person } = draft;
  if (destination === 'Nota' || destination === 'Bandeja')
    return { ...source, inbox: destination === 'Bandeja', project, person };
  return {
    ...captureEntry({ ...draft, kind: destination }),
    id: source.id,
    updated: source.updated,
    details: source.details,
    ...(source.favorite ? { favorite: true } : {}),
    inbox: false,
  };
}

function validate(plan: IdeaPlan, result: Entry, index: Map<string, Entry>) {
  const { source } = plan;
  if (
    !source.inbox ||
    source.kind !== 'Nota' ||
    !active(source) ||
    !sameRecord(index.get(source.id) ?? null, source)
  )
    return 'La idea cambió o ya no está disponible. Exclúyela o vuelve a seleccionarla.';
  for (const field of ['project', 'person'] as const) {
    if (!result[field]) continue;
    const target = index.get(result[field]);
    const kind = field === 'project' ? 'Proyecto' : 'Persona';
    if (!target || target.kind !== kind || !active(target))
      return kind + ' sin disponibilidad. Cambia o quita el vínculo.';
  }
  if (!result.title.trim() || result.title.length > 150)
    return 'Escribe un título de hasta 150 caracteres.';
  if (!scheduledIdea(plan)) return '';
  if (!validDate(result.date)) return 'Elige una fecha válida.';
  if (
    (result.kind === 'Reunión' || plan.draft.time) &&
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(plan.draft.time)
  )
    return 'Elige una hora válida.';
  return '';
}

function titleKey(title: string) {
  return normalize(title)
    .replace(/[\s.,;:¡!¿?…–—-]+/gu, ' ')
    .trim();
}

export function reviewIdeas(plans: IdeaPlan[], index: Map<string, Entry>, now: number) {
  const results = new Map(index);
  const changes = plans
    .filter((p) => p.included)
    .map((plan) => {
      const record = resultOf(plan);
      results.set(record.id, record);
      return {
        plan,
        record,
        error: validate(plan, record, index),
        changed: !sameRecord(plan.source, record),
        warnings: [] as string[],
      };
    });
  const titles = new Map<string, Entry[]>();
  const meetings: Entry[] = [];
  for (const item of results.values()) {
    if (!active(item) || !['Tarea', 'Nota', 'Reunión'].includes(item.kind)) continue;
    const key = titleKey(item.title);
    if (!titles.has(key)) titles.set(key, []);
    titles.get(key)!.push(item);
    if (item.kind === 'Reunión') meetings.push(item);
  }
  for (const { plan, record, warnings } of changes) {
    const key = titleKey(record.title);
    const match =
      (key && titles.get(key)?.find((x) => x.id !== record.id)) ||
      titles.get(titleKey(plan.source.title))?.find((x) => x.inbox && x.id !== record.id);
    if (match)
      warnings.push(
        'Posible duplicado en ' + (match.inbox ? 'Bandeja' : match.kind) + ' · ' + match.title
      );
    if (!scheduledIdea(plan)) continue;
    if (
      record.date &&
      (record.date < day(0, now) ||
        (plan.draft.time && Date.parse(record.date + 'T' + plan.draft.time) < now))
    )
      warnings.push('La fecha o la hora ya pasó.');
    if (record.kind === 'Reunión') {
      const conflict = meetings.find((x) => overlap(record, x));
      if (conflict) warnings.push('Coincide con ' + conflict.title + ' · ' + conflict.time);
    }
  }
  return changes;
}

export function ideaMutations(reviews: ReturnType<typeof reviewIdeas>): Mutation[] {
  const changes: Mutation[] = [];
  for (const { record, error, changed } of reviews) {
    if (error) throw Error(error);
    if (!changed) continue;
    const next = record.kind === 'Tarea' ? withHistory(record) : record;
    const updated = nextStamp(record.updated);
    const value = { ...next, updated };
    if (new TextEncoder().encode(JSON.stringify(value)).length > 930000)
      throw Error(
        'El registro es demasiado grande. Reduce los detalles de «' + record.title + '».'
      );
    changes.push({ record: value, expected: record.updated, remove: false, extra: [] });
  }
  if (chunks(changes).length > 1)
    throw Error('La selección es demasiado grande. Organiza menos ideas a la vez.');
  return changes;
}
