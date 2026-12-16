<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ChevronLeft, ChevronRight, History, ChartLine, ArrowRight } from 'lucide-vue-next';
import { useDaily } from '../stores/daily';
import { useTrends } from '../stores/trends';
import { validDate } from '../dayPlanner';
import { dateAfter } from '../workflow';
import { durationText } from '../productivity';
import { shortDate } from '../weeklyReview';
import {
  aggregate,
  followPriorities,
  offsetPeriod,
  periodStart,
  trendSeries,
  type Interval,
} from '../trends';

const store = useDaily();
const trends = useTrends();
const route = useRoute();
const interval = ref<Interval>('month');
const project = ref<string | null>(null);
const anchor = ref('');
const selected = ref('');
const options = {
  completed: 'Completadas',
  late: 'Vencidas abiertas',
  due: 'Carga de tareas',
  estimated: 'Tiempo estimado',
  tracked: 'Tiempo registrado',
  blocked: 'Tiempo en bloqueo',
  fulfillment: 'Prioridades cumplidas',
};
type Metric = keyof typeof options;
const metric = ref<Metric>('completed');
const hints: Record<Metric, string> = {
  completed: 'Tareas por fecha de cierre. Si falta la fecha de cierre, se usa el vencimiento.',
  late: 'Tareas que siguen abiertas y vencidas hoy, agrupadas por su fecha de vencimiento.',
  due: 'Tareas previstas en cada período, incluidas las que ya completaste.',
  estimated: 'Suma de las estimaciones de las tareas con vencimiento en el período.',
  tracked: 'Tiempo de enfoque y registros manuales según el inicio de cada sesión.',
  blocked:
    'Suma del tiempo en estado Bloqueada según el historial disponible. Los bloqueos simultáneos se acumulan.',
  fulfillment:
    'Prioridades de cierres guardados, agrupadas por el lunes de la semana objetivo. Cuenta las completadas hasta el domingo, incluso por adelantado.',
};
const projects = computed(() => {
  const ids = new Set(store.projects.map((p) => p.id));
  for (const item of store.items) if (item.project) ids.add(item.project);
  for (const entry of Object.values(trends.history))
    for (const row of entry.projects) if (row.project) ids.add(row.project);
  return Array.from(ids, (id) => ({
    id,
    title: store.index.get(id)?.title || 'Proyecto anterior · ' + id.slice(0, 8),
  })).sort((a, b) => a.title.localeCompare(b.title));
});
watch(
  () => route.fullPath,
  () => {
    const { semana, proyecto } = route.query;
    project.value =
      typeof proyecto === 'string' && projects.value.some((p) => p.id === proyecto)
        ? proyecto
        : null;
    anchor.value = validDate(semana) && semana <= store.today ? semana : '';
    interval.value = anchor.value ? 'week' : 'month';
    selected.value = '';
  },
  { immediate: true }
);
const latest = computed(() => periodStart(store.today, interval.value));
const last = computed(() => periodStart(anchor.value || store.today, interval.value));
const points = computed(() =>
  trendSeries(store.items, trends.history, last.value, interval.value, project.value, store.now)
);
const bars = computed(() => points.value.slice(1));
const position = computed(() => bars.value.findIndex((p) => p.start === selected.value));
const currentIndex = computed(() => (position.value >= 0 ? position.value + 1 : bars.value.length));
const current = computed(() => points.value[currentIndex.value]);
const before = computed(() => points.value[currentIndex.value - 1]);
const max = computed(() =>
  metric.value === 'fulfillment' ? 100 : Math.max(1, ...bars.value.map((p) => p[metric.value] ?? 0))
);
const closures = computed(() =>
  Object.values(trends.history)
    .filter((c) => c.start >= bars.value[0].start && c.start <= bars.value.at(-1)!.end)
    .sort((a, b) => b.start.localeCompare(a.start))
    .flatMap((c) => {
      const rows = c.projects.filter((r) => project.value === null || project.value === r.project);
      if (project.value !== null && !rows.length) return [];
      const target = dateAfter(c.start, 7);
      return [
        {
          start: c.start,
          at: c.at,
          counts: aggregate(rows),
          target,
          progress: followPriorities(rows, target, store.index, store.today),
        },
      ];
    })
);
function move(n: number) {
  const next = offsetPeriod(last.value, interval.value, n);
  anchor.value = n === 0 || next >= latest.value ? '' : next;
  selected.value = '';
}
watch(interval, () => {
  selected.value = '';
});
function label(start: string) {
  const date = new Date(start + 'T12:00');
  return interval.value === 'month'
    ? date.toLocaleDateString('es-CO', { month: 'short', year: '2-digit' })
    : shortDate(start);
}
const range = (start: string, end: string) =>
  shortDate(start) +
  (start.slice(0, 4) !== end.slice(0, 4) ? ' de ' + start.slice(0, 4) : '') +
  ' – ' +
  shortDate(end) +
  ' de ' +
  end.slice(0, 4);
function format(key: Metric, value: number | null) {
  if (value == null) return 'Sin datos';
  if (key === 'fulfillment') return value + ' %';
  if (key === 'tracked') return durationText(value);
  if (key === 'estimated' || key === 'blocked') return durationText(value * 60);
  return String(value);
}
function change(key: Metric) {
  const a = current.value[key],
    b = before.value[key];
  if (a == null || b == null) return '—';
  const diff = a - b;
  if (diff === 0) return '=';
  return (
    (diff > 0 ? '+' : '−') +
    (key === 'fulfillment' ? Math.abs(diff) + ' pp' : format(key, Math.abs(diff)))
  );
}
const stamp = (at: number) =>
  new Date(at).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
</script>
<template>
  <div class="trends">
    <div class="heading">
      <h1>Tendencias</h1>
      <div class="trend-filters">
        <select aria-label="Período de tendencias" v-model="interval">
          <option value="month">6 meses</option>
          <option value="week">8 semanas</option>
        </select>
        <select aria-label="Proyecto de tendencias" v-model="project">
          <option :value="null">Todos los proyectos</option>
          <option value="">Sin proyecto</option>
          <option v-for="p in projects" :value="p.id" :key="p.id">{{ p.title }}</option>
        </select>
      </div>
    </div>
    <p v-if="trends.error" class="alert" role="alert">{{ trends.error }}</p>
    <div class="trend-nav">
      <button class="icon" aria-label="Período anterior" @click="move(-1)"><ChevronLeft /></button>
      <strong>{{ range(bars[0].start, bars[bars.length - 1].end) }}</strong>
      <button
        class="icon"
        aria-label="Período siguiente"
        :disabled="last >= latest"
        @click="move(1)"
      >
        <ChevronRight />
      </button>
      <button class="secondary" @click="move(0)">Volver a hoy</button>
    </div>
    <div class="trend-grid">
      <article class="panel trend-chart">
        <div class="panel-head">
          <h2><ChartLine />Evolución</h2>
          <select v-model="metric" aria-label="Indicador de la gráfica">
            <option v-for="(title, key) in options" :key="key" :value="key">{{ title }}</option>
          </select>
        </div>
        <p>{{ hints[metric] }}</p>
        <div class="trend-bars" role="group" :aria-label="options[metric]">
          <button
            v-for="point in bars"
            :key="point.start"
            :aria-pressed="current.start === point.start"
            :aria-label="range(point.start, point.end) + ' · ' + format(metric, point[metric])"
            @click="selected = point.start"
          >
            <span class="trend-bar-label">{{ label(point.start) }}</span>
            <span class="trend-track"
              ><i :style="{ width: (100 * (point[metric] ?? 0)) / max + '%' }"></i
            ></span>
            <strong>{{ point[metric] === null ? '—' : format(metric, point[metric]) }}</strong>
          </button>
        </div>
        <small
          >Pulsa una barra para comparar ese período con el anterior. Las cifras se recalculan con
          los registros actuales.</small
        >
      </article>
      <section class="panel trend-compare" aria-live="polite">
        <div class="panel-head">
          <h2>Comparación</h2>
          <small v-if="current.end >= store.today">En curso</small>
        </div>
        <strong>{{ range(current.start, current.end) }}</strong>
        <p>Período anterior · {{ range(before.start, before.end) }}</p>
        <table aria-label="Comparación de indicadores">
          <thead>
            <tr>
              <th>Indicador</th>
              <th>Selección</th>
              <th>Anterior</th>
              <th>Cambio</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(title, key) in options" :key="key" :class="{ highlight: metric === key }">
              <th scope="row">
                <button :aria-pressed="metric === key" @click="metric = key">{{ title }}</button>
              </th>
              <td>{{ format(key, current[key]) }}</td>
              <td>{{ format(key, before[key]) }}</td>
              <td>{{ change(key) }}</td>
            </tr>
          </tbody>
        </table>
        <small v-if="metric === 'estimated'"
          >{{ current.unknown }} tareas sin estimación en la selección.</small
        >
        <small v-else-if="metric === 'fulfillment'"
          >{{
            current.total
              ? current.achieved + ' de ' + current.total + ' prioridades cumplidas.'
              : 'Sin prioridades registradas para la selección.'
          }}
          {{ current.missing ? current.missing + ' sin registro disponible.' : '' }} El cambio se
          expresa en puntos porcentuales.</small
        >
        <small v-else>Los períodos en curso se comparan con el período anterior completo.</small>
      </section>
    </div>
    <article id="historial" class="panel trend-history">
      <div class="panel-head">
        <h2><History />Historial de cierres</h2>
        <RouterLink class="link" to="/revision-semanal">Revisión semanal <ArrowRight /></RouterLink>
      </div>
      <p>
        Semanas iniciadas en el intervalo visible. Los totales se guardan al finalizar la revisión
        en este navegador.
      </p>
      <p v-if="!closures.length" class="trend-empty">
        {{
          Object.keys(trends.history).length
            ? 'No hay cierres para estos filtros.'
            : 'Finaliza tu primera revisión semanal para guardar un cierre.'
        }}
      </p>
      <details
        v-for="c in closures"
        :key="c.start"
        class="trend-close"
        :open="route.query.semana === c.start"
      >
        <summary>
          {{ range(c.start, dateAfter(c.start, 6)) }} <small>Guardado el {{ stamp(c.at) }}</small>
        </summary>
        <dl>
          <div>
            <dt>Completadas</dt>
            <dd>{{ c.counts.completed }}</dd>
          </div>
          <div>
            <dt>Pendientes de la semana</dt>
            <dd>{{ c.counts.remaining }}</dd>
          </div>
          <div>
            <dt>Vencidas de la semana</dt>
            <dd>{{ c.counts.late }}</dd>
          </div>
          <div>
            <dt>Carga de tareas</dt>
            <dd>{{ c.counts.due }}</dd>
          </div>
          <div>
            <dt>Tiempo estimado</dt>
            <dd>{{ format('estimated', c.counts.estimated) }}</dd>
          </div>
          <div>
            <dt>Sin estimación</dt>
            <dd>{{ c.counts.unknown }}</dd>
          </div>
          <div>
            <dt>Reuniones realizadas</dt>
            <dd>{{ c.counts.held }}</dd>
          </div>
          <div>
            <dt>Tiempo registrado</dt>
            <dd>{{ format('tracked', c.counts.tracked) }}</dd>
          </div>
          <div>
            <dt>Tiempo en bloqueo</dt>
            <dd>{{ format('blocked', c.counts.blocked) }}</dd>
          </div>
        </dl>
        <h3>Prioridades del {{ range(c.target, dateAfter(c.target, 6)) }}</h3>
        <p v-if="c.progress.total">
          {{ c.progress.achieved }} de {{ c.progress.total }} cumplidas según los registros
          actuales. {{ c.progress.missing ? c.progress.missing + ' sin registro disponible.' : '' }}
        </p>
        <p v-else>Sin prioridades seleccionadas.</p>
        <progress
          v-if="c.progress.total"
          :value="c.progress.achieved"
          :max="c.progress.total"
          aria-label="Cumplimiento de prioridades"
        ></progress>
      </details>
    </article>
  </div>
</template>
