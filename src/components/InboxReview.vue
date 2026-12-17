<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue';
import { ArrowLeft, ArrowRight, Check, ChevronDown, X } from 'lucide-vue-next';
import { useDaily } from '../stores/daily';
import { commitRecords, demo } from '../services/records';
import { VersionConflict } from '../services/sync';
import { day, type Entry } from '../model';
import {
  assignIdeas,
  ideaMutations,
  prepareIdea,
  reviewIdeas,
  scheduledIdea,
  type BulkFields,
  type Destination,
} from '../inbox';

const props = defineProps<{ ideas: Entry[] }>();
const emit = defineEmits<{ close: []; saved: [] }>();
const store = useDaily();
const dialog = ref<HTMLDialogElement>();
const heading = ref<HTMLElement>();
const confirming = ref(false);
const busy = ref(false);
const message = ref('');
const destinations: Destination[] = ['Tarea', 'Reunión', 'Nota', 'Bandeja'];
const links = computed(() => [
  { key: 'project' as const, label: 'Proyecto', empty: 'Sin proyecto', options: store.projects },
  { key: 'person' as const, label: 'Responsable', empty: 'Sin asignar', options: store.people },
]);
const plans = ref(props.ideas.map((x) => prepareIdea(x, store.current, store.today)));
const expanded = ref(new Set(props.ideas.length === 1 ? [props.ideas[0].id] : []));
const reviews = computed(() => reviewIdeas(plans.value, store.index, store.now));
const rows = computed(() => {
  const byId = new Map(reviews.value.map((r) => [r.record.id, r]));
  return plans.value
    .map((plan) => ({ plan, review: byId.get(plan.source.id) }))
    .filter((row) => !confirming.value || row.review?.changed);
});
const count = computed(() => reviews.value.filter((r) => r.changed).length);
const errors = computed(() => reviews.value.filter((r) => r.error).length);
const defaults = (): BulkFields => ({ project: null, person: null, date: '', destination: null });
const bulk = ref(defaults());
const unapplied = computed(() => {
  const { project, person, date, destination } = bulk.value;
  return project !== null || person !== null || !!date || !!destination;
});
const blocked = computed(() => !!errors.value || !count.value || unapplied.value || busy.value);

onMounted(() => dialog.value?.showModal());
function close() {
  if (busy.value) return;
  dialog.value?.close();
  emit('close');
}
function useBulk() {
  assignIdeas(plans.value, bulk.value);
  bulk.value = defaults();
}
function toggle(id: string) {
  if (expanded.value.has(id)) expanded.value.delete(id);
  else expanded.value.add(id);
}
async function step(preview: boolean) {
  if (busy.value || (preview && blocked.value)) return;
  confirming.value = preview;
  message.value = '';
  await nextTick();
  heading.value?.focus();
  if (dialog.value) dialog.value.scrollTop = 0;
}
function originalLinks(record: Entry) {
  return links.value
    .map((link) => record[link.key] && store.index.get(record[link.key])?.title)
    .filter(Boolean)
    .join(' · ');
}
function summary(record: Entry) {
  const info = [record.inbox ? 'Bandeja' : record.kind];
  if (record.date) info.push(record.date);
  if (record.kind === 'Reunión') info.push(record.time || 'Falta la hora', '30 min');
  if (record.kind === 'Tarea') {
    info.push('Prioridad ' + record.priority.toLowerCase());
    if (record.reminder) info.push('Aviso ' + record.reminder.slice(11));
  }
  for (const link of links.value) {
    const id = record[link.key];
    info.push(id ? (store.index.get(id)?.title ?? 'Vínculo perdido') : link.empty);
  }
  return info.join(' · ');
}
async function save() {
  if (!confirming.value || blocked.value) return;
  message.value = '';
  const pending: string[] = [];
  busy.value = true;
  try {
    const changes = ideaMutations(reviews.value);
    for (const { record } of changes) {
      if (store.pending.has(record.id)) {
        message.value = 'Hay una idea guardándose. Espera un momento.';
        return;
      }
      pending.push(record.id);
      store.pending.add(record.id);
    }
    await commitRecords(changes, 'bandeja');
    store.notify(changes.length === 1 ? 'Idea organizada' : changes.length + ' ideas organizadas');
    dialog.value?.close();
    emit('saved');
  } catch (error) {
    message.value =
      error instanceof VersionConflict
        ? 'Una idea cambió en otro dispositivo. Vuelve a abrir la selección para revisar la versión actual.'
        : error instanceof Error && error.name === 'Error'
          ? error.message
          : 'No se pudo guardar la selección. Revisa la conexión e inténtalo de nuevo.';
  } finally {
    for (const id of pending) store.pending.delete(id);
    busy.value = false;
  }
}
</script>

<template>
  <dialog
    ref="dialog"
    class="editor wide inbox-review"
    aria-labelledby="ideas-heading"
    @cancel.prevent="close"
  >
    <form class="dialog-body" @submit.prevent>
      <div class="panel-head">
        <h2 ref="heading" tabindex="-1" id="ideas-heading">
          {{ confirming ? 'Confirmar cambios' : 'Organizar ideas' }}
        </h2>
        <button
          type="button"
          class="icon"
          aria-label="Cerrar revisión"
          :disabled="busy"
          @click="close"
        >
          <X />
        </button>
      </div>
      <small v-if="confirming">
        Comprueba el resultado de cada idea. Se conservarán los detalles y los favoritos.
        <template v-if="plans.length > count"
          >Sin cambios en {{ plans.length - count }} de {{ plans.length }} ideas.</template
        >
        <template v-if="!demo">
          Necesitas conexión y los datos sincronizados para confirmar.</template
        >
      </small>
      <template v-else>
        <small
          >Abre cada propuesta para ajustarla. Las fechas relativas usan la última edición de la
          idea. Si falta la fecha, se sugiere hoy.</small
        >
        <div v-if="plans.length > 1" class="idea-bulk">
          <h3>Ajustes para las ideas marcadas</h3>
          <div class="idea-fields">
            <label
              >Destino
              <select v-model="bulk.destination">
                <option :value="null">Conservar propuesta</option>
                <option v-for="kind in destinations" :key="kind">{{ kind }}</option>
              </select>
            </label>
            <label v-for="link in links" :key="link.key"
              >{{ link.label }}
              <select v-model="bulk[link.key]">
                <option :value="null">Conservar propuesta</option>
                <option value="">{{ link.empty }}</option>
                <option v-for="item in link.options" :key="item.id" :value="item.id">
                  {{ item.title }}
                </option>
              </select>
            </label>
            <label>Fecha de tareas y reuniones<input type="date" v-model="bulk.date" /></label>
          </div>
          <div class="quick">
            <button type="button" v-if="unapplied" class="link" @click="bulk = defaults()">
              Descartar ajustes
            </button>
            <button
              type="button"
              class="secondary"
              :disabled="!unapplied || !reviews.length"
              @click="useBulk"
            >
              Actualizar propuestas
            </button>
          </div>
        </div>
      </template>
      <section class="idea-card" v-for="{ plan, review } in rows" :key="plan.source.id">
        <div class="idea-original">
          <label v-if="!confirming" class="idea-choice">
            <input
              type="checkbox"
              v-model="plan.included"
              :aria-label="'Incluir ' + plan.source.title"
            />
            <span
              >{{ plan.source.title
              }}<small>Última edición · {{ day(0, plan.source.updated) }}</small
              ><small v-if="plan.source.project || plan.source.person">{{
                originalLinks(plan.source)
              }}</small></span
            >
          </label>
          <small v-else
            >Idea original · {{ plan.source.title
            }}<template v-if="plan.source.project || plan.source.person">
              · {{ originalLinks(plan.source) }}</template
            ></small
          >
          <button
            v-if="review && !confirming"
            type="button"
            class="link"
            :aria-expanded="expanded.has(plan.source.id)"
            @click="toggle(plan.source.id)"
          >
            {{ expanded.has(plan.source.id) ? 'Contraer' : 'Ajustar' }} <ChevronDown />
          </button>
        </div>
        <template v-if="review">
          <div class="idea-result">
            <ArrowRight />
            <div>
              <strong>{{ review.record.title || 'Sin título' }}</strong>
              <small>{{
                review.changed ? summary(review.record) : 'Sin cambios en Bandeja'
              }}</small>
            </div>
          </div>
          <div v-if="!confirming && expanded.has(plan.source.id)" class="idea-fields">
            <label
              >Destino
              <select v-model="plan.destination">
                <option v-for="kind in destinations" :key="kind">{{ kind }}</option>
              </select>
            </label>
            <template v-if="scheduledIdea(plan)">
              <label>Título<input v-model="plan.draft.title" maxlength="150" required /></label>
              <label
                >{{ plan.destination === 'Tarea' ? 'Vencimiento' : 'Fecha'
                }}<input type="date" v-model="plan.draft.date" required
              /></label>
              <label
                >{{ plan.destination === 'Tarea' ? 'Recordatorio opcional' : 'Hora de inicio'
                }}<input
                  type="time"
                  v-model="plan.draft.time"
                  :required="plan.destination === 'Reunión'"
              /></label>
            </template>
            <small v-else>Se conserva el título original de la idea.</small>
            <label v-for="link in links" :key="link.key"
              >{{ link.label }}
              <select v-model="plan.draft[link.key]">
                <option value="">{{ link.empty }}</option>
                <option v-for="item in link.options" :key="item.id" :value="item.id">
                  {{ item.title }}
                </option>
              </select>
            </label>
            <label v-if="plan.destination === 'Tarea'"
              >Prioridad
              <select v-model="plan.draft.priority">
                <option>Alta</option>
                <option>Media</option>
                <option>Baja</option>
              </select>
            </label>
          </div>
          <div
            class="capture-hint"
            v-if="review.warnings.length || (plan.notes.length && !confirming)"
          >
            <template v-if="!confirming"
              ><p v-for="note in plan.notes" :key="note">{{ note }}</p></template
            >
            <p v-for="warning in review.warnings" :key="warning">{{ warning }}</p>
          </div>
          <strong v-if="review.error" class="idea-error" role="alert">{{ review.error }}</strong>
        </template>
        <small v-else>Excluida de los cambios</small>
      </section>
      <div class="idea-footer">
        <small v-if="message" role="alert" class="idea-error">{{ message }}</small>
        <small v-else-if="!busy" role="status">{{
          unapplied
            ? 'Actualiza las propuestas o descarta los ajustes.'
            : errors
              ? 'Ideas por corregir o excluir · ' + errors
              : !count
                ? 'No hay cambios seleccionados.'
                : ''
        }}</small>
        <div class="actions">
          <button
            type="button"
            class="link"
            :disabled="busy"
            @click="confirming ? step(false) : close()"
          >
            <ArrowLeft v-if="confirming" />{{ confirming ? 'Volver' : 'Cancelar' }}
          </button>
          <button
            v-if="!confirming"
            type="button"
            class="primary"
            :disabled="blocked"
            @click="step(true)"
          >
            Vista previa ({{ count }})<ArrowRight />
          </button>
          <button v-else type="button" class="primary" :disabled="blocked" @click="save">
            <Check />{{ busy ? 'Guardando…' : 'Aplicar cambios (' + count + ')' }}
          </button>
        </div>
      </div>
    </form>
  </dialog>
</template>
