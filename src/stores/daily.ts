import { computed, ref, onScopeDispose } from 'vue';
import { defineStore } from 'pinia';
import { items, save, demo, cached } from '../services/records';
import { active, day, summarize, toggleDone, type Entry, type Kind } from '../model';

export const useDaily = defineStore('daily', () => {
  const now = ref(Date.now());
  const today = computed(() => day(0, now.value));
  const online = ref(navigator.onLine);
  const pending = ref(new Set<string>());
  const failed = ref<Entry[]>([]);
  const notice = ref('');
  const failure = ref('');
  let timer: ReturnType<typeof setTimeout>;
  const update = () => {
    online.value = navigator.onLine;
    now.value = Date.now();
  };
  const clock = setInterval(update, 30000);
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  onScopeDispose(() => {
    clearInterval(clock);
    clearTimeout(timer);
    window.removeEventListener('online', update);
    window.removeEventListener('offline', update);
  });
  const sync = computed(() =>
    demo
      ? 'Demo local'
      : !online.value
        ? 'Sin conexión'
        : pending.value.size
          ? 'Guardando…'
          : cached.value
            ? 'Conectando…'
            : 'Sincronizado'
  );
  const index = computed(() => new Map<string, Entry>(items.value.map((x) => [x.id, x])));
  const current = computed(() => items.value.filter(active));
  const summary = computed(() => summarize(current.value, today.value));
  const pendingTasks = computed(
    () => current.value.filter((x) => x.kind === 'Tarea' && !x.done).length
  );
  const projects = computed(() =>
    current.value.filter((x) => x.kind === 'Proyecto').sort((a, b) => b.updated - a.updated)
  );
  const projectTasks = computed(() => {
    const groups = new Map<string, Entry[]>();
    for (const item of current.value) {
      if (item.kind !== 'Tarea' || !item.project) continue;
      const list = groups.get(item.project) ?? [];
      list.push(item);
      groups.set(item.project, list);
    }
    return groups;
  });
  function related(id: string) {
    return items.value
      .filter((x) => x.project === id || x.person === id)
      .sort((a, b) => b.updated - a.updated);
  }
  function notify(text: string) {
    clearTimeout(timer);
    notice.value = text;
    timer = setTimeout(() => (notice.value = ''), 3200);
  }
  async function persist(x: Entry, message: string, remove = false) {
    if (pending.value.has(x.id)) return false;
    if ((remove || x.deletedAt) && related(x.id).length) {
      failure.value =
        'Desvincula los registros relacionados antes de eliminar. También puedes archivar.';
      return false;
    }
    pending.value.add(x.id);
    failure.value = '';
    try {
      await save(x, remove);
      if (message) notify(message);
      return true;
    } catch {
      failure.value = demo
        ? 'No se pudo guardar en este navegador. Revisa el espacio disponible.'
        : 'No se pudo guardar. Revisa la conexión y los permisos.';
      return false;
    } finally {
      pending.value.delete(x.id);
    }
  }
  const toggle = (x: Entry) =>
    persist(
      toggleDone(x),
      x.done ? 'Registro reabierto' : x.kind === 'Tarea' ? 'Tarea completada' : 'Reunión finalizada'
    );
  const favorite = (x: Entry) =>
    persist(
      { ...x, favorite: !x.favorite },
      x.favorite ? 'Eliminado de favoritos' : 'Añadido a favoritos'
    );
  const restore = (x: Entry) =>
    persist({ ...x, archived: false, deletedAt: null }, 'Registro restaurado');
  const editor = ref<{ item?: Entry; kind: Kind; project: string; retry?: boolean } | null>(null);
  function edit(item: Entry, retry = false) {
    editor.value = { item, kind: item.kind, project: item.project, retry };
  }
  function create(kind: Kind = 'Tarea', project = '') {
    editor.value = { kind, project };
  }
  return {
    items,
    index,
    current,
    today,
    now,
    pending,
    failed,
    sync,
    summary,
    projects,
    projectTasks,
    pendingTasks,
    notice,
    failure,
    related,
    notify,
    persist,
    toggle,
    favorite,
    restore,
    editor,
    edit,
    create,
  };
});
