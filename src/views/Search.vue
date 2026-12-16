<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { ChevronDown, History, Search, SlidersHorizontal, X } from 'lucide-vue-next';
import {
  availableSearch,
  categories,
  category,
  findRecords,
  rangeError,
  searchFilters,
  searchLabel,
  type Category,
  type SearchFilters,
} from '../search';
import { useDaily } from '../stores/daily';
import { useSearches } from '../stores/searches';
import RecordList from '../components/RecordList.vue';
import SavedViews from '../components/SavedViews.vue';

const route = useRoute(),
  router = useRouter(),
  store = useDaily(),
  searches = useSearches();
const filters = computed(() => searchFilters(route.query));
const count = computed(
  () => Object.keys(filters.value).filter((k) => k !== 'q' && k !== 'fecha').length
);
const editing = ref(!filters.value.q || !!count.value);
const invalid = computed(() => rangeError(filters.value));
const missing = computed(() => !availableSearch(filters.value, store.index));
const results = computed(() => findRecords(store.current, store.index, filters.value));
const groups = computed(() => {
  const grouped = new Map<Category, typeof results.value>();
  for (const item of results.value) {
    const key = category(item);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(item);
  }
  return (Object.keys(categories) as Category[]).flatMap((key) => {
    const rows = grouped.get(key);
    return rows ? [{ key, label: categories[key], rows }] : [];
  });
});
const pageSize = 15;
const limits = ref<Partial<Record<Category, number>>>({});
watch(filters, () => {
  limits.value = {};
  if (invalid.value || missing.value || (!count.value && !filters.value.q)) editing.value = true;
});
function change(key: keyof SearchFilters, event: Event) {
  const value = (event.target as HTMLInputElement).value;
  const query = searchFilters({ ...filters.value, [key]: value });
  void router.replace({ path: '/buscar', query });
}
function reset() {
  void router.replace({ path: '/buscar', query: { q: filters.value.q } });
}
function repeat(f: SearchFilters) {
  searches.remember(f);
  editing.value = !!(f.tipo || f.proyecto || f.persona || f.desde || f.hasta);
  void router.replace({ path: '/buscar', query: { ...f } });
}
function remember() {
  searches.remember(filters.value);
}
</script>
<template>
  <div class="search-page">
    <div class="heading">
      <h1>Búsqueda</h1>
      <button
        type="button"
        class="secondary search-expand"
        :aria-expanded="editing"
        aria-controls="search-fields"
        @click="editing = !editing"
      >
        <SlidersHorizontal /> Filtros{{ count ? ' · ' + count : '' }}
      </button>
    </div>
    <div v-show="editing" class="panel search-fields" id="search-fields">
      <label
        >Tipo
        <select
          aria-label="Tipo de registro"
          :value="filters.tipo || ''"
          @change="change('tipo', $event)"
        >
          <option value="">Todos los tipos</option>
          <option v-for="(label, key) in categories" :key="key" :value="key">{{ label }}</option>
        </select>
      </label>
      <label
        >Proyecto
        <select
          aria-label="Proyecto de búsqueda"
          :value="filters.proyecto || ''"
          @change="change('proyecto', $event)"
        >
          <option value="">Todos los proyectos</option>
          <option
            v-if="filters.proyecto && !store.projects.some((x) => x.id === filters.proyecto)"
            :value="filters.proyecto"
          >
            No disponible
          </option>
          <option v-for="p in store.projects" :key="p.id" :value="p.id">{{ p.title }}</option>
        </select>
      </label>
      <label
        >Persona
        <select
          aria-label="Persona de búsqueda"
          :value="filters.persona || ''"
          @change="change('persona', $event)"
        >
          <option value="">Todas las personas</option>
          <option
            v-if="filters.persona && !store.people.some((x) => x.id === filters.persona)"
            :value="filters.persona"
          >
            No disponible
          </option>
          <option v-for="p in store.people" :key="p.id" :value="p.id">{{ p.title }}</option>
        </select>
      </label>
      <label
        >Desde<input
          type="date"
          aria-label="Buscar desde"
          :value="filters.desde || ''"
          @change="change('desde', $event)"
      /></label>
      <label
        >Hasta<input
          type="date"
          aria-label="Buscar hasta"
          :value="filters.hasta || ''"
          @change="change('hasta', $event)"
      /></label>
      <label v-if="filters.desde || filters.hasta"
        >Comparar con
        <select
          aria-label="Fecha de búsqueda"
          :value="filters.fecha || ''"
          @change="change('fecha', $event)"
        >
          <option value="">Fecha del registro</option>
          <option value="edicion">Última edición</option>
        </select>
      </label>
      <div class="filter-footer">
        <small v-if="filters.fecha">Se usa la última modificación en hora local.</small>
        <small v-else
          >El rango incluye ambos días. Los registros sin fecha solo aparecen al elegir Última
          edición.</small
        >
        <button v-if="count" class="link" @click="reset">Quitar filtros</button>
        <button
          v-if="count || filters.q"
          class="primary"
          :disabled="invalid || missing"
          @click="
            remember();
            editing = false;
          "
        >
          Ver resultados ({{ results.length }})
        </button>
      </div>
    </div>
    <div class="search-summary" v-if="filters.q || count">
      <span><Search />{{ searchLabel(filters, store.index) }}</span>
      <button v-if="count && !editing" class="link" @click="reset">Quitar filtros</button>
    </div>
    <SavedViews scope="buscar" />
    <details v-if="searches.recent.length" class="search-history">
      <summary>
        <History />Recientes en esta pestaña · {{ searches.recent.length }} <ChevronDown />
      </summary>
      <div v-for="(item, i) in searches.recent" :key="JSON.stringify(item)" class="history-line">
        <button :disabled="!availableSearch(item, store.index)" @click="repeat(item)">
          {{ searchLabel(item, store.index) }}
        </button>
        <button
          class="icon"
          :aria-label="'Quitar del historial ' + searchLabel(item, store.index)"
          @click="searches.forget(i)"
        >
          <X />
        </button>
      </div>
      <button class="link" @click="searches.forget()">Borrar historial</button>
    </details>
    <small v-if="searches.historyError" role="alert"
      >No se pudo actualizar el historial de esta pestaña.</small
    >
    <p role="alert" v-if="invalid">La fecha inicial debe ser anterior o igual a la fecha final.</p>
    <p role="alert" v-else-if="missing">
      El proyecto o la persona ya no está disponible. Cambia los filtros para continuar.
    </p>
    <p v-else-if="!filters.q && !count" class="panel empty">
      Escribe en la barra superior o elige un filtro. También puedes abrir una búsqueda guardada.
    </p>
    <template v-else>
      <p class="search-total" role="status">
        {{ results.length }} {{ results.length === 1 ? 'resultado' : 'resultados' }}
      </p>
      <p v-if="!results.length" class="panel empty">
        No encontramos coincidencias. Prueba con otra palabra o amplía los filtros.
      </p>
      <details class="panel search-group" v-for="group in groups" :key="group.key" open>
        <summary>
          {{ group.label }} <small>{{ group.rows.length }}</small><ChevronDown />
        </summary>
        <RecordList
          :rows="group.rows.slice(0, limits[group.key] ?? pageSize)"
          :query="filters.q"
          @opened="remember"
        />
        <button
          class="add"
          v-if="group.rows.length > (limits[group.key] ?? pageSize)"
          @click="limits[group.key] = (limits[group.key] ?? pageSize) + pageSize"
        >
          Ver más · {{ group.label }}
        </button>
      </details>
    </template>
  </div>
</template>
