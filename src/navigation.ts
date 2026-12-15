import {
  House,
  ClipboardList,
  CalendarDays,
  SquareCheckBig,
  FolderKanban,
  Users,
  NotebookPen,
  CalendarRange,
  Star,
  Archive,
  Trash2,
  Settings,
} from 'lucide-vue-next';
import type { Kind } from './model';
export const sections = [
  { path: '/', label: 'Hoy', icon: House },
  { path: '/daily', label: 'Mi Daily', icon: ClipboardList },
  { path: '/proximos', label: 'Próximos días', icon: CalendarRange },
  { path: '/favoritos', label: 'Favoritos', icon: Star },
  { path: '/tareas', label: 'Tareas', icon: SquareCheckBig, kind: 'Tarea' },
  { path: '/proyectos', label: 'Proyectos', icon: FolderKanban, kind: 'Proyecto' },
  { path: '/equipo', label: 'Equipo', icon: Users, kind: 'Persona' },
  { path: '/reuniones', label: 'Reuniones', icon: CalendarDays, kind: 'Reunión' },
  { path: '/notas', label: 'Notas', icon: NotebookPen, kind: 'Nota' },
  { path: '/archivo', label: 'Archivo', icon: Archive },
  { path: '/papelera', label: 'Papelera', icon: Trash2 },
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
