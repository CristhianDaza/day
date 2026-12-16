import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entry, isBlocked, setTaskState } from '../src/model.ts';
import { dailyReport, previousWorkday, projectStats } from '../src/workflow.ts';
import { workload } from '../src/productivity.ts';
import { weeklyStats } from '../src/planning.ts';
import { dayPlan, moduleIds, readDashboard } from '../src/today.ts';

const today = '2026-12-14';
const at = (time) => new Date(today + 'T' + time).getTime();
const meeting = (time, duration) => ({ ...entry('Reunión', time, today), time, duration });
const indexOf = (items) => new Map(items.map((x) => [x.id, x]));
const plan = (tasks, meetings, time) =>
  dayPlan(tasks, meetings, indexOf(tasks), at(time), '08:00', '17:00');

test('un bloqueo por dependencia se resuelve incluso si el requisito pertenece a otro proyecto', () => {
  const project = entry('Proyecto', 'Equipo');
  const parent = entry('Tarea', 'Validar', today, 'externo');
  const dependent = { ...entry('Tarea', 'Entregar', today, project.id), dependency: parent.id };
  const manual = { ...dependent, id: 'manual', taskState: 'Bloqueada' };
  const cancelled = { ...dependent, id: 'cancelled', taskState: 'Cancelada' };
  const done = { ...dependent, id: 'done', done: true };
  const tasks = [dependent, manual, cancelled, done];
  for (const complete of [false, true]) {
    const items = [{ ...parent, done: complete }, ...tasks];
    const index = indexOf(items);
    const count = complete ? 1 : 2;
    assert.equal(isBlocked(dependent, index), !complete);
    assert.equal(projectStats(project, tasks, today, index).blocked, count);
    assert.equal(workload(tasks, [], today, index)[0].blocked, count);
    assert.equal(weeklyStats(items, today, today, project.id).blocked.length, count);
    assert.equal(dailyReport(items, today, project.id)[2].lines.length, count);
    assert.deepEqual(
      dayPlan([manual, dependent], [], index, at('09:00'), '08:00', '17:00').focus,
      complete ? [dependent] : []
    );
  }
});
test('el último día laborable incluye el fin de semana, mantiene ayer como opción y protege los 1:1', () => {
  const finished = (date) =>
    setTaskState(entry('Tarea', date, date), 'Completada', new Date(date + 'T16:00').getTime());
  const items = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', today].map(finished);
  items.push({ ...finished('2026-12-11'), title: 'Privada', excludeDaily: true });
  items.push({ ...finished('2026-12-11'), kind: 'Reunión', template: '1:1', title: 'Privada' });
  assert.equal(previousWorkday(today), '2026-12-11');
  assert.equal(previousWorkday('2026-12-13'), '2026-12-11');
  assert.equal(previousWorkday('2026-12-15'), today);
  assert.deepEqual(dailyReport(items, today)[0].lines, ['2026-12-13']);
  assert.deepEqual(dailyReport(items, today, '', previousWorkday(today))[0].lines, [
    '2026-12-11',
    '2026-12-12',
    '2026-12-13',
  ]);
});
test('recorta reuniones, solapamientos, duración por defecto y horas pasadas', () => {
  const meetings = [
    meeting('16:45', 90),
    meeting('09:30', 60),
    meeting('07:30', 75),
    meeting('09:00', 60),
    meeting('11:00'),
    meeting('18:00', 60),
  ];
  const result = plan([], meetings, '08:15');
  assert.deepEqual(result.slots, [
    { start: at('08:45'), end: at('09:00') },
    { start: at('10:30'), end: at('11:00') },
    { start: at('11:30'), end: at('16:45') },
  ]);
  assert.equal(result.available, 360);
  assert.equal(result.next.time, '09:00');
  assert.equal(result.countdown, 45);
  assert.equal(plan([], meetings, '19:00').available, 0);
  assert.equal(plan([], [], '06:00').available, 540);
  assert.equal(plan([], [], '17:00').next, undefined);
});
test('prioriza las vencidas y calcula trabajo restante sin compensar excesos de otras tareas', () => {
  const task = (name, date, priority, estimate, seconds) => ({
    ...entry('Tarea', name, date),
    priority,
    estimate,
    logs: [{ seconds }],
  });
  const tasks = [
    task('A', today, 'Alta', 30, 3600),
    task('B', '2026-12-13', 'Baja', 90, 1800),
    task('C', today, 'Media', '', 0),
    task('D', today, 'Baja', 20, 0),
    { ...task('E', today, 'Alta', 100, 0), taskState: 'Bloqueada' },
  ];
  const result = plan(tasks, [], '16:00');
  assert.deepEqual(
    result.focus.map((x) => x.title),
    ['B', 'A', 'C']
  );
  assert.equal(result.estimated, 80);
  assert.equal(result.unknown, 1);
  assert.equal(result.blocked, 1);
});
test('recupera el orden y horario ante ajustes antiguos, duplicados o inválidos', () => {
  const result = readDashboard({
    order: ['notes', 'notes', 'inexistente'],
    hidden: moduleIds,
    start: '19:00',
    end: '18:00',
  });
  assert.equal(result.order[0], 'notes');
  assert.equal(result.order.length, moduleIds.length);
  assert.deepEqual(result.hidden, []);
  assert.equal(result.start, '08:00');
  assert.equal(readDashboard({ start: '07:15', end: '12:30' }).end, '12:30');
});
