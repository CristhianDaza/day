import test from 'node:test';
import assert from 'node:assert/strict';
import { entry } from '../src/model.ts';
import { exportJSON, parseBackup } from '../src/backup.ts';
import { prepareIdea, reviewIdeas, ideaMutations, assignIdeas } from '../src/inbox.ts';

const today = '2026-12-16';
const now = Date.parse(today + 'T10:00');
const idea = (title) => ({
  ...entry('Nota', title),
  inbox: true,
  updated: Date.parse('2026-12-10T12:00'),
});
const prepare = (x, items = []) => prepareIdea(x, items, today);
const review = (plans, items = plans.map((p) => p.source)) =>
  reviewIdeas(plans, new Map(items.map((x) => [x.id, x])), now);

test('conserva identidad, datos y versión al convertir, y distingue fecha relativa de fecha omitida', () => {
  const source = {
    ...idea('Revisar diseño mañana a las 9 prioridad alta'),
    details: 'No perder',
    favorite: true,
  };
  const plans = [prepare(source), prepare(idea('Reunión de diseño 12:30'))];
  const rows = review(plans);
  assert.match(rows[0].warnings.join(' '), /ya pasó/);
  const [task, meeting] = ideaMutations(rows);
  assert.equal(task.expected, source.updated);
  assert.ok(task.record.updated > source.updated);
  assert.equal(task.record.id, source.id);
  assert.equal(task.record.details, source.details);
  assert.equal(task.record.favorite, true);
  assert.equal(task.record.inbox, false);
  assert.equal(task.record.title, 'Revisar diseño');
  assert.equal(task.record.reminder, '2026-12-11T09:00');
  assert.equal(task.record.history[0].description, 'Tarea creada');
  assert.equal(task.record.priority, 'Alta');
  assert.equal(meeting.record.kind, 'Reunión');
  assert.equal(meeting.record.date, today);
  assert.equal(meeting.record.time, '12:30');
  assert.equal(meeting.record.reminder, undefined);
  const records = [task.record, meeting.record];
  assert.deepEqual(parseBackup(exportJSON(records)), records);
  assert.equal(source.inbox, true);
});
test('los vínculos originales tienen prioridad, se pueden sustituir, quitar y excluir', () => {
  const ana = entry('Persona', 'Ana'),
    laura = entry('Persona', 'Laura'),
    portal = entry('Proyecto', 'Portal');
  const source = { ...idea('Enviar mañana a las 9 con @Ana #Portal'), person: laura.id };
  const items = [ana, laura, portal, source, idea('Omitir'), idea('Idea sin fecha')];
  const plans = items.slice(3).map((x) => prepare(x, items));
  assert.equal(plans[0].draft.person, laura.id);
  assert.equal(plans[0].draft.project, portal.id);
  assert.match(plans[0].notes.join(' '), /persona original/);
  plans[1].included = false;
  plans[2].destination = 'Nota';
  assignIdeas(plans, { person: ana.id, project: '', date: '2026-12-25', destination: null });
  assert.equal(plans[1].draft.person, '');
  assert.equal(plans[2].draft.date, today);
  const [a, b] = ideaMutations(review(plans, items));
  assert.equal(a.record.reminder, '2026-12-25T09:00');
  assert.equal(a.record.person, ana.id);
  assert.equal(a.record.project, '');
  assert.equal(b.record.kind, 'Nota');
  assert.equal(b.record.date, '');
  assert.equal(b.record.inbox, false);
  assignIdeas(plans, { person: null, project: null, date: '', destination: 'Bandeja' });
  const kept = ideaMutations(review(plans, items));
  assert.equal(kept[0].record.title, source.title);
  assert.equal(kept[0].record.inbox, true);
  assert.equal(kept[0].record.person, ana.id);
  const untouched = prepare(idea('Pendiente'));
  untouched.destination = 'Bandeja';
  assert.deepEqual(ideaMutations(review([untouched])), []);
});
test('compara títulos resultantes entre propuestas y registros activos, sin confundir el propio registro', () => {
  const a = prepare(idea('Revisar código mañana')),
    b = prepare(idea('REVISAR CODIGO! en 10 días'));
  for (const row of review([a, b])) assert.match(row.warnings.join(' '), /duplicado/);
  b.included = false;
  assert.match(
    review([a], [a.source, idea(a.source.title)])[0].warnings.join(' '),
    /duplicado en Bandeja/
  );
  const similar = entry('Nota', '¿Revisar  código?');
  assert.doesNotMatch(
    review([a, b], [a.source, b.source, { ...similar, archived: true }])[0].warnings.join(' '),
    /duplicado/
  );
  assert.match(
    review([a, b], [a.source, b.source, similar])[0].warnings.join(' '),
    /duplicado en Nota/
  );
  assert.equal(review([prepare(idea('Sin duplicado'))])[0].warnings.length, 0);
});
test('detecta cruces entre reuniones del lote y con la agenda', () => {
  const plans = ['A 11:00', 'B 11:29', 'C 11:59'].map((s) => prepare(idea('Reunión ' + s)));
  const rows = review(plans);
  assert.match(rows[0].warnings[0], /Coincide con B/);
  assert.match(rows[1].warnings[0], /Coincide con A/);
  assert.equal(rows[2].warnings.length, 0);
  const meeting = { ...entry('Reunión', 'Daily', today), time: '12:00' };
  assert.match(review([plans[2]], [plans[2].source, meeting])[0].warnings[0], /Daily/);
});
test('bloquea la operación ante cambios, vínculos perdidos o datos incompletos', () => {
  const plan = prepare(idea('Reunión revisar 31/02'));
  const valid = prepare(idea('Otra'));
  const apply = () => ideaMutations(review([valid, plan]));
  assert.throws(apply, /fecha/);
  plan.draft.date = today;
  assert.throws(apply, /hora/);
  plan.draft.time = '09:00';
  plan.draft.title = '  ';
  assert.throws(apply, /título/);
  plan.draft.title = 'Revisar';
  plan.draft.project = 'missing';
  assert.throws(apply, /Proyecto/);
  plan.draft.project = '';
  assert.throws(() => ideaMutations(review([plan], [])), /cambió/);
  assert.throws(
    () => ideaMutations(review([plan], [{ ...plan.source, details: 'otra versión' }])),
    /cambió/
  );
  plan.included = false;
  assert.equal(apply().length, 1);
});
test('rechaza lotes que requieran más de una transacción', () => {
  const plans = Array.from({ length: 351 }, (_, i) => prepare(idea('Idea ' + i)));
  assert.throws(() => ideaMutations(review(plans)), /menos ideas/);
});
