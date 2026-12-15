<script setup lang="ts">
import HelpButton from '../help/HelpButton.vue';
import { ref } from 'vue';
import { Download } from 'lucide-vue-next';
import { useFocus } from '../stores/focus';
import { useDaily } from '../stores/daily';
import { offlineEnabled, changeOffline, demo } from '../services/records';
import { invitation, installed, workerStatus, install } from '../services/install';
const store = useDaily(),
  focus = useFocus();
const enabled = offlineEnabled(),
  confirming = ref(false),
  changing = ref(false),
  error = ref('');
async function apply() {
  if (focus.session || store.pending.size || store.unsynced || store.failed.length) return;
  changing.value = true;
  try {
    await changeOffline(!enabled);
  } catch {
    error.value =
      'No se pudo cambiar el almacenamiento. Cierra las otras pestañas de Daily y vuelve a intentarlo.';
    changing.value = false;
  }
}
</script>
<template>
  <section class="offline-options">
    <h2>
      Instalación y uso sin conexión
      <HelpButton topic="instalar" label="Ayuda sobre instalación y uso sin conexión" center />
    </h2>
    <p v-if="installed">Daily ya está instalada en este dispositivo.</p>
    <button v-else-if="invitation" class="secondary" @click="install">
      <Download />Instalar Daily
    </button>
    <p v-else>
      En la versión publicada, usa «Instalar aplicación» o «Añadir a la pantalla de inicio» en el
      menú de tu navegador.
    </p>
    <small v-if="workerStatus">{{ workerStatus }}</small>
    <p v-if="demo">La demo guarda los registros en este navegador.</p>
    <template v-else>
      <h3>
        Datos de Firestore ·
        {{ enabled ? 'Disponibles en este dispositivo' : 'Solo durante la sesión' }}
      </h3>
      <p>
        Actívalo solo en un dispositivo personal. Se guardan registros y notas privadas en este
        navegador. Necesitas una sesión iniciada para abrirlos. Los cambios pendientes se envían al
        recuperar la conexión.
      </p>
      <HelpButton
        topic="sincronizacion"
        label="Cómo sincronizar y resolver conflictos"
        center
        inline
      />
      <p v-if="focus.session">Termina la sesión de enfoque antes de cambiar el almacenamiento.</p>
      <p v-else-if="store.unsynced || store.pending.size || store.failed.length">
        Resuelve o sincroniza los cambios antes de continuar.
      </p>
      <template v-else-if="confirming">
        <p>
          {{
            enabled
              ? 'Se eliminará la caché local de Firestore. Tus datos en la nube se conservan.'
              : 'Este dispositivo conservará una copia local hasta que la desactives o cierres sesión desde Daily.'
          }}
          Se recargará la aplicación.
        </p>
        <div class="quick">
          <button class="secondary" :disabled="changing" @click="confirming = false">
            Cancelar</button
          ><button class="primary" :disabled="changing" @click="apply">Confirmar y recargar</button>
        </div>
      </template>
      <button v-else class="secondary" @click="confirming = true">
        {{ enabled ? 'Eliminar copia local' : 'Activar acceso sin conexión' }}
      </button>
      <p v-if="error" role="alert">{{ error }}</p>
    </template>
  </section>
</template>
