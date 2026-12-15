<script setup lang="ts">
import HelpButton from '../help/HelpButton.vue';
import { computed, ref, onUnmounted, watch } from 'vue';
import { Play, Pause, Maximize2, Minimize2, Check, Timer } from 'lucide-vue-next';
import { useRoute } from 'vue-router';
import { useDaily } from '../stores/daily';
import { useFocus } from '../stores/focus';
import { workToday, durationText, totalTime, type FocusMode } from '../productivity';
import { active, pending, byDate } from '../model';
const store = useDaily(),
  focus = useFocus(),
  route = useRoute();
const confirm = ref(false);
const modes: FocusMode[] = ['Pomodoro', 'Libre', 'Descanso'];
const choices = computed(() =>
  store.current.filter((x) => x.kind === 'Tarea' && pending(x)).sort(byDate)
);
const sessions = computed(() => workToday(store.items, store.today));
const unavailable = computed(
  () => !!focus.session && focus.session.mode !== 'Descanso' && (!focus.task || !active(focus.task))
);
watch(
  () => route.query.tarea,
  (id) => {
    if (!focus.session && typeof id === 'string' && choices.value.some((x) => x.id === id)) {
      focus.taskId = id;
      focus.mode = 'Pomodoro';
    }
  },
  { immediate: true }
);
function escape(event: KeyboardEvent) {
  if (event.key === 'Escape' && !document.querySelector('dialog[open]')) focus.zen = false;
}
window.addEventListener('keydown', escape);
onUnmounted(() => {
  window.removeEventListener('keydown', escape);
  focus.zen = false;
});
</script>
<template>
  <div class="focus-view" :class="{ zen: focus.zen }">
    <div class="heading">
      <h1>Enfoque</h1>
      <HelpButton v-if="focus.zen" topic="enfoque" label="Ayuda sobre Enfoque" center />
      <button class="secondary" @click="focus.zen = !focus.zen">
        <Minimize2 v-if="focus.zen" /><Maximize2 v-else />{{
          focus.zen ? 'Salir del modo concentración' : 'Modo concentración'
        }}
      </button>
    </div>
    <div class="focus-grid">
      <article class="panel feature-panel timer-panel">
        <div class="view-switch">
          <button
            v-for="name in modes"
            :key="name"
            :aria-pressed="focus.mode === name"
            :disabled="!!focus.session"
            @click="focus.mode = name"
          >
            {{ name }}
          </button>
        </div>
        <form v-if="!focus.session" @submit.prevent="focus.start">
          <label v-if="focus.mode !== 'Descanso'"
            >Tarea<select aria-label="Tarea de enfoque" v-model="focus.taskId" required>
              <option value="">Elige una tarea pendiente</option>
              <option v-for="x in choices" :key="x.id" :value="x.id">{{ x.title }}</option>
            </select></label
          >
          <button
            v-if="!choices.length && focus.mode !== 'Descanso'"
            class="link"
            type="button"
            @click="store.create('Tarea')"
          >
            Crear tarea
          </button>
          <label v-if="focus.mode === 'Pomodoro'"
            >Duración en minutos<input
              v-model.number="focus.minutes"
              type="number"
              required
              min="1"
              max="180"
          /></label>
          <label v-if="focus.mode === 'Descanso'"
            >Descanso en minutos<input
              v-model.number="focus.rest"
              type="number"
              required
              min="1"
              max="180"
          /></label>
          <button class="primary"><Play />Iniciar</button>
        </form>
        <h2 v-else>
          {{
            focus.mode === 'Descanso'
              ? 'Pausa para descansar'
              : focus.task?.title || 'Tarea no disponible'
          }}
        </h2>
        <div
          :class="{ long: focus.clock.length > 5 }"
          class="dial"
          :style="{
            '--elapsed':
              (focus.limit ? focus.spent / focus.limit : (focus.spent % 60000) / 60000) * 360 +
              'deg',
          }"
        >
          <div>
            <strong role="timer">{{ focus.clock }}</strong><small>{{
              focus.finished
                ? 'Tiempo cumplido'
                : !focus.session
                  ? 'Todo listo'
                  : focus.session.runningSince === null
                    ? 'En pausa'
                    : 'En curso'
            }}</small>
          </div>
        </div>
        <template v-if="focus.session">
          <p v-if="focus.saving" role="status">Guardando el tiempo…</p>
          <p v-if="unavailable" role="alert">
            La tarea no está disponible. Restáurala para guardar el tiempo.
          </p>
          <div class="quick" v-if="!confirm">
            <button
              v-if="!focus.finished"
              :disabled="focus.saving"
              class="secondary"
              @click="focus.toggle"
            >
              <Play v-if="focus.session.runningSince === null" /><Pause v-else />{{
                focus.session.runningSince === null ? 'Reanudar' : 'Pausar'
              }}
            </button>
            <button
              class="primary"
              :disabled="
                focus.saving || unavailable || (focus.mode !== 'Descanso' && focus.spent < 1000)
              "
              @click="focus.finish"
            >
              <Check />{{ focus.mode === 'Descanso' ? 'Terminar descanso' : 'Registrar tiempo' }}
            </button>
            <button
              v-if="focus.mode !== 'Descanso'"
              class="danger"
              :disabled="focus.saving"
              @click="confirm = true"
            >
              Descartar
            </button>
          </div>
          <div v-else class="quick">
            <p>¿Descartar el tiempo sin registrarlo?</p>
            <button @click="confirm = false">Volver</button
            ><button
              class="danger"
              @click="
                focus.reset();
                confirm = false;
              "
            >
              Sí, descartar
            </button>
          </div>
        </template>
        <p v-if="focus.storageError" role="alert">
          No se pudo conservar el temporizador para la recarga.
        </p>
        <p v-else>
          El temporizador sigue al navegar. Registra el tiempo antes de cerrar esta pestaña. Los
          descansos se excluyen.
        </p>
      </article>
      <article v-if="!focus.zen" class="panel feature-panel">
        <h2><Timer />Hoy · {{ durationText(sessions.reduce((s, x) => s + x.log.seconds, 0)) }}</h2>
        <p v-if="focus.task && focus.mode !== 'Descanso'">
          Acumulado en esta tarea · {{ durationText(totalTime(focus.task)) }}
        </p>
        <div v-for="{ task, log } in sessions" :key="log.id" class="feature-row">
          <button class="row-title" @click="store.edit(task)">
            {{ task.title
            }}<small
              >{{ log.mode }} ·
              {{
                new Date(log.at).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })
              }}</small
            >
          </button>
          <strong>{{ durationText(log.seconds) }}</strong>
        </div>
        <p v-if="!sessions.length" class="empty">Aquí verás el tiempo registrado hoy.</p>
      </article>
    </div>
  </div>
</template>
