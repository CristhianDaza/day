import {
  House,
  History,
  BookOpen,
  Inbox,
  Bell,
  Plug,
  Workflow,
  Timer,
  PanelsTopLeft,
  Flag,
  Files,
  ClipboardList,
  ChartNoAxesCombined,
  ChartLine,
  BookOpenCheck,
  CalendarCheck,
  CalendarDays,
  SquareCheckBig,
  FolderKanban,
  Users,
  NotebookPen,
  CalendarRange,
  ListChecks,
  Star,
  Archive,
  Trash2,
  Settings,
} from 'lucide-vue-next';
import type { Kind } from './model';
export const sections = [
  { path: '/', label: 'Hoy', icon: House },
  { path: '/bandeja', label: 'Bandeja', icon: Inbox },
  { path: '/notificaciones', label: 'Notificaciones', icon: Bell },
  { path: '/planificar', label: 'Planificar', icon: CalendarCheck },
  { path: '/enfoque', label: 'Enfoque', icon: Timer },
  { path: '/daily', label: 'Mi Daily', icon: ClipboardList },
  { path: '/calendario', label: 'Calendario', icon: CalendarDays },
  { path: '/proximos', label: 'Próximos días', icon: CalendarRange },
  { path: '/favoritos', label: 'Favoritos', icon: Star },
  { path: '/tareas', label: 'Tareas', icon: SquareCheckBig, kind: 'Tarea' },
  { path: '/proyectos', label: 'Proyectos', icon: FolderKanban, kind: 'Proyecto' },
  { path: '/equipo', label: 'Equipo', icon: Users, kind: 'Persona' },
  { path: '/reuniones', label: 'Reuniones', icon: CalendarDays, kind: 'Reunión' },
  { path: '/notas', label: 'Notas', icon: NotebookPen, kind: 'Nota' },
  { path: '/decisiones', label: 'Decisiones', icon: BookOpenCheck, kind: 'Nota' },
  { path: '/informes', label: 'Informes', icon: ChartNoAxesCombined },
  { path: '/tendencias', label: 'Tendencias', icon: ChartLine },
  { path: '/revision-semanal', label: 'Revisión semanal', icon: ListChecks },
  { path: '/liderazgo', label: 'Liderazgo', icon: PanelsTopLeft },
  { path: '/sprints', label: 'Sprints', icon: Flag },
  { path: '/plantillas', label: 'Plantillas', icon: Files },
  { path: '/actividad', label: 'Historial de actividad', icon: History },
  { path: '/archivo', label: 'Archivo', icon: Archive },
  { path: '/papelera', label: 'Papelera', icon: Trash2 },
  { path: '/automatizaciones', label: 'Automatizaciones', icon: Workflow },
  { path: '/integraciones', label: 'Integraciones', icon: Plug },
  { path: '/ayuda', label: 'Ayuda y guías', icon: BookOpen },
  { path: '/preferencias', label: 'Preferencias', icon: Settings },
] satisfies { path: string; label: string; icon: typeof House; kind?: Kind }[];
export const sectionFor = (kind: Kind) => sections.find((x) => x.kind === kind)!;
export const filters = {
  todas: 'Todas',
  pendientes: 'Pendientes',
  hoy: 'Para hoy',
  vencidas: 'Vencidas',
  completadas: 'Completadas',
  finalizadas: 'Completadas hoy',
  anteriores: 'Por cerrar',
  canceladas: 'Canceladas',
};

export const defaultDock = ['/', '/tareas', '/calendario', '/bandeja'];
export const defaultNavigation = () => ({
  stars: [] as string[],
  closed: [] as string[],
  home: '/',
  dock: [...defaultDock],
  essential: false,
});

const areas = {
  'Mi espacio': ['/', '/bandeja', '/notificaciones', '/favoritos', '/daily', '/enfoque'],
  ['Planificación']: ['/planificar', '/calendario', '/proximos', '/revision-semanal'],
  ['Gestión']: ['/tareas', '/proyectos', '/sprints', '/notas', '/decisiones'],
  ['Colaboración']: ['/equipo', '/reuniones', '/liderazgo'],
  ['Análisis']: ['/informes', '/tendencias'],
  ['Organización']: [
    '/plantillas',
    '/automatizaciones',
    '/integraciones',
    '/actividad',
    '/archivo',
    '/papelera',
    '/ayuda',
  ],
};
export const navigationAreas = Object.entries(areas).map(([label, paths]) => ({
  label,
  links: paths.map((path) => sections.find((s) => s.path === path)!),
}));
export const essentials = [
  '/',
  '/bandeja',
  '/tareas',
  '/calendario',
  '/proyectos',
  '/reuniones',
  '/notas',
  '/ayuda',
];

export const isSection = (path: unknown): path is string =>
  sections.some((section) => section.path === path);
export function readDock(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.length !== 4 ||
    new Set(value).size !== 4 ||
    !value.every(isSection)
  )
    return [...defaultDock];
  return value;
}
const shortNames: Record<string, string> = {
  '/calendario': 'Agenda',
  '/revision-semanal': 'Revisión',
  '/notificaciones': 'Avisos',
  '/actividad': 'Historial',
  '/proximos': 'Próximos',
  '/preferencias': 'Ajustes',
  '/ayuda': 'Ayuda',
  '/integraciones': 'Conexiones',
  '/automatizaciones': 'Reglas',
};
export function dockLink(path: string) {
  const section = sections.find((s) => s.path === path)!;
  return { ...section, short: shortNames[path] ?? section.label };
}
