import test from 'node:test';
import assert from 'node:assert/strict';
import { entry } from '../src/model.ts';
import { availabilityError, defaultSchedule } from '../src/schedule.ts';
import { assessLoad, teamCapacity, assignmentOptions } from '../src/teamCapacity.ts';
import { parseBackup, exportJSON } from '../src/backup.ts';

const today = '2026-12-15';
const tomorrow = '2026-12-16';
const now = new Date(today + 'T08:30').getTime();
const profile = (id = 'ana') => ({ ...entry('Persona', id), id });
const task = (estimate, extra = {}) => ({
  ...entry('Tarea', 'Entrega', today, 'p', 'ana'),
  estimate,
  ...extra,
});
const meeting = (time, duration, extra = {}) => ({
  ...entry('Reunión', 'Cita', today, 'p', 'ana'),
  time,
  duration,
  ...extra,
});
const custom = () => ({
  schedule: { ...defaultSchedule(), end: '12:00', breaks: [{ start: '09:00', end: '09:30' }] },
  absences: [{ start: tomorrow, end: '2026-12-17' }],
});
const report = (items, period = 7) =>
  teamCapacity(
    items,
    items.filter((x) => x.kind === 'Persona'),
    new Map(items.map((x) => [x.id, x])),
    now,
    period
  );

test('recorta hoy, cruces, descansos y ausencias inclusivas sin revelar detalles de reuniones', () => {
  const ana = { ...profile(), availability: custom() };
  const {
    rows: [row],
  } = report([
    ana,
    meeting('08:15', 60),
    meeting('09:15', 45),
    meeting('10:00', undefined, { template: '1:1', title: 'Privado' }),
    meeting('11:00', 60, { person: 'otra' }),
    meeting('11:00', 60, { meetingState: 'Cancelada' }),
    meeting('10:30', 30, { done: true }),
  ]);
  assert.deepEqual(
    row.days.map((d) => d.minutes),
    [90, 0, 0, 210, 0, 0, 210]
  );
  assert.equal(row.capacity, 510);
  assert.equal(row.days[2].reason, 'Ausencia');
  assert.equal(JSON.stringify(row.days).includes('Privado'), false);
});
test('la jornada de referencia admite perfiles antiguos y omite el tiempo ya transcurrido', () => {
  const [row] = report([profile()], 1).rows;
  assert.equal(row.capacity, 510);
  assert.equal(row.demand, 0);
  assert.equal(row.margin, 510);
});
test('detecta déficit de plazo aunque quede margen en la semana y respeta el inicio', () => {
  const days = [
    { date: today, minutes: 60 },
    { date: tomorrow, minutes: 30 },
    { date: '2026-12-17', minutes: 480 },
  ];
  const result = assessLoad(days, [
    task(60, { date: tomorrow, start: tomorrow }),
    task(90, { date: '2026-12-14' }),
  ]);
  assert.equal(result.demand, 150);
  assert.equal(result.shortfall, 60);
  assert.equal(result.firstMiss, today);
  assert.deepEqual(
    result.slots.map((d) => d.used),
    [60, 30, 0]
  );
});
test('considera todos los proyectos, incluye bloqueos, resta registros y respeta la privacidad', () => {
  const origin = meeting('11:00', 30, { template: '1:1' });
  const result = report([
    profile(),
    origin,
    task(90, { logs: [{ seconds: 630 }] }),
    task(60, { project: 'otro', dependency: 'abierta' }),
    task(10, { logs: [{ seconds: 999 }] }),
    task(''),
    task(90, { done: true }),
    task(90, { taskState: 'Cancelada' }),
    task(90, { archived: true }),
    task(90, { deletedAt: 1 }),
    task(90, { meetingId: origin.id }),
    task(90, { meetingId: 'desconocida' }),
    task(90, { excludeDaily: true }),
    task(90, { date: '2026-12-22' }),
  ]);
  const row = result.rows[0];
  assert.equal(row.demand, 140);
  assert.equal(row.unknown, 1);
  assert.equal(row.blocked, 1);
  assert.equal(result.tasks.length, 4);
});
test('simula un cambio individual sin modificar el responsable ni sus datos', () => {
  const t = task(75);
  const rows = report(
    [profile(), profile('b'), profile('c'), t, task(500, { person: 'b' })],
    1
  ).rows;
  const copy = structuredClone(rows);
  const options = assignmentOptions(rows, t);
  assert.deepEqual(
    options.map((o) => o.row.person.id),
    ['c', 'b']
  );
  assert.equal(options[0].after.margin, 435);
  assert.equal(options[1].after.shortfall, 65);
  assert.deepEqual(rows, copy);
});
test('valida jornadas, ausencias reales, cruces y perfiles en respaldos nuevos y anteriores', () => {
  const original = [profile('antigua'), { ...profile(), availability: custom() }];
  assert.deepEqual(parseBackup(exportJSON(original)), original);
  const invalid = [
    null,
    {},
    ...[{ days: [] }, { days: [-1] }, { days: [1, 1] }, { breaks: [null] }, { start: '18:00' }].map(
      (fields) => ({ schedule: { ...defaultSchedule(), ...fields }, absences: [] })
    ),
    ...[
      [{ start: '2026-02-30', end: today }],
      [{ start: tomorrow, end: today }],
      [{ start: today, end: tomorrow }, ...custom().absences],
    ].map((absences) => ({ schedule: defaultSchedule(), absences })),
  ];
  for (const availability of invalid) {
    assert.ok(availabilityError(availability));
    assert.throws(
      () => parseBackup(exportJSON([{ ...profile(), availability }])),
      /Registro inválido/
    );
  }
  assert.throws(
    () => parseBackup(exportJSON([{ ...task(20), availability: custom() }])),
    /Registro inválido/
  );
});
