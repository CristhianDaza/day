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
