<script setup lang="ts">
import HelpButton from './help/HelpButton.vue';
import { pageTopics } from './help/topics';
import { useOrientation } from './help/orientation';
import { defineAsyncComponent, computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  Menu,
  Search,
  Plus,
  PanelLeftOpen,
  PanelLeftClose,
  Check,
  CloudCheck,
  CloudOff,
  X,
  Layers,
  LogOut,
  Settings,
  LoaderCircle,
} from 'lucide-vue-next';
import { useProjectScope } from './composables/useProjectScope';
import { useTaskCreation } from './composables/useTaskCreation';
import { useDaily } from './stores/daily';
import { usePreferences } from './stores/preferences';
import Conflicts from './components/Conflicts.vue';
import { demo, logout, conflicts, flush } from './services/records';
import { updateReady } from './services/install';
import { makeTemplate, makeSprint } from './productivity';
import FocusStatus from './components/FocusStatus.vue';
import { useFocus } from './stores/focus';
import QuickActions from './components/QuickActions.vue';
import { sections, sectionFor } from './navigation';
import EntryEditor from './components/EntryEditor.vue';
import type { Entry, Kind } from './model';
const store = useDaily(),
  prefs = usePreferences(),
  route = useRoute(),
  router = useRouter();
const focus = useFocus();
const tour = useOrientation();
const Tour = defineAsyncComponent(() => import('./help/Tour.vue'));
const topic = computed(() => pageTopics[route.matched[0]?.path] ?? 'ayuda');
const quick = ref<InstanceType<typeof QuickActions>>();
const drawer = ref<HTMLDialogElement>();
const search = ref<HTMLInputElement>();
const query = ref('');
const groups = [
  {
    label: 'Mi espacio',
    links: sections.filter((s) =>
      ['/', '/bandeja', '/enfoque', '/daily', '/calendario', '/proximos', '/favoritos'].includes(
        s.path
      )
    ),
  },
  {
    label: 'Gestión',
    links: sections.filter(
      (s) => s.kind || ['/informes', '/liderazgo', '/sprints'].includes(s.path)
    ),
  },
  {
    label: 'Organización',
    links: sections.filter(
      (s) =>
        s.path === '/ayuda' ||
        s.path === '/integraciones' ||
        s.path === '/plantillas' ||
        s.path === '/archivo' ||
        s.path === '/papelera'
    ),
  },
];
const label = computed(() => route.meta.label);
const pinned = computed(() =>
  store.current
    .filter((x) => x.favorite && ['Proyecto', 'Nota'].includes(x.kind))
    .sort((a, b) => b.updated - a.updated)
    .slice(0, 4)
);
function openPinned(x: Entry) {
  drawer.value?.close();
  if (x.kind === 'Proyecto') void router.push('/proyectos/' + x.id);
  else store.edit(x);
}
const active = (path: string) =>
  path === '/' ? route.path === '/' : route.path === path || route.path.startsWith(path + '/');
let previous = '/';
watch(
  () => route.fullPath,
  () => {
    drawer.value?.close();
    query.value = String(route.query.q ?? '');
    if (route.path !== '/buscar') previous = route.fullPath;
  },
  { immediate: true }
);
function find() {
  const q = query.value;
  if (!q.trim()) {
    if (route.path === '/buscar') void router.replace(previous);
    return;
  }
  const target = { path: '/buscar', query: { q } };
  if (route.path === '/buscar') void router.replace(target);
  else void router.push(target);
}
const createTask = useTaskCreation();
const projectScope = useProjectScope();
function add(requested?: Kind) {
  if (!requested && route.path === '/bandeja') return quick.value?.show();
  if (!requested && route.path === '/plantillas') return store.edit(makeTemplate());
  if (!requested && route.path === '/sprints')
    return store.edit(makeSprint(store.today, projectScope.value));
  const kind = requested ?? (route.meta.kind as Kind) ?? 'Tarea';
  if (kind === 'Nota' && route.path === '/decisiones') return store.createDecision();
  if (kind === 'Tarea' && route.path === '/tareas') return createTask();
  const id =
    route.path === '/liderazgo' || route.path === '/sprints'
      ? projectScope.value
      : String(route.params.id ?? '');
  store.create(
    kind,
    store.projects.some((x) => x.id === id) ? id : '',
    store.people.some((x) => x.id === id) ? id : ''
  );
}
function shortcut(e: KeyboardEvent) {
  if (document.querySelector('dialog[open]') || e.defaultPrevented) return;
  if (e.altKey && !e.ctrlKey && !e.metaKey && !e.repeat && e.key.toLowerCase() === 'i') {
    e.preventDefault();
    quick.value?.show();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    search.value?.focus();
    search.value?.select();
  }
  if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.repeat) {
    const keys: Record<string, Kind> = { t: 'Tarea', m: 'Reunión', n: 'Nota' };
    const kind = keys[e.key.toLowerCase()];
    if (kind) {
      e.preventDefault();
      add(kind);
    }
  }
}
function beforeUnload(e: BeforeUnloadEvent) {
  if (
    conflicts.value.length ||
    focus.session ||
    store.pending.size ||
    store.failed.length ||
    store.unsynced
  ) {
    e.preventDefault();
    e.returnValue = '';
  }
}
onMounted(() => {
  window.addEventListener('keydown', shortcut);
  window.addEventListener('beforeunload', beforeUnload);
});
onUnmounted(() => {
  window.removeEventListener('keydown', shortcut);
  window.removeEventListener('beforeunload', beforeUnload);
  tour.origin = '';
  store.editor = null;
});
async function signOut() {
  try {
    await logout();
  } catch {
    store.failure = 'No se pudo cerrar la sesión. Intenta de nuevo.';
  }
}
</script>
<template>
  <div class="layout" :class="{ collapsed: prefs.settings.collapsed }">
    <a href="#content" class="skip">Saltar al contenido</a>
    <component
      :is="mobile ? 'dialog' : 'aside'"
      v-for="mobile in [false, true]"
      :key="String(mobile)"
      :ref="
        (node: unknown) => {
          if (mobile) drawer = node as HTMLDialogElement;
        }
      "
      class="sidebar"
      :class="mobile ? 'drawer' : 'desktop'"
      aria-label="Menú principal"
      @click.self="mobile && drawer?.close()"
    >
      <div class="side-inner">
        <div class="brand">
          <Layers /><span>Daily</span
          ><button v-if="mobile" aria-label="Cerrar menú" class="icon" @click="drawer?.close()">
            <X />
          </button>
        </div>
        <nav>
          <div v-for="group in groups" :key="group.label" class="nav-group">
            <div class="eyebrow">{{ group.label }}</div>
            <RouterLink
              v-for="link in group.links"
              :key="link.path"
              :to="link.path"
              :class="{ selected: active(link.path) }"
              :title="link.label"
              :aria-label="link.label"
              @click="drawer?.close()"
            >
              <component :is="link.icon" /><span>{{ link.label }}</span>
              <b v-if="link.kind === 'Tarea' && store.pendingTasks">{{ store.pendingTasks }}</b>
            </RouterLink>
          </div>
          <div v-if="pinned.length" class="nav-group">
            <div class="eyebrow">Accesos rápidos</div>
            <button
              class="pinned"
              v-for="x in pinned"
              :key="x.id"
              :title="x.title"
              :aria-label="x.title"
              @click="openPinned(x)"
            >
              <component :is="sectionFor(x.kind).icon" /><span>{{ x.title }}</span>
            </button>
          </div>
        </nav>
        <div class="account">
          <RouterLink
            to="/preferencias"
            title="Preferencias"
            aria-label="Preferencias"
            :class="{ selected: active('/preferencias') }"
            @click="drawer?.close()"
          >
            <span class="avatar">{{ prefs.initials }}</span>
            <span class="identity"
              >{{ prefs.name }}<small>{{ demo ? 'Demo local' : 'Espacio privado' }}</small></span
            ><Settings />
          </RouterLink>
          <button
            v-if="!demo"
            class="icon"
            :title="focus.session ? 'Termina la sesión de enfoque para salir' : 'Cerrar sesión'"
            aria-label="Cerrar sesión"
            :disabled="
              !!conflicts.length ||
              !!store.pending.size ||
              store.unsynced ||
              !!focus.session ||
              !!store.failed.length
            "
            @click="signOut"
          >
            <LogOut />
          </button>
        </div>
      </div>
    </component>
    <main id="content" tabindex="-1">
      <header class="toolbar">
        <button class="icon mobile" aria-label="Abrir menú" @click="drawer?.showModal()">
          <Menu />
        </button>
        <button
          class="icon desktop"
          :aria-label="prefs.settings.collapsed ? 'Expandir menú' : 'Contraer menú'"
          :title="prefs.settings.collapsed ? 'Expandir menú' : 'Contraer menú'"
          @click="prefs.settings.collapsed = !prefs.settings.collapsed"
        >
          <PanelLeftOpen v-if="prefs.settings.collapsed" /><PanelLeftClose v-else />
        </button>
        <div class="page-label">
          <strong class="crumb">{{ label }}</strong><HelpButton
            :key="route.path"
            :topic="topic"
            :label="'Ayuda sobre ' + label"
            center
          />
        </div>
        <label data-walk="search" class="search"
          ><Search /><input
            ref="search"
            v-model="query"
            type="search"
            aria-label="Buscar en mi espacio"
            placeholder="Buscar en mi espacio"
            @input="find"
            @keydown.esc.prevent="
              query = '';
              find();
            "
          /><kbd v-if="!query">Ctrl K</kbd></label
        >
        <FocusStatus />
        <span class="sync" :title="store.sync" role="status"
          ><LoaderCircle v-if="store.pending.size" class="spin" /><CloudOff
            v-else-if="store.sync === 'Sin conexión'"
          /><CloudCheck v-else /><span>{{ store.sync }}</span></span
        >
        <button data-walk="new" class="primary" @click="add()"><Plus />Nuevo</button>
      </header>
      <div class="content">
        <div v-if="updateReady" class="reminder" role="status">
          <span
            >Nueva versión de Daily disponible. Guarda tus cambios, cierra todas las ventanas de
            Daily y vuelve a abrirla para actualizar.</span
          ><button class="icon" aria-label="Ocultar actualización" @click="updateReady = false">
            <X />
          </button>
        </div>
        <Conflicts />
        <button v-if="store.unsynced && !conflicts.length" class="link" @click="flush()">
          Reintentar sincronización
        </button>
        <div v-if="store.syncFailure" class="alert" role="alert">
          {{ store.syncFailure
          }}<button class="icon" aria-label="Cerrar aviso" @click="store.syncFailure = ''">
            <X />
          </button>
        </div>
        <div v-if="store.failure" class="alert" role="alert">
          {{ store.failure
          }}<button aria-label="Cerrar mensaje" class="icon" @click="store.failure = ''">
            <X />
          </button>
        </div>
        <div v-for="x in store.failed" :key="x.id" class="alert">
          Cambios sin guardar en «{{ x.title }}»<button @click="store.edit(x, true)">
            Recuperar
          </button>
        </div>
        <div class="reminder" v-for="x in store.reminders" :key="x.id">
          <button @click="store.edit(x)">Recordatorio · {{ x.title }}</button
          ><button
            class="icon"
            :aria-label="'Descartar recordatorio ' + x.title"
            @click="store.persist({ ...x, reminder: '' }, 'Recordatorio descartado')"
          >
            <X />
          </button>
        </div>
        <div class="reminder" v-for="x in store.drafts" :key="'draft-' + x.id">
          <span>Borrador en esta pestaña · {{ x.title || 'Nota sin título' }}</span>
          <div class="quick">
            <button @click="store.recoverDraft(x)">Recuperar borrador</button
            ><button @click="store.forgetDraft(x.id)">Descartar</button>
          </div>
        </div>
        <RouterView />
      </div>
    </main>
    <Tour v-if="tour.origin" />
    <QuickActions ref="quick" @create="add" />
    <EntryEditor v-if="store.editor" />
    <div v-if="store.notice" class="toast" role="status"><Check />{{ store.notice }}</div>
  </div>
</template>
