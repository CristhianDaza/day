<script setup lang="ts">
import { ref, computed } from 'vue';
import { Inbox, ArrowUp, Check, NotebookPen } from 'lucide-vue-next';
import { useDaily } from '../stores/daily';
import { entry, changeKind, type Entry } from '../model';
const store = useDaily(),
  text = ref(''),
  saving = ref(false);
const ideas = computed(() =>
  store.current.filter((x) => x.inbox).sort((a, b) => b.updated - a.updated)
);
async function capture() {
  if (saving.value || !text.value.trim()) return;
  saving.value = true;
  if (await store.persist({ ...entry('Nota', text.value.trim()), inbox: true }, 'Idea guardada'))
    text.value = '';
  saving.value = false;
}
function convert(x: Entry) {
  store.edit({ ...changeKind(x, 'Tarea', store.today), inbox: false });
}
</script>
<template>
  <div class="heading">
    <h1>
      Bandeja <small>{{ ideas.length }}</small>
    </h1>
    <small>Alt + I · Captura rápida</small>
  </div>
  <article class="panel feature-panel">
    <h2><Inbox />Captura una idea</h2>
    <form data-walk="inbox" class="capture" @submit.prevent="capture">
      <input
        v-model="text"
        placeholder="Algo para revisar después…"
        aria-label="Nueva idea"
        maxlength="150"
        required
        :disabled="saving"
      /><button class="primary" :disabled="saving || !text.trim()"><ArrowUp />Guardar</button>
    </form>
    <p>Convierte cada idea en tarea o guárdala en Notas cuando decidas qué hacer con ella.</p>
  </article>
  <article class="panel">
    <div v-for="x in ideas" :key="x.id" class="feature-row">
      <button class="row-title" @click="store.edit(x)">
        {{ x.title }}<small>{{ new Date(x.updated).toLocaleString('es-CO') }}</small>
      </button>
      <div class="quick">
        <button class="link" :disabled="store.pending.has(x.id)" @click="convert(x)">
          <Check />Convertir en tarea
        </button>
        <button
          class="secondary"
          :disabled="store.pending.has(x.id)"
          @click="store.persist({ ...x, inbox: false }, 'Idea guardada en Notas')"
        >
          <NotebookPen />Pasar a notas
        </button>
      </div>
    </div>
    <p class="empty" v-if="!ideas.length">Tu bandeja está al día.</p>
  </article>
</template>
