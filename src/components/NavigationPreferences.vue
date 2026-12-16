<script setup lang="ts">
import { Plus } from 'lucide-vue-next';
import { useNavigation } from '../stores/navigation';
import { defaultDock, dockLink, sections } from '../navigation';
import { storeToRefs } from 'pinia';
const navigation = useNavigation();
const { settings } = storeToRefs(navigation);
function change(index: number, value: string) {
  const dock = [...settings.value.dock];
  const previous = dock.indexOf(value);
  if (previous !== -1) dock[previous] = dock[index];
  dock[index] = value;
  settings.value.dock = dock;
}
</script>
<template>
  <section class="device-settings panel">
    <h2>Inicio y navegación</h2>
    <label
      >Página de inicio
      <select v-model="settings.home" aria-label="Página de inicio">
        <option v-for="s in sections" :key="s.path" :value="s.path">{{ s.label }}</option>
      </select>
    </label>
    <small
      >Daily abre esta página al entrar por la dirección principal. Los enlaces directos mantienen
      su destino.</small
    >
    <h3>Barra inferior del celular</h3>
    <div class="dock-preview" aria-label="Vista previa de la barra móvil">
      <template v-for="(link, i) in settings.dock.map(dockLink)" :key="link.path">
        <div v-if="i === 2" class="new"><Plus /></div>
        <div :title="link.label">
          <component :is="link.icon" /><span>{{ link.short }}</span>
        </div>
      </template>
    </div>
    <div class="pair">
      <label v-for="(path, i) in settings.dock" :key="i"
        >Acceso {{ i + 1 }}
        <select
          :value="path"
          :aria-label="'Acceso móvil ' + (i + 1)"
          @change="change(i, ($event.target as HTMLSelectElement).value)"
        >
          <option v-for="s in sections" :key="s.path" :value="s.path">{{ s.label }}</option>
        </select>
      </label>
    </div>
    <small
      >Si eliges una sección que ya aparece en la barra, los dos accesos intercambian
      posiciones.</small
    >
    <button class="link" @click="settings.dock = [...defaultDock]">Restablecer barra móvil</button>
    <p v-if="navigation.error" role="alert">No se pudo guardar la navegación en este navegador.</p>
  </section>
</template>
<style scoped>
.dock-preview {
  border-radius: 14px;
  background: var(--field);
  border: 1px solid var(--line);
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  padding: 12px 4px;
  color: var(--muted);
  align-items: center;
}
.dock-preview div {
  display: grid;
  justify-items: center;
  gap: 5px;
  grid-template-columns: minmax(0, 1fr);
}
.dock-preview span {
  max-width: 100%;
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dock-preview .new {
  background: var(--primary);
  border-radius: 50%;
  width: 38px;
  height: 38px;
  place-items: center;
  justify-self: center;
  color: white;
}
.link {
  justify-self: start;
}
</style>
