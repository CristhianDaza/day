<script setup lang="ts">
import { ref } from 'vue';
import { Layers } from 'lucide-vue-next';
import { state, login, logout, error } from './store';
import Workspace from './Workspace.vue';
const email = ref(''),
  password = ref('');
async function submit() {
  await login(email.value, password.value);
  password.value = '';
}
</script>
<template>
  <Workspace v-if="state === 'ready'" />
  <main v-else class="gate">
    <form class="card" @submit.prevent="submit">
      <h1><Layers /> Daily</h1>
      <template v-if="state === 'login'">
        <h2>Ingresa a tu espacio</h2>
        <label>Correo<input v-model="email" type="email" autocomplete="username" required /></label>
        <label
          >Contraseña<input
            v-model="password"
            type="password"
            autocomplete="current-password"
            required
        /></label>
        <p role="alert">{{ error }}</p>
        <button class="primary">Iniciar sesión</button>
      </template>
      <template v-else
        ><p>{{ state }}</p>
        <button v-if="state.includes('Firestore')" type="button" @click="logout">
          Cerrar sesión
        </button></template
      >
    </form>
  </main>
</template>
