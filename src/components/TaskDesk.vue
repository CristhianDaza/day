<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  LayoutList,
  SlidersHorizontal,
  ChevronDown,
  Columns3,
  CalendarDays,
  Plus,
  ListChecks,
  Clock3,
  Link2,
} from 'lucide-vue-next';
import { isBlocked, taskState, taskStates, type TaskState, type Entry } from '../model';
import { useTaskCreation } from '../composables/useTaskCreation';
import { useDaily } from '../stores/daily';
import RecordList from './RecordList.vue';
import TaskCalendar from './TaskCalendar.vue';
const props = defineProps<{ rows: Entry[] }>();
const store = useDaily(),
  route = useRoute(),
  router = useRouter();
const views = [
  { id: 'lista', label: 'Lista', icon: LayoutList },
  { id: 'kanban', label: 'Kanban', icon: Columns3 },
  { id: 'calendario', label: 'Calendario', icon: CalendarDays },
];
const view = computed(() => views.find((x) => x.id === route.query.vista)?.id ?? 'lista');
const drag = ref(''),
  over = ref('');
function filter(key: string, value: string) {
  void router.replace({ query: { ...route.query, [key]: value || undefined } });
}
const filtersOpen = ref(false);
const filterCount = computed(() => filters.value.filter((f) => route.query[f.name]).length);
const tags = computed(() => [...new Set(store.current.flatMap((x) => x.tags ?? []))].sort());
const filters = computed(() => [
  {
    name: 'proyecto',
    label: 'Todos los proyectos',
    values: store.projects.map((p) => [p.id, p.title]),
  },
  {
    name: 'persona',
    label: 'Todo el equipo',
    values: [['sin', 'Sin asignar'], ...store.people.map((p) => [p.id, p.title])],
  },
  {
    name: 'prioridad',
    label: 'Toda prioridad',
    values: ['Alta', 'Media', 'Baja'].map((x) => [x, x]),
  },
  { name: 'etiqueta', label: 'Todas las etiquetas', values: tags.value.map((x) => [x, x]) },
  {
    name: 'flujo',
    label: 'Todos los estados',
    values: [['bloqueos', 'Con bloqueo'], ...taskStates.map((x) => [x, x])],
  },
]);
const tasks = computed(() => {
  const { proyecto, persona, prioridad, etiqueta, flujo } = route.query;
  return props.rows.filter(
    (x) =>
      (!proyecto || x.project === proyecto) &&
      (!persona || (persona === 'sin' ? !x.person : x.person === persona)) &&
      (!prioridad || x.priority === prioridad) &&
      (!etiqueta || x.tags?.includes(String(etiqueta))) &&
      (!flujo || (flujo === 'bloqueos' ? isBlocked(x, store.index) : taskState(x) === flujo))
  );
});
const columns = computed(() =>
  taskStates.map((state) => ({ state, items: tasks.value.filter((x) => taskState(x) === state) }))
);
const create = useTaskCreation();
function change(x: Entry, e: Event) {
  const element = e.target as HTMLSelectElement;
  const value = element.value as TaskState;
  element.value = taskState(x);
  void store.moveTask(x, value);
}
function start(x: Entry, event: DragEvent) {
  if (store.pending.has(x.id)) return;
  drag.value = x.id;
  event.dataTransfer?.setData('text/plain', x.id);
}
function drop(state: TaskState) {
  const item = tasks.value.find((x) => x.id === drag.value);
  if (item && taskState(item) !== state) void store.moveTask(item, state);
  drag.value = '';
  over.value = '';
}
</script>
<template>
  <div class="task-desk">
    <div class="view-line">
      <div class="view-switch" data-walk="tasks" role="group" aria-label="Vista de tareas">
        <button
          v-for="v in views"
          :key="v.id"
          :aria-pressed="view === v.id"
          @click="filter('vista', v.id)"
        >
          <component :is="v.icon" />{{ v.label }}
        </button>
      </div>
      <small>{{ tasks.length }} de {{ rows.length }} tareas</small>
    </div>
    <button
      class="secondary filter-switch"
      :aria-expanded="filtersOpen"
      aria-controls="task-options"
      @click="filtersOpen = !filtersOpen"
    >
      <SlidersHorizontal /> Filtros {{ filterCount ? ' · ' + filterCount : '' }} <ChevronDown />
    </button>
    <div id="task-options" class="task-filters" :class="{ opened: filtersOpen }">
      <select
        v-for="f in filters"
        :key="f.name"
        :aria-label="'Filtrar por ' + f.name"
        :value="route.query[f.name] ?? ''"
        @change="filter(f.name, ($event.target as HTMLSelectElement).value)"
      >
        <option value="">{{ f.label }}</option>
        <option v-for="[value, label] in f.values" :key="value" :value="value">{{ label }}</option>
      </select>
      <button
        v-if="route.query.estado || filters.some((f) => route.query[f.name])"
        class="link"
        @click="router.replace({ query: { vista: route.query.vista } })"
      >
        Limpiar filtros
      </button>
    </div>
    <article v-if="view === 'lista'" class="panel">
      <RecordList :rows="tasks" empty="No hay tareas para estos filtros." />
      <button class="add" @click="create()"><Plus />Agregar tarea</button>
    </article>
    <TaskCalendar
      v-else-if="view === 'calendario'"
      :rows="tasks"
      @create="(date) => create(undefined, date)"
    />
    <div v-else class="kanban" tabindex="0" aria-label="Tablero de tareas">
      <section
        v-for="col in columns"
        :key="col.state"
        :data-state="col.state"
        :class="{ dropzone: over === col.state }"
        @dragover.prevent="over = col.state"
        @drop.prevent="drop(col.state)"
      >
        <h2>
          <i />{{ col.state }}<small>{{ col.items.length }}</small>
          <button
            v-if="!['Cancelada', 'Completada'].includes(col.state)"
            class="icon"
            :aria-label="'Crear en ' + col.state"
            @click="create(col.state)"
          >
            <Plus />
          </button>
        </h2>
        <article
          v-for="x in col.items"
          :key="x.id"
          class="ticket panel"
          :draggable="!store.pending.has(x.id)"
          @dragstart="start(x, $event)"
          @dragend="
            drag = '';
            over = '';
          "
        >
          <button class="ticket-body" @click="store.edit(x)">
            <span class="ticket-meta"
              ><span :class="['priority', x.priority]">{{ x.priority }}</span
              ><small
                :class="{ late: !x.done && x.date < store.today && col.state !== 'Cancelada' }"
                >{{ x.date === store.today ? 'Hoy' : x.date.split('-').reverse().join('/') }}</small
              ></span
            >
            <strong>{{ x.title }}</strong>
            <small v-if="x.project || x.person">{{
              [store.index.get(x.project)?.title, store.index.get(x.person)?.title]
                .filter(Boolean)
                .join(' · ')
            }}</small>
            <small v-if="col.state === 'Bloqueada' && x.blocker" class="late">{{
              x.blocker
            }}</small>
            <small v-if="x.dependency && !store.index.get(x.dependency)?.done" class="late"
              >Dependencia pendiente</small
            >
            <span v-if="x.tags?.length" class="chips"
              ><small v-for="tag in x.tags" :key="tag">{{ tag }}</small></span
            >
            <span class="ticket-meta" v-if="x.steps?.length || x.estimate || x.dependency">
              <small v-if="x.steps?.length"
                ><ListChecks />{{ x.steps.filter((s) => s.done).length }}/{{
                  x.steps.length
                }}</small
              >
              <small v-if="x.estimate"><Clock3 />{{ x.estimate }} min</small>
              <small v-if="x.dependency"
                ><Link2 />{{ store.index.get(x.dependency)?.done ? 'Lista' : 'Pendiente' }}</small
              >
            </span>
          </button>
          <select
            :aria-label="'Mover ' + x.title"
            :disabled="store.pending.has(x.id)"
            :value="col.state"
            @change="change(x, $event)"
          >
            <option v-for="s in taskStates" :key="s">{{ s }}</option>
          </select>
        </article>
        <p v-if="!col.items.length" class="empty">Sin tareas</p>
      </section>
    </div>
  </div>
</template>
