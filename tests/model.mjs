import test from 'node:test';
import assert from 'node:assert/strict';
import {
  entry,
  day,
  agenda,
  summarize,
  toggleDone,
  search,
  changeKind,
  seed,
  setMeetingState,
  meetingState,
} from '../src/model.ts';

const today = '2026-12-15';
const now = new Date(today + 'T11:00').getTime();
const overdue = entry('Tarea', 'Ayer', '2026-12-14');
test('Las reuniones canceladas, finalizadas y en seguimiento salen de la agenda', () => {
  const meeting = entry('Reunión', 'Equipo', today);
  const cancelled = setMeetingState(meeting, 'Cancelada');
  const follow = setMeetingState(meeting, 'Pendiente de seguimiento');
  const finished = toggleDone(meeting, now);
  const result = summarize([cancelled, follow, finished], today);
  assert.equal(result.meetings.length, 0);
  assert.deepEqual(result.followUps, [follow]);
  assert.equal(meetingState(finished), 'Finalizada');
  assert.equal(meetingState(toggleDone(finished)), 'Programada');
});
test('Cerrar una tarea atrasada cuenta hoy y reabrirla retira el cierre', () => {
  const closed = toggleDone(overdue, now);
  assert.equal(closed.completedAt, now);
  assert.equal(summarize([closed], today).done.length, 1);
  assert.equal(summarize([closed], today).progress, 100);
  assert.equal(summarize([closed], overdue.date).done.length, 0);
  const reopened = toggleDone(closed, now);
  assert.equal(reopened.completedAt, null);
  assert.deepEqual(summarize([reopened], today).late, [reopened]);
});
test('Conserva la fecha programada para cierres históricos sin completedAt', () => {
  const legacy = { ...overdue, done: true };
  assert.equal(summarize([legacy], overdue.date).done.length, 1);
  assert.equal(summarize([legacy], today).done.length, 0);
});
test('Reuniones anteriores se separan sin perderse', () => {
  const old = entry('Reunión', '1:1', overdue.date);
  const items = [old, overdue, entry('Reunión', 'Mañana', '2026-12-16')];
  assert.deepEqual(agenda(items, today), [overdue]);
  assert.deepEqual(summarize(items, today).followUps, [old]);
});
test('No suma registros archivados o eliminados', () => {
  const hidden = [
    { ...overdue, deletedAt: now },
    { ...overdue, archived: true },
    { ...toggleDone(overdue, now), archived: true },
  ];
  assert.equal(summarize(hidden, today).total, 0);
  assert.deepEqual(search(hidden, new Map(), 'ayer'), []);
});
test('Filtra nombres vinculados sin distinguir mayúsculas ni tildes', () => {
  const items = seed();
  const results = search(items, new Map(items.map((x) => [x.id, x])), '  ANDRES ');
  assert.deepEqual(
    results.map((x) => x.kind),
    ['Tarea', 'Persona']
  );
});
test('El cambio de tipo mantiene la información compatible y limpia campos ocultos', () => {
  const task = entry('Tarea', 'Atender cliente', '2026-12-19', 'ABC', 'XYZ', 'Detalle');
  const meeting = changeKind(task, 'Reunión', today);
  assert.deepEqual(meeting, { ...task, kind: 'Reunión' });
  const project = changeKind(meeting, 'Proyecto', today);
  assert.equal(project.project + project.person + project.date, '');
  assert.equal(project.title, task.title);
  assert.equal(project.details, task.details);
});
test('Los días se calculan en horario local, incluso al cambiar de año', () => {
  assert.equal(day(-1, new Date('2027-01-01T00:05').getTime()), '2026-12-31');
});
