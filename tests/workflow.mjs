import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entry, agenda, setTaskState, taskState, toggleDone, day } from '../src/model.ts';
import {
  validateTask,
  projectStats,
  agreementTask,
  fromTemplate,
  dailyReport,
  reportText,
  shiftTask,
  withHistory,
  nextOccurrence,
  duplicateTask,
} from '../src/workflow.ts';

const now = new Date(2026, 11, 15, 14).getTime(),
  today = day(0, now);
const task = entry('Tarea', 'Prueba', today);
test('Los estados son compatibles con tareas antiguas y controlan la agenda', () => {
  assert.equal(taskState(task), 'Por hacer');
  assert.equal(taskState({ ...task, done: true }), 'Completada');
  const blocked = setTaskState(task, 'Bloqueada');
  const done = setTaskState(blocked, 'Completada', now);
  assert.equal(done.completedAt, now);
  assert.equal(toggleDone(done).completedAt, null);
  assert.deepEqual(agenda([blocked, done, setTaskState(task, 'Cancelada')], today), [blocked]);
});
test('Reprogramar desplaza inicio y recordatorio conservando la hora', () => {
  const result = shiftTask(
    { ...task, start: '2026-12-13', reminder: '2026-12-14T10:00' },
    '2026-12-17'
  );
  assert.equal(result.start, today);
  assert.equal(result.reminder, '2026-12-16T10:00');
});
test('Repetición mensual ajustada al fin de mes y sin copiar histórico ni subtareas cerradas', () => {
  const source = {
    ...task,
    done: true,
    date: '2028-01-31',
    recurrence: 'Mensual',
    steps: [{ id: 'a', title: 'Paso', done: true }],
    history: [{ at: 1, description: 'Cierre' }],
  };
  const next = nextOccurrence(source);
  assert.equal(next.date, '2028-02-29');
  assert.notEqual(next.id, source.id);
  assert.equal(next.steps[0].done, false);
  assert.equal(next.history, undefined);
  assert.equal(next.done, false);
  assert.equal(nextOccurrence({ ...source, nextTask: next.id }), undefined);
  assert.equal(duplicateTask(source).title, 'Copia de Prueba');
});
test('Valida inicio, ciclos y cierre con una dependencia abierta', () => {
  const other = entry('Tarea', 'Dos', today);
  const index = new Map([[other.id, other]]);
  const linked = { ...task, dependency: other.id };
  assert.match(validateTask({ ...task, start: '2027-01-01' }, index), /inicio/);
  assert.match(validateTask({ ...linked, done: true }, index), /primero/);
  assert.equal(validateTask(linked, index), '');
  other.dependency = linked.id;
  assert.match(validateTask(linked, index), /ciclo/);
});
test('El progreso excluye canceladas y reúne miembros sin repetir', () => {
  const project = { ...entry('Proyecto', 'A'), members: ['a', 'b'] };
  const stats = projectStats(
    project,
    [{ ...task, person: 'a' }, toggleDone(task), setTaskState(task, 'Cancelada')],
    today
  );
  assert.equal(stats.people, 2);
  assert.equal(stats.progress, 50);
  assert.equal(stats.total, 2);
});
test('Mi Daily filtra el proyecto, separa bloqueos y excluye 1:1, acuerdos privados y notas', () => {
  const person = entry('Persona', 'Laura');
  const meeting = { ...fromTemplate('1:1', person, today), project: 'p' };
  const secret = agreementTask(meeting, { id: 'a', title: 'Confidencial' }, today);
  const other = entry('Tarea', 'Otro equipo', today, 'b');
  const note = entry('Nota', 'Privada', today, 'p');
  const finished = toggleDone(
    { ...task, id: 'closed', title: 'Cierre anterior', project: 'p' },
    now - 86400000
  );
  const blocked = {
    ...setTaskState(task, 'Bloqueada'),
    id: 'blocked',
    project: 'p',
    title: 'Integración',
    blocker: 'Falta permiso',
  };
  const report = dailyReport(
    [meeting, secret, other, note, finished, blocked, { ...task, project: 'p' }],
    today,
    'p'
  );
  assert.deepEqual(
    report.map((x) => x.lines),
    [['Cierre anterior'], ['Prueba'], ['Integración — Falta permiso']]
  );
  assert.doesNotMatch(reportText(report), /Confidencial|Privada|Laura|Otro equipo/);
});
test('El historial conserva los últimos 40 cambios', () => {
  let old = task;
  for (let i = 0; i < 45; i++) old = withHistory(toggleDone(old), old, i);
  assert.equal(old.history.length, 40);
  assert.equal(old.history[0].at, 44);
});

test('Las repeticiones de un acuerdo privado permanecen fuera de la Daily', () => {
  const meeting = fromTemplate('1:1', entry('Persona', 'Laura'), today);
  const task = agreementTask(meeting, { id: 'step', title: 'Tema privado' }, today);
  const next = nextOccurrence({ ...task, recurrence: 'Diaria', done: true });
  assert.doesNotMatch(reportText(dailyReport([next], next.date)), /Tema privado/);
});
