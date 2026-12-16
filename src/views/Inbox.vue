<script setup lang="ts">
import HelpButton from '../help/HelpButton.vue';
import InboxReview from '../components/InboxReview.vue';
import CaptureForm from '../components/CaptureForm.vue';
import { ref, computed, watch } from 'vue';
import { Inbox, Check, NotebookPen, ListChecks, Sparkles } from 'lucide-vue-next';
import { useDaily } from '../stores/daily';
import { changeKind, type Entry } from '../model';
const store = useDaily(),
  text = ref('');
const ideas = computed(() =>
  store.current.filter((x) => x.inbox).sort((a, b) => b.updated - a.updated)
);
const selecting = ref(false);
const selection = ref<string[]>([]);
const review = ref<Entry[]>([]);
const available = computed(() => ideas.value.filter((x) => !store.pending.has(x.id)));
const selected = computed(() => {
  const ids = new Set(selection.value);
  return available.value.filter((x) => ids.has(x.id));
});
watch(ideas, (rows) => {
  const ids = new Set(rows.map((x) => x.id));
  if (selection.value.length) selection.value = selection.value.filter((id) => ids.has(id));
  if (!rows.length) selecting.value = false;
});
function finish() {
  review.value = [];
  selecting.value = false;
  selection.value = [];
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
    <div class="panel-head">
      <h2><Inbox />Captura rápida</h2>
      <HelpButton label="Ayuda de captura inteligente" topic="captura" />
    </div>
    <CaptureForm v-model="text" />
  </article>
  <article class="panel inbox-list">
    <div class="panel-head" v-if="ideas.length">
      <h2>Ideas <HelpButton topic="organizar-ideas" label="Ayuda para organizar ideas" /></h2>
      <button
        v-if="!selecting"
        class="secondary"
        :disabled="!available.length"
        @click="selecting = true"
      >
        <ListChecks />Organizar ideas
      </button>
      <button v-else class="link" @click="finish">Cancelar selección</button>
    </div>
    <div v-if="selecting" class="inbox-selection">
      <button
        class="link"
        @click="selection = selected.length === available.length ? [] : available.map((x) => x.id)"
      >
        {{ selected.length === available.length ? 'Desmarcar todas' : 'Seleccionar todas' }}
      </button>
      <button class="primary" :disabled="!selected.length" @click="review = selected">
        Revisar selección ({{ selected.length }})
      </button>
    </div>
    <div v-for="x in ideas" :key="x.id" class="feature-row">
      <label v-if="selecting" class="idea-choice">
        <input
          type="checkbox"
          v-model="selection"
          :value="x.id"
          :disabled="store.pending.has(x.id)"
        />
        <span
          >{{ x.title }}<small>{{ new Date(x.updated).toLocaleString('es-CO') }}</small></span
        >
      </label>
      <template v-else>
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
          <button class="link" :disabled="store.pending.has(x.id)" @click="review = [x]">
            <Sparkles />Interpretar
          </button>
        </div>
      </template>
    </div>
    <p class="empty" v-if="!ideas.length">Tu bandeja está al día.</p>
  </article>
  <InboxReview v-if="review.length" :ideas="review" @close="review = []" @saved="finish" />
</template>
