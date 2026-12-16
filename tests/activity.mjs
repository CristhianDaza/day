import test from 'node:test';
import assert from 'node:assert/strict';
import { day, entry } from '../src/model.ts';
import {
  actionLabel,
  differences,
  emptyFilters,
  matchesActivity,
  undoPlan,
} from '../src/activity.ts';
import { validateVersion } from '../src/services/sync.ts';

const event = (...rows) => ({
  id: 'action',
  at: Date.parse('2026-12-16T23:59:59'),
  origin: 'registro',
  rows,
});
const index = (...items) => new Map(items.map((item) => [item.id, item]));
const project = entry('Proyecto', 'Portal');
const previous = { ...entry('Nota', 'Diseño mañana', '', project.id), inbox: true };
const task = {
  ...entry('Tarea', 'Diseño', '2026-12-20'),
  id: previous.id,
  updated: previous.updated + 1,
};
const conversion = event({ before: previous, after: task });

test('busca títulos y proyectos por versión y día de la operación, sin mezclar campos de filas distintas', () => {
  const filters = { ...emptyFilters(), from: '2026-12-16', to: '2026-12-16' };
  assert.equal(day(0, conversion.at), filters.from);
  assert.equal(actionLabel(conversion), 'Conversión');
  assert.equal(
    matchesActivity(conversion, {
      ...filters,
      kind: 'Bandeja',
      query: 'diseno manana',
      project: project.id,
    }),
    true
  );
  assert.equal(matchesActivity(conversion, { ...filters, kind: 'Tarea' }), true);
  assert.equal(
    matchesActivity(conversion, { ...filters, kind: 'Tarea', project: project.id }),
    false
  );
  assert.equal(matchesActivity(conversion, { ...filters, to: '2026-12-15' }), false);
  assert.equal(matchesActivity(conversion, { ...filters, from: '2026-12-17' }), false);
  assert.equal(
    matchesActivity(event({ before: null, after: project }), { ...filters, project: project.id }),
    true
  );
  const fields = differences(conversion.rows[0], index(project));
  assert.deepEqual(
    fields.find((x) => x.field === 'title'),
    { field: 'title', label: 'Título', before: previous.title, after: task.title }
  );
  assert.equal(fields.find((x) => x.field === 'project').before, project.title);
  assert.ok(!fields.some((x) => ['id', 'updated'].includes(x.field)));
});
test('recupera el estado previo con nueva versión y rechaza una edición concurrente incluso si coincide la marca de tiempo', () => {
  const [change] = undoPlan(conversion, index(project, task));
  assert.equal(change.record.id, task.id);
  assert.equal(change.record.inbox, true);
  assert.ok(change.record.updated > task.updated);
  assert.equal(change.remove, false);
  assert.equal(change.expected, task.updated);
  const modified = { ...task, title: 'Otra versión' };
  assert.throws(() => validateVersion(change, modified), /cambió/);
  assert.throws(() => undoPlan(conversion, index(project, modified)), /cambió/);
  assert.throws(() => undoPlan(conversion, index(project)), /cambió/);
  assert.equal(task.kind, 'Tarea');
});
test('bloquea vínculos rotos, dependencias posteriores y cambios de tipo incompatibles', () => {
  assert.throws(() => undoPlan(conversion, index(task)), /Falta/);
  assert.throws(() => undoPlan(conversion, index(task, { ...project, kind: 'Persona' })), /Falta/);
  const linked = { ...entry('Tarea', 'Seguimiento', '2026-12-21'), dependency: task.id };
  assert.throws(() => undoPlan(conversion, index(task, project, linked)), /vínculo/);
  const complete = { ...task, done: true, updated: task.updated + 1 };
  assert.throws(
    () =>
      undoPlan(
        event({ before: task, after: complete }),
        index(complete, { ...linked, done: true })
      ),
    /depende/
  );
});
test('una serie generada se revierte con la tarea original en una operación o se rechaza completa', () => {
  const next = entry('Tarea', 'Nueva', '2026-12-24');
  const complete = { ...task, done: true, nextTask: next.id, updated: task.updated + 1 };
  const batch = event({ before: task, after: complete }, { before: null, after: next });
  const changes = undoPlan(batch, index(complete, next));
  assert.equal(changes.length, 2);
  assert.equal(changes[0].record.done, false);
  assert.equal(changes[0].record.nextTask, undefined);
  assert.ok(changes[1].record.deletedAt);
  assert.ok(changes.every((c) => !c.remove));
  assert.throws(
    () => undoPlan(batch, index(complete, { ...next, updated: next.updated + 1 })),
    /cambió/
  );
});
