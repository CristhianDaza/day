import { kinds, templates, taskStates, meetingStates, scheduled, type Entry } from './model.ts';
import { availabilityError } from './schedule.ts';
import { nextStamp, type Mutation } from './services/sync.ts';
const format = 'daily.workspace';
export function exportJSON(
  rows: Entry[],
  preferences?: import('./settingsBackup.ts').SettingsBackup
) {
  return JSON.stringify(
    {
      format,
      version: preferences ? 2 : 1,
      createdAt: new Date().toISOString(),
      entries: rows,
      preferences,
    },
    null,
    2
  );
}
export const validId = (id: unknown) =>
  typeof id === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(id) && !/^__.*__$/.test(id);
const date = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s;
const text = (v: unknown) => typeof v === 'string';
const positive = (n: unknown) => Number.isSafeInteger(n) && Number(n) > 0;
const object = (x: unknown) => !!x && typeof x === 'object' && !Array.isArray(x);
function noteContent(x: Entry | NonNullable<Entry['versions']>[number]) {
  if (x.document) {
    const doc = JSON.parse(x.document);
    if (doc.type !== 'doc' || !Array.isArray(doc.content)) return false;
  }
  if (x.references && (!Array.isArray(x.references) || !x.references.every(validId))) return false;
  if (
    x.decision &&
    !['status', 'date', 'context', 'alternatives', 'rationale', 'consequences'].every((k) =>
      text(Reflect.get(x.decision!, k))
    )
  )
    return false;
  return true;
}
export function validEntry(x: Entry) {
  if (
    !object(x) ||
    !validId(x.id) ||
    !kinds.includes(x.kind) ||
    !positive(x.updated) ||
    typeof x.done !== 'boolean'
  )
    return false;
  if (
    ![x.title, x.details, x.date, x.time, x.person, x.project, x.priority].every(text) ||
    !x.title.trim() ||
    x.title.length > 150
  )
    return false;
  if (
    ![x.archived, x.inbox, x.excludeDaily, x.favorite].every(
      (v) => v === undefined || typeof v === 'boolean'
    )
  )
    return false;
  if (
    ![
      x.technologies,
      x.goals,
      x.strengths,
      x.privateNotes,
      x.role,
      x.mitigation,
      x.start,
      x.photo,
      x.reminder,
      x.blocker,
      x.template,
      x.followUp,
      x.target,
      x.color,
      x.document,
    ].every((v) => v === undefined || text(v))
  )
    return false;
  if (![x.deletedAt, x.completedAt].every((n) => n == null || positive(n))) return false;
  if (
    ![x.duration, x.estimate, x.repeatCount].every(
      (n) => n === undefined || n === '' || positive(n)
    )
  )
    return false;
  if ((x.duration && x.duration > 1440) || (x.repeatCount && x.repeatCount > 12)) return false;
  if (x.kind !== 'Nota' && (x.sprint || x.inbox || x.blueprint || x.decision)) return false;
  if (x.tracking && !['Riesgo', 'Deuda técnica'].includes(x.tracking)) return false;
  if (x.recurrence && !['Diaria', 'Semanal', 'Mensual'].includes(x.recurrence)) return false;
  if (x.repeatMeeting && !['Diaria', 'Semanal', 'Mensual'].includes(x.repeatMeeting)) return false;
  if ((scheduled(x.kind) && !date(x.date)) || (x.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(x.time)))
    return false;
  if (
    (x.taskState && !taskStates.includes(x.taskState)) ||
    (x.meetingState && !meetingStates.includes(x.meetingState)) ||
    (x.template && !Object.hasOwn(templates, x.template))
  )
    return false;
  if (x.photo && !/^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(x.photo))
    return false;
  if (
    x.calendarLink &&
    (!text(x.calendarLink.eventId) ||
      !/^[\w-]+$/.test(x.calendarLink.eventId) ||
      !text(x.calendarLink.etag) ||
      !text(x.calendarLink.signature))
  )
    return false;
  if (
    x.github &&
    (!/^[\w.-]+\/[\w.-]+$/.test(x.github.repo) ||
      !positive(x.github.number) ||
      !['PR', 'Issue'].includes(x.github.type))
  )
    return false;
  if (
    x.sprint &&
    (!date(x.sprint.start) ||
      !date(x.sprint.end) ||
      x.sprint.start > x.sprint.end ||
      ![x.sprint.goal, x.sprint.wins, x.sprint.improve, x.sprint.actions].every(text) ||
      !Array.isArray(x.sprint.tasks) ||
      !x.sprint.tasks.every(validId))
  )
    return false;
  for (const values of [x.steps, x.agreements]) {
    if (
      values !== undefined &&
      (!Array.isArray(values) ||
        !values.every((s) => s && validId(s.id) && text(s.title) && typeof s.done === 'boolean'))
    )
      return false;
  }
  if (x.availability !== undefined && (x.kind !== 'Persona' || availabilityError(x.availability)))
    return false;
  if (
    x.growth !== undefined &&
    (!Array.isArray(x.growth) ||
      !x.growth.every(
        (g) =>
          g &&
          validId(g.id) &&
          text(g.title) &&
          text(g.action) &&
          date(g.target) &&
          Number.isFinite(g.progress)
      ))
  )
    return false;
  if (
    x.logs !== undefined &&
    (!Array.isArray(x.logs) ||
      !x.logs.every(
        (l) =>
          l &&
          validId(l.id) &&
          positive(l.seconds) &&
          positive(l.at) &&
          ['Manual', 'Libre', 'Pomodoro'].includes(l.mode)
      ))
  )
    return false;
  if (
    x.history !== undefined &&
    (!Array.isArray(x.history) ||
      !x.history.every((h) => h && positive(h.at) && text(h.description)))
  )
    return false;
  if (x.tags !== undefined && (!Array.isArray(x.tags) || !x.tags.every(text))) return false;
  if (x.members !== undefined && (!Array.isArray(x.members) || !x.members.every(validId)))
    return false;
  if (
    x.versions !== undefined &&
    (!Array.isArray(x.versions) ||
      !x.versions.every(
        (v) => v && positive(v.at) && text(v.title) && text(v.details) && noteContent(v)
      ))
  )
    return false;
  if (x.blueprint && !['Tarea', 'Reunión', 'Nota'].includes(x.blueprint)) return false;
  if (
    ![x.person, x.project, x.dependency, x.meetingId, x.agreementId, x.nextTask].every(
      (id) => !id || validId(id)
    )
  )
    return false;
  return noteContent(x) && new TextEncoder().encode(JSON.stringify(x)).length <= 930000;
}
export function readBackup(raw: string): { entries: Entry[]; preferences?: unknown } {
  const data = JSON.parse(raw, (key, value) => {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) throw Error('Campo inválido.');
    return value;
  });
  if (
    data?.format !== format ||
    ![1, 2].includes(data.version) ||
    (data.version === 2 && !object(data.preferences)) ||
    !Array.isArray(data.entries)
  )
    throw Error('El archivo no es un respaldo de Daily compatible.');
  const seen = new Set();
  for (const [i, x] of data.entries.entries()) {
    if (!validEntry(x) || seen.has(x.id))
      throw Error('Registro inválido o repetido en la posición ' + (i + 1) + '.');
    seen.add(x.id);
  }
  return { entries: data.entries, preferences: data.version === 2 ? data.preferences : undefined };
}
export function parseBackup(raw: string) {
  return readBackup(raw).entries;
}
export function restorePlan(rows: Entry[], current: Entry[], replace = false) {
  const index = new Map(current.map((x) => [x.id, x]));
  const changes: Mutation[] = [];
  let overlaps = 0;
  for (const record of rows) {
    const old = index.get(record.id);
    if (old) {
      overlaps++;
      if (!replace) continue;
    }
    changes.push({
      record: { ...record, updated: nextStamp(Math.max(old?.updated ?? 0, record.updated)) },
      expected: old?.updated ?? null,
      extra: [],
      remove: false,
    });
  }
  return { changes, overlaps, missing: rows.length - overlaps };
}
export function chunks(changes: Mutation[]) {
  const groups: Mutation[][] = [];
  let size = 0;
  for (const x of changes) {
    const length = new TextEncoder().encode(JSON.stringify(x)).length;
    if (!groups.length || size + length > 7000000 || groups.at(-1)!.length >= 350) {
      groups.push([]);
      size = 0;
    }
    groups.at(-1)!.push(x);
    size += length;
  }
  return groups;
}
