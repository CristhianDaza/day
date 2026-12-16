<script setup lang="ts">
import { computed, ref } from 'vue';
import { ChevronLeft, ChevronRight, Copy, Download } from 'lucide-vue-next';
import { useDaily } from '../stores/daily';
import { dateAfter } from '../workflow';
import { monday, weeklyStats, weeklySummary, download } from '../planning';
import { durationText } from '../productivity';
import { day } from '../model';
import RecordList from '../components/RecordList.vue';
const store = useDaily();
const date = ref(store.today),
  project = ref('');
const stats = computed(() =>
  weeklyStats(store.items, date.value, store.today, project.value, store.now)
);
const report = computed(() => weeklySummary(stats.value, store.index, project.value));
const max = computed(() => Math.max(1, ...stats.value.bars.flatMap((b) => [b.closed, b.meetings])));
const cards = computed(() => [
  ['Tareas completadas', stats.value.completed.length],
  ['Reuniones realizadas', stats.value.held.length + ' / ' + stats.value.meetings.length],
  ['Horas en reuniones', stats.value.hours.toLocaleString('es-CO')],
  ['Tareas con vencimiento', stats.value.due.length],
]);
const tracked = computed(() =>
  store.current
    .filter((x) => x.kind === 'Tarea' && (!project.value || x.project === project.value))
    .flatMap((x) => x.logs ?? [])
    .reduce(
      (sum, log) =>
        day(0, log.at) >= stats.value.start && day(0, log.at) <= stats.value.end
          ? sum + log.seconds
          : sum,
      0
    )
);
const groups = computed(() => [
  { title: 'Bloqueos', rows: stats.value.blocked },
  { title: 'Vencidas', rows: stats.value.late },
  { title: 'Compromisos abiertos', rows: stats.value.agreements },
]);
const preview = ref<HTMLTextAreaElement>();
async function copy() {
  try {
    await navigator.clipboard.writeText(report.value);
    store.notify('Informe copiado');
  } catch {
    preview.value?.select();
    store.notify('Texto seleccionado para copiar manualmente');
  }
}
const short = (d: string) =>
  new Date(d + 'T12:00').toLocaleDateString('es-CO', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
</script>
<template>
  <div class="heading">
    <h1>Informe semanal</h1>
    <select v-model="project" aria-label="Proyecto del informe">
      <option value="">Todos los proyectos</option>
      <option v-for="p in store.projects" :key="p.id" :value="p.id">{{ p.title }}</option>
    </select>
  </div>
  <div class="quick date-nav">
    <button class="icon" aria-label="Semana anterior" @click="date = dateAfter(date, -7)">
      <ChevronLeft />
    </button>
    <h2>{{ short(stats.start) }} — {{ short(stats.end) }}</h2>
    <button class="icon" aria-label="Semana siguiente" @click="date = dateAfter(date, 7)">
      <ChevronRight /></button
    ><button class="secondary" @click="date = store.today">Esta semana</button>
    <RouterLink
      v-if="
        !project && [monday(store.today), dateAfter(monday(store.today), -7)].includes(stats.start)
      "
      class="link"
      :to="{ path: '/revision-semanal', query: { semana: stats.start } }"
      >Revisión semanal</RouterLink
    >
    <RouterLink
      class="link"
      :to="{ path: '/tendencias', query: { proyecto: project || undefined, semana: stats.start } }"
      >Ver tendencias</RouterLink
    >
  </div>
  <div class="stats">
    <div v-for="[label, n] in cards" :key="label" class="panel stat">
      <div>
        <strong>{{ n }}</strong><small>{{ label }}</small>
      </div>
    </div>
  </div>
  <p>
    Tiempo registrado en tareas esta semana · <strong>{{ durationText(tracked) }}</strong>
  </p>
  <div class="report-grid">
    <article class="panel">
      <div class="panel-head"><h2>Actividad por día</h2></div>
      <div class="legend"><span>Tareas completadas</span><span>Reuniones realizadas</span></div>
      <div class="bars">
        <div v-for="(bar, i) in stats.bars" :key="bar.date">
          <div class="bar-pair">
            <span
              :style="{ height: (bar.closed / max) * 100 + '%' }"
              :aria-label="bar.closed + ' tareas'"
              ><b>{{ bar.closed }}</b></span
            ><span
              :style="{ height: (bar.meetings / max) * 100 + '%' }"
              :aria-label="bar.meetings + ' reuniones'"
              ><b>{{ bar.meetings }}</b></span
            >
          </div>
          <small
            >{{ ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa', 'Do'][i] }}
            {{ Number(bar.date.slice(-2)) }}</small
          >
        </div>
      </div>
    </article>
    <article class="panel distribution">
      <div class="panel-head"><h2>Avance por proyecto</h2></div>
      <p>Estado actual de las tareas que vencen esta semana.</p>
      <div v-for="r in stats.projects" :key="r.project">
        <span>{{ store.index.get(r.project)?.title || 'Sin proyecto' }}</span><small
          >{{ r.done }} de {{ r.total }}</small
        ><progress :value="r.done" :max="r.total" aria-label="Tareas completadas" />
      </div>
      <p v-if="!stats.projects.length" class="empty">No hay tareas con vencimiento esta semana.</p>
      <p>
        <strong
          >Tiempo en bloqueo · {{ Math.floor(stats.blockedTotal / 60) }} h
          {{ stats.blockedTotal % 60 }} min</strong
        ><br />Suma por tarea durante la semana según el historial disponible. Se cuentan también
        los bloqueos simultáneos.
      </p>
    </article>
  </div>
  <div class="panel-head block-head">
    <h2>Seguimiento actual</h2>
    <small>Independiente de la semana seleccionada</small>
  </div>
  <details class="panel report-group" v-for="group in groups" :key="group.title">
    <summary>{{ group.title }} · {{ group.rows.length }}</summary>
    <RecordList :rows="group.rows" />
  </details>
  <article class="panel weekly-text">
    <div class="panel-head">
      <h2>Informe para compartir</h2>
      <div class="quick">
        <button
          class="secondary"
          @click="download('Daily-' + stats.start + '.txt', report, 'text/plain')"
        >
          <Download />Descargar
        </button>
        <button class="primary" @click="copy"><Copy />Copiar</button>
      </div>
    </div>
    <p>
      Revisa el contenido. Los totales personales incluyen sesiones 1:1 que se omiten del texto
      compartido.
    </p>
    <textarea
      ref="preview"
      readonly
      :value="report"
      aria-label="Informe para compartir"
      rows="10"
    />
  </article>
</template>
