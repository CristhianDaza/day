<script setup lang="ts">
import { computed, ref } from 'vue';
import { CalendarClock, Pencil, TriangleAlert } from 'lucide-vue-next';
import { useDaily } from '../stores/daily';
import type { Entry } from '../model';
import { teamCapacity, loadLabel, minutesLabel, shortDate } from '../teamCapacity';
import HelpButton from '../help/HelpButton.vue';
import TaskAssignment from './TaskAssignment.vue';

const props = defineProps<{ people: Entry[]; project?: string; profile?: boolean }>();
const store = useDaily();
const period = ref(7);
const assignment = ref<InstanceType<typeof TaskAssignment>>();
const report = computed(() =>
  teamCapacity(
    store.items,
    props.profile ? props.people : store.people,
    store.index,
    store.now,
    period.value
  )
);
const rows = computed(() => {
  const ids = new Set(props.people.map((p) => p.id));
  return report.value.rows.filter((row) => ids.has(row.person.id));
});
const tasks = computed(() =>
  report.value.tasks.filter((x) => !props.project || x.project === props.project)
);
const overloaded = computed(() => rows.value.filter((x) => x.shortfall).length);
const unassigned = computed(
  () => tasks.value.filter((t) => !store.people.some((p) => p.id === t.person)).length
);
const first = computed(() => shortDate(report.value.dates[0]));
const last = computed(() => shortDate(report.value.dates[period.value - 1]));
</script>
<template>
  <article class="panel feature-panel capacity-panel">
    <div class="panel-head">
      <h2>
        <CalendarClock />{{ profile ? 'Disponibilidad' : 'Capacidad del equipo'
        }}<HelpButton topic="capacidad" label="Cómo se calcula la capacidad" />
      </h2>
      <div class="quick">
        <small>{{ first }}{{ period === 1 ? '' : ' – ' + last }}</small>
        <select aria-label="Periodo de capacidad" v-model.number="period">
          <option :value="1">Hoy</option>
          <option :value="7">7 días</option>
          <option :value="14">14 días</option>
        </select>
      </div>
    </div>
    <p v-if="profile && people[0]">
      {{ people[0].availability ? 'Jornada personalizada' : 'Jornada de referencia' }} ·
      {{ people[0].availability?.schedule.start ?? '08:00' }} –
      {{ people[0].availability?.schedule.end ?? '17:00' }}. Ajusta días, descansos y ausencias en
      Editar perfil.
    </p>
    <p v-else>
      Trabajo pendiente hasta el {{ last }}, incluidas las vencidas. La capacidad descuenta
      descansos, ausencias y reuniones.
      {{ project ? 'La carga incluye todos los proyectos de cada integrante.' : '' }}
    </p>
    <div v-if="!profile" class="capacity-metrics" aria-live="polite">
      <div :class="{ excess: overloaded }">
        <strong>{{ overloaded }}</strong><span>Con sobrecarga</span>
      </div>
      <div>
        <strong>{{ unassigned }}</strong><span>Sin responsable</span>
      </div>
      <div>
        <strong>{{ tasks.filter((t) => !t.estimate).length }}</strong><span>Sin estimar</span>
      </div>
    </div>
    <p v-if="!rows.length">No hay perfiles activos en esta selección.</p>
    <details v-for="r in rows" :key="r.person.id" class="capacity-person" :open="profile">
      <summary>
        <span class="capacity-name"
          ><strong>{{ r.person.title }}</strong
          ><small
            >{{ r.person.availability ? 'Jornada propia' : 'Referencia'
            }}{{ r.days[0].reason ? ' · Hoy · ' + r.days[0].reason : '' }}</small
          ></span
        >
        <span class="capacity-bar">
          <small
            >{{ minutesLabel(r.demand) }} de {{ minutesLabel(r.capacity) }} · {{ r.unknown }} sin
            estimar</small
          >
          <progress
            :class="{ over: r.shortfall }"
            :aria-label="'Trabajo estimado de ' + r.person.title"
            :max="Math.max(1, r.capacity)"
            :value="Math.min(r.demand, Math.max(1, r.capacity))"
          />
        </span>
        <span
          class="capacity-badge"
          :class="{
            excess: r.shortfall,
            uncertain: !r.shortfall && (!r.capacity || r.unknown || !r.margin),
          }"
        >
          <TriangleAlert v-if="r.shortfall" />{{ loadLabel(r) }}
        </span>
      </summary>
      <p v-if="r.shortfall" class="late">
        El primer déficit aparece el {{ shortDate(r.firstMiss) }}. Revisa las fechas de inicio, los
        vencimientos y la distribución del trabajo.
      </p>
      <div
        v-for="gap in r.gaps.filter((g) => !project || g.task.project === project)"
        :key="gap.task.id"
        class="capacity-gap"
      >
        <button class="gap-task" @click="store.edit(gap.task)">
          <strong>{{ gap.task.title }}</strong>
          <small>{{ shortDate(gap.task.date) }} · Sin cubrir {{ minutesLabel(gap.missing) }}</small>
        </button>
        <button
          v-if="!profile && report.rows.length > 1"
          class="link"
          @click="assignment?.compare(gap.task.id)"
        >
          Reasignar
        </button>
      </div>
      <small v-if="project && r.gaps.some((g) => g.task.project !== project)"
        >Parte de la sobrecarga corresponde a otros proyectos. Selecciona Todos los proyectos para
        ver el detalle.</small
      >
      <div class="capacity-days">
        <div v-for="slot in r.slots" :key="slot.date">
          <strong>{{ shortDate(slot.date) }}</strong>
          <small v-if="slot.reason">{{ slot.reason }}</small>
          <template v-else>
            <small>{{ minutesLabel(slot.minutes) }} disponibles</small>
            <small>{{ minutesLabel(slot.used) }} de carga</small>
          </template>
        </div>
      </div>
      <div class="view-line">
        <small>{{ r.assigned.length }} pendientes · {{ r.blocked }} con bloqueo</small>
        <button class="link" @click="store.edit(r.person)"><Pencil />Editar disponibilidad</button>
      </div>
    </details>
    <small v-if="rows.length"
      >La carga incluye bloqueos y descuenta el tiempo registrado. Las tareas sin estimar quedan
      fuera de las horas. Las barras comparan el total del periodo, las alertas revisan cada
      vencimiento.</small
    >
    <TaskAssignment
      ref="assignment"
      v-if="!profile && tasks.length && report.rows.length"
      :tasks="tasks"
      :rows="report.rows"
      :key="(project || '') + '-' + period"
    />
  </article>
</template>
