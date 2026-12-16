<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import {
  ArrowUp,
  ArrowRight,
  ArrowLeft,
  Inbox,
  Sparkles,
  Check,
  CalendarDays,
  ListTodo,
} from 'lucide-vue-next';
import { useDaily } from '../stores/daily';
import { captureEntry, parseCapture } from '../capture';
import { entry } from '../model';
import { validDate } from '../dayPlanner';
import { overlap } from '../planning';

const props = defineProps<{ sheet?: boolean }>();
const emit = defineEmits<{ saved: [] }>();
const text = defineModel<string>({ required: true });
const smart = defineModel<boolean>('smart', { default: false });
const busy = ref(false);
const store = useDaily();
const field = ref<HTMLInputElement | HTMLTextAreaElement>();
const preview = ref<ReturnType<typeof parseCapture>>();
const draft = computed(() => preview.value?.draft);
const message = ref('');
const heading = ref<HTMLElement>();
const meeting = computed(() => draft.value?.kind === 'Reunión');
const missing = computed(() => {
  const item = draft.value;
  if (!item) return false;
  return !!(
    (item.project && !store.projects.some((p) => p.id === item.project)) ||
    (item.person && !store.people.some((p) => p.id === item.person))
  );
});
const invalid = computed(() => {
  const item = draft.value;
  return (
    !item ||
    missing.value ||
    !item.title.trim() ||
    item.title.length > 150 ||
    !validDate(item.date) ||
    (meeting.value && !item.time)
  );
});
const conflicts = computed(() => {
  if (!draft.value || !meeting.value || !draft.value.time || !draft.value.date) return [];
  const item = captureEntry(draft.value);
  return store.current.filter((x) => overlap(item, x));
});
const past = computed(() => {
  const x = draft.value;
  return x?.time && Date.parse(x.date + 'T' + x.time) < store.now;
});

function focus() {
  field.value?.focus();
}
defineExpose({ focus, busy });
async function selectMode(value: boolean) {
  if (busy.value) return;
  smart.value = value;
  preview.value = undefined;
  message.value = '';
  await nextTick();
  focus();
}
async function submit() {
  if (busy.value || !text.value.trim()) return;
  message.value = '';
  if (smart.value && !draft.value) {
    preview.value = parseCapture(text.value, store.today, store.current);
    await nextTick();
    heading.value?.focus();
    return;
  }
  if (draft.value && invalid.value) return;
  const record = draft.value
    ? captureEntry(draft.value)
    : { ...entry('Nota', text.value.trim()), inbox: true };
  busy.value = true;
  const saved = await store.persist(
    record,
    draft.value
      ? meeting.value
        ? 'Reunión creada'
        : 'Tarea creada'
      : 'Idea guardada en la bandeja'
  );
  busy.value = false;
  if (!saved) {
    message.value = store.failure;
    return;
  }
  text.value = '';
  preview.value = undefined;
  emit('saved');
  if (!props.sheet) {
    await nextTick();
    focus();
  }
}
</script>

<template>
  <div class="capture-area">
    <template v-if="!draft">
      <div role="group" aria-label="Modo de captura" class="view-switch capture-switch">
        <button type="button" :aria-pressed="!smart" :disabled="busy" @click="selectMode(false)">
          <Inbox />Idea
        </button>
        <button type="button" :aria-pressed="smart" :disabled="busy" @click="selectMode(true)">
          <Sparkles />Captura inteligente
        </button>
      </div>
      <form
        v-if="!smart"
        class="capture"
        :data-walk="sheet ? undefined : 'inbox'"
        @submit.prevent="submit"
      >
        <input
          ref="field"
          v-model="text"
          :placeholder="sheet ? '¿Qué quieres recordar?' : 'Algo para revisar después…'"
          :aria-label="sheet ? 'Idea rápida' : 'Nueva idea'"
          required
          maxlength="150"
          :disabled="busy"
        />
        <button
          class="primary"
          :aria-label="sheet ? 'Enviar a la bandeja' : 'Guardar idea'"
          :disabled="busy || !text.trim()"
        >
          <ArrowUp /><template v-if="!sheet">Guardar</template>
        </button>
      </form>
      <form
        v-else
        class="capture-phrase"
        :data-walk="sheet ? undefined : 'inbox'"
        @submit.prevent="submit"
      >
        <label
          >Describe una tarea o reunión
          <textarea
            ref="field"
            v-model="text"
            rows="3"
            aria-label="Frase de captura"
            maxlength="150"
            required
            placeholder="Revisar arquitectura mañana a las 10 con @Laura #Portal prioridad alta"
            @keydown.enter.exact.prevent="!$event.isComposing && submit()"
          />
        </label>
        <small>Usa @ para personas y # para proyectos. Empieza con «Reunión» para agendarla.</small>
        <button type="submit" class="primary" :disabled="!text.trim()">
          Vista previa <ArrowRight />
        </button>
      </form>
      <small v-if="!smart"
        >La idea se guarda tal como la escribas. Para asignar una fecha o una persona, elige Captura
        inteligente.</small
      >
    </template>
    <form
      v-else
      class="capture-preview"
      aria-label="Vista previa de captura"
      @submit.prevent="submit"
    >
      <div class="capture-original">
        <h3 tabindex="-1" ref="heading">Vista previa</h3>
        <p>{{ text }}</p>
        <button class="link" type="button" :disabled="busy" @click="selectMode(true)">
          <ArrowLeft />Editar frase
        </button>
      </div>
      <div v-if="preview?.notes.length" role="status" class="capture-hint">
        <p v-for="(note, i) in preview.notes" :key="i">{{ note }}</p>
      </div>
      <fieldset :disabled="busy">
        <div class="view-switch capture-switch" role="group" aria-label="Crear como">
          <button type="button" :aria-pressed="!meeting" @click="draft.kind = 'Tarea'">
            <ListTodo />Tarea
          </button>
          <button type="button" :aria-pressed="meeting" @click="draft.kind = 'Reunión'">
            <CalendarDays />Reunión
          </button>
        </div>
        <label
          >Título<input
            aria-label="Título de captura"
            v-model="draft.title"
            maxlength="150"
            required
        /></label>
        <div class="capture-fields">
          <label
            >{{ meeting ? 'Fecha' : 'Vencimiento'
            }}<input type="date" aria-label="Fecha de captura" required v-model="draft.date"
          /></label>
          <label
            >{{ meeting ? 'Hora de inicio' : 'Recordatorio opcional'
            }}<input
              type="time"
              aria-label="Hora de captura"
              :required="meeting"
              v-model="draft.time"
          /></label>
          <label
            >Proyecto<select aria-label="Proyecto de captura" v-model="draft.project">
              <option value="">Sin proyecto</option>
              <option v-for="project in store.projects" :key="project.id" :value="project.id">
                {{ project.title }}
              </option>
            </select></label
          >
          <label
            >Persona<select aria-label="Persona de captura" v-model="draft.person">
              <option value="">Sin asignar</option>
              <option v-for="person in store.people" :key="person.id" :value="person.id">
                {{ person.title }}
              </option>
            </select></label
          >
          <label v-if="!meeting"
            >Prioridad<select aria-label="Prioridad de captura" v-model="draft.priority">
              <option>Alta</option>
              <option>Media</option>
              <option>Baja</option>
            </select></label
          >
        </div>
        <small v-if="meeting">Duración de 30 minutos. La prioridad solo se aplica a tareas.</small>
        <small v-else
          >La hora crea un recordatorio en Daily el día del vencimiento. Déjala vacía si no
          necesitas aviso.</small
        >
        <p v-if="missing" role="alert">
          El proyecto o la persona ya no está disponible. Elige otra opción.
        </p>
        <p v-if="past" class="capture-hint" role="status">
          La hora elegida ya pasó. Revisa la fecha antes de guardar.
        </p>
        <p v-if="conflicts.length" class="capture-hint" role="status">
          Coincide con {{ conflicts.map((x) => x.title + ' · ' + x.time).join(', ') }}.
        </p>
        <div class="actions">
          <button type="submit" :disabled="invalid || busy" class="primary">
            <Check />{{ busy ? 'Guardando…' : meeting ? 'Crear reunión' : 'Crear tarea' }}
          </button>
        </div>
      </fieldset>
    </form>
    <p v-if="message" role="alert">{{ message }}</p>
  </div>
</template>
