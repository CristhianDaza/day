<script setup lang="ts">
import HelpButton from '../help/HelpButton.vue';
import CaptureForm from '../components/CaptureForm.vue';
import { ref, computed } from 'vue';
import { Inbox, Check, NotebookPen } from 'lucide-vue-next';
import { useDaily } from '../stores/daily';
import { changeKind, type Entry } from '../model';
const store = useDaily(),
  text = ref('');
const ideas = computed(() =>
  store.current.filter((x) => x.inbox).sort((a, b) => b.updated - a.updated)
);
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
    <div class="panel-head">
      <h2><Inbox />Captura rápida</h2>
      <HelpButton label="Ayuda de captura inteligente" topic="captura" />
    </div>
    <CaptureForm v-model="text" />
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
