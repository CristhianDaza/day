<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { readRoutine } from '../jornada';
import { Copy, RotateCcw, ClipboardCheck, CalendarClock, CircleAlert } from 'lucide-vue-next';
import { useDashboard } from '../stores/dashboard';
import { draftKey } from '../services/records';
import { dailyReport, dateAfter, previousWorkday, reportText } from '../workflow';
import { useDaily } from '../stores/daily';
const store = useDaily();
const dashboard = useDashboard();
const project = ref('');
const workday = ref(false);
const since = computed(() =>
  workday.value ? previousWorkday(store.today, dashboard.settings.days) : dateAfter(store.today, -1)
);
const groups = computed(() => dailyReport(store.items, store.today, project.value, since.value));
const draft = ref<string | null>(null);
const storageError = ref(false);
const key = draftKey + '.standup';
const error = ref(false);
watch(
  () => store.today,
  (today) => {
    draft.value = null;
    project.value = '';
    workday.value = false;
    error.value = false;
    storageError.value = false;
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      if (
        saved?.date === today &&
        typeof saved.text === 'string' &&
        typeof saved.project === 'string'
      ) {
        draft.value = saved.text;
        project.value = saved.project;
        workday.value = saved.workday === true;
      } else sessionStorage.removeItem(key);
    } catch {
      storageError.value = true;
    }
  },
  { immediate: true }
);
const closingSummary = computed(() => {
  if (project.value) return '';
  try {
    const last = readRoutine(previousWorkday(store.today, dashboard.settings.days));
    return last.closed && last.achievement
      ? '\n\nLogros del último día laborable\n' + last.achievement
      : '';
  } catch {
    return '';
  }
});
const text = computed({
  get: () => draft.value ?? reportText(groups.value) + closingSummary.value,
  set: (v: string) => {
    draft.value = v;
    try {
      sessionStorage.setItem(
        key,
        JSON.stringify({
          date: store.today,
          project: project.value,
          workday: workday.value,
          text: v,
        })
      );
      storageError.value = false;
    } catch {
      storageError.value = true;
    }
  },
});
function regenerate() {
  draft.value = null;
  error.value = false;
  if (!store.projects.some((p) => p.id === project.value)) project.value = '';
  try {
    sessionStorage.removeItem(key);
    storageError.value = false;
  } catch {
    storageError.value = true;
  }
}
const area = ref<HTMLTextAreaElement>();
const icons = [ClipboardCheck, CalendarClock, CircleAlert];
async function copy() {
  try {
    await navigator.clipboard.writeText(text.value);
    error.value = false;
    store.notify('Resumen copiado');
  } catch {
    error.value = true;
    area.value?.focus();
    area.value?.select();
  }
}
</script>
<template>
  <div class="heading">
    <h1>Mi Daily</h1>
    <div class="quick">
      <select aria-label="Periodo de avances" v-model="workday" :disabled="draft !== null">
        <option :value="false">Desde ayer</option>
        <option :value="true">Desde el último día laborable</option>
      </select>
      <select
        data-walk="daily"
        v-model="project"
        aria-label="Proyecto del resumen"
        :disabled="draft !== null"
      >
        <option value="">Todos los proyectos</option>
        <option v-if="project && !store.projects.some((p) => p.id === project)" :value="project">
          Proyecto no disponible
        </option>
        <option v-for="p in store.projects" :key="p.id" :value="p.id">{{ p.title }}</option>
      </select>
    </div>
  </div>
  <p>
    Resumen del
    {{
      new Date(store.now).toLocaleDateString('es-CO', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    }}. Revisa los títulos y los motivos de bloqueo antes de compartir.
  </p>
  <div class="brief">
    <div>
      <article v-for="(g, i) in groups" :key="g.label" class="panel">
        <div class="panel-head">
          <h2>
            <component :is="icons[i]" />{{ g.label }} <small>{{ g.lines.length }}</small>
          </h2>
        </div>
        <ul v-if="g.lines.length">
          <li v-for="(line, n) in g.lines" :key="n">{{ line }}</li>
        </ul>
        <p v-else>{{ g.empty }}</p>
      </article>
    </div>
    <article class="panel">
      <div class="panel-head">
        <h2>Resumen para compartir</h2>
        <button v-if="draft !== null" class="link" @click="regenerate">
          <RotateCcw />Regenerar
        </button>
      </div>
      <textarea aria-label="Resumen para compartir" v-model="text" ref="area" rows="15" />
      <p v-if="storageError" role="alert">
        No se pudo actualizar el borrador de esta pestaña. Copia el texto antes de salir.
      </p>
      <small v-if="draft !== null"
        >Borrador de hoy en esta pestaña. Regenerar descarta los cambios y actualiza el
        resumen.</small
      >
      <small v-else
        >Puedes editar el texto. Se excluyen notas privadas, reuniones 1:1 y tareas creadas desde
        ellas.</small
      >
      <p role="alert" v-if="error">
        No se pudo copiar automáticamente. El texto está seleccionado para copiarlo manualmente.
      </p>
      <button class="primary" :disabled="!text.trim()" @click="copy"><Copy />Copiar resumen</button>
    </article>
  </div>
</template>
