<script setup lang="ts">
import HelpButton from '../help/HelpButton.vue';
import { defineAsyncComponent, computed, ref, onMounted, onUnmounted, nextTick, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { Archive, Trash2, X, Star, ArrowRight, LoaderCircle } from 'lucide-vue-next';
import {
  changeKind,
  entry,
  kinds,
  scheduled,
  meetingState,
  meetingStates,
  setMeetingState,
  type MeetingState,
  type Entry,
  type Kind,
} from '../model';
import { useDaily } from '../stores/daily';
import SprintFields from './SprintFields.vue';
import TemplateFields from './TemplateFields.vue';
import TaskFields from './TaskFields.vue';
import MeetingFields from './MeetingFields.vue';
import { copySchedule } from '../schedule';
import ProfileFields from './ProfileFields.vue';
import { agreementTask, duplicateTask } from '../workflow';
import type { Step } from '../model';
import { draftKey } from '../services/records';
import { copyConflict } from '../services/sync';
import { conflicts } from '../services/records';
import { decision } from '../notes';
import { entryTopic } from '../help/topics';
const NoteEditor = defineAsyncComponent(() => import('./NoteEditor.vue'));
import { sectionFor } from '../navigation';
const store = useDaily(),
  router = useRouter(),
  route = useRoute();
const dialog = ref<HTMLDialogElement>(),
  title = ref<HTMLInputElement>(),
  form = ref<HTMLFormElement>();
const taskFields = ref<InstanceType<typeof TaskFields>>();
const draft = ref<Entry>(entry('Tarea'));
const original = ref(''),
  existing = ref(false),
  error = ref('');
const question = ref<'leave' | 'trash' | 'archive' | ''>('');
const saving = ref(false);
const expanded = ref(false),
  draftMessage = ref('');
const originalUpdated = ref(0);
let draftTimer: ReturnType<typeof setTimeout>;
function saveDraft() {
  if (draft.value.kind !== 'Nota' || !dirty.value || saving.value) return;
  try {
    const { versions, ...content } = draft.value;
    sessionStorage.setItem(draftKey + '.' + draft.value.id, JSON.stringify(content));
    draftMessage.value = 'Borrador guardado en esta pestaña';
  } catch {
    draftMessage.value = 'No se pudo guardar el borrador local.';
  }
}
function clearDraft() {
  clearTimeout(draftTimer);
  if (draft.value.kind === 'Nota') store.forgetDraft(draft.value.id);
}
let next: (() => void) | undefined;
const dirty = computed(
  () => !!taskFields.value?.manual || original.value !== JSON.stringify(draft.value)
);
watch(
  draft,
  () => {
    clearTimeout(draftTimer);
    if (draft.value.kind !== 'Nota') return;
    if (dirty.value) {
      draftMessage.value = 'Guardando borrador…';
      draftTimer = setTimeout(saveDraft, 600);
    } else if (draftMessage.value) {
      clearDraft();
      draftMessage.value = '';
    }
  },
  { deep: true }
);
const related = computed(() => store.related(draft.value.id));
const stale = computed(
  () => existing.value && store.index.get(draft.value.id)?.updated !== originalUpdated.value
);
function separate() {
  const copy = copyConflict(draft.value);
  clearDraft();
  store.edit(copy, true);
}
const locked = computed(() => saving.value || store.pending.has(draft.value.id));
const projects = computed(() =>
  store.items.filter(
    (x) => x.kind === 'Proyecto' && ((!x.deletedAt && !x.archived) || draft.value.project === x.id)
  )
);
const people = computed(() =>
  store.items.filter(
    (x) => x.kind === 'Persona' && ((!x.deletedAt && !x.archived) || draft.value.person === x.id)
  )
);
watch(
  () => store.editor,
  async (value) => {
    if (!value) return;
    const { item, kind, project, retry } = value;
    draftMessage.value = '';
    expanded.value = false;
    existing.value = !!item && store.index.has(item.id);
    originalUpdated.value = item?.updated ?? 0;
    draft.value = item
      ? { ...item }
      : entry(kind, '', scheduled(kind) ? store.today : '', project, value.person);
    if (item?.availability)
      draft.value.availability = {
        schedule: copySchedule(item.availability.schedule),
        absences: item.availability.absences.map((range) => ({ ...range })),
      };
    if (item?.growth) draft.value.growth = item.growth.map((x) => ({ ...x }));
    if (item?.sprint) draft.value.sprint = { ...item.sprint, tasks: [...item.sprint.tasks] };
    if (item?.decision) draft.value.decision = { ...item.decision };
    if (item?.steps) draft.value.steps = item.steps.map((s) => ({ ...s }));
    if (item?.agreements) draft.value.agreements = item.agreements.map((s) => ({ ...s }));
    original.value = retry ? '' : JSON.stringify(draft.value);
    question.value = '';
    error.value = '';
    next = undefined;
    await nextTick();
    if (dialog.value && !dialog.value.open) dialog.value.showModal();
    title.value?.focus();
  },
  { immediate: true }
);
function close() {
  dialog.value?.close();
  store.editor = null;
}
function request(action: () => void = close) {
  if (saving.value) {
    close();
    return;
  }
  if (question.value) {
    cancel();
    return;
  }
  if (!dirty.value) {
    action();
    return;
  }
  next = action;
  question.value = 'leave';
}
function cancel() {
  question.value = '';
  next = undefined;
}
function discard() {
  clearDraft();
  if (store.editor?.sourceDraft) store.forgetDraft(store.editor.sourceDraft);
  const action = next ?? close;
  if (store.editor?.retry) store.failed = store.failed.filter((x) => x.id !== draft.value.id);
  cancel();
  action();
}
function focusTask() {
  const id = draft.value.id;
  request(() => {
    close();
    void router.push({ path: '/enfoque', query: { tarea: id } });
  });
}
function linked(item: Entry) {
  request(() => store.edit(item));
}
function convert(step: Step) {
  const id = draft.value.id;
  if (!existing.value || dirty.value) {
    next = () => store.edit(agreementTask(draft.value, step, store.today));
    void submit();
    return;
  }
  request(() => {
    const meeting = store.index.get(id);
    const saved = meeting?.agreements?.find((x) => x.id === step.id);
    if (meeting && saved) store.edit(agreementTask(meeting, saved, store.today));
    else close();
  });
}
function copyTask() {
  const item = draft.value;
  request(() => store.edit(duplicateTask(store.index.get(item.id) ?? item)));
}
function chooseKind(event: Event) {
  const kind = (event.target as HTMLSelectElement).value as Kind;
  clearDraft();
  draft.value = changeKind(draft.value, kind, store.today);
}
function changeMeetingState(event: Event) {
  draft.value = setMeetingState(
    draft.value,
    (event.target as HTMLSelectElement).value as MeetingState
  );
}
function revealInvalid(event: Event) {
  if (!(event.target instanceof HTMLElement)) return;
  let group = event.target.closest('details');
  while (group) {
    group.open = true;
    group = group.parentElement?.closest('details') ?? null;
  }
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (dirty.value) {
    saveDraft();
    event.preventDefault();
    event.returnValue = '';
  }
}
const removeGuard = router.beforeEach((to) => {
  if (!store.editor) return true;
  if (saving.value || !dirty.value) {
    close();
    return true;
  }
  next = () => {
    close();
    void router.push(to.fullPath);
  };
  question.value = 'leave';
  return false;
});
onMounted(() => window.addEventListener('beforeunload', beforeUnload));
onUnmounted(() => {
  clearTimeout(draftTimer);
  removeGuard();
  window.removeEventListener('beforeunload', beforeUnload);
});
async function submit() {
  if (locked.value) return;
  const intent = question.value;
  const action = next;
  if (intent !== 'trash' && intent !== 'archive') taskFields.value?.addTime();
  const edited = { ...draft.value, title: draft.value.title.trim() };
  const old = store.index.get(edited.id);
  const deleting = intent === 'trash' || intent === 'archive';
  question.value = '';
  next = undefined;
  if (!deleting) {
    await nextTick();
    if (!form.value?.reportValidity()) return;
    if (!edited.title) {
      error.value = 'Escribe un título.';
      title.value?.focus();
      return;
    }
  }
  if (existing.value && (!old || old.updated !== originalUpdated.value)) {
    error.value = 'Este registro cambió. Puedes conservar tu edición en una copia independiente.';
    return;
  }
  const record =
    deleting && old
      ? { ...old, ...(intent === 'trash' ? { deletedAt: Date.now() } : { archived: true }) }
      : edited;
  const editor = store.editor;
  saving.value = true;
  error.value = '';
  const ok = await store.persist(
    record,
    intent === 'trash'
      ? 'Enviado a la papelera'
      : intent === 'archive'
        ? 'Registro archivado'
        : 'Cambios guardados'
  );
  saving.value = false;
  if (ok && edited.kind === 'Nota') store.forgetDraft(edited.id);
  if (ok && editor?.sourceDraft) store.forgetDraft(editor.sourceDraft);
  if (ok) store.failed = store.failed.filter((x) => x.id !== edited.id);
  if (store.editor !== editor) {
    if (!ok && !deleting)
      store.failed = [...store.failed.filter((x) => x.id !== edited.id), edited];
    return;
  }
  if (!ok && conflicts.value.some((c) => c.change.record.id === edited.id)) {
    clearDraft();
    close();
    return;
  }
  if (!ok) {
    error.value = store.failure;
    return;
  }
  if (action) {
    action();
    return;
  }
  close();
  if (deleting && route.params.id === record.id)
    void router.replace(record.kind === 'Persona' ? '/equipo' : '/proyectos');
  else if (
    !existing.value &&
    (route.path === '/buscar' || (route.meta.kind && route.meta.kind !== edited.kind))
  )
    void router.push(sectionFor(edited.kind).path);
}
</script>
<template>
  <dialog
    ref="dialog"
    class="editor entry-panel"
    :class="{ wide: draft.kind !== 'Proyecto', expanded: expanded && draft.kind === 'Nota' }"
    aria-labelledby="editor-title"
    @cancel.prevent="request()"
    @click.self="request()"
  >
    <div class="dialog-body">
      <div class="panel-head">
        <h2 id="editor-title">
          {{ existing ? 'Editar' : 'Crear' }}
          {{
            draft.blueprint
              ? 'plantilla'
              : draft.sprint
                ? 'sprint'
                : draft.inbox
                  ? 'idea'
                  : draft.kind.toLowerCase()
          }}
        </h2>
        <button
          v-if="draft.kind === 'Nota' && !draft.sprint && !draft.blueprint && !draft.inbox"
          type="button"
          class="link expand"
          @click="expanded = !expanded"
        >
          {{ expanded ? 'Reducir' : 'Ampliar' }}
        </button>
        <HelpButton :topic="entryTopic(draft)" label="Ayuda del formulario" />
        <button class="icon" aria-label="Cerrar" @click="request()"><X /></button>
      </div>
      <section v-if="question" class="confirm" role="alert">
        <template v-if="question === 'leave'">
          <h3>Tienes cambios sin guardar</h3>
          <p>¿Quieres guardarlos antes de continuar?</p>
          <div class="actions">
            <button @click="cancel">Cancelar</button>
            <button class="danger" @click="discard">Descartar cambios</button>
            <button class="primary" @click="submit">Guardar y continuar</button>
          </div>
        </template>
        <template v-else>
          <h3>{{ question === 'trash' ? '¿Mover a la papelera?' : '¿Archivar este registro?' }}</h3>
          <p>
            Podrás restaurarlo desde {{ question === 'trash' ? 'la papelera' : 'el archivo' }}.
            {{ dirty ? 'Se descartarán los cambios sin guardar.' : '' }}
          </p>
          <div class="actions">
            <button @click="cancel">Cancelar</button
            ><button class="primary" @click="submit">
              {{ question === 'trash' ? 'Mover a la papelera' : 'Archivar' }}
            </button>
          </div>
        </template>
      </section>
      <form
        v-show="!question"
        ref="form"
        @invalid.capture="revealInvalid"
        @submit.prevent="submit"
        @keydown.ctrl.enter.prevent="submit"
      >
        <fieldset :disabled="locked">
          <label v-if="!existing && !draft.meetingId && !draft.sprint && !draft.blueprint"
            >Tipo<select :value="draft.kind" @change="chooseKind">
              <option v-for="k in kinds" :key="k">{{ k }}</option>
            </select></label
          >
          <div class="title-line">
            <label
              >{{ draft.kind === 'Persona' ? 'Nombre' : 'Título'
              }}<input ref="title" v-model="draft.title" maxlength="150" required autofocus
            /></label>
            <button
              type="button"
              class="icon"
              :aria-pressed="!!draft.favorite"
              aria-label="Favorito"
              title="Favorito"
              @click="draft.favorite = !draft.favorite"
            >
              <Star />
            </button>
          </div>
          <div class="pair" v-if="scheduled(draft.kind)">
            <label>Fecha<input type="date" required v-model="draft.date" /></label>
            <label v-if="draft.kind === 'Reunión'"
              >Hora<input type="time" v-model="draft.time" required
            /></label>
            <label v-else
              >Prioridad<select v-model="draft.priority">
                <option>Alta</option>
                <option>Media</option>
                <option>Baja</option>
              </select></label
            >
          </div>
          <label v-if="draft.kind === 'Reunión'"
            >Estado de la reunión
            <select :value="meetingState(draft)" @change="changeMeetingState">
              <option v-for="option in meetingStates" :key="option">{{ option }}</option>
            </select>
          </label>
          <div class="pair" v-if="draft.kind !== 'Proyecto' && draft.kind !== 'Persona'">
            <label
              >Proyecto<select v-model="draft.project">
                <option value="">Sin proyecto</option>
                <option v-for="x in projects" :key="x.id" :value="x.id">{{ x.title }}</option>
              </select></label
            >
            <label v-if="!draft.sprint"
              >Persona<select v-model="draft.person">
                <option value="">Sin asignar</option>
                <option v-for="x in people" :key="x.id" :value="x.id">{{ x.title }}</option>
              </select></label
            >
          </div>
          <TaskFields
            ref="taskFields"
            @focus="focusTask"
            :key="draft.id"
            v-if="draft.kind === 'Tarea'"
            v-model="draft"
            @open="linked"
          />
          <MeetingFields
            v-else-if="draft.kind === 'Reunión'"
            v-model="draft"
            :existing="existing"
            @convert="convert"
            @open="linked"
          />
          <ProfileFields
            v-else-if="draft.kind === 'Persona' || draft.kind === 'Proyecto'"
            v-model="draft"
          />
          <SprintFields v-if="draft.sprint" v-model="draft.sprint" :project="draft.project" />
          <TemplateFields v-else-if="draft.blueprint" v-model="draft" />
          <label v-else-if="draft.inbox"
            >Detalles de la idea<textarea rows="4" maxlength="100000" v-model="draft.details" />
          </label>
          <template v-else-if="draft.kind === 'Nota'">
            <label class="decision-check"
              ><input
                type="checkbox"
                :checked="!!draft.decision"
                @change="draft.decision = draft.decision ? null : decision().decision"
              />Decisión técnica</label
            >
            <template v-if="draft.decision">
              <div class="pair">
                <label
                  >Estado<select v-model="draft.decision.status">
                    <option>Propuesta</option>
                    <option>Aceptada</option>
                    <option>Rechazada</option>
                    <option>Sustituida</option>
                  </select></label
                ><label
                  >Fecha de decisión<input type="date" v-model="draft.decision.date" required
                /></label>
              </div>
              <label
                >Contexto y problema<textarea
                  v-model="draft.decision.context"
                  rows="2"
                  maxlength="10000"
                />
              </label>
              <label
                >Alternativas<textarea
                  v-model="draft.decision.alternatives"
                  rows="2"
                  maxlength="10000"
                />
              </label>
              <label
                >Justificación<textarea
                  v-model="draft.decision.rationale"
                  rows="2"
                  maxlength="10000"
                />
              </label>
              <label
                >Consecuencias<textarea
                  v-model="draft.decision.consequences"
                  rows="2"
                  maxlength="10000"
                />
              </label>
              <strong>Decisión</strong>
            </template>
            <NoteEditor :key="draft.id" v-model="draft" :locked="locked" @open="linked" />
            <small v-if="draftMessage" role="status">{{ draftMessage }}</small>
          </template>
          <label v-else
            >Detalles y acuerdos<textarea v-model="draft.details" maxlength="100000" rows="4" />
          </label>
          <div v-if="related.length" class="related">
            <small>Desvincula estos registros para eliminar o usa el archivo.</small>
            <button
              v-for="x in related"
              :key="x.id"
              type="button"
              :disabled="!!x.deletedAt || x.archived"
              @click="linked(x)"
            >
              {{ x.kind }} · {{ x.title }}
              {{ x.deletedAt ? '(Papelera)' : x.archived ? '(Archivo)' : x.done ? '✓' : ''
              }}<ArrowRight />
            </button>
          </div>
          <p v-if="error" role="alert">{{ error }}</p>
          <div v-if="stale && !saving" class="extra">
            <p>Otra versión llegó mientras editabas. La tuya sigue en el formulario.</p>
            <button type="button" class="link" @click="separate">Continuar en una copia</button>
          </div>
          <div class="actions">
            <template v-if="existing">
              <button
                v-if="draft.kind === 'Tarea'"
                type="button"
                class="secondary"
                @click="copyTask"
              >
                Duplicar
              </button>
              <button
                type="button"
                class="icon"
                title="Archivar"
                aria-label="Archivar"
                @click="question = 'archive'"
              >
                <Archive />
              </button>
              <button
                type="button"
                class="icon danger"
                title="Eliminar"
                aria-label="Eliminar"
                :disabled="!!related.length"
                @click="question = 'trash'"
              >
                <Trash2 />
              </button>
            </template>
            <button class="primary" type="submit">
              <LoaderCircle v-if="locked" class="spin" />{{ locked ? 'Guardando…' : 'Guardar' }}
            </button>
          </div>
        </fieldset>
        <small v-if="saving">Puedes cerrar esta ventana mientras se guarda.</small>
      </form>
    </div>
  </dialog>
</template>
