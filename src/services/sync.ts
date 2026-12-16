import type { Entry } from '../model';
export type Mutation = {
  record: Entry;
  expected: number | null;
  remove: boolean;
  extra: Entry[];
  match?: Entry;
};
export type Conflict = { change: Mutation; remote: Entry | null };
export class VersionConflict extends Error {
  readonly remote: Entry | null;
  constructor(remote: Entry | null) {
    super('El registro cambió en otro dispositivo.');
    this.remote = remote;
  }
}
export function nextStamp(version: number) {
  return Math.max(Date.now(), version + 1);
}
// Firestore can return the same fields in a different order, including nested maps.
function canonical(value: Entry) {
  return JSON.stringify(value, (_, field) =>
    field && typeof field === 'object' && !Array.isArray(field)
      ? Object.fromEntries(
          Object.keys(field)
            .sort()
            .map((key) => [key, field[key]])
        )
      : field
  );
}
export function sameRecord(a: Entry | null, b: Entry) {
  return !!a && a.updated === b.updated && canonical(a) === canonical(b);
}
export function validateVersion(change: Mutation, current: Entry | null) {
  if (
    (current?.updated ?? null) !== change.expected ||
    (change.match && !sameRecord(current, change.match))
  )
    throw new VersionConflict(current);
}
export function projectChanges(items: Map<string, Entry>, changes: Mutation[]) {
  const view = new Map(items);
  for (const { record, extra, remove } of changes) {
    if (remove) view.delete(record.id);
    else view.set(record.id, record);
    for (const other of extra) view.set(other.id, other);
  }
  return [...view.values()];
}
export function copyConflict(item: Entry): Entry {
  const {
    agreementId,
    meetingId,
    seriesId,
    nextTask,
    github,
    calendarLink,
    archived,
    deletedAt,
    ...source
  } = item;
  return {
    ...source,
    id: crypto.randomUUID(),
    title: ('Copia · ' + item.title).slice(0, 150),
    updated: Date.now(),
    excludeDaily: !!item.excludeDaily || !!meetingId,
  };
}
