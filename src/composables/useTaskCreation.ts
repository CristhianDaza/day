import { useRoute } from 'vue-router';
import { entry, setTaskState, taskStates, type TaskState } from '../model';
import { useDaily } from '../stores/daily';

export function useTaskCreation() {
  const store = useDaily();
  const route = useRoute();
  return (column?: TaskState, date = store.today) => {
    const { proyecto, persona, prioridad, etiqueta, flujo } = route.query;
    const project = store.projects.find((p) => p.id === proyecto)?.id;
    const person = store.people.find((p) => p.id === persona)?.id;
    const state =
      column ??
      taskStates.find((s) => s === flujo && s !== 'Cancelada' && s !== 'Completada') ??
      'Por hacer';
    const task = setTaskState(entry('Tarea', '', date, project, person), state);
    if (typeof prioridad === 'string' && ['Alta', 'Media', 'Baja'].includes(prioridad))
      task.priority = prioridad;
    if (typeof etiqueta === 'string' && etiqueta) task.tags = [etiqueta.slice(0, 180)];
    store.edit(task);
  };
}
