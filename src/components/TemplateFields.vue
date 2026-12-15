<script setup lang="ts">
import { templates, type Entry } from '../model';
import { Plus, X } from 'lucide-vue-next';
const draft = defineModel<Entry>({ required: true });
function add() {
  draft.value.steps = [
    ...(draft.value.steps ?? []),
    { id: crypto.randomUUID(), title: '', done: false },
  ];
}
</script>
<template>
  <label
    >Plantilla para<select v-model="draft.blueprint">
      <option>Tarea</option>
      <option>Reunión</option>
      <option>Nota</option>
    </select></label
  >
  <template v-if="draft.blueprint === 'Tarea'">
    <label
      >Prioridad<select v-model="draft.priority">
        <option>Alta</option>
        <option>Media</option>
        <option>Baja</option>
      </select></label
    >
    <div class="quick" v-for="(step, i) in draft.steps" :key="step.id">
      <input
        class="grow"
        :aria-label="'Paso ' + (i + 1)"
        v-model.trim="step.title"
        required
        maxlength="150"
        pattern=".*\S.*"
      /><button
        class="icon"
        type="button"
        aria-label="Quitar paso"
        @click="draft.steps?.splice(i, 1)"
      >
        <X />
      </button>
    </div>
    <button class="link" type="button" @click="add"><Plus />Agregar paso</button>
  </template>
  <div class="pair" v-if="draft.blueprint === 'Reunión'">
    <label
      >Tipo de reunión<select
        :value="draft.template ?? ''"
        @change="draft.template = ($event.target as HTMLSelectElement).value as Entry['template']"
      >
        <option value="">General</option>
        <option v-for="(_, key) in templates" :key="key">{{ key }}</option>
      </select></label
    >
    <label
      >Duración en minutos<input
        type="number"
        min="1"
        max="1440"
        placeholder="30"
        v-model.number="draft.duration"
    /></label>
  </div>
  <label>Contenido inicial<textarea v-model="draft.details" rows="6" maxlength="100000" /></label>
</template>
