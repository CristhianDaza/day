<script setup lang="ts">
import { ref, onMounted, computed, nextTick } from 'vue';
import { X, ArrowLeft, BookOpen } from 'lucide-vue-next';
import { byId } from './catalog';
import { helpLink } from './topics';
import Guide from './Guide.vue';
const props = defineProps<{ topic: string; center?: boolean }>();
defineEmits<{ close: [] }>();
const stack = ref([props.topic]);
const article = computed(() => byId.get(stack.value.at(-1)!) ?? byId.get('ayuda')!);
const panel = ref<HTMLDialogElement>();
async function read(id?: string) {
  if (id) stack.value.push(id);
  else stack.value.pop();
  await nextTick();
  panel.value?.querySelector<HTMLElement>('.guide-title')?.focus({ preventScroll: true });
  if (panel.value) panel.value.scrollTop = 0;
}
onMounted(() => panel.value?.showModal());
</script>
<template>
  <dialog
    ref="panel"
    class="guide-panel"
    aria-label="Ayuda contextual"
    @close="$emit('close')"
    @click.self="panel?.close()"
  >
    <div class="guide-bar">
      <button
        v-if="stack.length > 1"
        type="button"
        class="icon"
        aria-label="Artículo anterior"
        @click="read()"
      >
        <ArrowLeft />
      </button>
      <RouterLink v-if="center" :to="helpLink(article.id)" class="link" @click="panel?.close()"
        ><BookOpen />Ayuda y guías</RouterLink
      >
      <strong v-else>Ayuda de Daily</strong>
      <button
        type="button"
        class="icon"
        autofocus
        aria-label="Cerrar ayuda"
        @click="panel?.close()"
      >
        <X />
      </button>
    </div>
    <Guide :article="article" compact @read="read" />
  </dialog>
</template>
<style scoped>
.guide-panel {
  position: fixed;
  inset: 0 0 0 auto;
  margin: 0;
  width: min(100vw, 510px);
  height: 100dvh;
  max-width: none;
  max-height: none;
  padding: 0;
  border: 0;
  box-shadow: -10px 0 60px #0002;
  overscroll-behavior: contain;
  --space: clamp(18px, 4vw, 32px);
}
.guide-bar {
  position: sticky;
  top: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--panel);
  padding: calc(9px + env(safe-area-inset-top, 0px)) var(--space) 9px;
  border-bottom: 1px solid var(--line);
}
.guide-bar button:last-child {
  margin-left: auto;
}
.guide-panel .manual {
  padding: 24px var(--space) calc(32px + env(safe-area-inset-bottom, 0px));
}
@media (max-width: 640px) {
  .guide-panel {
    width: 100%;
  }
}
</style>
