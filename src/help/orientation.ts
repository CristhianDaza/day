import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { draftKey } from '../services/records';

export const steps = [
  {
    path: '/',
    target: 'today',
    title: 'Te damos la bienvenida a Daily',
    body: 'Aquí verás tus prioridades y el tiempo disponible. Pulsa Personalizar para ordenar los bloques y ajustar tu jornada. Este recorrido te muestra los controles sin crear registros. Puedes salir y retomarlo en cualquier momento.',
  },
  {
    path: '/',
    target: 'search',
    title: 'Encuentra lo que necesitas',
    body: 'Escribe en la barra para buscar registros. Pulsa Ctrl + K o el botón de comandos para ir a una página o crear algo. Fija secciones con la estrella del menú. Con el signo de interrogación puedes consultar la guía de cada pantalla.',
  },
  {
    path: '/proyectos',
    target: 'new',
    title: 'Crea un proyecto',
    body: 'Desde Proyectos pulsa Nuevo para agrupar tareas, reuniones y notas. En el celular toca el botón central y elige Proyecto. Prueba con una iniciativa pequeña y una fecha objetivo.',
  },
  {
    path: '/tareas',
    target: 'tasks',
    title: 'Organiza tu primera tarea',
    body: 'Usa Agregar tarea o Nuevo. Dale una fecha y vincúlala con el proyecto. Elige lista, Kanban o calendario. Con Guardar vista puedes reutilizar tus filtros.',
  },
  {
    path: '/bandeja',
    target: 'inbox',
    title: 'Captura una idea',
    body: 'Escribe una idea y pulsa Guardar. Para crear una tarea o reunión desde una frase, elige Captura inteligente y revisa la vista previa. Alt + I abre la captura rápida.',
  },
  {
    path: '/calendario',
    target: 'calendar',
    title: 'Consulta tu agenda',
    body: 'Cambia entre día, semana y mes. Elige una fecha para crear tareas y reuniones, o revisa si hay cruces de horario.',
  },
  {
    path: '/daily',
    target: 'daily',
    title: 'Prepara tu Daily',
    body: 'Elige el proyecto y el periodo para revisar avances, plan de hoy y bloqueos. Puedes incluir los cierres desde el último día de tu jornada semanal. Revisa el texto antes de copiarlo.',
  },
  {
    path: '/preferencias',
    target: 'settings',
    title: 'Haz que Daily sea tuya',
    body: 'Elige tema, color, jornada, página de inicio y accesos móviles. Aquí también están la instalación, los avisos y los respaldos. Puedes repetir el recorrido desde Ayuda y guías.',
  },
];
export const checklist = [
  { id: 'proyectos', label: 'Crear un proyecto' },
  { id: 'planificacion', label: 'Registrar una tarea' },
  { id: 'bandeja', label: 'Capturar una idea' },
  { id: 'calendario', label: 'Consultar la agenda' },
  { id: 'daily', label: 'Preparar mi Daily' },
  { id: 'preferencias', label: 'Personalizar Daily' },
];
export const useOrientation = defineStore('orientation', () => {
  const key = draftKey + '.onboarding.v1';
  const progress = ref({
    hidden: false,
    checked: [] as string[],
    step: 0,
    started: false,
    finished: false,
  });
  const volatile = ref(false);
  const origin = ref('');
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (data) {
      progress.value = {
        hidden: data.hidden === true,
        checked: checklist
          .filter((x) => Array.isArray(data.checked) && data.checked.includes(x.id))
          .map((x) => x.id),
        step: Number.isInteger(data.step) && steps[data.step] ? data.step : 0,
        started: data.started === true,
        finished: data.finished === true,
      };
    }
  } catch {
    volatile.value = true;
  }
  watch(
    progress,
    (value) => {
      try {
        localStorage.setItem(key, JSON.stringify(value));
        volatile.value = false;
      } catch {
        volatile.value = true;
      }
    },
    { deep: true, flush: 'sync' }
  );
  function start(path: string, restart = false) {
    if (restart || progress.value.finished) progress.value.step = 0;
    progress.value.started = true;
    progress.value.finished = false;
    origin.value = path;
  }
  return { progress, volatile, origin, start };
});
