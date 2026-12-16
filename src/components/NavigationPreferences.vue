<script setup lang="ts">
import WorkspaceMode from './WorkspaceMode.vue';
import { ArrowUp, ArrowDown, X, Plus } from 'lucide-vue-next';
import { useNavigation } from '../stores/navigation';
import { defaultDock, dockLink, sections } from '../navigation';
import { storeToRefs } from 'pinia';
const navigation = useNavigation();
const { settings } = storeToRefs(navigation);
function addShortcut(event: Event) {
  const select = event.target as HTMLSelectElement;
  if (select.value && !settings.value.stars.includes(select.value))
    navigation.toggleStar(select.value);
  select.value = '';
}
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
    <WorkspaceMode />
    <small
      >Esencial reduce el menú, los bloques de Hoy y los formularios de tareas y reuniones. Avanzado
      muestra todas las áreas y recupera tu organización de Hoy.</small
    >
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
    <h3>Accesos rápidos</h3>
    <small
      >Ordena las secciones del menú. En el celular, Hoy muestra hasta cuatro accesos que no estén
      ya en la barra inferior o en las acciones del día.</small
    >
    <div v-for="(link, index) in navigation.shortcuts" :key="link.path" class="shortcut-row">
      <component :is="link.icon" />
      <span>{{ link.label }}</span>
      <button
        class="icon"
        :aria-label="'Subir acceso ' + link.label"
        :disabled="index === 0"
        @click="navigation.moveStar(index, -1)"
      >
        <ArrowUp />
      </button>
      <button
        class="icon"
        :aria-label="'Bajar acceso ' + link.label"
        :disabled="index === navigation.shortcuts.length - 1"
        @click="navigation.moveStar(index, 1)"
      >
        <ArrowDown />
      </button>
      <button
        class="icon"
        :aria-label="'Quitar acceso ' + link.label"
        @click="navigation.toggleStar(link.path)"
      >
        <X />
      </button>
    </div>
    <label v-if="settings.stars.length < sections.length - 1"
      >Añadir acceso rápido
      <select aria-label="Añadir acceso rápido" @change="addShortcut">
        <option value="">Elige una sección</option>
        <option
          v-for="s in sections.filter(
            (x) => x.path !== '/preferencias' && !settings.stars.includes(x.path)
          )"
          :key="s.path"
          :value="s.path"
        >
          {{ s.label }}
        </option>
      </select>
    </label>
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
