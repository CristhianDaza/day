<script setup lang="ts">
import { ref, nextTick } from 'vue';
import { ArrowUp, ArrowDown, X, SlidersHorizontal } from 'lucide-vue-next';
import { modules, defaultDashboard, type ModuleId } from '../today';

const settings = defineModel<{ order: ModuleId[]; hidden: ModuleId[]; start: string; end: string }>(
  { required: true }
);
const dialog = ref<HTMLDialogElement>();
const order = ref<ModuleId[]>([]);
const hidden = ref<ModuleId[]>([]);
const start = ref(''),
  end = ref('');
const configuring = ref(false);
async function show() {
  configuring.value = true;
  order.value = [...settings.value.order];
  hidden.value = [...settings.value.hidden];
  start.value = settings.value.start;
  end.value = settings.value.end;
  await nextTick();
  dialog.value?.showModal();
}
function reset() {
  const defaults = defaultDashboard();
  order.value = defaults.order;
  hidden.value = [];
  start.value = defaults.start;
  end.value = defaults.end;
}
function move(index: number, step: number) {
  const [id] = order.value.splice(index, 1);
  order.value.splice(index + step, 0, id);
}
function save() {
  if (start.value >= end.value || hidden.value.length === order.value.length) return;
  settings.value = {
    order: [...order.value],
    hidden: [...hidden.value],
    start: start.value,
    end: end.value,
  };
  dialog.value?.close();
}
</script>
<template>
  <button class="link" @click="show"><SlidersHorizontal /> Personalizar</button>
  <dialog
    v-if="configuring"
    @close="configuring = false"
    class="editor"
    aria-labelledby="today-config"
    ref="dialog"
    @click.self="dialog?.close()"
  >
    <div class="dialog-body">
      <div class="panel-head">
        <h2 id="today-config">Personalizar Hoy</h2>
        <button class="icon" aria-label="Cerrar personalización" @click="dialog?.close()">
          <X />
        </button>
      </div>
      <form @submit.prevent="save">
        <div class="pair">
          <label>Inicio de jornada<input type="time" v-model="start" required /></label>
          <label>Fin de jornada<input type="time" v-model="end" required /></label>
        </div>
        <small v-if="start >= end" role="alert">La hora de fin debe ser posterior al inicio.</small>
        <div>
          <p>Elige los bloques y su orden en este navegador.</p>
          <div v-for="(id, i) in order" :key="id" class="module-option">
            <label class="check"
              ><input
                type="checkbox"
                :checked="!hidden.includes(id)"
                @change="
                  hidden = hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id]
                "
              />{{ modules[id] }}</label
            >
            <button
              type="button"
              class="icon"
              :disabled="!i"
              :aria-label="'Subir ' + modules[id]"
              @click="move(i, -1)"
            >
              <ArrowUp />
            </button>
            <button
              type="button"
              class="icon"
              :disabled="i === order.length - 1"
              :aria-label="'Bajar ' + modules[id]"
              @click="move(i, 1)"
            >
              <ArrowDown />
            </button>
          </div>
        </div>
        <small v-if="hidden.length === order.length" role="alert"
          >Deja al menos un bloque visible.</small
        >
        <div class="actions">
          <button type="button" class="link" @click="reset">Restablecer</button>
          <button class="primary" :disabled="start >= end || hidden.length === order.length">
            Aplicar
          </button>
        </div>
      </form>
    </div>
  </dialog>
</template>
<style scoped>
.module-option {
  display: flex;
  align-items: center;
  border-bottom: 1px solid var(--line);
}
.module-option label {
  display: flex;
  align-items: center;
  flex: 1;
  min-height: 44px;
  cursor: pointer;
}
.module-option input {
  flex: none;
}
.actions {
  justify-content: space-between;
}
</style>
