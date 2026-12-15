<script setup lang="ts">
import { computed } from 'vue';
import { Plus, Copy, Pencil } from 'lucide-vue-next';
import { useDaily } from '../stores/daily';
import { makeTemplate, useTemplate } from '../productivity';
const store = useDaily();
const templates = computed(() =>
  store.current.filter((x) => x.blueprint).sort((a, b) => b.updated - a.updated)
);
</script>
<template>
  <div class="heading">
    <h1>Plantillas</h1>
    <button class="primary" @click="store.edit(makeTemplate())"><Plus />Nueva plantilla</button>
  </div>
  <p>
    Prepara una tarea, una reunión o una nota. Cada vez que uses la plantilla se abrirá una copia
    independiente.
  </p>
  <div class="feature-grid">
    <article v-for="x in templates" :key="x.id" class="panel feature-panel">
      <small>{{ x.blueprint }} · {{ store.index.get(x.project)?.title || 'Sin proyecto' }}</small>
      <h2>{{ x.title }}</h2>
      <p class="snippet">{{ x.details || 'Sin descripción' }}</p>
      <div class="quick">
        <button class="secondary" @click="store.edit(x)"><Pencil />Editar</button
        ><button class="primary" @click="store.edit(useTemplate(x, store.today))">
          <Copy />Usar plantilla
        </button>
      </div>
    </article>
  </div>
  <p v-if="!templates.length" class="empty panel">
    Crea tu primera plantilla para reutilizarla aquí.
  </p>
</template>
