<script setup lang="ts">
import { computed, ref } from 'vue';
import { byDate, normalize, type Sprint } from '../model';
import { teamTasks, durationText } from '../productivity';
import { useDaily } from '../stores/daily';
const store = useDaily();
const props = defineProps<{ project: string }>();
const sprint = defineModel<Sprint>({ required: true });
const query = ref('');
const tasks = computed(() => teamTasks(store.items, props.project).sort(byDate));
const selected = computed(() => tasks.value.filter((x) => sprint.value.tasks.includes(x.id)));
const hidden = computed(() =>
  sprint.value.tasks.filter((id) => !tasks.value.some((x) => x.id === id))
);
const available = computed(() =>
  tasks.value.filter(
    (x) =>
      (!x.done || sprint.value.tasks.includes(x.id)) &&
      normalize(x.title).includes(normalize(query.value))
  )
);
</script>
<template>
  <div class="pair">
    <label
      >Inicio del sprint<input v-model="sprint.start" type="date" required :max="sprint.end"
    /></label>
    <label
      >Fin del sprint<input v-model="sprint.end" type="date" required :min="sprint.start"
    /></label>
  </div>
  <label
    >Objetivo del sprint<input v-model.trim="sprint.goal" required pattern=".*\S.*" maxlength="250"
  /></label>
  <section class="fields">
    <h3>Alcance · {{ selected.length }} tareas</h3>
    <small
      >Estimación de las tareas seleccionadas ·
      {{ durationText(selected.reduce((s, x) => s + Number(x.estimate || 0) * 60, 0)) }}. Las fechas
      de las tareas se conservan.</small
    >
    <p v-if="hidden.length" role="alert">
      {{ hidden.length }} tareas fuera del proyecto o no disponibles.<button
        type="button"
        class="link"
        @click="sprint.tasks = selected.map((x) => x.id)"
      >
        Quitar del sprint
      </button>
    </p>
    <input
      type="search"
      v-model="query"
      aria-label="Filtrar tareas del sprint"
      placeholder="Buscar tareas pendientes"
    />
    <div class="sprint-options">
      <label class="member" v-for="x in available" :key="x.id"
        ><input type="checkbox" v-model="sprint.tasks" :value="x.id" />{{ x.title }} ·
        {{ x.date }}</label
      >
      <small v-if="!available.length">No hay tareas disponibles con este filtro.</small>
    </div>
  </section>
  <h3>Retrospectiva</h3>
  <label>¿Qué salió bien?<textarea rows="2" maxlength="10000" v-model="sprint.wins" /></label>
  <label
    >¿Qué podemos mejorar?<textarea rows="2" maxlength="10000" v-model="sprint.improve" />
  </label>
  <label>Acciones acordadas<textarea rows="2" maxlength="10000" v-model="sprint.actions" /></label>
</template>
