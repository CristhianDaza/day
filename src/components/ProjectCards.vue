<script setup lang="ts">
import { Folder, Star } from 'lucide-vue-next';
import { computed } from 'vue';
import { projectStats } from '../workflow';
import type { Entry } from '../model';
import { useDaily } from '../stores/daily';
const props = defineProps<{ rows: Entry[] }>();
const store = useDaily();
const cards = computed(() =>
  props.rows.map((project) => {
    const tasks = store.projectTasks.get(project.id) ?? [];
    return projectStats(project, tasks, store.today, store.index);
  })
);
</script>
<template>
  <div class="projects">
    <article
      class="project panel"
      :data-color="c.project.color"
      v-for="c in cards"
      :key="c.project.id"
    >
      <RouterLink :to="'/proyectos/' + c.project.id">
        <span class="type-icon"><Folder /></span>
        <h3>{{ c.project.title }}</h3>
        <small v-if="c.project.target"
          >Objetivo · {{ c.project.target.split('-').reverse().join('/') }}</small
        >
        <div class="project-count">
          <span>{{ c.complete }} de {{ c.total }} tareas</span><b>{{ c.progress }}%</b>
        </div>
        <progress :value="c.progress" max="100" :aria-label="'Avance de ' + c.project.title" />
        <small
          >{{ c.people }} {{ c.people === 1 ? 'persona asignada' : 'personas asignadas' }}
          <span class="late" v-if="c.blocked"> · {{ c.blocked }} con bloqueo</span>
          <span class="late" v-if="c.late">
            · {{ c.late }} {{ c.late === 1 ? 'vencida' : 'vencidas' }}</span
          ></small
        >
      </RouterLink>
      <button
        class="icon"
        :aria-label="'Favorito ' + c.project.title"
        :aria-pressed="!!c.project.favorite"
        :disabled="store.pending.has(c.project.id)"
        @click="store.favorite(c.project)"
      >
        <Star />
      </button>
    </article>
  </div>
</template>
