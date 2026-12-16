<script setup lang="ts">
import { useNavigation } from '../stores/navigation';
const navigation = useNavigation();
const props = defineProps<{ label: string; populated: boolean }>();
// Only use the initial state. Editing a field must never collapse its parent.
const initiallyOpen = props.populated;
</script>

<template>
  <details v-if="navigation.settings.essential" class="editor-options" :open="initiallyOpen">
    <summary>{{ label }}</summary>
    <div class="fields"><slot /></div>
  </details>
  <slot v-else />
</template>
