<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useDaily } from '../stores/daily';
import { useDashboard } from '../stores/dashboard';
import { agenda, isBlocked, pending, byDate } from '../model';
import { dateAfter, shiftTask } from '../workflow';
import { validDate } from '../dayPlanner';
import { newRoutine, readRoutine, saveRoutine } from '../jornada';
const store = useDaily(),
  dashboard = useDashboard();
const routine = ref(newRoutine()),
  closing = ref(false),
  message = ref(''),
  target = ref('');
const tasks = computed(() =>
  store.current.filter((x) => x.kind === 'Tarea' && pending(x)).sort(byDate)
);
const due = computed(() => tasks.value.filter((x) => x.date && x.date <= store.today));
const meetings = computed(() =>
  agenda(store.current, store.today).filter((x) => x.kind === 'Reunión')
);
const blockers = computed(() => tasks.value.filter((x) => isBlocked(x, store.index)));
watch(
  () => store.today,
  (date) => {
    routine.value = newRoutine();
    message.value = '';
    try {
      routine.value = readRoutine(date);
    } catch {
      message.value = 'No se pudo leer la jornada guardada.';
    }
    closing.value = routine.value.opened;
    let next = dateAfter(date, 1);
    for (
      let i = 0;
      i < 6 &&
      dashboard.settings.days.length &&
      !dashboard.settings.days.includes(new Date(next + 'T12:00').getDay());
      i++
    )
      next = dateAfter(next, 1);
    target.value = next;
  },
  { immediate: true }
);
function save() {
  const value = {
    ...routine.value,
    priorities: routine.value.priorities.filter((id) => tasks.value.some((x) => x.id === id)),
    opened: true,
    closed: closing.value || routine.value.closed,
  };
  try {
    saveRoutine(store.today, value);
    routine.value = value;
    message.value = closing.value ? 'Cierre guardado' : 'Apertura guardada';
  } catch {
    message.value = 'No se pudo guardar la jornada en esta pestaña.';
  }
}
</script>
<template>
  <details class="panel day-routine">
    <summary>Rutina de jornada</summary>
    <div class="quick">
      <button class="secondary" :aria-pressed="!closing" @click="closing = false">Apertura</button
      ><button class="secondary" :aria-pressed="closing" @click="closing = true">Cierre</button>
    </div>
    <form @submit.prevent="save">
      <template v-if="!closing">
        <h3>Prioridades de hoy · {{ routine.priorities.length }}/3</h3>
        <p v-if="!tasks.length">No tienes tareas pendientes.</p>
        <label class="routine-choice" v-for="task in tasks" :key="task.id"
          ><input
            type="checkbox"
            v-model="routine.priorities"
            :value="task.id"
            :disabled="routine.priorities.length >= 3 && !routine.priorities.includes(task.id)"
          />{{ task.title }}</label
        >
        <h3>Compromisos y bloqueos</h3>
        <p v-if="!meetings.length && !blockers.length">
          Sin reuniones ni bloqueos pendientes para revisar.
        </p>
        <p v-for="item in meetings" :key="item.id">{{ item.time }} · {{ item.title }}</p>
        <p v-for="item in blockers" :key="item.id">Bloqueo · {{ item.title }}</p>
      </template>
      <template v-else>
        <h3>Pendientes al cierre</h3>
        <label v-if="due.length"
          >Nueva fecha<input type="date" v-model="target" :min="dateAfter(store.today, 1)"
        /></label>
        <p v-else>Estás al día con los vencimientos.</p>
        <div v-for="task in due" :key="task.id" class="feature-row">
          <strong>{{ task.title }}</strong
          ><button
            type="button"
            class="secondary"
            :disabled="!validDate(target) || target <= store.today || store.pending.has(task.id)"
            @click="store.persist(shiftTask(task, target), 'Tarea reprogramada')"
          >
            Reprogramar
          </button>
        </div>
        <label
          >Logros para compartir en Mi Daily<textarea
            v-model.trim="routine.achievement"
            maxlength="3000"
          />
        </label>
        <label
          >Reflexión privada<textarea v-model.trim="routine.reflection" maxlength="3000" />
        </label>
      </template>
      <button class="primary">{{ closing ? 'Guardar cierre' : 'Guardar apertura' }}</button><small
        role="status"
        >{{ message }}</small
      >
    </form>
  </details>
</template>
