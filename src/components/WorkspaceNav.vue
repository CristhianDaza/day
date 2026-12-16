<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ChevronDown, Star, LayoutGrid } from 'lucide-vue-next';
import WorkspaceMode from './WorkspaceMode.vue';
import { essentials, navigationAreas, sections, sectionFor } from '../navigation';
import { useDaily } from '../stores/daily';
import { useOrientation } from '../help/orientation';
import { storeToRefs } from 'pinia';
import { useNavigation } from '../stores/navigation';

defineProps<{ compact: boolean }>();
const emit = defineEmits<{ close: [] }>();
const store = useDaily(),
  route = useRoute(),
  tour = useOrientation();
const navigation = useNavigation();
const { settings, error, shortcuts } = storeToRefs(navigation);
const expanded = ref(false);
watch([() => route.path, () => settings.value.essential], () => {
  expanded.value = false;
});
const pinned = computed(() =>
  store.current
    .filter((x) => x.favorite && ['Proyecto', 'Nota'].includes(x.kind))
    .sort((a, b) => b.updated - a.updated)
);
const showAll = ref(false);
const history = ref<{ path: string; url: string; id: string }[]>([]);
watch(
  () => route.fullPath,
  () => {
    if (tour.origin || route.path === '/buscar') return;
    history.value = [
      { path: route.path, url: route.fullPath, id: String(route.params.id ?? '') },
      ...history.value.filter((x) => x.path !== route.path),
    ].slice(0, 6);
  },
  { immediate: true }
);
const recent = computed(() =>
  history.value
    .filter((x) => x.path !== route.path && !settings.value.stars.includes(x.url))
    .slice(0, 5)
    .flatMap((item) => {
      const record = item.id ? store.index.get(item.id) : null;
      const link =
        record && !record.archived && !record.deletedAt
          ? { label: record.title, icon: sectionFor(record.kind).icon }
          : sections.find((s) => s.path === item.path);
      return link ? [{ ...link, url: item.url }] : [];
    })
);
function toggle(list: string[], key: string) {
  const i = list.indexOf(key);
  if (i === -1) list.push(key);
  else list.splice(i, 1);
}
const active = (path: string) =>
  route.path === path || (path !== '/' && route.path.startsWith(path + '/'));
const groups = computed(() => {
  const { essential, home, stars } = settings.value;
  const available = (path: string) => !stars.includes(path);
  const areas =
    essential && !expanded.value
      ? [
          {
            label: 'Día a día',
            links: sections.filter(
              (s) =>
                s.path !== '/preferencias' &&
                (essentials.includes(s.path) || home === s.path || active(s.path))
            ),
          },
        ]
      : navigationAreas;
  const result = areas
    .map((area) => ({ ...area, links: area.links.filter((s) => available(s.path)) }))
    .filter((area) => area.links.length);
  if (shortcuts.value.length || pinned.value.length)
    result.unshift({ label: 'Accesos rápidos', links: shortcuts.value });
  return result;
});
</script>
<template>
  <nav aria-label="Secciones">
    <small v-if="error" role="alert">No se pudo guardar el menú.</small>
    <WorkspaceMode v-if="!compact" />
    <button
      v-if="settings.essential"
      class="browse-sections"
      :aria-expanded="expanded"
      :aria-label="expanded ? 'Volver a esenciales' : 'Ver todas las secciones'"
      :title="expanded ? 'Volver a esenciales' : 'Ver todas las secciones'"
      @click="expanded = !expanded"
    >
      <LayoutGrid /><span v-if="!compact">{{
        expanded ? 'Volver a esenciales' : 'Ver todas las secciones'
      }}</span>
    </button>
    <div v-for="group in groups" :key="group.label" class="nav-group">
      <button
        class="eyebrow"
        :aria-expanded="!settings.closed.includes(group.label)"
        @click="toggle(settings.closed, group.label)"
      >
        {{ group.label }}<ChevronDown />
      </button>
      <div v-show="compact || !settings.closed.includes(group.label)">
        <div class="nav-item" v-for="link in group.links" :key="link.path">
          <RouterLink
            :to="link.path"
            :class="{ selected: active(link.path) }"
            :title="link.label"
            :aria-label="link.label"
            @click="emit('close')"
          >
            <component :is="link.icon" /><span>{{ link.label }}</span>
            <b v-if="link.kind === 'Tarea' && store.pendingTasks">{{ store.pendingTasks }}</b>
          </RouterLink>
          <button
            class="icon pin-page"
            :aria-label="
              (settings.stars.includes(link.path) ? 'Desfijar sección ' : 'Fijar sección ') +
              link.label
            "
            :title="
              settings.stars.includes(link.path) ? 'Quitar de accesos rápidos' : 'Fijar sección'
            "
            :aria-pressed="settings.stars.includes(link.path)"
            @click="navigation.toggleStar(link.path)"
          >
            <Star />
          </button>
        </div>
        <template v-if="group.label === 'Accesos rápidos'">
          <template v-for="x in showAll || compact ? pinned : pinned.slice(0, 4)" :key="x.id">
            <RouterLink
              v-if="x.kind === 'Proyecto'"
              class="pinned"
              :to="'/proyectos/' + x.id"
              :title="x.title"
              :aria-label="x.title"
              @click="emit('close')"
              ><component :is="sectionFor(x.kind).icon" /><span>{{ x.title }}</span></RouterLink
            >
            <button
              v-else
              class="pinned"
              :title="x.title"
              :aria-label="x.title"
              @click="
                emit('close');
                store.edit(x);
              "
            >
              <component :is="sectionFor(x.kind).icon" /><span>{{ x.title }}</span>
            </button>
          </template>
          <button
            class="link more-pins"
            v-if="pinned.length > 4 && !compact"
            @click="showAll = !showAll"
          >
            {{ showAll ? 'Mostrar menos' : 'Ver todos (' + pinned.length + ')' }}
          </button>
        </template>
      </div>
    </div>
    <div class="nav-group" v-if="recent.length && !compact && !settings.essential">
      <button
        class="eyebrow"
        :aria-expanded="!settings.closed.includes('Recientes')"
        @click="toggle(settings.closed, 'Recientes')"
      >
        Recientes<ChevronDown />
      </button>
      <div v-show="!settings.closed.includes('Recientes')">
        <RouterLink
          class="recent-page"
          v-for="item in recent"
          :key="item.url"
          :to="item.url"
          :title="item.label"
          @click="emit('close')"
          ><component :is="item.icon" /><span>{{ item.label }}</span></RouterLink
        >
      </div>
    </div>
  </nav>
</template>
