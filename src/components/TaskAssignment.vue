<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { ArrowRightLeft } from 'lucide-vue-next';
import { useDaily } from '../stores/daily';
import { byDate, isBlocked, type Entry } from '../model';
import {
  assessLoad,
  assignmentOptions,
  loadLabel,
  remainingMinutes,
  minutesLabel,
  shortDate,
  type CapacityRow,
} from '../teamCapacity';

const props = defineProps<{ tasks: Entry[]; rows: CapacityRow[] }>();
const store = useDaily();
const taskId = ref('');
const to = ref('');
const saving = ref(false);
const ordered = computed(() => [...props.tasks].sort(byDate));
const task = computed(() => props.tasks.find((t) => t.id === taskId.value));
const source = computed(() => props.rows.find((r) => r.person.id === task.value?.person));
const afterRemoval = computed(
  () =>
    source.value &&
    assessLoad(
      source.value.days,
      source.value.assigned.filter((t) => t.id !== taskId.value)
    )
);
const options = computed(() => (task.value ? assignmentOptions(props.rows, task.value) : []));
const target = computed(() => options.value.find((x) => x.row.person.id === to.value));
const changed = ref(false);
const recipient = ref<HTMLSelectElement>();
async function compare(id: string) {
  if (saving.value) return;
  taskId.value = id;
  to.value = '';
  await nextTick();
  recipient.value?.focus();
}
defineExpose({ compare });
watch(taskId, () => {
  to.value = '';
  changed.value = false;
});
watch([taskId, () => task.value?.updated], ([id], [previousId, before]) => {
  if (id === previousId && before !== undefined && !saving.value && taskId.value) {
    to.value = '';
    changed.value = true;
  }
});
async function assign() {
  const current = task.value;
  const person = target.value?.row.person;
  if (!current || !person || saving.value || store.pending.has(current.id)) return;
  saving.value = true;
  const ok = await store.persist({ ...current, person: person.id }, 'Responsable actualizado');
  saving.value = false;
  if (ok) taskId.value = '';
}
</script>
<template>
  <section class="assignment">
    <h3><ArrowRightLeft />Distribuir tareas</h3>
    <div class="assignment-fields">
      <label
        >Tarea pendiente
        <select v-model="taskId" :disabled="saving">
          <option value="">Selecciona una tarea</option>
          <option v-for="t in ordered" :value="t.id" :key="t.id">
            {{ t.title }} ·
            {{
              rows.find((r) => r.person.id === t.person)?.person.title || 'Sin responsable activo'
            }}
          </option>
        </select>
      </label>
      <label
        >Nuevo responsable
        <select ref="recipient" v-model="to" :disabled="!options.length || saving">
          <option value="">
            {{ task && !options.length ? 'No hay otra persona activa' : 'Comparar integrantes' }}
          </option>
          <option
            v-for="option in options"
            :key="option.row.person.id"
            :value="option.row.person.id"
          >
            {{ option.row.person.title }} · {{ loadLabel(option.after)
            }}{{ option.after.unknown ? ' · Sin estimar ' + option.after.unknown : '' }}
          </option>
        </select>
      </label>
    </div>
    <p v-if="changed && !to" role="alert">
      La tarea cambió. Revisa la selección antes de asignarla.
    </p>
    <template v-if="task">
      <p>
        <strong>{{ task.title }}</strong> · Vence el {{ shortDate(task.date) }} ·
        {{ task.estimate ? minutesLabel(remainingMinutes(task)) + ' pendientes' : 'Sin estimar'
        }}{{ isBlocked(task, store.index) ? ' · Sigue bloqueada' : '' }}
      </p>
      <small
        >Las opciones muestran cómo quedaría cada persona tras la asignación, incluidos sus otros
        proyectos.</small
      >
    </template>
    <div v-if="target && task" class="assignment-preview" aria-live="polite">
      <p v-if="source && afterRemoval">
        <strong>{{ source.person.title }}</strong> · {{ loadLabel(source) }} →
        {{ loadLabel(afterRemoval) }}
      </p>
      <p>
        <strong>{{ target.row.person.title }}</strong> · {{ loadLabel(target.row) }} →
        {{ loadLabel(target.after) }}
      </p>
      <p v-if="target.after.shortfall" class="late">
        Con esta asignación habría sobrecarga desde el {{ shortDate(target.after.firstMiss) }}.
      </p>
      <p v-if="target.after.unknown || !target.after.capacity" class="assignment-caution">
        Comprueba la disponibilidad. Hay tareas sin estimar o no hay horas disponibles.
      </p>
      <div class="quick">
        <button class="secondary" :disabled="saving" @click="taskId = ''">Cancelar</button>
        <button class="primary" :disabled="saving || store.pending.has(task.id)" @click="assign">
          Confirmar asignación
        </button>
      </div>
    </div>
  </section>
</template>
