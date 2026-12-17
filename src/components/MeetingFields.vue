<script setup lang="ts">
import EditorOptions from './EditorOptions.vue';
import HelpButton from '../help/HelpButton.vue';
import { overlap, repeatMeetings } from '../planning';
import { computed } from 'vue';
import { Plus, X, ArrowRight, ClipboardList } from 'lucide-vue-next';
import { templateNames, templates, type Entry, type Step, type Template } from '../model';
import { useDaily } from '../stores/daily';
const item = defineModel<Entry>({ required: true });
defineProps<{ existing: boolean }>();
defineEmits<{ convert: [step: Step]; open: [item: Entry] }>();
const store = useDaily();
const tasks = computed(
  () =>
    new Map(
      store.items
        .filter((x) => x.meetingId === item.value.id && x.agreementId)
        .map((x) => [x.agreementId, x])
    )
);
const conflicts = computed(() => {
  if (!item.value.date || !item.value.time) return [];
  const events = [item.value];
  if (
    item.value.repeatMeeting &&
    Number.isInteger(item.value.repeatCount) &&
    Number(item.value.repeatCount) >= 2 &&
    Number(item.value.repeatCount) <= 12
  )
    events.push(...repeatMeetings(item.value));
  return store.current.filter((x) => events.some((event) => overlap(event, x)));
});
function apply() {
  const name = item.value.template;
  if (!name) return;
  const text = templates[name].join('\n\n');
  if (!item.value.details.includes(text))
    item.value.details = [item.value.details.trim(), text].filter(Boolean).join('\n\n') + '\n';
  if (!item.value.title) item.value.title = name;
}
function add() {
  item.value.agreements = [
    ...(item.value.agreements ?? []),
    { id: crypto.randomUUID(), title: '', done: false },
  ];
}
</script>
<template>
  <div class="pair">
    <label
      >Duración en minutos<input
        type="number"
        min="1"
        max="1440"
        placeholder="30"
        v-model.number="item.duration"
    /></label>
    <label v-if="!existing"
      >Repetición<select
        aria-label="Repetición de la reunión"
        :value="item.repeatMeeting ?? ''"
        @change="
          item.repeatMeeting = ($event.target as HTMLSelectElement).value as Entry['repeatMeeting']
        "
      >
        <option value="">No repetir</option>
        <option>Diaria</option>
        <option>Semanal</option>
        <option>Mensual</option>
      </select></label
    >
    <label v-if="!existing && item.repeatMeeting"
      >Total de sesiones<input
        type="number"
        min="2"
        max="12"
        required
        v-model.number="item.repeatCount"
    /></label>
  </div>
  <small v-if="item.repeatMeeting || item.seriesId"
    >Cada sesión se edita por separado. Los acuerdos y las notas se guardan en la sesión
    original.</small
  >
  <div v-if="conflicts.length" class="conflicts" role="status">
    Coincide con {{ conflicts.map((x) => x.title + ' · ' + x.date + ' ' + x.time).join(', ') }}.
  </div>
  <EditorOptions
    :key="item.id"
    label="Plantilla y acuerdos"
    :populated="!!(item.template || item.agreements?.length)"
  >
    <div class="template-line">
      <label
        >Plantilla<select
          :value="item.template ?? ''"
          @change="item.template = ($event.target as HTMLSelectElement).value as Entry['template']"
        >
          <option value="">Sin plantilla</option>
          <option v-for="key in templateNames" :key="key">{{ key }}</option>
        </select></label
      >
      <button type="button" class="secondary" :disabled="!item.template" @click="apply">
        <ClipboardList />Añadir guía
      </button>
    </div>
    <small v-if="item.template === '1:1'"
      >Esta reunión y sus tareas vinculadas se excluyen del resumen diario.</small
    >
    <div class="extra">
      <strong>Acuerdos</strong>
      <HelpButton topic="acuerdos" label="Cómo convertir acuerdos en tareas" inline />
      <div class="step" v-for="(step, i) in item.agreements" :key="step.id">
        <input
          v-model.trim="step.title"
          required
          pattern=".*\S.*"
          :aria-label="'Acuerdo ' + (i + 1)"
          maxlength="150"
          placeholder="Escribe el compromiso"
        />
        <button
          v-if="tasks.has(step.id)"
          type="button"
          class="link"
          :disabled="!!tasks.get(step.id)?.deletedAt || tasks.get(step.id)?.archived"
          @click="$emit('open', tasks.get(step.id)!)"
        >
          {{
            tasks.get(step.id)?.deletedAt
              ? 'En papelera'
              : tasks.get(step.id)?.archived
                ? 'Archivada'
                : tasks.get(step.id)?.done
                  ? 'Completada'
                  : 'Ver tarea'
          }}
          <ArrowRight />
        </button>
        <template v-else>
          <button
            type="button"
            class="link"
            :disabled="!step.title"
            @click="$emit('convert', step)"
          >
            {{
              existing && store.index.get(item.id)?.agreements?.some((x) => x.id === step.id)
                ? 'Crear tarea'
                : 'Guardar y crear tarea'
            }}
          </button>
          <button
            type="button"
            class="icon"
            aria-label="Quitar acuerdo"
            @click="item.agreements?.splice(i, 1)"
          >
            <X />
          </button>
        </template>
      </div>
      <button class="link" type="button" @click="add"><Plus />Agregar acuerdo</button>
      <small
        v-if="
          item.agreements?.some(
            (s) => !store.index.get(item.id)?.agreements?.some((x) => x.id === s.id)
          )
        "
        >Al crear la tarea también se guardarán los cambios de la reunión.</small
      >
    </div>
  </EditorOptions>
</template>
