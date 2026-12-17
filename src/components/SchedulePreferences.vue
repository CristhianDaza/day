<script setup lang="ts">
import { ref, watch } from 'vue';
import { useDashboard } from '../stores/dashboard';
import { useDaily } from '../stores/daily';
import { copySchedule, scheduleError, defaultSchedule } from '../schedule';
import WorkHours from './WorkHours.vue';
const dashboard = useDashboard(),
  store = useDaily();
const draft = ref(copySchedule(dashboard.settings));
watch(
  () => dashboard.settings,
  (value) => {
    draft.value = copySchedule(value);
  }
);
function save() {
  if (scheduleError(draft.value)) return;
  dashboard.settings = { ...dashboard.settings, ...copySchedule(draft.value) };
  if (!dashboard.error) store.notify('Jornada guardada');
}
</script>
<template>
  <section class="device-settings panel">
    <h2>Jornada y descansos</h2>
    <p>
      Hoy usa este horario para calcular tu tiempo libre. Mi Daily usa los días seleccionados para
      buscar el último día laborable.
    </p>
    <form class="schedule" @submit.prevent="save">
      <WorkHours v-model="draft" />
      <div class="quick">
        <button class="primary" :disabled="!!scheduleError(draft)">Guardar jornada</button>
        <button type="button" class="secondary" @click="draft = defaultSchedule()">
          Restablecer jornada
        </button>
      </div>
    </form>
    <p v-if="dashboard.error" role="alert">No se pudo guardar la jornada en este navegador.</p>
  </section>
</template>
<style scoped>
.device-settings form.schedule {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
}
</style>
