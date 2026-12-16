<script setup lang="ts">
import { computed, ref } from 'vue';
import { ChevronLeft, ChevronRight, Plus, Download, CalendarClock } from 'lucide-vue-next';
import { useDayPlans } from '../stores/dayPlans';
import { clock } from '../dayPlanner';
import { useDaily } from '../stores/daily';
import { entry, pending, type Entry } from '../model';
import { dateAfter, shiftTask } from '../workflow';
import {
  range,
  plusMonths,
  overlap,
  visibleEvents,
  publicEvents,
  download,
  iCalendar,
  type Period,
} from '../planning';
import SavedViews from '../components/SavedViews.vue';
import RecordList from '../components/RecordList.vue';
const store = useDaily();
const selected = ref(store.today),
  period = ref<Period>('Semana'),
  project = ref(''),
  drag = ref(''),
  target = ref('');
const periods: Period[] = ['Día', 'Semana', 'Mes'];
const dates = computed(() => range(selected.value, period.value));
const all = computed(() => visibleEvents(store.current));
const events = computed(() =>
  all.value.filter(
    (x) => (!project.value || x.project === project.value) && dates.value.includes(x.date)
  )
);
const exportable = computed(() => publicEvents(events.value, store.index));
const selectedEvents = computed(() => events.value.filter((x) => x.date === selected.value));
const plans = useDayPlans();
const planned = computed(() =>
  plans.review(selected.value).filter((b) => !project.value || b.task?.project === project.value)
);
const conflicts = computed(() => {
  const result = new Set<string>();
  const meetings = all.value.filter((x) => x.kind === 'Reunión' && pending(x));
  for (let i = 0; i < meetings.length; i++) {
    const a = meetings[i];
    for (let j = i + 1; j < meetings.length && meetings[j].date <= dateAfter(a.date, 1); j++) {
      const b = meetings[j];
      if (overlap(a, b)) {
        result.add(a.id);
        result.add(b.id);
      }
    }
  }
  return result;
});
function format(date: string, opts: Intl.DateTimeFormatOptions) {
  return new Date(date + 'T12:00').toLocaleDateString('es-CO', opts);
}
const label = computed(() => {
  const short = { day: 'numeric', month: 'short' } as const;
  if (period.value === 'Semana')
    return (
      format(dates.value[0], short) + ' — ' + format(dates.value[6], { ...short, year: 'numeric' })
    );
  return format(selected.value, {
    day: period.value === 'Día' ? 'numeric' : undefined,
    month: 'long',
    year: 'numeric',
  });
});
const cells = computed(() =>
  dates.value.map((date) => ({ date, rows: events.value.filter((x) => x.date === date) }))
);
function step(by: number) {
  selected.value =
    period.value === 'Mes'
      ? plusMonths(selected.value, by)
      : dateAfter(selected.value, by * (period.value === 'Semana' ? 7 : 1));
}
function add(kind: 'Tarea' | 'Reunión') {
  store.edit(entry(kind, '', selected.value, project.value));
}
function drop(date: string) {
  const item = events.value.find((x) => x.id === drag.value);
  drag.value = '';
  target.value = '';
  if (!item || item.date === date || !pending(item)) return;
  if (item.kind === 'Reunión') {
    store.edit({ ...item, date, meetingState: 'Reprogramada' });
  } else void store.persist(shiftTask(item, date), 'Tarea reprogramada');
  selected.value = date;
}
function applyView(id: string, mode: Period) {
  project.value = id;
  period.value = mode;
}
function exportCalendar() {
  download('Daily-' + dates.value[0] + '.ics', iCalendar(exportable.value), 'text/calendar');
}
</script>
<template>
  <div class="heading">
    <h1>Calendario</h1>
    <div class="quick">
      <select v-model="project" aria-label="Proyecto del calendario">
        <option value="">Todos los proyectos</option>
        <option v-for="p in store.projects" :key="p.id" :value="p.id">{{ p.title }}</option>
      </select>
      <button class="secondary" :disabled="!exportable.length" @click="exportCalendar">
        <Download />Exportar .ics
      </button>
    </div>
  </div>
  <SavedViews scope="calendario" :project="project" :period="period" @calendar="applyView" />
  <div class="view-line date-nav">
    <div class="quick">
      <button class="icon" aria-label="Periodo anterior" @click="step(-1)"><ChevronLeft /></button
      ><button class="secondary" @click="selected = store.today">Hoy</button
      ><button class="icon" aria-label="Periodo siguiente" @click="step(1)">
        <ChevronRight />
      </button>
      <h2>{{ label }}</h2>
    </div>
    <div class="view-switch" data-walk="calendar">
      <button v-for="p in periods" :key="p" :aria-pressed="period === p" @click="period = p">
        {{ p }}
      </button>
    </div>
  </div>
  <section class="panel planner" :class="{ weekly: period === 'Semana' }" v-if="period !== 'Día'">
    <div class="days">
      <small v-for="d in ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']" :key="d">{{ d }}</small>
      <div
        v-for="(cell, i) in cells"
        :key="cell.date"
        class="day-cell"
        :style="{
          gridColumn: i === 0 ? String(new Date(cell.date + 'T12:00').getDay() || 7) : undefined,
        }"
        :class="{ chosen: selected === cell.date, over: target === cell.date }"
        @dragover.prevent="target = cell.date"
        @drop.prevent="drop(cell.date)"
        @click="selected = cell.date"
      >
        <button
          :aria-label="cell.date + ' · ' + cell.rows.length + ' actividades'"
          :aria-pressed="selected === cell.date"
          class="day-number"
          :class="{ today: store.today === cell.date }"
        >
          {{ Number(cell.date.slice(-2))
          }}<small v-if="cell.rows.length">{{ cell.rows.length }}</small>
        </button>
        <button
          v-for="x in cell.rows.slice(0, period === 'Mes' ? 2 : 10)"
          :key="x.id"
          class="event"
          :title="x.title"
          :class="{ meeting: x.kind === 'Reunión', overlap: conflicts.has(x.id), finished: x.done }"
          :draggable="pending(x)"
          @dragstart="
            drag = x.id;
            $event.dataTransfer?.setData('text/plain', x.id);
          "
          @dragend="
            drag = '';
            target = '';
          "
          @click.stop="store.edit(x)"
        >
          {{ x.time }} {{ x.title }}
        </button>
        <small v-if="cell.rows.length > (period === 'Mes' ? 2 : 10)"
          >+ {{ cell.rows.length - (period === 'Mes' ? 2 : 10) }}</small
        >
      </div>
    </div>
  </section>
  <article class="panel">
    <div class="panel-head">
      <h2>
        <CalendarClock />{{ format(selected, { weekday: 'long', day: 'numeric', month: 'long' }) }}
      </h2>
      <div class="quick">
        <RouterLink
          class="link"
          v-if="selected >= store.today"
          :to="{ path: '/planificar', query: { fecha: selected } }"
          ><CalendarClock />Planificar</RouterLink
        >
        <button class="link" @click="add('Tarea')"><Plus />Tarea</button
        ><button class="link" @click="add('Reunión')"><Plus />Reunión</button>
      </div>
    </div>
    <p v-if="selectedEvents.some((x) => conflicts.has(x.id))" class="conflicts">
      Cruce de horarios ·
      {{
        selectedEvents
          .filter((x) => conflicts.has(x.id))
          .map((x) => x.title)
          .join(', ')
      }}
    </p>
    <RouterLink
      v-for="block in planned"
      :key="block.start"
      class="plan-next"
      :to="{ path: '/planificar', query: { fecha: selected } }"
    >
      <span
        ><small
          >{{
            block.completed ? 'Tarea completada' : block.issue ? 'Revisar bloque' : 'Planificado'
          }}
          · {{ block.start }} – {{ clock(block.until) }}</small
        ><strong>{{ block.task?.title || 'Tarea no disponible' }}</strong></span
      >
      <ChevronRight
    /></RouterLink>
    <RecordList
      v-if="selectedEvents.length || !planned.length"
      :rows="selectedEvents"
      empty="Sin actividades para este día."
    />
  </article>
  <p class="fine">
    Las reuniones sin duración se cuentan como 30 minutos. La exportación incluye títulos y horarios
    del periodo visible, salvo reuniones 1:1 y registros excluidos de Mi Daily.
  </p>
</template>
