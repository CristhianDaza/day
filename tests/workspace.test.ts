//file:noinspection JSVoidFunctionReturnValueUsed
// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mount, flushPromises, type DOMWrapper, type VueWrapper } from '@vue/test-utils';
import { createPinia, disposePinia, type Pinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { nextTick } from 'vue';
import { entry, seed, day } from '../src/model';
import { useDaily } from '../src/stores/daily';
import { activityLog, items, save } from '../src/services/records';
import { configureStartPage, routes } from '../src/router';
import App from '../src/App.vue';

vi.mock('../src/services/records', async () => {
  const { ref } = await import('vue');
  return {
    demo: true,
    items: ref([]),
    state: ref('ready'),
    cached: ref(false),
    failed: ref([]),
    unsynced: ref(false),
    syncFailure: ref(''),
    conflicts: ref([]),
    flush: vi.fn(),
    commitRecords: vi.fn(),
    activityLog: { events: ref([]), warning: ref(''), clear: vi.fn() },
    draftKey: 'daily.test.draft',
    offlineEnabled: () => false,
    changeOffline: vi.fn(),
    error: ref(''),
    login: vi.fn(),
    logout: vi.fn(),
    save: vi.fn(),
  };
});

type AppWrapper = Omit<VueWrapper, 'get'> & {
  get(selector: string): Omit<DOMWrapper<Element>, 'exists'>;
};
let wrapper: AppWrapper, pinia: Pinia, router: Router, store: ReturnType<typeof useDaily>;
const button = (label: string) => wrapper.findAll('button').find((b) => b.text().includes(label))!;
const openNew = () => wrapper.get('header .primary').trigger('click');
const title = () => wrapper.get('.editor input[maxlength="150"]');
const submit = async () => {
  await wrapper.get('dialog[open] form').trigger('submit');
  await flushPromises();
};
beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
  }
  items.value = seed();
  activityLog.events.value = [];
  vi.mocked(save)
    .mockReset()
    .mockImplementation(async (record, remove) => {
      items.value = items.value.filter((x) => x.id !== record.id);
      if (!remove) items.value.unshift({ ...record, updated: Date.now() });
    });
  router = createRouter({ history: createMemoryHistory(), routes });
  await router.push('/');
  await router.isReady();
  pinia = createPinia();
  wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router] } });
  store = useDaily();
  await flushPromises();
});
afterEach(() => {
  wrapper.unmount();
  disposePinia(pinia);
  document.body.innerHTML = '';
});
it('muestra la agenda, el contador total y las tareas de hoy por separado', async () => {
  expect(wrapper.get('.stats').text()).toContain('3Pendientes');
  expect(wrapper.get('.desktop nav b').text()).toBe('4');
  expect(wrapper.get('.ring').text()).toBe('25%');
  await wrapper.get('.dashboard .toggle').trigger('click');
  await flushPromises();
  expect(wrapper.get('.ring').text()).toBe('50%');
  await wrapper.get('.stats a:last-child').trigger('click');
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/tareas'));
  await flushPromises();
  expect(wrapper.findAll('.record')).toHaveLength(2);
  await wrapper.get('.toggle').trigger('click');
  await flushPromises();
  expect(wrapper.findAll('.record')).toHaveLength(1);
});
it.each(['Tarea', 'Proyecto', 'Persona', 'Reunión', 'Nota'] as const)(
  'crea y edita %s',
  async (kind) => {
    await openNew();
    await wrapper.get('dialog[open] select').setValue(kind);
    await title().setValue('Prueba');
    if (kind === 'Reunión') await wrapper.get('[type=time]').setValue('12:10');
    await submit();
    expect(items.value[0]).toMatchObject({ kind, title: 'Prueba' });
    store.edit(items.value[0]);
    await flushPromises();
    await title().setValue('Editado');
    await submit();
    expect(items.value[0].title).toBe('Editado');
  }
);
it('mantiene el borrador al cancelar, guarda antes de abrir un vínculo y protege la navegación', async () => {
  const p = store.projects.find((x) => x.title === 'Portal de clientes')!;
  store.edit(p);
  await flushPromises();
  expect(wrapper.get('[aria-label="Eliminar"]').attributes('disabled')).toBeDefined();
  await title().setValue('Renombrado');
  await wrapper.get('.related button').trigger('click');
  await button('Cancelar').trigger('click');
  expect((title().element as HTMLInputElement).value).toBe('Renombrado');
  await wrapper.get('.related button').trigger('click');
  await button('Guardar y continuar').trigger('click');
  await flushPromises();
  expect(store.index.get(p.id)?.title).toBe('Renombrado');
  await title().setValue('Otro cambio');
  await router.push('/notas');
  await flushPromises();
  expect(router.currentRoute.value.path).toBe('/');
  await button('Descartar cambios').trigger('click');
  await flushPromises();
  expect(router.currentRoute.value.path).toBe('/notas');
  expect(save).toHaveBeenCalledTimes(1);
});
it('protege Escape, el botón de cierre y títulos vacíos', async () => {
  await openNew();
  await title().setValue('   ');
  await submit();
  expect(save).not.toHaveBeenCalled();
  await wrapper.get('dialog[open]').trigger('cancel');
  await button('Cancelar').trigger('click');
  await wrapper.get('button[aria-label="Cerrar"]').trigger('click');
  await button('Descartar cambios').trigger('click');
  expect(store.editor).toBeNull();
});
it('recupera cambios de un guardado fallido sin bloquear otros registros', async () => {
  let reject!: (e: Error) => void;
  vi.mocked(save).mockImplementationOnce(
    () =>
      new Promise((_, fail) => {
        reject = fail;
      })
  );
  await openNew();
  await title().setValue('Recuperable');
  await submit();
  expect(store.pending.size).toBe(1);
  await wrapper.get('button[aria-label="Cerrar"]').trigger('click');
  expect(wrapper.get('.dashboard .toggle').attributes('disabled')).toBeUndefined();
  reject(new Error('offline'));
  await flushPromises();
  await button('Recuperar').trigger('click');
  await flushPromises();
  expect((title().element as HTMLInputElement).value).toBe('Recuperable');
  await submit();
  expect(store.failed).toHaveLength(0);
});
it('mueve a papelera, restaura y archiva sin borrar vínculos', async () => {
  const x = store.summary.tasks[0];
  store.edit(x);
  await flushPromises();
  await wrapper.get('[aria-label="Eliminar"]').trigger('click');
  await button('Mover a la papelera').trigger('click');
  await flushPromises();
  await router.push('/papelera');
  await flushPromises();
  expect(wrapper.get('.record').text()).toContain(x.title);
  await wrapper.get('.record .icon').trigger('click');
  await flushPromises();
  expect(store.index.get(x.id)?.deletedAt).toBeNull();
  store.edit(store.index.get(x.id));
  await flushPromises();
  await wrapper.get('[aria-label="Archivar"]').trigger('click');
  await button('Archivar').trigger('click');
  await flushPromises();
  await router.push('/archivo');
  await flushPromises();
  expect(wrapper.get('.record').text()).toContain(x.title);
});
it('navega en el menú móvil, busca y recupera el listado anterior', async () => {
  await wrapper.get('button[aria-label="Abrir menú"]').trigger('click');
  await wrapper.get('.drawer a[href="/equipo"]').trigger('click');
  await flushPromises();
  expect(router.currentRoute.value.path).toBe('/equipo');
  const search = wrapper.get('[type=search]');
  await search.setValue('andres');
  await vi.waitFor(() => expect(wrapper.findAll('.record')).toHaveLength(2));
  expect(wrapper.findAll('.search-group')).toHaveLength(2);
  expect(wrapper.get('.search-group mark').text()).toBe('Andrés');
  await search.setValue('');
  await flushPromises();
  expect(router.currentRoute.value.path).toBe('/equipo');
});
it('separa las reuniones por cerrar y permite crear tareas desde el proyecto', async () => {
  items.value.push(entry('Reunión', 'Anterior', day(-1)));
  await nextTick();
  expect(wrapper.get('.follow').text()).toContain('Anterior');
  expect(wrapper.get('.timeline').text()).not.toContain('Anterior');
  const p = store.projects[0];
  await router.push('/proyectos/' + p.id);
  await flushPromises();
  await button('Agregar tarea').trigger('click');
  await title().setValue('Tarea vinculada');
  await submit();
  expect(items.value[0].project).toBe(p.id);
});
it('guarda preferencias, colapsa el menú y responde a atajos', async () => {
  await router.push('/preferencias');
  await flushPromises();
  await wrapper.get('.settings form input').setValue('Ana Test');
  await wrapper.get('.settings form').trigger('submit');
  await wrapper.get('.settings select').setValue('light');
  await wrapper.get('.settings input[type=checkbox]').setValue(true);
  await wrapper.get('[aria-label="Contraer menú"]').trigger('click');
  expect(document.documentElement.dataset.theme).toBe('light');
  expect(JSON.parse(localStorage.getItem('daily.preferences.v1')!)).toMatchObject({
    name: 'Ana Test',
    theme: 'light',
    compact: true,
    collapsed: true,
  });
  window.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, key: 'n' }));
  await flushPromises();
  expect(store.editor?.kind).toBe('Nota');
});
it('permite destacar una nota y abrirla desde la barra lateral', async () => {
  await router.push('/notas');
  await flushPromises();
  await wrapper.get('[aria-label^="Favorito "]').trigger('click');
  await flushPromises();
  const link = wrapper.get('.desktop .pinned');
  await link.trigger('click');
  await flushPromises();
  expect(store.editor?.item?.title).toBe(link.text());
});
it('solo borra definitivamente después de confirmar en la papelera', async () => {
  const note = entry('Nota', 'Eliminar');
  items.value.push({ ...note, deletedAt: Date.now() });
  await router.push('/papelera');
  await flushPromises();
  await wrapper.get('[aria-label^="Eliminar definitivamente "]').trigger('click');
  await flushPromises();
  expect(save).not.toHaveBeenCalled();
  await wrapper.get('dialog[open] .danger').trigger('click');
  await flushPromises();
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ id: note.id }), true);
  expect(store.index.has(note.id)).toBe(false);
});
it('cancela una reunión y la encuentra por su estado', async () => {
  const meeting = store.summary.meetings[0];
  store.edit(meeting);
  await flushPromises();
  await wrapper.get('dialog[open] select').setValue('Cancelada');
  await submit();
  expect(store.summary.meetings).toHaveLength(2);
  await router.push('/reuniones?estado=canceladas');
  await flushPromises();
  expect(wrapper.get('.record').text()).toContain(meeting.title);
});

it('cambia una tarea de columna, la reabre y filtra por responsable', async () => {
  await router.push('/tareas?vista=kanban');
  await flushPromises();
  expect(wrapper.findAll('.kanban section')).toHaveLength(6);
  const first = store.summary.tasks[0];
  await wrapper.get('[aria-label="Mover ' + first.title + '"]').setValue('Completada');
  await flushPromises();
  expect(store.index.get(first.id)?.done).toBe(true);
  expect(wrapper.get('[data-state="Completada"]').text()).toContain(first.title);
  await wrapper.get('[aria-label="Mover ' + first.title + '"]').setValue('En progreso');
  await flushPromises();
  expect(store.index.get(first.id)?.done).toBe(false);
  await wrapper.get('[aria-label="Filtrar por persona"]').setValue(first.person);
  await flushPromises();
  expect(wrapper.findAll('.ticket')).toHaveLength(1);
});
it('mueve por arrastre y protege las dependencias', async () => {
  await router.push('/tareas?vista=kanban');
  await flushPromises();
  const task = store.summary.tasks[0];
  const target = wrapper.get('[data-state="Bloqueada"]');
  await wrapper.get('[data-state="En revisión"] .ticket').trigger('dragstart');
  await target.trigger('drop');
  await flushPromises();
  expect(store.index.get(task.id)?.taskState).toBe('Bloqueada');
  const dependent = { ...task, dependency: store.summary.tasks[1].id };
  expect(await store.toggle(dependent)).toBe(false);
  expect(store.failure).toContain('Completa primero');
});
it('crea una tarea en la fecha seleccionada en el calendario', async () => {
  await router.push('/tareas?vista=calendario');
  await flushPromises();
  const tomorrow = day(1);
  await wrapper.get('.month button[aria-label^="' + tomorrow + '"]').trigger('click');
  await button('Agregar tarea').trigger('click');
  await flushPromises();
  expect((wrapper.get('dialog[open] input[type=date]').element as HTMLInputElement).value).toBe(
    tomorrow
  );
});
it('edita subtareas sin mutar el registro original al descartar', async () => {
  const item = store.items.find((x) => x.steps?.length)!;
  store.edit(item);
  await flushPromises();
  await wrapper.get('[aria-label="Subtarea 1"]').setValue('Cambio descartado');
  await wrapper.get('[aria-label="Cerrar"]').trigger('click');
  await button('Descartar cambios').trigger('click');
  await flushPromises();
  expect(item.steps?.[0].title).toBe('Revisar capacidad');
});
it('guarda etiquetas y una subtarea en una tarea nueva', async () => {
  await openNew();
  await title().setValue('Mi tarea');
  await wrapper.get('[placeholder="Frontend, sprint, revisión"]').setValue('Vue, UI, Vue');
  await button('Agregar subtarea').trigger('click');
  await wrapper.get('[aria-label="Subtarea 1"]').setValue('Verificar vista');
  await submit();
  expect(items.value[0].tags).toEqual(['Vue', 'UI']);
  expect(items.value[0].steps?.[0].title).toBe('Verificar vista');
});
it('genera una sola ocurrencia aunque se reabra y complete de nuevo', async () => {
  const x = { ...store.summary.tasks[0], recurrence: 'Semanal' as const };
  await store.toggle(x);
  const saved = store.index.get(x.id)!;
  expect(saved.nextTask).toBeTruthy();
  await store.toggle(saved);
  await store.toggle(store.index.get(x.id)!);
  const calls = vi.mocked(save).mock.calls;
  expect(calls[0][2]?.id).toBe(saved.nextTask);
  expect(calls[2][2]).toBeUndefined();
});
it('crea un 1:1 desde el perfil y convierte el acuerdo en una tarea con trazabilidad', async () => {
  const person = store.people.find((x) => x.title.includes('Laura'))!;
  await router.push('/equipo/' + person.id);
  await flushPromises();
  await button('Programar 1:1').trigger('click');
  await flushPromises();
  await wrapper.get('input[type=time]').setValue('09:30');
  await button('Agregar acuerdo').trigger('click');
  await wrapper.get('[aria-label="Acuerdo 1"]').setValue('Seguimiento privado');
  await button('Guardar y crear tarea').trigger('click');
  await flushPromises();
  const meeting = items.value[0];
  expect(meeting.template).toBe('1:1');
  expect(meeting.person).toBe(person.id);
  expect((title().element as HTMLInputElement).value).toBe('Seguimiento privado');
  await submit();
  expect(items.value[0]).toMatchObject({
    person: person.id,
    meetingId: meeting.id,
    agreementId: meeting.agreements?.[0].id,
  });
  expect(await store.persist({ ...items.value[0], id: 'otra' }, '')).toBe(false);
  await router.push('/daily');
  await flushPromises();
  expect(wrapper.text()).not.toContain('Seguimiento privado');
});
it('edita el texto de Mi Daily sin alterar registros y copia solo por petición', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  try {
    await router.push('/daily');
    await flushPromises();
    expect(writeText).not.toHaveBeenCalled();
    await wrapper.get('.brief textarea').setValue('Mi selección');
    await button('Copiar resumen').trigger('click');
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith('Mi selección');
    expect(save).not.toHaveBeenCalled();
    await button('Regenerar').trigger('click');
    await flushPromises();
    expect((wrapper.get('.brief textarea').element as HTMLTextAreaElement).value).toContain(
      '¿Qué hice ayer?'
    );
  } finally {
    Reflect.deleteProperty(navigator, 'clipboard');
  }
});
it('abre el tablero del proyecto y conserva los filtros al cambiar de vista', async () => {
  const project = store.projects[0];
  await router.push('/proyectos/' + project.id);
  await flushPromises();
  await wrapper.get('.overview a[href^="/tareas"]').trigger('click');
  await flushPromises();
  expect(router.currentRoute.value.query.proyecto).toBe(project.id);
  expect(wrapper.findAll('.ticket')).toHaveLength(store.projectTasks.get(project.id)!.length);
  await button('Lista').trigger('click');
  await flushPromises();
  expect(router.currentRoute.value.query.proyecto).toBe(project.id);
});

it('mantiene los cambios del perfil y el seguimiento privado fuera del reporte', async () => {
  const person = store.people[0];
  store.edit(person);
  await flushPromises();
  await wrapper.get('input[placeholder="Frontend"]').setValue('Líder');
  await wrapper.get('.extra textarea:last-of-type').setValue('No publicar');
  await wrapper.get('input[type=date]').setValue(day());
  await submit();
  expect(store.index.get(person.id)?.role).toBe('Líder');
  expect(wrapper.get('.follow').text()).toContain(person.title);
  await router.push('/daily');
  await flushPromises();
  expect(wrapper.text()).not.toContain('No publicar');
});
it('añade un integrante al proyecto y lo muestra en su ficha', async () => {
  const person = store.people.find((p) => p.title.includes('Laura'))!;
  const project = store.projects.find((p) => p.title.includes('pagos'))!;
  store.edit(project);
  await flushPromises();
  const option = wrapper.get('input[value="' + person.id + '"]');
  await option.setValue(true);
  await submit();
  expect(store.index.get(project.id)?.members).toContain(person.id);
  await router.push('/equipo/' + person.id);
  await flushPromises();
  expect(wrapper.get('.overview').text()).toContain(project.title);
});
it('muestra, descarta y retira recordatorios y permite reprogramar', async () => {
  const task = store.summary.tasks[0];
  task.reminder = day(-1) + 'T10:00';
  await nextTick();
  expect(wrapper.get('.reminder').text()).toContain(task.title);
  await wrapper.get('.reminder .icon').trigger('click');
  await flushPromises();
  expect(wrapper.find('.reminder').exists()).toBe(false);
  store.edit(store.index.get(task.id)!);
  await flushPromises();
  await button('Mañana').trigger('click');
  await submit();
  expect(store.index.get(task.id)?.date).toBe(day(1));
});

it('Nuevo hereda el contexto del tablero filtrado', async () => {
  const project = store.projects[0],
    person = store.people[0];
  await router.push({
    path: '/tareas',
    query: {
      vista: 'kanban',
      proyecto: project.id,
      persona: person.id,
      prioridad: 'Alta',
      flujo: 'En progreso',
    },
  });
  await flushPromises();
  await openNew();
  await title().setValue('Nueva tarea filtrada');
  await submit();
  expect(items.value[0]).toMatchObject({
    project: project.id,
    person: person.id,
    priority: 'Alta',
    taskState: 'En progreso',
  });
  expect(wrapper.get('.kanban').text()).toContain('Nueva tarea filtrada');
});

it('abre el calendario, navega por día y crea una reunión en la fecha seleccionada', async () => {
  await router.push('/calendario');
  await flushPromises();
  expect(wrapper.findAll('.day-cell')).toHaveLength(7);
  await wrapper.get('.date-nav .view-switch button').trigger('click');
  expect(wrapper.get('.date-nav .view-switch button').attributes('aria-pressed')).toBe('true');
  await wrapper.get('[aria-label="Periodo siguiente"]').trigger('click');
  await wrapper.get('.panel-head .quick button:last-child').trigger('click');
  await flushPromises();
  expect(store.editor?.kind).toBe('Reunión');
  expect(store.editor?.item?.date).toBe(day(1));
});
it('detecta cruces y crea sesiones independientes desde el formulario', async () => {
  store.create('Reunión');
  await flushPromises();
  await title().setValue('Serie');
  await wrapper.get('input[type=time]').setValue('09:05');
  expect(wrapper.get('.conflicts').text()).toContain('Daily del equipo');
  await wrapper.get('[aria-label="Repetición de la reunión"]').setValue('Semanal');
  await wrapper.get('input[max="12"]').setValue(3);
  await submit();
  expect(vi.mocked(save).mock.calls.at(-1)?.[2]).toHaveLength(2);
});
it('genera siete barras y permite cambiar la semana del informe', async () => {
  await router.push('/informes');
  await flushPromises();
  expect(wrapper.findAll('.bar-pair')).toHaveLength(7);
  const current = wrapper.get('.date-nav h2').text();
  await wrapper.get('[aria-label="Semana anterior"]').trigger('click');
  await flushPromises();
  expect(wrapper.get('.date-nav h2').text()).not.toBe(current);
});
it('edita una decisión, conserva una versión y muestra su estado en la colección', async () => {
  await router.push('/decisiones');
  await flushPromises();
  await openNew();
  await flushPromises();
  await title().setValue('ADR 1');
  await wrapper.get('.editor textarea').setValue('Contexto inicial');
  await submit();
  expect(items.value[0].decision?.context).toBe('Contexto inicial');
  store.edit(items.value[0]);
  await flushPromises();
  await title().setValue('ADR 2');
  await submit();
  expect(items.value[0].versions?.[0].title).toBe('ADR 1');
  expect(wrapper.get('.record').text()).toContain('Propuesta');
});
it('recupera un borrador automático y lo quita al guardar', async () => {
  store.create('Nota');
  await flushPromises();
  await title().setValue('Idea');
  await new Promise((r) => setTimeout(r, 710));
  store.refreshDrafts();
  expect(store.drafts[0].title).toBe('Idea');
  store.editor = null;
  await nextTick();
  await button('Recuperar borrador').trigger('click');
  await flushPromises();
  expect((title().element as HTMLInputElement).value).toBe('Idea');
  await submit();
  expect(store.drafts).toHaveLength(0);
});

it('abre texto literal, edita Markdown y conserva tablas, menciones y formato al reabrir', async () => {
  await import('../src/components/NoteEditor.vue');
  const note = { ...entry('Nota'), title: 'Original', details: '<b>texto literal</b>' };
  items.value.push(note);
  store.edit(note);
  await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true));
  expect(wrapper.get('.ProseMirror').text()).toBe(note.details);
  expect(wrapper.find('.ProseMirror b').exists()).toBe(false);
  const editor = (
    wrapper.get('.ProseMirror').element as HTMLElement & { editor: import('@tiptap/core').Editor }
  ).editor;
  editor.commands.setContent(
    '## Registro\n\n**Cambio**\n\n| A | B |\n| --- | --- |\n| Uno | Dos |\n\nFin',
    { contentType: 'markdown' }
  );
  expect(editor.getMarkdown()).toContain('**Cambio**');
  expect(editor.getMarkdown()).toContain('| Uno | Dos |');
  editor.commands.setTextSelection('Registro'.length + 1);
  const person = store.people[0];
  await wrapper.get('[aria-label="Mencionar persona o nota"]').trigger('click');
  await wrapper
    .findAll('.note-menu button')
    .find((b) => b.text().includes(person.title))!
    .trigger('click');
  await submit();
  expect(items.value[0].details).toContain('Cambio');
  expect(items.value[0].references).toEqual([person.id]);
  store.edit(items.value[0]);
  await flushPromises();
  expect(wrapper.get('.ProseMirror strong').text()).toBe('Cambio');
  expect(wrapper.get('.ProseMirror table').text()).toContain('Dos');
  expect(wrapper.get('.ProseMirror .note-ref').text()).toContain(person.title);
});

it('recupera una copia cuando ya se actualizó la nota y retira el borrador al guardar', async () => {
  const note = entry('Nota', 'Actual');
  items.value.push(note);
  sessionStorage.setItem(
    'daily.test.draft.' + note.id,
    JSON.stringify({ ...note, updated: note.updated - 10, title: 'Anterior' })
  );
  store.refreshDrafts();
  store.recoverDraft(store.drafts[0]);
  await flushPromises();
  await submit();
  expect(store.index.get(note.id)?.title).toBe('Actual');
  expect(items.value[0].title).toContain('Anterior');
  expect(store.drafts).toHaveLength(0);
});

it('captura desde el botón móvil, procesa la idea y conserva su identidad', async () => {
  await wrapper.get('.fab').trigger('click');
  await flushPromises();
  await wrapper.get('[aria-label="Idea rápida"]').setValue('  Revisar métricas  ');
  await wrapper.get('.quick-sheet form').trigger('submit');
  await flushPromises();
  const idea = items.value[0];
  expect(idea).toMatchObject({ title: 'Revisar métricas', kind: 'Nota', inbox: true });
  await router.push('/bandeja');
  await flushPromises();
  await button('Convertir en tarea').trigger('click');
  await flushPromises();
  await submit();
  expect(store.index.get(idea.id)).toMatchObject({ kind: 'Tarea', date: day(), inbox: false });
  expect(wrapper.text()).toContain('Tu bandeja está al día');
});
it('crea y reutiliza plantillas independientemente de la tarea resultante', async () => {
  await router.push('/plantillas');
  await flushPromises();
  await button('Nueva plantilla').trigger('click');
  await flushPromises();
  await title().setValue('Validación');
  await button('Agregar paso').trigger('click');
  await wrapper.get('[aria-label="Paso 1"]').setValue('Pruebas');
  await submit();
  const original = items.value[0];
  expect(original.blueprint).toBe('Tarea');
  await button('Usar plantilla').trigger('click');
  await flushPromises();
  await title().setValue('Validación API');
  await submit();
  expect(items.value[0].steps?.[0].title).toBe('Pruebas');
  expect(items.value[0].steps?.[0].id).not.toBe(original.steps?.[0].id);
  expect(store.index.get(original.id)?.title).toBe('Validación');
});
it('termina un pomodoro aunque se navegue y no registra el descanso', async () => {
  const { useFocus } = await import('../src/stores/focus');
  const focus = useFocus(pinia);
  const task = store.summary.tasks[0];
  await router.push('/enfoque');
  await flushPromises();
  await wrapper.get('[aria-label="Tarea de enfoque"]').setValue(task.id);
  await wrapper.get('.timer-panel input').setValue(1);
  await wrapper.get('.timer-panel form').trigger('submit');
  await flushPromises();
  expect(focus.session?.task).toBe(task.id);
  await router.push('/');
  await flushPromises();
  expect(wrapper.get('.focus-status').text()).toBe('01:00');
  const now = vi.spyOn(Date, 'now').mockReturnValue(focus.session!.started + 72000);
  try {
    focus.tick();
    await router.push('/enfoque');
    await flushPromises();
    expect(wrapper.get('[role=timer]').text()).toBe('00:00');
    await button('Registrar tiempo').trigger('click');
    await flushPromises();
    expect(store.index.get(task.id)?.logs?.[0].seconds).toBe(60);
    expect(focus.mode).toBe('Descanso');
    focus.start();
    await focus.finish();
    expect(save).toHaveBeenCalledTimes(1);
  } finally {
    now.mockRestore();
  }
});
it('permite registrar tiempo manual y deja el registro en el informe personal', async () => {
  store.edit(store.summary.tasks[0]);
  await flushPromises();
  await wrapper.get('.editor input[max="1440"]').setValue(42);
  await button('Añadir minutos').trigger('click');
  await submit();
  expect(items.value[0].logs?.[0].seconds).toBe(2520);
  await router.push('/informes');
  await flushPromises();
  expect(wrapper.text()).toContain('42 min');
});
it('guarda objetivos privados, los separa del resumen y muestra 1:1 en orden reciente', async () => {
  const person = store.people[0];
  const first = { ...entry('Reunión', '1:1 anterior', day(-4), '', person.id), done: true };
  const last = { ...first, id: 'last', title: '1:1 más reciente', date: day(-1) };
  items.value.push(first, last);
  store.edit(person);
  await flushPromises();
  await button('Añadir objetivo').trigger('click');
  const inputs = wrapper.findAll('.goal-form input');
  await inputs[0].setValue('Objetivo privado');
  await inputs[1].setValue('Revisar el plan');
  await inputs[2].setValue(day());
  await inputs[3].setValue(40);
  await submit();
  await router.push('/equipo/' + person.id);
  await flushPromises();
  expect(wrapper.get('.goal').text()).toContain('40%');
  expect(wrapper.text().indexOf(last.title)).toBeLessThan(wrapper.text().indexOf(first.title));
  await router.push('/liderazgo');
  await flushPromises();
  expect(wrapper.text()).toContain('1 objetivo por revisar');
  await router.push('/daily');
  await flushPromises();
  expect(wrapper.text()).not.toContain('Objetivo privado');
});
it('programa un sprint, conserva la retrospectiva y valida las fechas y el alcance', async () => {
  await router.push('/sprints');
  await flushPromises();
  await button('Nuevo sprint').trigger('click');
  await flushPromises();
  await title().setValue('Sprint A');
  await wrapper.get('.editor input[maxlength="250"]').setValue('Nueva página');
  const option = wrapper.get('.sprint-options input');
  const taskId = (option.element as HTMLInputElement).value;
  await option.setValue(true);
  await wrapper.get('.editor textarea').setValue('Entregamos a tiempo');
  await submit();
  const saved = items.value[0];
  expect(saved.sprint?.tasks).toEqual([taskId]);
  expect(wrapper.get('.sprint').text()).toContain('Entregamos a tiempo');
  expect(store.related(taskId)).toContainEqual(saved);
  expect(await store.persist({ ...saved, sprint: { ...saved.sprint!, end: day(-1) } }, '')).toBe(
    false
  );
  expect(
    await store.persist({ ...saved, sprint: { ...saved.sprint!, tasks: ['missing'] } }, '')
  ).toBe(false);
  expect(save).toHaveBeenCalledTimes(1);
});
it('mantiene riesgos y deuda dentro del flujo de tareas y del filtro del proyecto', async () => {
  const project = store.projects[0];
  await router.push('/liderazgo?proyecto=' + project.id);
  await flushPromises();
  await button('Nuevo riesgo').trigger('click');
  await flushPromises();
  await title().setValue('Dependencia externa');
  await wrapper.get('.extra textarea').setValue('Plan alternativo');
  await submit();
  expect(items.value[0]).toMatchObject({
    tracking: 'Riesgo',
    project: project.id,
    mitigation: 'Plan alternativo',
  });
  expect(wrapper.get('.register-entry').text()).toContain('Plan alternativo');
  await store.toggle(items.value[0]);
  await nextTick();
  expect(wrapper.find('.register-entry').exists()).toBe(false);
  await button('Incluir completadas').trigger('click');
  expect(wrapper.get('.register-entry').text()).toContain('Dependencia externa');
});

it('mantiene el proyecto del filtro al crear un sprint desde la cabecera', async () => {
  const p = store.projects[0];
  await router.push('/sprints');
  await flushPromises();
  await wrapper.get('[aria-label="Proyecto de sprints"]').setValue(p.id);
  await flushPromises();
  await openNew();
  await flushPromises();
  expect(store.editor?.item?.project).toBe(p.id);
});
it('conserva el cronómetro ante un guardado fallido y reintenta sin duplicar el tiempo', async () => {
  const { useFocus } = await import('../src/stores/focus');
  const focus = useFocus(pinia);
  const task = store.summary.tasks[0];
  focus.mode = 'Libre';
  focus.taskId = task.id;
  focus.start();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(focus.session!.started + 90000);
  try {
    vi.mocked(save).mockRejectedValueOnce(new Error('sin red'));
    await focus.finish();
    expect(focus.session?.runningSince).toBeNull();
    expect(focus.spent).toBe(90000);
    clock.mockReturnValue(focus.session!.started + 130000);
    await focus.finish();
    expect(focus.session).toBeNull();
    expect(store.index.get(task.id)?.logs).toHaveLength(1);
    expect(store.index.get(task.id)?.logs?.[0].seconds).toBe(90);
  } finally {
    clock.mockRestore();
  }
});

it('muestra el estado real de la tarea vinculada en el historial de 1:1', async () => {
  const p = store.people[0];
  const meeting = {
    ...entry('Reunión', '1:1 con Ana', day(), '', p.id),
    done: true,
    agreements: [{ id: 'acuerdo', title: 'Revisar pruebas', done: false }],
  };
  const task = {
    ...entry('Tarea', 'Pruebas', day(), '', p.id),
    meetingId: meeting.id,
    agreementId: 'acuerdo',
    done: true,
  };
  items.value = [...items.value, meeting, task];
  await router.push('/equipo/' + p.id);
  await flushPromises();
  expect(wrapper.text()).toContain('✓ Revisar pruebas');
  await store.toggle(task);
  await flushPromises();
  expect(wrapper.text()).toContain('• Revisar pruebas');
});

it('recupera el texto de Mi Daily, el periodo y el proyecto al volver, hasta regenerar', async () => {
  await router.push('/daily');
  await flushPromises();
  const project = store.projects[0];
  await wrapper.get('[aria-label="Proyecto del resumen"]').setValue(project.id);
  await wrapper.get('[aria-label="Periodo de avances"]').setValue('true');
  await wrapper.get('.brief textarea').setValue('Plan editado');
  await router.push('/tareas');
  await router.push('/daily');
  await flushPromises();
  expect((wrapper.get('.brief textarea').element as HTMLTextAreaElement).value).toBe(
    'Plan editado'
  );
  expect(
    (wrapper.get('[aria-label="Periodo de avances"]').element as HTMLSelectElement).value
  ).toBe('true');
  expect(
    (wrapper.get('[aria-label="Proyecto del resumen"]').element as HTMLSelectElement).value
  ).toBe(project.id);
  await button('Regenerar').trigger('click');
  expect(sessionStorage.getItem('daily.test.draft.standup')).toBeNull();
  expect(wrapper.get('[aria-label="Proyecto del resumen"]').attributes('disabled')).toBeUndefined();
});
it('permite ordenar y ocultar módulos y validar el horario, también después de volver a Hoy', async () => {
  await button('Personalizar').trigger('click');
  await flushPromises();
  const form = wrapper.get('dialog[open] form');
  const start = form.findAll('input[type=time]')[0];
  await start.setValue('18:00');
  expect(form.get('.primary').attributes('disabled')).toBeDefined();
  await start.setValue('07:30');
  await form.get('[aria-label="Subir Prioridades"]').trigger('click');
  await form.findAll('.module-option input')[1].setValue(false);
  await form.trigger('submit');
  expect(wrapper.find('.stats').exists()).toBe(false);
  expect(wrapper.get('.dashboard > :first-child').classes()).toContain('priorities');
  await router.push('/tareas');
  await router.push('/');
  await flushPromises();
  expect(wrapper.get('.capacity').text()).toContain('07:30');
  expect(wrapper.find('.stats').exists()).toBe(false);
  await button('Personalizar').trigger('click');
  await flushPromises();
  await button('Restablecer').trigger('click');
  await wrapper.get('dialog[open] form').trigger('submit');
  expect(wrapper.find('.stats').exists()).toBe(true);
});
it('muestra una línea de tiempo con reuniones, tiempo registrado y el reloj actual', async () => {
  const task = store.summary.tasks[0];
  task.logs = [{ id: 'time', at: Date.now(), mode: 'Manual', seconds: 600 }];
  await button('Línea de tiempo').trigger('click');
  const log = wrapper.get('.day-log');
  expect(log.text()).toContain('Daily del equipo');
  expect(log.text()).toContain('Manual · 10 min');
  expect(log.text()).toContain('Ahora');
  await log.get('button').trigger('click');
  await flushPromises();
  expect(wrapper.get('.entry-panel').attributes('open')).toBeDefined();
});
it('inicia un Pomodoro sin reemplazar la sesión ni sugerir tareas con dependencias', async () => {
  const parent = entry('Tarea', 'Revisar', day());
  items.value = [parent, { ...entry('Tarea', 'Publicar', day(-1)), dependency: parent.id }];
  await nextTick();
  expect(wrapper.get('.dashboard').text()).not.toContain('Publicar');
  await wrapper.get('[aria-label="Iniciar Pomodoro para Revisar"]').trigger('click');
  await flushPromises();
  expect(wrapper.get('.focus-status').classes()).toContain('running');
  expect(wrapper.find('.start-task').exists()).toBe(false);
  await wrapper.get('.priorities a').trigger('click');
  await vi.waitFor(() => expect(router.currentRoute.value.query.flujo).toBe('bloqueos'));
  expect(wrapper.get('.records').text()).toContain('Publicar');
  expect(wrapper.get('.records').text()).not.toContain('Revisar');
});
it('comparte las secciones fijadas y plegadas entre el menú móvil y el escritorio', async () => {
  await wrapper.get('.drawer [aria-label="Fijar sección Tareas"]').trigger('click');
  expect(wrapper.get('.desktop .nav-group a').attributes('href')).toBe('/tareas');
  const management = wrapper.findAll('.desktop .eyebrow').find((x) => x.text() === 'Gestión')!;
  await management.trigger('click');
  expect(
    wrapper
      .findAll('.drawer .eyebrow')
      .find((x) => x.text() === 'Gestión')!
      .attributes('aria-expanded')
  ).toBe('false');
  await router.push('/tareas?vista=kanban');
  await router.push('/proyectos');
  await flushPromises();
  expect(wrapper.get('.drawer .recent-page').attributes('href')).toBe('/tareas?vista=kanban');
  await wrapper.get('.drawer .recent-page').trigger('click');
  await vi.waitFor(() => expect(router.currentRoute.value.query.vista).toBe('kanban'));
});
it('abre la paleta por teclado y por botón, navega, busca sin acentos y ejecuta una acción', async () => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
  await flushPromises();
  const search = wrapper.get('.palette input');
  expect(document.activeElement).toBe(search.element);
  await search.setValue('liderazgo');
  await search.trigger('keydown', { key: 'Enter' });
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/liderazgo'));
  await wrapper.get('.palette-toggle').trigger('click');
  await flushPromises();
  const input = wrapper.get('.palette input');
  await input.setValue('andres');
  expect(wrapper.get('.commands').text()).toContain('Andrés Ruiz');
  await input.setValue('crear reunion');
  await input.trigger('keydown', { key: 'ArrowDown' });
  expect(wrapper.get('[aria-selected="true"]').text()).toContain('Ver resultados');
  await input.trigger('keydown', { key: 'ArrowUp' });
  await input.trigger('keydown', { key: 'Enter' });
  await flushPromises();
  expect(store.editor?.kind).toBe('Reunión');
});
it('la nube verde solo aparece para el estado sincronizado y permite consultar el estado', async () => {
  const sync = vi.spyOn(store, 'sync', 'get');
  for (const status of [
    'Sincronizado',
    'Pendiente de sincronizar',
    'Sin conexión',
    'Guardando…',
    'Conectando…',
    'Error al guardar',
    'Conflicto de sincronización',
  ]) {
    sync.mockReturnValue(status);
    wrapper.vm.$forceUpdate();
    store.failure = status;
    await nextTick();
    expect(wrapper.get('.sync').attributes('data-state')).toBe(status);
    expect(wrapper.find('.sync [class*="cloud-check"]').exists()).toBe(status === 'Sincronizado');
    await wrapper.get('.sync').trigger('click');
    expect(wrapper.get('.sync-detail').text()).toBe(status);
    await wrapper.get('.sync').trigger('click');
  }
  sync.mockRestore();
});

// jsdom doesn't apply width queries. Resolve only the app's pixel breakpoints,
// then check the resulting display rules and interact with the mounted controls.
function stylesAt(width: number) {
  const style = document.createElement('style');
  style.textContent = readFileSync('src/style.css', 'utf8').replace(
    /@import '(.+?)';/g,
    (_, file) => readFileSync('src/' + file, 'utf8')
  );
  document.head.append(style);
  const rules = Array.from(style.sheet!.cssRules);
  style.textContent = rules
    .map((rule) => {
      if (!(rule instanceof CSSMediaRule)) return rule.cssText;
      const matches = rule.conditionText.split(',').some((part) => {
        const limits = Array.from(part.matchAll(/(min|max)-width:\s*(\d+)px/g));
        return (
          limits.length > 0 &&
          limits.every(([, kind, n]) => (kind === 'min' ? width >= Number(n) : width <= Number(n)))
        );
      });
      return matches ? Array.from(rule.cssRules, (r) => r.cssText).join('\n') : '';
    })
    .join('\n');
  return style;
}

it.each([320, 375, 430, 640, 768, 900, 1024, 1440])(
  'aplica navegación, filtros y editor para %i px',
  async (width) => {
    const sheet = stylesAt(width);
    const css = (selector: string) => getComputedStyle(wrapper.get(selector).element);
    try {
      expect(css('.day-routine button').minHeight).toBe('44px');
      expect(css('.dock').display).toBe(width <= 900 ? 'grid' : 'none');
      expect(css('.sidebar.desktop').display === 'none').toBe(width <= 900);
      expect(css('.toolbar > .primary').display === 'none').toBe(width <= 900);
      expect(css('.dashboard').gridTemplateColumns.match(/minmax/g)).toHaveLength(
        width <= 1120 ? 1 : 2
      );
      const sidebar = width <= 900 ? '.drawer' : '.desktop';
      await wrapper.get(sidebar + ' [aria-label="Fijar sección Tendencias"]').trigger('click');
      await wrapper.get(sidebar + ' .workspace-mode button').trigger('click');
      expect(css('.mobile-shortcuts').display).toBe(width <= 900 ? 'grid' : 'none');
      expect(css('.today-tools').display).toBe(width <= 640 ? 'grid' : 'flex');
      if (width <= 900) expect(css('.drawer .workspace-mode button').minHeight).toBe('44px');
      await wrapper.get(sidebar + ' .workspace-mode button:last-child').trigger('click');
      await router.push('/buscar?tipo=Tarea');
      await flushPromises();
      const cols = width <= 540 ? 1 : width <= 900 ? 2 : 3;
      expect(
        css('.search-fields').gridTemplateColumns.startsWith(
          cols === 1 ? 'minmax' : 'repeat(' + cols
        )
      ).toBe(true);
      expect(css('.search-fields select').minHeight).toBe('44px');
      if (width <= 900) expect(css('.search-fields input').fontSize).toBe('16px');
      await wrapper.get('.search-expand').trigger('click');
      expect(css('.search-fields').display).toBe('none');
      await router.push('/tendencias');
      await flushPromises();
      expect(css('.trend-grid').gridTemplateColumns.match(/minmax/g)).toHaveLength(
        width > 1180 ? 2 : 1
      );
      expect(css('.trend-bars button').minHeight).toBe('44px');
      expect(css('.trend-compare tbody tr').display).toBe(width <= 520 ? 'grid' : 'table-row');
      if (width <= 680) expect(css('.trend-filters select').fontSize).toBe('16px');
      await wrapper.get('.trend-bars button').trigger('click');
      expect(wrapper.get('.trend-bars button').attributes('aria-pressed')).toBe('true');
      await router.push('/revision-semanal');
      await flushPromises();
      expect(css('.review-steps').gridTemplateColumns.startsWith('repeat(2')).toBe(width <= 760);
      expect(css('.review-metrics').gridTemplateColumns.startsWith('repeat(2')).toBe(width <= 1120);
      expect(css('.review-steps button').minHeight).toBe('44px');
      await wrapper.get('.review-steps button:nth-child(2)').trigger('click');
      await wrapper.get('.review-late .secondary').trigger('click');
      expect(css('.review-move').gridTemplateColumns.match(/minmax/g)).toHaveLength(
        width > 760 ? 2 : 1
      );
      if (width <= 520) expect(css('.review-late .review-line').flexDirection).toBe('column');
      await wrapper.get('.review-late .secondary').trigger('click');
      expect(wrapper.find('.review-move').exists()).toBe(false);
      expect(save).not.toHaveBeenCalled();
      await wrapper.get('.review-steps button:nth-child(3)').trigger('click');
      expect(css('.review-team').gridTemplateColumns.startsWith('repeat(2')).toBe(width > 760);
      await wrapper.get('.review-steps button:last-child').trigger('click');
      if (width <= 760) expect(css('.review-options input').fontSize).toBe('16px');
      await router.push('/liderazgo');
      await flushPromises();
      expect(css('.assignment-fields').gridTemplateColumns.startsWith('repeat(2')).toBe(
        width > 800
      );
      expect(css('.capacity-person summary').gridTemplateColumns.match(/minmax/g)).toHaveLength(
        width <= 430 ? 1 : width <= 800 ? 2 : 3
      );
      if (width <= 640) expect(css('.assignment-fields select').minHeight).toBe('44px');
      await router.push('/automatizaciones');
      await flushPromises();
      expect(css('.rule-grid').gridTemplateColumns.match(/minmax/g)).toHaveLength(
        width <= 1120 ? 1 : 2
      );
      await wrapper.get('.rule-example:last-child').trigger('click');
      expect(css('.rule-form .pair').gridTemplateColumns.startsWith('repeat(2')).toBe(width > 640);
      if (width <= 640) expect(css('.rule-form select').minHeight).toBe('44px');
      await wrapper.get('.rule-form .secondary').trigger('click');
      await router.push('/notificaciones');
      await flushPromises();
      expect(css('.notice-tools').gridTemplateColumns.match(/minmax/g)).toHaveLength(
        width > 1120 ? 2 : 1
      );
      expect(css('.notice-tools').gridTemplateColumns.startsWith('auto')).toBe(width > 640);
      expect(css('.notice-bell').width).toBe(width <= 640 ? '44px' : '40px');
      await wrapper.get('.pause-toggle').trigger('click');
      expect(css('.pause-toggle').width).toBe('44px');
      expect(css('.pause-custom').gridTemplateColumns.endsWith('auto')).toBe(width > 640);
      if (width <= 640) expect(css('.pause-custom input').fontSize).toBe('16px');
      await wrapper.get('.pause-toggle').trigger('click');
      expect(css('.read-toggle').minHeight).toBe('44px');
      await wrapper.get('.notice-row .read-toggle').trigger('click');
      expect(wrapper.get('.notice-row').classes()).not.toContain('unread');
      const tomorrow = day(1, store.now);
      const nextMonday = day(1 + ((8 - new Date(tomorrow + 'T12:00').getDay()) % 7), store.now);
      await router.push('/planificar?fecha=' + nextMonday);
      await flushPromises();
      expect(css('.plan-grid').gridTemplateColumns.match(/minmax/g)).toHaveLength(
        width <= 1120 ? 1 : 2
      );
      await button('Generar propuesta').trigger('click');
      expect(css('.plan-inputs').gridTemplateColumns.endsWith('1fr')).toBe(width > 640);
      if (width <= 640) expect(css('.plan-inputs input').minHeight).toBe('44px');
      await button('Descartar').trigger('click');
      await router.push('/preferencias');
      await flushPromises();
      expect(css('.settings').gridTemplateColumns.startsWith('repeat(2')).toBe(width > 1120);
      expect(css('.notice-settings').display).toBe('grid');
      expect(css('.backup select').minHeight).toBe('44px');
      if (width <= 640) expect(css('.backup select').fontSize).toBe('16px');
      const upload = wrapper.get('.backup input[type=file]');
      const file = {
        text: async () =>
          JSON.stringify({
            format: 'daily.workspace',
            version: 2,
            entries: [],
            preferences: { tareas: [{ name: 'Ahora', filters: { vista: 'lista' } }] },
          }),
      };
      Object.defineProperty(upload.element, 'files', { value: [file] });
      await upload.trigger('change');
      await flushPromises();
      expect(css('.backup-choice').gridTemplateColumns).toMatch(/^minmax\(0(?:px)?, 1fr\)$/);
      if (width <= 640) expect(css('.backup-preview .primary').width).toBe('100%');
      await wrapper.get('.backup-preview .quick:last-child button:last-child').trigger('click');
      expect(css('.category-options').gridTemplateColumns.startsWith('repeat(2')).toBe(width > 480);
      expect(css('.category-options label').minHeight).toBe('44px');
      expect(wrapper.findAll('.accent-picker button')).toHaveLength(5);
      expect(wrapper.findAll('.dock-preview div')).toHaveLength(5);
      await router.push('/tareas?prioridad=Alta');
      await flushPromises();
      expect(css('.task-filters').display).toBe(width <= 640 ? 'none' : 'flex');
      expect(css('.filter-switch').display).toBe(width <= 640 ? 'flex' : 'none');
      if (width <= 640) {
        const toggle = wrapper.get('.filter-switch');
        expect(toggle.text()).toContain('1');
        await toggle.trigger('click');
        expect(css('.task-filters').display).toBe('flex');
        await wrapper.get('[aria-label="Filtrar por prioridad"]').setValue('Media');
        await vi.waitFor(() => expect(router.currentRoute.value.query.prioridad).toBe('Media'));
        await toggle.trigger('click');
        expect(css('.task-filters').display).toBe('none');
      }
      await wrapper.get('.record-body').trigger('click');
      await flushPromises();
      if (width >= 901) expect(css('.entry-panel').height).toBe(window.innerHeight + 'px');
      if (width <= 640) expect(css('.entry-panel').width).toBe('100%');
      await wrapper.get('.entry-panel [aria-label="Cerrar"]').trigger('click');
      expect(store.editor).toBeNull();
      await wrapper.get('.dock .fab').trigger('click');
      await flushPromises();
      await wrapper.get('.quick-sheet .capture-switch button:last-child').trigger('click');
      expect(css('.capture-switch button').minHeight).toBe('44px');
      await wrapper.get('.capture-phrase textarea').setValue('Revisar mañana 15:30');
      await wrapper.get('.capture-phrase').trigger('submit');
      expect(
        css('.capture-fields').gridTemplateColumns.startsWith(width <= 480 ? 'minmax' : 'repeat(2')
      ).toBe(true);
      expect(css('.capture-preview select').minHeight).toBe('44px');
      if (width <= 900) expect(css('.capture-preview input').fontSize).toBe('16px');
      await wrapper.get('[aria-label="Cerrar captura"]').trigger('click');
      items.value.push(
        { ...entry('Nota', 'Definir alcance mañana'), inbox: true },
        { ...entry('Nota', 'Idea para después'), inbox: true }
      );
      await router.push('/bandeja');
      await flushPromises();
      await button('Organizar ideas').trigger('click');
      await button('Seleccionar todas').trigger('click');
      expect(css('.idea-choice').minHeight).toBe('44px');
      await button('Revisar selección').trigger('click');
      await wrapper.get('.idea-original button').trigger('click');
      expect(
        css('.idea-card .idea-fields').gridTemplateColumns.startsWith(
          width <= 540 ? 'minmax' : 'repeat(2'
        )
      ).toBe(true);
      expect(css('.idea-fields select').minHeight).toBe('44px');
      if (width <= 900) expect(css('.idea-fields input').fontSize).toBe('16px');
      if (width <= 640) expect(css('.inbox-review').width).toBe('100%');
      await wrapper.get('.idea-footer .primary').trigger('click');
      expect(wrapper.get('.inbox-review h2').text()).toBe('Confirmar cambios');
      await wrapper.get('[aria-label="Cerrar revisión"]').trigger('click');
      expect(wrapper.find('.inbox-review').exists()).toBe(false);
      const after = items.value[0];
      activityLog.events.value = [
        {
          id: 'sample',
          origin: 'registro',
          at: Date.now(),
          rows: [
            { before: { ...after, title: 'Versión anterior', updated: after.updated - 1 }, after },
          ],
        },
      ];
      await router.push('/actividad');
      await flushPromises();
      const filters = css('.activity-filters').gridTemplateColumns;
      expect(
        filters.startsWith(
          width <= 420
            ? 'minmax'
            : width <= 760
              ? 'repeat(2'
              : width <= 1220
                ? 'repeat(4'
                : 'minmax'
        )
      ).toBe(true);
      expect(css('.activity-filters select').minHeight).toBe('44px');
      if (width <= 900) expect(css('.activity-filters input').fontSize).toBe('16px');
      await wrapper.get('.activity-row').trigger('click');
      await flushPromises();
      expect(
        css('.activity-diff').gridTemplateColumns.startsWith(width <= 540 ? 'minmax' : 'repeat(2')
      ).toBe(true);
      expect(css('.activity-dialog .primary').minHeight).toBe('44px');
      await wrapper.get('.activity-dialog .icon').trigger('click');
      expect(save).not.toHaveBeenCalled();
    } finally {
      sheet.remove();
    }
  }
);

it('guarda color, tema del sistema, destino inicial y reordena accesos sin duplicar el botón central', async () => {
  await router.push('/preferencias');
  await flushPromises();
  await wrapper.get('.settings select').setValue('system');
  await wrapper.get('.accent-picker button[data-accent="teal"]').trigger('click');
  expect(document.documentElement.dataset).toMatchObject({ accent: 'teal', theme: 'system' });
  expect(JSON.parse(localStorage.getItem('daily.preferences.v1')!)).toMatchObject({
    accent: 'teal',
    theme: 'system',
  });
  await wrapper.get('[aria-label="Página de inicio"]').setValue('/notas');
  await wrapper.get('[aria-label="Acceso móvil 1"]').setValue('/calendario');
  await wrapper.get('[aria-label="Acceso móvil 4"]').setValue('/liderazgo');
  const dock = () => wrapper.findAll('.dock a').map((a) => a.attributes('href'));
  expect(dock()).toEqual(['/calendario', '/tareas', '/', '/liderazgo']);
  expect(wrapper.get('.dock .fab').element).toBe(wrapper.get('.dock').element.children[2]);
  expect(JSON.parse(localStorage.getItem('daily.test.draft.navigation.v1')!)).toMatchObject({
    home: '/notas',
    dock: dock(),
  });
  await button('Restablecer barra móvil').trigger('click');
  expect(dock()).toEqual(['/', '/tareas', '/calendario', '/bandeja']);
  await wrapper.get('.dock .fab').trigger('click');
  await flushPromises();
  expect(wrapper.find('.quick-sheet[open]').exists()).toBe(true);
});
it.each([
  ['/', '/tareas', '/tareas'],
  ['/notas', '/tareas', '/notas'],
  ['/?q=algo', '/tareas', '/?q=algo'],
  ['/', '//example.invalid', '/'],
])('inicio %s con preferencia %s permite volver a Hoy', async (path, home, expected) => {
  const local = createRouter({ history: createMemoryHistory(), routes });
  configureStartPage(local, home);
  await local.push(path);
  expect(local.currentRoute.value.fullPath).toBe(expected);
  await local.push('/proyectos');
  await local.push('/');
  expect(local.currentRoute.value.fullPath).toBe('/');
});
it('usa una jornada común en Preferencias y Hoy, y descarta cambios al cerrar sin aplicar', async () => {
  await router.push('/preferencias');
  await flushPromises();
  const form = wrapper.get('form.schedule');
  const now = new Date(store.now);
  const ids = [1, 2, 3, 4, 5, 6, 0];
  for (const [i, dayButton] of form.findAll('.week button').entries()) {
    if ((dayButton.attributes('aria-pressed') === 'true') !== (ids[i] === now.getDay()))
      await dayButton.trigger('click');
  }
  await button('Añadir descanso').trigger('click');
  expect(form.get('.primary').attributes('disabled')).toBeDefined();
  await form.get('[aria-label="Inicio del descanso 1"]').setValue('12:00');
  await form.get('[aria-label="Fin del descanso 1"]').setValue('13:00');
  await form.trigger('submit');
  expect(JSON.parse(localStorage.getItem('daily.test.draft.dashboard.v1')!)).toMatchObject({
    days: [now.getDay()],
    breaks: [{ start: '12:00', end: '13:00' }],
  });
  await router.push('/');
  await flushPromises();
  await button('Línea de tiempo').trigger('click');
  expect(wrapper.get('.day-log').text()).toContain('Descanso hasta las 13:00');
  await button('Personalizar').trigger('click');
  await flushPromises();
  await wrapper.get('[aria-label="Quitar descanso 1"]').trigger('click');
  await wrapper.get('[aria-label="Cerrar personalización"]').trigger('click');
  expect(wrapper.get('.day-log').text()).toContain('Descanso hasta las 13:00');
});
async function saveView(name: string) {
  await wrapper.get('.saved-views > button').trigger('click');
  await flushPromises();
  await wrapper.get('.saved-editor input').setValue(name);
  await wrapper.get('.saved-editor form').trigger('submit');
  await flushPromises();
}
it('guarda una vista filtrada, la recupera, actualiza y elimina sin modificar las tareas', async () => {
  await router.push('/tareas?vista=kanban&prioridad=Alta&estado=pendientes&extra=ignorar');
  await flushPromises();
  await saveView('Urgentes');
  await router.push('/notas');
  await router.push('/tareas');
  await flushPromises();
  await wrapper.get('.saved-view button').trigger('click');
  await vi.waitFor(() =>
    expect(router.currentRoute.value.query).toEqual({
      vista: 'kanban',
      prioridad: 'Alta',
      estado: 'pendientes',
    })
  );
  await router.push('/tareas?flujo=bloqueos');
  await wrapper.get('.saved-view .icon').trigger('click');
  await flushPromises();
  await wrapper.get('.saved-editor input').setValue('Bloqueos');
  await wrapper.get('.saved-editor input[type=checkbox]').setValue(true);
  await wrapper.get('.saved-editor form').trigger('submit');
  await flushPromises();
  expect(wrapper.get('.saved-view').text()).toContain('Bloqueos');
  expect(wrapper.get('.saved-view button').attributes('aria-pressed')).toBe('true');
  await wrapper.get('.saved-view .icon').trigger('click');
  await flushPromises();
  await wrapper.get('.saved-editor .danger').trigger('click');
  await wrapper.get('.saved-editor form').trigger('submit');
  expect(wrapper.find('.saved-view').exists()).toBe(false);
  expect(save).not.toHaveBeenCalled();
});
it('separa vistas de reuniones y calendario y bloquea nombres duplicados', async () => {
  await router.push('/reuniones?estado=anteriores');
  await flushPromises();
  await saveView('Revisión');
  await router.push('/calendario');
  await flushPromises();
  expect(wrapper.find('.saved-view').exists()).toBe(false);
  await wrapper.get('[aria-label="Proyecto del calendario"]').setValue(store.projects[0].id);
  await button('Mes').trigger('click');
  await saveView('Revisión');
  await button('Semana').trigger('click');
  await wrapper.get('[aria-label="Proyecto del calendario"]').setValue('');
  await wrapper.get('.saved-view button').trigger('click');
  expect(
    (wrapper.get('[aria-label="Proyecto del calendario"]').element as HTMLSelectElement).value
  ).toBe(store.projects[0].id);
  expect(button('Mes').attributes('aria-pressed')).toBe('true');
  await router.push('/reuniones');
  await flushPromises();
  await wrapper.get('.saved-view button').trigger('click');
  await vi.waitFor(() => expect(router.currentRoute.value.query.estado).toBe('anteriores'));
  await wrapper.get('.saved-views > button').trigger('click');
  await flushPromises();
  await wrapper.get('.saved-editor input').setValue(' revision ');
  expect(wrapper.get('.saved-editor .primary').attributes('disabled')).toBeDefined();
});

async function openPlanner() {
  store.now = new Date(2026, 11, 15, 7, 55).getTime();
  items.value = [
    { ...entry('Tarea', 'Plan de entrega', store.today), estimate: 50 },
    { ...entry('Reunión', 'Equipo', store.today), time: '09:00' },
  ];
  await router.push('/planificar');
  await flushPromises();
}
it('permite ajustar, aceptar y descartar sin modificar los registros de trabajo', async () => {
  await openPlanner();
  await button('Generar propuesta').trigger('click');
  const start = wrapper.get('.plan-inputs input[type=time]');
  await start.setValue('08:40');
  expect(wrapper.get('.plan-block').text()).toContain('reunión');
  expect(button('Aceptar plan').attributes('disabled')).toBeDefined();
  await wrapper.get('.plan-inputs input[type=number]').setValue('20');
  expect(button('Aceptar plan').attributes('disabled')).toBeUndefined();
  await wrapper.get('[aria-label="Quitar bloque 1"]').trigger('click');
  expect(wrapper.find('.plan-block').exists()).toBe(false);
  await wrapper.get('.plan-side button').trigger('click');
  await wrapper.get('.plan-inputs input[type=number]').setValue('20');
  await wrapper.get('.day-planner form').trigger('submit');
  expect(wrapper.get('.saved-block').text()).toContain('08:00 – 08:20');
  const key = 'daily.test.draft.plans.v1';
  const stored = localStorage.getItem(key);
  expect(JSON.parse(stored!)[store.today]).toEqual([
    { taskId: items.value[0].id, start: '08:00', minutes: 20 },
  ]);
  await button('Editar plan').trigger('click');
  await wrapper.get('.plan-inputs input[type=number]').setValue('35');
  await button('Descartar').trigger('click');
  expect(localStorage.getItem(key)).toBe(stored);
  expect(save).not.toHaveBeenCalled();
  await router.push('/');
  await flushPromises();
  expect(wrapper.get('.capacity').text()).toContain('30 min');
  await button('Línea de tiempo').trigger('click');
  expect(wrapper.get('.day-log').text()).toContain('Bloque planificado hasta las 08:20');
  await router.push('/calendario');
  await flushPromises();
  await wrapper.get('.plan-next').trigger('click');
  await vi.waitFor(() => expect(router.currentRoute.value.query.fecha).toBe(store.today));
  await flushPromises();
  await wrapper.get('.saved-block a').trigger('click');
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/enfoque'));
  await flushPromises();
  expect((wrapper.get('[aria-label="Tarea de enfoque"]').element as HTMLSelectElement).value).toBe(
    items.value[0].id
  );
});
it('avisa si cambia una reunión y confirma el borrado de un solo día', async () => {
  await openPlanner();
  await button('Generar propuesta').trigger('click');
  await wrapper.get('.day-planner form').trigger('submit');
  items.value[1].time = '08:05';
  await nextTick();
  expect(wrapper.get('.saved-block .late').text()).toContain('reunión');
  await button('Eliminar plan').trigger('click');
  await button('Cancelar').trigger('click');
  expect(wrapper.find('.saved-block').exists()).toBe(true);
  await button('Eliminar plan').trigger('click');
  await button('Sí, eliminar').trigger('click');
  expect(wrapper.find('.saved-block').exists()).toBe(false);
  expect(save).not.toHaveBeenCalled();
});
it('conserva el borrador si falla el almacenamiento local y detecta inicios pasados', async () => {
  await openPlanner();
  await button('Generar propuesta').trigger('click');
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw new Error('quota');
  });
  try {
    await wrapper.get('.day-planner form').trigger('submit');
    expect(wrapper.get('.day-planner [role=alert]').text()).toContain('almacenamiento');
    expect(wrapper.find('.plan-block').exists()).toBe(true);
  } finally {
    write.mockRestore();
  }
  store.now += 6 * 60000;
  await nextTick();
  expect(button('Aceptar plan').attributes('disabled')).toBeDefined();
  expect(wrapper.get('.plan-block').text()).toContain('inicio ya pasó');
});

it('conserva un bloque en curso al editar y libera su tiempo al terminar la tarea', async () => {
  await openPlanner();
  items.value.push({ ...entry('Tarea', 'Pendiente de Ana', store.today, '', 'ana'), estimate: 30 });
  await nextTick();
  expect(wrapper.get('.plan-side').text()).not.toContain('Pendiente de Ana');
  await wrapper.get('.plan-controls input').setValue(true);
  await button('Generar propuesta').trigger('click');
  expect(wrapper.findAll('.plan-block')).toHaveLength(3);
  await wrapper.get('.day-planner form').trigger('submit');
  store.now += 15 * 60000;
  await nextTick();
  await button('Editar plan').trigger('click');
  expect(wrapper.findAll('.plan-block')).toHaveLength(3);
  expect(button('Aceptar plan').attributes('disabled')).toBeUndefined();
  await wrapper.get('.day-planner form').trigger('submit');
  items.value[0].done = true;
  await nextTick();
  expect(wrapper.get('.saved-block').text()).toContain('Tarea completada');
  expect(wrapper.find('.plan-warning').exists()).toBe(false);
  expect(wrapper.get('.plan-slots').text()).toContain('08:10 – 08:50');
  await router.push('/');
  await flushPromises();
  expect(wrapper.find('.plan-warning').exists()).toBe(false);
  expect(wrapper.get('.plan-next').text()).toContain('Pendiente de Ana');
});

it('edita horarios y ausencias desde Equipo, valida cruces y aísla el borrador', async () => {
  store.now = new Date(2026, 11, 15, 8).getTime();
  const person = entry('Persona', 'Ana');
  items.value = [person];
  await router.push('/equipo/' + person.id);
  await flushPromises();
  expect(wrapper.get('.capacity-panel').text()).toContain('Jornada de referencia');
  await button('Editar disponibilidad').trigger('click');
  await flushPromises();
  await button('Personalizar disponibilidad').trigger('click');
  await wrapper.get('.availability-fields input[type=time]').setValue('09:00');
  await button('Añadir descanso').trigger('click');
  await wrapper.get('[aria-label="Inicio del descanso 1"]').setValue('12:00');
  await wrapper.get('[aria-label="Fin del descanso 1"]').setValue('13:00');
  await button('Añadir ausencia').trigger('click');
  await button('Añadir ausencia').trigger('click');
  await submit();
  expect(save).not.toHaveBeenCalled();
  expect(wrapper.get('.availability-fields').text()).toContain('se superponen');
  await button('Quitar ausencia').trigger('click');
  await submit();
  expect(store.index.get(person.id)?.availability?.schedule.start).toBe('09:00');
  expect(wrapper.get('.capacity-days').text()).toContain('Ausencia');
  expect(wrapper.get('.capacity-panel').text()).toContain('Jornada personalizada');
  await button('Editar perfil').trigger('click');
  await flushPromises();
  await wrapper.get('[aria-label="Fin del descanso 1"]').setValue('14:00');
  await button('Quitar ausencia').trigger('click');
  expect(store.index.get(person.id)?.availability?.schedule.breaks[0].end).toBe('13:00');
  expect(store.index.get(person.id)?.availability?.absences).toHaveLength(1);
  await button('Restablecer horario').trigger('click');
  await submit();
  expect(store.index.get(person.id)?.availability).toBeUndefined();
  expect(wrapper.get('.capacity-panel').text()).toContain('Jornada de referencia');
});
it('compara carga global, filtra tareas y solo reasigna con confirmación e historial', async () => {
  store.now = new Date(2026, 11, 15, 8).getTime();
  const project = entry('Proyecto', 'Aplicación');
  const ana = entry('Persona', 'Ana');
  const luis = entry('Persona', 'Luis');
  const ticket = {
    ...entry('Tarea', 'Diseño', store.today, project.id, ana.id),
    priority: 'Baja',
    estimate: 90,
  };
  const other = {
    ...entry('Tarea', 'Otros proyectos', store.today, 'otro', luis.id),
    estimate: 510,
  };
  items.value = [
    project,
    ana,
    luis,
    ticket,
    other,
    { ...entry('Tarea', 'Privada', store.today, project.id), excludeDaily: true },
  ];
  await router.push('/liderazgo?proyecto=' + project.id);
  await flushPromises();
  await wrapper.get('[aria-label="Periodo de capacidad"]').setValue('1');
  expect(wrapper.findAll('.capacity-days > div')).toHaveLength(1);
  const [taskSelect, owner] = wrapper.findAll('.assignment-fields select');
  expect(taskSelect.text()).not.toContain('Otros proyectos');
  expect(taskSelect.text()).not.toContain('Privada');
  await taskSelect.setValue(ticket.id);
  await owner.setValue(luis.id);
  expect(wrapper.get('.assignment-preview').text()).toContain('Sobrecarga · 1 h');
  expect(save).not.toHaveBeenCalled();
  await wrapper.get('.assignment-preview .secondary').trigger('click');
  expect(store.index.get(ticket.id)?.person).toBe(ana.id);
  await taskSelect.setValue(ticket.id);
  await owner.setValue(luis.id);
  await button('Confirmar asignación').trigger('click');
  await flushPromises();
  expect(save).toHaveBeenCalledTimes(1);
  expect(store.index.get(ticket.id)).toMatchObject({
    ...ticket,
    person: luis.id,
    updated: expect.any(Number),
  });
  expect(store.index.get(ticket.id)?.history?.[0].description).toContain('Responsable actualizado');
  expect(wrapper.get('.capacity-metrics strong').text()).toBe('1');
  expect(wrapper.get('.capacity-person').text()).toContain('Luis');
  expect(wrapper.get('.capacity-gap').text()).toContain('Sin cubrir 1 h');
  await wrapper.get('.capacity-person summary').trigger('click');
  await wrapper.get('.capacity-gap .link').trigger('click');
  await flushPromises();
  expect((taskSelect.element as HTMLSelectElement).value).toBe(ticket.id);
  expect(document.activeElement).toBe(owner.element);
  expect(save).toHaveBeenCalledTimes(1);
});
it('revisa tareas sin responsable y evita confirmar una selección desactualizada', async () => {
  store.now = new Date(2026, 11, 15, 8).getTime();
  const person = entry('Persona', 'Ana');
  const task = entry('Tarea', 'Revisar cuenta', store.today);
  items.value = [person, task];
  await router.push('/liderazgo');
  await flushPromises();
  const [select, owner] = wrapper.findAll('.assignment-fields select');
  await select.setValue(task.id);
  await owner.setValue(person.id);
  expect(wrapper.get('.assignment-caution').text()).toContain('sin estimar');
  items.value[1].updated++;
  await nextTick();
  expect(wrapper.find('.assignment-preview').exists()).toBe(false);
  expect(wrapper.get('.assignment [role=alert]').text()).toContain('cambió');
  await owner.setValue(person.id);
  vi.mocked(save).mockRejectedValueOnce(new Error('fallo'));
  await button('Confirmar asignación').trigger('click');
  await flushPromises();
  expect(store.index.get(task.id)?.person).toBe('');
  expect(wrapper.find('.assignment-preview').exists()).toBe(true);
  await button('Confirmar asignación').trigger('click');
  await flushPromises();
  expect(store.index.get(task.id)?.person).toBe(person.id);
});

it('revisa, activa, pausa, edita y elimina reglas sin deshacer acciones guardadas', async () => {
  store.now = new Date(2026, 11, 15, 8).getTime();
  const t = entry('Tarea', 'Primera entrega', day(-1, store.now));
  items.value = [t];
  await router.push('/automatizaciones');
  await flushPromises();
  await button('Nueva regla').trigger('click');
  await wrapper.get('.rule-form input').setValue('Atender atrasos');
  expect(wrapper.get('.rule-preview').text()).toContain(t.title);
  await wrapper.get('.rule-form').trigger('submit');
  expect(save).not.toHaveBeenCalled();
  expect(wrapper.get('.rule-title').text()).toContain('En pausa');
  await button('Activar regla').trigger('click');
  await flushPromises();
  expect(items.value[0].priority).toBe('Alta');
  expect(wrapper.get('.rule-event').text()).toContain('Primera entrega');
  await button('Pausar').trigger('click');
  items.value.push(entry('Tarea', 'Otra entrega', t.date));
  store.now += 30000;
  await flushPromises();
  expect(save).toHaveBeenCalledTimes(1);
  await wrapper.get('[aria-label="Editar Atender atrasos"]').trigger('click');
  await wrapper.get('.rule-form input').setValue('Priorizar');
  await wrapper.get('.rule-form').trigger('submit');
  expect(wrapper.get('.rule-preview').text()).toContain('Otra entrega');
  await button('Activar regla').trigger('click');
  await flushPromises();
  expect(save).toHaveBeenCalledTimes(2);
  await wrapper.get('[aria-label="Eliminar Priorizar"]').trigger('click');
  await button('Sí, eliminar').trigger('click');
  expect(wrapper.find('.rule-item').exists()).toBe(false);
  expect(wrapper.find('.rule-event').exists()).toBe(false);
  expect(items.value.every((x) => x.priority === 'Alta')).toBe(true);
});
it('reintenta una creación fallida con el mismo ID y espera al cierre del editor', async () => {
  const { useAutomations } = await import('../src/stores/automations');
  const { newRule } = await import('../src/automations');
  const rules = useAutomations();
  store.now = new Date(2026, 11, 15, 10).getTime();
  await nextTick();
  const rule = {
    ...newRule('schedule'),
    enabled: true,
    name: 'Rutina',
    title: 'Trabajar',
    frequency: 'Diaria' as const,
  };
  expect(rules.put(rule)).toBe(true);
  store.create('Tarea');
  await rules.run();
  expect(save).not.toHaveBeenCalled();
  store.editor = null;
  vi.mocked(save).mockRejectedValueOnce(new Error('Sin conexión'));
  await rules.run();
  expect(rules.error).toContain('Rutina');
  expect(rules.history).toHaveLength(0);
  await Promise.all([rules.run(), rules.run()]);
  expect(save).toHaveBeenCalledTimes(2);
  expect(vi.mocked(save).mock.calls[0][0].id).toBe(vi.mocked(save).mock.calls[1][0].id);
  expect(rules.history).toHaveLength(1);
  expect(rules.error).toBe('');
  store.now += 30000;
  await flushPromises();
  expect(save).toHaveBeenCalledTimes(2);
  store.now += 86400000;
  await flushPromises();
  expect(save).toHaveBeenCalledTimes(3);
});
it('no repone el recordatorio descartado aunque la regla siga activa', async () => {
  store.now = new Date(2026, 11, 15, 10).getTime();
  const task = entry('Tarea', 'Revisión de API', day(1, store.now));
  items.value = [task];
  await router.push('/automatizaciones');
  await flushPromises();
  await button('Recordar vencimientos').trigger('click');
  await wrapper.get('.rule-form').trigger('submit');
  await button('Activar regla').trigger('click');
  await flushPromises();
  expect(items.value[0].reminder).toBe('2026-12-15T09:00');
  await wrapper.get('[aria-label="Descartar recordatorio Revisión de API"]').trigger('click');
  await flushPromises();
  await router.push('/');
  store.now += 30000;
  await flushPromises();
  expect(items.value[0].reminder).toBe('');
  expect(save).toHaveBeenCalledTimes(2);
});
it('evita ejecutar si la configuración no puede guardarse o está dañada', async () => {
  const { useAutomations } = await import('../src/stores/automations');
  const { newRule } = await import('../src/automations');
  const rules = useAutomations();
  const rule = { ...newRule('late'), name: 'Atrasos', enabled: true };
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw Error('quota');
  });
  try {
    expect(rules.put(rule)).toBe(false);
    expect(rules.enabled).toHaveLength(0);
  } finally {
    write.mockRestore();
  }
  localStorage.setItem('daily.test.draft.automations.v1', '{');
  await rules.run();
  expect(rules.error).toContain('leer');
  expect(save).not.toHaveBeenCalled();
});

it('al activar solo aplica la regla revisada y conserva como máximo las últimas 40 acciones', async () => {
  const { useAutomations } = await import('../src/stores/automations');
  const { newRule } = await import('../src/automations');
  const rules = useAutomations();
  store.now = new Date(2026, 11, 15, 10).getTime();
  await nextTick();
  const routine = { ...newRule('schedule'), name: 'Rutina', title: 'Diaria', enabled: true };
  const urgent = { ...newRule('late'), name: 'Priorizar', enabled: true };
  items.value = Array.from({ length: 41 }, (_, i) =>
    entry('Tarea', 'Atrasada ' + i, day(-1, store.now))
  );
  rules.put(routine);
  rules.put(urgent);
  await rules.run(urgent.id);
  expect(save).toHaveBeenCalledTimes(41);
  expect(items.value).toHaveLength(41);
  expect(rules.history).toHaveLength(40);
  expect(rules.history.every((event) => event.ruleId === urgent.id)).toBe(true);
  await rules.run();
  expect(items.value).toHaveLength(42);
  expect(rules.history[0].ruleId).toBe(routine.id);
  expect(rules.history).toHaveLength(40);
});

it('navega desde la campana, marca resultados filtrados y distingue leer de descartar', async () => {
  store.now = new Date(2026, 11, 15, 10).getTime();
  const t = {
    ...entry('Tarea', 'Revisión de arquitectura', store.today),
    reminder: store.today + 'T08:00',
  };
  items.value = [t, entry('Tarea', 'Otro pendiente', store.today)];
  await nextTick();
  expect(wrapper.get('.notice-bell b').text()).toBe('3');
  await wrapper.get('.notice-bell').trigger('click');
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/notificaciones'));
  await flushPromises();
  expect(wrapper.findAll('.notice-row')).toHaveLength(3);
  await wrapper.get('.notice-search input').setValue('revision');
  expect(wrapper.findAll('.notice-row')).toHaveLength(2);
  await wrapper.get('.notice-tools select').setValue('reminder');
  await button('Marcar resultados').trigger('click');
  expect(wrapper.get('.notice-bell b').text()).toBe('2');
  expect(wrapper.get('.notice-row').classes()).not.toContain('unread');
  expect(save).not.toHaveBeenCalled();
  expect(store.index.get(t.id)?.reminder).toBe(t.reminder);
  await wrapper.get('.read-toggle').trigger('click');
  expect(wrapper.get('.notice-bell b').text()).toBe('3');
  await wrapper.get('.notice-open').trigger('click');
  await flushPromises();
  expect(store.editor?.item?.id).toBe(t.id);
  expect(wrapper.get('.notice-bell b').text()).toBe('2');
  await wrapper.get('.editor [aria-label="Cerrar"]').trigger('click');
  await flushPromises();
  await wrapper.get('.notice-actions .link').trigger('click');
  await flushPromises();
  expect(store.index.get(t.id)?.reminder).toBe('');
  expect(wrapper.findAll('.notice-row')).toHaveLength(0);
  await button('Limpiar filtros').trigger('click');
  await button('Marcar todas').trigger('click');
  expect(wrapper.find('.notice-bell b').exists()).toBe(false);
  await wrapper.get('.notice-tools .view-switch button:nth-child(2)').trigger('click');
  expect(wrapper.get('.notice-empty').text()).toContain('Todo leído');
  store.now += 86400000;
  await nextTick();
  expect(wrapper.findAll('.notice-row')).toHaveLength(2);
  expect(wrapper.get('.notice-row').text()).toContain('Tarea vencida');
});
it('agrupa recordatorios, conserva contadores al filtrar y abre el perfil del seguimiento', async () => {
  store.now = new Date(2026, 11, 15, 10).getTime();
  const p = { ...entry('Persona', 'Diana'), followUp: store.today };
  items.value = [
    p,
    ...Array.from({ length: 3 }, (_, i) => ({
      ...entry('Tarea', 'Aviso ' + i, day(1, store.now)),
      reminder: store.today + 'T08:00',
    })),
  ];
  await nextTick();
  expect(wrapper.findAll('.reminder')).toHaveLength(1);
  await wrapper.get('a.reminder').trigger('click');
  await vi.waitFor(() => expect(router.currentRoute.value.query.tipo).toBe('reminder'));
  await flushPromises();
  expect(wrapper.find('.reminder').exists()).toBe(false);
  expect(wrapper.findAll('.notice-row')).toHaveLength(3);
  await button('Marcar resultados').trigger('click');
  expect(wrapper.get('.notice-bell b').text()).toBe('1');
  await button('Limpiar filtros').trigger('click');
  await flushPromises();
  await wrapper.get('[data-kind=follow] .notice-open').trigger('click');
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/equipo/' + p.id));
  expect(wrapper.find('.notice-bell b').exists()).toBe(false);
});
it('muestra los cierres como leídos y actualiza la lectura entre pestañas sin guardar textos', async () => {
  const key = 'daily.test.draft.noticeReads.v1';
  const task = {
    ...entry('Tarea', 'Detalle confidencial', store.today),
    done: true,
    completedAt: store.now - 1000,
  };
  items.value = [task];
  await router.push('/notificaciones');
  await flushPromises();
  expect(wrapper.find('.notice-bell b').exists()).toBe(false);
  expect(wrapper.get('.notice-group h2').text()).toBe('Actividad reciente');
  await wrapper.get('.read-toggle').trigger('click');
  expect(wrapper.get('.notice-bell b').text()).toBe('1');
  expect(localStorage.getItem(key)).not.toContain(task.title);
  localStorage.removeItem(key);
  window.dispatchEvent(new StorageEvent('storage', { key }));
  await nextTick();
  expect(wrapper.find('.notice-bell b').exists()).toBe(false);
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw Error('quota');
  });
  try {
    await wrapper.get('.read-toggle').trigger('click');
    expect(wrapper.get('.notice-center [role=alert]').text()).toContain('lectura');
    expect(wrapper.get('.notice-bell b').text()).toBe('1');
  } finally {
    write.mockRestore();
  }
  expect(save).not.toHaveBeenCalled();
});
it('filtra y marca todos los avisos pendientes aunque falten páginas por desplegar', async () => {
  items.value = Array.from({ length: 103 }, (_, i) => entry('Tarea', 'Trabajo ' + i, store.today));
  await router.push('/notificaciones');
  await flushPromises();
  expect(wrapper.get('.notice-bell b').text()).toBe('99+');
  expect(wrapper.findAll('.notice-row')).toHaveLength(30);
  await button('Mostrar más').trigger('click');
  expect(wrapper.findAll('.notice-row')).toHaveLength(60);
  await button('Marcar todas').trigger('click');
  expect(wrapper.find('.notice-bell b').exists()).toBe(false);
  expect(save).not.toHaveBeenCalled();
});
it('dirige avisos del dispositivo a los recordatorios y al temporizador', async () => {
  window.dispatchEvent(new CustomEvent('daily-notice', { detail: false }));
  await vi.waitFor(() =>
    expect(router.currentRoute.value.fullPath).toBe('/notificaciones?tipo=reminder')
  );
  window.dispatchEvent(new CustomEvent('daily-notice', { detail: true }));
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/enfoque'));
});

it('abrir un recordatorio desde el aviso superior conserva la tarea y actualiza la campana', async () => {
  const t = {
    ...entry('Tarea', 'Entrega', day(1, store.now)),
    reminder: day(-1, store.now) + 'T08:00',
  };
  items.value = [t];
  await nextTick();
  expect(wrapper.get('.notice-bell b').text()).toBe('1');
  await wrapper.get('.reminder button').trigger('click');
  await flushPromises();
  expect(store.editor?.item?.id).toBe(t.id);
  expect(wrapper.find('.notice-bell b').exists()).toBe(false);
  expect(save).not.toHaveBeenCalled();
});
it('muestra la actividad de una regla y permite abrir la tarea directamente', async () => {
  const { useAutomations } = await import('../src/stores/automations');
  const { newRule } = await import('../src/automations');
  const t = entry('Tarea', 'Pendiente de revisión', day(-1, store.now));
  items.value = [t];
  const rules = useAutomations();
  rules.put({ ...newRule('late'), name: 'Priorizar atrasos', enabled: true });
  await rules.run();
  await router.push('/notificaciones?tipo=automation');
  await flushPromises();
  expect(wrapper.get('.notice-open').text()).toContain('Priorizar atrasos');
  await wrapper.get('.notice-open').trigger('click');
  await flushPromises();
  expect(store.editor?.item?.id).toBe(t.id);
  expect(wrapper.get('.notice-bell b').text()).toBe('1');
});

it('aplaza, reactiva y devuelve un aviso sin leer sin modificar la tarea', async () => {
  store.now = new Date(2026, 11, 15, 8).getTime();
  const task = {
    ...entry('Tarea', 'Preparar reunión', day(1, store.now)),
    reminder: store.today + 'T07:50',
  };
  items.value = [task];
  await router.push('/notificaciones?tipo=reminder');
  await flushPromises();
  await wrapper.get('.read-toggle').trigger('click');
  await wrapper.get('.pause-toggle').trigger('click');
  await wrapper.get('.pause-form input').setValue(store.today + 'T07:59');
  await wrapper.get('.pause-form').trigger('submit');
  expect(wrapper.get('.pause-form [role=alert]').text()).toContain('futuras');
  await button('15 min').trigger('click');
  expect(wrapper.find('.notice-row').exists()).toBe(false);
  await wrapper.get('.later-switch').trigger('click');
  expect(wrapper.get('.pause-until').text()).toContain('08:15');
  await wrapper.get('.later-switch').trigger('click');
  expect(wrapper.find('.notice-row').exists()).toBe(false);
  await wrapper.get('.later-switch').trigger('click');
  await button('Reactivar').trigger('click');
  expect(wrapper.get('.notice-bell b').text()).toBe('1');
  await button('Limpiar filtros').trigger('click');
  await flushPromises();
  await wrapper.get('.pause-toggle').trigger('click');
  await wrapper.get('.pause-form input').setValue(store.today + 'T10:30');
  await wrapper.get('.pause-form').trigger('submit');
  await router.push('/');
  await flushPromises();
  expect(wrapper.find('.notice-bell b').exists()).toBe(false);
  expect(wrapper.find('.reminder').exists()).toBe(false);
  store.now += 150 * 60000;
  await nextTick();
  expect(wrapper.get('.notice-bell b').text()).toBe('1');
  expect(wrapper.get('.reminder').text()).toContain(task.title);
  expect(save).not.toHaveBeenCalled();
});
it('silencia la franja, mantiene la campana y resume los pendientes visibles aunque estén leídos', async () => {
  store.now = new Date(2026, 11, 15, 8).getTime();
  const task = {
    ...entry('Tarea', 'Revisar propuesta', store.today),
    reminder: store.today + 'T07:45',
  };
  items.value = [task];
  await router.push('/preferencias');
  await flushPromises();
  const form = wrapper.get('.notice-settings');
  await form.get('input[value=reminder]').setValue(false);
  await form.get('fieldset input[type=checkbox]').setValue(true);
  const hours = form.findAll('input[type=time]');
  await hours[1].setValue('22:00');
  expect(form.get('.primary').attributes('disabled')).toBeDefined();
  await hours[1].setValue('09:00');
  await form.get('fieldset:nth-of-type(2) input[type=checkbox]').setValue(true);
  expect(wrapper.get('.notice-bell b').text()).toBe('2');
  await form.trigger('submit');
  expect(wrapper.get('.notice-bell b').text()).toBe('1');
  expect(wrapper.find('.reminder').exists()).toBe(false);
  await router.push('/notificaciones');
  await flushPromises();
  expect(wrapper.get('.quiet-status').text()).toContain('09:00');
  await button('Marcar todas').trigger('click');
  expect(wrapper.get('.digest-card').text()).toContain('1 aviso pendiente');
  await wrapper.get('.digest-card button').trigger('click');
  expect((wrapper.get('.notice-tools select').element as HTMLSelectElement).value).toBe('deadline');
  await router.push('/');
  await flushPromises();
  store.now += 3600000;
  await nextTick();
  expect(wrapper.findAll('.reminder')).toHaveLength(1);
  await wrapper.get('.digest-banner button').trigger('click');
  expect(wrapper.find('.digest-banner').exists()).toBe(false);
  store.now += 86400000;
  await nextTick();
  expect(wrapper.find('.digest-banner').exists()).toBe(true);
  items.value = [];
  await nextTick();
  expect(wrapper.find('.digest-banner').exists()).toBe(false);
  expect(save).not.toHaveBeenCalled();
});
it('si el navegador rechaza el aplazamiento conserva el aviso visible', async () => {
  items.value = [entry('Tarea', 'Probar errores', store.today)];
  await router.push('/notificaciones');
  await flushPromises();
  await wrapper.get('.pause-toggle').trigger('click');
  const failure = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw Error('quota');
  });
  try {
    await button('15 min').trigger('click');
    expect(wrapper.get('.notice-center [role=alert]').text()).toContain('ajustes');
    expect(wrapper.find('.notice-row').exists()).toBe(true);
  } finally {
    failure.mockRestore();
  }
});

it('finaliza el temporizador sin interrumpir cuando se oculta Enfoque o hay silencio', async () => {
  const { useFocus } = await import('../src/stores/focus');
  const { useNoticePreferences } = await import('../src/stores/noticePreferences');
  const { defaultNotices } = await import('../src/noticePreferences');
  const prefs = useNoticePreferences(pinia);
  const focus = useFocus(pinia);
  const spy = vi.spyOn(store, 'notify');
  const clock = vi.spyOn(Date, 'now');
  try {
    for (const mode of ['hidden', 'quiet', 'visible']) {
      clock.mockReturnValue(new Date(2026, 11, 15, 23).getTime());
      prefs.save({
        ...defaultNotices(),
        hidden: mode === 'hidden' ? ['focus'] : [],
        quiet: mode === 'quiet',
      });
      focus.mode = 'Descanso';
      focus.rest = 1;
      focus.start();
      clock.mockReturnValue(new Date(2026, 11, 15, 23, 1).getTime());
      focus.tick();
      expect(focus.finished).toBe(true);
      expect(spy).toHaveBeenCalledTimes(mode === 'visible' ? 1 : 0);
      focus.reset();
    }
  } finally {
    clock.mockRestore();
    spy.mockRestore();
  }
});

it('recorre el cierre semanal, reprograma con historial y conserva la selección al cambiar de semana', async () => {
  store.now = new Date(2026, 11, 18, 10).getTime();
  const task = {
    ...entry('Tarea', 'Revisar diseño', '2026-12-17'),
    start: '2026-12-16',
    reminder: '2026-12-17T08:15',
    taskState: 'Bloqueada' as const,
    blocker: 'Validación de UX',
  };
  const meeting = {
    ...entry('Reunión', 'Equipo', store.today),
    agreements: [{ id: 'a', title: 'Definir criterios', done: false }],
  };
  items.value = [task, meeting];
  await router.push('/revision-semanal');
  await flushPromises();
  const advance = () => wrapper.get('.review-actions .primary').trigger('click');
  expect(wrapper.get('.review-metrics').text()).toContain('Aún pendientes');
  await advance();
  await wrapper.get('.review-late .secondary').trigger('click');
  expect(wrapper.get('.review-preview').text()).toContain('2026-12-21 08:15');
  await wrapper.get('.review-move input').setValue('2026-12-17');
  expect(wrapper.get('.review-move .primary').attributes('disabled')).toBeDefined();
  await wrapper.get('.review-move input').setValue('2026-12-21');
  expect(save).not.toHaveBeenCalled();
  await wrapper.get('.review-move').trigger('submit');
  await flushPromises();
  expect(wrapper.find('.review-late').exists()).toBe(false);
  expect(store.index.get(task.id)).toMatchObject({
    date: '2026-12-21',
    start: '2026-12-20',
    reminder: '2026-12-21T08:15',
    history: [{ description: 'Vencimiento 2026-12-21' }],
  });
  await advance();
  expect(wrapper.get('.review-team').text()).toContain('Validación de UX');
  expect(wrapper.get('.review-team').text()).toContain('Definir criterios');
  await advance();
  await wrapper.get('.review-options input').setValue('diseno');
  await wrapper.get('.review-pick').trigger('click');
  expect(wrapper.get('.review-selected').text()).toContain(task.title);
  await advance();
  expect(wrapper.get('.review-finished').text()).toContain('cerrado');
  expect(wrapper.get('.review-panel a.primary').attributes('href')).toBe(
    '/planificar?fecha=2026-12-21'
  );
  expect(save).toHaveBeenCalledTimes(1);
  await router.push('/');
  await flushPromises();
  expect(wrapper.find('.week-picks').exists()).toBe(false);
  store.now = new Date(2026, 11, 21, 8).getTime();
  await nextTick();
  expect(wrapper.get('.week-picks button').text()).toContain(task.title);
  await router.push('/revision-semanal');
  await flushPromises();
  expect(wrapper.find('.review-metrics').exists()).toBe(true);
  await wrapper.get('.weekly-review select').setValue('2026-12-14');
  await flushPromises();
  expect(wrapper.find('.review-finished').exists()).toBe(true);
  await wrapper.get('.review-steps button:last-child').trigger('click');
  await wrapper.get('.review-selected .icon').trigger('click');
  await router.push('/');
  await flushPromises();
  expect(wrapper.find('.week-picks').exists()).toBe(false);
  expect(save).toHaveBeenCalledTimes(1);
});
it('la revisión semanal conserva el formulario si falla el guardado y detecta ediciones recientes', async () => {
  store.now = new Date(2026, 11, 15, 8).getTime();
  const task = entry('Tarea', 'Probar reintento', '2026-12-14');
  items.value = [task];
  await router.push('/revision-semanal');
  await flushPromises();
  await wrapper.get('.review-steps button:nth-child(2)').trigger('click');
  await wrapper.get('.review-late .secondary').trigger('click');
  vi.mocked(save).mockRejectedValueOnce(Error('offline'));
  await wrapper.get('.review-move').trigger('submit');
  await flushPromises();
  expect(store.failure).toBeTruthy();
  expect(wrapper.get('.review-move [role=alert]').text()).toContain('No se guardó');
  items.value = [{ ...task, updated: task.updated + 1 }];
  await nextTick();
  expect(wrapper.get('.review-move [role=alert]').text()).toContain('cambió');
  await wrapper.get('.review-move').trigger('submit');
  expect(save).toHaveBeenCalledTimes(1);
});
it('abre desde Informes la revisión de la semana anterior y maneja un espacio vacío', async () => {
  items.value = [];
  await router.push('/informes');
  await flushPromises();
  await wrapper.get('[aria-label="Semana anterior"]').trigger('click');
  await wrapper.get('.date-nav a').trigger('click');
  await flushPromises();
  expect(router.currentRoute.value.path).toBe('/revision-semanal');
  expect((wrapper.get('.weekly-review select').element as HTMLSelectElement).selectedIndex).toBe(1);
  expect(wrapper.findAll('.review-metrics strong').every((x) => x.text() === '0')).toBe(true);
  await wrapper.get('.review-steps button:last-child').trigger('click');
  expect(wrapper.get('.review-options').text()).toContain('No hay más tareas');
  await wrapper.get('.review-actions .primary').trigger('click');
  expect(wrapper.find('.review-finished').exists()).toBe(true);
});

it('cambia el período, el proyecto y el indicador de tendencias sin mezclar los resultados', async () => {
  store.now = new Date(2026, 11, 18, 10).getTime();
  const project = entry('Proyecto', 'Portal');
  const closed = {
    ...entry('Tarea', 'Cierre', '2026-11-28', project.id),
    done: true,
    completedAt: store.now,
  };
  items.value = [project, closed, entry('Tarea', 'Pendiente', '2026-12-12')];
  await router.push('/tendencias');
  await flushPromises();
  const value = () => wrapper.get('.trend-bars button[aria-pressed=true] strong').text();
  expect(wrapper.findAll('.trend-bars button')).toHaveLength(6);
  expect(value()).toBe('1');
  await wrapper.get('.trend-compare tbody tr:nth-child(2) button').trigger('click');
  expect(value()).toBe('1');
  const filter = wrapper.get('.trend-filters select:last-child');
  await filter.setValue(project.id);
  expect(value()).toBe('0');
  await filter.setValue('');
  expect(value()).toBe('1');
  await filter.setValue(project.id);
  await wrapper.get('.trend-chart select').setValue('due');
  await wrapper.get('.trend-bars button:nth-child(5)').trigger('click');
  expect(value()).toBe('1');
  expect(wrapper.get('.trend-compare > strong').text()).toContain('nov');
  await wrapper.get('.trend-nav button:first-child').trigger('click');
  expect(value()).toBe('1');
  await wrapper.get('.trend-nav .secondary').trigger('click');
  expect(value()).toBe('0');
  await wrapper.get('.trend-filters select:first-child').setValue('week');
  expect(wrapper.findAll('.trend-bars button')).toHaveLength(8);
  await wrapper.get('.trend-chart select').setValue('fulfillment');
  expect(value()).toBe('—');
  expect(wrapper.get('.trend-compare').text()).toContain('Sin prioridades');
  await router.push('/informes');
  await flushPromises();
  await wrapper.get('[aria-label="Proyecto del informe"]').setValue(project.id);
  await wrapper.get('.date-nav a').trigger('click');
  await flushPromises();
  expect((wrapper.get('.trend-filters select:last-child').element as HTMLSelectElement).value).toBe(
    project.id
  );
  expect(wrapper.findAll('.trend-bars button')).toHaveLength(8);
  expect(save).not.toHaveBeenCalled();
});
it('mantiene un único cierre al actualizar y muestra los resultados por proyecto', async () => {
  store.now = new Date(2026, 11, 18, 10).getTime();
  const project = entry('Proyecto', 'Portal');
  const x = entry('Tarea', 'Caso privado', '2026-12-14', project.id);
  items.value = [project, x, entry('Tarea', 'Sin asignar', '2026-12-15')];
  await router.push('/revision-semanal');
  await flushPromises();
  await wrapper.get('.review-steps button:last-child').trigger('click');
  await wrapper.get('.review-actions .primary').trigger('click');
  items.value = [project, { ...x, done: true, completedAt: store.now }];
  await wrapper.get('.review-panel a.link').trigger('click');
  await flushPromises();
  expect(router.currentRoute.value.hash).toBe('#historial');
  expect(wrapper.get('.trend-close').attributes('open')).toBeDefined();
  expect(wrapper.get('.trend-close dd').text()).toBe('0');
  expect(wrapper.get('.trend-close dl div:nth-child(2) dd').text()).toBe('2');
  await wrapper.get('.trend-filters select:last-child').setValue(project.id);
  expect(wrapper.get('.trend-close dl div:nth-child(2) dd').text()).toBe('1');
  await router.push('/revision-semanal');
  await flushPromises();
  await wrapper.get('.review-steps button:last-child').trigger('click');
  expect(wrapper.get('.review-actions .primary').text()).toContain('Actualizar cierre');
  await wrapper.get('.review-actions .primary').trigger('click');
  await router.push('/tendencias');
  await flushPromises();
  expect(wrapper.findAll('.trend-close')).toHaveLength(1);
  expect(wrapper.get('.trend-close dd').text()).toBe('1');
  expect(save).not.toHaveBeenCalled();
});
it('permite reintentar un cierre si falla el almacenamiento, sin marcarlo como finalizado', async () => {
  await router.push('/revision-semanal');
  await flushPromises();
  await wrapper.get('.review-steps button:last-child').trigger('click');
  const fail = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw Error('quota');
  });
  try {
    await wrapper.get('.review-actions .primary').trigger('click');
    expect(wrapper.get('.weekly-review [role=alert]').text()).toContain('guardar el cierre');
    expect(wrapper.find('.review-finished').exists()).toBe(false);
  } finally {
    fail.mockRestore();
  }
  await wrapper.get('.review-actions .primary').trigger('click');
  expect(wrapper.find('.review-finished').exists()).toBe(true);
});

it('reduce el menú y Hoy sin perder áreas, personalización ni enlaces directos', async () => {
  const { sections } = await import('../src/navigation');
  const { useDashboard } = await import('../src/stores/dashboard');
  useDashboard(pinia).settings.hidden = ['stats'];
  const original = JSON.stringify(useDashboard(pinia).settings);
  const all = sections
    .map((s) => s.path)
    .filter((p) => p !== '/preferencias')
    .sort();
  const paths = () =>
    wrapper
      .findAll('.desktop .nav-item a')
      .map((a) => a.attributes('href'))
      .sort();
  expect(paths()).toEqual(all);
  await wrapper.get('.desktop .workspace-mode button').trigger('click');
  expect(paths()).toContain('/tareas');
  expect(paths()).not.toContain('/tendencias');
  expect(wrapper.find('.capacity').exists()).toBe(false);
  expect(wrapper.find('.priorities').exists()).toBe(true);
  await wrapper.get('.more-today').trigger('click');
  expect(wrapper.find('.capacity').exists()).toBe(true);
  expect(wrapper.find('.stats').exists()).toBe(false);
  await wrapper.get('.desktop .browse-sections').trigger('click');
  expect(paths()).toEqual(all);
  await wrapper.get('.desktop a[href="/tendencias"]').trigger('click');
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/tendencias'));
  expect(paths()).toContain('/tendencias');
  expect(paths()).not.toContain('/archivo');
  await router.push('/equipo/' + store.people[0].id);
  await flushPromises();
  expect(wrapper.get('.desktop .nav-item .selected').attributes('href')).toBe('/equipo');
  await router.push('/');
  await flushPromises();
  expect(wrapper.find('.capacity').exists()).toBe(false);
  await wrapper.get('.drawer .workspace-mode button:last-child').trigger('click');
  expect(paths()).toEqual(all);
  expect(wrapper.find('.capacity').exists()).toBe(true);
  expect(wrapper.find('.stats').exists()).toBe(false);
  expect(JSON.stringify(useDashboard(pinia).settings)).toBe(original);
});
it('mantiene una vista de Hoy útil si solo se eligieron bloques secundarios', async () => {
  const { useDashboard } = await import('../src/stores/dashboard');
  const config = useDashboard(pinia).settings;
  config.hidden = config.order.filter((id) => id !== 'notes');
  await wrapper.get('.desktop .workspace-mode button').trigger('click');
  expect(wrapper.find('.notes').exists()).toBe(true);
  expect(wrapper.find('.more-today').exists()).toBe(false);
});
it('ordena accesos entre dispositivos sin duplicar secciones ni los destinos del celular', async () => {
  await router.push('/preferencias');
  await flushPromises();
  const add = wrapper.get('[aria-label="Añadir acceso rápido"]');
  for (const path of [
    '/tareas',
    '/daily',
    '/planificar',
    '/notas',
    '/sprints',
    '/liderazgo',
    '/equipo',
    '/archivo',
  ])
    await add.setValue(path);
  await wrapper.get('[aria-label="Subir acceso Sprints"]').trigger('click');
  await wrapper.get('[aria-label="Quitar acceso Equipo"]').trigger('click');
  await wrapper.get('.settings .workspace-mode button').trigger('click');
  await router.push('/');
  await flushPromises();
  expect(wrapper.findAll('.mobile-shortcuts a').map((a) => a.attributes('href'))).toEqual([
    '/sprints',
    '/notas',
    '/liderazgo',
    '/archivo',
  ]);
  for (const menu of ['.desktop', '.drawer']) {
    expect(wrapper.findAll(menu + ' .nav-item a[href="/tareas"]')).toHaveLength(1);
    expect(wrapper.get(menu + ' .nav-item a b').text()).toBe(String(store.pendingTasks));
  }
  await wrapper.get('.drawer [aria-label="Desfijar sección Tareas"]').trigger('click');
  expect(wrapper.findAll('.desktop .nav-item a[href="/tareas"]')).toHaveLength(1);
  expect(wrapper.find('.desktop [aria-label="Fijar sección Tareas"]').exists()).toBe(true);
  await wrapper.get('[aria-label="Abrir menú"]').trigger('click');
  await wrapper.get('[aria-label="Buscar páginas y acciones"]').trigger('click');
  await flushPromises();
  expect(wrapper.find('.drawer[open]').exists()).toBe(false);
  expect(wrapper.get('.palette[open] input').element).toBe(document.activeElement);
});
it('abre los grupos con errores y conserva los datos de tarea y reunión en modo esencial', async () => {
  await wrapper.get('.desktop .workspace-mode button').trigger('click');
  await openNew();
  await title().setValue('Enviar guía');
  const group = wrapper.get('.editor-options').element as HTMLDetailsElement;
  expect(group.open).toBe(false);
  group.open = true;
  await button('Agregar subtarea').trigger('click');
  const step = wrapper.get('[aria-label="Subtarea 1"]');
  const inner = step.element.closest('details')!;
  inner.open = group.open = false;
  await submit();
  expect(save).not.toHaveBeenCalled();
  expect(group.open && inner.open).toBe(true);
  await step.setValue('Revisar');
  group.open = false;
  await submit();
  expect(items.value[0].steps?.[0].title).toBe('Revisar');
  store.edit(items.value[0]);
  await flushPromises();
  expect(wrapper.find('.editor-options[open]').exists()).toBe(true);
  await wrapper.get('.entry-panel [aria-label="Cerrar"]').trigger('click');
  store.create('Reunión');
  await flushPromises();
  await title().setValue('Repaso');
  await wrapper.get('[type=time]').setValue('13:00');
  const options = wrapper.get('.editor-options').element as HTMLDetailsElement;
  expect(options.open).toBe(false);
  options.open = true;
  await button('Agregar acuerdo').trigger('click');
  await wrapper.get('[aria-label="Acuerdo 1"]').setValue('Compartir acta');
  options.open = false;
  await submit();
  expect(items.value[0].agreements?.[0].title).toBe('Compartir acta');
});

it('filtra en vivo, conserva el rango al escribir y vuelve al listado original con Escape', async () => {
  await router.push('/tareas?estado=hoy');
  const input = wrapper.get('[type=search]');
  await input.trigger('keydown', { key: 'Enter' });
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/buscar'));
  await flushPromises();
  const set = async (label: string, value: string) => {
    await wrapper.get('[aria-label="' + label + '"]').setValue(value);
    await flushPromises();
  };
  const task = store.current.find((x) => x.kind === 'Tarea' && x.title.includes('reintentos'))!;
  await set('Tipo de registro', 'Tarea');
  await set('Proyecto de búsqueda', task.project);
  await set('Persona de búsqueda', task.person);
  await set('Buscar desde', day());
  await set('Buscar hasta', day(-1));
  expect(wrapper.get('.search-page [role=alert]').text()).toContain('fecha inicial');
  expect(wrapper.get('.saved-views > button').attributes('disabled')).toBeDefined();
  await set('Buscar hasta', day());
  await input.setValue('andres');
  await flushPromises();
  expect(router.currentRoute.value.query).toMatchObject({
    q: 'andres',
    tipo: 'Tarea',
    desde: day(),
    hasta: day(),
    persona: task.person,
    proyecto: task.project,
  });
  expect(wrapper.findAll('.record')).toHaveLength(1);
  expect(wrapper.get('.record mark').text()).toBe('Andrés');
  expect(wrapper.find('.search-history').exists()).toBe(false);
  await input.trigger('keydown', { key: 'Enter' });
  expect(wrapper.findAll('.history-line')).toHaveLength(1);
  await input.setValue('');
  await flushPromises();
  expect(wrapper.findAll('.record')).toHaveLength(1);
  expect(router.currentRoute.value.query.q).toBeUndefined();
  await input.trigger('keydown', { key: 'Escape' });
  await flushPromises();
  expect(router.currentRoute.value.fullPath).toBe('/tareas?estado=hoy');
});
it('recuerda ocho búsquedas confirmadas, permite repetirlas y borrar sin guardar pulsaciones', async () => {
  await router.push('/buscar');
  await flushPromises();
  const input = wrapper.get('[type=search]');
  for (let i = 0; i < 10; i++) {
    await input.setValue('acción ' + i);
    await flushPromises();
    await input.trigger('keydown', { key: 'Enter' });
  }
  await input.setValue('ACCION 8');
  await flushPromises();
  await input.trigger('keydown', { key: 'Enter' });
  expect(wrapper.findAll('.history-line')).toHaveLength(8);
  expect(wrapper.get('.history-line').text()).toBe('ACCION 8');
  expect(wrapper.get('.search-history').text()).not.toContain('acción 1');
  await wrapper.findAll('.history-line')[1].get('button').trigger('click');
  await flushPromises();
  expect(router.currentRoute.value.query.q).toBe('acción 9');
  await wrapper.get('.history-line .icon').trigger('click');
  expect(wrapper.findAll('.history-line')).toHaveLength(7);
  await button('Borrar historial').trigger('click');
  expect(wrapper.find('.search-history').exists()).toBe(false);
  expect(Object.keys(sessionStorage).some((key) => key.startsWith('daily.search.'))).toBe(false);
});
it('muestra fragmentos como texto seguro, permite ampliar un grupo y conserva acciones del registro', async () => {
  const title = 'Guía <em> de uso';
  items.value = Array.from({ length: 17 }, () =>
    entry('Nota', title, '', '', '', 'x '.repeat(450) + 'Resumen <img alt="Prueba">')
  );
  await router.push('/buscar?q=resumen');
  await flushPromises();
  expect(wrapper.findAll('.record')).toHaveLength(15);
  expect(wrapper.get('.record small mark').text()).toBe('Resumen');
  expect(wrapper.find('.record img').exists()).toBe(false);
  expect(wrapper.find('.record em').exists()).toBe(false);
  await wrapper.get('.search-group .add').trigger('click');
  expect(wrapper.findAll('.record')).toHaveLength(17);
  await wrapper.get('.record-body').trigger('click');
  await flushPromises();
  expect(store.editor?.item?.title).toBe(title);
  expect(wrapper.get('.history-line').text()).toBe('resumen');
});

it('confirma filtros sin texto, alterna la fecha de edición y descarta un vínculo no disponible', async () => {
  const project = store.projects.find((p) => p.title === 'Portal de clientes')!;
  const note = store.current.find((x) => x.kind === 'Nota' && x.project === project.id)!;
  await router.push({
    path: '/buscar',
    query: { tipo: 'Nota', proyecto: project.id, desde: day(0, note.updated) },
  });
  await flushPromises();
  expect(wrapper.find('.record').exists()).toBe(false);
  await wrapper.get('[aria-label="Fecha de búsqueda"]').setValue('edicion');
  await flushPromises();
  expect(wrapper.get('.record').text()).toContain(note.title);
  await wrapper.get('.search-fields .primary').trigger('click');
  expect(wrapper.get('.search-expand').attributes('aria-expanded')).toBe('false');
  expect(wrapper.get('.history-line').text()).toContain('Edición');
  project.archived = true;
  await flushPromises();
  expect(wrapper.get('.search-page [role=alert]').text()).toContain('no está disponible');
  expect(wrapper.get('.history-line button').attributes('disabled')).toBeDefined();
  expect(wrapper.get('.saved-views > button').attributes('disabled')).toBeDefined();
  await wrapper.get('.filter-footer .link').trigger('click');
  await flushPromises();
  expect(router.currentRoute.value.query).toEqual({});
  expect(wrapper.find('.search-page [role=alert]').exists()).toBe(false);
});

it('prepara una tarea desde el celular, permite corregir todos los campos y solo guarda al confirmar', async () => {
  await wrapper.get('.dock .fab').trigger('click');
  await flushPromises();
  const phrase = 'Revisar arquitectura mañana a las 10 con @Laura #Portal prioridad alta';
  await wrapper.get('[aria-label="Idea rápida"]').setValue(phrase);
  await wrapper.get('.quick-sheet .capture-switch button:last-child').trigger('click');
  await flushPromises();
  const input = wrapper.get('.quick-sheet textarea');
  expect(document.activeElement).toBe(input.element);
  expect((input.element as HTMLTextAreaElement).value).toBe(phrase);
  await input.trigger('keydown', { key: 'Enter' });
  await flushPromises();
  const field = (name: string) => wrapper.get('[aria-label="' + name + ' de captura"]');
  const value = (name: string) => (field(name).element as HTMLInputElement).value;
  expect(value('Título')).toBe('Revisar arquitectura');
  expect(value('Fecha')).toBe(day(1));
  expect(value('Hora')).toBe('10:00');
  expect(value('Prioridad')).toBe('Alta');
  expect(store.index.get(value('Persona'))?.title).toBe('Laura Gómez');
  expect(store.index.get(value('Proyecto'))?.title).toBe('Portal de clientes');
  const person = store.people.find((p) => p.title === 'Andrés Ruiz')!;
  const project = store.projects.find((p) => p.title === 'Plataforma de pagos')!;
  await field('Título').setValue('Revisar cambios');
  await field('Fecha').setValue(day(2));
  await field('Hora').setValue('17:05');
  await field('Prioridad').setValue('Baja');
  await field('Persona').setValue(person.id);
  await field('Proyecto').setValue(project.id);
  expect(save).not.toHaveBeenCalled();
  await wrapper.get('.capture-preview').trigger('submit');
  await flushPromises();
  expect(save).toHaveBeenCalledTimes(1);
  expect(items.value[0]).toMatchObject({
    kind: 'Tarea',
    title: 'Revisar cambios',
    date: day(2),
    time: '',
    reminder: day(2) + 'T17:05',
    priority: 'Baja',
    project: project.id,
    person: person.id,
  });
  expect(wrapper.find('.quick-sheet[open]').exists()).toBe(false);
});
it('revisa cruces, exige hora para reuniones y mantiene la frase al regresar o guardar como idea', async () => {
  await router.push('/bandeja');
  await flushPromises();
  const phrase = 'Reunión: Revisar métricas hoy a las 9';
  await wrapper.get('.capture-switch button:last-child').trigger('click');
  await wrapper.get('.capture-phrase textarea').setValue(phrase);
  await wrapper.get('.capture-phrase').trigger('submit');
  expect(wrapper.get('.capture-preview').text()).toContain('Daily del equipo');
  expect(wrapper.find('[aria-label="Prioridad de captura"]').exists()).toBe(false);
  await wrapper.get('[aria-label="Hora de captura"]').setValue('');
  expect(wrapper.get('.capture-preview .primary').attributes('disabled')).toBeDefined();
  await wrapper.get('.capture-preview').trigger('submit');
  expect(save).not.toHaveBeenCalled();
  await wrapper.get('.capture-preview .capture-switch button').trigger('click');
  expect(wrapper.find('[aria-label="Prioridad de captura"]').exists()).toBe(true);
  await wrapper.get('.capture-original button').trigger('click');
  await wrapper.get('.capture-switch button').trigger('click');
  expect((wrapper.get('[aria-label="Nueva idea"]').element as HTMLInputElement).value).toBe(phrase);
  await wrapper.get('.capture').trigger('submit');
  await flushPromises();
  expect(items.value[0]).toMatchObject({ kind: 'Nota', title: phrase, inbox: true });
});
it('abre la captura inteligente con el atajo y permite reintentar sin perder la edición ni duplicar', async () => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'I', altKey: true, shiftKey: true }));
  await flushPromises();
  await wrapper.get('.capture-phrase textarea').setValue('Revisar 31/02/2027 con @Nadie');
  await wrapper.get('.capture-phrase').trigger('submit');
  expect(wrapper.get('.capture-hint').text()).toContain('coincidencias');
  expect(wrapper.get('.capture-preview .primary').attributes('disabled')).toBeDefined();
  await wrapper.get('[aria-label="Título de captura"]').setValue('Revisar');
  await wrapper.get('[aria-label="Fecha de captura"]').setValue(day(3));
  vi.mocked(save).mockRejectedValueOnce(new Error('fallo'));
  await wrapper.get('.capture-preview').trigger('submit');
  await flushPromises();
  expect(wrapper.get('.quick-sheet [role=alert]').text()).toContain('No se pudo guardar');
  expect((wrapper.get('[aria-label="Título de captura"]').element as HTMLInputElement).value).toBe(
    'Revisar'
  );
  const form = wrapper.get('.capture-preview');
  await Promise.all([form.trigger('submit'), form.trigger('submit')]);
  await flushPromises();
  expect(save).toHaveBeenCalledTimes(2);
  expect(items.value.filter((x) => x.title === 'Revisar')).toHaveLength(1);
});
it('bloquea la captura si el proyecto se archiva durante la revisión', async () => {
  await router.push('/bandeja');
  await flushPromises();
  await wrapper.get('.capture-switch button:last-child').trigger('click');
  await wrapper.get('.capture-phrase textarea').setValue('Preparar propuesta #Portal');
  await wrapper.get('.capture-phrase').trigger('submit');
  store.projects.find((p) => p.title === 'Portal de clientes')!.archived = true;
  await flushPromises();
  expect(wrapper.get('.capture-preview [role=alert]').text()).toContain('no está disponible');
  await wrapper.get('.capture-preview').trigger('submit');
  expect(save).not.toHaveBeenCalled();
  await wrapper.get('[aria-label="Proyecto de captura"]').setValue('');
  await wrapper.get('.capture-preview').trigger('submit');
  await flushPromises();
  expect(items.value[0]).toMatchObject({ title: 'Preparar propuesta', project: '' });
});

it('guarda la apertura y prepara el resumen del cierre manteniendo privada la reflexión', async () => {
  const { readRoutine, saveRoutine } = await import('../src/jornada');
  const { previousWorkday } = await import('../src/workflow');
  const { useDashboard } = await import('../src/stores/dashboard');
  await wrapper.get('.routine-choice input').setValue(true);
  await wrapper.get('.day-routine form').trigger('submit');
  expect(readRoutine(store.today).priorities).toHaveLength(1);
  await wrapper.get('.day-routine .quick button:last-child').trigger('click');
  const fields = wrapper.findAll('.day-routine textarea');
  await fields[0].setValue('Entrega terminada');
  await fields[1].setValue('Reflexión personal');
  await wrapper.get('.day-routine form').trigger('submit');
  const close = readRoutine(store.today);
  expect(close.closed).toBe(true);
  saveRoutine(previousWorkday(store.today, useDashboard(pinia).settings.days), close);
  await router.push('/daily');
  await flushPromises();
  const summary = (
    wrapper.get('[aria-label="Resumen para compartir"]').element as HTMLTextAreaElement
  ).value;
  expect(summary).toContain('Entrega terminada');
  expect(summary).not.toContain('Reflexión personal');
});
