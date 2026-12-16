<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  Bell,
  BellOff,
  BellRing,
  CalendarClock,
  CalendarCheck,
  CircleCheckBig,
  CheckCheck,
  CirclePause,
  Mail,
  MailOpen,
  MessagesSquare,
  Search,
  Timer,
  Users,
  Workflow,
  X,
} from 'lucide-vue-next';
import { normalize } from '../model';
import { noticeDate, noticeTypes, type Notice, type NoticeType } from '../notificationCenter';
import { useNotificationCenter } from '../stores/notificationCenter';
import { useDaily } from '../stores/daily';

const center = useNotificationCenter();
const store = useDaily();
const route = useRoute();
const router = useRouter();
const icons = {
  reminder: BellRing,
  deadline: CalendarClock,
  blocked: CirclePause,
  follow: Users,
  meeting: MessagesSquare,
  plan: CalendarCheck,
  focus: Timer,
  automation: Workflow,
  completed: CircleCheckBig,
};
const states = { all: 'Todas', unread: 'Sin leer', read: 'Leídas' };
const status = ref<keyof typeof states>('all');
const type = ref<NoticeType | ''>('');
const query = ref('');
const limit = ref(30);
watch(
  () => route.query.tipo,
  (value) => {
    type.value =
      typeof value === 'string' && Object.hasOwn(noticeTypes, value) ? (value as NoticeType) : '';
    status.value = 'all';
    query.value = '';
  },
  { immediate: true }
);
watch([query, type, status], () => {
  limit.value = 30;
});
const filtered = computed(() => {
  const search = normalize(query.value);
  return center.notices.filter(
    (row) =>
      (!type.value || row.type === type.value) &&
      (status.value === 'all' || center.isRead(row) === (status.value === 'read')) &&
      (!search || normalize([row.title, row.label, row.detail].join(' ')).includes(search))
  );
});
const unread = computed(() => filtered.value.filter((row) => !center.isRead(row)));
const groups = computed(() => {
  const visible = filtered.value.slice(0, limit.value);
  return [
    { label: 'Por atender', rows: visible.filter((n) => !n.activity) },
    { label: 'Actividad reciente', rows: visible.filter((n) => n.activity) },
  ].filter((group) => group.rows.length);
});
function reset() {
  type.value = '';
  query.value = '';
  status.value = 'all';
  if (route.query.tipo) void router.replace('/notificaciones');
}
function openNotice(row: Notice) {
  if ('path' in row.target) void router.push(row.target.path);
  else {
    const record = store.index.get(row.target.record);
    if (!record) return;
    store.edit(record);
  }
  if (!center.isRead(row)) center.mark([row], true);
}
function discard(row: Notice) {
  if (!('record' in row.target)) return;
  const task = store.index.get(row.target.record);
  if (task?.reminder && Date.parse(task.reminder) === row.at)
    void store.persist({ ...task, reminder: '' }, 'Recordatorio descartado');
}
const toggleLabel = (row: Notice) =>
  center.isRead(row) ? 'Marcar como no leída' : 'Marcar como leída';
</script>

<template>
  <div class="notice-center">
    <div class="heading">
      <div>
        <h1>Notificaciones</h1>
        <p role="status">{{ center.unread ? center.unread + ' sin leer' : 'Todo leído' }}</p>
      </div>
      <button class="secondary" :disabled="!unread.length" @click="center.mark(unread, true)">
        <CheckCheck />{{
          type || query.trim() || status !== 'all'
            ? 'Marcar resultados como leídos'
            : 'Marcar todas como leídas'
        }}
      </button>
    </div>
    <p v-if="center.error" class="alert" role="alert">
      No se pudo acceder al estado de lectura guardado. Los cambios podrían perderse al recargar.
    </p>
    <div class="notice-tools">
      <div class="view-switch" role="group" aria-label="Estado de lectura">
        <button
          v-for="(label, id) in states"
          :key="id"
          :aria-pressed="status === id"
          @click="status = id"
        >
          {{ label }}
        </button>
      </div>
      <select aria-label="Tipo de notificación" v-model="type">
        <option value="">Todos los tipos</option>
        <option v-for="(label, id) in noticeTypes" :key="id" :value="id">{{ label }}</option>
      </select>
      <label class="notice-search"
        ><Search /><input
          type="search"
          v-model="query"
          placeholder="Buscar en avisos"
          aria-label="Buscar en notificaciones"
      /></label>
    </div>
    <div class="notice-overview">
      <small>{{ filtered.length }} {{ filtered.length === 1 ? 'resultado' : 'resultados' }}</small>
      <button v-if="type || query || status !== 'all'" class="link" @click="reset">
        <X />Limpiar filtros
      </button>
    </div>
    <article v-for="group in groups" :key="group.label" class="panel notice-group">
      <div class="panel-head">
        <h2>{{ group.label }}</h2>
      </div>
      <ul>
        <li
          v-for="row in group.rows"
          :key="row.id"
          class="notice-row"
          :class="{ unread: !center.isRead(row), urgent: row.urgent }"
          :data-kind="row.type"
        >
          <button class="notice-open" @click="openNotice(row)">
            <span class="type-icon"><component :is="icons[row.type]" /></span>
            <span class="notice-body">
              <span class="notice-meta"
                ><span>{{ row.label }}</span
                ><small>{{ noticeDate(row, store.today) }}</small></span
              >
              <strong>{{ row.title }}</strong>
              <small v-if="row.detail">{{ row.detail }}</small>
            </span>
          </button>
          <div class="notice-actions">
            <button
              v-if="row.type === 'reminder'"
              class="link"
              :aria-label="'Descartar recordatorio ' + row.title"
              @click="discard(row)"
            >
              Descartar
            </button>
            <button
              class="icon read-toggle"
              :title="toggleLabel(row)"
              :aria-label="toggleLabel(row) + ' · ' + row.label + ' · ' + row.title"
              @click="center.mark([row], !center.isRead(row))"
            >
              <Mail v-if="center.isRead(row)" /><MailOpen v-else />
            </button>
          </div>
        </li>
      </ul>
    </article>
    <div v-if="!filtered.length" class="panel notice-empty">
      <BellOff />
      <h2>
        {{
          !center.notices.length
            ? 'Sin notificaciones'
            : status === 'unread' && !center.unread
              ? 'Todo leído'
              : 'Sin resultados'
        }}
      </h2>
      <p>
        {{
          center.notices.length
            ? 'Cambia los filtros para ver otros avisos.'
            : 'Aquí aparecerán tus recordatorios, vencimientos y actividad.'
        }}
      </p>
    </div>
    <button v-if="limit < filtered.length" class="secondary notice-more" @click="limit += 30">
      Mostrar más
    </button>
    <div class="notice-foot">
      <small
        >La lectura se guarda en este navegador. Leer un aviso conserva la tarea y sus
        recordatorios.</small
      >
      <RouterLink class="link" to="/preferencias#avisos"><Bell />Avisos del sistema</RouterLink>
    </div>
  </div>
</template>
