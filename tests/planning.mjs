import test from 'node:test';
import assert from 'node:assert/strict';
import { entry, toggleDone, setMeetingState } from '../src/model.ts';
import { initialContent, restoreNote, versioned, decision } from '../src/notes.ts';
import {
  range,
  monday,
  plusMonths,
  overlap,
  repeatMeetings,
  weeklyStats,
  weeklySummary,
  iCalendar,
  publicEvents,
} from '../src/planning.ts';
const today = '2026-12-15';
const meeting = { ...entry('Reunión', 'Revisión', today), time: '09:30' };
test('Semana de lunes a domingo, año nuevo y mes bisiesto', () => {
  assert.equal(monday('2027-01-01'), '2026-12-28');
  assert.equal(range('2027-01-01', 'Semana')[6], '2027-01-03');
  assert.equal(range('2028-02-01', 'Mes').length, 29);
  assert.equal(plusMonths('2028-01-31', 1), '2028-02-29');
  assert.deepEqual(range(today, 'Día'), [today]);
});
test('Cruces de horarios, encuentros consecutivos, cancelaciones y medianoche', () => {
  const other = { ...meeting, id: 'b', time: '10:00' };
  assert.equal(overlap(meeting, other), false);
  assert.equal(overlap({ ...meeting, duration: 45 }, other), true);
  assert.equal(overlap({ ...meeting, duration: 45 }, setMeetingState(other, 'Cancelada')), false);
  assert.equal(
    overlap({ ...meeting, time: '23:50' }, { ...other, date: '2026-12-16', time: '00:05' }),
    true
  );
});
test('Serie de reuniones con días límite y sin copiar acuerdos o anotaciones', () => {
  const source = {
    ...meeting,
    date: '2028-01-31',
    details: 'Privado',
    agreements: [{ title: 'Acción' }],
    repeatCount: 3,
    repeatMeeting: 'Mensual',
  };
  const next = repeatMeetings(source);
  assert.deepEqual(
    next.map((x) => x.date),
    ['2028-02-29', '2028-03-31']
  );
  assert.equal(next[0].seriesId, source.id);
  assert.equal(next[0].details, '');
  assert.equal(next[0].agreements, undefined);
  assert.deepEqual(repeatMeetings(next[0]), []);
  assert.throws(() => repeatMeetings({ ...source, repeatCount: 300 }));
});
test('iCalendar genera fechas locales y UTC, escapa caracteres y limita cada línea a 75 bytes', () => {
  const task = entry('Tarea', 'Prueba, punto; salto\n' + 'á'.repeat(120), today);
  const text = iCalendar([task, meeting], 0);
  assert.match(text, /DTSTART;VALUE=DATE:20261215/);
  assert.match(text, /DTEND;VALUE=DATE:20261216/);
  assert.match(text, /DTSTART:20261215T\d{6}Z/);
  assert.ok(text.includes('Prueba\\, punto\\; salto\\n'));
  assert.ok(text.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
  assert.ok(text.endsWith('END:VCALENDAR\r\n'));
});
test('Resumen semanal distingue cierre efectivo y fecha de vencimiento', () => {
  const task = toggleDone(
    entry('Tarea', 'Antigua', '2026-12-02'),
    new Date(today + 'T10:00').getTime()
  );
  const held = setMeetingState({ ...meeting, duration: 90 }, 'Finalizada');
  const stats = weeklyStats([task, held], today, today);
  assert.equal(stats.completed.length, 1);
  assert.equal(stats.due.length, 0);
  assert.equal(stats.hours, 1.5);
  assert.equal(stats.bars[1].closed, 1);
});
test('Informes e integración excluyen las sesiones privadas y compromisos derivados', () => {
  const one = { ...meeting, template: '1:1', title: 'Secreto', done: true };
  const associated = { ...entry('Tarea', 'Privada', today), meetingId: one.id };
  const all = [one, associated, { ...entry('Tarea', 'Excluida', today), excludeDaily: true }];
  const index = new Map(all.map((x) => [x.id, x]));
  assert.equal(publicEvents(all, index).length, 0);
  assert.doesNotMatch(
    weeklySummary(weeklyStats(all, today, today), index),
    /Secreto|Privada|Excluida/
  );
});
test('El editor respeta las notas de texto plano con etiquetas literales', () => {
  const note = entry('Nota', 'Vieja', '', '', '', '<b>texto</b>\nOtro');
  const doc = initialContent(note);
  assert.equal(doc.content[0].content[0].text, '<b>texto</b>');
  assert.equal(doc.content.length, 2);
});
test('Las versiones de una decisión son restaurables sin cambiar su ID ni acumular favoritos', () => {
  const old = decision();
  old.decision.context = 'Uno';
  const changed = versioned(
    { ...old, title: 'Nueva', decision: { ...old.decision, context: 'Dos' } },
    old
  );
  const restored = restoreNote(changed, changed.versions[0]);
  assert.equal(restored.decision.context, 'Uno');
  assert.equal(restored.id, old.id);
  assert.equal(versioned({ ...changed, favorite: true }, changed).versions.length, 1);
  let current = changed;
  for (let i = 0; i < 10; i++) current = versioned({ ...current, title: 'V' + i }, current);
  assert.equal(current.versions.length, 8);
});

test('Tiempo bloqueado medido solo dentro de la semana y únicamente con historial conocido', async () => {
  const { withHistory } = await import('../src/workflow.ts');
  const date = (s) => new Date(s).getTime();
  const blocked = withHistory(
    { ...entry('Tarea', 'A', today), taskState: 'Bloqueada' },
    undefined,
    date('2026-12-13T23:00')
  );
  const working = withHistory(
    { ...blocked, taskState: 'En progreso' },
    blocked,
    date('2026-12-14T01:00')
  );
  const again = withHistory(
    { ...working, taskState: 'Bloqueada' },
    working,
    date('2026-12-15T09:30')
  );
  const old = {
    ...blocked,
    id: 'old',
    history: [{ at: date('2026-12-13T21:00'), description: 'Cambio' }],
  };
  const stats = weeklyStats([again, old], today, today, '', date('2026-12-15T10:15'));
  assert.equal(stats.blockedTotal, 105);
});
