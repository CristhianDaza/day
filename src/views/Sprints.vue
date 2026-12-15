<script setup lang="ts">
import { computed } from 'vue';
import { useProjectScope } from '../composables/useProjectScope';
import { Plus, Flag, MessagesSquare, Pencil } from 'lucide-vue-next';
import { makeSprint, teamTasks, durationText, totalTime } from '../productivity';
import { fromTemplate } from '../workflow';
import { byDate, entry, type Entry } from '../model';
import { useDaily } from '../stores/daily';
import RecordList from '../components/RecordList.vue';
const store = useDaily();
const project = useProjectScope();
const tasks = computed(() => teamTasks(store.items));
const cards = computed(() =>
  store.current
    .filter((x) => x.sprint && (!project.value || project.value === x.project))
    .map((item) => {
      const sprint = item.sprint!;
      const scope = tasks.value
        .filter((t) => sprint.tasks.includes(t.id) && (!item.project || t.project === item.project))
        .sort(byDate);
      const complete = scope.filter((t) => t.done).length;
      const stage =
        sprint.start > store.today
          ? 'Próximo'
          : sprint.end < store.today
            ? 'Finalizado'
            : 'En curso';
      return {
        item,
        sprint,
        stage,
        scope,
        complete,
        actual: scope.reduce((n, t) => n + totalTime(t), 0),
        planned: scope.reduce((n, t) => n + Number(t.estimate || 0) * 60, 0),
      };
    })
    .sort(
      (a, b) =>
        Number(b.stage === 'En curso') - Number(a.stage === 'En curso') ||
        b.sprint.start.localeCompare(a.sprint.start)
    )
);
function retro(x: Entry) {
  const meeting = fromTemplate('Retrospectiva', undefined, x.sprint!.end);
  store.edit({
    ...meeting,
    project: x.project,
    title: ('Retrospectiva · ' + x.title).slice(0, 150),
    details: x.sprint!.goal + '\n\n' + meeting.details,
  });
}
function followUp(x: Entry) {
  const text = x.sprint!.actions;
  store.edit(
    entry('Tarea', text.split('\n')[0].slice(0, 150), store.today, x.project, x.person, text)
  );
}
</script>
<template>
  <div class="heading">
    <h1>Sprints</h1>
    <div class="quick">
      <select v-model="project" aria-label="Proyecto de sprints">
        <option value="">Todos los proyectos</option>
        <option v-for="p in store.projects" :key="p.id" :value="p.id">{{ p.title }}</option>
      </select>
      <button class="primary" @click="store.edit(makeSprint(store.today, project))">
        <Plus />Nuevo sprint
      </button>
    </div>
  </div>
  <p v-if="!cards.length" class="empty panel">
    Define un objetivo, elige las tareas del equipo y registra la retrospectiva al cerrar el ciclo.
  </p>
  <article v-for="c in cards" :key="c.item.id" class="panel feature-panel sprint">
    <div class="view-line">
      <h2><Flag />{{ c.item.title }}</h2>
      <button class="secondary" @click="store.edit(c.item)"><Pencil />Editar y evaluar</button>
    </div>
    <div class="chips">
      <small>{{ c.stage }}</small><small>{{ c.sprint.start }} — {{ c.sprint.end }}</small
      ><small v-if="c.item.project">{{ store.index.get(c.item.project)?.title }}</small>
    </div>
    <p>{{ c.sprint.goal }}</p>
    <progress :max="c.scope.length || 1" :value="c.complete" aria-label="Avance del sprint" />
    <small
      >{{ c.complete }} de {{ c.scope.length }} completadas · Estimación
      {{ durationText(c.planned) }} · Tiempo acumulado en tareas {{ durationText(c.actual) }}</small
    >
    <small v-if="c.sprint.tasks.length > c.scope.length"
      >Se omiten {{ c.sprint.tasks.length - c.scope.length }} tareas que ya no están disponibles.
      Revisa el alcance en Editar.</small
    >
    <details class="extra" :open="c.stage === 'En curso'">
      <summary>Tareas del sprint</summary>
      <RecordList :rows="c.scope" />
    </details>
    <details class="extra">
      <summary>Retrospectiva</summary>
      <p class="description">
        <strong>Lo que funcionó</strong><br />{{ c.sprint.wins || 'Pendiente' }}
      </p>
      <p class="description">
        <strong>Por mejorar</strong><br />{{ c.sprint.improve || 'Pendiente' }}
      </p>
      <p class="description">
        <strong>Acciones</strong><br />{{ c.sprint.actions || 'Pendiente' }}
      </p>
      <div class="quick">
        <button class="link" @click="retro(c.item)"><MessagesSquare />Agendar retrospectiva</button>
        <button v-if="c.sprint.actions.trim()" class="link" @click="followUp(c.item)">
          <Plus />Crear tarea de seguimiento
        </button>
      </div>
    </details>
  </article>
</template>
