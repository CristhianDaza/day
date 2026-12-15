<script setup lang="ts">
import HelpButton from '../help/HelpButton.vue';
import { computed, ref } from 'vue';
import { entry } from '../model';
import { useDaily } from '../stores/daily';
import { demo, draftKey } from '../services/records';
import { callService, type GitPage, type Issue } from '../services/connectors';
const store = useDaily();
const repo = ref(''),
  filter = ref('all'),
  type = ref(''),
  page = ref(1),
  busy = ref(false),
  error = ref(''),
  data = ref<GitPage>();
const key = draftKey + '.repo';
try {
  repo.value = localStorage.getItem(key) ?? '';
} catch {}
const rows = computed(
  () => data.value?.rows.filter((x) => !type.value || x.type === type.value) ?? []
);
const linked = computed(
  () =>
    new Map(
      store.items
        .filter((x) => x.github?.repo === data.value?.repo && !!x.github)
        .map((x) => [x.github!.number, x])
    )
);
async function query(p: number) {
  if (demo || busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    data.value = await callService<GitPage>({
      action: 'github',
      repo: repo.value.trim(),
      state: filter.value,
      page: p,
    });
    page.value = p;
    try {
      localStorage.setItem(key, data.value.repo);
    } catch {}
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
function create(x: Issue) {
  if (!data.value || linked.value.has(x.number)) return;
  const repo = data.value.repo;
  store.edit({
    ...entry('Tarea', ('#' + x.number + ' ' + x.title).slice(0, 150), store.today),
    github: { repo, number: x.number, type: x.type },
  });
}
</script>
<template>
  <article class="panel feature-panel connector">
    <h2>
      Pull requests e issues
      <HelpButton topic="github" label="Ayuda sobre pull requests e issues" center />
    </h2>
    <p>
      Consulta un repositorio y vincula sus pendientes a tareas. Las consultas son de solo lectura.
      La última selección se recuerda en este dispositivo.
    </p>
    <form @submit.prevent="query(1)">
      <fieldset :disabled="demo || busy">
        <div class="quick">
          <label
            >Repositorio<input
              required
              v-model.trim="repo"
              placeholder="organización/repositorio"
              maxlength="160"
              @input="data = undefined"
          /></label>
          <label
            >Estado<select v-model="filter" @change="data = undefined">
              <option value="all">Todos</option>
              <option value="open">Abiertos</option>
            </select></label
          >
          <label
            >Tipo en esta página<select v-model="type">
              <option value="">Todos</option>
              <option>PR</option>
              <option>Issue</option>
            </select></label
          >
        </div>
        <button class="primary">{{ busy ? 'Consultando…' : 'Consultar GitHub' }}</button>
      </fieldset>
    </form>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="data">
      <div class="view-line">
        <h3>{{ data.repo }} · Página {{ page }}</h3>
        <div class="quick">
          <button class="secondary" :disabled="busy || page === 1" @click="query(page - 1)">
            Anterior</button
          ><button class="secondary" :disabled="busy || !data.more" @click="query(page + 1)">
            Siguiente
          </button>
        </div>
      </div>
      <p v-if="!rows.length" class="empty">Sin resultados en esta página.</p>
      <div v-for="x in rows" :key="x.number" class="feature-row">
        <div>
          <a
            target="_blank"
            rel="noopener noreferrer"
            :href="
              'https://github.com/' +
              data.repo +
              '/' +
              (x.type === 'PR' ? 'pull' : 'issues') +
              '/' +
              x.number
            "
            >{{ x.type }} #{{ x.number }} · {{ x.title }}</a
          >
          <p>
            {{ x.state === 'open' ? 'Abierto' : 'Cerrado' }} ·
            {{ new Date(x.updated).toLocaleDateString('es-CO') }}
          </p>
        </div>
        <template v-if="linked.has(x.number)"
          ><small v-if="linked.get(x.number)?.deletedAt || linked.get(x.number)?.archived"
            >Archivada o en papelera</small
          >
          <button v-else class="secondary" @click="store.edit(linked.get(x.number)!)">
            Tarea {{ linked.get(x.number)?.done ? 'completada' : 'pendiente' }}
          </button></template
        >
        <button v-else class="secondary" @click="create(x)">Crear tarea</button>
      </div>
    </template>
  </article>
</template>
