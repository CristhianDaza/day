<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { Pencil, ChevronLeft, Plus } from 'lucide-vue-next';
import { useDaily } from '../stores/daily';
import { active, byDate } from '../model';
import RecordList from '../components/RecordList.vue';
const store = useDaily(),
  route = useRoute();
const project = computed(() => store.projects.find((x) => x.id === route.params.id));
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
