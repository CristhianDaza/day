import test from 'node:test';
import assert from 'node:assert/strict';
import { entry, day } from '../src/model.ts';
import { searchFilters, findRecords, category, matchParts, matchContext } from '../src/search.ts';
import { validateSettings, settingsPlan } from '../src/settingsBackup.ts';

const project = entry('Proyecto', 'Área técnica');
const person = entry('Persona', 'Óscar');
const task = entry('Tarea', 'Dar seguimiento', '2026-12-16', project.id, person.id);
const meeting = {
  ...entry('Reunión', 'Sesión', '2026-12-17', project.id),
  agreements: [{ title: 'Acordar horarios' }],
};
const note = entry('Nota', 'Información');
const sprint = {
  ...entry('Nota', 'Preparar sprint'),
  sprint: { start: '2026-12-10', end: '2026-12-16' },
};
const decision = { ...entry('Nota', 'Elegir proveedor'), decision: { date: '2026-12-16' } };
const rows = [
  task,
  meeting,
  project,
  person,
  note,
  sprint,
  decision,
  { ...entry('Nota', 'Información'), archived: true },
  { ...entry('Tarea', 'Eliminar', '2026-12-16'), deletedAt: 1 },
];
const index = new Map(rows.map((x) => [x.id, x]));
const find = (f) => findRecords(rows, index, searchFilters(f));
test('cruza tipo, texto, proyecto, persona y fechas inclusivas sin mostrar archivo o papelera', () => {
  const filters = {
    q: ' oscar ',
    tipo: 'Tarea',
    proyecto: project.id,
    persona: person.id,
    desde: task.date,
    hasta: task.date,
  };
  assert.deepEqual(find(filters), [task]);
  assert.deepEqual(find({ ...filters, desde: '2026-12-17' }), []);
  assert.deepEqual(find({ persona: 'inexistente' }), []);
  assert.deepEqual(find({ tipo: 'Persona', proyecto: project.id }), [person]);
  assert.deepEqual(find({ tipo: 'Proyecto', persona: person.id }), [project]);
  assert.deepEqual(find({ q: 'informacion' }), [note]);
  assert.deepEqual(find({ q: 'acordar' }), [meeting]);
  assert.deepEqual(find({}), []);
  assert.deepEqual(
    searchFilters({
      q: ['abc'],
      tipo: 'toString',
      desde: '2026-02-31',
      proyecto: 'a/b',
      persona: 22,
      foo: 'x',
    }),
    {}
  );
});
test('distingue notas especializadas y fechas de registro y edición', () => {
  assert.deepEqual(find({ tipo: 'Nota' }), [note]);
  assert.deepEqual(find({ tipo: 'Nota', desde: '2020-01-01' }), []);
  assert.deepEqual(find({ tipo: 'Nota', desde: day(0, note.updated), fecha: 'edicion' }), [note]);
  assert.deepEqual(find({ desde: '2026-12-16', hasta: '2026-12-16' }).map(category).sort(), [
    'Decisión',
    'Sprint',
    'Tarea',
  ]);
  assert.deepEqual(find({ desde: '2026-12-17' }), [meeting]);
  assert.equal(category({ ...note, blueprint: 'Tarea' }), 'Plantilla');
  assert.equal(category({ ...note, inbox: true }), 'Idea');
});
test('resalta coincidencias literales sin perder tildes, espacios ni caracteres combinados', () => {
  for (const [text, q, expected] of [
    ['  Café, CAFÉ y café', 'cafe', ['Café', 'CAFÉ', 'café']],
    ['[a]* aparece [a]*', '[a]*', ['[a]*', '[a]*']],
    ['📝 <b>Óscar</b>', 'oscar', ['Óscar']],
    ['abc', '', []],
  ]) {
    const parts = matchParts(text, q);
    assert.equal(parts.map((p) => p.text).join(''), text);
    assert.deepEqual(
      parts.filter((p) => p.hit).map((p) => p.text),
      expected
    );
  }
  const excerpt = matchParts('otro '.repeat(1200) + 'Última prueba', 'ultima', true);
  assert.equal(excerpt.find((p) => p.hit).text, 'Última');
  assert.equal(matchContext(task, index, 'tecnica'), project.title);
  assert.equal(matchContext(meeting, index, 'horarios'), 'Acordar horarios');
});
test('las búsquedas de respaldo se validan y combinan por nombre normalizado', () => {
  const local = { buscar: [{ name: 'Día', filters: { tipo: 'Tarea' } }] };
  const source = {
    buscar: [
      { name: 'dia', filters: { q: 'prueba', persona: person.id } },
      { name: 'Fechas', filters: { desde: task.date } },
    ],
  };
  const plan = settingsPlan(validateSettings(source), local, task.date, { buscar: 'add' });
  assert.deepEqual(plan.preview[0].conflicts, ['dia']);
  assert.deepEqual(plan.changes.buscar, [...local.buscar, source.buscar[1]]);
  assert.deepEqual(settingsPlan(source, local, task.date, { buscar: 'replace' }).changes, source);
  for (const filters of [
    {},
    { tipo: 'cualquiera' },
    { q: 'algo', url: 'x' },
    { desde: '2026-02-30' },
    { desde: '2026-12-17', hasta: task.date },
    { persona: 'a/b' },
  ]) {
    assert.throws(() => validateSettings({ buscar: [{ name: 'Mal', filters }] }));
  }
});
