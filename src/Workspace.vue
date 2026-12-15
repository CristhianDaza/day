<script setup lang="ts">
import { computed, ref, onUnmounted, nextTick } from 'vue';
import {
  Layers,
  House,
  SquareCheckBig,
  Folder,
  Users,
  CalendarDays,
  NotebookPen,
  Search,
  Plus,
  LogOut,
  Check,
  ArrowRight,
  X,
  Trash2,
  Menu,
  Clock3,
  ChevronRight,
} from 'lucide-vue-next';
import { items, save, demo, logout } from './store';
import { entry, kinds, agenda, day, type Kind, type Entry } from './model';
const labels = {
  Hoy: 'Hoy',
  Tarea: 'Tareas',
  Proyecto: 'Proyectos',
  Persona: 'Equipo',
  Reunión: 'Reuniones',
  Nota: 'Notas',
};
const icons = {
  Hoy: House,
  Tarea: SquareCheckBig,
  Proyecto: Folder,
  Persona: Users,
  Reunión: CalendarDays,
  Nota: NotebookPen,
};
type Page = keyof typeof labels;
const page = ref<Page>('Hoy'),
  query = ref(''),
  menu = ref(false),
  filter = ref('Todas'),
  today = ref(day());
const timer = setInterval(() => (today.value = day()), 30000);
onUnmounted(() => clearInterval(timer));
const dateLabel = computed(() =>
  new Date(today.value + 'T12:00').toLocaleDateString('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
);
const list = (kind: Kind) => items.value.filter((x) => x.kind === kind);
const name = (id: string) => items.value.find((x) => x.id === id)?.title;
const due = computed(() => agenda(items.value, today.value));
const tasks = computed(() => due.value.filter((x) => x.kind === 'Tarea'));
const meetings = computed(() => due.value.filter((x) => x.kind === 'Reunión'));
const done = computed(() => list('Tarea').filter((x) => x.done && x.date === today.value).length);
const late = computed(() => tasks.value.filter((x) => x.date < today.value).length);
const home = computed(() => page.value === 'Hoy' && !query.value.trim());
const scheduled = (kind: Page) => kind === 'Tarea' || kind === 'Reunión';
function go(p: Page) {
  page.value = p;
  query.value = '';
  menu.value = false;
  filter.value = 'Todas';
}
const visible = computed(() =>
  items.value
    .filter((x) => {
      const q = query.value.trim().toLowerCase();
      if (q)
        return [x.title, x.details, name(x.project), name(x.person)]
          .join(' ')
          .toLowerCase()
          .includes(q);
      return (
        x.kind === page.value &&
        (filter.value === 'Todas' || x.done === (filter.value === 'Completadas'))
      );
    })
    .sort(
      (a, b) =>
        Number(a.done) - Number(b.done) ||
        (a.date || 'z').localeCompare(b.date || 'z') ||
        a.time.localeCompare(b.time) ||
        b.updated - a.updated
    )
);
const groups = computed(() =>
  home.value
    ? [
        { kind: 'Tarea' as Page, title: 'Tareas pendientes', rows: tasks.value },
        { kind: 'Reunión' as Page, title: 'Agenda', rows: meetings.value },
        {
          kind: 'Nota' as Page,
          title: 'Notas recientes',
          rows: list('Nota')
            .sort((a, b) => b.updated - a.updated)
            .slice(0, 4),
        },
      ]
    : [
        {
          kind: page.value,
          title: query.value.trim() ? 'Resultados' : labels[page.value],
          rows: visible.value,
        },
      ]
);
const modal = ref<HTMLDialogElement>(),
  draft = ref(entry('Tarea')),
  existing = ref(false),
  confirming = ref(false),
  busy = ref(false),
  message = ref('');
const related = computed(() =>
  items.value
    .filter((x) => x.project === draft.value.id || x.person === draft.value.id)
    .sort((a, b) => b.updated - a.updated)
);
async function edit(x?: Entry, kind: Kind = page.value === 'Hoy' ? 'Tarea' : page.value) {
  draft.value = x ? { ...x } : entry(kind, '', scheduled(kind) ? today.value : '');
  existing.value = !!x;
  confirming.value = false;
  message.value = '';
  await nextTick();
  modal.value?.showModal();
}
function changeKind() {
  draft.value = {
    ...entry(draft.value.kind, '', scheduled(draft.value.kind) ? today.value : ''),
    title: draft.value.title,
    details: draft.value.details,
  };
}
async function persist(x: Entry, remove = false, close = true) {
  if (busy.value) return;
  message.value = '';
  if (!x.title.trim()) {
    message.value = 'Escribe un título.';
    return;
  }
  busy.value = true;
  try {
    await save({ ...x, title: x.title.trim() }, remove);
    if (close) {
      modal.value?.close();
      if (!existing.value && !home.value) go(x.kind);
    }
  } catch {
    message.value = 'No se pudo guardar. Comprueba la conexión y los permisos.';
  } finally {
    busy.value = false;
  }
}
function shortDate(x: Entry) {
  return x.date === today.value ? 'Hoy' : x.date.split('-').reverse().join('/');
}
</script>
<template>
  <div class="layout">
    <button v-if="menu" class="scrim" aria-label="Cerrar menú" @click="menu = false"></button>
    <aside :class="{ open: menu }">
      <strong class="brand"><Layers />Daily</strong>
      <small>MI ESPACIO</small>
      <nav>
        <button
          v-for="(label, key) in labels"
          :key="key"
          :class="{ active: page === key }"
          @click="go(key)"
        >
          <component :is="icons[key]" />{{ label
          }}<b v-if="key === 'Tarea' && tasks.length">{{ tasks.length }}</b>
        </button>
      </nav>
      <footer>
        <span class="avatar">CD</span>
        <div>
          Cris Daza<small>{{ demo ? 'Demo local' : 'Espacio privado' }}</small>
        </div>
        <button v-if="!demo" aria-label="Cerrar sesión" @click="logout"><LogOut /></button>
      </footer>
    </aside>
    <main>
      <header>
        <button class="mobile" aria-label="Abrir menú" @click="menu = true"><Menu /></button
        ><label class="search"
          ><Search /><input
            type="search"
            placeholder="Buscar en mi espacio..."
            aria-label="Buscar"
            v-model="query"
        /></label>
        <button class="primary" @click="edit()"><Plus /> Nuevo</button>
      </header>
      <section>
        <small class="date">{{ dateLabel }}</small>
        <h1>{{ home ? 'Hola, Cris' : query.trim() ? 'Búsqueda' : labels[page] }}</h1>
        <div v-if="home" class="stats">
          <div
            v-for="stat in [
              { label: 'Pendientes', n: tasks.length, icon: SquareCheckBig },
              { label: 'Vencidas', n: late, icon: Clock3 },
              { label: 'Reuniones', n: meetings.length, icon: CalendarDays },
              { label: 'Completadas de hoy', n: done, icon: Check },
            ]"
            :key="stat.label"
          >
            <span><component :is="stat.icon" /></span>
            <div>
              <strong>{{ stat.n }}</strong
              >{{ stat.label }}
            </div>
          </div>
        </div>
        <p role="alert" v-if="message && !modal?.open">{{ message }}</p>
        <div :class="{ dashboard: home }">
          <article class="card" v-for="g in groups" :key="g.title">
            <h2>
              <component :is="icons[g.kind]" />{{ g.title
              }}<button v-if="home" class="link" @click="go(g.kind)">
                Ver {{ g.kind === 'Nota' ? 'todas' : 'todo' }} <ArrowRight />
              </button>
              <select
                v-else-if="scheduled(page) && !query.trim()"
                v-model="filter"
                aria-label="Estado"
              >
                <option>Todas</option>
                <option>Pendientes</option>
                <option>Completadas</option>
              </select>
            </h2>
            <p v-if="!g.rows.length">Sin resultados por ahora.</p>
            <div class="row" v-for="x in g.rows" :key="x.id">
              <button
                v-if="scheduled(x.kind)"
                class="box"
                :disabled="busy"
                :class="{ checked: x.done }"
                :aria-label="(x.done ? 'Reabrir ' : 'Completar ') + x.title"
                @click="persist({ ...x, done: !x.done }, false, false)"
              >
                <Check v-if="x.done" />
              </button>
              <component v-else :is="icons[x.kind]" />
              <button class="record" @click="edit(x)">
                <strong v-if="x.time" class="time">{{ x.time }}</strong>
                <div>
                  <span :class="{ strike: x.done }">{{ x.title }}</span>
                  <small>{{
                    [name(x.project), name(x.person)].filter(Boolean).join(' · ') ||
                    x.details ||
                    x.kind
                  }}</small>
                </div>
                <em v-if="x.kind === 'Tarea'" :class="x.priority">{{ x.priority }}</em>
                <small v-if="x.date" :class="{ late: x.date < today && !x.done }">{{
                  shortDate(x)
                }}</small><ChevronRight v-else />
              </button>
            </div>
            <button
              class="add"
              v-if="!query.trim() && g.kind !== 'Hoy'"
              @click="edit(undefined, g.kind)"
            >
              <Plus />Agregar {{ g.kind.toLowerCase() }}
            </button>
          </article>
        </div>
      </section>
    </main>
  </div>
  <dialog ref="modal" @cancel="busy && $event.preventDefault()">
    <form @submit.prevent="persist(draft)">
      <h2>
        {{ existing ? 'Editar' : 'Crear' }} {{ draft.kind.toLowerCase()
        }}<button type="button" aria-label="Cerrar" :disabled="busy" @click="modal?.close()">
          <X />
        </button>
      </h2>
      <fieldset :disabled="busy">
        <label v-if="!existing"
          >Tipo<select v-model="draft.kind" @change="changeKind">
            <option v-for="k in kinds" :key="k">{{ k }}</option>
          </select></label
        >
        <label
          >{{ draft.kind === 'Persona' ? 'Nombre' : 'Título'
          }}<input v-model="draft.title" required maxlength="150" autofocus
        /></label>
        <div class="pair" v-if="scheduled(draft.kind)">
          <label>Fecha<input type="date" v-model="draft.date" required /></label>
          <label v-if="draft.kind === 'Reunión'"
            >Hora<input type="time" required v-model="draft.time"
          /></label>
          <label v-else
            >Prioridad<select v-model="draft.priority">
              <option>Alta</option>
              <option>Media</option>
              <option>Baja</option>
            </select></label
          >
        </div>
        <div class="pair" v-if="draft.kind !== 'Proyecto' && draft.kind !== 'Persona'">
          <label
            >Proyecto<select v-model="draft.project">
              <option value="">Sin proyecto</option>
              <option v-for="x in list('Proyecto')" :key="x.id" :value="x.id">{{ x.title }}</option>
            </select></label
          >
          <label
            >Persona<select v-model="draft.person">
              <option value="">Sin asignar</option>
              <option v-for="x in list('Persona')" :key="x.id" :value="x.id">{{ x.title }}</option>
            </select></label
          >
        </div>
        <label
          >Detalles y acuerdos<textarea
            v-model="draft.details"
            :rows="draft.kind === 'Nota' ? 10 : 4"
            maxlength="100000"
          ></textarea>
        </label>
        <template v-if="related.length"
          ><small>Registros vinculados · Guarda tus cambios antes de abrir otro registro.</small>
          <button class="related" v-for="x in related" :key="x.id" type="button" @click="edit(x)">
            {{ x.kind }} · {{ x.title }} {{ x.done ? '✓' : '' }}
          </button></template
        >
        <p role="alert" v-if="message">{{ message }}</p>
        <div class="actions">
          <button
            type="button"
            class="danger"
            v-if="existing && !related.length"
            @click="confirming ? persist(draft, true) : (confirming = true)"
          >
            <Trash2 />{{ confirming ? 'Confirmar eliminación' : 'Eliminar' }}
          </button>
          <button class="primary">{{ busy ? 'Guardando…' : 'Guardar' }}</button>
        </div>
      </fieldset>
    </form>
  </dialog>
</template>
