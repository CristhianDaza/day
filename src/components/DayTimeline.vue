<script setup lang="ts">
import { computed } from 'vue';
import { useDaily } from '../stores/daily';
import { duration, startTime } from '../planning';
import { durationText, workToday } from '../productivity';
import { meetingState, type Entry } from '../model';

const props = defineProps<{
  blocks: { from: number; until: number; task?: Entry }[];
  breaks: { from: number; until: number }[];
  slots: { start: number; end: number }[];
}>();
const store = useDaily();
const time = (value: number) => new Date(value).toTimeString().slice(0, 5);
type Moment = { key: string; at: number; title: string; description: string; item?: Entry };
const moments = computed(() => {
  const rows: Moment[] = [{ key: 'now', at: store.now, title: 'Ahora', description: '' }];
  for (const item of store.current) {
    if (
      item.kind !== 'Reunión' ||
      item.date !== store.today ||
      !item.time ||
      meetingState(item) === 'Cancelada'
    )
      continue;
    rows.push({
      key: item.id,
      at: startTime(item),
      title: item.title,
      description: meetingState(item) + ' · ' + durationText(duration(item) * 60),
      item,
    });
  }
  for (const { task, log } of workToday(store.items, store.today)) {
    rows.push({
      key: task.id + log.id,
      at: log.at,
      title: task.title,
      description: log.mode + ' · ' + durationText(log.seconds),
      item: task,
    });
  }
  for (const block of props.blocks) {
    if (block.task)
      rows.push({
        key: 'plan-' + block.from,
        at: block.from,
        title: block.task.title,
        description: 'Bloque planificado hasta las ' + time(block.until),
        item: block.task,
      });
  }
  for (const pause of props.breaks) {
    rows.push({
      key: 'break-' + pause.from,
      at: pause.from,
      title: 'Descanso hasta las ' + time(pause.until),
      description: '',
    });
  }
  for (const slot of props.slots) {
    if (slot.end - slot.start < 60000) continue;
    rows.push({
      key: 'slot-' + slot.start,
      at: slot.start,
      title: 'Libre hasta las ' + time(slot.end),
      description: '',
    });
  }
  return rows.sort((a, b) => a.at - b.at);
});
</script>
<template>
  <ol aria-label="Línea de tiempo" class="day-log">
    <li
      v-for="moment in moments"
      :key="moment.key"
      :class="{ now: moment.key === 'now', free: !moment.item }"
    >
      <time>{{ time(moment.at) }}</time>
      <button v-if="moment.item" @click="store.edit(moment.item)">
        <strong>{{ moment.title }}</strong><small>{{ moment.description }}</small>
      </button>
      <span v-else>{{ moment.title }}</span>
    </li>
  </ol>
</template>
<style scoped>
.day-log {
  margin: 0;
  padding: 0 0 12px;
  list-style: none;
}
li {
  display: grid;
  grid-template-columns: 60px minmax(0, 1fr);
  align-items: center;
  gap: 16px;
  font-size: 13px;
  color: var(--muted);
}
li button,
li span {
  border-radius: 0;
  display: grid;
  justify-content: start;
  padding: 10px 0;
  gap: 2px;
}
li button {
  color: var(--text);
}
time {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-variant-numeric: tabular-nums;
}
time::after {
  content: '';
  border-radius: 50%;
  width: 8px;
  height: 8px;
  background: var(--accent);
}
.free time::after {
  background: var(--green);
}
.now {
  color: var(--accent);
  font-weight: 650;
}
.now time::after {
  background: var(--accent);
  box-shadow: 0 0 0 4px var(--tint);
}
</style>
