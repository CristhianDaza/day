<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { X, ArrowRight } from 'lucide-vue-next';
import { steps, useOrientation } from './orientation';
const tour = useOrientation(),
  router = useRouter();
const dialog = ref<HTMLDialogElement>(),
  panel = ref<HTMLElement>();
const index = computed(() => tour.progress.step),
  step = computed(() => steps[index.value]);
const busy = ref(false),
  error = ref(false);
const highlight = ref<Record<string, string>>();
const above = ref(false);
function position() {
  const matches = document.querySelectorAll<HTMLElement>('[data-walk="' + step.value.target + '"]');
  const target = Array.from(matches).find((el) => el.getBoundingClientRect().width > 0);
  const rect = target?.getBoundingClientRect();
  highlight.value = undefined;
  if (!rect) return;
  const required = (panel.value?.offsetHeight ?? 0) + 34;
  above.value = rect.top > innerHeight - rect.bottom;
  if (Math.max(rect.top, innerHeight - rect.bottom) < required) return;
  highlight.value = {
    top: rect.top - 5 + 'px',
    left: rect.left - 5 + 'px',
    width: rect.width + 10 + 'px',
    height: rect.height + 10 + 'px',
  };
}
let observer: ResizeObserver | undefined;
const removeHook = router.afterEach((to) => {
  if (!busy.value && to.path !== step.value.path) {
    dialog.value?.close();
    tour.origin = '';
  }
});
async function show(n: number) {
  if (busy.value) return;
  busy.value = true;
  error.value = false;
  try {
    const dest = steps[n].path;
    if (router.currentRoute.value.fullPath !== dest) await router.replace(dest);
    if (router.currentRoute.value.path !== dest) throw Error();
    tour.progress.step = n;
    await nextTick();
    document.scrollingElement?.scrollTo?.(0, 0);
    position();
    panel.value?.focus({ preventScroll: true });
  } catch {
    error.value = true;
    highlight.value = undefined;
  } finally {
    busy.value = false;
  }
}
async function exit(finished = false) {
  if (busy.value) return;
  busy.value = true;
  if (finished) tour.progress.finished = true;
  const origin = tour.origin;
  try {
    if (router.currentRoute.value.fullPath !== origin) await router.replace(origin);
  } finally {
    dialog.value?.close();
    tour.origin = '';
    await nextTick();
    document.querySelector<HTMLElement>('.start-tour')?.focus({ preventScroll: true });
  }
}
onMounted(() => {
  dialog.value?.showModal();
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(position);
    if (panel.value) observer.observe(panel.value);
  }
  window.addEventListener('resize', position);
  window.addEventListener('scroll', position, true);
  void show(index.value);
});
onUnmounted(() => {
  removeHook();
  observer?.disconnect();
  window.removeEventListener('resize', position);
  window.removeEventListener('scroll', position, true);
});
</script>
<template>
  <dialog class="tour" ref="dialog" aria-labelledby="tour-title" @cancel.prevent="exit()">
    <div v-if="highlight && !busy" class="halo" :style="highlight" aria-hidden="true" />
    <div v-else class="shade" />
    <section ref="panel" class="panel walk" :class="{ above }" tabindex="-1" aria-live="polite">
      <div class="walk-top">
        <strong>Recorrido · {{ index + 1 }} de {{ steps.length }}</strong
        ><button class="icon" :disabled="busy" aria-label="Salir del recorrido" @click="exit()">
          <X />
        </button>
      </div>
      <h2 id="tour-title">{{ step.title }}</h2>
      <p v-if="error" role="alert">
        No pudimos abrir la página. Sal del recorrido e inténtalo de nuevo.
      </p>
      <p v-else>{{ step.body }}</p>
      <div class="walk-bottom">
        <button class="link" :disabled="busy" @click="exit()">
          {{ index ? 'Salir y retomar' : 'Omitir' }}
        </button>
        <button v-if="index" :disabled="busy" @click="show(index - 1)">Atrás</button>
        <button
          class="primary"
          :disabled="busy || error"
          @click="index === steps.length - 1 ? exit(true) : show(index + 1)"
        >
          {{ index === steps.length - 1 ? 'Finalizar' : 'Siguiente' }}<ArrowRight />
        </button>
      </div>
    </section>
  </dialog>
</template>
<style scoped>
.tour {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100dvh;
  max-width: none;
  max-height: none;
  padding: 0;
  border: 0;
  overflow: hidden;
  background: transparent;
}
.tour::backdrop {
  background: transparent;
  backdrop-filter: none;
}
.shade,
.halo {
  position: absolute;
  pointer-events: none;
}
.shade {
  inset: 0;
  background: #090921aa;
}
.halo {
  border: 3px solid var(--highlight);
  box-shadow: 0 0 0 100vmax #090921aa;
  border-radius: 15px;
}
.walk {
  position: absolute;
  width: min(440px, 94%);
  left: 50%;
  transform: translateX(-50%);
  bottom: calc(14px + env(safe-area-inset-bottom, 0px));
  max-height: 90dvh;
  overflow: auto;
  padding: 12px 20px 20px;
  box-shadow: 0 12px 60px #0004;
  outline: none;
}
.walk.above {
  bottom: auto;
  top: calc(14px + env(safe-area-inset-top, 0px));
}
.walk-top,
.walk-bottom {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.walk-top {
  justify-content: space-between;
  color: var(--accent);
  font-size: 13px;
}
.walk-bottom .link {
  margin-right: auto;
}
.walk p {
  margin: 12px 0 18px;
}
@media (max-width: 420px) {
  .walk {
    padding-inline: 13px;
  }
  .walk-bottom button {
    font-size: 12px;
    padding-inline: 7px;
  }
}
</style>
