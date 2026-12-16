// @vitest-environment jsdom
import { it, expect } from 'vitest';
import { articles, byId, metadata, groups, searchHelp } from '../src/help/catalog';
import { pageTopics, entryTopic } from '../src/help/topics';
import { checklist, steps } from '../src/help/orientation';
import { entry, kinds, taskStates, meetingStates, templates } from '../src/model';
import { routes } from '../src/router';
import { makeSprint, makeTemplate } from '../src/productivity';
import { decision } from '../src/notes';

it('cada ruta, formulario y paso de aprendizaje tiene una guía existente', () => {
  const paths = routes.filter((r) => !('redirect' in r)).map((r) => r.path);
  expect(Object.keys(pageTopics).sort()).toEqual(paths.sort());
  const forms = [
    ...kinds.map((k) => entry(k)),
    decision(),
    makeSprint('2026-01-01'),
    makeTemplate(),
    { ...entry('Nota'), inbox: true },
  ];
  const buttons = import.meta.glob('../src/**/*.vue', {
    query: '?raw',
    import: 'default',
    eager: true,
  });
  const topics = Object.values(buttons).flatMap((value) =>
    Array.from(String(value).matchAll(/<HelpButton\b[^>]*?\stopic="([^"]+)"/g), (m) => m[1])
  );
  expect(topics).toContain('acceso');
  for (const id of [
    ...Object.values(pageTopics),
    ...forms.map(entryTopic),
    ...checklist.map((x) => x.id),
    ...topics,
  ])
    expect(byId.has(id), id).toBe(true);
  for (const step of steps) expect(paths).toContain(step.path);
});
it('valida categorías, contenido, vínculos, destinos y claves sin duplicados', () => {
  expect(articles.map((a) => a.id).sort()).toEqual(Object.keys(metadata).sort());
  expect(new Set(articles.map((a) => a.group))).toEqual(new Set(Object.keys(groups)));
  for (const a of articles) {
    expect(a.summary.length, a.id).toBeGreaterThan(35);
    expect(a.blocks.filter((b) => b.kind === 'h2').length, a.id).toBeGreaterThanOrEqual(2);
    expect(a.title, a.id).not.toContain('#');
    for (const b of a.blocks)
      for (const line of b.lines) {
        expect(line.split('**').length % 2, a.id).toBe(1);
        expect(line, a.id).not.toMatch(/\]\(|<\w+>|^#/);
      }
    for (const link of a.related) {
      expect(link).not.toBe(a.id);
      expect(byId.has(link), a.id + ' → ' + link).toBe(true);
    }
    if (a.destination) {
      expect(Object.hasOwn(pageTopics, a.destination)).toBe(true);
      expect(a.destination).not.toContain(':');
    }
  }
});
it('cubre los estados de trabajo, las plantillas y los controles del editor', () => {
  const read = (id: string) =>
    byId
      .get(id)!
      .blocks.flatMap((b) => b.lines)
      .join(' ')
      .toLowerCase();
  for (const state of taskStates) expect(read('tareas')).toContain(state.toLowerCase());
  for (const term of [...meetingStates, ...Object.keys(templates)])
    expect(read('reuniones')).toContain(term.toLowerCase());
  for (const term of [
    'estimación',
    'dependencia',
    'tiempo registrado',
    'duplicar',
    'etiquetas',
    'historial',
    'subtareas',
    'recordatorio',
  ])
    expect(read('planificacion')).toContain(term);
  for (const term of ['tabla', 'enlace', 'markdown', 'borrador', '@', 'historial'])
    expect(read('notas')).toContain(term);
});
it.each([
  ['¿Cómo preparo mi Daily?', 'preparar-daily'],
  ['¿Cómo recupero una tarea eliminada?', 'papelera'],
  ['¿Cómo hago seguimiento a un integrante?', 'uno-a-uno'],
  ['¿Cómo creo una tarea recurrente?', 'repetir'],
  ['¿Qué información se incluye en los informes?', 'informes'],
  ['CONFIGURACIÓN', 'preferencias'],
  ['modo esencial', 'preferencias'],
  ['búsqueda avanzada', 'buscar'],
  ['historial de actividad', 'actividad'],
  ['deshacer cambios', 'actividad'],
  ['captura inteligente', 'captura'],
  ['organizar ideas por lote', 'organizar-ideas'],
  ['duplicados en bandeja', 'organizar-ideas'],
  ['captura rápida', 'bandeja'],
  ['historial de búsquedas', 'buscar'],
  ['búsquedas guardadas', 'buscar'],
  ['ordenar accesos rápidos', 'favoritos'],
  ['vistas guardadas', 'vistas'],
  ['color de acento', 'preferencias'],
  ['días laborables', 'preferencias'],
  ['planificación inteligente', 'plan-diario'],
  ['sobrecarga y disponibilidad', 'capacidad'],
  ['automatizar tareas', 'automatizaciones'],
  ['avisos sin leer', 'notificaciones'],
  ['horario de silencio', 'avisos'],
  ['aplazar', 'avisos'],
  ['resumen diario', 'avisos'],
  ['revisión semanal', 'revision-semanal'],
  ['comparar semanas', 'revision-semanal'],
  ['historial de cierres', 'tendencias'],
  ['comparativa mensual', 'tendencias'],
  ['cumplimiento prioridades', 'tendencias'],
  ['cronómetro', 'enfoque'],
  ['backup', 'respaldos'],
  ['restaurar ajustes', 'respaldos'],
  ['cambiar dispositivo', 'respaldos'],
  ['ADR', 'decisiones'],
  ['pull request', 'github'],
  ['1:1', 'uno-a-uno'],
  ['papelera', 'papelera'],
])('responde a %s entre las primeras tres opciones', (text, id) => {
  expect(
    searchHelp(text)
      .slice(0, 3)
      .map((x) => x.id)
  ).toContain(id);
});
it('limita resultados por categoría y admite una búsqueda sin coincidencias', () => {
  expect(searchHelp('', 'guias').length).toBeGreaterThanOrEqual(9);
  expect(searchHelp('calendario', 'espacio').every((a) => a.group === 'espacio')).toBe(true);
  expect(searchHelp('zzzzzzzzzz')).toEqual([]);
});
