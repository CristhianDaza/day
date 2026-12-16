import { normalize } from '../model';
import { pageTopics } from './topics';

export const groups = {
  inicio: 'Primeros pasos',
  espacio: 'Mi espacio',
  trabajo: 'Tareas y proyectos',
  equipo: 'Equipo y liderazgo',
  conocimiento: 'Notas y decisiones',
  plan: 'Planificación e informes',
  conexiones: 'Integraciones',
  datos: 'Preferencias y datos',
  guias: 'Guías prácticas',
  soporte: 'Atajos y dudas',
};
export type Group = keyof typeof groups;

type Meta = { keywords: string; related: string[]; destination?: string };
function topic(keywords: string, related: string, destination?: string): Meta {
  return { keywords, related: related.split(' '), destination };
}
export const metadata: Record<string, Meta> = {
  inicio: topic(
    'empezar bienvenida nuevo usuario primeros pasos',
    'primer-dia acceso ayuda atajos',
    '/'
  ),
  acceso: topic(
    'login correo contraseña iniciar sesion entrar salir demo',
    'sincronizacion instalar preferencias',
    '/preferencias'
  ),
  ayuda: topic('tutorial tour omitir recorrido guia aprendizaje ayuda', 'inicio atajos preguntas'),
  editor: topic(
    'formulario editar crear guardar nuevo tipo cambiar descartar vincular relacionados',
    'atajos archivo papelera sincronizacion'
  ),
  hoy: topic(
    'inicio dashboard panel progreso agenda pendientes prioridades personalizar jornada tiempo libre capacidad línea de tiempo',
    'notificaciones revision-semanal plan-diario primer-dia tareas reuniones daily'
  ),
  avisos: topic(
    'personalizar notificaciones horario de silencio aplazar posponer reactivar resumen diario categorias visibles silenciar',
    'notificaciones preferencias repetir enfoque',
    '/preferencias'
  ),
  actividad: topic(
    'historial de actividad deshacer cambios anteriores lote comparar recuperar edición acciones recientes',
    'organizar-ideas papelera archivo respaldos privacidad'
  ),
  notificaciones: topic(
    'centro notificaciones actividad campana alertas sin leer leidas recordatorios pendientes avisos vencimientos bloqueos historial',
    'avisos actividad hoy automatizaciones preferencias repetir plan-diario'
  ),
  bandeja: topic(
    'captura rapida idea inbox convertir en tarea pasar a notas',
    'captura organizar-ideas tareas notas atajos'
  ),
  'organizar-ideas': topic(
    'organizar ideas por lote varias selección interpretar duplicados bandeja responsable proyecto fecha cambios',
    'bandeja captura actividad tareas reuniones notas',
    '/bandeja'
  ),
  captura: topic(
    'captura inteligente idioma natural frase fecha mañana prioridad menciones persona proyecto vista previa tarea reunión',
    'bandeja organizar-ideas planificacion repetir reuniones atajos',
    '/bandeja'
  ),
  proximos: topic('futuro proximos dias mañana pendientes', 'calendario planificacion reuniones'),
  favoritos: topic(
    'estrella fijar destacados ordenar accesos rapidos menu secciones recientes',
    'buscar proyectos notas'
  ),
  buscar: topic(
    'buscador encontrar busqueda avanzada filtrar registros paleta de comandos ctrl k navegar filtros fechas historial de busquedas recientes busquedas guardadas resaltar coincidencias',
    'favoritos atajos archivo papelera vistas respaldos privacidad',
    '/buscar'
  ),
  'plan-diario': topic(
    'planificar mi día planificación inteligente propuesta bloques horario tareas descansos tiempo capacidad',
    'hoy calendario planificacion enfoque preferencias revision-semanal'
  ),
  enfoque: topic(
    'temporizador cronometro pomodoro tiempo registrar minutos descanso libre concentracion',
    'plan-diario planificacion informes preferencias'
  ),
  daily: topic(
    'standup resumen ayer hoy bloqueo compartir borrador viernes lunes día laborable',
    'preparar-daily tareas reuniones privacidad'
  ),
  vistas: topic(
    'guardar vista filtros personalizados vistas guardadas editar eliminar reutilizar',
    'tareas reuniones calendario preferencias',
    '/tareas'
  ),
  calendario: topic(
    'agenda fecha exportar ics ical cruce horarios mes semana dia',
    'plan-diario proximos reuniones google vistas'
  ),
  tareas: topic(
    'tablero kanban filtros mover arrastrar lista estado prioridad bloqueos',
    'planificacion repetir automatizaciones enfoque editor vistas'
  ),
  planificacion: topic(
    'crear tarea campos dependencia subtarea recordatorio etiquetas tiempo estimacion fecha vencimiento duplicar historial',
    'tareas repetir enfoque riesgos editor',
    '/tareas'
  ),
  repetir: topic(
    'crear tarea recurrente recurrencia repetir repeticion periodica reprogramar aplazar',
    'planificacion automatizaciones reuniones calendario',
    '/tareas'
  ),
  proyectos: topic(
    'crear proyecto miembros color fecha objetivo',
    'proyecto nuevo-proyecto equipo editor'
  ),
  proyecto: topic(
    'detalle proyecto progreso porcentaje avance kanban integrantes',
    'proyectos sprints liderazgo',
    '/proyectos'
  ),
  equipo: topic(
    'persona equipo miembro rol tecnologias foto desarrollo fortalezas seguimiento perfil',
    'persona capacidad uno-a-uno liderazgo editor'
  ),
  persona: topic(
    'perfil integrante historial objetivos privados progreso crecimiento',
    'equipo capacidad automatizaciones uno-a-uno acuerdos',
    '/equipo'
  ),
  reuniones: topic(
    'reunion agenda programar estado seguimiento repetir serie plantilla',
    'acuerdos uno-a-uno calendario ia editor vistas'
  ),
  acuerdos: topic(
    'convertir acuerdo en tarea compromiso accion',
    'reuniones uno-a-uno planificacion',
    '/reuniones'
  ),
  capacidad: topic(
    'capacidad disponibilidad individual ausencias jornada horarios sobrecarga reasignar distribuir tareas responsable equipo',
    'liderazgo persona equipo planificacion',
    '/liderazgo'
  ),
  liderazgo: topic(
    'carga equipo responsable revision seguimiento',
    'capacidad riesgos persona lider sprints'
  ),
  riesgos: topic(
    'riesgo deuda tecnica impacto mitigacion',
    'liderazgo planificacion informes',
    '/liderazgo'
  ),
  notas: topic(
    'nota editor texto formato markdown tabla mencionar enlace referencia borrador restaurar version',
    'decisiones bandeja plantillas editor'
  ),
  decisiones: topic(
    'registrar decision tecnica ADR propuesta justificacion alternativas',
    'notas decidir proyecto editor'
  ),
  plantillas: topic('plantilla reutilizar copia modelo', 'reuniones notas planificacion editor'),
  tendencias: topic(
    'tendencias productividad historial de cierres comparativa mensual comparar meses evolución graficas semanales cumplimiento prioridades tiempo en bloqueo carga de trabajo',
    'revision-semanal informes cierre enfoque respaldos'
  ),
  'revision-semanal': topic(
    'revision semanal guiada comparar semanas balance reprogramar vencidas preparar proximas prioridades compromisos equipo',
    'tendencias informes cierre hoy plan-diario acuerdos planificacion'
  ),
  informes: topic(
    'que incluye informacion informe semanal reporte metricas horas descargar estadisticas',
    'tendencias revision-semanal cierre privacidad enfoque daily'
  ),
  sprints: topic(
    'sprint alcance retrospectiva objetivo iteracion',
    'planificar liderazgo tareas editor'
  ),
  automatizaciones: topic(
    'automatizar reglas acciones recurrentes automaticas rutinas disparador condiciones seguimiento programar prioridad recordatorios historial',
    'repetir tareas persona preferencias sincronizacion'
  ),
  integraciones: topic(
    'integracion configurar conectar servicios externos',
    'google github ia privacidad'
  ),
  google: topic(
    'google calendar importar sincronizar agenda eventos oauth',
    'integraciones calendario privacidad',
    '/integraciones'
  ),
  github: topic(
    'github issues pr pull request repositorio',
    'integraciones tareas',
    '/integraciones'
  ),
  ia: topic(
    'inteligencia artificial openai ia resumir reunion resumen automatico',
    'acuerdos integraciones privacidad',
    '/integraciones'
  ),
  archivo: topic('archivado desarchivar recuperar oculto', 'papelera editor buscar'),
  papelera: topic(
    'restaurar recuperar tarea eliminada borrada borrar eliminar definitivamente',
    'recuperar actividad archivo respaldos'
  ),
  preferencias: topic(
    'configuracion ajustes modo esencial avanzado areas de trabajo tema oscuro claro nombre compacto notificaciones avisos color acento sistema barra inferior movil jornada descansos dias laborables pagina de inicio',
    'avisos notificaciones instalar sincronizacion respaldos atajos vistas hoy'
  ),
  sincronizacion: topic(
    'sin conexion offline cambios conflicto sincronizacion firestore copia local reintentar',
    'instalar respaldos acceso privacidad',
    '/preferencias'
  ),
  respaldos: topic(
    'respaldo integral backup copia seguridad json restaurar ajustes preferencias importar exportar migrar cambiar dispositivo transferir conflictos vista previa',
    'recuperar sincronizacion privacidad preferencias automatizaciones tendencias',
    '/preferencias'
  ),
  privacidad: topic(
    'datos privados compartir excluir informacion sensible',
    'daily informes respaldos integraciones',
    '/preferencias'
  ),
  instalar: topic(
    'instalar celular movil telefono android iphone pwa actualizar',
    'acceso sincronizacion preferencias',
    '/preferencias'
  ),
  'primer-dia': topic('organizar primer dia rutina', 'hoy bandeja tareas calendario', '/'),
  'preparar-daily': topic(
    'como preparo preparar mi daily standup diario',
    'daily tareas privacidad',
    '/daily'
  ),
  'nuevo-proyecto': topic(
    'gestionar proyecto desde cero',
    'proyectos proyecto equipo informes',
    '/proyectos'
  ),
  'uno-a-uno': topic(
    'organizar reunion 1:1 uno a uno seguimiento integrante',
    'persona reuniones acuerdos privacidad',
    '/equipo'
  ),
  planificar: topic(
    'planificar sprint organizar retrospectiva',
    'sprints liderazgo informes',
    '/sprints'
  ),
  decidir: topic(
    'documentar registrar decision tecnica arquitectura',
    'decisiones notas proyectos',
    '/decisiones'
  ),
  cierre: topic(
    'cierre semanal viernes revisar semana',
    'revision-semanal informes reuniones proximos',
    '/revision-semanal'
  ),
  recuperar: topic(
    'como recupero informacion eliminada restaurar papelera',
    'papelera archivo respaldos',
    '/papelera'
  ),
  lider: topic(
    'lideres tecnicos lider tecnico gestion equipo buenas practicas',
    'liderazgo riesgos uno-a-uno cierre',
    '/liderazgo'
  ),
  atajos: topic('comandos teclado shortcuts ctrl alt tecla', 'buscar bandeja notas editor'),
  preguntas: topic(
    'preguntas frecuentes faq errores problema fallo solucion no funciona',
    'sincronizacion acceso recuperar integraciones'
  ),
};

type Block = { kind: 'p' | 'h2' | 'ul' | 'ol'; lines: string[] };
function parse(path: string, markdown: string) {
  const [, group, id] = path.match(/articles\/(\w+)\/([\w-]+)\.md$/)!;
  const [heading, summary, ...parts] = markdown.trim().replaceAll('\r', '').split(/\n\n+/);
  const title = heading.replace(/^# /, '');
  const blocks: Block[] = parts.map((part) => {
    if (part.startsWith('## ')) return { kind: 'h2', lines: [part.slice(3)] };
    if (/^(?:- |1\. )/.test(part))
      return {
        kind: part.startsWith('-') ? 'ul' : 'ol',
        lines: part.split(/\n(?=- |\d+\. )/).map((line) => line.replace(/^(?:-|\d+\.) /, '')),
      };
    return { kind: 'p', lines: [part] };
  });
  const meta = metadata[id];
  const destination =
    meta.destination ?? Object.keys(pageTopics).find((key) => pageTopics[key] === id);
  return {
    id,
    group: group as Group,
    title,
    summary,
    blocks,
    related: meta.related,
    destination,
    fields: [title, meta.keywords, summary, markdown].map((value) => tokens(value).join(' ')),
  };
}
// Group common question forms with the words used in controls and headings.
const variants = new Map(
  Object.entries({
    creo: 'crear',
    recupero: 'recuperar',
    preparo: 'preparar',
    restauro: 'restaurar',
    guardo: 'guardar',
    informes: 'informe',
    reuniones: 'reunion',
    decisiones: 'decision',
    notificaciones: 'notificacion',
    integraciones: 'integracion',
    opciones: 'opcion',
    acciones: 'accion',
    versiones: 'version',
    tareas: 'tarea',
    proyectos: 'proyecto',
    notas: 'nota',
    objetivos: 'objetivo',
    borradores: 'borrador',
    eliminados: 'eliminado',
    eliminadas: 'eliminada',
    acuerdos: 'acuerdo',
    bloqueos: 'bloqueo',
    recordatorios: 'recordatorio',
  })
);
function tokens(text: string) {
  return normalize(text)
    .split(/[^a-z0-9]+/)
    .map((w) => variants.get(w) ?? w);
}

// Loaded only by the help page and the contextual reader.
const sources = import.meta.glob<string>('./articles/*/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const order = Object.keys(metadata);
export const articles = Object.entries(sources)
  .map(([path, content]) => parse(path, content))
  .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
export type Article = (typeof articles)[number];
export const byId = new Map(articles.map((a) => [a.id, a]));
const ignore = new Set(
  'a al con como cual de del el en es esta hago hacer la las lo los me mi para por puedo que se un una y'.split(
    ' '
  )
);
export function searchHelp(query: string, group = '') {
  const words = [...new Set(tokens(query).filter((w) => w && !ignore.has(w)))];
  const candidates = articles.filter((a) => !group || a.group === group);
  if (!words.length) return candidates;
  return candidates
    .map((article) => {
      const scores = words.map((w) => {
        const i = article.fields.findIndex((field) => (' ' + field).includes(' ' + w));
        return i < 0 ? 0 : [12, 9, 5, 1][i];
      });
      const hits = scores.filter(Boolean).length;
      return {
        article,
        score:
          hits < Math.ceil(words.length * 0.6) ? 0 : hits * 100 + scores.reduce((a, b) => a + b, 0),
      };
    })
    .filter((x) => x.score)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.article);
}
