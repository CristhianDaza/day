<script setup lang="ts">
import DayRoutine from '../components/DayRoutine.vue';
import DayTimeline from '../components/DayTimeline.vue';
import TodaySettings from '../components/TodaySettings.vue';
import { storeToRefs } from 'pinia';
import { useDashboard } from '../stores/dashboard';
import { useDayPlans } from '../stores/dayPlans';
import { meetingsFor } from '../dayPlanner';
import { dayPlan } from '../today';
import { durationText } from '../productivity';
import { duration } from '../planning';
import { useWeeklyReview } from '../stores/weeklyReview';
import Welcome from '../help/Welcome.vue';
import { useNavigation } from '../stores/navigation';
import { computed, ref, watch } from 'vue';
import {
  ArrowRight,
  Plus,
  CalendarDays,
  Clock3,
  CircleCheckBig,
  ListTodo,
  NotebookPen,
  FolderKanban,
  CalendarClock,
  Flag,
  AlarmClock,
  TriangleAlert,
  Users,
  ChevronRight,
  ChevronDown,
} from 'lucide-vue-next';
import RecordList from '../components/RecordList.vue';
import ProjectCards from '../components/ProjectCards.vue';
import { useDaily } from '../stores/daily';
import { usePreferences } from '../stores/preferences';
const store = useDaily(),
  prefs = usePreferences();
const date = computed(() =>
  new Date(store.now).toLocaleDateString('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
);
const greeting = computed(() => {
  const hour = new Date(store.now).getHours();
  return hour < 12 ? 'Buenos días' : hour < 18 ? 'Buenas tardes' : 'Buenas noches';
});
const review = useWeeklyReview();
const weekly = computed(() => review.priorities(review.previous));
const timeline = ref(false);
const stats = computed(() => [
  {
    label: 'Pendientes',
    icon: ListTodo,
    total: store.summary.tasks.length,
    url: '/tareas?estado=hoy',
  },
  {
    label: 'Vencidas',
    icon: Clock3,
    total: store.summary.late.length,
    url: '/tareas?estado=vencidas',
  },
  {
    label: 'Reuniones de hoy',
    icon: CalendarDays,
    total: store.summary.meetings.length,
    url: '/reuniones?estado=hoy',
  },
  {
    label: 'Completadas hoy',
    icon: CircleCheckBig,
    total: store.summary.done.length,
    url: '/tareas?estado=finalizadas',
  },
]);
const { settings, error } = storeToRefs(useDashboard());
const plans = useDayPlans();
const reviewed = computed(() => plans.review(store.today));
const blocks = computed(() => reviewed.value.filter((b) => !b.issue));
const nextBlock = computed(() => blocks.value.find((b) => b.until > store.now));
const plan = computed(() =>
  dayPlan(
    store.summary.tasks,
    meetingsFor(store.current, store.today),
    store.index,
    store.now,
    settings.value.start,
    settings.value.end,
    settings.value,
    blocks.value
  )
);
const minutes = (n: number) => (n === 0 ? '0 min' : durationText(n * 60));
const time = (n: number) => new Date(n).toTimeString().slice(0, 5);
const followUps = computed(() =>
  store.people
    .map((p) => ({
      ...p,
      followUp: [
        p.followUp,
        ...(p.growth ?? []).filter((goal) => goal.progress !== 100).map((goal) => goal.target),
      ]
        .filter((date): date is string => !!date)
        .sort()[0],
    }))
    .filter((p) => p.followUp && p.followUp <= store.today)
    .sort((a, b) => a.followUp.localeCompare(b.followUp))
);
const navigation = useNavigation();
const mobileLinks = computed(() =>
  navigation.shortcuts
    .filter(
      (link) => !['/', '/planificar', '/daily', ...navigation.settings.dock].includes(link.path)
    )
    .slice(0, 4)
);
const showMore = ref(false);
watch(
  () => navigation.settings.essential,
  () => {
    showMore.value = false;
  }
);
const configured = computed(() =>
  settings.value.order.filter((id) => {
    if (settings.value.hidden.includes(id)) return false;
    if (id === 'team') return followUps.value.length > 0;
    if (id === 'reviews') return store.summary.followUps.length > 0;
    return true;
  })
);
const essentials = computed(() => {
  const ids = configured.value;
  const core = ids.filter(
    (id) =>
      ['priorities', 'focus', 'agenda'].includes(id) ||
      (id === 'capacity' && nextBlock.value) ||
      (!ids.includes('priorities') && ['team', 'reviews'].includes(id))
  );
  return core.length ? core : ids;
});
const extraCount = computed(() =>
  navigation.settings.essential ? configured.value.length - essentials.value.length : 0
);
const visible = computed(() =>
  extraCount.value && !showMore.value ? essentials.value : configured.value
);
// A single card before a full-width block should fill its row.
const wideCards = computed(() => {
  const result = new Set<string>();
  let unpaired: string | undefined;
  for (const id of visible.value) {
    if (['stats', 'projects', 'notes'].includes(id)) {
      if (unpaired) result.add(unpaired);
      unpaired = undefined;
    } else unpaired = unpaired ? undefined : id;
  }
  if (unpaired) result.add(unpaired);
  return result;
});
const notes = computed(() =>
  store.current
    .filter((x) => x.kind === 'Nota' && !x.sprint && !x.inbox && !x.blueprint)
    .sort((a, b) => b.updated - a.updated)
    .slice(0, 3)
);
</script>
<template>
  <section class="hero" data-walk="today">
    <div>
      <div class="date">{{ date }}</div>
      <h1>{{ greeting }}, {{ prefs.name.split(' ')[0] }}</h1>
      <span>{{
        store.summary.total
          ? store.summary.done.length + ' de ' + store.summary.total + ' tareas completadas'
          : 'Sin tareas para hoy'
      }}</span>
    </div>
    <div
      class="ring"
      :style="{ '--progress': store.summary.progress + '%' }"
      role="progressbar"
      aria-label="Progreso diario"
      :aria-valuenow="store.summary.progress"
      aria-valuemin="0"
      aria-valuemax="100"
    >
      <strong>{{ store.summary.progress }}%</strong>
    </div>
  </section>

  <DayRoutine />
  <div class="today-tools">
    <RouterLink
      class="link plan-day"
      :to="reviewed.length ? { path: '/planificar', query: { fecha: store.today } } : '/planificar'"
      ><CalendarClock />{{ reviewed.length ? 'Ver mi plan' : 'Planificar mi día' }}</RouterLink
    >
    <RouterLink class="link" to="/daily">Preparar mi Daily <ArrowRight /></RouterLink>
    <button
      v-if="extraCount"
      class="link more-today"
      :aria-expanded="showMore"
      aria-controls="today-board"
      @click="showMore = !showMore"
    >
      <ChevronDown />{{ showMore ? 'Ver menos' : 'Más bloques (' + extraCount + ')' }}
    </button>
    <TodaySettings v-model="settings" />
  </div>
  <div
    class="mobile-shortcuts"
    v-if="mobileLinks.length"
    role="group"
    aria-label="Accesos rápidos de Hoy"
  >
    <RouterLink v-for="link in mobileLinks" :key="link.path" :to="link.path" class="secondary">
      <component :is="link.icon" />{{ link.label }}
    </RouterLink>
  </div>
  <p v-if="error" role="alert">No se pudo guardar la organización de Hoy en este navegador.</p>
  <RouterLink
    v-if="reviewed.some((b) => b.issue && !b.completed)"
    class="plan-warning"
    :to="{ path: '/planificar', query: { fecha: store.today } }"
    >Revisa tu plan de hoy. Hay bloques que ya no encajan en la agenda. <ArrowRight
  /></RouterLink>
  <Welcome />
  <div class="dashboard" id="today-board">
    <template v-for="id in visible" :key="id">
      <div class="stats full" v-if="id === 'stats'">
        <RouterLink v-for="stat in stats" :key="stat.label" :to="stat.url" class="panel stat">
          <span class="type-icon"><component :is="stat.icon" /></span>
          <div>
            <strong>{{ stat.total }}</strong><small>{{ stat.label }}</small>
          </div>
        </RouterLink>
      </div>

      <article
        class="panel priorities"
        v-else-if="id === 'priorities'"
        :class="{ full: wideCards.has(id) }"
      >
        <div class="panel-head">
          <h2><ListTodo />Prioridades</h2>
        </div>
        <button v-if="plan.next" class="next-event" @click="store.edit(plan.next)">
          <AlarmClock /><span
            ><small
              >{{ plan.countdown ? 'En ' + minutes(plan.countdown) : 'Ahora' }} ·
              {{ plan.next.time }} · {{ minutes(duration(plan.next)) }}</small
            ><strong>{{ plan.next.title }}</strong></span
          ><ChevronRight />
        </button>
        <p v-else>Sin más reuniones programadas para hoy.</p>
        <RouterLink
          v-if="plan.blocked"
          class="priority-action"
          to="/tareas?estado=hoy&flujo=bloqueos"
          ><TriangleAlert />Ver bloqueos <b>{{ plan.blocked }}</b><ChevronRight
        /></RouterLink>
        <RouterLink
          v-if="store.summary.late.length"
          class="priority-action"
          to="/tareas?estado=vencidas"
          ><Clock3 />Revisar vencidas <b>{{ store.summary.late.length }}</b><ChevronRight
        /></RouterLink>
        <RouterLink v-if="followUps.length" class="priority-action" to="/liderazgo"
          ><Users />Seguimientos del equipo <b>{{ followUps.length }}</b><ChevronRight
        /></RouterLink>
        <RouterLink
          v-if="store.summary.followUps.length"
          class="priority-action"
          to="/reuniones?estado=anteriores"
          ><CalendarClock />Cerrar reuniones
          <b>{{ store.summary.followUps.length }}</b><ChevronRight
        /></RouterLink>
        <p
          v-if="
            !followUps.length &&
            !plan.blocked &&
            !store.summary.late.length &&
            !store.summary.followUps.length
          "
          class="all-clear"
        >
          <CircleCheckBig />Sin alertas pendientes
        </p>
        <div v-if="weekly.length" class="week-picks">
          <div class="actions">
            <h3>Esta semana</h3>
            <RouterLink
              class="link"
              :to="{ path: '/revision-semanal', query: { semana: review.previous } }"
              >Ver revisión</RouterLink
            >
          </div>
          <button v-for="task in weekly" :key="task.id" @click="store.edit(task)">
            <Flag />{{ task.title }}
          </button>
        </div>
        <RouterLink class="priority-action" to="/revision-semanal"
          ><CalendarDays />Revisión semanal<ChevronRight
        /></RouterLink>
      </article>
      <article
        v-else-if="id === 'capacity'"
        class="panel capacity"
        :class="{ full: wideCards.has(id) }"
      >
        <div class="panel-head">
          <h2><Clock3 />Tiempo disponible</h2>
          <small>{{ settings.start }} – {{ settings.end }}</small>
        </div>
        <div class="budget">
          <div>
            <strong>{{ minutes(plan.available) }}</strong><small>Libres hoy</small>
          </div>
          <div>
            <strong>{{ minutes(plan.estimated) }}</strong><small>{{
              nextBlock ? 'Por reservar' : 'Trabajo estimado'
            }}</small>
          </div>
        </div>
        <RouterLink
          v-if="nextBlock"
          class="plan-next"
          :to="{ path: '/planificar', query: { fecha: store.today } }"
        >
          <span
            ><small
              >{{ nextBlock.from <= store.now ? 'En curso' : 'Próximo bloque' }} ·
              {{ nextBlock.start }} – {{ time(nextBlock.until) }}</small
            ><strong>{{ nextBlock.task?.title }}</strong></span
          ><ArrowRight />
        </RouterLink>
        <div v-if="plan.working" class="budget-track">
          <span
            :class="{ over: plan.estimated > plan.available }"
            :style="{
              width: Math.min(100, (plan.estimated / Math.max(1, plan.available)) * 100) + '%',
            }"
          />
        </div>
        <p v-if="!plan.working">Día no laborable. Tu agenda sigue disponible.</p>
        <p v-else-if="plan.estimated > plan.available" class="late">
          Faltan {{ minutes(plan.estimated - plan.available) }} para cubrir lo estimado.
        </p>
        <p v-else-if="!plan.available">No quedan espacios libres en la jornada.</p>
        <p v-else>Margen de {{ minutes(plan.available - plan.estimated) }} tras lo estimado.</p>
        <small v-if="plan.unknown"
          >Sin estimar · {{ plan.unknown }} {{ plan.unknown === 1 ? 'tarea' : 'tareas' }} fuera del
          cálculo.</small
        >
        <details v-if="plan.slots.length">
          <summary>Ver tiempos libres · {{ plan.slots.length }}</summary>
          <div class="chips">
            <small v-for="slot in plan.slots" :key="slot.start"
              >{{ time(slot.start) }} – {{ time(slot.end) }}</small
            >
          </div>
        </details>
      </article>
      <article v-else-if="id === 'focus'" class="panel" :class="{ full: wideCards.has(id) }">
        <div class="panel-head">
          <h2><Flag />Mi enfoque</h2>
          <RouterLink class="link" to="/tareas?estado=hoy">Ver todas <ArrowRight /></RouterLink>
        </div>
        <RecordList :rows="plan.focus" quick-focus simple empty="No hay tareas listas para hoy." />
        <button class="add" @click="store.create('Tarea')"><Plus />Agregar tarea</button>
      </article>
      <article v-else-if="id === 'agenda'" class="panel" :class="{ full: wideCards.has(id) }">
        <div class="panel-head">
          <h2><CalendarClock />Agenda de hoy</h2>
          <RouterLink class="link" to="/reuniones?estado=hoy">Ver todas <ArrowRight /></RouterLink>
        </div>
        <div class="view-switch agenda-switch" role="group" aria-label="Vista de agenda">
          <button :aria-pressed="!timeline" @click="timeline = false">Reuniones</button>
          <button :aria-pressed="timeline" @click="timeline = true">Línea de tiempo</button>
        </div>
        <DayTimeline v-if="timeline" :blocks="blocks" :slots="plan.slots" :breaks="plan.breaks" />
        <RecordList
          v-else
          :rows="store.summary.meetings"
          timeline
          simple
          empty="No tienes más reuniones para hoy."
        />
        <button class="add" @click="store.create('Reunión')"><Plus />Agregar reunión</button>
      </article>
      <article class="panel follow" v-else-if="id === 'team'" :class="{ full: wideCards.has(id) }">
        <div class="panel-head">
          <h2>Seguimientos del equipo</h2>
          <RouterLink class="link" to="/equipo">Ver equipo <ArrowRight /></RouterLink>
        </div>
        <div class="chips">
          <RouterLink v-for="p in followUps" :key="p.id" :to="'/equipo/' + p.id"
            >{{ p.title }} · {{ p.followUp?.split('-').reverse().join('/') }}</RouterLink
          >
        </div>
      </article>
      <article
        class="panel follow"
        v-else-if="id === 'reviews'"
        :class="{ full: wideCards.has(id) }"
      >
        <div class="panel-head">
          <h2><Clock3 />Reuniones por cerrar</h2>
          <RouterLink class="link" to="/reuniones?estado=anteriores"
            >Ver todas <ArrowRight
          /></RouterLink>
        </div>
        <RecordList :rows="store.summary.followUps.slice(0, 3)" simple />
      </article>
      <section v-else-if="id === 'projects'" class="full">
        <div class="panel-head block-head">
          <h2><FolderKanban />Proyectos activos</h2>
          <RouterLink class="link" to="/proyectos">Ver todos <ArrowRight /></RouterLink>
        </div>
        <ProjectCards v-if="store.projects.length" :rows="store.projects.slice(0, 3)" />
        <button v-else class="secondary" @click="store.create('Proyecto')">
          <Plus />Crear proyecto
        </button>
      </section>
      <section v-else-if="id === 'notes'" class="full">
        <div class="panel-head block-head">
          <h2><NotebookPen />Notas recientes</h2>
          <RouterLink class="link" to="/notas">Ver todas <ArrowRight /></RouterLink>
        </div>
        <div class="notes">
          <button class="note panel" v-for="x in notes" :key="x.id" @click="store.edit(x)">
            <strong>{{ x.title }}</strong><small>{{
              x.details || store.index.get(x.project)?.title || 'Sin detalles'
            }}</small>
          </button>
          <button class="new-note" @click="store.create('Nota')"><Plus />Agregar nota</button>
        </div>
      </section>
    </template>
    <p class="full" v-if="!visible.length">
      Sin seguimientos ni reuniones pendientes. Usa Personalizar para mostrar más bloques.
    </p>
  </div>
</template>
