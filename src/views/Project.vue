<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { Pencil, ChevronLeft, Plus } from 'lucide-vue-next';
import { useDaily } from '../stores/daily';
import { projectStats } from '../workflow';
import { active, byDate } from '../model';
import RecordList from '../components/RecordList.vue';
const store = useDaily(),
  route = useRoute();
const project = computed(() => store.projects.find((x) => x.id === route.params.id));
const stats = computed(
  () =>
    project.value &&
    projectStats(
      project.value,
      store.projectTasks.get(project.value.id) ?? [],
      store.today,
      store.index
    )
);
const groups = computed(() =>
  (['Tarea', 'Reunión', 'Nota'] as const).map((kind, i) => ({
    kind,
    title: ['Tareas', 'Reuniones', 'Notas'][i],
    rows: store
      .related(String(route.params.id))
      .filter((x) => active(x) && x.kind === kind)
      .sort(byDate),
  }))
);
</script>
<template>
  <RouterLink class="link back" to="/proyectos"><ChevronLeft />Proyectos</RouterLink>
  <template v-if="project">
    <div class="heading">
      <h1>{{ project.title }}</h1>
      <button class="secondary" @click="store.edit(project)"><Pencil />Editar proyecto</button>
    </div>
    <p class="description" v-if="project.details">{{ project.details }}</p>
    <article v-if="stats" class="panel overview">
      <div class="panel-head">
        <h2>{{ stats.progress }}% completado</h2>
        <RouterLink
          class="link"
          :to="{ path: '/tareas', query: { vista: 'kanban', proyecto: project.id } }"
          >Abrir Kanban</RouterLink
        >
      </div>
      <progress aria-label="Progreso del proyecto" max="100" :value="stats.progress" />
      <div class="quick">
        <RouterLink class="link" :to="{ path: '/sprints', query: { proyecto: project.id } }"
          >Ver sprints</RouterLink
        >
        <RouterLink class="link" :to="{ path: '/liderazgo', query: { proyecto: project.id } }"
          >Carga, riesgos y deuda</RouterLink
        >
      </div>
      <div class="chips">
        <small>{{ stats.complete }} de {{ stats.total }} tareas</small
        ><small :class="{ late: stats.blocked }">{{ stats.blocked }} con bloqueo</small
        ><small :class="{ late: stats.late }">{{ stats.late }} vencidas</small
        ><small v-if="project.target"
          >Objetivo · {{ project.target.split('-').reverse().join('/') }}</small
        >
      </div>
      <div class="chips">
        <RouterLink
          v-for="p in store.people.filter((p) => stats?.members.includes(p.id))"
          :key="p.id"
          :to="'/equipo/' + p.id"
          >{{ p.title }}</RouterLink
        >
      </div>
    </article>
    <article class="panel" v-for="g in groups" :key="g.kind">
      <div class="panel-head">
        <h2>
          {{ g.title }} <small>{{ g.rows.length }}</small>
        </h2>
        <button class="link" @click="store.create(g.kind, project.id)">
          <Plus />Agregar {{ g.kind.toLowerCase() }}
        </button>
      </div>
      <RecordList :rows="g.rows" />
    </article>
  </template>
  <p v-else>El proyecto no está disponible. Revisa el archivo o la papelera.</p>
</template>
