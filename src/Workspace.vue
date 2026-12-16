<script setup lang="ts">
import { useSearches } from './stores/searches';
import { searchFilters } from './search';
import HelpButton from './help/HelpButton.vue';
import { pageTopics } from './help/topics';
import { useOrientation } from './help/orientation';
import { defineAsyncComponent, computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  Menu,
  Bell,
  Search,
  Command,
  Plus,
  PanelLeftOpen,
  PanelLeftClose,
  Check,
  CloudCheck,
  CloudOff,
  CloudAlert,
  Monitor,
  X,
  Layers,
  LogOut,
  Settings,
  LoaderCircle,
} from 'lucide-vue-next';
import { useProjectScope } from './composables/useProjectScope';
import { useTaskCreation } from './composables/useTaskCreation';
import { useNoticePreferences } from './stores/noticePreferences';
import { useDeviceNotices } from './composables/useDeviceNotices';
import { useNotificationCenter } from './stores/notificationCenter';
import { useAutomations } from './stores/automations';
import { useDaily } from './stores/daily';
import { usePreferences } from './stores/preferences';
import Conflicts from './components/Conflicts.vue';
import { demo, logout, conflicts, flush } from './services/records';
import { updateReady } from './services/install';
import { makeTemplate, makeSprint } from './productivity';
import FocusStatus from './components/FocusStatus.vue';
import { useFocus } from './stores/focus';
import QuickActions from './components/QuickActions.vue';
import LoadingView from './components/LoadingView.vue';
import WorkspaceNav from './components/WorkspaceNav.vue';
import CommandPalette from './components/CommandPalette.vue';
import EntryEditor from './components/EntryEditor.vue';
import type { Kind } from './model';
const store = useDaily(),
  prefs = usePreferences(),
  route = useRoute(),
  router = useRouter();
const focus = useFocus();
const automations = useAutomations();
const center = useNotificationCenter();
const noticePrefs = useNoticePreferences();
useDeviceNotices();
function dismissDigest() {
  if (!noticePrefs.dismiss(store.today))
    store.notify('No se pudo ocultar el resumen en este navegador.');
}
function openSystemNotice(focus: boolean, digest = false) {
  void router.push(
    digest ? '/notificaciones' : focus ? '/enfoque' : '/notificaciones?tipo=reminder'
  );
}
function workerNotice(event: MessageEvent) {
  if (event.data?.type === 'daily-notice')
    openSystemNotice(event.data.focus === true, event.data.digest === true);
}
function browserNotice(event: Event) {
  const detail = (event as CustomEvent).detail;
  openSystemNotice(detail === true, detail === 'digest');
}
function refreshClock() {
  if (document.visibilityState === 'visible') store.now = Date.now();
}
function checkRules() {
  if (automations.enabled.length && !automations.error) void automations.run();
}
function syncRules() {
  if (!automations.running) automations.reload();
}
watch(() => store.now, checkRules);
onMounted(() => {
  checkRules();
  navigator.serviceWorker?.addEventListener?.('message', workerNotice);
  window.addEventListener('daily-notice', browserNotice);
  document.addEventListener('visibilitychange', refreshClock);
  window.addEventListener('storage', syncRules);
});
onUnmounted(() => {
  document.removeEventListener('visibilitychange', refreshClock);
  window.removeEventListener('storage', syncRules);
  navigator.serviceWorker?.removeEventListener?.('message', workerNotice);
  window.removeEventListener('daily-notice', browserNotice);
});
const tour = useOrientation();
const Tour = defineAsyncComponent(() => import('./help/Tour.vue'));
const loading = ref(false);
let delay: ReturnType<typeof setTimeout>;
function finishLoading() {
  clearTimeout(delay);
  loading.value = false;
}
const stopBefore = router.beforeEach((to, from) => {
  finishLoading();
  if (to.path !== from.path) delay = setTimeout(() => (loading.value = true), 160);
});
const stopAfter = router.afterEach((to, _from, failure) => {
  if (failure || to.fullPath === route.fullPath) finishLoading();
});
const stopError = router.onError(finishLoading);
const topic = computed(() => pageTopics[route.matched[0]?.path] ?? 'ayuda');
const quick = ref<InstanceType<typeof QuickActions>>();
const drawer = ref<HTMLDialogElement>();
const palette = ref<InstanceType<typeof CommandPalette>>();
const query = ref('');
const syncDetails = ref(false);
const label = computed(() => route.meta.label);
const active = (path: string) =>
  path === '/' ? route.path === '/' : route.path === path || route.path.startsWith(path + '/');
let previous = '/';
watch(
  () => route.fullPath,
  () => {
    drawer.value?.close();
    syncDetails.value = false;
    query.value = String(route.query.q ?? '');
    if (route.path !== '/buscar') previous = route.fullPath;
  },
  { immediate: true }
);
const searches = useSearches();
let pendingSearch = 0;
function exitSearch() {
  query.value = '';
  if (route.path === '/buscar' || pendingSearch) void router.replace(previous);
}
function find(confirm = false) {
  const q = query.value;
  const searching = route.path === '/buscar';
  const filters = searching ? searchFilters(route.query) : {};
  delete filters.q;
  if (!q.trim() && !confirm && !Object.keys(filters).length) return exitSearch();
  const target = { path: '/buscar', query: { ...filters, q: q.trim() ? q : undefined } };
  if (confirm) searches.remember(target.query);
  if (searching) void router.replace(target);
  else {
    pendingSearch++;
    void router.push(target).finally(() => {
      pendingSearch--;
    });
  }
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
    quick.value?.show(e.shiftKey);
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    void palette.value?.show();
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
  finishLoading();
  stopBefore();
  stopAfter();
  stopError();
  tour.origin = '';
  store.editor = null;
});
async function signOut() {
  try {
    await logout();
    searches.forget();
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
          <Layers /><span>Daily</span>
          <template v-if="mobile">
            <button
              class="icon"
              aria-label="Buscar páginas y acciones"
              aria-haspopup="dialog"
              @click="
                drawer?.close();
                palette?.show();
              "
            >
              <Search />
            </button>
            <button aria-label="Cerrar menú" class="icon" @click="drawer?.close()"><X /></button>
          </template>
        </div>
        <WorkspaceNav :compact="!mobile && prefs.settings.collapsed" @close="drawer?.close()" />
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
        <div data-walk="search" class="search">
          <Search /><input
            v-model="query"
            type="search"
            aria-label="Buscar en mi espacio"
            placeholder="Buscar en mi espacio"
            enterkeyhint="search"
            autocomplete="off"
            @input="find()"
            @keydown.enter.prevent="!$event.isComposing && find(true)"
            @keydown.esc.prevent="exitSearch"
          />
          <button
            class="palette-toggle"
            type="button"
            aria-label="Abrir paleta de comandos"
            title="Paleta de comandos (Ctrl o ⌘ + K)"
            aria-haspopup="dialog"
            @click="palette?.show()"
          >
            <kbd>Ctrl K</kbd><Command />
          </button>
        </div>
        <FocusStatus />
        <RouterLink
          class="notice-bell"
          to="/notificaciones"
          title="Notificaciones"
          :aria-label="'Notificaciones · ' + center.unread + ' sin leer'"
        >
          <Bell /><b v-if="center.unread" aria-hidden="true">{{
            center.unread > 99 ? '99+' : center.unread
          }}</b>
        </RouterLink>
        <div class="sync-wrap" @focusout="syncDetails = false" @keydown.esc="syncDetails = false">
          <button
            class="sync"
            :title="store.sync"
            :aria-label="store.sync"
            :aria-expanded="syncDetails"
            :data-state="store.sync"
            @click="syncDetails = !syncDetails"
          >
            <CloudCheck v-if="store.sync === 'Sincronizado'" />
            <Monitor v-else-if="demo && store.sync === 'Demo local'" />
            <LoaderCircle
              class="spin"
              v-else-if="['Guardando…', 'Conectando…'].includes(store.sync)"
            />
            <CloudOff v-else-if="store.sync === 'Sin conexión'" />
            <CloudAlert v-else />
            <span>{{ store.sync }}</span>
          </button>
          <span class="sync-detail" v-if="syncDetails" role="status">{{ store.sync }}</span>
        </div>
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
        <RouterLink
          v-if="
            automations.error &&
            automations.enabled.length &&
            !center.quiet &&
            center.notices.some((n) => n.type === 'automation' && !n.activity) &&
            route.path !== '/automatizaciones'
          "
          class="alert"
          to="/automatizaciones"
          >Hay automatizaciones pendientes de revisión. Ver reglas</RouterLink
        >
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
        <div
          v-if="center.announceDigest && route.path !== '/notificaciones'"
          class="reminder digest-banner"
        >
          <RouterLink to="/notificaciones"
            ><Bell />Resumen de hoy · {{ center.digest?.total }}
            {{ center.digest?.total === 1 ? 'aviso pendiente' : 'avisos pendientes' }}</RouterLink
          >
          <button class="icon" aria-label="Ocultar resumen de hoy" @click="dismissDigest">
            <X />
          </button>
        </div>
        <RouterLink
          v-if="route.path !== '/notificaciones' && center.reminders.length > 2"
          class="reminder"
          to="/notificaciones?tipo=reminder"
        >
          <Bell />Ver los {{ center.reminders.length }} recordatorios pendientes
        </RouterLink>
        <div
          class="reminder"
          v-for="x in route.path !== '/notificaciones' && center.reminders.length <= 2
            ? center.reminders
            : []"
          :key="x.id"
        >
          <button
            @click="
              center.readReminder(x.id);
              store.edit(x);
            "
          >
            Recordatorio · {{ x.title }}</button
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
        <LoadingView v-if="loading || !route.matched.length" />
        <div v-show="!loading" class="route-view"><RouterView /></div>
      </div>
    </main>
    <Tour v-if="tour.origin" />
    <CommandPalette ref="palette" @create="add" @capture="quick?.show($event)" />
    <QuickActions ref="quick" @create="add" />
    <EntryEditor v-if="store.editor" />
    <div v-if="store.notice" class="toast" role="status"><Check />{{ store.notice }}</div>
  </div>
</template>
