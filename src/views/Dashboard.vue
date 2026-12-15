<script setup lang="ts">
import Welcome from '../help/Welcome.vue';
import { computed } from 'vue';
import {
  ArrowRight,
  Plus,
  CalendarDays,
  Clock3,
  CircleCheckBig,
  ListTodo,
  NotebookPen,
  FolderKanban,
  CalendarClock,
  Flag,
} from 'lucide-vue-next';
import RecordList from '../components/RecordList.vue';
import ProjectCards from '../components/ProjectCards.vue';
import { useDaily } from '../stores/daily';
import { usePreferences } from '../stores/preferences';
const store = useDaily(),
  prefs = usePreferences();
const date = computed(() =>
  new Date(store.now).toLocaleDateString('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
);
const greeting = computed(() => {
  const hour = new Date(store.now).getHours();
  return hour < 12 ? 'Buenos días' : hour < 18 ? 'Buenas tardes' : 'Buenas noches';
});
const stats = computed(() => [
  {
    label: 'Pendientes',
    icon: ListTodo,
    total: store.summary.tasks.length,
    url: '/tareas?estado=hoy',
  },
  {
    label: 'Vencidas',
    icon: Clock3,
    total: store.summary.late.length,
    url: '/tareas?estado=vencidas',
  },
  {
    label: 'Reuniones de hoy',
    icon: CalendarDays,
    total: store.summary.meetings.length,
    url: '/reuniones?estado=hoy',
  },
  {
    label: 'Completadas hoy',
    icon: CircleCheckBig,
    total: store.summary.done.length,
    url: '/tareas?estado=finalizadas',
  },
]);
const focus = computed(() => {
  const rank = (p: string) => ['Alta', 'Media', 'Baja'].indexOf(p);
  return [...store.summary.tasks]
    .sort(
      (a, b) =>
        Number(b.date < store.today) - Number(a.date < store.today) ||
        rank(a.priority) - rank(b.priority) ||
        a.date.localeCompare(b.date)
    )
    .slice(0, 3);
});
const followUps = computed(() =>
  store.people
    .map((p) => ({
      ...p,
      followUp: [
        p.followUp,
        ...(p.growth ?? []).filter((goal) => goal.progress !== 100).map((goal) => goal.target),
      ]
        .filter((date): date is string => !!date)
        .sort()[0],
    }))
    .filter((p) => p.followUp && p.followUp <= store.today)
    .sort((a, b) => a.followUp.localeCompare(b.followUp))
);
const notes = computed(() =>
  store.current
    .filter((x) => x.kind === 'Nota' && !x.sprint && !x.inbox && !x.blueprint)
    .sort((a, b) => b.updated - a.updated)
    .slice(0, 3)
);
</script>
<template>
  <section class="hero" data-walk="today">
    <div>
      <div class="date">{{ date }}</div>
      <h1>{{ greeting }}, {{ prefs.name.split(' ')[0] }}</h1>
      <span>{{
        store.summary.total
          ? store.summary.done.length + ' de ' + store.summary.total + ' tareas completadas'
          : 'Sin tareas para hoy'
      }}</span>
    </div>
    <div
      class="ring"
      :style="{ '--progress': store.summary.progress + '%' }"
      role="progressbar"
      aria-label="Progreso diario"
      :aria-valuenow="store.summary.progress"
      aria-valuemin="0"
      aria-valuemax="100"
    >
      <strong>{{ store.summary.progress }}%</strong>
    </div>
  </section>
  <div class="stats">
    <RouterLink v-for="stat in stats" :key="stat.label" :to="stat.url" class="panel stat">
      <span class="type-icon"><component :is="stat.icon" /></span>
      <div>
        <strong>{{ stat.total }}</strong><small>{{ stat.label }}</small>
      </div>
    </RouterLink>
  </div>
  <div class="standup-link">
    <RouterLink class="link" to="/daily">Preparar mi Daily <ArrowRight /></RouterLink>
    <RouterLink
      v-if="store.summary.tasks.some((x) => x.taskState === 'Bloqueada')"
      class="link"
      to="/tareas?flujo=Bloqueada"
      >Ver bloqueos <ArrowRight
    /></RouterLink>
  </div>
  <Welcome />
  <div class="dashboard">
    <article class="panel">
      <div class="panel-head">
        <h2><Flag />Mi enfoque</h2>
        <RouterLink class="link" to="/tareas?estado=hoy">Ver todas <ArrowRight /></RouterLink>
      </div>
      <RecordList :rows="focus" simple empty="No tienes tareas pendientes para hoy." />
      <button class="add" @click="store.create('Tarea')"><Plus />Agregar tarea</button>
    </article>
    <article class="panel">
      <div class="panel-head">
        <h2><CalendarClock />Agenda de hoy</h2>
        <RouterLink class="link" to="/reuniones">Ver todas <ArrowRight /></RouterLink>
      </div>
      <RecordList
        :rows="store.summary.meetings"
        timeline
        simple
        empty="No tienes más reuniones para hoy."
      />
      <button class="add" @click="store.create('Reunión')"><Plus />Agregar reunión</button>
    </article>
  </div>
  <article class="panel follow" v-if="followUps.length">
    <div class="panel-head">
      <h2>Seguimientos del equipo</h2>
      <RouterLink class="link" to="/equipo">Ver equipo <ArrowRight /></RouterLink>
    </div>
    <div class="chips">
      <RouterLink v-for="p in followUps" :key="p.id" :to="'/equipo/' + p.id"
        >{{ p.title }} · {{ p.followUp?.split('-').reverse().join('/') }}</RouterLink
      >
    </div>
  </article>
  <article class="panel follow" v-if="store.summary.followUps.length">
    <div class="panel-head">
      <h2><Clock3 />Reuniones por cerrar</h2>
      <RouterLink class="link" to="/reuniones?estado=anteriores"
        >Ver todas <ArrowRight
      /></RouterLink>
    </div>
    <RecordList :rows="store.summary.followUps.slice(0, 3)" simple />
  </article>
  <div class="panel-head block-head">
    <h2><FolderKanban />Proyectos activos</h2>
    <RouterLink class="link" to="/proyectos">Ver todos <ArrowRight /></RouterLink>
  </div>
  <ProjectCards v-if="store.projects.length" :rows="store.projects.slice(0, 3)" />
  <button v-else class="secondary" @click="store.create('Proyecto')"><Plus />Crear proyecto</button>
  <div class="panel-head block-head">
    <h2><NotebookPen />Notas recientes</h2>
    <RouterLink class="link" to="/notas">Ver todas <ArrowRight /></RouterLink>
  </div>
  <div class="notes">
    <button class="note panel" v-for="x in notes" :key="x.id" @click="store.edit(x)">
      <strong>{{ x.title }}</strong><small>{{
        x.details || store.index.get(x.project)?.title || 'Sin detalles'
      }}</small>
    </button>
    <button class="new-note" @click="store.create('Nota')"><Plus />Agregar nota</button>
  </div>
</template>
