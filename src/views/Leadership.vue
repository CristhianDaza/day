<script setup lang="ts">
import { computed, ref } from 'vue';
import { useProjectScope } from '../composables/useProjectScope';
import { Users, TriangleAlert, Layers, Flag, Plus } from 'lucide-vue-next';
import { teamTasks, workload, durationText } from '../productivity';
import { useDaily } from '../stores/daily';
import { entry, pending, byDate } from '../model';
import CapacityPanel from '../components/CapacityPanel.vue';
import RecordList from '../components/RecordList.vue';
const store = useDaily();
const project = useProjectScope();
const tasks = computed(() => teamTasks(store.items, project.value));
const people = computed(() =>
  store.people.filter(
    (p) =>
      !project.value ||
      store.index.get(project.value)?.members?.includes(p.id) ||
      tasks.value.some((t) => t.person === p.id)
  )
);
const rows = computed(() => workload(tasks.value, people.value, store.today, store.index));
const max = computed(() => Math.max(1, ...rows.value.map((r) => r.rows.length)));
const types = ['Riesgo', 'Deuda técnica'] as const;
const showAll = ref(false);
const lists = computed(() =>
  types.map((type) => ({
    type,
    items: tasks.value
      .filter((x) => x.tracking === type && (showAll.value || pending(x)))
      .sort(byDate),
  }))
);
const reviews = computed(() =>
  people.value
    .map((person) => ({
      person,
      goals: (person.growth ?? []).filter((g) => g.progress !== 100 && g.target <= store.today),
      due: person.followUp && person.followUp <= store.today,
    }))
    .filter((x) => x.goals.length || x.due)
);
</script>
<template>
  <div class="heading">
    <h1>Liderazgo</h1>
    <div class="quick">
      <select aria-label="Proyecto de liderazgo" v-model="project">
        <option value="">Todos los proyectos</option>
        <option v-for="p in store.projects" :value="p.id" :key="p.id">{{ p.title }}</option>
      </select>
      <RouterLink
        class="secondary"
        :to="{ path: '/sprints', query: { proyecto: project || undefined } }"
        ><Flag />Sprints</RouterLink
      >
    </div>
  </div>
  <CapacityPanel :people="people" :project="project" />
  <article class="panel feature-panel">
    <h2><Users />Carga por persona</h2>
    <p>
      Se cuentan tareas abiertas, sin compromisos privados ni tareas excluidas de Mi Daily. Las
      barras muestran el número de tareas de cada persona.
    </p>
    <details class="load-row" v-for="r in rows" :key="r.id">
      <summary>
        <span>{{ r.person?.title || 'Sin responsable activo' }}</span>
        <progress
          :value="r.rows.length"
          :max="max"
          :aria-label="'Carga de ' + (r.person?.title || 'sin asignar')"
        />
        <strong>{{ r.rows.length }} {{ r.rows.length === 1 ? 'abierta' : 'abiertas' }}</strong>
        <small
          >Estimación · {{ durationText(r.estimate * 60) }} · Sin estimar {{ r.unknown }} · Bloqueos
          {{ r.blocked }} · <span :class="{ late: r.late }">Vencidas {{ r.late }}</span></small
        >
      </summary>
      <RouterLink v-if="r.person" class="link" :to="'/equipo/' + r.person.id"
        >Ver perfil y objetivos</RouterLink
      >
      <RecordList :rows="r.rows" empty="Sin tareas abiertas." />
    </details>
    <p v-if="!rows.length" class="empty">
      Agrega personas o asigna tareas para comparar la carga del equipo.
    </p>
  </article>
  <article class="panel feature-panel">
    <h2>
      Seguimientos pendientes <small>{{ reviews.length }}</small>
    </h2>
    <p v-if="!reviews.length">No tienes revisiones vencidas o previstas para hoy.</p>
    <RouterLink
      class="feature-row"
      v-for="r in reviews"
      :key="r.person.id"
      :to="'/equipo/' + r.person.id"
      ><strong>{{ r.person.title }}</strong
      ><small
        >{{ r.due ? 'Seguimiento · ' + r.person.followUp + ' · ' : '' }}{{ r.goals.length }}
        {{ r.goals.length === 1 ? 'objetivo' : 'objetivos' }} por revisar</small
      ></RouterLink
    >
  </article>
  <div class="heading register-title">
    <h2>Registro técnico</h2>
    <button class="secondary" :aria-pressed="showAll" @click="showAll = !showAll">
      {{ showAll ? 'Solo pendientes' : 'Incluir completadas' }}
    </button>
  </div>
  <div class="feature-grid">
    <article v-for="list in lists" :key="list.type" class="panel feature-panel">
      <div class="view-line">
        <h2>
          <TriangleAlert v-if="list.type === 'Riesgo'" /><Layers v-else />{{
            list.type === 'Riesgo' ? 'Riesgos' : list.type
          }}
          <small>{{ list.items.length }}</small>
        </h2>
        <button
          class="link"
          @click="store.edit({ ...entry('Tarea', '', store.today, project), tracking: list.type })"
        >
          <Plus />{{ list.type === 'Riesgo' ? 'Nuevo riesgo' : 'Nueva deuda' }}
        </button>
      </div>
      <p v-if="!list.items.length" class="empty">Sin registros para esta selección.</p>
      <button
        v-for="x in list.items"
        :key="x.id"
        class="row-title register-entry"
        @click="store.edit(x)"
      >
        <small
          >{{ x.done ? 'Completada' : x.priority + ' · ' + x.date }} ·
          {{ store.index.get(x.person)?.title || 'Sin asignar' }}</small
        >
        <strong>{{ x.title }}</strong>
        <p class="snippet">{{ x.mitigation || 'Falta definir un plan de acción' }}</p>
      </button>
    </article>
  </div>
</template>
