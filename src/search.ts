import { validId } from './backup.ts';
import { validDate } from './dayPlanner.ts';
import {
  active,
  byDate,
  day,
  normalize,
  search,
  searchFields,
  type Entry,
  type Kind,
} from './model.ts';

export type Category = Kind | 'Decisión' | 'Sprint' | 'Idea' | 'Plantilla';
export const categories: Record<Category, string> = {
  Tarea: 'Tareas',
  ['Reunión']: 'Reuniones',
  Nota: 'Notas',
  Proyecto: 'Proyectos',
  Persona: 'Personas',
  ['Decisión']: 'Decisiones',
  Sprint: 'Sprints',
  Idea: 'Bandeja',
  Plantilla: 'Plantillas',
};

export type SearchFilters = Partial<
  Record<'q' | 'tipo' | 'proyecto' | 'persona' | 'desde' | 'hasta' | 'fecha', string>
>;
export function category(item: Entry): Category {
  if (item.blueprint) return 'Plantilla';
  if (item.inbox) return 'Idea';
  if (item.sprint) return 'Sprint';
  if (item.decision) return 'Decisión';
  return item.kind;
}

export function searchFilters(raw: unknown): SearchFilters {
  const f: SearchFilters = {};
  if (!raw || typeof raw !== 'object') return f;
  const value = raw as SearchFilters;
  if (typeof value.q === 'string' && normalize(value.q)) f.q = value.q.trim();
  if (typeof value.tipo === 'string' && Object.hasOwn(categories, value.tipo)) f.tipo = value.tipo;
  if (validId(value.proyecto)) f.proyecto = value.proyecto;
  if (validId(value.persona)) f.persona = value.persona;
  if (validDate(value.desde)) f.desde = value.desde;
  if (validDate(value.hasta)) f.hasta = value.hasta;
  if (value.fecha === 'edicion' && (f.desde || f.hasta)) f.fecha = 'edicion';
  return f;
}

export function rangeError(f: SearchFilters) {
  return !!(f.desde && f.hasta && f.desde > f.hasta);
}
export function canSaveSearch(f: SearchFilters) {
  return Object.keys(f).length > 0 && !rangeError(f);
}
export function availableSearch(f: SearchFilters, index: ReadonlyMap<string, Entry>) {
  const linked = (id: string | undefined, kind: string) => {
    if (!id) return true;
    const item = index.get(id);
    return !!item && item.kind === kind && active(item);
  };
  return linked(f.proyecto, 'Proyecto') && linked(f.persona, 'Persona');
}
export function searchLabel(f: SearchFilters, index: ReadonlyMap<string, Entry>) {
  return [
    f.q,
    f.tipo && categories[f.tipo as Category],
    f.proyecto && (index.get(f.proyecto)?.title || 'Proyecto no disponible'),
    f.persona && (index.get(f.persona)?.title || 'Persona no disponible'),
    f.fecha && 'Edición',
    f.desde && 'Desde ' + f.desde,
    f.hasta && 'Hasta ' + f.hasta,
  ]
    .filter(Boolean)
    .join(' · ');
}

function inRange(x: Entry, f: SearchFilters) {
  if (!f.desde && !f.hasta) return true;
  const edited = f.fecha === 'edicion';
  const start = edited
    ? day(0, x.updated)
    : x.sprint?.start || x.decision?.date || x.target || x.followUp || x.date;
  const end = !edited && x.sprint ? x.sprint.end : start;
  return !!start && !!end && (!f.desde || end >= f.desde) && (!f.hasta || start <= f.hasta);
}

export function findRecords(items: Entry[], index: Map<string, Entry>, f: SearchFilters) {
  if (!canSaveSearch(f) || !availableSearch(f, index)) return [];
  const people = new Set(f.proyecto ? index.get(f.proyecto)?.members : []);
  const projects = new Set<string>();
  if (f.proyecto || f.persona) {
    for (const x of items) {
      if (!active(x) || x.kind !== 'Tarea' || !x.project || !x.person) continue;
      if (x.project === f.proyecto) people.add(x.person);
      if (x.person === f.persona) projects.add(x.project);
    }
  }
  const matches = items.filter(
    (x) =>
      active(x) &&
      (!f.tipo || category(x) === f.tipo) &&
      (!f.proyecto ||
        x.project === f.proyecto ||
        x.id === f.proyecto ||
        (x.kind === 'Persona' && people.has(x.id))) &&
      (!f.persona ||
        x.person === f.persona ||
        x.id === f.persona ||
        x.members?.includes(f.persona) ||
        (x.kind === 'Proyecto' && projects.has(x.id))) &&
      inRange(x, f)
  );
  return f.q ? search(matches, index, f.q) : matches.sort(byDate);
}

// Map normalized offsets back to the original string, including combining accents.
export function matchParts(text: string, query: string, excerpt = false) {
  const q = normalize(query);
  const plain = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const start = q ? plain.indexOf(q) : -1;
  if (start < 0) return [{ text, hit: false }];
  const offsets: number[] = [];
  if (text.length !== plain.length) {
    let pos = 0;
    for (const char of text) {
      const width = char
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '').length;
      for (let i = 0; i < width; i++) offsets.push(pos);
      pos += char.length;
    }
    offsets.push(pos);
  }
  const offset = (at: number) => offsets[at] ?? at;
  const from = excerpt ? Math.max(0, start - 32) : 0;
  const to = excerpt ? Math.min(plain.length, start + q.length + 100) : plain.length;
  const parts = [];
  let cursor = from;
  if (from > 0) parts.push({ text: '…', hit: false });
  for (let i = start; i >= 0 && i + q.length <= to; i = plain.indexOf(q, cursor)) {
    if (i > cursor) parts.push({ text: text.slice(offset(cursor), offset(i)), hit: false });
    cursor = i + q.length;
    parts.push({ text: text.slice(offset(i), offset(cursor)), hit: true });
  }
  if (cursor < to) parts.push({ text: text.slice(offset(cursor), offset(to)), hit: false });
  if (to < plain.length) parts.push({ text: '…', hit: false });
  return parts;
}
export function matchContext(item: Entry, index: ReadonlyMap<string, Entry>, query: string) {
  const q = normalize(query);
  if (!q || normalize(item.title).includes(q)) return '';
  const fields = searchFields(item, index);
  return fields.find((field) => normalize(field).includes(q)) ?? fields.join(' ');
}
