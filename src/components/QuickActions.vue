<script setup lang="ts">
import CaptureForm from './CaptureForm.vue';
import HelpButton from '../help/HelpButton.vue';
import { ref, nextTick } from 'vue';
import { Plus, Inbox, X, Files } from 'lucide-vue-next';
import { useNavigation } from '../stores/navigation';
import { sectionFor, dockLink } from '../navigation';
import { kinds, type Kind } from '../model';
const emit = defineEmits<{ create: [kind: Kind] }>();
const navigation = useNavigation();
const visible = ref(false);
const sheet = ref<HTMLDialogElement>();
const form = ref<InstanceType<typeof CaptureForm>>();
const text = ref('');
const smart = ref(false);

async function show(intelligent = false) {
  smart.value = intelligent;
  visible.value = true;
  await nextTick();
  sheet.value?.showModal();
  await nextTick();
  form.value?.focus();
}
defineExpose({ show });
</script>
<template>
  <nav class="dock" aria-label="Accesos móviles">
    <template v-for="(link, i) in navigation.settings.dock.map(dockLink)" :key="link.path">
      <button
        v-if="i === 2"
        class="fab"
        data-walk="new"
        aria-label="Creación rápida"
        @click="show()"
      >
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
    @click.self="!form?.busy && sheet?.close()"
    @cancel="form?.busy && $event.preventDefault()"
  >
    <div class="dialog-body">
      <div class="panel-head">
        <h2><Inbox />Captura rápida</h2>
        <HelpButton label="Ayuda de captura rápida" :topic="smart ? 'captura' : 'bandeja'" /><button
          aria-label="Cerrar captura"
          :disabled="form?.busy"
          class="icon"
          @click="sheet?.close()"
        >
          <X />
        </button>
      </div>
      <CaptureForm sheet ref="form" v-model="text" v-model:smart="smart" @saved="sheet?.close()" />
      <div class="quick-grid" v-if="!smart && !form?.busy">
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
