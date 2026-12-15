<script setup lang="ts">
import HelpButton from './help/HelpButton.vue';
import { ref } from 'vue';
import { Layers, LoaderCircle } from 'lucide-vue-next';
import { state, login, logout, error } from './services/records';
import Workspace from './Workspace.vue';
const email = ref(''),
  password = ref(''),
  busy = ref(false),
  trusted = ref(false);
async function submit() {
  if (busy.value) return;
  busy.value = true;
  try {
    await login(email.value, password.value, trusted.value);
  } finally {
    password.value = '';
    trusted.value = false;
    busy.value = false;
  }
}
</script>
<template>
  <Workspace v-if="state === 'ready'" />
  <main v-else class="gate">
    <form class="panel" @submit.prevent="submit">
      <div class="brand"><Layers /> Daily</div>
      <template v-if="state === 'login'">
        <h1>Ingresa a tu espacio</h1>
        <label>Correo<input v-model="email" type="email" autocomplete="username" required /></label>
        <label
          >Contraseña<input
            v-model="password"
            type="password"
            autocomplete="current-password"
            required
        /></label>
        <label class="trusted"
          ><input type="checkbox" v-model="trusted" />Mantener mi sesión en este dispositivo
          personal</label
        >
        <p v-if="error" role="alert">{{ error }}</p>
        <button class="primary" :disabled="busy">
          {{ busy ? 'Ingresando…' : 'Iniciar sesión' }}</button><HelpButton
          topic="acceso"
          label="Ayuda para iniciar sesión"
          inline
        />
      </template>
      <template v-else>
        <p role="status"><LoaderCircle class="spin" v-if="state.endsWith('…')" /> {{ state }}</p>
        <button v-if="state.includes('Firestore')" type="button" @click="logout">
          Cerrar sesión
        </button>
      </template>
    </form>
  </main>
</template>
