import test from 'node:test';
import assert from 'node:assert/strict';
import { entry } from '../src/model.ts';
import { newRule, preview, validRule, missingTarget } from '../src/automations.ts';

const today = '2026-12-15';
const rule = (trigger, extra = {}) => ({ ...newRule(trigger), name: 'Ejemplo', ...extra });
const ctx = (items, time = today + 'T09:00') => ({
  items,
  index: new Map(items.map((x) => [x.id, x])),
  now: new Date(time).getTime(),
  workdays: [1, 2, 3, 4, 5],
});
const task = (extra = {}) => ({ ...entry('Tarea', 'Probar', today), ...extra });
const run = (r, context, seen = []) => preview(r, context, new Set(seen));

test('la vista previa respeta proyecto, fechas y privacidad y no muta entradas', () => {
  const p = entry('Proyecto', 'Equipo');
  const source = { ...entry('Reunión', '1:1 con Ana', today), template: '1:1' };
  const main = task({ project: p.id });
  const rows = [
    source,
    p,
    main,
    task(),
    ...[
      { excludeDaily: true },
      { meetingId: source.id },
      { meetingId: 'perdida' },
      { done: true },
      { taskState: 'Cancelada' },
      { archived: true },
      { deletedAt: 1 },
      { priority: 'Alta' },
      { date: '2026-12-16' },
    ].map((fields) => task({ project: p.id, ...fields })),
  ];
  const before = structuredClone(rows);
  const r = rule('today', { project: p.id });
  const changes = run(r, ctx(rows));
  assert.deepEqual(
    changes.map((x) => x.record.id),
    [main.id]
  );
  assert.equal(changes[0].record.priority, 'Alta');
  assert.deepEqual(rows, before);
  p.archived = true;
  assert.equal(run(r, ctx(rows)).length, 0);
  assert.ok(missingTarget(r, ctx(rows).index));
});
test('avisa el día anterior una vez y conserva avisos existentes y decisiones manuales', () => {
  const t = task({ date: '2026-12-16' });
  const r = rule('tomorrow', { action: 'reminder', time: '14:30' });
  const [change] = run(r, ctx([t, task({ ...t, reminder: '2026-12-15T12:00' })]));
  assert.equal(change.record.reminder, today + 'T14:30');
  assert.deepEqual(run(r, ctx([t]), [change.key]), []);
  t.date = '2026-12-17';
  assert.equal(run(r, ctx([t], '2026-12-16T12:00'), [change.key]).length, 1);
});
test('la asignación respeta responsables y perfiles inactivos', () => {
  const person = entry('Persona', 'Daniel');
  const r = rule('late', { action: 'assign', person: person.id });
  const t = task({ date: '2026-12-14' });
  const c = ctx([person, t, task({ date: t.date, person: 'alguien' })]);
  assert.deepEqual(
    run(r, c).map((x) => x.record.person),
    [person.id]
  );
  person.archived = true;
  assert.deepEqual(run(r, c), []);
});
test('protege dependencias, bloqueos y estados al cambiar o completar una tarea', () => {
  const steps = [{ id: 's', title: 'Paso', done: true }];
  const rows = [
    task({ steps }),
    task({ steps, dependency: 'otra' }),
    task({ steps, taskState: 'Bloqueada' }),
    task({ steps: [] }),
    task({ steps: [{ ...steps[0], done: false }] }),
  ];
  const c = ctx(rows);
  const changes = run(rule('steps', { action: 'finish' }), c);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].record.completedAt, c.now);
  assert.equal(run(rule('blocked', { action: 'favorite' }), c).length, 2);
  assert.equal(
    run(rule('today', { action: 'start' }), ctx([task({ taskState: 'En revisión' })])).length,
    0
  );
  assert.equal(run(rule('steps', { action: 'review' }), c)[0].record.taskState, 'En revisión');
  assert.equal(validRule(rule('today', { action: 'finish' })), false);
  assert.equal(validRule(rule('schedule', { title: '  ' })), false);
  assert.equal(validRule(rule('late', { action: 'assign' })), false);
  assert.equal(validRule(rule('today', { time: '25:30' })), false);
});
test('los seguimientos se crean por persona y fecha, sin copiar notas privadas', () => {
  const person = { ...entry('Persona', 'Ana'), followUp: '2026-12-01', privateNotes: 'privado' };
  const r = rule('follow');
  const c = ctx([
    person,
    { ...person, id: 'x', followUp: '2026-12-16' },
    { ...person, id: 'y', archived: true },
  ]);
  const [change] = run(r, c);
  assert.equal(change.record.person, person.id);
  assert.equal(change.record.excludeDaily, true);
  assert.equal(change.record.details, '');
  assert.equal(change.record.date, today);
  assert.deepEqual(run(r, c, [change.key]), []);
  person.followUp = today;
  assert.equal(run(r, c, [change.key]).length, 1);
});
test('el calendario respeta hora, día laboral y semana sin recuperar fechas antiguas', () => {
  const r = rule('schedule', { title: 'Revisión' });
  assert.deepEqual(run(r, ctx([], today + 'T08:59')), []);
  const [first] = run(r, ctx([]));
  assert.equal(first.record.date, today);
  assert.deepEqual(run(r, ctx([], today + 'T23:59'), [first.key]), []);
  assert.deepEqual(run(r, { ...ctx([]), workdays: [4] }), []);
  assert.deepEqual(run({ ...r, frequency: 'Semanal', weekday: 1 }, ctx([])), []);
  assert.equal(run({ ...r, frequency: 'Semanal', weekday: 2 }, ctx([])).length, 1);
  const [next] = run({ ...r, frequency: 'Diaria' }, ctx([], '2026-12-20T10:00'), [first.key]);
  assert.equal(next.record.date, '2026-12-20');
});

test('no adelanta el estado de una tarea con inicio futuro', () => {
  const t = task({ start: '2026-12-16', date: '2026-12-16' });
  assert.deepEqual(run(rule('tomorrow', { action: 'start' }), ctx([t])), []);
  assert.equal(
    run(rule('today', { action: 'start' }), ctx([t], '2026-12-16T10:00'))[0].record.taskState,
    'En progreso'
  );
});
