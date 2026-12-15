<script setup lang="ts">
import { Folder, Star } from 'lucide-vue-next';
import { computed } from 'vue';
import type { Entry } from '../model';
import { useDaily } from '../stores/daily';
const props = defineProps<{ rows: Entry[] }>();
const store = useDaily();
const cards = computed(() =>
  props.rows.map((project) => {
    const tasks = store.projectTasks.get(project.id) ?? [];
    const complete = tasks.filter((x) => x.done).length;
    const late = tasks.filter((x) => !x.done && x.date < store.today).length;
    const people = new Set(tasks.map((x) => x.person).filter(Boolean)).size;
    const progress = tasks.length ? Math.round((100 * complete) / tasks.length) : 0;
    return { project, complete, late, people, total: tasks.length, progress };
  })
);
</script>
<template>
  <div class="projects">
    <article class="project panel" v-for="c in cards" :key="c.project.id">
      <RouterLink :to="'/proyectos/' + c.project.id">
        <span class="type-icon"><Folder /></span>
        <h3>{{ c.project.title }}</h3>
        <div class="project-count">
          <span>{{ c.complete }} de {{ c.total }} tareas</span><b>{{ c.progress }}%</b>
        </div>
        <progress :value="c.progress" max="100" :aria-label="'Avance de ' + c.project.title" />
        <small
          >{{ c.people }} {{ c.people === 1 ? 'persona asignada' : 'personas asignadas' }}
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
