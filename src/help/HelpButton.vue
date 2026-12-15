<script setup lang="ts">
import { defineAsyncComponent, ref, watch } from 'vue';
import { CircleHelp } from 'lucide-vue-next';
const props = defineProps<{ topic: string; label: string; center?: boolean; inline?: boolean }>();
const HelpPanel = defineAsyncComponent(() => import('./HelpPanel.vue'));
const open = ref(false);
watch(
  () => props.topic,
  () => (open.value = false)
);
</script>
<template>
  <button
    type="button"
    class="help-trigger"
    :class="inline ? 'link' : 'icon'"
    :aria-label="label"
    :title="label"
    :data-guide="topic"
    aria-haspopup="dialog"
    @click="open = true"
  >
    <CircleHelp /><span v-if="inline">{{ label }}</span>
  </button>
  <Teleport v-if="open" to="body">
    <HelpPanel :topic="topic" :center="center" @close="open = false" />
  </Teleport>
</template>
<style scoped>
.help-trigger {
  color: var(--accent);
  flex-shrink: 0;
}
.help-trigger.link {
  white-space: normal;
  justify-self: start;
  font-weight: 550;
  padding: 6px 0;
}
</style>
