<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { useSearches } from '../stores/searches';
import { canSaveSearch, availableSearch } from '../search';
import { computed, ref, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Bookmark, Pencil, X, Plus, Trash2 } from 'lucide-vue-next';
import { normalize } from '../model';
import { useDaily } from '../stores/daily';
import { readViews, viewFilters, type SavedView, type ViewScope } from '../savedViews';
import { useLocalSettings } from '../composables/useLocalSettings';
import type { Period } from '../planning';

const props = defineProps<{ scope: ViewScope; project?: string; period?: Period }>();
const emit = defineEmits<{ calendar: [project: string, period: Period] }>();
const route = useRoute(),
  router = useRouter(),
  store = useDaily();
const searching = props.scope === 'buscar';
const searches = useSearches();
const noun = searching ? 'búsqueda' : 'vista';
const { settings: views, error } = searching
  ? storeToRefs(searches)
  : useLocalSettings<SavedView[]>(
      'views.' + props.scope + '.v1',
      () => [],
      (raw) => readViews(props.scope, raw)
    );
const current = computed(() =>
  viewFilters(
    props.scope,
    props.scope === 'calendario' ? { proyecto: props.project, periodo: props.period } : route.query
  )
);
const invalid = computed(
  () => searching && (!canSaveSearch(current.value) || !availableSearch(current.value, store.index))
);
const matches = (view: SavedView) => JSON.stringify(view.filters) === JSON.stringify(current.value);
const opened = ref(false);
const dialog = ref<HTMLDialogElement>();
const input = ref<HTMLInputElement>();
const name = ref('');
const index = ref(-1);
const updating = ref(false);
const removing = ref(false);
const duplicate = computed(() =>
  views.value.some((v, i) => i !== index.value && normalize(v.name) === normalize(name.value))
);
const edited = computed(() => views.value[index.value]);
function unavailable(view: SavedView) {
  if (searching) return !availableSearch(view.filters, store.index);
  const { proyecto, persona } = view.filters;
  return (
    (proyecto && !store.projects.some((x) => x.id === proyecto)) ||
    (persona && persona !== 'sin' && !store.people.some((x) => x.id === persona))
  );
}
function apply(view: SavedView) {
  if (unavailable(view)) return;
  if (searching) searches.remember(view.filters);
  if (props.scope === 'calendario')
    emit('calendar', view.filters.proyecto ?? '', view.filters.periodo as Period);
  else void router.push({ path: route.path, query: { ...view.filters } });
}
async function configure(i = -1) {
  index.value = i;
  name.value = edited.value?.name ?? '';
  updating.value = false;
  removing.value = false;
  opened.value = true;
  await nextTick();
  dialog.value?.showModal();
  input.value?.select();
}
function save() {
  if (removing.value) {
    views.value = views.value.filter((_, i) => i !== index.value);
  } else {
    if (
      !normalize(name.value) ||
      duplicate.value ||
      (invalid.value && (!edited.value || updating.value))
    )
      return;
    const view = {
      name: name.value.trim(),
      filters: edited.value && !updating.value ? edited.value.filters : current.value,
    };
    if (searching && (!edited.value || updating.value)) searches.remember(view.filters);
    views.value = edited.value
      ? views.value.map((v, i) => (index.value === i ? view : v))
      : [...views.value, view];
  }
  dialog.value?.close();
  if (!error.value)
    store.notify(
      (searching ? 'Búsqueda' : 'Vista') + (removing.value ? ' eliminada' : ' guardada')
    );
}
</script>
<template>
  <div class="saved-views">
    <button class="link" :disabled="invalid" @click="configure()">
      <Bookmark />Guardar {{ noun }}
    </button>
    <div
      v-for="(view, i) in views"
      :key="view.name"
      class="saved-view"
      :class="{ current: matches(view) }"
    >
      <button
        :title="view.name"
        :aria-pressed="matches(view)"
        :disabled="!!unavailable(view)"
        @click="apply(view)"
      >
        {{ view.name }}
      </button>
      <button class="icon" :aria-label="'Editar ' + noun + ' ' + view.name" @click="configure(i)">
        <Pencil />
      </button>
    </div>
    <small v-if="views.some(unavailable)"
      >Una {{ noun }} usa un proyecto o una persona que ya no está disponible. Edita sus filtros
      para volver a usarla.</small
    >
    <small role="alert" v-if="error"
      >No se pudieron conservar las {{ noun }}s en este navegador.</small
    >
    <dialog
      v-if="opened"
      @close="opened = false"
      ref="dialog"
      class="editor saved-editor"
      aria-labelledby="saved-title"
      @click.self="dialog?.close()"
    >
      <div class="dialog-body">
        <div class="panel-head">
          <h2 id="saved-title">
            {{ (removing ? 'Eliminar ' : edited ? 'Editar ' : 'Guardar ') + noun }}
          </h2>
          <button class="icon" aria-label="Cerrar configuración de vista" @click="dialog?.close()">
            <X />
          </button>
        </div>
        <form @submit.prevent="save">
          <p v-if="removing">
            ¿Eliminar la {{ noun }} «{{ edited?.name }}»? Tus registros se conservarán.
          </p>
          <template v-else>
            <label
              >Nombre de la {{ noun
              }}<input
                ref="input"
                v-model="name"
                maxlength="50"
                required
                placeholder="Ej. Revisión semanal"
            /></label>
            <small v-if="duplicate" role="alert">Ya existe una {{ noun }} con ese nombre.</small>
            <label class="check" v-if="edited"
              ><input v-model="updating" type="checkbox" />Reemplazar con los filtros
              actuales</label
            >
            <small v-if="searching && (!edited || updating)">{{
              invalid
                ? 'Elige un texto o filtros válidos antes de reemplazar la búsqueda.'
                : 'Se guardan el texto y los filtros en este navegador y en las copias de ajustes.'
            }}</small>
            <small v-else-if="!edited || updating">{{
              scope === 'calendario'
                ? 'Se guardan el periodo y el proyecto. La fecha seleccionada se conserva al aplicar la vista.'
                : 'Se guarda la configuración actual de esta sección. Los resultados se actualizan al abrir la vista.'
            }}</small>
            <small v-else>Para cambiar solo el nombre, deja la casilla sin marcar.</small>
          </template>
          <div class="actions" v-if="removing">
            <button type="button" @click="removing = false">Cancelar</button>
            <button class="danger" type="submit">Sí, eliminar {{ noun }}</button>
          </div>
          <div class="actions" v-else>
            <button v-if="edited" type="button" class="danger" @click="removing = true">
              <Trash2 />Eliminar {{ noun }}
            </button>
            <button
              class="primary"
              :disabled="!normalize(name) || duplicate || (invalid && (!edited || updating))"
              type="submit"
            >
              <Plus v-if="!edited" />{{ edited ? 'Guardar cambios' : 'Guardar ' + noun }}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  </div>
</template>
<style scoped>
.saved-views {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: -8px 0 16px;
}
.saved-views > .link {
  margin-right: 6px;
}
.saved-view {
  display: flex;
  max-width: 100%;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--panel);
  align-items: center;
}
.saved-view.current {
  background: var(--tint);
  color: var(--accent);
  border-color: var(--accent);
}
.saved-view button:first-child {
  font-size: 13px;
  overflow-wrap: anywhere;
}
.saved-view .icon {
  width: 36px;
  height: 36px;
}
.saved-view svg {
  width: 15px;
}
.saved-editor .check {
  display: flex;
  gap: 10px;
  align-items: center;
}
.saved-editor .actions {
  flex-wrap: wrap;
}
@media (max-width: 640px) {
  .saved-view .icon,
  .saved-view button:first-child {
    min-height: 44px;
  }
  .saved-view .icon {
    width: 44px;
  }
}
</style>
