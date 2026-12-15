import test from 'node:test';
import assert from 'node:assert/strict';
import { seed, entry, day } from '../src/model.ts';
import { exportJSON, parseBackup, restorePlan, chunks } from '../src/backup.ts';
import {
  compareCalendar,
  eventFields,
  fromGoogle,
  linked,
  writeCalendar,
  listCalendar,
} from '../src/services/calendar.ts';
import { validateVersion, VersionConflict, copyConflict } from '../src/services/sync.ts';
const today = '2026-12-15';
const meeting = {
  ...entry('Reunión', 'Planning', today),
  time: '09:30',
  duration: 45,
  details: 'Apuntes privados',
};
const event = { ...eventFields(meeting), id: 'g12345', etag: '"v1"', organizer: { self: true } };
test('El respaldo conserva los registros y no envía sesiones ni secretos', () => {
  const sample = seed();
  const data = parseBackup(exportJSON(sample));
  assert.deepEqual(data, sample);
  assert.equal(restorePlan(data, sample).changes.length, 0);
  const plan = restorePlan(data, sample.slice(1), true);
  assert.equal(plan.missing, 1);
  assert.equal(plan.changes[0].expected, null);
  assert.equal(plan.changes[1].expected, sample[1].updated);
  assert.equal(chunks(Array(351).fill(plan.changes[1])).length, 2);
});
test('Rechaza formatos, identificadores, fechas, campos y recursos inválidos antes de escribir', () => {
  assert.throws(() => parseBackup('{}'));
  assert.throws(() => parseBackup(exportJSON([meeting, meeting])));
  for (const field of [
    { id: 'users/other' },
    { date: '2026-02-30' },
    { title: 3 },
    { steps: [null] },
    { members: 'a' },
    { document: 'bad' },
    { sprint: {} },
    { photo: 'https://outside.invalid' },
  ])
    assert.throws(() => parseBackup(exportJSON([{ ...meeting, ...field }])));
});
test('Una versión desactualizada o eliminada requiere revisión y la copia no hereda vínculos externos', () => {
  const item = linked(meeting, event);
  assert.throws(() => validateVersion({ expected: item.updated }, null), VersionConflict);
  assert.throws(() => validateVersion({ expected: item.updated - 1 }, item), VersionConflict);
  assert.doesNotThrow(() => validateVersion({ expected: item.updated }, item));
  const copy = copyConflict(item);
  assert.notEqual(copy.id, item.id);
  assert.equal(copy.calendarLink, undefined);
  assert.equal(copy.details, item.details);
});
test('Calendar distingue ediciones simultáneas sin cambiar el detalle privado', () => {
  const original = linked(meeting, event);
  const local = { ...original, title: 'Cambió en Daily' };
  const changed = { ...event, etag: '"v2"', summary: 'Cambió en Google' };
  const [row] = compareCalendar([local], [changed], today, today);
  assert.equal(row.state, 'Cambio en ambos');
  assert.ok(row.push && row.pull);
  assert.equal(row.incoming.details, meeting.details);
  assert.equal(row.incoming.id, local.id);
  assert.equal(row.incoming.title, changed.summary);
  assert.equal(compareCalendar([row.incoming], [changed], today, today)[0].push, false);
});
test('No exporta sesiones privadas ni acuerdos. No modifica eventos con invitados', () => {
  const one = { ...meeting, template: '1:1' };
  const linkedTask = { ...entry('Tarea', 'Privada', today), meetingId: one.id };
  assert.deepEqual(
    compareCalendar([one, linkedTask], [{ ...event, visibility: 'private' }], today, today),
    []
  );
  const [row] = compareCalendar(
    [{ ...linked(meeting, event), title: 'Otro' }],
    [{ ...event, attendees: [{}] }],
    today,
    today
  );
  assert.equal(row.push, false);
  assert.equal(fromGoogle({ ...event, status: 'cancelled' }), null);
  assert.equal(fromGoogle({ ...event, summary: '1:1 Privada' }), null);
});
test('Eventos de día completo se convierten en tareas y conservan la fecha local', () => {
  const task = entry('Tarea', 'Viernes', today);
  const data = { ...event, ...eventFields(task) };
  assert.equal(fromGoogle(data).date, today);
  assert.equal(fromGoogle(data).kind, 'Tarea');
  assert.equal(fromGoogle({ ...data, end: { date: '2026-12-18' } }), null);
});
test('Calendar protege la actualización con ETag y limita el contenido compartido', async (t) => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    requests.push({ url, opts });
    return Response.json(event);
  });
  await writeCalendar('token', meeting);
  await writeCalendar('token', meeting, event);
  const created = JSON.parse(requests[0].opts.body);
  assert.match(created.id, /^[0-9a-v]+$/);
  assert.equal(created.details, undefined);
  assert.deepEqual(JSON.parse(requests[1].opts.body), eventFields(meeting));
  assert.equal(requests[1].opts.headers['If-Match'], event.etag);
  assert.equal(requests[1].opts.method, 'PATCH');
});
test('Calendar solicita todas las páginas y trata un cambio remoto como conflicto', async (t) => {
  let i = 0;
  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      [
        Response.json({ items: [event], nextPageToken: 'next' }),
        Response.json({ items: [event] }),
        new Response('', { status: 412 }),
      ][i++]
  );
  assert.equal((await listCalendar('token', today, today)).length, 2);
  await assert.rejects(writeCalendar('token', meeting, event), /cambió/);
});
