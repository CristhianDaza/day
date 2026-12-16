<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ArrowLeft, ArrowRight, Check, CircleCheckBig, Flag, Users, X } from 'lucide-vue-next';
import { useDaily } from '../stores/daily';
import { useTrends } from '../stores/trends';
import { useWeeklyReview } from '../stores/weeklyReview';
import { useDashboard } from '../stores/dashboard';
import { nextWorkday } from '../dayPlanner';
import { isBlocked, normalize, type Entry } from '../model';
import { dateAfter } from '../workflow';
import { steps, shortDate, priorityChoices, reviewBalance, reviewTeam } from '../weeklyReview';
import RecordList from '../components/RecordList.vue';
import ReviewOverdue from '../components/ReviewOverdue.vue';

const store = useDaily();
const review = useWeeklyReview();
const trends = useTrends();
const dashboard = useDashboard();
const route = useRoute();
const router = useRouter();
const start = computed(() =>
  route.query.semana === review.previous ? review.previous : review.current
);
const target = computed(() => dateAfter(start.value, 7));
const targetEnd = computed(() => dateAfter(target.value, 6));
const firstDay = computed(() => nextWorkday(dateAfter(target.value, -1), dashboard.settings));
const planningDate = computed(() => (firstDay.value < store.today ? store.today : firstDay.value));
const step = computed(() => review.progress(start.value).step);
const saved = computed(() => trends.history[start.value]);
const finished = computed(() => step.value === steps.length);
const balance = computed(() => reviewBalance(store.items, start.value, store.today, store.now));
const stats = computed(() => balance.value.current);
const team = computed(() => reviewTeam(store.items, store.today));
const selected = computed(() => review.priorities(start.value));
const chosen = computed(() => new Set(selected.value.map((x) => x.id)));
const search = ref('');
const limit = ref(12);
const heading = ref<HTMLElement>();
const candidates = computed(() => priorityChoices(store.items, target.value));
const choices = computed(() => {
  const term = normalize(search.value);
  return candidates.value.filter(
    (x) =>
      !chosen.value.has(x.id) &&
      (!term ||
        normalize(
          [x.title, store.index.get(x.project)?.title, store.index.get(x.person)?.title].join(' ')
        ).includes(term))
  );
});
const groups = computed(() => [
  { label: 'Tareas completadas', rows: stats.value.completed },
  { label: 'Pendientes con vencimiento en la semana', rows: balance.value.remaining },
  { label: 'Reuniones realizadas', rows: stats.value.held },
]);
const dates = (from: string, to: string) =>
  shortDate(from) + ' – ' + shortDate(to) + ' de ' + to.slice(0, 4);
function switchWeek(event: Event) {
  const semana = (event.target as HTMLSelectElement).value;
  void router.replace({ path: '/revision-semanal', query: { semana } });
}
watch([start, step], () => {
  search.value = '';
  limit.value = 12;
});
watch(search, () => {
  limit.value = 12;
});
function capture() {
  return trends.capture(start.value, review.progress(start.value).priorities);
}
async function go(index: number) {
  if (index === steps.length && !capture()) return;
  review.update(start.value, { step: index });
  await nextTick();
  heading.value?.focus({ preventScroll: true });
  heading.value?.scrollIntoView?.({ block: 'start' });
}
function toggle(task: Entry) {
  const ids = review.progress(start.value).priorities;
  review.update(start.value, {
    priorities: chosen.value.has(task.id) ? ids.filter((id) => id !== task.id) : [...ids, task.id],
  });
}
function detail(task: Entry) {
  return [
    store.index.get(task.project)?.title,
    store.index.get(task.person)?.title,
    task.date ? shortDate(task.date) : 'Sin fecha',
    isBlocked(task, store.index) ? 'Bloqueada' : task.priority,
  ]
    .filter(Boolean)
    .join(' · ');
}
</script>
<template>
  <div class="weekly-review">
    <div class="heading">
      <div>
        <h1>Revisión semanal</h1>
        <p>{{ dates(stats.start, stats.end) }}</p>
      </div>
      <select aria-label="Semana a revisar" :value="start" @change="switchWeek">
        <option :value="review.current">Esta semana</option>
        <option :value="review.previous">Semana anterior</option>
      </select>
    </div>
    <nav class="review-steps" aria-label="Pasos de la revisión">
      <button
        v-for="(label, i) in steps"
        :key="label"
        :aria-current="i === step ? 'step' : undefined"
        @click="go(i)"
      >
        <span
          ><Check v-if="finished" /><template v-else>{{ i + 1 }}</template></span
        >{{ label }}
      </button>
    </nav>
    <p v-if="review.error" class="alert" role="alert">
      No se pudo guardar el progreso en este navegador. Los cambios en tareas se guardan por
      separado.
    </p>
    <p v-if="trends.error" class="alert" role="alert">{{ trends.error }}</p>
    <section class="panel review-panel">
      <div ref="heading" class="review-title" tabindex="-1">
        <small v-if="!finished">Paso {{ step + 1 }} de {{ steps.length }}</small>
        <h2>
          {{
            [
              'Balance de la semana',
              'Reprograma tareas vencidas',
              'Revisa los compromisos del equipo',
              'Elige tus prioridades',
              'Revisión finalizada',
            ][step]
          }}
        </h2>
      </div>
      <template v-if="step === 0">
        <p>
          Comparación con la semana del {{ dates(balance.previous.start, balance.previous.end) }}.
          {{ start === review.current ? 'La semana actual sigue en curso.' : '' }}
        </p>
        <div class="review-metrics">
          <div v-for="metric in balance.metrics" :key="metric.label">
            <small>{{ metric.label }}</small>
            <strong>{{ metric.value }}</strong>
            <div class="review-bars" aria-hidden="true">
              <i
                :style="{
                  width: (100 * metric.value) / Math.max(1, metric.value, metric.previous) + '%',
                }"
              ></i>
              <i
                :style="{
                  width: (100 * metric.previous) / Math.max(1, metric.value, metric.previous) + '%',
                }"
              ></i>
            </div>
            <small
              >Anterior · {{ metric.previous }}
              <b v-if="metric.value !== metric.previous"
                >{{ metric.value > metric.previous ? '+' : ''
                }}{{ metric.value - metric.previous }}</b
              ></small
            >
          </div>
        </div>
        <p>
          Los cierres se cuentan por fecha de finalización. Los pendientes son las tareas de cada
          semana que siguen abiertas hoy.
        </p>
        <details v-for="group in groups" :key="group.label" class="review-group">
          <summary>{{ group.label }} · {{ group.rows.length }}</summary>
          <RecordList simple :rows="group.rows" empty="Sin registros en esta semana." />
        </details>
      </template>
      <template v-else-if="step === 1">
        <p>
          Vencimientos pendientes de cualquier semana · {{ stats.late.length }}. Revisa el inicio y
          el recordatorio antes de guardar cada cambio.
        </p>
        <ReviewOverdue :key="start" :rows="stats.late" />
      </template>
      <template v-else-if="step === 2">
        <p>
          Seguimiento actual de todos los proyectos. Abre una tarea para revisar su responsable,
          dependencia o fecha.
        </p>
        <div class="review-team">
          <div>
            <h3>Bloqueos · {{ stats.blocked.length }}</h3>
            <p v-if="!stats.blocked.length">Sin bloqueos activos.</p>
            <button
              v-for="task in stats.blocked"
              :key="task.id"
              class="review-name"
              @click="store.edit(task)"
            >
              <strong>{{ task.title }}</strong><small
                >{{ store.index.get(task.person)?.title || 'Sin asignar' }} ·
                {{
                  task.dependency && !store.index.get(task.dependency)?.done
                    ? 'Espera a ' + (store.index.get(task.dependency)?.title || 'otra tarea')
                    : task.blocker || 'Sin motivo registrado'
                }}</small
              >
            </button>
          </div>
          <div>
            <h3>Compromisos abiertos · {{ stats.agreements.length }}</h3>
            <p v-if="!stats.agreements.length">Sin tareas pendientes de reuniones.</p>
            <button
              v-for="task in stats.agreements"
              :key="task.id"
              class="review-name"
              @click="store.edit(task)"
            >
              <strong>{{ task.title }}</strong><small>{{ detail(task) }}</small>
            </button>
          </div>
          <div>
            <h3>Acuerdos sin tarea · {{ team.agreements.length }}</h3>
            <p v-if="!team.agreements.length">Sin acuerdos pendientes de convertir.</p>
            <button
              v-for="{ meeting, agreement } in team.agreements"
              :key="meeting.id + agreement.id"
              class="review-name"
              @click="store.edit(meeting)"
            >
              <strong>{{ agreement.title }}</strong><small
                >{{ meeting.title }} · Abrir reunión</small
              >
            </button>
          </div>
          <div>
            <h3>Seguimientos · {{ team.followUps.length }}</h3>
            <p v-if="!team.followUps.length">Sin seguimientos ni objetivos vencidos o para hoy.</p>
            <RouterLink
              v-for="{ person, date } in team.followUps"
              :key="person.id"
              class="review-name"
              :to="'/equipo/' + person.id"
            >
              <strong>{{ person.title }}</strong><small
                ><Users /> Revisar perfil · {{ shortDate(date) }}</small
              >
            </RouterLink>
          </div>
        </div>
      </template>
      <template v-else>
        <p v-if="finished" class="review-finished" role="status">
          <CircleCheckBig />Has cerrado la revisión. Puedes volver a cualquiera de los pasos.
        </p>
        <p v-if="!finished">
          Al finalizar se {{ saved ? 'actualiza el cierre anterior' : 'guarda un cierre' }} de la
          semana elegida en el historial de este navegador.
        </p>
        <p v-else-if="!saved">
          Esta revisión todavía no tiene un cierre guardado. Puedes registrar sus cifras actuales.
        </p>
        <h3><Flag /> Prioridades del {{ dates(target, targetEnd) }}</h3>
        <p v-if="!finished">
          Selecciona las tareas que quieres ver en Hoy durante esa semana. Se guardan en este
          navegador y conservan sus fechas y su nivel de prioridad.
        </p>
        <div class="review-selected">
          <p v-if="!selected.length">Sin prioridades pendientes para el período elegido.</p>
          <div v-for="(task, i) in selected" :key="task.id" class="review-line">
            <span>{{ i + 1 }}</span>
            <button class="review-name" @click="store.edit(task)">
              <strong>{{ task.title }}</strong><small>{{ detail(task) }}</small>
            </button>
            <button
              v-if="!finished"
              class="icon"
              :aria-label="'Quitar prioridad ' + task.title"
              @click="toggle(task)"
            >
              <X />
            </button>
          </div>
        </div>
        <div v-if="!finished" class="review-options">
          <label
            >Buscar tareas pendientes<input
              type="search"
              placeholder="Tarea, proyecto o responsable"
              v-model="search"
          /></label>
          <button
            v-for="task in choices.slice(0, limit)"
            :key="task.id"
            class="review-pick"
            :aria-label="'Priorizar ' + task.title"
            @click="toggle(task)"
          >
            <Flag /><span
              ><strong>{{ task.title }}</strong
              ><small>{{ detail(task) }}</small></span
            >
          </button>
          <p v-if="!choices.length">
            {{ search ? 'No hay coincidencias.' : 'No hay más tareas pendientes.' }}
          </p>
          <button v-if="choices.length > limit" class="link" @click="limit += 12">
            Mostrar más
          </button>
        </div>
        <div v-else class="quick">
          <RouterLink class="primary" :to="{ path: '/planificar', query: { fecha: planningDate } }"
            >Planificar el día <ArrowRight
          /></RouterLink>
          <RouterLink class="secondary" to="/">Ir a Hoy</RouterLink>
          <button v-if="!saved" class="secondary" @click="capture">Guardar cierre actual</button>
          <RouterLink
            class="link"
            :to="{ path: '/tendencias', query: { semana: start }, hash: '#historial' }"
            >Historial de cierres</RouterLink
          >
        </div>
      </template>
      <div v-if="!finished" class="review-actions">
        <button v-if="step" class="secondary" @click="go(step - 1)"><ArrowLeft />Atrás</button>
        <button class="primary" @click="go(step + 1)">
          {{
            step === steps.length - 1
              ? saved
                ? 'Actualizar cierre'
                : 'Finalizar revisión'
              : 'Continuar'
          }}<ArrowRight />
        </button>
      </div>
    </section>
  </div>
</template>
