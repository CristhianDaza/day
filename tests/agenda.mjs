import test from 'node:test';
import assert from 'node:assert/strict';
import { agenda, entry } from '../src/model.ts';
test('Conserva pendientes vencidos y excluye completadas, futuras y notas', () => {
  const task = entry('Tarea', 'A', '2026-12-14');
  const meeting = entry('Reunión', 'B', '2026-12-15');
  assert.deepEqual(
    agenda(
      [meeting, task, { ...task, done: true }, entry('Nota'), entry('Tarea', 'C', '2026-12-16')],
      '2026-12-15'
    ),
    [task, meeting]
  );
});
test('Ordena reuniones por hora', () => {
  const a = entry('Reunión', 'A', '2026-12-15');
  a.time = '15:00';
  const b = { ...a, time: '09:00' };
  assert.deepEqual(agenda([a, b], a.date), [b, a]);
});
