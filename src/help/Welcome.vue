<script setup lang="ts">
import { ref } from 'vue';
import { Compass, X, ChevronDown } from 'lucide-vue-next';
import { checklist, steps, useOrientation } from './orientation';
import { helpLink } from './topics';
defineProps<{ center?: boolean }>();
const tour = useOrientation(),
  progress = tour.progress,
  expanded = ref(false);
</script>
<template>
  <section
    v-if="center || (!progress.hidden && !tour.origin)"
    class="welcome panel"
    aria-label="Primeros pasos"
  >
    <div class="welcome-row">
      <div class="welcome-title">
        <Compass />
        <div>
          <h2>Primeros pasos</h2>
          <small>Conoce Daily en {{ steps.length }} pasos, sin modificar tus datos.</small>
        </div>
      </div>
      <div class="welcome-actions">
        <button class="secondary start-tour" @click="tour.start($route.fullPath)">
          {{
            progress.finished
              ? 'Repetir recorrido'
              : progress.started
                ? 'Retomar recorrido'
                : 'Iniciar recorrido'
          }}
        </button>
        <button
          v-if="progress.started && !progress.finished"
          class="link"
          @click="tour.start($route.fullPath, true)"
        >
          Desde el inicio
        </button>
        <button
          v-if="!center"
          class="icon"
          aria-label="Ocultar primeros pasos de Hoy"
          title="Ocultar en Hoy"
          @click="progress.hidden = true"
        >
          <X />
        </button>
      </div>
    </div>
    <button class="checklist-toggle" :aria-expanded="expanded" @click="expanded = !expanded">
      <progress
        :value="progress.checked.length"
        :max="checklist.length"
        aria-label="Progreso de primeros pasos"
      />
      {{ progress.checked.length }} de {{ checklist.length }} completados <ChevronDown />
    </button>
    <div v-if="expanded" class="practice">
      <small
        >Marca cada paso cuando lo hayas practicado. Tu progreso se guarda en este navegador.</small
      >
      <div v-for="item in checklist" :key="item.id">
        <label
          ><input type="checkbox" :value="item.id" v-model="progress.checked" />{{
            item.label
          }}</label
        >
        <RouterLink
          class="link"
          :to="helpLink(item.id)"
          :aria-label="'Guía para ' + item.label.toLowerCase()"
          >Ver guía</RouterLink
        >
      </div>
    </div>
    <p v-if="tour.volatile" role="status">No se pudo guardar el progreso en este navegador.</p>
  </section>
</template>
<style scoped>
.welcome {
  padding: 15px var(--inset) 10px;
  margin-bottom: var(--gap);
  border-left: 3px solid var(--accent);
}
.welcome-row,
.welcome-title,
.welcome-actions,
.practice > div,
.practice label {
  display: flex;
  align-items: center;
  gap: 10px;
}
.welcome-row,
.welcome-actions {
  flex-wrap: wrap;
}
.welcome-row,
.practice > div {
  justify-content: space-between;
}
.welcome-title > svg {
  color: var(--accent);
  width: 25px;
  height: 25px;
}
.welcome-title h2 {
  font-size: 16px;
}
.welcome-actions {
  gap: 8px;
}
.welcome-actions button {
  font-size: 13px;
}
.checklist-toggle {
  padding: 8px 0;
  color: var(--muted);
  font-size: 13px;
  flex-wrap: wrap;
}
.checklist-toggle[aria-expanded='true'] svg {
  transform: rotate(180deg);
}
progress {
  accent-color: var(--accent);
  height: 9px;
  width: 86px;
}
.practice {
  border-top: 1px solid var(--line);
  padding: 10px 0;
}
.practice label {
  font-size: 14px;
  cursor: pointer;
}
.practice input {
  accent-color: var(--accent);
  width: 17px;
  height: 17px;
  margin: 0;
}
@media (max-width: 640px) {
  .welcome-actions {
    width: 100%;
  }
  .welcome-actions .icon {
    margin-left: auto;
  }
  .welcome-title > svg {
    display: none;
  }
}
</style>
