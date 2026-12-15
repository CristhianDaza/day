<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Plus } from 'lucide-vue-next';
import { scheduled, byDate, search, pending, type Kind } from '../model';
import { useDaily } from '../stores/daily';
import { filters } from '../navigation';
import RecordList from '../components/RecordList.vue';
import ProjectCards from '../components/ProjectCards.vue';
const store = useDaily(),
  route = useRoute(),
  router = useRouter();
const kind = computed(() => route.meta.kind as Kind | undefined);
const filter = computed(() => String(route.query.estado ?? 'todas'));
const options = computed(() =>
  Object.entries(filters).filter(([key]) =>
    kind.value === 'Tarea'
      ? !['anteriores', 'canceladas'].includes(key)
      : !['vencidas', 'finalizadas'].includes(key)
  )
);
function select(e: Event) {
  const estado = (e.target as HTMLSelectElement).value;
  void router.push({ path: route.path, query: estado === 'todas' ? {} : { estado } });
}
const rows = computed(() => {
  switch (route.path) {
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
  const all = store.current.filter((x) => x.kind === kind.value).sort(byDate);
  if (!kind.value || !scheduled(kind.value) || !options.value.some(([k]) => k === filter.value))
    return all;
  switch (filter.value) {
    case 'pendientes':
      return all.filter(pending);
    case 'canceladas':
      return all.filter((x) => x.meetingState === 'Cancelada');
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
  <p v-if="route.path === '/buscar'">Resultados para «{{ route.query.q }}»</p>
  <ProjectCards v-if="kind === 'Proyecto' && rows.length" :rows="rows" />
  <article v-else class="panel">
    <RecordList :rows="rows" :empty="empty" />
    <button v-if="kind" class="add" @click="store.create(kind)">
      <Plus />Agregar {{ kind.toLowerCase() }}
    </button>
  </article>
</template>
