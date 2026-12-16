<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { Bell, Moon, Sunrise } from 'lucide-vue-next';
import { noticeTypes, type NoticeType } from '../notificationCenter';
import { defaultNotices, noticeError, readNoticeSettings } from '../noticePreferences';
import { useNoticePreferences } from '../stores/noticePreferences';
import { useDaily } from '../stores/daily';
import HelpButton from '../help/HelpButton.vue';
import {
  enabled,
  notificationError,
  supported,
  changeNotifications,
} from '../services/notifications';
const prefs = useNoticePreferences();
const store = useDaily();
const draft = ref(readNoticeSettings(prefs.data.settings));
watch(
  () => prefs.data.settings,
  (value) => {
    draft.value = readNoticeSettings(value);
  }
);
const error = computed(() => noticeError(draft.value));
const count = Object.keys(noticeTypes).length;
function toggle(type: NoticeType) {
  const hidden = draft.value.hidden;
  draft.value.hidden = hidden.includes(type) ? hidden.filter((t) => t !== type) : [...hidden, type];
}
function save() {
  if (prefs.save(draft.value)) store.notify('Preferencias de avisos guardadas');
}
</script>
<template>
  <section id="avisos" class="device-settings panel">
    <div class="panel-head">
      <h2><Bell />Notificaciones</h2>
      <HelpButton topic="avisos" label="Ayuda para personalizar avisos" />
    </div>
    <RouterLink class="link" to="/notificaciones">Ver notificaciones y actividad</RouterLink>
    <form class="notice-settings" @submit.prevent="save">
      <details class="extra">
        <summary>
          Categorías visibles <small>{{ count - draft.hidden.length }} de {{ count }}</small>
        </summary>
        <p>Elige qué aparece en la campana, los avisos superiores y el resumen diario.</p>
        <div class="category-options">
          <label v-for="(label, id) in noticeTypes" :key="id" class="check">
            <input
              type="checkbox"
              :value="id"
              :checked="!draft.hidden.includes(id)"
              @change="toggle(id)"
            />{{ label }}
          </label>
        </div>
      </details>
      <fieldset>
        <label class="check"
          ><input type="checkbox" v-model="draft.quiet" /><Moon />Horario de silencio</label
        >
        <small
          >Durante este horario puedes consultar la campana sin recibir avisos superiores ni del
          sistema.</small
        >
        <div v-if="draft.quiet" class="pair">
          <label>Desde<input required type="time" v-model="draft.start" /></label>
          <label>Hasta<input required type="time" v-model="draft.end" /></label>
        </div>
        <small v-if="draft.quiet && draft.start > draft.end"
          >El silencio termina al día siguiente.</small
        >
      </fieldset>
      <fieldset>
        <label class="check"
          ><input type="checkbox" v-model="draft.digest" /><Sunrise />Resumen diario</label
        >
        <small
          >Reúne los avisos por atender. Si hay pendientes, Daily te avisa desde la hora
          elegida.</small
        >
        <label v-if="draft.digest"
          >Hora del resumen<input type="time" required v-model="draft.digestTime"
        /></label>
      </fieldset>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-if="prefs.error" role="alert">
        No se pudo acceder a las preferencias de avisos en este navegador.
      </p>
      <div class="quick">
        <button class="primary" :disabled="!!error">Guardar avisos</button>
        <button type="button" class="secondary" @click="draft = defaultNotices()">
          Restablecer avisos
        </button>
      </div>
    </form>
    <h3>Notificaciones del sistema</h3>
    <p>
      Recibe recordatorios, el resumen diario y avisos del temporizador mientras Daily esté abierta.
      El navegador puede retrasarlos si suspende la aplicación.
    </p>
    <button v-if="supported" class="secondary" @click="changeNotifications">
      {{ enabled ? 'Desactivar notificaciones' : 'Activar notificaciones' }}
    </button>
    <small v-else>Este navegador no ofrece notificaciones. Prueba con la app instalada.</small>
    <p v-if="notificationError" role="alert">{{ notificationError }}</p>
  </section>
</template>
