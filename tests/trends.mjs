import test from 'node:test';
import assert from 'node:assert/strict';
import { entry } from '../src/model.ts';
import {
  aggregate,
  captureWeek,
  followPriorities,
  parseHistory,
  periodEnd,
  periodStart,
  offsetPeriod,
  trendSeries,
} from '../src/trends.ts';

const now = Date.parse('2027-01-08T10:00');
const previous = '2026-12-28';
const current = '2027-01-04';
const task = (title, date = '2027-01-01', project = 'a') => entry('Tarea', title, date, project);
test('períodos locales cruzan diciembre y febrero bisiesto sin perder días', () => {
  assert.equal(periodStart('2027-01-03', 'week'), previous);
  assert.equal(periodEnd(previous, 'week'), '2027-01-03');
  assert.equal(periodEnd('2028-02-01', 'month'), '2028-02-29');
  assert.equal(offsetPeriod('2027-01-01', 'month', -1), '2026-12-01');
});
test('compara meses por fecha de cierre, vencimiento, tiempo trabajado y bloqueo', () => {
  const closed = { ...task('Cierre', '2026-12-15'), done: true, completedAt: now, estimate: 60 };
  const late = {
    ...task('Abierta'),
    logs: [
      { at: now, seconds: 42 },
      { at: Date.parse('2026-12-31T12:00'), seconds: 60 },
    ],
    history: [
      { at: Date.parse('2027-01-01T02:00'), blocked: false },
      { at: Date.parse('2026-12-31T23:00'), blocked: true },
    ],
  };
  const rows = [
    closed,
    late,
    task('Otra', '2027-01-08', 'b'),
    { ...task('Archivada'), archived: true },
    { ...task('Borrada'), deletedAt: now },
    { ...task('Cancelada'), taskState: 'Cancelada' },
  ];
  const result = trendSeries(rows, {}, '2027-01-01', 'month', 'a', now);
  assert.equal(result.length, 7);
  const jan = result.at(-1),
    dec = result.at(-2);
  assert.equal(jan.completed, 1);
  assert.equal(jan.due, 1);
  assert.equal(jan.unknown, 1);
  assert.equal(jan.late, 1);
  assert.equal(jan.tracked, 42);
  assert.equal(jan.blocked, 120);
  assert.equal(dec.completed, 0);
  assert.equal(dec.late, 0);
  assert.equal(dec.due, 1);
  assert.equal(dec.estimated, 60);
  assert.equal(dec.tracked, 60);
  assert.equal(dec.blocked, 60);
  assert.equal(trendSeries(rows, {}, '2027-01-01', 'month', null, now).at(-1).due, 2);
});
test('el cierre conserva sus cifras por proyecto al cambiar la tarea y no copia texto privado', () => {
  const x = task('Privada');
  const meeting = { ...entry('Reunión', 'Reunión privada', '2027-01-02', 'b'), done: true };
  const close = captureWeek([x, meeting], previous, now, [x.id]);
  x.project = 'b';
  x.done = true;
  assert.equal(aggregate(close.projects).late, 1);
  assert.equal(aggregate(close.projects).held, 1);
  assert.equal(aggregate(close.projects.filter((p) => p.project === 'a')).remaining, 1);
  assert.deepEqual(close.projects[0].priorities, [x.id]);
  assert.equal(JSON.stringify(close).toLowerCase().includes('privada'), false);
  assert.deepEqual(parseHistory(JSON.parse(JSON.stringify({ [previous]: close }))), {
    [previous]: close,
  });
});
test('las prioridades se atribuyen al lunes objetivo y distinguen ausencia de datos, retrasos y eliminaciones', () => {
  const x = task('Cumplida'),
    y = task('Tarde'),
    z = task('Eliminada'),
    w = task('Otro', '2027-01-02', 'b');
  const close = captureWeek([x, y, z, w], previous, now, [x.id, y.id, z.id, w.id]);
  const history = { [previous]: close };
  const series = () =>
    trendSeries([x, y, w], history, current, 'week', 'a', Date.parse('2027-01-13T12:00'));
  assert.equal(series().at(-2).fulfillment, null);
  assert.equal(series().at(-1).fulfillment, 0);
  x.done = y.done = true;
  x.completedAt = Date.parse('2027-01-10T23:59');
  y.completedAt = Date.parse('2027-01-11T00:00');
  x.project = 'b';
  const result = series().at(-1);
  assert.equal(result.fulfillment, 33);
  assert.equal(result.missing, 1);
  assert.equal(result.total, 3);
  assert.equal(
    trendSeries([x, y, w], history, '2027-01-01', 'month', null, Date.parse('2027-01-13T12:00')).at(
      -1
    ).fulfillment,
    25
  );
  assert.equal(
    followPriorities(close.projects, current, new Map([[x.id, x]]), '2027-01-09').achieved,
    0
  );
});
test('rechaza cierres dañados o con prioridades repetidas', () => {
  const x = task('A');
  const close = captureWeek([x], previous, now, [x.id]);
  assert.throws(() => parseHistory({ wrong: close }));
  close.projects[0].priorities.push(x.id);
  assert.throws(() => parseHistory({ [previous]: close }));
  close.projects[0].priorities = [];
  close.projects[0].counts.late = -1;
  assert.throws(() => parseHistory({ [previous]: close }));
});
