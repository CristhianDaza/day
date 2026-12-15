<script setup lang="ts">
import OfflineSettings from '../components/OfflineSettings.vue';
import { usePreferences } from '../stores/preferences';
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
  <div class="settings panel">
    <form @submit.prevent="apply">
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
    <label class="check"
      ><input type="checkbox" v-model="prefs.settings.compact" /> Vista compacta</label
    >
    <p role="alert" v-if="prefs.storageError">
      El navegador no permitió guardar estas preferencias.
    </p>
    <OfflineSettings />
    <div class="shortcuts">
      <h2>Atajos de teclado</h2>
      <p>Buscar <kbd>Ctrl K</kbd></p>
      <p>Crear tarea <kbd>Alt T</kbd></p>
      <p>Crear reunión <kbd>Alt M</kbd></p>
      <p>Crear nota <kbd>Alt N</kbd></p>
      <p>Guardar registro <kbd>Ctrl Enter</kbd></p>
    </div>
  </div>
</template>
