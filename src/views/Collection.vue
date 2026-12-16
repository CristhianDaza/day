<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Plus } from 'lucide-vue-next';
import { scheduled, byDate, search, pending, type Kind } from '../model';
import { useDaily } from '../stores/daily';
import { filters } from '../navigation';
import SavedViews from '../components/SavedViews.vue';
import RecordList from '../components/RecordList.vue';
import TaskDesk from '../components/TaskDesk.vue';
import PeopleCards from '../components/PeopleCards.vue';
import { templates } from '../model';
import { fromTemplate } from '../workflow';
import ProjectCards from '../components/ProjectCards.vue';
const store = useDaily(),
  route = useRoute(),
  router = useRouter();
const kind = computed(() => route.meta.kind as Kind | undefined);
const filter = computed(() => String(route.query.estado ?? 'todas'));
const options = computed(() =>
  Object.entries(filters).filter(([key]) =>
    kind.value === 'Tarea' ? key !== 'anteriores' : !['vencidas', 'finalizadas'].includes(key)
  )
);
function select(e: Event) {
  const estado = (e.target as HTMLSelectElement).value;
  void router.push({
    path: route.path,
    query: { ...route.query, estado: estado === 'todas' ? undefined : estado },
  });
}
const rows = computed(() => {
  switch (route.path) {
    case '/decisiones':
      return store.current
        .filter((x) => x.kind === 'Nota' && x.decision)
        .sort((a, b) => b.updated - a.updated);
    case '/buscar':
      return search(store.current, store.index, String(route.query.q ?? ''));
    case '/proximos':
      return store.current
        .filter((x) => scheduled(x.kind) && pending(x) && x.date > store.today)
        .sort(byDate);
    case '/favoritos':
      return store.current.filter((x) => x.favorite).sort(byDate);
    case '/papelera':
      return store.items.filter((x) => x.deletedAt).sort((a, b) => b.updated - a.updated);
    case '/archivo':
      return store.items
        .filter((x) => x.archived && !x.deletedAt)
        .sort((a, b) => b.updated - a.updated);
  }
  const all = store.current
    .filter((x) => x.kind === kind.value && !x.inbox && !x.blueprint && !x.sprint)
    .sort(byDate);
  if (!kind.value || !scheduled(kind.value) || !options.value.some(([k]) => k === filter.value))
    return all;
  switch (filter.value) {
    case 'pendientes':
      return all.filter(pending);
    case 'canceladas':
      return all.filter((x) => x.meetingState === 'Cancelada' || x.taskState === 'Cancelada');
    case 'completadas':
      return all.filter((x) => x.done);
    case 'hoy':
      return kind.value === 'Tarea' ? store.summary.tasks : store.summary.meetings;
    case 'vencidas':
      return store.summary.late;
    case 'finalizadas':
      return store.summary.done;
    case 'anteriores':
      return store.summary.followUps;
    default:
      return all;
  }
});
const empty = computed(() => {
  switch (route.path) {
    case '/favoritos':
      return 'Marca una estrella para tener aquí tus registros más usados.';
    case '/proximos':
      return 'No hay tareas ni reuniones programadas después de hoy.';
    case '/buscar':
      return 'No encontramos coincidencias. Prueba con otro nombre o proyecto.';
    case '/papelera':
      return 'La papelera está vacía.';
    case '/archivo':
      return 'Aquí aparecerán los registros que archives.';
    default:
      return 'No hay registros para esta selección.';
  }
});
</script>
<template>
  <div class="heading">
    <h1>
      {{ route.meta.label }} <small>{{ rows.length }}</small>
    </h1>
    <select v-if="kind && scheduled(kind)" aria-label="Estado" :value="filter" @change="select">
      <option v-for="[id, label] in options" :key="id" :value="id">{{ label }}</option>
    </select>
  </div>
  <SavedViews v-if="kind === 'Tarea'" key="tareas" scope="tareas" />
  <SavedViews v-if="kind === 'Reunión'" key="reuniones" scope="reuniones" />
  <p v-if="route.path === '/buscar'">Resultados para «{{ route.query.q }}»</p>
  <div class="template-picker" v-if="kind === 'Reunión'">
    <small>Nueva reunión</small>
    <button
      v-for="(_, name) in templates"
      :key="name"
      class="secondary"
      @click="store.edit(fromTemplate(name))"
    >
      <Plus />{{ name }}
    </button>
  </div>
  <TaskDesk v-if="kind === 'Tarea'" :rows="rows" />
  <template v-else-if="kind === 'Persona' && rows.length">
    <RouterLink class="link back" to="/liderazgo">Ver carga del equipo y seguimientos</RouterLink>
    <PeopleCards :rows="rows" />
  </template>
  <ProjectCards v-else-if="kind === 'Proyecto' && rows.length" :rows="rows" />
  <article v-else class="panel">
    <RecordList :rows="rows" :empty="empty" />
    <button v-if="route.path === '/decisiones'" class="add" @click="store.createDecision()">
      <Plus />Registrar decisión
    </button>
    <button v-else-if="kind" class="add" @click="store.create(kind)">
      <Plus />Agregar {{ kind.toLowerCase() }}
    </button>
  </article>
</template>
