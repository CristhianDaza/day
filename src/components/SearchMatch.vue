<script setup lang="ts">
import { computed } from 'vue';
import { matchParts } from '../search';
const props = defineProps<{ text: string; query: string; excerpt?: boolean }>();
const parts = computed(() => matchParts(props.text, props.query, props.excerpt));
</script>
<template>
  <template v-for="(part, i) in parts" :key="i"
    ><mark v-if="part.hit">{{ part.text }}</mark
    ><template v-else>{{ part.text }}</template></template
  >
</template>
<style scoped>
mark {
  background: var(--amber);
  color: var(--text);
  border-radius: 3px;
  font-weight: 700;
}
</style>
