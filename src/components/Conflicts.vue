<script setup lang="ts">
import HelpButton from '../help/HelpButton.vue';
import { ref } from 'vue';
import { conflicts, resolveConflict, save } from '../services/records';
import { copyConflict, type Conflict } from '../services/sync';
import { useDaily } from '../stores/daily';
const store = useDaily(),
  working = ref(false),
  message = ref(''),
  confirm = ref('');
async function choose(c: Conflict, choice: 'remote' | 'local' | 'copy') {
  if (working.value) return;
  const id = c.change.record.id + choice;
  if (choice !== 'copy' && confirm.value !== id) {
    confirm.value = id;
    return;
  }
  working.value = true;
  message.value = '';
  try {
    if (choice === 'copy') await save(copyConflict(c.change.record));
    await resolveConflict(c, choice === 'local');
    store.forgetDraft(c.change.record.id);
    store.failed = store.failed.filter((x) => x.id !== c.change.record.id);
    store.failure = '';
    store.notify('Conflicto resuelto');
  } catch {
    message.value = 'No se pudo resolver. Revisa la conexión y la versión más reciente.';
  } finally {
    working.value = false;
    confirm.value = '';
  }
}
</script>
<template>
  <article v-for="c in conflicts" :key="c.change.record.id" class="panel feature-panel conflict">
    <h2>Revisa dos versiones de «{{ c.change.record.title }}»</h2>
    <HelpButton topic="sincronizacion" label="Cómo resolver el conflicto" inline />
    <p>Otro dispositivo cambió este registro. Compara los datos antes de decidir.</p>
    <div class="feature-grid">
      <details class="extra">
        <summary>Este dispositivo{{ c.change.remove ? ' · eliminación solicitada' : '' }}</summary>
        <pre>{{ JSON.stringify(c.change.record, null, 2) }}</pre>
      </details>
      <details v-if="c.remote" class="extra">
        <summary>Última versión guardada</summary>
        <pre>{{ JSON.stringify(c.remote, null, 2) }}</pre>
      </details>
      <p v-else>El registro se eliminó en otro dispositivo.</p>
    </div>
    <div class="quick">
      <button
        v-if="!c.change.remove"
        class="primary"
        :disabled="working"
        @click="choose(c, 'copy')"
      >
        Guardar mi versión como copia
      </button>
      <button class="secondary" :disabled="working" @click="choose(c, 'remote')">
        {{
          confirm === c.change.record.id + 'remote' ? 'Confirmar descarte' : 'Descartar mi cambio'
        }}
      </button>
      <button
        v-if="c.remote && !c.change.remove"
        class="danger"
        :disabled="working"
        @click="choose(c, 'local')"
      >
        {{
          confirm === c.change.record.id + 'local'
            ? 'Confirmar reemplazo'
            : 'Reemplazar con mi versión'
        }}
      </button>
    </div>
    <p v-if="message" role="alert">{{ message }}</p>
  </article>
</template>
