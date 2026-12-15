<script setup lang="ts">
import HelpButton from '../help/HelpButton.vue';
import { computed, ref, shallowRef } from 'vue';
import { Download, DatabaseBackup } from 'lucide-vue-next';
import { parseBackup, exportJSON, restorePlan, chunks } from '../backup';
import { useDaily } from '../stores/daily';
import { restoreRecords, conflicts, demo } from '../services/records';
import { download } from '../planning';
import type { Entry } from '../model';
const store = useDaily(),
  rows = shallowRef<Entry[]>(),
  base = shallowRef<Entry[]>([]);
const replace = ref(false),
  busy = ref(false),
  confirmed = ref(false),
  notice = ref(''),
  error = ref('');
const plan = computed(() => restorePlan(rows.value ?? [], base.value, replace.value));
const groups = computed(() => chunks(plan.value.changes));
const blocked = computed(
  () =>
    !!store.pending.size ||
    store.unsynced ||
    !!conflicts.value.length ||
    !!store.failed.length ||
    (!demo && store.sync !== 'Sincronizado')
);
function backup() {
  download('Daily-' + store.today + '.json', exportJSON(store.items), 'application/json');
}
async function choose(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  rows.value = undefined;
  confirmed.value = false;
  replace.value = false;
  error.value = '';
  notice.value = '';
  busy.value = true;
  try {
    rows.value = parseBackup(await file.text());
    base.value = [...store.items];
  } catch (e) {
    error.value =
      e instanceof Error && !(e instanceof SyntaxError) && !(e instanceof TypeError)
        ? e.message
        : 'El archivo contiene datos inválidos.';
  } finally {
    busy.value = false;
  }
}
async function restore() {
  if (busy.value || blocked.value || !confirmed.value || !plan.value.changes.length) return;
  busy.value = true;
  error.value = '';
  let count = 0;
  try {
    for (const group of groups.value) {
      await restoreRecords(group);
      count += group.length;
      notice.value = 'Registros restaurados · ' + count;
    }
    rows.value = undefined;
  } catch {
    error.value =
      'Restauración detenida tras ' +
      count +
      ' registros. Sincroniza los datos y revisa de nuevo el archivo.';
    rows.value = undefined;
  } finally {
    busy.value = false;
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
      Incluye tus registros, archivo, papelera, historial y notas privadas. Guarda este archivo sin
      cifrar en un lugar seguro. Las sesiones, las credenciales y los ajustes del dispositivo quedan
      fuera.
    </p>
    <button class="secondary" :disabled="busy || blocked" @click="backup">
      <Download />Descargar {{ store.items.length }} registros
    </button>
    <p v-if="blocked">Espera a que terminen de sincronizarse todos los cambios.</p>
    <label
      >Revisar un respaldo<input
        type="file"
        accept=".json,application/json"
        :disabled="busy || blocked"
        @change="choose"
    /></label>
    <div v-if="rows" class="extra">
      <strong>{{ plan.missing }} nuevos · {{ plan.overlaps }} ya existentes</strong>
      <p v-if="!replace">Solo se añaden registros faltantes. Los demás se conservan.</p>
      <label class="check" v-if="plan.overlaps"
        ><input
          type="checkbox"
          v-model="replace"
          :disabled="busy"
          @change="confirmed = false"
        />Reemplazar también los existentes por su versión del archivo</label
      >
      <p v-if="replace">
        Descarga primero una copia actual. También se reemplazarán los cambios más recientes.
      </p>
      <p v-if="groups.length > 1">
        Se aplicarán varios lotes. Si se interrumpe el proceso, se conservan los lotes ya guardados.
      </p>
      <label class="check"
        ><input type="checkbox" v-model="confirmed" :disabled="busy" />Revisé el archivo y autorizo
        los cambios</label
      >
      <button
        class="primary"
        :disabled="!confirmed || !plan.changes.length || busy || blocked"
        @click="restore"
      >
        Restaurar {{ plan.changes.length }} registros
      </button>
      <button :disabled="busy" @click="rows = undefined">Cancelar</button>
    </div>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>
