<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { ChevronRight, History, Layers, RotateCcw, Trash2, X } from 'lucide-vue-next';
import { day, kinds, type Entry } from '../model';
import {
  actionLabel,
  differences,
  emptyFilters,
  matchesActivity,
  projectId,
  undoPlan,
} from '../activity';
import { activityLog, cached, commitRecords, conflicts, demo } from '../services/records';
import type { Activity } from '../services/activityLog';
import { VersionConflict } from '../services/sync';
import { useDaily } from '../stores/daily';

const store = useDaily();
const { events, warning } = activityLog;
const filters = ref(emptyFilters());
const invalidRange = computed(() => filters.value.to && filters.value.from > filters.value.to);
const filtered = computed(() =>
  events.value.filter((event) => matchesActivity(event, filters.value))
);
const projects = computed(() => {
  const result = new Map<string, string>();
  for (const event of events.value) {
    for (const { before, after } of event.rows) {
      for (const item of [after, before]) {
        if (!item) continue;
        const id = projectId(item);
        if (id && !result.has(id))
          result.set(
            id,
            store.index.get(id)?.title ??
              (item.kind === 'Proyecto' ? item.title : 'Proyecto anterior')
          );
      }
    }
  }
  return [...result].sort(([, a], [, b]) => a.localeCompare(b, 'es'));
});
const limit = ref(20);
watch(filters, () => (limit.value = 20), { deep: true });
const days = computed(() => {
  const groups = new Map<string, Activity[]>();
  for (const event of filtered.value.slice(0, limit.value)) {
    const key = day(0, event.at);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(event);
  }
  return [...groups];
});
function dateLabel(date: string) {
  if (date === store.today) return 'Hoy';
  if (date === day(-1, store.now)) return 'Ayer';
  return new Date(date + 'T12:00').toLocaleDateString('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
function title(event: Activity) {
  const first = event.rows[0].after.title;
  return event.rows.length > 1 ? first + ' y ' + (event.rows.length - 1) + ' más' : first;
}
function typeOf(item: Entry) {
  return item.inbox
    ? 'Bandeja'
    : item.sprint
      ? 'Sprint'
      : item.blueprint
        ? 'Plantilla'
        : item.decision
          ? 'Decisión'
          : item.kind;
}

const modal = ref<HTMLDialogElement>();
const heading = ref<HTMLElement>();
const selected = ref<Activity>();
const confirming = ref(false);
const busy = ref(false);
const error = ref('');
const details = computed(
  () => selected.value?.rows.map((row) => ({ ...row, fields: differences(row, store.index) })) ?? []
);
const unavailable = computed(() => {
  const event = selected.value;
  if (!event || busy.value) return '';
  if (!events.value.some((row) => row.id === event.id))
    return 'La operación ya no está en el historial.';
  if (
    store.pending.size ||
    store.unsynced ||
    conflicts.value.length ||
    (!demo && (cached.value || !store.online))
  )
    return 'Espera a que termine la sincronización y resuelve los conflictos antes de deshacer.';
  try {
    undoPlan(event, store.index);
    return '';
  } catch (e) {
    return e instanceof Error ? e.message : 'No se pudo comprobar la versión actual.';
  }
});
async function open(event?: Activity) {
  selected.value = event;
  confirming.value = false;
  error.value = '';
  await nextTick();
  modal.value?.showModal();
}
function close() {
  if (busy.value) return;
  modal.value?.close();
  selected.value = undefined;
  error.value = '';
}
async function step(value: boolean) {
  confirming.value = value;
  error.value = '';
  await nextTick();
  heading.value?.focus();
  if (modal.value) modal.value.scrollTop = 0;
}
function clearLog() {
  activityLog.clear();
  filters.value = emptyFilters();
  close();
  store.notify('Historial de esta pestaña borrado');
}
async function undo() {
  if (!selected.value || !confirming.value || busy.value || unavailable.value) return;
  const ids: string[] = [];
  error.value = '';
  busy.value = true;
  try {
    const changes = undoPlan(selected.value, store.index);
    for (const { record } of changes) {
      ids.push(record.id);
      store.pending.add(record.id);
    }
    await commitRecords(changes, 'deshacer');
    store.notify(
      changes.length === 1 ? 'Cambio deshecho' : 'Lote deshecho · ' + changes.length + ' registros'
    );
    modal.value?.close();
    selected.value = undefined;
  } catch (e) {
    error.value =
      e instanceof VersionConflict
        ? 'El registro cambió durante la revisión. No se aplicó ningún cambio.'
        : 'No se pudo deshacer la operación. Revisa la sincronización y vuelve a intentarlo.';
  } finally {
    for (const id of ids) store.pending.delete(id);
    busy.value = false;
  }
}
</script>

<template>
  <div class="activity-page">
    <div class="heading">
      <div>
        <h1>Historial de actividad</h1>
        <p>Últimas 100 operaciones confirmadas en esta pestaña, según el espacio disponible.</p>
      </div>
      <button class="secondary" :disabled="!events.length && !warning" @click="open()">
        <Trash2 />Borrar historial
      </button>
    </div>
    <p role="alert" v-if="warning" class="alert">{{ warning }}</p>
    <form class="panel activity-filters" aria-label="Filtrar actividad" @submit.prevent>
      <label
        >Buscar por título<input
          type="search"
          v-model="filters.query"
          placeholder="Título anterior o actual"
      /></label>
      <label
        >Tipo<select v-model="filters.kind">
          <option value="">Todos los tipos</option>
          <option>Bandeja</option>
          <option v-for="kind in kinds" :key="kind">{{ kind }}</option>
        </select></label
      >
      <label
        >Proyecto<select v-model="filters.project">
          <option value="">Todos los proyectos</option>
          <option v-for="[id, name] in projects" :key="id" :value="id">{{ name }}</option>
        </select></label
      >
      <label>Desde<input type="date" v-model="filters.from" :max="filters.to" /></label>
      <label>Hasta<input type="date" v-model="filters.to" :min="filters.from" /></label>
    </form>
    <div class="activity-count">
      <small role="status">{{ filtered.length }} de {{ events.length }} operaciones</small>
      <button
        class="link"
        :disabled="!Object.values(filters).some(Boolean)"
        @click="filters = emptyFilters()"
      >
        Limpiar filtros
      </button>
    </div>
    <p v-if="invalidRange" class="alert" role="alert">
      La fecha inicial debe ser anterior o igual a la final.
    </p>
    <div class="panel empty" v-else-if="!filtered.length">
      <History />
      <h2>{{ events.length ? 'Sin coincidencias' : 'Tu historial empieza aquí' }}</h2>
      <p>
        {{
          events.length
            ? 'Prueba con otro título o cambia las fechas.'
            : 'Al guardar una creación o edición podrás comparar versiones y deshacer el cambio desde aquí.'
        }}
      </p>
    </div>
    <section v-for="[date, rows] in days" :key="date" class="activity-day">
      <h2>{{ dateLabel(date) }}</h2>
      <div class="panel">
        <button class="activity-row" v-for="event in rows" :key="event.id" @click="open(event)">
          <time :datetime="new Date(event.at).toISOString()">{{
            new Date(event.at).toLocaleTimeString('es-CO', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            })
          }}</time>
          <span class="activity-symbol">
            <Layers v-if="event.rows.length > 1" /><RotateCcw
              v-else-if="event.origin === 'deshacer'"
            /><History v-else />
          </span>
          <span class="activity-text">
            <strong>{{ title(event) }}</strong>
            <small
              >{{ actionLabel(event) }} ·
              {{
                event.rows.length > 1
                  ? event.rows.length + ' registros'
                  : typeOf(event.rows[0].after)
              }}</small
            >
          </span>
          <span class="activity-open">Comparar</span><ChevronRight />
        </button>
      </div>
    </section>
    <button class="secondary" v-if="filtered.length > limit" @click="limit += 20">
      Mostrar más
    </button>
  </div>
  <dialog
    ref="modal"
    class="editor activity-dialog"
    :class="{ wide: !!selected }"
    aria-labelledby="activity-title"
    @cancel.prevent="close"
  >
    <div class="dialog-body">
      <div class="panel-head">
        <h2 tabindex="-1" ref="heading" id="activity-title">
          {{
            selected ? (confirming ? 'Confirmar acción' : 'Comparar cambios') : 'Borrar historial'
          }}
        </h2>
        <button class="icon" aria-label="Cerrar historial" :disabled="busy" @click="close">
          <X />
        </button>
      </div>
      <template v-if="selected">
        <small
          >{{ actionLabel(selected) }} · {{ new Date(selected.at).toLocaleString('es-CO') }}</small
        >
        <p v-if="details.length > 1" class="activity-info">
          Esta operación incluye {{ details.length }} registros. Se desharán juntos, incluso si
          filtraste la lista.
        </p>
        <p v-if="confirming" class="activity-info">
          Revisa el resultado antes de confirmar. Los cambios se aplicarán en Daily. Las acciones en
          servicios externos se mantienen.
        </p>
        <section
          v-for="{ before, after, fields } in details"
          :key="after.id"
          class="activity-change"
        >
          <h3>{{ after.title }}</h3>
          <small v-if="confirming">{{
            !before
              ? 'Se moverá a la papelera.'
              : before.deletedAt
                ? 'Volverá a la papelera.'
                : before.archived
                  ? 'Volverá al archivo.'
                  : 'Se recuperará la versión anterior.'
          }}</small>
          <div
            v-for="field in confirming && !before ? [] : fields"
            :key="field.field"
            class="activity-diff"
          >
            <strong>{{ field.label }}</strong>
            <div>
              <small>{{ confirming ? 'Actual' : 'Antes' }}</small><span>{{
                confirming ? field.after : field.before
              }}</span>
            </div>
            <div>
              <small>{{ confirming ? 'Resultado' : 'Después' }}</small><span>{{
                confirming ? field.before : field.after
              }}</span>
            </div>
          </div>
          <small v-if="!fields.length"
            >Se actualizó la versión sin cambios en los campos visibles.</small
          >
        </section>
        <div class="activity-footer">
          <p v-if="error || unavailable" role="alert">{{ error || unavailable }}</p>
          <div class="actions">
            <button class="link" :disabled="busy" @click="confirming ? step(false) : close()">
              {{ confirming ? 'Volver' : 'Cerrar' }}
            </button>
            <button
              v-if="!confirming"
              class="primary"
              :disabled="!!unavailable"
              @click="step(true)"
            >
              <RotateCcw />{{ details.length > 1 ? 'Deshacer lote' : 'Deshacer' }}
            </button>
            <button v-else class="primary" :disabled="busy || !!unavailable" @click="undo">
              {{ busy ? 'Guardando…' : 'Confirmar y deshacer' }}
            </button>
          </div>
        </div>
      </template>
      <template v-else>
        <p>
          Se quitarán todas las versiones de esta pestaña, incluidas las que estén fuera de los
          filtros. Tus registros de Daily se conservarán. Esta acción es irreversible.
        </p>
        <div class="actions">
          <button class="link" @click="close">Cancelar</button
          ><button class="primary" @click="clearLog">Borrar historial</button>
        </div>
      </template>
    </div>
  </dialog>
</template>
