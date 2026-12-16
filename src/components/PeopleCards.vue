<script setup lang="ts">
import { computed } from 'vue';
import { Star, MessagesSquare } from 'lucide-vue-next';
import { pending, isBlocked, type Entry } from '../model';
import { useDaily } from '../stores/daily';
import { absenceOn } from '../schedule';
import { fromTemplate } from '../workflow';
const store = useDaily();
const props = defineProps<{ rows: Entry[] }>();
const cards = computed(() => {
  const tasks = new Map<string, Entry[]>();
  for (const x of store.current) {
    if (x.kind !== 'Tarea' || !x.person || !pending(x)) continue;
    const list = tasks.get(x.person) ?? [];
    list.push(x);
    tasks.set(x.person, list);
  }
  return props.rows.map((person) => {
    const list = tasks.get(person.id) ?? [];
    return {
      person,
      absence: absenceOn(person.availability, store.today),
      count: list.length,
      blocked: list.filter((x) => isBlocked(x, store.index)).length,
    };
  });
});
</script>
<template>
  <div class="projects">
    <article
      v-for="{ person, count, blocked, absence } in cards"
      :key="person.id"
      class="person-card panel"
    >
      <RouterLink :to="'/equipo/' + person.id">
        <img v-if="person.photo" class="avatar" :src="person.photo" alt="" /><span
          v-else
          class="avatar"
          >{{
            person.title
              .split(/\s+/)
              .slice(0, 2)
              .map((w) => w[0])
              .join('')
              .toUpperCase()
          }}</span
        >
        <h2>{{ person.title }}</h2>
        <small>{{ person.role || person.details || 'Sin rol definido' }}</small>
        <div class="chips">
          <small>{{ count }} pendientes</small
          ><small v-if="blocked" class="late">{{ blocked }} con bloqueo</small>
        </div>
        <small v-if="absence" class="late"
          >Ausente hasta el {{ absence.end.split('-').reverse().join('/') }}</small
        >
        <small v-if="person.followUp" :class="{ late: person.followUp <= store.today }"
          >Seguimiento · {{ person.followUp.split('-').reverse().join('/') }}</small
        >
      </RouterLink>
      <button
        class="icon"
        :aria-label="'Favorito ' + person.title"
        :aria-pressed="!!person.favorite"
        @click="store.favorite(person)"
      >
        <Star />
      </button>
      <button
        class="add"
        @click="
          store.edit(
            fromTemplate(
              '1:1',
              person,
              person.followUp && person.followUp > store.today ? person.followUp : store.today
            )
          )
        "
      >
        <MessagesSquare />Programar 1:1
      </button>
    </article>
  </div>
  <button class="link" @click="store.create('Persona')">Agregar persona</button>
</template>
