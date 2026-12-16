<script setup lang="ts">
import EditorOptions from './EditorOptions.vue';
import HelpButton from '../help/HelpButton.vue';
import { computed, ref } from 'vue';
import { Plus, X, CalendarClock, Link2 } from 'lucide-vue-next';
import { taskStates, taskState, setTaskState, pending, type TaskState, type Entry } from '../model';
import { durationText, totalTime, logTime } from '../productivity';
import { useDaily } from '../stores/daily';
import { shiftTask, dateAfter, oneOnOne } from '../workflow';
const task = defineModel<Entry>({ required: true });
defineEmits<{ open: [item: Entry]; focus: [] }>();
const manual = ref<number | ''>('');
function addTime() {
  if (
    typeof manual.value !== 'number' ||
    !Number.isInteger(manual.value) ||
    manual.value < 1 ||
    manual.value > 1440
  )
    return;
  task.value = logTime(task.value, {
    id: crypto.randomUUID(),
    mode: 'Manual',
    seconds: manual.value * 60,
    at: Date.now(),
  });
  manual.value = '';
}
defineExpose({ addTime, manual });
const store = useDaily();
const state = computed({
  get: () => taskState(task.value),
  set: (v: TaskState) => {
    task.value = setTaskState(task.value, v);
  },
});
const tasks = computed(() =>
  store.items.filter(
    (x) =>
      x.kind === 'Tarea' &&
      x.id !== task.value.id &&
      ((!x.deletedAt && !x.archived) || x.id === task.value.dependency)
  )
);
const meeting = computed(() => store.index.get(task.value.meetingId ?? ''));
const dependency = computed(() => store.index.get(task.value.dependency ?? ''));
const tagText = ref(task.value.tags?.join(', ') ?? '');
function updateTags(event: Event) {
  tagText.value = (event.target as HTMLInputElement).value;
  task.value.tags = [
    ...new Set(
      tagText.value
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    ),
  ];
}
function add() {
  task.value.steps = [
    ...(task.value.steps ?? []),
    { id: crypto.randomUUID(), title: '', done: false },
  ];
}
function postpone(days: number) {
  const date = dateAfter(store.today, days);
  task.value = task.value.date ? shiftTask(task.value, date) : { ...task.value, date };
}
</script>
<template>
  <a
    v-if="task.github"
    class="link"
    :href="
      'https://github.com/' +
      task.github.repo +
      '/' +
      (task.github.type === 'PR' ? 'pull' : 'issues') +
      '/' +
      task.github.number
    "
    target="_blank"
    rel="noopener noreferrer"
    >GitHub · {{ task.github.repo }} #{{ task.github.number }}</a
  >
  <div class="pair">
    <label
      >Estado de la tarea<select v-model="state" aria-label="Estado de la tarea">
        <option v-for="s in taskStates" :key="s">{{ s }}</option>
      </select></label
    >
    <label
      >Etiquetas<input
        :value="tagText"
        placeholder="Frontend, sprint, revisión"
        maxlength="180"
        @input="updateTags"
    /></label>
  </div>
  <label v-if="state === 'Bloqueada'"
    >Motivo del bloqueo<input
      v-model="task.blocker"
      maxlength="300"
      placeholder="¿Qué necesitas para continuar?"
  /></label>
  <button
    v-if="meeting"
    class="link origin"
    type="button"
    :disabled="!!meeting.deletedAt || meeting.archived"
    @click="$emit('open', meeting)"
  >
    <Link2 />{{ meeting.title }}
  </button>
  <EditorOptions
    label="Subtareas, planificación y seguimiento"
    :populated="
      !!(
        task.steps?.length ||
        task.dependency ||
        task.start ||
        task.estimate ||
        task.recurrence ||
        task.reminder ||
        task.tracking ||
        task.excludeDaily ||
        task.logs?.length
      )
    "
  >
    <details class="extra" :open="!!task.steps?.length">
      <summary>
        Subtareas
        <small v-if="task.steps?.length"
          >{{ task.steps.filter((s) => s.done).length }} de {{ task.steps.length }}</small
        >
      </summary>
      <div class="step" v-for="(step, i) in task.steps" :key="step.id">
        <input type="checkbox" :aria-label="'Completar subtarea ' + (i + 1)" v-model="step.done" />
        <input
          v-model.trim="step.title"
          :aria-label="'Subtarea ' + (i + 1)"
          placeholder="Escribe la subtarea"
          required
          pattern=".*\S.*"
          maxlength="150"
        />
        <button
          type="button"
          class="icon"
          aria-label="Quitar subtarea"
          @click="task.steps?.splice(i, 1)"
        >
          <X />
        </button>
      </div>
      <button type="button" class="link" @click="add"><Plus />Agregar subtarea</button>
    </details>
    <details class="extra" :open="!!task.dependency">
      <summary>Planificación y dependencias</summary>
      <HelpButton inline topic="repetir" label="Cómo repetir o reprogramar" />
      <div class="fields">
        <div class="quick" v-if="pending(task)">
          <CalendarClock />Reprogramar<button type="button" @click="postpone(1)">Mañana</button
          ><button type="button" @click="postpone(7)">En 7 días</button>
        </div>
        <div class="pair">
          <label>Inicio<input type="date" v-model="task.start" :max="task.date" /></label>
          <label
            >Estimación en minutos<input
              type="number"
              v-model.number="task.estimate"
              min="1"
              max="100000"
              placeholder="30"
          /></label>
          <label
            >Repetición<select
              :value="task.recurrence ?? ''"
              @change="
                task.recurrence = ($event.target as HTMLSelectElement).value as Entry['recurrence']
              "
              :disabled="!!task.nextTask"
            >
              <option value="">Sin repetición</option>
              <option>Diaria</option>
              <option>Semanal</option>
              <option>Mensual</option>
            </select></label
          >
          <label
            >Recordatorio en Daily<input type="datetime-local" v-model="task.reminder"
          /></label>
        </div>
        <small v-if="task.recurrence">{{
          task.nextTask
            ? 'La siguiente tarea ya se creó.'
            : 'Al completarla se creará la siguiente tarea desde la fecha de vencimiento.'
        }}</small>
        <label class="member" v-if="!meeting || !oneOnOne(meeting)"
          ><input type="checkbox" v-model="task.excludeDaily" />Excluir de Mi Daily</label
        >
        <small v-else>Esta tarea se excluye de Mi Daily porque procede de una reunión 1:1.</small>
        <label
          >Depende de<select
            :value="task.dependency ?? ''"
            @change="task.dependency = ($event.target as HTMLSelectElement).value"
          >
            <option value="">Sin dependencia</option>
            <option v-for="x in tasks" :key="x.id" :value="x.id">{{ x.title }}</option>
          </select></label
        >
        <small v-if="dependency && !dependency.done"
          >Debes completar «{{ dependency.title }}» antes de cerrar esta tarea.</small
        >
      </div>
    </details>
    <details class="extra" :open="!!task.tracking">
      <summary>Riesgos y deuda técnica</summary>
      <HelpButton inline topic="riesgos" label="Cuándo usar cada clasificación" />
      <div class="fields">
        <label
          >Clasificación<select
            aria-label="Clasificación"
            :value="task.tracking ?? ''"
            @change="
              task.tracking = ($event.target as HTMLSelectElement).value as Entry['tracking']
            "
          >
            <option value="">Tarea normal</option>
            <option>Riesgo</option>
            <option>Deuda técnica</option>
          </select></label
        >
        <label v-if="task.tracking"
          >Impacto y plan de acción<textarea v-model="task.mitigation" maxlength="5000" rows="3" />
        </label>
        <small v-if="task.tracking"
          >Usa la prioridad para indicar urgencia y la fecha para la próxima revisión.</small
        >
      </div>
    </details>
    <details class="extra">
      <summary>Tiempo registrado · {{ durationText(totalTime(task)) }}</summary>
      <div class="fields">
        <div class="quick">
          <label class="grow"
            >Minutos trabajados<input
              v-model.number="manual"
              type="number"
              min="1"
              max="1440"
              placeholder="30"
              @keydown.enter.stop.prevent="addTime" /></label
          ><button type="button" class="secondary" :disabled="!manual" @click="addTime">
            Añadir minutos
          </button>
        </div>
        <small>Al guardar la tarea también se registran los minutos que escribas.</small>
        <div v-for="log in task.logs" :key="log.id">
          <small
            >{{ new Date(log.at).toLocaleString('es-CO') }} · {{ log.mode }} ·
            {{ durationText(log.seconds) }}</small
          >
        </div>
        <button
          v-if="store.index.has(task.id) && pending(task)"
          type="button"
          class="link"
          @click="$emit('focus')"
        >
          Abrir en Enfoque
        </button>
      </div>
    </details>
    <details class="extra" v-if="task.history?.length">
      <summary>Historial de cambios</summary>
      <p v-for="(event, i) in task.history" :key="i">
        <small>{{ new Date(event.at).toLocaleString('es-CO') }} · {{ event.description }}</small>
      </p>
    </details>
  </EditorOptions>
</template>
