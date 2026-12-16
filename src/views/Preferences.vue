<script setup lang="ts">
import { Palette, Check } from 'lucide-vue-next';
import NavigationPreferences from '../components/NavigationPreferences.vue';
import HelpButton from '../help/HelpButton.vue';
import {
  enabled,
  notificationError,
  supported,
  changeNotifications,
} from '../services/notifications';
import SchedulePreferences from '../components/SchedulePreferences.vue';
import Backup from '../components/Backup.vue';
import OfflineSettings from '../components/OfflineSettings.vue';
import { accents, usePreferences } from '../stores/preferences';
import { useDaily } from '../stores/daily';
import { ref } from 'vue';
const prefs = usePreferences(),
  store = useDaily();
const name = ref(prefs.name);
function apply() {
  if (!name.value.trim()) return;
  prefs.settings.name = name.value.trim();
  store.notify('Perfil actualizado');
}
</script>
<template>
  <h1>Preferencias</h1>
  <p>Estos ajustes se guardan en este navegador.</p>
  <div class="settings">
    <div class="settings-column">
      <section class="panel device-settings">
        <h2><Palette />Perfil y apariencia</h2>
        <form data-walk="settings" @submit.prevent="apply">
          <label>Nombre para mostrar<input v-model="name" maxlength="50" required /></label>
          <button :disabled="!name.trim()" class="primary">Guardar nombre</button>
        </form>
        <label
          >Tema<select v-model="prefs.settings.theme">
            <option value="dark">Oscuro</option>
            <option value="light">Claro</option>
            <option value="system">Sistema</option>
          </select></label
        >
        <fieldset class="accent-picker">
          <legend>Color de acento</legend>
          <button
            v-for="(label, id) in accents"
            :key="id"
            :data-accent="id"
            :aria-pressed="prefs.settings.accent === id"
            @click="prefs.settings.accent = id"
          >
            <span><Check v-if="prefs.settings.accent === id" /></span>{{ label }}
          </button>
        </fieldset>
        <label class="check"
          ><input type="checkbox" v-model="prefs.settings.compact" /> Vista compacta</label
        >
        <p role="alert" v-if="prefs.storageError">
          El navegador no permitió guardar estas preferencias.
        </p>
      </section>
      <SchedulePreferences />
      <OfflineSettings class="panel" />
    </div>
    <div class="settings-column">
      <NavigationPreferences />
      <section id="avisos" class="device-settings panel">
        <h2>Notificaciones del sistema</h2>
        <RouterLink class="link" to="/notificaciones">Ver notificaciones y actividad</RouterLink>
        <p>
          Recibe avisos al terminar el temporizador y al vencer recordatorios de tareas mientras
          Daily está abierta. El navegador puede retrasarlos si suspende la aplicación.
        </p>
        <button v-if="supported" class="secondary" @click="changeNotifications">
          {{ enabled ? 'Desactivar notificaciones' : 'Activar notificaciones' }}
        </button>
        <small v-else>Este navegador no ofrece notificaciones. Prueba con la app instalada.</small>
        <p v-if="notificationError" role="alert">{{ notificationError }}</p>
      </section>
      <Backup class="panel" />
      <div class="shortcuts panel">
        <h2>
          Atajos de teclado
          <HelpButton topic="atajos" label="Ayuda sobre atajos de teclado" center />
        </h2>
        <p>Paleta de comandos <kbd>Ctrl K</kbd></p>
        <p>Crear tarea <kbd>Alt T</kbd></p>
        <p>Crear reunión <kbd>Alt M</kbd></p>
        <p>Crear nota <kbd>Alt N</kbd></p>
        <p>Captura rápida <kbd>Alt I</kbd></p>
        <p>Guardar registro <kbd>Ctrl Enter</kbd></p>
      </div>
    </div>
  </div>
</template>
