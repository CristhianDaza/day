<script setup lang="ts">
import HelpButton from '../help/HelpButton.vue';
import { ref, computed, watch } from 'vue';
import { useDaily } from '../stores/daily';
import { demo, conflicts } from '../services/records';
import {
  compareCalendar,
  listCalendar,
  writeCalendar,
  linked,
  type GoogleEvent,
  type SyncRow,
} from '../services/calendar';
import { dateAfter } from '../workflow';
import { day, type Entry } from '../model';
const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const store = useDaily(),
  start = ref(day(-7)),
  end = ref(day(30)),
  events = ref<GoogleEvent[]>(),
  busy = ref(false),
  error = ref(''),
  connected = ref(false);
const rows = computed(() =>
  events.value ? compareCalendar(store.items, events.value, start.value, end.value) : []
);
const ready = computed(
  () => !demo && store.sync === 'Sincronizado' && !store.unsynced && !conflicts.value.length
);
const screen = ref<SyncRow>(),
  direction = ref<'push' | 'pull'>('pull');
let token = '',
  expires = 0;
const scope = 'https://www.googleapis.com/auth/calendar.events.owned';
type TokenReply = { access_token: string; expires_in: number; scope: string; error?: string };
type GIS = {
  accounts: {
    oauth2: {
      initTokenClient: (options: {
        client_id: string;
        scope: string;
        callback: (r: TokenReply) => void;
        error_callback: () => void;
      }) => { requestAccessToken: () => void };
    };
  };
};
function google() {
  return (window as Window & { google?: GIS }).google;
}
function connect() {
  if (!clientId || !ready.value || busy.value) return;
  busy.value = true;
  error.value = '';
  function fail() {
    busy.value = false;
    error.value = 'No se pudo conectar. Revisa la autorización y las ventanas emergentes.';
  }
  function authorize() {
    try {
      const client = google()!.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope,
        error_callback: fail,
        callback: (response) => {
          if (
            response.error ||
            !response.access_token ||
            !response.scope?.split(' ').includes(scope)
          )
            return fail();
          token = response.access_token;
          expires = Date.now() + Number(response.expires_in) * 1000;
          connected.value = true;
          busy.value = false;
        },
      });
      client.requestAccessToken();
    } catch {
      fail();
    }
  }
  if (google()) authorize();
  else {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = authorize;
    script.onerror = fail;
    document.head.append(script);
  }
}
function disconnect() {
  token = '';
  connected.value = false;
  events.value = undefined;
  screen.value = undefined;
}
function access() {
  if (!token || Date.now() >= expires) {
    disconnect();
    throw Error('Vuelve a conectar Google para continuar.');
  }
  return token;
}
watch([start, end], () => {
  events.value = undefined;
  screen.value = undefined;
});
async function compare() {
  if (!ready.value || busy.value) return;
  busy.value = true;
  error.value = '';
  screen.value = undefined;
  events.value = undefined;
  try {
    events.value = await listCalendar(access(), start.value, end.value);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
function preview(row: SyncRow, action: 'push' | 'pull') {
  screen.value = row;
  direction.value = action;
  error.value = '';
}
function describe(item: Entry) {
  return [
    item.title,
    item.date,
    item.time,
    item.kind === 'Reunión' ? (item.duration || 30) + ' min' : 'Día completo',
  ]
    .filter(Boolean)
    .join(' · ');
}
async function apply() {
  const row = screen.value;
  if (!row || busy.value || !ready.value) return;
  if (
    (row.local && store.index.get(row.local.id)?.updated !== row.local.updated) ||
    !rows.value.some(
      (r) => r.local?.id === row.local?.id && r.event?.id === row.event?.id && r[direction.value]
    )
  ) {
    error.value = 'La selección cambió. Vuelve a comparar.';
    screen.value = undefined;
    return;
  }
  error.value = '';
  busy.value = true;
  try {
    if (direction.value === 'push' && row.local && row.push) {
      const result = await writeCalendar(access(), row.local, row.event);
      events.value = [...events.value!.filter((x) => x.id !== result.id), result];
      if (!(await store.persist(linked(row.local, result), 'Calendario actualizado')))
        throw Error(
          'Google recibió el cambio. Vuelve a comparar para comprobar el vínculo en Daily.'
        );
    } else if (direction.value === 'pull' && row.incoming && row.pull) {
      if (!(await store.persist(row.incoming, 'Actividad actualizada desde Google')))
        throw Error('No se pudo guardar el cambio en Daily.');
    }
    screen.value = undefined;
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <article class="panel feature-panel connector">
    <h2>
      Sincronizar el calendario principal
      <HelpButton topic="google" label="Ayuda sobre sincronizar el calendario principal" center />
    </h2>
    <p>
      Compara y confirma cada cambio. Solo se transfieren el título y el horario. Los eventos de un
      día completo son tareas. Las reuniones privadas 1:1, los eventos privados de Google y los
      borrados se omiten.
    </p>
    <p>
      Los eventos compartidos o recurrentes solo se importan. La autorización se mantiene en memoria
      hasta salir de esta vista o cerrar la conexión.
    </p>
    <p v-if="!clientId">Falta el ID de cliente web de Google en la configuración de Daily.</p>
    <button
      v-if="!connected"
      class="primary"
      :disabled="!ready || !clientId || busy"
      @click="connect"
    >
      {{ busy ? 'Conectando…' : 'Conectar Google Calendar' }}
    </button>
    <template v-else>
      <form @submit.prevent="compare">
        <fieldset :disabled="busy">
          <div class="pair">
            <label>Desde<input type="date" required :max="end" v-model="start" /></label>
            <label
              >Hasta<input
                type="date"
                required
                :min="start"
                :max="start ? dateAfter(start, 90) : undefined"
                v-model="end"
            /></label>
          </div>
          <div class="quick">
            <button class="primary" :disabled="!ready">Comparar</button
            ><button type="button" class="secondary" @click="disconnect">Cerrar conexión</button>
          </div>
        </fieldset>
      </form>
    </template>
    <p v-if="!demo && !ready">Espera a que se sincronicen tus datos.</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="events && !rows.length">Sin actividades compatibles en este periodo.</p>
    <div v-for="row in rows" :key="row.event?.id || row.local?.id" class="feature-row">
      <div>
        <h3>{{ row.state }}</h3>
        <p v-if="row.local">Daily · {{ describe(row.local) }}</p>
        <p v-if="row.incoming">Google · {{ describe(row.incoming) }}</p>
      </div>
      <div
        class="quick"
        v-if="screen && screen.event?.id === row.event?.id && screen.local?.id === row.local?.id"
      >
        <button class="secondary" :disabled="busy" @click="screen = undefined">Cancelar</button>
        <button class="primary" :disabled="busy || !ready" @click="apply">
          {{ direction === 'push' ? 'Confirmar en Google' : 'Confirmar en Daily' }}
        </button>
      </div>
      <div class="quick" v-else>
        <button
          class="secondary"
          v-if="row.pull"
          :disabled="busy || !ready"
          @click="preview(row, 'pull')"
        >
          {{ row.local ? 'Usar Google' : 'Importar a Daily' }}
        </button>
        <button
          class="secondary"
          v-if="row.push"
          :disabled="busy || !ready"
          @click="preview(row, 'push')"
        >
          {{ row.event ? 'Usar Daily' : 'Enviar a Google' }}
        </button>
      </div>
    </div>
  </article>
</template>
