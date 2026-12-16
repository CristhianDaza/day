import { normalize, taskStates } from './model.ts';
import { canSaveSearch, searchFilters } from './search.ts';
export type ViewScope = 'tareas' | 'reuniones' | 'calendario' | 'buscar';
export type SavedView = { name: string; filters: Record<string, string> };
const common = ['pendientes', 'hoy', 'completadas', 'canceladas'];
const options: Record<Exclude<ViewScope, 'buscar'>, Record<string, readonly string[] | null>> = {
  tareas: {
    estado: [...common, 'vencidas', 'finalizadas'],
    vista: ['lista', 'kanban', 'calendario'],
    proyecto: null,
    persona: null,
    prioridad: ['Alta', 'Media', 'Baja'],
    etiqueta: null,
    flujo: ['bloqueos', ...taskStates],
  },
  reuniones: { estado: [...common, 'anteriores'] },
  calendario: { periodo: ['Día', 'Semana', 'Mes'], proyecto: null },
};

export function viewFilters(scope: ViewScope, values: unknown) {
  if (scope === 'buscar') return searchFilters(values);
  const result: Record<string, string> = {};
  if (!values || typeof values !== 'object') return result;
  for (const [key, allowed] of Object.entries(options[scope])) {
    const value = (values as Record<string, unknown>)[key];
    if (typeof value === 'string' && value && (!allowed || allowed.includes(value)))
      result[key] = value;
  }
  if (scope === 'tareas') result.vista ??= 'lista';
  if (scope === 'calendario') result.periodo ??= 'Semana';
  return result;
}
export function readViews(scope: ViewScope, input: unknown): SavedView[] {
  if (!Array.isArray(input)) return [];
  const names = new Set<string>();
  const result: SavedView[] = [];
  for (const item of input) {
    if (typeof item?.name !== 'string' || !item.filters || typeof item.filters !== 'object')
      continue;
    const name = item.name.trim();
    if (!normalize(name) || name.length > 50 || names.has(normalize(name))) continue;
    const filters = viewFilters(scope, item.filters);
    if (scope === 'buscar' && !canSaveSearch(filters)) continue;
    names.add(normalize(name));
    result.push({ name, filters });
  }
  return result;
}
