<script setup lang="ts">
import { useNavigation } from '../stores/navigation';
const navigation = useNavigation();
</script>

<template>
  <div class="view-switch workspace-mode" role="group" aria-label="Modo de trabajo">
    <button
      type="button"
      :aria-pressed="navigation.settings.essential"
      @click="navigation.settings.essential = true"
    >
      Esencial
    </button>
    <button
      type="button"
      :aria-pressed="!navigation.settings.essential"
      @click="navigation.settings.essential = false"
    >
      Avanzado
    </button>
  </div>
</template>
