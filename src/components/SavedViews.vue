<script setup lang="ts">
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
const { settings: views, error } = useLocalSettings<SavedView[]>(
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
  const { proyecto, persona } = view.filters;
  return (
    (proyecto && !store.projects.some((x) => x.id === proyecto)) ||
    (persona && persona !== 'sin' && !store.people.some((x) => x.id === persona))
  );
}
function apply(view: SavedView) {
  if (unavailable(view)) return;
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
    if (!normalize(name.value) || duplicate.value) return;
    const view = {
      name: name.value.trim(),
      filters: edited.value && !updating.value ? edited.value.filters : current.value,
    };
    views.value = edited.value
      ? views.value.map((v, i) => (index.value === i ? view : v))
      : [...views.value, view];
  }
  dialog.value?.close();
  if (!error.value) store.notify(removing.value ? 'Vista eliminada' : 'Vista guardada');
}
</script>
<template>
  <div class="saved-views">
    <button class="link" @click="configure()"><Bookmark />Guardar vista</button>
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
      <button class="icon" :aria-label="'Editar vista ' + view.name" @click="configure(i)">
        <Pencil />
      </button>
    </div>
    <small v-if="views.some(unavailable)"
      >Una vista usa un proyecto o una persona que ya no está disponible. Edita sus filtros para
      volver a usarla.</small
    >
    <small role="alert" v-if="error">No se pudieron conservar las vistas en este navegador.</small>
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
            {{ removing ? 'Eliminar vista' : edited ? 'Editar vista' : 'Guardar vista' }}
          </h2>
          <button class="icon" aria-label="Cerrar configuración de vista" @click="dialog?.close()">
            <X />
          </button>
        </div>
        <form @submit.prevent="save">
          <p v-if="removing">
            ¿Eliminar la vista «{{ edited?.name }}»? Tus registros se conservarán.
          </p>
          <template v-else>
            <label
              >Nombre de la vista<input
                ref="input"
                v-model="name"
                maxlength="50"
                required
                placeholder="Ej. Revisión semanal"
            /></label>
            <small v-if="duplicate" role="alert">Ya existe una vista con ese nombre.</small>
            <label class="check" v-if="edited"
              ><input v-model="updating" type="checkbox" />Reemplazar con los filtros
              actuales</label
            >
            <small v-if="!edited || updating">{{
              scope === 'calendario'
                ? 'Se guardan el periodo y el proyecto. La fecha seleccionada se conserva al aplicar la vista.'
                : 'Se guarda la configuración actual de esta sección. Los resultados se actualizan al abrir la vista.'
            }}</small>
            <small v-else>Para cambiar solo el nombre, deja la casilla sin marcar.</small>
          </template>
          <div class="actions" v-if="removing">
            <button type="button" @click="removing = false">Cancelar</button>
            <button class="danger" type="submit">Sí, eliminar vista</button>
          </div>
          <div class="actions" v-else>
            <button v-if="edited" type="button" class="danger" @click="removing = true">
              <Trash2 />Eliminar vista
            </button>
            <button class="primary" :disabled="!normalize(name) || duplicate" type="submit">
              <Plus v-if="!edited" />{{ edited ? 'Guardar cambios' : 'Guardar vista' }}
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
