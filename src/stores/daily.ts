import { computed, ref, onScopeDispose } from 'vue';
import { defineStore } from 'pinia';
import { VersionConflict } from '../services/sync';
import { decision, versioned, readDraft } from '../notes';
import { availabilityError } from '../schedule';
import { teamTasks } from '../productivity';
import { repeatMeetings } from '../planning';
import {
  items,
  save,
  demo,
  cached,
  unsynced,
  draftKey,
  syncFailure,
  conflicts,
  failed,
} from '../services/records';
import {
  active,
  day,
  summarize,
  toggleDone,
  pending as isPending,
  setTaskState,
  type TaskState,
  type Entry,
  type Kind,
} from '../model';
import { validateTask, withHistory, nextOccurrence } from '../workflow';

export const useDaily = defineStore('daily', () => {
  const now = ref(Date.now());
  const today = computed(() => day(0, now.value));
  const online = ref(navigator.onLine);
  const pending = ref(new Set<string>());
  const drafts = ref<Entry[]>([]);
  function refreshDrafts() {
    try {
      drafts.value = Object.keys(sessionStorage)
        .filter((k) => k.startsWith(draftKey + '.'))
        .map(readDraft)
        .filter((x): x is Entry => !!x);
    } catch {
      drafts.value = [];
    }
  }
  function forgetDraft(id: string) {
    try {
      sessionStorage.removeItem(draftKey + '.' + id);
    } catch {}
    refreshDrafts();
  }
  function recoverDraft(item: Entry) {
    const saved = index.value.get(item.id);
    if (saved && saved.updated !== item.updated) {
      edit(
        { ...item, id: crypto.randomUUID(), title: ('Recuperación · ' + item.title).slice(0, 150) },
        true,
        item.id
      );
      return;
    }
    edit(item, true);
  }
  refreshDrafts();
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
  const sync = computed(() => {
    if (conflicts.value.length) return 'Conflicto de sincronización';
    if (failed.value.length || syncFailure.value) return 'Error al guardar';
    if (demo) return 'Demo local';
    if (unsynced.value) return 'Pendiente de sincronizar';
    if (!online.value) return 'Sin conexión';
    if (pending.value.size) return 'Guardando…';
    return cached.value ? 'Conectando…' : 'Sincronizado';
  });
  const index = computed(() => new Map<string, Entry>(items.value.map((x) => [x.id, x])));
  const current = computed(() => items.value.filter(active));
  const summary = computed(() => summarize(current.value, today.value));
  const pendingTasks = computed(
    () => current.value.filter((x) => x.kind === 'Tarea' && isPending(x)).length
  );
  const projects = computed(() =>
    current.value.filter((x) => x.kind === 'Proyecto').sort((a, b) => b.updated - a.updated)
  );
  const people = computed(() =>
    current.value.filter((x) => x.kind === 'Persona').sort((a, b) => a.title.localeCompare(b.title))
  );
  const reminders = computed(() =>
    current.value.filter(
      (x) => x.kind === 'Tarea' && isPending(x) && x.reminder && Date.parse(x.reminder) <= now.value
    )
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
      .filter(
        (x) =>
          x.project === id ||
          x.person === id ||
          x.members?.includes(id) ||
          x.sprint?.tasks.includes(id) ||
          x.meetingId === id ||
          x.dependency === id ||
          !!x.references?.includes(id)
      )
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
    if (x.kind === 'Persona' && x.availability && !remove && active(x)) {
      const problem = availabilityError(x.availability);
      if (problem) {
        failure.value = problem;
        return false;
      }
    }
    if (x.kind === 'Tarea' && !remove && !x.archived && !x.deletedAt) {
      const problem = validateTask(x, index.value);
      if (problem) {
        failure.value = problem;
        return false;
      }
      if (
        x.agreementId &&
        items.value.some(
          (y) => y.id !== x.id && y.agreementId === x.agreementId && y.meetingId === x.meetingId
        )
      ) {
        failure.value =
          'Ya existe una tarea para este acuerdo. Revisa también el archivo y la papelera.';
        return false;
      }
    }
    if (
      x.sprint &&
      !remove &&
      active(x) &&
      (!index.value.has(x.id) || active(index.value.get(x.id)!))
    ) {
      if (!x.sprint.start || !x.sprint.end || x.sprint.end < x.sprint.start) {
        failure.value = 'Revisa las fechas del sprint.';
        return false;
      }
      const allowed = new Set(teamTasks(items.value, x.project).map((t) => t.id));
      if (x.sprint.tasks.some((id) => !allowed.has(id))) {
        failure.value = 'Quita las tareas que ya no están disponibles o cambia el proyecto.';
        return false;
      }
    }
    pending.value.add(x.id);
    failure.value = '';
    try {
      const old = index.value.get(x.id);
      const record = x.kind === 'Tarea' && !remove ? withHistory(x, old) : versioned(x, old);
      if (!remove && new TextEncoder().encode(JSON.stringify(record)).length > 930000) {
        failure.value = 'El registro es demasiado grande. Divide el contenido en varias notas.';
        return false;
      }
      const repeats = !remove && !old ? repeatMeetings(record) : [];
      const next = !remove && active(record) && !old?.done ? nextOccurrence(record) : undefined;
      if (repeats.length) await save({ ...record, seriesId: record.id }, false, repeats);
      else if (next) await save({ ...record, nextTask: next.id }, false, withHistory(next));
      else await save(record, remove);
      if (message) notify(unsynced.value ? 'Cambio local pendiente de sincronizar' : message);
      return true;
    } catch (e) {
      if (e instanceof VersionConflict) {
        failure.value = 'Hay dos versiones del registro. Revisa el conflicto antes de continuar.';
        return false;
      }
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
  const moveTask = (x: Entry, state: TaskState) =>
    persist(setTaskState(x, state), 'Tarea en «' + state + '»');
  const favorite = (x: Entry) =>
    persist(
      { ...x, favorite: !x.favorite },
      x.favorite ? 'Eliminado de favoritos' : 'Añadido a favoritos'
    );
  const restore = (x: Entry) =>
    persist({ ...x, archived: false, deletedAt: null }, 'Registro restaurado');
  const editor = ref<{
    item?: Entry;
    kind: Kind;
    project: string;
    person?: string;
    retry?: boolean;
    sourceDraft?: string;
  } | null>(null);
  function edit(item: Entry, retry = false, sourceDraft?: string) {
    editor.value = { item, kind: item.kind, project: item.project, retry, sourceDraft };
  }
  function create(kind: Kind = 'Tarea', project = '', person = '') {
    editor.value = { kind, project, person };
  }
  function createDecision() {
    edit(decision());
  }
  return {
    items,
    createDecision,
    unsynced,
    online,
    syncFailure,
    drafts,
    refreshDrafts,
    forgetDraft,
    recoverDraft,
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
    people,
    reminders,
    moveTask,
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
