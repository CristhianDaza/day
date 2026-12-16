<script setup lang="ts">
import { computed } from 'vue';
import { Plus, X } from 'lucide-vue-next';
import { weekdays, scheduleError, type Schedule } from '../schedule';

const schedule = defineModel<Schedule>({ required: true });
const error = computed(() => scheduleError(schedule.value));
function changeDays(id: number) {
  const days = schedule.value.days;
  schedule.value = {
    ...schedule.value,
    days: days.includes(id) ? days.filter((day) => day !== id) : [...days, id],
  };
}
function addBreak() {
  schedule.value = {
    ...schedule.value,
    breaks: [...schedule.value.breaks, { start: '', end: '' }],
  };
}
</script>
<template>
  <fieldset class="hours">
    <legend>Días laborables</legend>
    <div class="week">
      <button
        v-for="d of weekdays"
        :key="d.id"
        type="button"
        :aria-pressed="schedule.days.includes(d.id)"
        :aria-label="d.name"
        :title="d.name"
        @click="changeDays(d.id)"
      >
        {{ d.name.slice(0, 2) }}
      </button>
    </div>
    <div class="pair">
      <label>Inicio de jornada<input type="time" v-model="schedule.start" required /></label>
      <label>Fin de jornada<input type="time" v-model="schedule.end" required /></label>
    </div>
    <div v-for="(pause, i) of schedule.breaks" :key="i" class="pause">
      <label
        >Desde<input
          type="time"
          :aria-label="'Inicio del descanso ' + (i + 1)"
          v-model="pause.start"
          required
      /></label>
      <label
        >Hasta<input
          type="time"
          :aria-label="'Fin del descanso ' + (i + 1)"
          v-model="pause.end"
          required
      /></label>
      <button
        type="button"
        class="icon"
        :aria-label="'Quitar descanso ' + (i + 1)"
        @click="schedule.breaks.splice(i, 1)"
      >
        <X />
      </button>
    </div>
    <button type="button" class="link" @click="addBreak"><Plus />Añadir descanso</button>
    <small v-if="error" role="alert">{{ error }}</small>
    <small v-else
      >La jornada y los descansos se repiten cada día seleccionado, en tu hora local.</small
    >
  </fieldset>
</template>
<style scoped>
.hours {
  gap: 12px;
  width: 100%;
  grid-template-columns: minmax(0, 1fr);
}
legend {
  font-size: 13px;
  color: var(--muted);
  font-weight: 550;
  padding: 0 0 8px;
}
.week,
.pause {
  display: grid;
  gap: 5px;
}
.week {
  grid-template-columns: repeat(7, minmax(0, 1fr));
}
.week button {
  justify-self: stretch;
  border: 1px solid var(--line);
  font-size: 13px;
  min-height: 42px;
  padding: 4px;
  color: var(--muted);
}
.week button[aria-pressed='true'] {
  color: var(--accent);
  background: var(--tint);
  border-color: var(--accent);
  font-weight: 700;
}
.pause {
  grid-template-columns: repeat(2, minmax(0, 1fr)) auto;
  align-items: end;
}
.hours input {
  min-width: 0;
  max-width: 100%;
  padding-inline: 6px;
}
.hours .link {
  justify-self: start;
}
@media (max-width: 480px) {
  .pause {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .pause .icon {
    grid-column: 2;
    grid-row: 1/3;
    align-self: center;
  }
  .week {
    gap: 3px;
  }
}
</style>
