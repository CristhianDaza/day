<script setup lang="ts">
import { computed, ref } from 'vue';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-vue-next';
import { day, type Entry } from '../model';
import { useDaily } from '../stores/daily';
import RecordList from './RecordList.vue';
const props = defineProps<{ rows: Entry[] }>();
defineEmits<{ create: [date: string] }>();
const store = useDaily();
const selected = ref(store.today);
const month = computed(() => new Date(selected.value.slice(0, 7) + '-01T12:00'));
const label = computed(() =>
  month.value.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' })
);
const dates = computed(() => {
  const offset = (month.value.getDay() + 6) % 7;
  const counts = new Map<string, number>();
  for (const x of props.rows) counts.set(x.date, (counts.get(x.date) ?? 0) + 1);
  return Array.from({ length: 42 }, (_, i) => {
    const date = day(i - offset, month.value.getTime());
    return {
      date,
      n: Number(date.slice(-2)),
      count: counts.get(date) ?? 0,
      other: date.slice(0, 7) !== selected.value.slice(0, 7),
    };
  });
});
function change(offset: number) {
  const start = new Date(month.value);
  start.setMonth(start.getMonth() + offset);
  selected.value = day(0, start.getTime());
}
</script>
<template>
  <section class="panel">
    <div class="panel-head">
      <h2>{{ label }}</h2>
      <div class="quick">
        <button class="icon" aria-label="Mes anterior" @click="change(-1)"><ChevronLeft /></button
        ><button @click="selected = store.today">Hoy</button
        ><button class="icon" aria-label="Mes siguiente" @click="change(1)">
          <ChevronRight />
        </button>
      </div>
    </div>
    <div class="month">
      <small v-for="name in ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']" :key="name">{{
        name
      }}</small>
      <button
        v-for="cell in dates"
        :key="cell.date"
        :aria-label="cell.date + ' · ' + cell.count + ' tareas'"
        :aria-pressed="selected === cell.date"
        :class="{ other: cell.other, today: cell.date === store.today }"
        @click="selected = cell.date"
      >
        {{ cell.n }}<b v-if="cell.count">{{ cell.count }}</b>
      </button>
    </div>
    <div class="panel-head">
      <h2>{{ selected.split('-').reverse().join('/') }}</h2>
      <button class="link" @click="$emit('create', selected)"><Plus />Agregar tarea</button>
    </div>
    <RecordList :rows="rows.filter((x) => x.date === selected)" empty="Sin tareas para este día." />
  </section>
</template>
