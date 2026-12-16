<script setup lang="ts">
import { computed, ref, nextTick, watch } from 'vue';
import {
  Bell,
  CalendarClock,
  ChevronRight,
  History,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  Workflow,
  ListChecks,
} from 'lucide-vue-next';
import { useDaily } from '../stores/daily';
import { useAutomations } from '../stores/automations';
import {
  actions,
  choices,
  missingTarget,
  newRule,
  triggers,
  validRule,
  type Rule,
  type Trigger,
} from '../automations';
import { weekdays } from '../schedule';

const store = useDaily();
const rules = useAutomations();
const draft = ref<Rule>();
const nameInput = ref<HTMLInputElement>();
const selected = ref('');
const deleting = ref('');
const editing = computed(() => rules.rules.some((r) => r.id === draft.value?.id));
const reviewing = computed(() => rules.rules.find((r) => r.id === selected.value));
const current = computed(() => draft.value ?? reviewing.value);
const issue = computed(() => (current.value ? missingTarget(current.value, store.index) : ''));
const matches = computed(() =>
  current.value
    ? rules.changes({ ...current.value, name: current.value.name.trim() || 'Vista previa' })
    : []
);
const examples = [
  { name: 'Recordar vencimientos', trigger: 'tomorrow', action: 'reminder', icon: Bell },
  { name: 'Revisar subtareas listas', trigger: 'steps', action: 'review', icon: ListChecks },
  { name: 'Preparar seguimientos', trigger: 'follow', action: 'create', icon: Users },
  { name: 'Preparar mi Daily', trigger: 'schedule', action: 'create', icon: CalendarClock },
] as const;
const scheduleText = (r: Rule) =>
  r.frequency === 'Semanal'
    ? weekdays.find((d) => d.id === r.weekday)?.name
    : r.frequency === 'Laborable'
      ? 'Días laborables'
      : 'Cada día';
function condition(r: Rule) {
  if (r.trigger === 'schedule') return scheduleText(r) + ' · ' + r.time;
  if (r.trigger === 'follow' && r.person)
    return triggers.follow + ' · ' + (store.index.get(r.person)?.title ?? 'Perfil no disponible');
  return triggers[r.trigger];
}
function result(r: Rule) {
  if (r.trigger === 'schedule') return 'Crear «' + r.title + '»';
  if (r.trigger === 'follow') return 'Crear una tarea excluida de Mi Daily';
  if (r.action === 'assign')
    return (
      'Asignar a ' +
      (store.index.get(r.person)?.title ?? 'perfil no disponible') +
      ' si falta responsable'
    );
  return actions[r.action] + (r.action === 'reminder' ? ' a las ' + r.time : '');
}
function reset() {
  selected.value = '';
  deleting.value = '';
  draft.value = undefined;
}
function edit(rule: Rule) {
  reset();
  draft.value = { ...rule, enabled: false };
  nextTick(() => nameInput.value?.focus());
}
function example(item: (typeof examples)[number]) {
  edit({
    ...newRule(item.trigger),
    name: item.name,
    action: item.action,
    title: item.trigger === 'schedule' ? item.name : '',
  });
}
function changeTrigger(trigger: Trigger) {
  const rule = draft.value!;
  rule.trigger = trigger;
  rule.action = choices(trigger)[0];
  rule.person = '';
  if (!rule.time) rule.time = '09:00';
}
function save() {
  const rule = draft.value;
  if (!rule || issue.value) return;
  const clean = { ...rule, name: rule.name.trim(), title: rule.title.trim() };
  if (!rules.put(clean)) return;
  reset();
  selected.value = clean.id;
  store.notify('Regla guardada en pausa');
}
async function activate(rule: Rule) {
  if (!rules.put({ ...rule, enabled: true })) return;
  reset();
  await rules.run(rule.id);
}
async function reviewNow() {
  if ((await rules.run()) === 0) store.notify('Revisión completada. Sin cambios pendientes.');
}
function toggle(rule: Rule) {
  if (rule.enabled) {
    rules.put({ ...rule, enabled: false });
    reset();
  } else {
    deleting.value = '';
    selected.value = selected.value === rule.id ? '' : rule.id;
  }
}
const timestamp = (at: number) =>
  new Date(at).toLocaleString('es-CO', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
const events = computed(() =>
  rules.history.map((e) => ({
    ...e,
    record: store.index.get(e.recordId),
    name: rules.rules.find((r) => r.id === e.ruleId)?.name,
  }))
);
watch(
  () => draft.value?.action,
  (action, old) => {
    if (!old || !draft.value) return;
    if (action !== 'assign' && action !== 'create') draft.value.person = '';
    if (!draft.value.time) draft.value.time = '09:00';
  }
);
</script>

<template>
  <div class="automations">
    <div class="heading">
      <h1>Automatizaciones</h1>
      <div class="quick" v-if="!draft">
        <button
          v-if="rules.enabled.length"
          class="secondary"
          :disabled="rules.running || rules.waiting"
          @click="reviewNow"
        >
          <RefreshCw :class="{ spin: rules.running }" />Revisar ahora
        </button>
        <button class="primary" :disabled="rules.running" @click="edit(newRule())">
          <Plus />Nueva regla
        </button>
      </div>
    </div>
    <div v-if="rules.error" role="alert" class="alert">{{ rules.error }}</div>
    <div class="rule-grid">
      <div class="rule-column">
        <article v-if="draft" class="panel feature-panel">
          <h2><Workflow />{{ editing ? 'Editar regla' : 'Nueva regla' }}</h2>
          <small v-if="rules.rules.find((r) => r.id === draft?.id)?.enabled"
            >La versión actual sigue activa hasta que guardes los cambios en pausa.</small
          >
          <form class="rule-form" @submit.prevent="save">
            <label
              >Nombre de la regla<input
                ref="nameInput"
                v-model="draft.name"
                required
                maxlength="80"
                placeholder="Ej. Priorizar entregas atrasadas"
            /></label>
            <label
              >Cuando
              <select
                :value="draft.trigger"
                @change="changeTrigger(($event.target as HTMLSelectElement).value as Trigger)"
              >
                <option v-for="(text, k) in triggers" :key="k" :value="k">{{ text }}</option>
              </select>
            </label>
            <template v-if="draft.trigger === 'schedule'">
              <div class="pair">
                <label
                  >Frecuencia<select v-model="draft.frequency">
                    <option value="Laborable">Días laborables</option>
                    <option value="Diaria">Cada día</option>
                    <option value="Semanal">Semanal</option>
                  </select></label
                >
                <label>Hora local<input v-model="draft.time" type="time" required /></label>
              </div>
              <label v-if="draft.frequency === 'Semanal'"
                >Día de la semana<select v-model.number="draft.weekday">
                  <option v-for="d in weekdays" :key="d.id" :value="d.id">{{ d.name }}</option>
                </select></label
              >
              <label
                >Título de la tarea<input v-model="draft.title" required maxlength="150"
              /></label>
              <small
                >Se crea una tarea para hoy al llegar la hora o al abrir Daily más tarde ese mismo
                día.</small
              >
            </template>
            <p v-else-if="draft.trigger === 'follow'">
              Crea una tarea excluida de Mi Daily por persona y fecha de seguimiento alcanzada. No
              cambia la próxima revisión del perfil.
            </p>
            <template v-else>
              <label
                >Acción<select v-model="draft.action">
                  <option v-for="key in choices(draft.trigger)" :key="key" :value="key">
                    {{ actions[key] }}
                  </option>
                </select></label
              >
              <label v-if="draft.action === 'reminder'"
                >Hora del aviso el día en que se cumpla la condición<input
                  v-model="draft.time"
                  type="time"
                  required
              /></label>
              <small v-if="draft.action === 'reminder'"
                >Se conservan los recordatorios existentes. Si la hora ya pasó, el aviso aparecerá
                al aplicar la regla.</small
              >
              <small v-if="draft.action === 'finish'" class="late"
                >Se completarán las tareas sin bloqueo con todas las subtareas listas. Si son
                recurrentes, se generará la siguiente entrega.</small
              >
            </template>
            <label v-if="draft.action === 'assign' || draft.action === 'create'"
              >{{ draft.trigger === 'follow' ? 'Integrante' : 'Responsable' }}
              <select v-model="draft.person" :required="draft.action === 'assign'">
                <option value="">
                  {{
                    draft.trigger === 'follow'
                      ? 'Todo el equipo'
                      : draft.action === 'assign'
                        ? 'Selecciona una persona'
                        : 'Sin asignar'
                  }}
                </option>
                <option v-for="p in store.people" :key="p.id" :value="p.id">{{ p.title }}</option>
              </select>
            </label>
            <label
              >{{ draft.action === 'create' ? 'Proyecto de la nueva tarea' : 'Aplicar a' }}
              <select v-model="draft.project">
                <option value="">
                  {{ draft.action === 'create' ? 'Sin proyecto' : 'Todos los proyectos' }}
                </option>
                <option v-for="p in store.projects" :key="p.id" :value="p.id">{{ p.title }}</option>
              </select>
            </label>
            <small v-if="issue" role="alert">{{ issue }}</small>
            <div class="rule-preview" aria-live="polite">
              <strong>Vista previa · {{ matches.length }}</strong>
              <small v-if="!matches.length">No hay cambios que aplicar ahora.</small>
              <ul v-else>
                <li v-for="c in matches" :key="c.key">{{ c.record.title }}</li>
              </ul>
            </div>
            <div class="actions">
              <button type="button" class="secondary" @click="reset">Cancelar</button>
              <button class="primary" :disabled="!!issue || !validRule(draft) || rules.running">
                Guardar en pausa
              </button>
            </div>
          </form>
        </article>
        <article v-else class="panel feature-panel">
          <div class="panel-head">
            <h2><Workflow />Mis reglas</h2>
            <small>{{ rules.enabled.length }} de {{ rules.rules.length }} activas</small>
          </div>
          <p>
            Daily revisa las reglas al abrir la aplicación y cada 30 segundos mientras esté abierta.
            Se guardan en este navegador. Los cambios en tus tareas se sincronizan como el resto de
            registros.
          </p>
          <small v-if="rules.waiting"
            >La revisión espera a que termines de editar y se complete la sincronización.</small
          >
          <div v-for="r in rules.rules" :key="r.id" class="rule-item">
            <div class="rule-title">
              <h3>{{ r.name }}</h3>
              <span :class="{ enabled: r.enabled }">{{ r.enabled ? 'Activa' : 'En pausa' }}</span>
            </div>
            <p>{{ condition(r) }} <ChevronRight /> {{ result(r) }}</p>
            <small v-if="r.project">{{
              store.index.get(r.project)?.title || 'Proyecto no disponible'
            }}</small>
            <small v-if="missingTarget(r, store.index)" role="alert"
              >{{ missingTarget(r, store.index) }} Edita la regla para continuar.</small
            >
            <div class="quick">
              <button
                class="secondary"
                :disabled="rules.running || (!r.enabled && !!missingTarget(r, store.index))"
                @click="toggle(r)"
              >
                <Pause v-if="r.enabled" /><Play v-else />{{
                  r.enabled ? 'Pausar' : 'Revisar y activar'
                }}
              </button>
              <button
                class="icon"
                :disabled="rules.running"
                :aria-label="'Editar ' + r.name"
                @click="edit(r)"
              >
                <Pencil />
              </button>
              <button
                class="icon danger"
                :disabled="rules.running"
                :aria-label="'Eliminar ' + r.name"
                @click="
                  selected = '';
                  deleting = r.id;
                "
              >
                <Trash2 />
              </button>
            </div>
            <div v-if="selected === r.id" class="rule-preview">
              <strong>{{
                matches.length === 1
                  ? '1 cambio previsto ahora'
                  : matches.length + ' cambios previstos ahora'
              }}</strong>
              <ul v-if="matches.length">
                <li v-for="c in matches" :key="c.key">{{ c.record.title }}</li>
              </ul>
              <small
                >Al activar, Daily aplicará los cambios pendientes y revisará las próximas
                coincidencias automáticamente.</small
              >
              <div class="quick">
                <button class="primary" :disabled="rules.running || !!issue" @click="activate(r)">
                  Activar regla</button
                ><button class="secondary" @click="reset">Cancelar</button>
              </div>
            </div>
            <div v-if="deleting === r.id" class="rule-preview">
              <p>
                ¿Eliminar esta regla y su historial local? Los cambios ya aplicados se conservan.
              </p>
              <div class="quick">
                <button
                  class="danger"
                  :disabled="rules.running"
                  @click="rules.remove(r.id) && reset()"
                >
                  Sí, eliminar</button
                ><button class="secondary" @click="reset">Cancelar</button>
              </div>
            </div>
          </div>
          <p v-if="!rules.rules.length">
            Empieza con un ejemplo o crea tu primera regla. Podrás revisar los cambios antes de
            activarla.
          </p>
        </article>
      </div>
      <div class="rule-column">
        <article class="panel feature-panel" v-if="!draft">
          <h2><Plus />Usar un ejemplo</h2>
          <button
            class="rule-example"
            v-for="item in examples"
            :key="item.name"
            :disabled="rules.running"
            @click="example(item)"
          >
            <span class="type-icon"><component :is="item.icon" /></span
            ><span
              ><strong>{{ item.name }}</strong
              ><small>{{ triggers[item.trigger] }}</small></span
            ><ChevronRight />
          </button>
        </article>
        <article class="panel feature-panel">
          <h2><History />Actividad reciente</h2>
          <p v-if="!events.length">Aquí aparecerán las últimas 40 acciones de tus reglas.</p>
          <button
            class="rule-event"
            v-for="event in events"
            :key="event.ruleId + event.recordId + event.at"
            :disabled="!event.record || event.record.archived || !!event.record.deletedAt"
            @click="event.record && store.edit(event.record)"
          >
            <small>{{ timestamp(event.at) }} · {{ event.name }}</small>
            <strong>{{ event.record?.title || 'Tarea no disponible' }}</strong>
            <small>{{ actions[event.action] }}</small>
          </button>
        </article>
      </div>
    </div>
  </div>
</template>
