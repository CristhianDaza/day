<script setup lang="ts">
import WorkHours from './WorkHours.vue';
import { defaultSchedule, absenceError } from '../schedule';
import HelpButton from '../help/HelpButton.vue';
import { computed, ref } from 'vue';
import { useDaily } from '../stores/daily';
import type { Entry } from '../model';
const item = defineModel<Entry>({ required: true });
const store = useDaily();
const members = computed({
  get: () => item.value.members ?? [],
  set: (ids: string[]) => (item.value.members = ids),
});
const photoError = ref('');
function resetHours() {
  delete item.value.availability;
}
function addGoal() {
  item.value.growth = [
    ...(item.value.growth ?? []),
    { id: crypto.randomUUID(), title: '', action: '', target: '', progress: 0 },
  ];
}
function addPhoto(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  input.value = '';
  photoError.value = '';
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 100 * 1024) {
    photoError.value = 'Usa una imagen JPG, PNG o WebP de hasta 100 KB.';
    return;
  }
  const owner = item.value;
  const reader = new FileReader();
  reader.onerror = () => {
    photoError.value = 'No se pudo leer la foto.';
  };
  reader.onload = () => {
    if (item.value === owner && typeof reader.result === 'string') owner.photo = reader.result;
  };
  reader.readAsDataURL(file);
}
</script>
<template>
  <template v-if="item.kind === 'Persona'">
    <div class="template-line">
      <img class="avatar" v-if="item.photo" :src="item.photo" alt="Vista previa" />
      <label
        >Foto de perfil · hasta 100 KB<input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          @change="addPhoto"
      /></label>
      <button v-if="item.photo" type="button" class="secondary" @click="item.photo = ''">
        Quitar foto
      </button>
    </div>
    <small v-if="photoError" role="alert">{{ photoError }}</small>
    <div class="pair">
      <label>Rol<input v-model="item.role" maxlength="100" placeholder="Frontend" /></label>
      <label
        >Tecnologías<input
          v-model="item.technologies"
          maxlength="200"
          placeholder="Vue, TypeScript"
      /></label>
    </div>
    <label>Próximo seguimiento<input type="date" v-model="item.followUp" /></label>
    <section class="growth-fields availability-fields">
      <div class="view-line">
        <h3>Disponibilidad</h3>
        <HelpButton topic="capacidad" label="Ayuda sobre disponibilidad" />
      </div>
      <template v-if="item.availability">
        <WorkHours v-model="item.availability.schedule" />
        <h3>Ausencias</h3>
        <small>Jornadas completas, incluidas las dos fechas.</small>
        <div v-for="(absence, i) in item.availability.absences" :key="i" class="fields goal-form">
          <div class="pair">
            <label>Desde<input type="date" required v-model="absence.start" /></label>
            <label
              >Hasta<input type="date" required :min="absence.start" v-model="absence.end"
            /></label>
          </div>
          <button type="button" class="danger" @click="item.availability.absences.splice(i, 1)">
            Quitar ausencia
          </button>
        </div>
        <button
          type="button"
          class="link"
          @click="item.availability.absences.push({ start: store.today, end: store.today })"
        >
          Añadir ausencia
        </button>
        <small role="alert" v-if="absenceError(item.availability.absences)">{{
          absenceError(item.availability.absences)
        }}</small>
        <button type="button" class="secondary" @click="resetHours">
          Restablecer horario y quitar ausencias
        </button>
      </template>
      <template v-else>
        <small>Horario de referencia de lunes a viernes, de 08:00 a 17:00, sin descansos.</small>
        <button
          type="button"
          class="secondary"
          @click="item.availability = { schedule: defaultSchedule(), absences: [] }"
        >
          Personalizar disponibilidad
        </button>
      </template>
    </section>
    <details class="extra">
      <summary>Desarrollo y notas privadas</summary>
      <HelpButton inline topic="persona" label="Cómo definir objetivos y revisiones" />
      <div class="fields">
        <label>Fortalezas<textarea rows="2" v-model="item.strengths" maxlength="5000" /></label>
        <label
          >Objetivos de desarrollo<textarea rows="2" v-model="item.goals" maxlength="5000" />
        </label>
        <label
          >Notas privadas<textarea rows="3" v-model="item.privateNotes" maxlength="10000" />
        </label>
        <small>Esta información se guarda en tu espacio y queda fuera de Mi Daily.</small>
      </div>
    </details>
    <section class="growth-fields">
      <h3>Plan de crecimiento</h3>
      <small>Objetivos privados con una acción concreta y una fecha de revisión.</small>
      <div v-for="(goal, i) in item.growth" :key="goal.id" class="fields goal-form">
        <label
          >Objetivo {{ i + 1
          }}<input
            v-model.trim="goal.title"
            required
            pattern=".*\S.*"
            maxlength="150"
            placeholder="Ej. Liderar una revisión técnica"
        /></label>
        <label
          >Próximo paso<input v-model.trim="goal.action" maxlength="350" required pattern=".*\S.*"
        /></label>
        <div class="pair">
          <label>Fecha de revisión<input type="date" v-model="goal.target" required /></label>
          <label
            >Progreso (%)<input
              type="number"
              v-model.number="goal.progress"
              min="0"
              max="100"
              required
          /></label>
        </div>
        <button type="button" class="danger" @click="item.growth?.splice(i, 1)">
          Quitar objetivo
        </button>
      </div>
      <button type="button" class="link" @click="addGoal">Añadir objetivo</button>
    </section>
  </template>
  <template v-else>
    <div class="pair">
      <label>Fecha objetivo<input type="date" v-model="item.target" /></label>
      <label
        >Color<select
          :value="item.color ?? ''"
          @change="item.color = ($event.target as HTMLSelectElement).value"
        >
          <option value="">Automático</option>
          <option>Violeta</option>
          <option>Azul</option>
          <option>Verde</option>
          <option>Ámbar</option>
        </select></label
      >
    </div>
    <details v-if="store.people.length" class="extra">
      <summary>Integrantes · {{ members.length }}</summary>
      <label class="member" v-for="p in store.people" :key="p.id"
        ><input type="checkbox" v-model="members" :value="p.id" />{{ p.title }}</label
      >
      <small>También se muestran las personas con tareas asignadas.</small>
    </details>
  </template>
</template>
