// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { createPinia, disposePinia, type Pinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { nextTick } from 'vue';
import { entry, seed, day } from '../src/model';
import { useDaily } from '../src/stores/daily';
import { items, save } from '../src/services/records';
import { routes } from '../src/router';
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
    restoreRecords: vi.fn(),
    draftKey: 'daily.test.draft',
    offlineEnabled: () => false,
    changeOffline: vi.fn(),
    error: ref(''),
    login: vi.fn(),
    logout: vi.fn(),
    save: vi.fn(),
  };
});

let wrapper: VueWrapper, pinia: Pinia, router: Router, store: ReturnType<typeof useDaily>;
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
  await flushPromises();
  expect(wrapper.findAll('.record')).toHaveLength(2);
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
  await wrapper.get('.view-switch button').trigger('click');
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
