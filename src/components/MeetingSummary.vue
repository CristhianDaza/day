<script setup lang="ts">
import HelpButton from '../help/HelpButton.vue';
import { computed, ref, watch } from 'vue';
import { useDaily } from '../stores/daily';
import { oneOnOne } from '../workflow';
import { demo } from '../services/records';
import { callService, type Summary } from '../services/connectors';
const store = useDaily(),
  selected = ref(''),
  notes = ref(''),
  approved = ref(false),
  busy = ref(false),
  error = ref(''),
  result = ref<Summary>(),
  actions = ref<string[]>([]);
const meetings = computed(() =>
  store.current
    .filter(
      (x) =>
        x.kind === 'Reunión' && !oneOnOne(x) && !x.excludeDaily && x.meetingState !== 'Cancelada'
    )
    .sort((a, b) => b.date.localeCompare(a.date))
);
const meeting = computed(() => meetings.value.find((x) => x.id === selected.value));
let version = 0;
watch(selected, () => {
  notes.value = meeting.value?.details ?? '';
  version = meeting.value?.updated ?? 0;
  approved.value = false;
  result.value = undefined;
  error.value = '';
});
watch(notes, () => {
  approved.value = false;
  result.value = undefined;
});
async function summarize() {
  if (
    demo ||
    busy.value ||
    !approved.value ||
    !meeting.value ||
    notes.value.length > 16000 ||
    !notes.value.trim()
  )
    return;
  busy.value = true;
  error.value = '';
  result.value = undefined;
  try {
    const answer = await callService<Summary>({ action: 'summary', notes: notes.value });
    actions.value = [];
    result.value = answer;
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
    approved.value = false;
  }
}
function review() {
  const item = meeting.value;
  if (!item || !result.value) return;
  if (item.updated !== version) {
    error.value = 'Esta reunión cambió. Vuelve a seleccionarla para revisar la última versión.';
    return;
  }
  const agreements = [...(item.agreements ?? [])];
  for (const title of new Set(actions.value))
    if (!agreements.some((a) => a.title === title))
      agreements.push({ id: crypto.randomUUID(), title, done: false });
  const details = [item.details.trimEnd(), 'Resumen', result.value.summary.trim()]
    .filter(Boolean)
    .join('\n\n');
  if (details.length > 100000) {
    error.value = 'Reduce el texto antes de guardar.';
    return;
  }
  store.edit({ ...item, details, agreements }, true);
}
</script>
<template>
  <article class="panel feature-panel connector">
    <h2>
      Resumen y acuerdos <HelpButton topic="ia" label="Ayuda sobre resumen y acuerdos" center />
    </h2>
    <p>
      Solo se envía a OpenAI el texto que revises abajo. Retira los datos sensibles. Las reuniones
      1:1 y las excluidas de Mi Daily quedan fuera.
    </p>
    <form @submit.prevent="summarize">
      <fieldset :disabled="busy">
        <label
          >Reunión<select v-model="selected">
            <option value="">Selecciona una reunión</option>
            <option v-for="x in meetings" :key="x.id" :value="x.id">
              {{ x.date }} · {{ x.title }}
            </option>
          </select></label
        >
        <template v-if="meeting">
          <label
            >Texto que se enviará · {{ notes.length }} / 16000<textarea
              required
              rows="7"
              v-model="notes"
              maxlength="16000"
            />
          </label>
          <label class="check"
            ><input type="checkbox" v-model="approved" :disabled="demo" />Autorizo el envío de este
            texto y el consumo de la API.</label
          >
          <button
            class="primary"
            :disabled="demo || !approved || !notes.trim() || notes.length > 16000"
          >
            {{ busy ? 'Generando…' : 'Generar resumen' }}
          </button>
        </template>
      </fieldset>
    </form>
    <p v-if="error" role="alert">{{ error }}</p>
    <form v-if="result && meeting" @submit.prevent="review">
      <label>Resumen editable<textarea rows="5" required v-model="result.summary" /></label>
      <h3>Elige los acuerdos que quieres agregar</h3>
      <label class="check" v-for="a in new Set(result.actions)" :key="a"
        ><input type="checkbox" v-model="actions" :value="a" />{{ a }}</label
      >
      <small>Podrás revisar la reunión antes de guardarla. Se conserva el texto original.</small>
      <button class="secondary">Revisar en la reunión</button>
    </form>
  </article>
</template>
