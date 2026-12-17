<script setup lang="ts">
import HelpButton from '../help/HelpButton.vue';
import { computed, ref, shallowRef, watch } from 'vue';
import { Download, DatabaseBackup } from 'lucide-vue-next';
import { readBackup, exportJSON, restorePlan, chunks } from '../backup';
import { useDaily } from '../stores/daily';
import { commitRecords, conflicts, demo, draftKey } from '../services/records';
import { download } from '../planning';
import {
  settingsPlan,
  validateSettings,
  sections,
  type Decisions,
  type SettingsBackup,
} from '../settingsBackup';
import { commitSettings, verifySnapshot, snapshot, exportSettings } from '../settingsStorage';
import { useSettingsRestore } from '../composables/useSettingsRestore';
import { sections as links } from '../navigation';
import { accents } from '../appearance';
import { active, type Entry } from '../model';

const store = useDaily();
const { rules, refresh } = useSettingsRestore();
const mode = ref('all');
const incoming = shallowRef<{
  records: Entry[];
  base: Entry[];
  settings: SettingsBackup;
  local: ReturnType<typeof snapshot>;
  today: string;
}>();
const decisions = ref<Decisions>({});
const includeRecords = ref(true);
const replace = ref(false),
  busy = ref(false),
  confirmed = ref(false),
  notice = ref(''),
  error = ref('');
const existing = computed(() => {
  const index = new Map(incoming.value?.base.map((r) => [r.id, r]));
  return (
    incoming.value?.records
      .filter((r) => index.has(r.id))
      .map((r) => ({ title: r.title, newer: index.get(r.id)!.updated > r.updated })) ?? []
  );
});
function description(id: string, data: SettingsBackup) {
  if (id === 'appearance' && data.appearance) {
    const a = data.appearance;
    const theme = a.theme === 'dark' ? 'Oscuro' : a.theme === 'light' ? 'Claro' : 'Sistema';
    return [a.name, theme, accents[a.accent], a.compact ? 'Compacta' : 'Normal'].join(' · ');
  }
  if (id === 'dashboard' && data.dashboard) {
    const d = data.dashboard;
    return (
      d.start +
      ' – ' +
      d.end +
      ' · ' +
      d.days.length +
      ' días · ' +
      d.hidden.length +
      ' módulos ocultos'
    );
  }
  if (id === 'navigation' && data.navigation) {
    const title = (path: string) => links.find((x) => x.path === path)?.label;
    return (
      'Inicio en ' +
      title(data.navigation.home) +
      ' · ' +
      data.navigation.dock.map(title).join(', ')
    );
  }
  if (id === 'notices' && data.notices) {
    const n = data.notices.settings;
    return [
      n.hidden.length + ' categorías ocultas',
      n.quiet ? 'Silencio ' + n.start + ' – ' + n.end : 'Sin silencio',
      n.digest ? 'Resumen ' + n.digestTime : 'Sin resumen',
      Object.keys(data.notices.delays).length + ' en pausa',
    ].join(' · ');
  }
  return '';
}
function chooseDefaults(add: boolean) {
  decisions.value = Object.fromEntries(
    settings.value.preview.map((row) => [row.id, add && row.added ? 'add' : 'skip'])
  );
}
const plan = computed(() =>
  restorePlan(incoming.value?.records ?? [], incoming.value?.base ?? [], replace.value)
);
const groups = computed(() => (includeRecords.value ? chunks(plan.value.changes) : []));
const count = computed(() => (includeRecords.value ? plan.value.changes.length : 0));
const settings = computed(() =>
  incoming.value
    ? settingsPlan(
        incoming.value.settings,
        incoming.value.local.data,
        incoming.value.today,
        decisions.value
      )
    : { changes: {}, preview: [] }
);
const total = computed(() => Object.keys(settings.value.changes).length);
const warnings = computed(() => {
  const index = new Map(incoming.value?.base.map((x) => [x.id, x]));
  if (includeRecords.value) for (const m of plan.value.changes) index.set(m.record.id, m.record);
  const data: SettingsBackup = settings.value.changes;
  const missing = new Set<string>();
  function check(id: string | undefined, kind: Entry['kind']) {
    if (!id) return;
    const row = index.get(id);
    if (!row || !active(row) || row.kind !== kind) missing.add(id);
  }
  for (const blocks of Object.values(data.plans ?? {}))
    for (const block of blocks) check(block.taskId, 'Tarea');
  for (const week of Object.values(data.reviews ?? {}))
    for (const id of week.priorities) check(id, 'Tarea');
  for (const scope of ['tareas', 'calendario', 'buscar'] as const) {
    for (const { filters } of data[scope] ?? []) {
      check(filters.proyecto, 'Proyecto');
      if (scope !== 'tareas' || filters.persona !== 'sin') check(filters.persona, 'Persona');
    }
  }
  for (const rule of data.rules?.rules ?? []) {
    check(rule.project, 'Proyecto');
    check(rule.person, 'Persona');
  }
  return missing.size;
});
const blocked = computed(
  () =>
    !!store.pending.size ||
    store.unsynced ||
    !!conflicts.value.length ||
    !!store.failed.length ||
    (!demo && store.sync !== 'Sincronizado')
);
const canRestore = computed(
  () =>
    !busy.value &&
    !rules.running &&
    confirmed.value &&
    (count.value > 0 || total.value > 0) &&
    (!count.value || !blocked.value)
);
watch(
  [decisions, includeRecords, replace],
  () => {
    confirmed.value = false;
  },
  { deep: true, flush: 'sync' }
);
function backup() {
  error.value = '';
  notice.value = '';
  try {
    const data =
      mode.value === 'records' ? undefined : exportSettings(localStorage, draftKey, store.today);
    const entries = mode.value === 'settings' ? [] : store.items;
    const prefix =
      mode.value === 'settings'
        ? 'Daily-ajustes-'
        : mode.value === 'all'
          ? 'Daily-integral-'
          : 'Daily-';
    download(prefix + store.today + '.json', exportJSON(entries, data), 'application/json');
  } catch (e) {
    error.value =
      e instanceof Error && e.name === 'Error'
        ? e.message
        : 'No se pudo generar el respaldo. Revisa el almacenamiento del navegador.';
  }
}
async function choose(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file || busy.value) return;
  incoming.value = undefined;
  confirmed.value = false;
  replace.value = false;
  includeRecords.value = true;
  error.value = '';
  notice.value = '';
  busy.value = true;
  try {
    const parsed = readBackup(await file.text());
    const data = parsed.preferences === undefined ? {} : validateSettings(parsed.preferences);
    const ids = sections.filter((id) => data[id] !== undefined);
    const local = ids.length ? snapshot(localStorage, draftKey, ids) : { data: {}, raw: new Map() };
    const today = store.today;
    const choices: Decisions = {};
    for (const row of settingsPlan(data, local.data, today, {}).preview)
      choices[row.id] = row.added ? 'add' : 'skip';
    decisions.value = choices;
    includeRecords.value = parsed.entries.length > 0;
    incoming.value = {
      records: parsed.entries,
      base: [...store.items],
      local,
      settings: data,
      today,
    };
  } catch (e) {
    error.value =
      e instanceof Error && e.name === 'Error'
        ? e.message
        : 'El archivo contiene datos inválidos o el navegador no permite consultar los ajustes.';
  } finally {
    busy.value = false;
  }
}
async function restore() {
  const source = incoming.value;
  if (!source || !canRestore.value) return;
  const changes = settings.value.changes;
  const batches = groups.value;
  const sectionCount = total.value;
  busy.value = true;
  rules.restoring = true;
  error.value = '';
  let restored = 0;
  let applyingRecords = false;
  try {
    if (sectionCount) {
      if (store.today !== source.today) {
        error.value = 'Cambió la fecha. Vuelve a revisar el archivo.';
        return;
      }
      verifySnapshot(localStorage, source.local.raw, changes);
    }
    applyingRecords = true;
    for (const group of batches) {
      await commitRecords(group, 'respaldo');
      restored += group.length;
      notice.value = 'Registros restaurados · ' + restored;
    }
    applyingRecords = false;
    if (sectionCount) {
      commitSettings(localStorage, source.local.raw, changes);
      refresh(changes);
      notice.value = [notice.value, 'Secciones restauradas · ' + sectionCount]
        .filter(Boolean)
        .join(' · ');
    }
  } catch (e) {
    error.value = applyingRecords
      ? 'Restauración detenida tras ' +
        restored +
        ' registros. Sincroniza los datos y revisa de nuevo el archivo.'
      : e instanceof Error && e.name === 'Error'
        ? e.message
        : 'No se pudieron aplicar las preferencias. Revisa el almacenamiento.';
  } finally {
    incoming.value = undefined;
    busy.value = false;
    rules.restoring = false;
    confirmed.value = false;
  }
}
</script>
<template>
  <section class="device-settings backup">
    <h2>
      <DatabaseBackup />Respaldos JSON
      <HelpButton topic="respaldos" label="Ayuda sobre respaldos" center />
    </h2>
    <p>
      Guarda la copia sin cifrar en un lugar seguro. Las sesiones, las credenciales y los permisos
      del dispositivo quedan fuera.
    </p>
    <label
      >Contenido de la copia
      <select v-model="mode" :disabled="busy">
        <option value="all">Integral · registros y ajustes</option>
        <option value="records">Solo registros</option>
        <option value="settings">Solo ajustes e historial local</option>
      </select>
    </label>
    <small v-if="mode !== 'settings'"
      >{{ store.items.length }} registros, incluidos archivo, papelera y notas privadas.</small
    >
    <small v-if="mode !== 'records'"
      >Incluye apariencia, navegación, jornada, avisos, planes, revisiones, cierres, vistas y
      automatizaciones.</small
    >
    <button
      class="secondary"
      :disabled="busy || (blocked && mode !== 'settings') || (rules.running && mode !== 'records')"
      @click="backup"
    >
      <Download />Descargar
      {{
        mode === 'settings'
          ? 'ajustes'
          : mode === 'all'
            ? 'respaldo integral'
            : store.items.length + ' registros'
      }}
    </button>
    <p v-if="blocked">
      Espera a que terminen de sincronizarse los cambios para copiar o restaurar registros.
    </p>
    <label
      >Revisar un respaldo<input
        type="file"
        accept=".json,application/json"
        :disabled="busy"
        @change="choose"
    /></label>
    <div v-if="incoming" class="extra backup-preview">
      <h3>Vista previa</h3>
      <div v-if="incoming.records.length" class="backup-records">
        <label class="check"
          ><input type="checkbox" v-model="includeRecords" :disabled="busy" />Restaurar
          registros</label
        >
        <strong>{{ plan.missing }} nuevos · {{ plan.overlaps }} ya existentes</strong>
        <details v-if="existing.length">
          <summary>
            Coincidencias · {{ existing.filter((r) => r.newer).length }} más recientes aquí
          </summary>
          <ul>
            <li v-for="(r, i) in existing.slice(0, 8)" :key="i">
              {{ r.title }}{{ r.newer ? ' · Más reciente aquí' : '' }}
            </li>
          </ul>
          <small v-if="existing.length > 8">Y {{ existing.length - 8 }} más</small>
        </details>
        <template v-if="includeRecords">
          <p v-if="!replace">Solo se añaden registros faltantes. Los demás se conservan.</p>
          <label class="check" v-if="plan.overlaps"
            ><input type="checkbox" v-model="replace" :disabled="busy" />Reemplazar también los
            existentes por su versión del archivo</label
          >
          <p v-if="replace">
            Descarga primero una copia actual. También se reemplazarán los cambios más recientes.
          </p>
          <p v-if="groups.length > 1">
            Se aplicarán varios lotes. Si se interrumpe el proceso, se conservan los lotes ya
            guardados.
          </p>
        </template>
      </div>
      <template v-if="settings.preview.length">
        <h3>Ajustes del navegador</h3>
        <p>
          Elige qué importar. De inicio se conservan los conflictos locales. Reemplazar solo afecta
          las coincidencias de esa sección.
        </p>
        <div class="quick">
          <button class="secondary" :disabled="busy" @click="chooseDefaults(false)">
            Omitir ajustes
          </button>
          <button class="secondary" :disabled="busy" @click="chooseDefaults(true)">
            Añadir nuevos
          </button>
        </div>
        <div
          v-for="row in settings.preview"
          :key="row.id"
          class="backup-choice"
          :data-section="row.id"
        >
          <label
            >{{ row.label }}
            <small
              >{{ row.added }} nuevos · {{ row.same }} iguales · {{ row.conflicts.length }} en
              conflicto{{ row.expired ? ' · ' + row.expired + ' fuera de fecha' : '' }}</small
            >
            <select
              v-model="decisions[row.id]"
              :disabled="busy || (!row.added && !row.conflicts.length)"
              :aria-label="row.label"
            >
              <option value="skip">Conservar lo local</option>
              <option v-if="row.added" value="add">Añadir lo nuevo</option>
              <option v-if="row.conflicts.length" value="replace">
                {{ row.added ? 'Añadir y reemplazar' : 'Usar versión del archivo' }}
              </option>
            </select>
          </label>
          <template v-if="description(row.id, incoming.settings)">
            <small v-if="row.conflicts.length" class="backup-conflict"
              >Aquí · {{ description(row.id, incoming.local.data) }}</small
            >
            <small>Archivo · {{ description(row.id, incoming.settings) }}</small>
          </template>
          <small v-else-if="row.conflicts.length" class="backup-conflict"
            >En conflicto · {{ row.conflicts.slice(0, 4).join(', ')
            }}{{ row.conflicts.length > 4 ? '…' : '' }}</small
          >
        </div>
        <small v-if="settings.changes.rules"
          >Las reglas importadas quedarán en pausa. Revísalas en Automatizaciones.</small
        >
        <small v-if="warnings" role="status"
          >Hay {{ warnings }} referencias a registros no disponibles. Revisa los planes,
          prioridades, vistas o reglas vinculadas.</small
        >
      </template>
      <p v-if="!count && !total">Sin cambios para aplicar con esta selección.</p>
      <p v-else>Se restaurarán {{ count }} registros y {{ total }} secciones de ajustes.</p>
      <label class="check"
        ><input type="checkbox" v-model="confirmed" :disabled="busy || (!total && !count)" />Revisé
        el archivo y autorizo los cambios</label
      >
      <div class="quick">
        <button class="primary" :disabled="!canRestore" @click="restore">
          Restaurar selección
        </button>
        <button :disabled="busy" @click="incoming = undefined">Cancelar</button>
      </div>
    </div>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>
