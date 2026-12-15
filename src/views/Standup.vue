<script setup lang="ts">
import { computed, ref } from 'vue';
import { Copy, RotateCcw, ClipboardCheck, CalendarClock, CircleAlert } from 'lucide-vue-next';
import { dailyReport, reportText } from '../workflow';
import { useDaily } from '../stores/daily';
const store = useDaily();
const project = ref('');
const groups = computed(() => dailyReport(store.items, store.today, project.value));
const draft = ref<string | null>(null);
const text = computed({
  get: () => draft.value ?? reportText(groups.value),
  set: (v) => (draft.value = v),
});
const area = ref<HTMLTextAreaElement>();
const error = ref(false);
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
    <select
      data-walk="daily"
      v-model="project"
      aria-label="Proyecto del resumen"
      :disabled="draft !== null"
    >
      <option value="">Todos los proyectos</option>
      <option v-for="p in store.projects" :key="p.id" :value="p.id">{{ p.title }}</option>
    </select>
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
        <button
          v-if="draft !== null"
          class="link"
          @click="
            draft = null;
            error = false;
          "
        >
          <RotateCcw />Regenerar
        </button>
      </div>
      <textarea aria-label="Resumen para compartir" v-model="text" ref="area" rows="15" />
      <small v-if="draft !== null"
        >Edición temporal. Regenerar descarta los cambios y actualiza el resumen.</small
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
