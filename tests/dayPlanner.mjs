import test from 'node:test';
import assert from 'node:assert/strict';
import { entry } from '../src/model.ts';
import { defaultSchedule } from '../src/schedule.ts';
import { dayPlan, availableMinutes, freeSlots } from '../src/today.ts';
import {
  candidates,
  initialDate,
  nextWorkday,
  planningDay,
  propose,
  readPlans,
  reviewBlocks,
} from '../src/dayPlanner.ts';

const date = '2026-12-15';
const at = (time) => new Date(date + 'T' + time).getTime();
const hours = { ...defaultSchedule(), end: '11:00', breaks: [{ start: '09:00', end: '09:30' }] };
const task = (id, data = {}) => ({ ...entry('Tarea', id, date), id, ...data });
const meeting = (time, duration, data = {}) => ({
  ...entry('Reunión', 'Equipo', date),
  time,
  duration,
  ...data,
});
const context = (items, settings = hours) =>
  planningDay(items, new Map(items.map((x) => [x.id, x])), date, settings);
const block = (taskId, start, minutes) => ({ taskId, start, minutes });

test('elige la próxima jornada local al cerrar y respeta días personalizados', () => {
  assert.equal(initialDate(at('10:59'), hours), date);
  assert.equal(initialDate(at('11:00'), hours), '2026-12-16');
  assert.equal(nextWorkday('2026-12-18', hours), '2026-12-21');
  assert.equal(initialDate(at('08:00'), { ...hours, days: [6] }), '2026-12-19');
});
test('prioriza vencidas, resta sesiones y reservas, omite delegadas y respeta dependencias', () => {
  const items = [
    task('normal'),
    task('delegada', { person: 'ana' }),
    task('alta', { priority: 'Alta', estimate: 45, logs: [{ seconds: 630 }] }),
    task('vencida', { date: '2026-12-14', priority: 'Baja', estimate: 70 }),
    task('bloqueada', { dependency: 'vencida' }),
    task('manual', { taskState: 'Bloqueada' }),
    task('ausente', { dependency: 'otra' }),
    task('mañana', { date: '2026-12-16' }),
    task('futura', { start: '2026-12-17' }),
    task('lista', { done: true }),
    task('cancelada', { taskState: 'Cancelada' }),
    task('archivada', { archived: true }),
    task('cubierta', { dependency: 'lista', estimate: 10, logs: [{ seconds: 600 }] }),
  ];
  const original = structuredClone(items);
  const plan = context(items);
  assert.deepEqual(
    plan.blockedTasks.map((x) => x.id),
    ['bloqueada', 'manual', 'ausente']
  );
  assert.deepEqual(
    candidates(plan, false, new Map([['alta', 10]])).map((x) => [x.task.id, x.minutes]),
    [
      ['vencida', 70],
      ['alta', 25],
      ['normal', 25],
      ['cubierta', 0],
    ]
  );
  assert.ok(candidates(plan, true, new Map()).some((x) => x.task.id === 'delegada'));
  assert.deepEqual(items, original);
});
test('une reuniones con descansos, divide trabajo y deja visible el exceso sin mover tareas', () => {
  const plan = context([
    task('a', { estimate: 80 }),
    task('b', { estimate: 60 }),
    meeting('08:40', 30),
    meeting('09:15'),
    meeting('10:00', 60, { done: true }),
    meeting('10:30', 30, { meetingState: 'Cancelada' }),
  ]);
  const result = propose(candidates(plan, false, new Map()), plan.slots);
  assert.equal(plan.available, 115);
  assert.deepEqual(result, [
    block('a', '08:00', 40),
    block('a', '09:45', 40),
    block('b', '10:25', 35),
  ]);
  const checked = reviewBlocks(plan, result);
  assert.ok(checked.every((b) => !b.issue));
  assert.equal(availableMinutes(freeSlots(plan.slots, at('08:15'), checked)), 0);
  assert.equal(availableMinutes(plan.slots), 115);
});
test('recorta reuniones de la víspera y evita huecos mínimos y días libres', () => {
  const items = [task('a'), meeting('23:45', 510, { date: '2026-12-14' }), meeting('08:18', 60)];
  const plan = context(items);
  assert.equal(plan.slots[0].start, at('08:15'));
  assert.deepEqual(propose(candidates(plan, false, new Map()), plan.slots), [
    block('a', '09:30', 25),
  ]);
  assert.equal(context(items, { ...hours, days: [1] }).available, 0);
  assert.deepEqual(freeSlots(plan.slots, at('11:00'), []), []);
});
test('detecta cruces, cambios de agenda, horas pasadas y entradas inválidas', () => {
  const plan = context([task('a'), meeting('10:00', 30), task('b', { dependency: 'a' })]);
  for (const b of [
    block('x', '08:00', 15),
    block('a', '08:00', 15),
    block('a', '08:50', 20),
    block('a', '10:00', 10),
    block('b', '08:30', 10),
    block('a', '10:30', 31),
    block('a', '', 1),
    block('a', '09:30', 0),
    block('a', '09:30', 1.1),
  ]) {
    assert.ok(reviewBlocks(plan, [b], at('08:01'))[0].issue);
  }
  assert.ok(
    reviewBlocks(plan, [block('a', '08:00', 30), block('a', '08:29', 10)]).every((x) => x.issue)
  );
  assert.ok(
    reviewBlocks(plan, [block('a', '08:00', 30), block('a', '08:30', 30)]).every((x) => !x.issue)
  );
});
test('Hoy descuenta una sola vez cada reserva y mantiene el exceso de otras tareas', () => {
  const plan = context([task('a', { estimate: 30 }), task('b', { estimate: 90 })]);
  const accepted = reviewBlocks(plan, [block('a', '08:00', 60)]);
  const summary = dayPlan(
    plan.ready,
    [],
    plan.index,
    at('08:15'),
    hours.start,
    hours.end,
    hours,
    accepted
  );
  assert.equal(summary.available, 90);
  assert.equal(summary.estimated, 90);
  assert.equal(summary.slots[0].start, at('09:30'));
});
test('recupera solo horarios e identificadores válidos de hoy en adelante', () => {
  const valid = block('a', '08:00', 20);
  assert.deepEqual(
    readPlans(
      {
        [date]: [{ ...valid, title: 'privado' }],
        '2026-12-14': [valid],
        '2026-12-16': [null],
        '2026-12-17': [block('x', '25:00', 25)],
        '2027-02-31': [valid],
      },
      date
    ),
    { [date]: [valid] }
  );
  assert.deepEqual(readPlans(null, date), {});
});
