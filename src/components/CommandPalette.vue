<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useSearches } from '../stores/searches';
import { availableSearch, category, searchLabel, type SearchFilters } from '../search';
import SearchMatch from './SearchMatch.vue';
import {
  Bookmark,
  History,
  SlidersHorizontal,
  Sparkles,
  ArrowRight,
  Plus,
  Search,
  X,
  Inbox,
  type LucideIcon,
} from 'lucide-vue-next';
import { kinds, normalize, search, type Kind } from '../model';
import { sectionFor, sections } from '../navigation';
import { useDaily } from '../stores/daily';

const emit = defineEmits<{ create: [kind: Kind]; capture: [smart: boolean] }>();
const searches = useSearches();
const router = useRouter(),
  store = useDaily();
const dialog = ref<HTMLDialogElement>(),
  input = ref<HTMLInputElement>();
const query = ref(''),
  selected = ref(0);
const open = ref(false);
type Command = { label: string; type: string; icon: LucideIcon; run: () => void };
function runSearch(filters: SearchFilters) {
  searches.remember(filters);
  void router.push({ path: '/buscar', query: { ...filters } });
}
const actions: Command[] = [
  {
    label: 'Búsqueda avanzada',
    type: 'Filtros',
    icon: SlidersHorizontal,
    run: () => runSearch({}),
  },
  { label: 'Capturar idea', type: 'Bandeja', icon: Inbox, run: () => emit('capture', false) },
  {
    label: 'Captura inteligente',
    type: 'Acción',
    icon: Sparkles,
    run: () => emit('capture', true),
  },
  ...kinds.map((kind) => ({
    label: 'Crear ' + kind.toLowerCase(),
    type: 'Acción',
    icon: Plus,
    run: () => emit('create', kind),
  })),
];
const pages: Command[] = sections.map((s) => ({
  label: s.label,
  type: 'Página',
  icon: s.icon,
  run: () => router.push(s.path),
}));
const options = computed<Command[]>(() => {
  if (!open.value) return [];
  const q = normalize(query.value);
  const saved: Command[] = searches.settings
    .filter((v) => availableSearch(v.filters, store.index))
    .map((v) => ({
      label: v.name,
      type: 'Guardada',
      icon: Bookmark,
      run: () => runSearch(v.filters),
    }));
  if (!q) {
    const recent: Command[] = searches.recent
      .filter((f) => availableSearch(f, store.index))
      .slice(0, 3)
      .map((f) => ({
        label: searchLabel(f, store.index),
        type: 'Reciente',
        icon: History,
        run: () => runSearch(f),
      }));
    return [actions[0], ...saved.slice(0, 4), ...recent, ...actions.slice(1), ...pages];
  }
  const matches = (item: Command) => normalize(item.label).includes(q);
  const records = search(store.current, store.index, q);
  const results: Command[] = records.slice(0, 6).map((x) => ({
    label: x.title,
    type: category(x),
    icon: sectionFor(x.kind).icon,
    run: () => {
      searches.remember({ q: query.value });
      if (x.kind === 'Persona' || x.kind === 'Proyecto')
        void router.push(sectionFor(x.kind).path + '/' + x.id);
      else store.edit(x);
    },
  }));
  const all: Command = {
    label: 'Ver resultados de búsqueda',
    type: String(records.length),
    icon: ArrowRight,
    run: () => runSearch({ q: query.value.trim() }),
  };
  return [
    ...pages.filter(matches),
    ...actions.filter(matches),
    ...saved.filter(matches),
    ...results,
    all,
  ];
});
watch(query, () => {
  selected.value = 0;
  dialog.value?.querySelector('.commands')?.scrollTo?.(0, 0);
});
async function show() {
  query.value = '';
  selected.value = 0;
  open.value = true;
  await nextTick();
  dialog.value?.showModal();
  input.value?.focus();
}
function move(delta: number) {
  selected.value = (selected.value + delta + options.value.length) % options.value.length;
  document.getElementById('cmd-' + selected.value)?.scrollIntoView?.({ block: 'nearest' });
}
function choose(command?: Command) {
  if (!command) return;
  dialog.value?.close();
  command.run();
  query.value = '';
}
defineExpose({ show });
</script>
<template>
  <dialog
    v-if="open"
    ref="dialog"
    class="palette"
    aria-label="Paleta de comandos"
    @close="open = false"
    @click.self="dialog?.close()"
  >
    <div>
      <div class="command-input">
        <Search />
        <input
          ref="input"
          type="text"
          placeholder="Busca o escribe una acción"
          aria-label="Buscar registros, páginas y acciones"
          role="combobox"
          aria-controls="commands"
          aria-expanded="true"
          aria-autocomplete="list"
          :aria-activedescendant="'cmd-' + selected"
          v-model="query"
          @keydown.down.prevent="move(1)"
          @keydown.up.prevent="move(-1)"
          @keydown.enter.prevent="!$event.isComposing && choose(options[selected])"
        />
        <button class="icon" aria-label="Cerrar comandos" @click="dialog?.close()"><X /></button>
      </div>
      <div class="commands" id="commands" role="listbox" aria-label="Comandos">
        <button
          v-for="(item, i) in options"
          :key="i"
          :id="'cmd-' + i"
          role="option"
          :aria-selected="selected === i"
          tabindex="-1"
          @click="choose(item)"
        >
          <component :is="item.icon" /><span
            ><SearchMatch v-if="query" :text="item.label" :query="query" /><template v-else>{{
              item.label
            }}</template></span
          ><small>{{ item.type }}</small>
        </button>
      </div>
    </div>
  </dialog>
</template>
<style scoped>
.palette {
  padding: 0;
  width: min(560px, 94vw);
  max-width: 100%;
  border-radius: 18px;
  margin: 10dvh auto auto;
  overflow: hidden;
  box-shadow: 0 18px 82px #090b2040;
}
.command-input,
.commands button {
  display: flex;
  gap: 12px;
  align-items: center;
}
.command-input {
  border-bottom: 1px solid var(--line);
  padding: 10px 14px;
  color: var(--accent);
}
.command-input input {
  flex: 1;
  outline: none;
  color: var(--text);
  font-size: 16px;
}
.commands {
  max-height: min(58dvh, 480px);
  padding: 8px;
  overflow: auto;
  overscroll-behavior: contain;
}
.commands button {
  width: 100%;
  min-height: 44px;
  justify-content: flex-start;
}
.commands button[aria-selected='true'] {
  background: var(--tint);
  color: var(--accent);
}
.commands span {
  flex: 1;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.commands small {
  font-weight: 400;
}
</style>
