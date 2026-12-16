import test from 'node:test';
import assert from 'node:assert/strict';
import { entry } from '../src/model.ts';
import {
  moveOverdue,
  priorityChoices,
  readReviews,
  reviewBalance,
  reviewTeam,
  weeklyPriorities,
} from '../src/weeklyReview.ts';

const today = '2027-01-01';
const start = '2026-12-28';
const now = Date.parse(today + 'T10:00');
const task = (title, date = today) => entry('Tarea', title, date);
test('compara lunes a domingo al cambiar de año y separa cierre de vencimiento', () => {
  const a = { ...task('Anterior', '2026-12-27'), done: true, completedAt: now };
  const b = task('Abierta', '2027-01-03');
  const items = [
    a,
    b,
    { ...task('Archivada'), archived: true },
    { ...task('Cancelada'), taskState: 'Cancelada' },
    task('Otra', '2027-01-04'),
    { ...entry('Reunión', 'Cierre', start), done: true },
  ];
  const { current, previous, metrics, remaining } = reviewBalance(items, start, today, now);
  assert.equal(previous.start, '2026-12-21');
  assert.equal(current.end, '2027-01-03');
  assert.deepEqual(current.completed, [a]);
  assert.deepEqual(remaining, [b]);
  assert.deepEqual(
    metrics.map((x) => [x.value, x.previous]),
    [
      [1, 0],
      [1, 0],
      [1, 1],
      [1, 0],
    ]
  );
});
test('mover una vencida conserva los intervalos, el responsable y el original', () => {
  const old = {
    ...task('Cambio', '2026-12-29'),
    start: '2026-12-28',
    reminder: '2026-12-29T08:45',
    person: 'ana',
  };
  assert.deepEqual(moveOverdue(old, today, today), {
    ...old,
    start: '2026-12-31',
    date: today,
    reminder: today + 'T08:45',
  });
  assert.equal(old.date, '2026-12-29');
  for (const date of ['', '2026-12-31', '2027-02-30'])
    assert.equal(moveOverdue(old, date, today), null);
  for (const change of [
    { done: true },
    { taskState: 'Cancelada' },
    { deletedAt: 1 },
    { archived: true },
    { date: today },
    { kind: 'Reunión' },
  ])
    assert.equal(moveOverdue({ ...old, ...change }, '2027-01-05', today), null);
});
test('los compromisos vinculados no aparecen otra vez como acuerdos por convertir', () => {
  const meeting = {
    ...entry('Reunión', 'Cierre', start),
    agreements: [
      { id: 'a', title: 'Pendiente', done: false },
      { id: 'b', title: 'Terminada', done: true },
      { id: 'c', title: 'En tarea', done: false },
    ],
  };
  const person = {
    ...entry('Persona', 'Ana'),
    growth: [
      { target: today, progress: 20 },
      { target: start, progress: 100 },
    ],
  };
  const linked = { ...task('En tarea'), meetingId: meeting.id, agreementId: 'c' };
  const team = reviewTeam(
    [
      meeting,
      person,
      linked,
      { ...meeting, id: 'x', meetingState: 'Cancelada' },
      { ...person, id: 'y', archived: true },
    ],
    today
  );
  assert.deepEqual(team.agreements, [{ meeting, agreement: meeting.agreements[0] }]);
  assert.deepEqual(team.followUps, [{ person, date: today }]);
});
test('valida el progreso y mantiene separadas las dos revisiones', () => {
  assert.deepEqual(readReviews(null, today), {});
  assert.deepEqual(
    readReviews(
      {
        '2026-12-14': { step: 2 },
        '2026-12-21': { step: 4, priorities: ['a', 'a', 5, ''] },
        [start]: { step: -1, priorities: false },
      },
      today
    ),
    { '2026-12-21': { step: 4, priorities: ['a'] }, [start]: { step: 0, priorities: [] } }
  );
});
test('sugiere primero las pendientes de la semana siguiente y conserva el orden elegido', () => {
  const old = task('Anterior'),
    next = task('Prioritaria', '2027-01-10'),
    later = task('Después', '2027-01-11');
  const items = [
    old,
    later,
    next,
    { ...task('Cancelada'), taskState: 'Cancelada' },
    { ...task('Hecha'), done: true },
    { ...task('En papelera'), deletedAt: now },
  ];
  assert.deepEqual(priorityChoices(items, '2027-01-04'), [next, old, later]);
  assert.deepEqual(
    weeklyPriorities(['missing', ...items.map((x) => x.id)], new Map(items.map((x) => [x.id, x]))),
    [old, later, next]
  );
});
