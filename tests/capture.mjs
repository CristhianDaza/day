import test from 'node:test';
import assert from 'node:assert/strict';
import { entry, seed } from '../src/model.ts';
import { captureEntry, parseCapture } from '../src/capture.ts';
import { parseBackup, exportJSON } from '../src/backup.ts';
import { shiftTask, oneOnOne } from '../src/workflow.ts';

const items = seed();
const laura = items.find((x) => x.title === 'Laura Gómez');
const portal = items.find((x) => x.title === 'Portal de clientes');
const today = '2026-12-16';
const parse = (text, records = items) => parseCapture(text, today, records);

test('prepara una tarea desde una frase en español y almacena la hora como recordatorio local', () => {
  const { draft, notes } = parse(
    'Revisar arquitectura mañana a las 10 con @Laura #Portal prioridad alta'
  );
  assert.deepEqual(draft, {
    kind: 'Tarea',
    title: 'Revisar arquitectura',
    date: '2026-12-17',
    time: '10:00',
    person: laura.id,
    project: portal.id,
    priority: 'Alta',
  });
  assert.deepEqual(notes, []);
  const result = captureEntry(draft);
  assert.equal(result.reminder, '2026-12-17T10:00');
  assert.equal(result.time, '');
  assert.equal(shiftTask(result, '2026-12-18').reminder, '2026-12-18T10:00');
  assert.deepEqual(parseBackup(exportJSON([result, portal, laura]))[0], result);
});
test('reconoce nombres completos, prioridad y expresiones de fecha sin dejar partes en el título', () => {
  const { draft } = parse(
    'Tarea: Ver cambios #Portal de clientes con @Laura Gomez, el próximo miércoles a las 11 de la mañana prioridad BAJA'
  );
  assert.equal(draft.title, 'Ver cambios');
  assert.equal(draft.person, laura.id);
  assert.equal(draft.project, portal.id);
  assert.equal(draft.date, '2026-12-23');
  assert.equal(draft.priority, 'Baja');
  assert.equal(draft.time, '11:00');
});
test('usa la hora de inicio de las reuniones y conserva la privacidad de una 1:1', () => {
  const { draft } = parse(
    'reunion: 1:1 con @"Laura Gómez" #"Portal de clientes" el viernes a las 3:30 p. m.'
  );
  const result = captureEntry(draft);
  assert.equal(result.kind, 'Reunión');
  assert.equal(result.title, '1:1');
  assert.equal(oneOnOne(result), true);
  assert.equal(result.time, '15:30');
  assert.equal(result.date, '2026-12-18');
  assert.equal(result.reminder, undefined);
  assert.equal(result.person, laura.id);
  assert.equal(result.project, portal.id);
  assert.equal(parse('Reunión con @Laura mañana a las 9').draft.title, 'Reunión con Laura Gómez');
  assert.equal(
    parse('Reunión de diseño para el viernes a las 3 pm con @Laura').draft.title,
    'Reunión de diseño'
  );
});
test('interpreta fechas locales, fin de año, día de la semana y año bisiesto', () => {
  for (const [raw, expected] of [
    ['hoy', '2026-12-16'],
    ['pasado mañana', '2026-12-18'],
    ['en 20 días', '2027-01-05'],
    ['domingo', '2026-12-20'],
    ['el lunes', '2026-12-21'],
    ['el 2/1', '2027-01-02'],
    ['29/02/2028', '2028-02-29'],
    ['2027-07-31', '2027-07-31'],
  ]) {
    const { draft } = parse('Preparar ' + raw);
    assert.equal(draft.date, expected, raw);
    assert.equal(draft.title, 'Preparar');
  }
  assert.equal(parseCapture('Volver mañana', '2026-12-31', []).draft.date, '2027-01-01');
});
test('respeta el formato horario de 12 y 24 horas, el mediodía y la medianoche', () => {
  for (const [raw, expected] of [
    ['a la 1 de la tarde', '13:00'],
    ['a las 12 am', '00:00'],
    ['12pm', '12:00'],
    ['7:05 AM', '07:05'],
    ['23:59', '23:59'],
    ['a las 8 de la noche', '20:00'],
    ['a las 10 de la mañana', '10:00'],
  ]) {
    const { draft } = parse('Llamar ' + raw);
    assert.equal(draft.time, expected, raw);
    assert.equal(draft.date, today);
    assert.equal(draft.title, 'Llamar');
  }
});
test('omite archivo y papelera y exige coincidencias inequívocas', () => {
  const other = entry('Persona', 'Laura Ruiz');
  const more = [
    ...items,
    other,
    { ...entry('Proyecto', 'Portal antiguo'), archived: true },
    { ...entry('Persona', 'Mario'), deletedAt: 1 },
  ];
  const { draft, notes } = parse('Validar con @Laura #Portal', more);
  assert.equal(draft.person, '');
  assert.equal(draft.project, portal.id);
  assert.equal(draft.title, 'Validar con @Laura');
  assert.match(notes[0], /varias/);
  assert.equal(parse('Validar @Laura Ruiz', more).draft.person, other.id);
  assert.equal(parse('Validar con @Mario', more).draft.person, '');
  assert.equal(parse('Revisar @Laura @Andres').draft.person, '');
  const unknown = parse('Validar #"Resultados del lunes" mañana');
  assert.equal(unknown.draft.title, 'Validar #"Resultados del lunes"');
  assert.equal(unknown.draft.date, '2026-12-17');
});
test('no elige entre valores contradictorios ni hace ajustes silenciosos a fechas imposibles', () => {
  for (const title of [
    'Revisar 31/02/2027 25:61 @Nadie',
    'Revisar hoy mañana 9:00 10:00 prioridad baja prioridad alta',
  ]) {
    const { draft, notes } = parse(title);
    assert.equal(draft.title, title);
    assert.equal(draft.date, '');
    assert.equal(draft.time, '');
    assert.ok(notes.length >= 3);
  }
  const raw = 'Enviar v1.2.3 a laura@empresa.co y revisar https://sitio.co/#Portal';
  assert.equal(parse(raw).draft.title, raw);
  assert.equal(captureEntry(parse(raw).draft).reminder, undefined);
});
