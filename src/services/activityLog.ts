import { ref, shallowRef } from 'vue';
import { validEntry, validId } from '../backup';
import type { Entry } from '../model';
import type { Mutation } from './sync';

const origins = [
  'registro',
  'bandeja',
  'respaldo',
  'deshacer',
  'conflicto',
  'sincronización',
] as const;
export type Origin = (typeof origins)[number];
export type Revision = { before: Entry | null; after: Entry };
export type Activity = { id: string; at: number; origin: Origin; rows: Revision[] };
const limit = 100;
const sessionBytes = 2000000;

function validActivity(event: Activity) {
  if (
    !event ||
    !validId(event.id) ||
    !Number.isSafeInteger(event.at) ||
    event.at <= 0 ||
    !origins.includes(event.origin) ||
    !Array.isArray(event.rows) ||
    !event.rows.length
  )
    return false;
  const ids = new Set<string>();
  return event.rows.every(({ before, after }) => {
    if (!validEntry(after) || ids.has(after.id)) return false;
    ids.add(after.id);
    return (
      before === null ||
      (validEntry(before) && before.id === after.id && before.updated < after.updated)
    );
  });
}

// The journal is local to a tab. Its storage may fail independently of a successful write.
export function createActivityLog(key: string) {
  const events = shallowRef<Activity[]>([]);
  const warning = ref('');
  const sizes = new WeakMap<Activity, number>();
  function size(event: Activity) {
    if (!sizes.has(event))
      sizes.set(event, new TextEncoder().encode(JSON.stringify(event)).length + 1);
    return sizes.get(event)!;
  }
  function load() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? '[]', (field, value) => {
        if (['__proto__', 'constructor', 'prototype'].includes(field)) throw Error();
        return value;
      });
      if (!Array.isArray(saved) || saved.length > limit) {
        warning.value = 'No se pudo leer el historial de esta pestaña.';
        return;
      }
      events.value = saved.filter((event) => {
        try {
          return validActivity(event);
        } catch {
          return false;
        }
      });
      warning.value =
        events.value.length === saved.length
          ? ''
          : 'Se omitieron operaciones dañadas del historial.';
    } catch {
      warning.value = 'No se pudo leer el historial de esta pestaña.';
    }
  }
  function replace(next: Activity[]) {
    let bytes = 2;
    const keep: Activity[] = [];
    const persisted: Activity[] = [];
    let large = false;
    for (const event of next.slice(0, limit)) {
      const length = size(event);
      if (length + 2 > sessionBytes) {
        // Keep one oversized operation in memory without evicting smaller saved changes.
        if (!large) keep.push(event);
        large = true;
        continue;
      }
      if (bytes + length > sessionBytes) break;
      bytes += length;
      keep.push(event);
      persisted.push(event);
    }
    events.value = keep;
    warning.value = '';
    try {
      if (!persisted.length) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, JSON.stringify(persisted));
      if (large)
        warning.value = 'El lote de mayor tamaño solo estará disponible hasta recargar la página.';
    } catch {
      warning.value =
        'El historial podría perderse al recargar. Revisa el almacenamiento del navegador.';
      try {
        sessionStorage.removeItem(key);
      } catch {}
    }
  }
  function forget(ids: Set<string>) {
    const remaining = events.value.filter((e) => !e.rows.some((row) => ids.has(row.after.id)));
    if (remaining.length !== events.value.length) replace(remaining);
  }
  function prune(current: Map<string, Entry>) {
    const removed = new Set<string>();
    for (const event of events.value)
      for (const { after } of event.rows) if (!current.has(after.id)) removed.add(after.id);
    if (removed.size) forget(removed);
  }
  function record(changes: Mutation[], previous: (Entry | null)[], origin: Origin) {
    try {
      const deleted = new Set(changes.filter((c) => c.remove).map((c) => c.record.id));
      if (deleted.size) forget(deleted);
      const rows = changes.flatMap((change, i) =>
        change.remove
          ? []
          : [
              { before: previous[i], after: change.record },
              ...change.extra.map((after) => ({ before: null, after })),
            ]
      );
      if (!rows.length) return;
      // Detach the versions from reactive forms and live snapshots.
      const event: Activity = {
        id: crypto.randomUUID(),
        at: Date.now(),
        origin,
        rows: JSON.parse(JSON.stringify(rows)),
      };
      replace([event, ...events.value]);
    } catch {
      warning.value = 'El cambio se guardó, pero no se pudo añadir al historial.';
    }
  }
  return { events, warning, load, record, prune, clear: () => replace([]) };
}
