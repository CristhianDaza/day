<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  CalendarCheck,
  CalendarClock,
  Check,
  ListTodo,
  Plus,
  Timer,
  Trash2,
  WandSparkles,
  X,
} from 'lucide-vue-next';
import { useDaily } from '../stores/daily';
import { useDashboard } from '../stores/dashboard';
import { useDayPlans } from '../stores/dayPlans';
import { availableMinutes, freeSlots } from '../today';
import { durationText } from '../productivity';
import { duration, startTime } from '../planning';
import {
  candidates,
  clock,
  initialDate,
  nextWorkday,
  propose,
  reviewBlocks,
  validDate,
  type Block,
} from '../dayPlanner';

const store = useDaily();
const dashboard = useDashboard();
const plans = useDayPlans();
const route = useRoute();
const selected = ref('');
const assigned = ref(false);
const draft = ref<Block[] | null>(null);
const removing = ref(false);
const hours = computed(() => dashboard.settings);
const dateLabel = computed(() =>
  new Date(selected.value + 'T12:00').toLocaleDateString('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
);
const format = (minutes: number) => (minutes ? durationText(minutes * 60) : '0 min');
function select(date: string) {
  if (!validDate(date) || date < store.today || draft.value) return;
  selected.value = date;
  removing.value = false;
}
watch(
  () => route.query.fecha,
  (date) => {
    select(validDate(date) && date >= store.today ? date : initialDate(store.now, hours.value));
  },
  { immediate: true }
);
watch(
  () => store.today,
  (today) => {
    if (selected.value < today) {
      draft.value = null;
      select(initialDate(store.now, hours.value));
    }
  }
);
function changeDate(event: Event) {
  const input = event.target as HTMLInputElement;
  select(input.value);
  input.value = selected.value;
}
const context = computed(() => plans.context(selected.value));
const saved = computed(() => plans.plans[selected.value] ?? []);
const rows = computed(() =>
  reviewBlocks(context.value, draft.value ?? saved.value, draft.value ? store.now : 0, saved.value)
);
const invalid = computed(() => rows.value.some((b) => b.issue && (draft.value || !b.completed)));
const valid = computed(() => rows.value.filter((b) => !b.issue));
const slots = computed(() => freeSlots(context.value.slots, store.now, []));
const free = computed(() => freeSlots(slots.value, store.now, valid.value));
const available = computed(() => availableMinutes(slots.value));
const left = computed(() => availableMinutes(free.value));
const busy = computed(() =>
  [
    ...context.value.meetings.map((x) => ({
      from: startTime(x),
      until: startTime(x) + duration(x) * 60000,
      title: x.title,
    })),
    ...context.value.breaks.map((b) => ({ ...b, title: 'Descanso' })),
  ].sort((a, b) => a.from - b.from)
);
const elsewhere = computed(() => plans.reservedElsewhere(selected.value));
const tasks = computed(() => candidates(context.value, assigned.value, elsewhere.value));
const pending = computed(() =>
  tasks.value
    .map((row) => {
      const reserved = valid.value
        .filter((b) => b.taskId === row.task.id)
        .reduce((sum, b) => sum + b.minutes, 0);
      const minutes = Math.max(0, row.minutes - reserved);
      const [extra] = minutes ? propose([{ task: row.task, minutes }], free.value) : [];
      return { ...row, minutes, reserved, extra };
    })
    .filter((row) => row.minutes || !row.reserved)
);
const delegated = computed(() => context.value.ready.filter((x) => x.person).length);
const suggestions = computed(() => {
  // Leave time to review the draft when planning a day already in progress.
  const earliest = Math.ceil((store.now + 60000) / 300000) * 300000;
  return propose(tasks.value, freeSlots(slots.value, earliest, []));
});
function generate() {
  draft.value = suggestions.value.map((b) => ({ ...b }));
  removing.value = false;
}
function edit() {
  draft.value = saved.value.filter((b) => !store.index.get(b.taskId)?.done).map((b) => ({ ...b }));
  removing.value = false;
}
function commit(blocks: Block[]) {
  if (
    !plans.replace(
      selected.value,
      [...blocks].sort((a, b) => a.start.localeCompare(b.start))
    )
  )
    return;
  draft.value = null;
  removing.value = false;
  store.notify(blocks.length ? 'Plan guardado en este navegador.' : 'Plan eliminado.');
}
</script>

<template>
  <div class="day-planner">
    <div class="heading">
      <h1>Planificar mi día</h1>
      <div class="quick plan-date">
        <input
          type="date"
          aria-label="Fecha del plan"
          :min="store.today"
          :value="selected"
          :disabled="!!draft"
          @change="changeDate"
        />
        <button
          class="secondary"
          :disabled="!!draft || selected === store.today"
          @click="select(store.today)"
        >
          Hoy
        </button>
        <button class="link" :disabled="!!draft" @click="select(nextWorkday(selected, hours))">
          Próxima jornada
        </button>
      </div>
    </div>
    <div v-if="plans.error" class="alert" role="alert">{{ plans.error }}</div>
    <section class="panel plan-overview">
      <div class="panel-head">
        <h2><CalendarClock />{{ dateLabel }}</h2>
        <RouterLink class="link" to="/preferencias"
          >{{ context.working ? hours.start + ' – ' + hours.end : 'Día no laborable' }} · Ajustar
          jornada</RouterLink
        >
      </div>
      <div class="plan-meter">
        <span
          :style="{ width: available ? ((available - left) * 100) / available + '%' : '0%' }"
        ></span>
      </div>
      <div class="plan-totals" aria-live="polite">
        <span
          ><strong>{{ format(available - left) }}</strong> en bloques</span
        >
        <span
          ><strong>{{ format(left) }}</strong> libres</span
        >
        <span>{{ format(available) }} tras reuniones y descansos</span>
      </div>
      <div class="plan-controls" v-if="!draft">
        <label v-if="delegated" class="check"
          ><input type="checkbox" v-model="assigned" />Incluir tareas asignadas a personas ({{
            delegated
          }})</label
        >
        <button class="primary" :disabled="!suggestions.length" @click="generate">
          <WandSparkles />{{ saved.length ? 'Nueva propuesta' : 'Generar propuesta' }}
        </button>
      </div>
      <p v-if="!context.working">
        Este día está fuera de tu jornada. Elige otra fecha o ajusta tus días laborables.
      </p>
      <p v-else-if="!available">No queda tiempo libre en la jornada. Prueba con otra fecha.</p>
      <p v-else-if="!draft && !suggestions.length && !saved.length">
        {{
          tasks.some((x) => x.minutes)
            ? 'No hay un intervalo suficiente. Prueba con otra fecha.'
            : 'No hay tareas con tiempo pendiente para esta selección.'
        }}
      </p>
      <p v-else-if="!draft">
        La propuesta prioriza las vencidas y después la prioridad y la fecha. Puedes revisarla antes
        de guardar.
      </p>
      <p v-else>
        Revisa la propuesta antes de cambiar de fecha.
        {{ saved.length ? 'Si aceptas, reemplazarás todos los bloques de este día.' : '' }}
      </p>
    </section>

    <div class="plan-grid">
      <article class="panel">
        <div class="panel-head">
          <h2>
            <CalendarCheck />{{
              draft ? 'Propuesta' : saved.length ? 'Plan guardado' : 'Bloques de trabajo'
            }}
            <small>{{ rows.length || '' }}</small>
          </h2>
          <button v-if="saved.length && !draft" class="link" @click="edit">Editar plan</button>
        </div>
        <p v-if="invalid" class="plan-warning" role="alert">
          Revisa los bloques marcados. No reservan tiempo hasta que corrijas el conflicto.
        </p>
        <p v-if="!rows.length" class="empty">
          {{
            draft
              ? 'Agrega una tarea pendiente o descarta la propuesta.'
              : 'Genera una propuesta para distribuir tus tareas entre los espacios libres.'
          }}
        </p>
        <form v-if="draft" @submit.prevent="commit(draft)">
          <div v-for="(block, i) in draft" :key="i" class="plan-block">
            <div class="plan-line">
              <span
                ><strong>{{ rows[i].task?.title || 'Tarea no disponible' }}</strong>
                <small v-if="rows[i].task"
                  >{{ rows[i].task!.priority }} ·
                  {{ rows[i].task!.date < selected ? 'Vencida' : 'Vence ese día' }} ·
                  {{
                    rows[i].task!.estimate
                      ? format(Number(rows[i].task!.estimate)) + ' estimados'
                      : 'Sin estimar · 25 min sugeridos'
                  }}</small
                >
              </span>
              <button
                class="icon"
                type="button"
                :aria-label="'Quitar bloque ' + (i + 1)"
                @click="draft.splice(i, 1)"
              >
                <X />
              </button>
            </div>
            <div class="plan-inputs">
              <label
                >Inicio<input
                  required
                  type="time"
                  v-model="block.start"
                  :aria-invalid="!!rows[i].issue"
              /></label>
              <label
                >Minutos<input
                  required
                  type="number"
                  min="1"
                  max="1439"
                  step="1"
                  inputmode="numeric"
                  v-model.number="block.minutes"
                  :aria-invalid="!!rows[i].issue"
              /></label>
              <small v-if="Number.isFinite(rows[i].until) && block.minutes > 0"
                >Hasta {{ clock(rows[i].until) }}</small
              >
            </div>
            <small class="late" v-if="rows[i].issue">{{ rows[i].issue }}</small>
          </div>
          <div class="actions">
            <button type="button" class="secondary" @click="draft = null">Descartar</button>
            <button type="submit" class="primary" :disabled="invalid || !draft.length">
              <Check />Aceptar plan
            </button>
          </div>
        </form>
        <template v-else-if="saved.length">
          <div v-for="row in rows" :key="row.start" class="plan-line saved-block">
            <span
              ><small>{{ row.start }} – {{ clock(row.until) }} · {{ format(row.minutes) }}</small>
              <strong>{{ row.task?.title || 'Tarea no disponible' }}</strong>
              <small v-if="row.completed">Tarea completada</small
              ><small v-else-if="row.issue" class="late">{{ row.issue }}</small></span
            >
            <RouterLink
              v-if="!row.issue"
              class="link"
              :to="{ path: '/enfoque', query: { tarea: row.taskId } }"
              ><Timer />Enfoque</RouterLink
            >
          </div>
          <div v-if="removing" class="actions">
            <span>¿Eliminar el plan de este día?</span>
            <button class="secondary" @click="removing = false">Cancelar</button>
            <button class="danger" @click="commit([])">Sí, eliminar</button>
          </div>
          <button v-else class="link danger" @click="removing = true">
            <Trash2 />Eliminar plan
          </button>
        </template>
        <small class="plan-note"
          >Solo se guarda en este navegador. Los bloques no cambian vencimientos ni registran tiempo
          trabajado.</small
        >
      </article>
      <div class="plan-side">
        <article class="panel">
          <div class="panel-head">
            <h2><CalendarClock />Disponibilidad</h2>
          </div>
          <div class="plan-slots">
            <span v-for="slot in free" :key="slot.start"
              >{{ clock(slot.start) }} – {{ clock(slot.end) }}</span
            >
            <small v-if="!free.length">Sin espacios libres</small>
          </div>
          <div v-for="(item, i) in busy" :key="i" class="plan-busy">
            <small>{{ clock(item.from) }} – {{ clock(item.until) }}</small
            ><span>{{ item.title }}</span>
          </div>
        </article>
        <article class="panel">
          <div class="panel-head">
            <h2>
              <ListTodo />Por planificar
              <small>{{ pending.filter((x) => x.minutes).length }}</small>
            </h2>
          </div>
          <p v-if="!pending.length && !context.blockedTasks.length">
            {{
              rows.length
                ? 'Todo el trabajo seleccionado tiene horario.'
                : 'Sin tareas disponibles para esta fecha.'
            }}
          </p>
          <div class="plan-line" v-for="row in pending" :key="row.task.id">
            <span
              ><strong>{{ row.task.title }}</strong>
              <small
                >{{ row.task.priority }} ·
                {{
                  row.minutes
                    ? format(row.minutes) + (row.task.estimate ? ' pendientes' : ' sugeridos')
                    : row.remaining
                      ? 'Reservada en otra fecha'
                      : 'Estimación cubierta'
                }}</small
              >
              <small v-if="row.minutes && row.elsewhere"
                >{{ format(row.elsewhere) }} en otras fechas</small
              >
              <small v-if="row.minutes && !row.extra" class="plan-short"
                >Sin espacio suficiente</small
              ></span
            >
            <button
              v-if="draft && row.minutes"
              class="link"
              :disabled="!row.extra"
              @click="row.extra && draft.push({ ...row.extra })"
            >
              <Plus />Agregar
            </button>
          </div>
          <div class="plan-line" v-for="task in context.blockedTasks" :key="task.id">
            <span
              ><strong>{{ task.title }}</strong
              ><small class="plan-short"
                >Bloqueada ·
                {{
                  task.dependency && !store.index.get(task.dependency)?.done
                    ? 'Espera a ' + (store.index.get(task.dependency)?.title || 'otra tarea')
                    : task.blocker || 'Requiere revisión'
                }}</small
              ></span
            >
          </div>
          <RouterLink to="/tareas" class="link">Ver tareas</RouterLink>
        </article>
      </div>
    </div>
  </div>
</template>
