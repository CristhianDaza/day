<script setup lang="ts">
import HelpButton from '../help/HelpButton.vue';
import { ref, nextTick } from 'vue';
import { Plus, Inbox, X, ArrowUp, Files } from 'lucide-vue-next';
import { useNavigation } from '../stores/navigation';
import { useDaily } from '../stores/daily';
import { sectionFor, dockLink } from '../navigation';
import { entry, kinds, type Kind } from '../model';
const emit = defineEmits<{ create: [kind: Kind] }>();
const store = useDaily();
const navigation = useNavigation();
const visible = ref(false);
const sheet = ref<HTMLDialogElement>(),
  field = ref<HTMLInputElement>();
const text = ref(''),
  saving = ref(false),
  error = ref('');
async function show() {
  error.value = '';
  visible.value = true;
  await nextTick();
  sheet.value?.showModal();
  await nextTick();
  field.value?.focus();
}
defineExpose({ show });
async function capture() {
  if (saving.value || !text.value.trim()) return;
  saving.value = true;
  const saved = await store.persist(
    { ...entry('Nota', text.value.trim()), inbox: true },
    'Idea guardada en la bandeja'
  );
  saving.value = false;
  if (saved) {
    text.value = '';
    sheet.value?.close();
  } else error.value = store.failure;
}
</script>
<template>
  <nav class="dock" aria-label="Accesos móviles">
    <template v-for="(link, i) in navigation.settings.dock.map(dockLink)" :key="link.path">
      <button v-if="i === 2" class="fab" data-walk="new" aria-label="Creación rápida" @click="show">
        <Plus />
      </button>
      <RouterLink :to="link.path" :aria-label="link.label" :title="link.label"
        ><component :is="link.icon" /><span>{{ link.short }}</span></RouterLink
      >
    </template>
  </nav>
  <dialog
    v-if="visible"
    @close="visible = false"
    ref="sheet"
    class="editor quick-sheet"
    aria-label="Creación rápida"
    @click.self="sheet?.close()"
  >
    <div class="dialog-body">
      <div class="panel-head">
        <h2><Inbox />Capturar idea</h2>
        <HelpButton label="Ayuda de captura rápida" topic="bandeja" /><button
          aria-label="Cerrar captura"
          class="icon"
          @click="sheet?.close()"
        >
          <X />
        </button>
      </div>
      <form class="capture" @submit.prevent="capture">
        <input
          ref="field"
          placeholder="¿Qué quieres recordar?"
          aria-label="Idea rápida"
          required
          v-model="text"
          maxlength="150"
          :disabled="saving"
        />
        <button class="primary" aria-label="Enviar a la bandeja" :disabled="saving || !text.trim()">
          <ArrowUp />
        </button>
      </form>
      <small>Se guarda en la bandeja para organizarla después.</small>
      <p v-if="error" role="alert">{{ error }}</p>
      <div class="quick-grid">
        <button
          v-for="kind in kinds"
          :key="kind"
          class="secondary"
          @click="
            sheet?.close();
            emit('create', kind);
          "
        >
          <component :is="sectionFor(kind).icon" />{{ kind }}
        </button>
        <RouterLink class="secondary" to="/plantillas" @click="sheet?.close()"
          ><Files />Plantillas</RouterLink
        >
      </div>
    </div>
  </dialog>
</template>
