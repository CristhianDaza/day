<script setup lang="ts">
import { computed, ref, nextTick, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  Search,
  ArrowLeft,
  ArrowRight,
  X,
  BookOpen,
  Compass,
  ListChecks,
  Users,
  NotebookPen,
  CalendarDays,
  Plug,
  Settings,
  Route,
  LifeBuoy,
  House,
} from 'lucide-vue-next';
import { byId, groups, articles, searchHelp, type Group } from '../help/catalog';
import Guide from '../help/Guide.vue';
import { helpLink } from '../help/topics';
import Welcome from '../help/Welcome.vue';
const icons = {
  inicio: Compass,
  espacio: House,
  trabajo: ListChecks,
  equipo: Users,
  conocimiento: NotebookPen,
  plan: CalendarDays,
  conexiones: Plug,
  datos: Settings,
  guias: Route,
  soporte: LifeBuoy,
};
const router = useRouter(),
  route = useRoute();
const groupNames = Object.keys(groups) as Group[];
const id = computed(() => String(route.query.guia ?? ''));
const current = computed(() => byId.get(id.value));
const group = computed(() => groupNames.find((key) => key === route.query.categoria));
const query = ref('');
watch(
  () => route.query.consulta,
  (value) => (query.value = typeof value === 'string' ? value : ''),
  { immediate: true }
);
const results = computed(() => searchHelp(query.value, group.value));
const sections = computed(() =>
  groupNames
    .map((key) => ({ key, items: results.value.filter((x) => x.group === key) }))
    .filter((g) => g.items.length)
);
const home = computed(() => !query.value.trim() && !group.value);
const link = (guia?: string) => ({
  path: '/ayuda',
  query: { guia, categoria: group.value, consulta: query.value.trim() || undefined },
});
function filter(categoria?: Group, consulta = query.value) {
  query.value = consulta;
  void router.replace({ path: '/ayuda', query: { categoria, consulta: consulta || undefined } });
}
const reader = ref<HTMLElement>();
watch(id, async () => {
  await nextTick();
  reader.value?.querySelector<HTMLElement>('.guide-title')?.focus({ preventScroll: true });
});
</script>
<template>
  <div class="help">
    <div v-if="id" ref="reader" class="reading">
      <RouterLink :to="link()" class="link back"
        ><ArrowLeft />{{ home ? 'Ayuda y guías' : 'Volver a los resultados' }}</RouterLink
      >
      <Guide v-if="current" :article="current" class="panel" />
      <div v-else class="panel empty">
        Esta guía no está disponible. Vuelve al índice para buscar otra.
      </div>
    </div>
    <template v-else>
      <section class="help-cover">
        <h1><BookOpen /> Ayuda y guías</h1>
        <p>Busca una función o aprende a realizar una tarea paso a paso.</p>
        <div class="manual-search">
          <Search /><input
            aria-label="Buscar en la ayuda"
            type="search"
            placeholder="¿Cómo preparo mi Daily?"
            :value="query"
            @input="filter(group, ($event.target as HTMLInputElement).value)"
            @keydown.esc.prevent="filter(group, '')"
          />
          <button
            v-if="query"
            class="icon"
            aria-label="Limpiar búsqueda de ayuda"
            @click="filter(group, '')"
          >
            <X />
          </button>
        </div>
      </section>
      <div v-if="home" class="suggested">
        <RouterLink :to="helpLink('inicio')"><Compass />Empieza aquí</RouterLink>
        <button @click="filter('guias')"><Route />Guías prácticas</button>
        <RouterLink :to="helpLink('lider')"><Users />Para líderes técnicos</RouterLink>
        <RouterLink :to="helpLink('preguntas')"><LifeBuoy />Preguntas frecuentes</RouterLink>
      </div>
      <Welcome v-if="home" center />
      <div class="help-filters">
        <label
          >Categoría<select
            :value="group ?? ''"
            @change="filter((($event.target as HTMLSelectElement).value as Group) || undefined)"
          >
            <option value="">Todas las categorías</option>
            <option v-for="key in groupNames" :key="key" :value="key">{{ groups[key] }}</option>
          </select></label
        >
        <small role="status">{{ results.length }} de {{ articles.length }} guías</small>
      </div>
      <div v-if="!results.length" class="panel empty">
        <p>Sin resultados. Prueba con «agenda» o «respaldo».</p>
        <button class="link" @click="filter(undefined, '')">Ver todas las guías</button>
      </div>
      <div v-else-if="query.trim()" class="matches panel">
        <RouterLink v-for="item in results" :key="item.id" class="match" :to="link(item.id)">
          <div>
            <small>{{ groups[item.group] }}</small>
            <h2>{{ item.title }}</h2>
            <p>{{ item.summary }}</p>
          </div>
          <ArrowRight />
        </RouterLink>
      </div>
      <div v-else class="guide-grid">
        <section v-for="{ key, items } in sections" :key="key" class="panel">
          <h2>
            <span class="type-icon"><component :is="icons[key]" /></span>{{ groups[key] }}
          </h2>
          <RouterLink v-for="item in items" :key="item.id" class="guide-row" :to="link(item.id)"
            >{{ item.title }}<ArrowRight
          /></RouterLink>
        </section>
      </div>
    </template>
  </div>
</template>
<style scoped>
.help {
  max-width: 1120px;
  margin: auto;
}
.suggested {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 18px;
}
.suggested :is(a, button) {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 10px 12px;
  font-weight: 550;
  color: var(--accent);
  background: var(--tint);
  border-radius: 10px;
  font-size: 13px;
}
.suggested :is(a, button):hover {
  box-shadow: inset 0 0 0 1px var(--accent);
}
.suggested svg {
  width: 16px;
}
@media (max-width: 640px) {
  .suggested {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .suggested :is(a, button) {
    padding: 8px;
    justify-content: flex-start;
    min-height: 44px;
    font-size: 12px;
  }
}
.help-cover {
  padding: clamp(18px, 3vw, 34px);
  background: radial-gradient(ellipse at top right, var(--tint), transparent 86%), var(--panel);
  border: 1px solid var(--line);
  border-radius: 18px;
  margin-bottom: 18px;
}
.help-cover h1,
.manual-search,
.help-filters,
.help-filters label,
.match,
.guide-row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.help-cover h1 svg {
  color: var(--accent);
  width: 1em;
  height: 1em;
}
.help-cover p {
  margin: 8px 0 20px;
}
.manual-search {
  max-width: 720px;
  border: 1px solid var(--line);
  background: var(--field);
  border-radius: 12px;
  padding-inline: 15px 6px;
  color: var(--muted);
}
.manual-search:focus-within {
  outline: 2px solid var(--accent);
}
.manual-search input {
  flex: 1;
  color: var(--text);
  font-size: 16px;
  height: 50px;
  outline: none;
}
.manual-search input::-webkit-search-cancel-button {
  display: none;
}
.help-filters {
  justify-content: space-between;
  flex-wrap: wrap;
  margin: 22px 0 14px;
}
.help-filters label {
  font-size: 14px;
  color: var(--muted);
  flex-wrap: wrap;
}
.help-filters select {
  width: auto;
  max-width: 100%;
  background: var(--panel);
}
.guide-grid {
  display: grid;
  gap: var(--gap);
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 315px), 1fr));
}
.guide-grid section {
  padding: 18px;
}
.guide-grid h2 {
  margin-bottom: 12px;
}
.guide-row,
.match {
  justify-content: space-between;
  padding: 10px 8px;
  font-size: 14px;
  min-height: 44px;
  overflow-wrap: anywhere;
  border-radius: 9px;
}
.guide-row svg,
.match svg {
  color: var(--muted);
  width: 16px;
}
.guide-row:hover,
.match:hover {
  background: var(--tint);
  color: var(--accent);
}
.matches {
  padding: 8px;
}
.match {
  padding: 16px;
}
.match h2 {
  margin: 4px 0;
  font-size: 17px;
}
.reading {
  max-width: 800px;
  margin: auto;
}
.reading .manual {
  padding: clamp(18px, 4vw, 46px);
}
.help .empty {
  flex-direction: column;
}
</style>
