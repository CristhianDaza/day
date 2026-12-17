import type { Entry, Kind } from '../model';

export const pageTopics: Record<string, string> = {
  '/': 'hoy',
  '/bandeja': 'bandeja',
  '/actividad': 'actividad',
  '/notificaciones': 'notificaciones',
  '/planificar': 'plan-diario',
  '/enfoque': 'enfoque',
  '/daily': 'daily',
  '/calendario': 'calendario',
  '/proximos': 'proximos',
  '/favoritos': 'favoritos',
  '/tareas': 'tareas',
  '/proyectos': 'proyectos',
  '/equipo': 'equipo',
  '/reuniones': 'reuniones',
  '/notas': 'notas',
  '/decisiones': 'decisiones',
  '/informes': 'informes',
  '/tendencias': 'tendencias',
  '/revision-semanal': 'revision-semanal',
  '/liderazgo': 'liderazgo',
  '/sprints': 'sprints',
  '/plantillas': 'plantillas',
  '/archivo': 'archivo',
  '/papelera': 'papelera',
  '/automatizaciones': 'automatizaciones',
  '/integraciones': 'integraciones',
  '/preferencias': 'preferencias',
  '/equipo/:id': 'persona',
  '/proyectos/:id': 'proyecto',
  '/buscar': 'buscar',
  '/ayuda': 'ayuda',
};

const forms: Record<Kind, string> = {
  Tarea: 'planificacion',
  Proyecto: 'proyectos',
  Persona: 'equipo',
  ['Reunión']: 'reuniones',
  Nota: 'notas',
};
export function entryTopic(x: Entry) {
  if (x.sprint) return 'sprints';
  if (x.blueprint) return 'plantillas';
  if (x.inbox) return 'bandeja';
  if (x.decision) return 'decisiones';
  return forms[x.kind];
}
export const helpLink = (id: string) => ({ path: '/ayuda', query: { guia: id } });
