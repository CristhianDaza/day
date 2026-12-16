<script setup lang="ts">
import { computed, ref } from 'vue';
import { CalendarClock } from 'lucide-vue-next';
import { useDaily } from '../stores/daily';
import { useDashboard } from '../stores/dashboard';
import { nextWorkday } from '../dayPlanner';
import { moveOverdue, shortDate } from '../weeklyReview';
import { isBlocked, type Entry } from '../model';
const props = defineProps<{ rows: Entry[] }>();
const store = useDaily();
const dashboard = useDashboard();
const editing = ref('');
const date = ref('');
const original = ref(0);
const saving = ref(false);
const failed = ref(false);
const next = computed(() => nextWorkday(store.today, dashboard.settings));
const task = computed(() => props.rows.find((x) => x.id === editing.value));
const preview = computed(() => task.value && moveOverdue(task.value, date.value, store.today));
function begin(row: Entry) {
  editing.value = editing.value === row.id ? '' : row.id;
  failed.value = false;
  original.value = row.updated;
  date.value = next.value;
}
async function apply() {
  if (saving.value || !preview.value || task.value?.updated !== original.value) return;
  failed.value = false;
  saving.value = true;
  try {
    if (await store.persist(preview.value, 'Vencimiento reprogramado')) editing.value = '';
    else failed.value = true;
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <p v-if="!rows.length" class="review-empty">No tienes tareas vencidas.</p>
  <div v-for="row in rows" :key="row.id" class="review-late">
    <div class="review-line">
      <button class="review-name" @click="store.edit(row)">
        <strong>{{ row.title }}</strong>
        <small
          >Venció el {{ row.date.split('-').reverse().join('/') }} ·
          {{ store.index.get(row.person)?.title || 'Sin asignar'
          }}{{ isBlocked(row, store.index) ? ' · Bloqueada' : '' }}</small
        >
      </button>
      <button
        class="secondary"
        :disabled="saving"
        :aria-expanded="editing === row.id"
        :aria-label="
          (editing === row.id ? 'Cancelar reprogramación de ' : 'Reprogramar ') + row.title
        "
        @click="begin(row)"
      >
        <CalendarClock />{{ editing === row.id ? 'Cancelar' : 'Reprogramar' }}
      </button>
    </div>
    <form v-if="editing === row.id" class="review-move" @submit.prevent="apply">
      <label
        >Nuevo vencimiento<input
          v-model="date"
          type="date"
          :min="store.today"
          required
          :disabled="saving"
      /></label>
      <div class="quick">
        <button type="button" class="secondary" :disabled="saving" @click="date = store.today">
          Hoy
        </button>
        <button type="button" class="secondary" :disabled="saving" @click="date = next">
          Próximo día laboral · {{ shortDate(next) }}
        </button>
      </div>
      <p v-if="row.updated !== original" role="alert">
        La tarea cambió. Cancela y vuelve a abrir la reprogramación.
      </p>
      <p v-else-if="!preview" role="alert">Elige hoy o una fecha posterior.</p>
      <div v-else class="review-preview" aria-live="polite">
        <span v-if="preview.start">Inicio · {{ preview.start }}</span>
        <span v-if="preview.reminder">Recordatorio · {{ preview.reminder.replace('T', ' ') }}</span>
        <span>Vencimiento · {{ preview.date }}</span>
        <small v-if="preview.reminder && Date.parse(preview.reminder) <= store.now"
          >El recordatorio quedará en el pasado. Abre la tarea para elegir otra hora.</small
        >
      </div>
      <p v-if="failed && row.updated === original" role="alert">
        No se guardó el cambio. Revisa el aviso y vuelve a intentarlo.
      </p>
      <button
        class="primary"
        :disabled="saving || !preview || row.updated !== original || store.pending.has(row.id)"
      >
        Guardar fecha
      </button>
    </form>
  </div>
</template>
