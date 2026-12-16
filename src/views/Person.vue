<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { Pencil, ChevronLeft, Plus, MessagesSquare } from 'lucide-vue-next';
import { byDate, pending, isBlocked, type Kind } from '../model';
import { fromTemplate, oneOnOne } from '../workflow';
import { useDaily } from '../stores/daily';
import CapacityPanel from '../components/CapacityPanel.vue';
import RecordList from '../components/RecordList.vue';
const store = useDaily(),
  route = useRoute();
const person = computed(() => store.people.find((x) => x.id === route.params.id));
const related = computed(() =>
  store.current.filter((x) => x.person === route.params.id).sort(byDate)
);
const tasks = computed(() => related.value.filter((x) => x.kind === 'Tarea'));
const blocked = computed(() => tasks.value.filter((x) => isBlocked(x, store.index)));
const meetings = computed(() => related.value.filter(oneOnOne));
const agreementStatus = computed(() => {
  const status = new Map<string, boolean>();
  for (const item of store.items) {
    if (item.kind === 'Tarea' && item.meetingId && item.agreementId)
      status.set(item.meetingId + '/' + item.agreementId, item.done);
  }
  return status;
});
const past = computed(() =>
  meetings.value
    .filter((x) => x.done)
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
);
const projects = computed(() => {
  const ids = new Set(related.value.map((x) => x.project));
  return store.projects.filter(
    (x) => ids.has(x.id) || x.members?.includes(String(route.params.id))
  );
});
const groups = computed(() => [
  { label: 'Compromisos pendientes', rows: tasks.value.filter((x) => x.meetingId && pending(x)) },
  { label: 'Reuniones 1:1 por cerrar', rows: meetings.value.filter(pending) },
  {
    label: 'Reuniones 1:1 canceladas',
    rows: meetings.value.filter((x) => x.meetingState === 'Cancelada'),
  },
  {
    label: 'Tareas',
    kind: 'Tarea' as Kind,
    rows: tasks.value.filter((x) => !x.meetingId || !pending(x)),
  },
  {
    label: 'Otras reuniones',
    kind: 'Reunión' as Kind,
    rows: related.value.filter((x) => x.kind === 'Reunión' && !oneOnOne(x)),
  },
  { label: 'Notas', kind: 'Nota' as Kind, rows: related.value.filter((x) => x.kind === 'Nota') },
]);
function schedule() {
  const p = person.value;
  if (p)
    store.edit(
      fromTemplate('1:1', p, p.followUp && p.followUp > store.today ? p.followUp : store.today)
    );
}
</script>
<template>
  <RouterLink class="link back" to="/equipo"><ChevronLeft />Equipo</RouterLink>
  <template v-if="person">
    <div class="heading">
      <div class="quick">
        <img class="avatar" v-if="person.photo" :src="person.photo" alt="" />
        <div>
          <h1>{{ person.title }}</h1>
          <p>{{ [person.role, person.technologies].filter(Boolean).join(' · ') }}</p>
        </div>
      </div>
      <div class="quick">
        <button class="secondary" @click="store.edit(person)"><Pencil />Editar perfil</button
        ><button class="primary" @click="schedule"><MessagesSquare />Programar 1:1</button>
      </div>
    </div>
    <article class="panel overview">
      <div class="chips">
        <small>{{ tasks.filter(pending).length }} tareas pendientes</small>
        <small :class="{ late: blocked.length }">{{ blocked.length }} con bloqueo</small>
        <small v-if="person.followUp" :class="{ late: person.followUp <= store.today }"
          >Seguimiento · {{ person.followUp.split('-').reverse().join('/') }}</small
        >
      </div>
      <p class="description" v-if="person.details">{{ person.details }}</p>
      <div class="chips">
        <RouterLink v-for="p in projects" :key="p.id" :to="'/proyectos/' + p.id">{{
          p.title
        }}</RouterLink>
      </div>
      <button v-for="x in blocked" :key="x.id" class="link origin" @click="store.edit(x)">
        {{ x.title }} ·
        {{ x.taskState === 'Bloqueada' ? x.blocker || 'Bloqueada' : 'Dependencia pendiente' }}
      </button>
      <details v-if="person.goals || person.strengths || person.privateNotes" class="extra">
        <summary>Desarrollo y notas privadas</summary>
        <p v-if="person.strengths" class="description">
          <strong>Fortalezas</strong><br />{{ person.strengths }}
        </p>
        <p v-if="person.goals" class="description">
          <strong>Objetivos</strong><br />{{ person.goals }}
        </p>
        <p v-if="person.privateNotes" class="description">
          <strong>Notas privadas</strong><br />{{ person.privateNotes }}
        </p>
      </details>
    </article>
    <CapacityPanel :people="[person]" profile />
    <article class="panel feature-panel">
      <div class="panel-head">
        <h2>Plan de crecimiento</h2>
        <button class="link" @click="store.edit(person)">Editar objetivos</button>
      </div>
      <p v-if="!person.growth?.length">
        Añade el primer objetivo desde el perfil para acordar el próximo paso.
      </p>
      <div class="goal" v-for="goal in person.growth" :key="goal.id">
        <div class="view-line">
          <strong>{{ goal.title }}</strong><small>{{ goal.progress }}%</small>
        </div>
        <progress :value="Number(goal.progress)" max="100" :aria-label="goal.title" />
        <p>{{ goal.action }}</p>
        <small :class="{ late: Number(goal.progress) < 100 && goal.target <= store.today }">{{
          goal.progress === 100 ? 'Objetivo cumplido' : 'Revisar el ' + goal.target
        }}</small>
      </div>
    </article>
    <article class="panel feature-panel">
      <h2>
        Historial de 1:1 <small>{{ past.length }}</small>
      </h2>
      <p v-if="!past.length">
        Las reuniones finalizadas aparecerán aquí, de la más reciente a la más antigua.
      </p>
      <details class="extra" v-for="meeting in past" :key="meeting.id">
        <summary>{{ meeting.date }} · {{ meeting.title }}</summary>
        <p class="description">{{ meeting.details || 'Sin apuntes' }}</p>
        <p v-for="step in meeting.agreements" :key="step.id">
          {{ (agreementStatus.get(meeting.id + '/' + step.id) ?? step.done) ? '✓' : '•' }}
          {{ step.title }}
        </p>
        <button class="link" @click="store.edit(meeting)">Abrir reunión</button>
      </details>
    </article>
    <article
      v-for="group in groups.filter((g) => g.kind || g.rows.length)"
      :key="group.label"
      class="panel"
    >
      <div class="panel-head">
        <h2>
          {{ group.label }} <small>{{ group.rows.length }}</small>
        </h2>
        <button v-if="group.kind" class="link" @click="store.create(group.kind, '', person.id)">
          <Plus />Agregar {{ group.kind.toLowerCase() }}
        </button>
      </div>
      <RecordList :rows="group.rows" />
    </article>
  </template>
  <p v-else>Este perfil no está disponible. Revisa el archivo o la papelera.</p>
</template>
