import test from 'node:test';
import assert from 'node:assert/strict';
import { entry } from '../src/model.ts';
import { buildNotices, noticeDate } from '../src/notificationCenter.ts';

const today = '2026-12-15';
const now = new Date(today + 'T12:00').getTime();
const task = (extra = {}) => ({ ...entry('Tarea', 'Entrega', today), updated: now, ...extra });
const list = (items, extra = {}) =>
  buildNotices({
    now,
    index: new Map(items.map((x) => [x.id, x])),
    items,
    events: [],
    rules: new Map(),
    plan: [],
    automationError: false,
    ...extra,
  });
test('separa recordatorio, vencimiento y dependencia de una misma tarea y retira cada aviso resuelto', () => {
  const parent = task({ date: '2026-12-16' });
  const t = task({ dependency: parent.id, reminder: today + 'T11:55' });
  const notices = list([t, parent]);
  assert.deepEqual(
    notices.map((n) => n.type),
    ['blocked', 'reminder', 'deadline']
  );
  assert.equal(new Set(notices.map((n) => n.id)).size, 3);
  assert.ok(notices.every((n) => n.target.record === t.id));
  parent.done = true;
  t.reminder = '';
  assert.deepEqual(
    list([t, parent]).map((n) => n.type),
    ['deadline']
  );
  t.done = true;
  assert.deepEqual(list([t, parent]), []);
});
test('renueva el aviso al pasar de hoy a vencida, al mover la fecha o al cambiar la hora', () => {
  const t = task({ reminder: today + 'T08:00' });
  const id = (type, stamp = now) => list([t], { now: stamp }).find((x) => x.type === type).id;
  const due = id('deadline'),
    reminder = id('reminder');
  t.title = 'Otro título';
  t.updated++;
  assert.equal(id('deadline'), due);
  assert.equal(id('reminder'), reminder);
  assert.notEqual(id('deadline', new Date('2026-12-16T00:00').getTime()), due);
  t.date = '2026-12-14';
  t.reminder = today + 'T08:30';
  assert.notEqual(id('deadline'), due);
  assert.notEqual(id('reminder'), reminder);
});
test('omite papelera, archivo, cancelaciones, avisos futuros y actividad antigua', () => {
  const entries = [
    { archived: true },
    { deletedAt: now },
    { taskState: 'Cancelada' },
    { date: '2026-12-17', reminder: today + 'T12:01' },
    { done: true, completedAt: new Date('2026-12-08T23:59').getTime() },
  ].map(task);
  const events = entries
    .slice(0, 2)
    .map((x) => ({ at: now, recordId: x.id, action: 'priority', ruleId: 'r' }));
  assert.deepEqual(list(entries, { events }), []);
});
test('muestra reuniones abiertas y seguimientos con enlaces sin volcar apuntes privados', () => {
  const p = {
    ...entry('Persona', 'Daniel'),
    privateNotes: 'privado',
    followUp: today,
    growth: [
      { id: 'g', title: 'privado', target: today, progress: 25 },
      { id: 'cerrado', target: today, progress: 100 },
    ],
  };
  const meeting = { ...entry('Reunión', 'Seguimiento', '2026-12-10'), details: 'privado' };
  const notices = list([p, meeting, { ...meeting, id: 'cancelada', meetingState: 'Cancelada' }]);
  assert.deepEqual(
    notices.map((n) => n.type),
    ['follow', 'follow', 'meeting']
  );
  assert.equal(notices[0].target.path, '/equipo/' + p.id);
  assert.equal(JSON.stringify(notices).includes('privado'), false);
});
test('ordena actividad, alerta de automatización, plan y temporizador sin duplicar cierres automáticos', () => {
  const t = task({ done: true, completedAt: now });
  const meeting = { ...entry('Reunión', 'Acta', today), done: true, completedAt: now - 300000 };
  const results = list([t, meeting], {
    events: [{ ruleId: 'r', recordId: t.id, action: 'finish', at: now }],
    rules: new Map([['r', 'Revisar pasos']]),
    automationError: true,
    finishedSession: 's',
    plan: [
      { taskId: 'm', from: now, issue: 'Cruce' },
      { taskId: t.id, from: now, completed: true, issue: 'Terminada' },
    ],
  });
  assert.equal(results.length, 5);
  assert.equal(results.find((n) => n.type === 'focus').target.path, '/enfoque');
  assert.equal(results.find((n) => n.type === 'plan').target.path, '/planificar?fecha=' + today);
  assert.equal(
    results.find((n) => n.urgent && n.type === 'automation').target.path,
    '/automatizaciones'
  );
  assert.deepEqual(
    results.slice(-2).map((n) => n.type),
    ['automation', 'completed']
  );
  assert.equal(noticeDate(results.at(-1), today), 'Hoy · 11:55');
});

test('muestra un cierre de hoy de inmediato aunque el reloj de la interfaz se actualice después', () => {
  const t = task({ done: true, completedAt: now + 1000 });
  assert.equal(list([t])[0].type, 'completed');
  t.completedAt = new Date('2026-12-16T00:00').getTime();
  assert.equal(list([t]).length, 0);
});
test('conserva la lectura en un bloqueo editado y diferencia un bloqueo nuevo', () => {
  const t = task({
    taskState: 'Bloqueada',
    history: [{ at: now - 1000, blocked: true, description: 'Inicio' }],
  });
  const original = list([t])[0].id;
  t.history.unshift({ at: now - 800, blocked: true, description: 'Edición' });
  assert.equal(list([t])[0].id, original);
  t.history.unshift(
    { at: now, blocked: true, description: 'Segundo bloqueo' },
    { at: now - 400, blocked: false, description: 'Desbloqueada' }
  );
  assert.notEqual(list([t])[0].id, original);
});
