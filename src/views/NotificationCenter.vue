<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  Bell,
  BellOff,
  Clock3,
  Moon,
  Sunrise,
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
import { pauseLabel, tomorrowMorning } from '../noticePreferences';
import { useNoticePreferences } from '../stores/noticePreferences';

const prefs = useNoticePreferences();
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
const status = ref<keyof typeof states | 'later'>('all');
const type = ref<NoticeType | ''>('');
const query = ref('');
const limit = ref(30);
const editing = ref('');
const custom = ref('');
const invalid = ref(false);
function toggleLater() {
  status.value = status.value === 'later' ? 'all' : 'later';
  type.value = '';
  query.value = '';
}
function choose(category: NoticeType) {
  type.value = type.value === category && status.value !== 'later' ? '' : category;
  status.value = 'all';
  query.value = '';
}
function togglePause(row: Notice) {
  editing.value = editing.value === row.id ? '' : row.id;
  custom.value = '';
  invalid.value = false;
}
function pause(row: Notice, until: number) {
  invalid.value = !Number.isFinite(until) || until <= store.now;
  if (!invalid.value && center.snooze(row, until)) {
    editing.value = '';
    store.notify('Aviso aplazado · ' + pauseLabel(until, store.today));
  }
}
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
  editing.value = '';
});
const filtered = computed(() => {
  const search = normalize(query.value);
  return (status.value === 'later' ? center.later : center.notices).filter(
    (row) =>
      (!type.value || row.type === type.value) &&
      (status.value === 'later' ||
        status.value === 'all' ||
        center.isRead(row) === (status.value === 'read')) &&
      (!search || normalize([row.title, row.label, row.detail].join(' ')).includes(search))
  );
});
const unread = computed(() => filtered.value.filter((row) => !center.isRead(row)));
const groups = computed(() => {
  const visible = filtered.value.slice(0, limit.value);
  return [
    {
      label: status.value === 'later' ? 'Aplazadas' : 'Por atender',
      rows: visible.filter((n) => !n.activity),
    },
    { label: 'Actividad reciente', rows: visible.filter((n) => n.activity) },
  ].filter((group) => group.rows.length);
});
const empty = computed(() => {
  if (status.value === 'later' && !center.later.length)
    return {
      title: 'Sin avisos aplazados',
      hint: 'Vuelve a Todas para consultar los avisos activos.',
    };
  if (!center.notices.length && status.value !== 'later') {
    let hint = 'Aquí aparecerán tus recordatorios, vencimientos y actividad.';
    if (center.later.length) hint = 'Abre Aplazadas para consultar tus avisos en pausa.';
    else if (prefs.data.settings.hidden.length === Object.keys(noticeTypes).length)
      hint = 'Activa alguna categoría en Personalizar avisos.';
    return { title: 'Sin notificaciones', hint };
  }
  return {
    title: status.value === 'unread' && !center.unread ? 'Todo leído' : 'Sin resultados',
    hint: 'Cambia los filtros para ver otros avisos.',
  };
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
  if (status.value !== 'later' && !center.isRead(row)) center.mark([row], true);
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
      <button
        v-if="status !== 'later'"
        class="secondary"
        :disabled="!unread.length"
        @click="center.mark(unread, true)"
      >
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
    <p v-if="prefs.error" class="alert" role="alert">
      No se pudo acceder a los ajustes de avisos en este navegador.
    </p>
    <div class="notice-options">
      <small v-if="center.quiet" class="quiet-status"
        ><Moon />En silencio hasta las {{ prefs.data.settings.end }}</small
      >
      <small v-else-if="prefs.data.settings.hidden.length"
        >{{ prefs.data.settings.hidden.length }} de {{ Object.keys(noticeTypes).length }} categorías
        ocultas</small
      >
      <RouterLink class="link" to="/actividad">Historial de actividad</RouterLink>
      <RouterLink class="link" to="/preferencias#avisos"><Bell />Personalizar avisos</RouterLink>
    </div>
    <article v-if="center.digest?.total" class="panel digest-card">
      <h2>
        <Sunrise />Resumen de hoy · {{ center.digest.total }}
        {{ center.digest.total === 1 ? 'aviso pendiente' : 'avisos pendientes' }}
      </h2>
      <div class="quick">
        <button
          v-for="group in center.digest.groups"
          :key="group.type"
          :aria-pressed="type === group.type && status !== 'later'"
          @click="choose(group.type)"
        >
          {{ group.label }} <strong>{{ group.count }}</strong>
        </button>
      </div>
    </article>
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
      <button
        v-if="center.later.length || status === 'later'"
        class="later-switch"
        :aria-pressed="status === 'later'"
        @click="toggleLater"
      >
        <Clock3 />Aplazadas · {{ center.later.length }}
      </button>
      <small role="status"
        >{{ filtered.length }} {{ filtered.length === 1 ? 'resultado' : 'resultados' }}</small
      >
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
              <small v-if="status === 'later'" class="pause-until"
                >Hasta {{ pauseLabel(center.until(row), store.today) }}</small
              >
            </span>
          </button>
          <div v-if="status === 'later'" class="notice-actions">
            <button
              class="link"
              :aria-label="'Reactivar ' + row.title"
              @click="center.snooze(row, 0)"
            >
              Reactivar
            </button>
          </div>
          <div v-else class="notice-actions">
            <button
              v-if="!row.activity"
              class="icon pause-toggle"
              title="Aplazar"
              :aria-label="'Aplazar ' + row.label + ' · ' + row.title"
              :aria-expanded="editing === row.id"
              @click="togglePause(row)"
            >
              <Clock3 />
            </button>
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
          <form
            v-if="editing === row.id"
            class="pause-form"
            @submit.prevent="pause(row, Date.parse(custom))"
          >
            <div class="quick">
              <strong>Aplazar</strong>
              <button type="button" class="secondary" @click="pause(row, store.now + 900000)">
                15 min
              </button>
              <button type="button" class="secondary" @click="pause(row, store.now + 3600000)">
                1 hora
              </button>
              <button
                type="button"
                class="secondary"
                @click="pause(row, tomorrowMorning(store.now))"
              >
                Mañana a las 09:00
              </button>
            </div>
            <div class="pause-custom">
              <label
                >Otra fecha y hora<input
                  type="datetime-local"
                  required
                  v-model="custom"
                  @input="invalid = false"
              /></label>
              <button class="primary">Aplazar hasta esa hora</button>
            </div>
            <p v-if="invalid" role="alert">Elige una fecha y hora futuras.</p>
          </form>
        </li>
      </ul>
    </article>
    <div v-if="!filtered.length" class="panel notice-empty">
      <BellOff />
      <h2>{{ empty.title }}</h2>
      <p>{{ empty.hint }}</p>
    </div>
    <button v-if="limit < filtered.length" class="secondary notice-more" @click="limit += 30">
      Mostrar más
    </button>
    <div class="notice-foot">
      <small
        >La lectura se guarda en este navegador. Leer un aviso conserva la tarea y sus
        recordatorios.</small
      >
    </div>
  </div>
</template>
