<script setup lang="ts">
import SearchMatch from './SearchMatch.vue';
import { matchContext } from '../search';
import { computed, ref, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { useFocus } from '../stores/focus';
import { Play, Check, Star, RotateCcw, Trash2, CalendarDays, LoaderCircle } from 'lucide-vue-next';
import { isBlocked, scheduled, meetingState, taskState, pending, type Entry } from '../model';
import { durationText, totalTime } from '../productivity';
import { sectionFor } from '../navigation';
import { useDaily } from '../stores/daily';
const props = defineProps<{
  rows: Entry[];
  query?: string;
  timeline?: boolean;
  simple?: boolean;
  quickFocus?: boolean;
  empty?: string;
}>();
const emit = defineEmits<{ opened: [] }>();
const focus = useFocus();
const store = useDaily(),
  router = useRouter();
const removing = ref<Entry>(),
  confirm = ref<HTMLDialogElement>();
const time = computed(() => new Date(store.now).toTimeString().slice(0, 5));
const next = computed(() => props.rows.find((x) => x.time >= time.value));
function open(x: Entry) {
  emit('opened');
  if (x.kind === 'Proyecto') void router.push('/proyectos/' + x.id);
  else if (x.kind === 'Persona') void router.push('/equipo/' + x.id);
  else store.edit(x);
}
function date(x: Entry) {
  if (x.date === store.today) return 'Hoy';
  const long = x.date.slice(0, 4) !== store.today.slice(0, 4);
  return new Date(x.date + 'T12:00').toLocaleDateString('es-CO', {
    day: 'numeric',
    month: 'short',
    year: long ? 'numeric' : undefined,
  });
}
function subtitle(x: Entry) {
  if (x.blueprint) return 'Plantilla de ' + x.blueprint.toLowerCase();
  if (x.sprint) return 'Sprint · ' + x.sprint.start + ' — ' + x.sprint.end;
  if (x.inbox) return 'Bandeja';
  if (x.kind === 'Tarea' && (x.tracking || x.logs?.length))
    return [
      x.tracking,
      store.index.get(x.project)?.title,
      store.index.get(x.person)?.title,
      x.logs?.length ? durationText(totalTime(x)) : null,
    ]
      .filter(Boolean)
      .join(' · ');
  if (x.decision)
    return [x.decision.status, x.decision.date, store.index.get(x.project)?.title]
      .filter(Boolean)
      .join(' · ');
  return (
    [store.index.get(x.project)?.title, store.index.get(x.person)?.title]
      .filter(Boolean)
      .join(' · ') ||
    x.details.slice(0, 180) ||
    x.kind
  );
}
async function remove(x: Entry) {
  removing.value = x;
  await nextTick();
  confirm.value?.showModal();
}
async function purge() {
  const item = removing.value;
  confirm.value?.close();
  if (item?.deletedAt && store.index.get(item.id)?.deletedAt === item.deletedAt)
    await store.persist(item, 'Registro eliminado', true);
}
</script>
<template>
  <div class="records" :class="{ timeline }">
    <div
      v-for="x in rows"
      :key="x.id"
      class="record"
      :class="{ done: x.done, upcoming: timeline && next?.id === x.id }"
    >
      <time v-if="timeline">{{ x.time }}</time>
      <button
        v-if="
          scheduled(x.kind) &&
          !x.deletedAt &&
          !x.archived &&
          x.meetingState !== 'Cancelada' &&
          x.taskState !== 'Cancelada'
        "
        class="toggle icon"
        :aria-label="(x.done ? 'Reabrir ' : 'Completar ') + x.title"
        :disabled="store.pending.has(x.id)"
        @click="store.toggle(x)"
      >
        <LoaderCircle v-if="store.pending.has(x.id)" class="spin" /><span v-else
          ><Check v-if="x.done"
        /></span>
      </button>
      <span v-else class="type-icon"><component :is="sectionFor(x.kind).icon" /></span>
      <button class="record-body" :disabled="!!x.deletedAt || x.archived" @click="open(x)">
        <span class="record-text"
          ><strong
            ><SearchMatch v-if="query" :query="query" :text="x.title" /><template v-else>{{
              x.title
            }}</template></strong
          ><small
            >{{
              x.kind === 'Reunión' && (!timeline || meetingState(x) !== 'Programada')
                ? meetingState(x) + ' · '
                : ''
            }}<SearchMatch
              v-if="query"
              :text="matchContext(x, store.index, query) || subtitle(x)"
              :query="query"
              excerpt
            /><template v-else>{{ subtitle(x) }}</template></small
          ></span
        >
        <span v-if="!timeline && (x.date || x.kind === 'Tarea')" class="meta">
          <span v-if="x.kind === 'Tarea' && !simple" class="status" :data-state="taskState(x)">{{
            taskState(x)
          }}</span>
          <small
            v-if="x.dependency && x.taskState !== 'Bloqueada' && isBlocked(x, store.index)"
            class="late"
            >Dependencia pendiente</small
          >
          <span v-if="x.kind === 'Tarea'" :class="['priority', x.priority]">{{ x.priority }}</span>
          <span v-if="x.date" :class="{ late: x.date < store.today && pending(x) }"
            ><CalendarDays />{{ date(x) }} {{ x.time }}</span
          >
        </span>
      </button>
      <button
        v-if="
          (quickFocus || !simple) &&
          x.kind === 'Tarea' &&
          !x.archived &&
          !x.deletedAt &&
          pending(x) &&
          !isBlocked(x, store.index) &&
          !focus.session
        "
        class="icon start-task"
        :class="{ subtle: !quickFocus }"
        :title="'Iniciar Pomodoro · ' + x.title"
        :aria-label="'Iniciar Pomodoro para ' + x.title"
        :disabled="store.pending.has(x.id)"
        @click="focus.quickStart(x)"
      >
        <Play />
      </button>
      <template v-if="x.deletedAt || x.archived">
        <button
          class="icon"
          title="Restaurar"
          :aria-label="'Restaurar ' + x.title"
          :disabled="store.pending.has(x.id)"
          @click="store.restore(x)"
        >
          <RotateCcw />
        </button>
        <button
          v-if="x.deletedAt"
          class="icon danger"
          title="Eliminar definitivamente"
          :aria-label="'Eliminar definitivamente ' + x.title"
          :disabled="store.pending.has(x.id)"
          @click="remove(x)"
        >
          <Trash2 />
        </button>
      </template>
      <button
        v-else-if="!simple"
        class="icon"
        :aria-label="'Favorito ' + x.title"
        :aria-pressed="!!x.favorite"
        title="Favorito"
        :disabled="store.pending.has(x.id)"
        @click="store.favorite(x)"
      >
        <Star />
      </button>
    </div>
    <p v-if="!rows.length" class="empty">{{ empty || 'No hay registros en esta vista.' }}</p>
    <dialog
      v-if="removing"
      ref="confirm"
      class="editor"
      aria-label="Eliminar definitivamente"
      @close="removing = undefined"
    >
      <div class="dialog-body">
        <h2>¿Eliminar definitivamente?</h2>
        <p>«{{ removing?.title }}» no se podrá recuperar.</p>
        <div class="actions">
          <button @click="confirm?.close()">Cancelar</button
          ><button class="danger" @click="purge">Eliminar definitivamente</button>
        </div>
      </div>
    </dialog>
  </div>
</template>
