<script setup lang="ts">
import { watch, onMounted, onUnmounted } from 'vue';
import { Timer } from 'lucide-vue-next';
import { useDaily } from '../stores/daily';
import { useFocus } from '../stores/focus';
import { enabled, notifyDevice } from '../services/notifications';
const store = useDaily(),
  focus = useFocus();
let interval: ReturnType<typeof setInterval> | undefined;
watch(
  () => focus.session?.runningSince,
  (started) => {
    clearInterval(interval);
    if (started != null) interval = setInterval(focus.tick, 1000);
  },
  { immediate: true }
);
onMounted(() => {
  focus.tick();
  document.addEventListener('visibilitychange', focus.tick);
});
onUnmounted(() => {
  clearInterval(interval);
  document.removeEventListener('visibilitychange', focus.tick);
  focus.zen = false;
});
watch(
  [() => store.reminders, enabled],
  ([reminders, allowed]) => {
    if (!allowed) return;
    for (const item of reminders) {
      const timestamp = Date.parse(item.reminder!);
      if (Date.now() - timestamp < 3600000)
        void notifyDevice(item.id + '-' + timestamp, 'Tienes una tarea por revisar.');
    }
  },
  { immediate: true }
);
</script>
<template>
  <RouterLink
    class="focus-status"
    v-if="$route.path !== '/enfoque'"
    to="/enfoque"
    title="Enfoque"
    aria-label="Abrir enfoque"
    :class="{ running: focus.session }"
  >
    <Timer /><span v-if="focus.session">{{ focus.finished ? 'Listo' : focus.clock }}</span>
  </RouterLink>
</template>
