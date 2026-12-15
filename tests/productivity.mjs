import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entry, day } from '../src/model.ts';
import {
  newSession,
  elapsed,
  pauseSession,
  clockText,
  durationText,
  logTime,
  totalTime,
  workToday,
  useTemplate,
  makeTemplate,
  teamTasks,
  workload,
  makeSprint,
} from '../src/productivity.ts';
import { duplicateTask, nextOccurrence } from '../src/workflow.ts';

test('Pomodoro descuenta las pausas y limita el tiempo al reanudar la aplicación', () => {
  const first = newSession('Pomodoro', 'task', 25, 1000);
  const paused = pauseSession(first, 61000);
  assert.equal(elapsed(paused, 999999), 60000);
  const resumed = { ...paused, runningSince: 120000 };
  assert.equal(elapsed(resumed, 150000), 90000);
  assert.equal(elapsed(resumed, 9000000), 1500000);
  assert.equal(elapsed(first, 500), 0);
  assert.equal(newSession('Descanso', 'other', 5).task, '');
  assert.equal(clockText(3600000), '01:00:00');
  assert.equal(durationText(3693), '1 h 1 min 33 s');
});
test('Registro idempotente por sesión, sin arrastrar tiempo a copias o repeticiones', () => {
  const session = newSession('Libre', 'id', 25, 1000);
  const log = {
    id: session.id,
    seconds: elapsed(session, 5401000) / 1000,
    mode: 'Libre',
    at: Date.now(),
  };
  const task = logTime(entry('Tarea', 'Uno', day()), log);
  assert.equal(totalTime(logTime(task, log)), 5400);
  assert.equal(totalTime(duplicateTask(task)), 0);
  assert.equal(totalTime(nextOccurrence({ ...task, done: true, recurrence: 'Semanal' })), 0);
  assert.equal(workToday([task], day()).length, 1);
  assert.equal(workToday([task], day(1)).length, 0);
});
test('Plantillas reutilizables sin historial, acuerdos, pasos completados ni fechas heredadas', () => {
  const template = {
    ...makeTemplate(),
    details: 'Plan',
    steps: [{ title: 'Paso', id: 'old', done: true }],
    history: [{}],
    agreements: [{}],
    date: day(-1),
  };
  const task = useTemplate(template, day());
  assert.equal(task.date, day());
  assert.equal(task.steps[0].done, false);
  assert.notEqual(task.steps[0].id, 'old');
  assert.equal(task.history, undefined);
  const meeting = useTemplate({ ...template, blueprint: 'Reunión', template: '1:1' }, day());
  assert.equal(meeting.template, '1:1');
  assert.equal(meeting.agreements, undefined);
  const note = useTemplate({ ...template, blueprint: 'Nota' }, day());
  assert.equal(note.date, '');
  assert.equal(note.details, 'Plan');
  assert.equal(note.blueprint, undefined);
});
test('Solo la carga abierta y visible cuenta, conservando personas libres y trabajo sin asignar', () => {
  const person = entry('Persona', 'Uno'),
    other = entry('Persona', 'Dos');
  const task = {
    ...entry('Tarea', 'A', day(-1), 'abc', person.id),
    estimate: 40,
    taskState: 'Bloqueada',
  };
  const secret = entry('Reunión', '1:1 privada');
  const rows = teamTasks(
    [
      secret,
      task,
      entry('Tarea', 'Otra', day(), 'abc'),
      { ...task, archived: true },
      { ...task, done: true },
      { ...task, meetingId: secret.id },
      { ...task, meetingId: 'missing' },
      { ...task, excludeDaily: true },
      { ...task, taskState: 'Cancelada' },
      { ...task, project: 'otro' },
    ],
    'abc'
  );
  assert.equal(rows.length, 3);
  const grouped = workload(rows, [person, other], day());
  assert.equal(grouped.length, 3);
  const first = grouped.find((g) => g.id === person.id);
  assert.deepEqual([first.estimate, first.unknown, first.blocked, first.late], [40, 0, 1, 1]);
  assert.equal(grouped.find((g) => g.id === other.id).rows.length, 0);
  assert.equal(grouped.find((g) => !g.id).unknown, 1);
});
test('Un sprint nuevo propone dos semanas sin modificar las tareas', () => {
  const a = makeSprint('2026-12-28', 'p');
  assert.equal(a.sprint.end, '2027-01-10');
  assert.deepEqual(a.sprint.tasks, []);
  assert.equal(a.project, 'p');
});
