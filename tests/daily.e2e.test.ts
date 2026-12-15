// @vitest-environment jsdom
import { it, expect, vi, afterEach, beforeEach } from 'vitest';
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { createPinia, disposePinia, type Pinia } from 'pinia';
import { createRouter, createMemoryHistory, type Router } from 'vue-router';
import { exportJSON } from '../src/backup';
import { entry, type Entry } from '../src/model';

let wrapper: VueWrapper, router: Router, pinia: Pinia;
const records = (): Entry[] => JSON.parse(localStorage.getItem('daily.demo.v1') ?? '[]');
async function visit(path: string) {
  await router.push(path);
  await flushPromises();
}
async function boot() {
  const { default: App } = await import('../src/App.vue');
  const { routes } = await import('../src/router');
  router = createRouter({ history: createMemoryHistory(), routes });
  pinia = createPinia();
  await visit('/');
  wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router] } });
  await flushPromises();
}
function stop() {
  wrapper.unmount();
  disposePinia(pinia);
  document.body.innerHTML = '';
}
beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv('MODE', 'demo');
  localStorage.clear();
  sessionStorage.clear();
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    };
  }
  await boot();
});
afterEach(() => {
  stop();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
it('captura, convierte y completa una tarea en la aplicación demo, incluso tras reabrir', async () => {
  await wrapper.get('.dock .fab').trigger('click');
  await flushPromises();
  await wrapper.get('[aria-label="Idea rápida"]').setValue('Caso de punta a punta');
  await wrapper.get('.quick-sheet form').trigger('submit');
  await flushPromises();
  const id = records()[0].id;
  expect(records()[0].inbox).toBe(true);
  await visit('/bandeja');
  await wrapper.get('.feature-row .link').trigger('click');
  await flushPromises();
  await wrapper.get('dialog[open] form').trigger('submit');
  await flushPromises();
  expect(records()[0]).toMatchObject({ id, kind: 'Tarea' });
  await visit('/tareas');
  await wrapper.get('[aria-label="Completar Caso de punta a punta"]').trigger('click');
  await flushPromises();
  expect(records().find((x) => x.id === id)?.done).toBe(true);
  stop();
  vi.resetModules();
  await boot();
  await visit('/tareas?estado=completadas');
  expect(wrapper.text()).toContain('Caso de punta a punta');
});
it('previsualiza y restaura solo los datos faltantes por defecto, sin reemplazar la nota presente', async () => {
  const incoming = entry('Nota', 'Nota del respaldo');
  const current = entry('Nota', 'Conservar esta versión');
  localStorage.setItem('daily.demo.v1', JSON.stringify([current]));
  stop();
  vi.resetModules();
  await boot();
  await visit('/preferencias');
  const input = wrapper.get('.backup input[type=file]');
  const file = new File([exportJSON([incoming, { ...current, title: 'Anterior' }])], 'daily.json', {
    type: 'application/json',
  });
  if (!file.text)
    Object.defineProperty(file, 'text', {
      value: async () => exportJSON([incoming, { ...current, title: 'Anterior' }]),
    });
  Object.defineProperty(input.element, 'files', { value: [file] });
  await input.trigger('change');
  await flushPromises();
  expect(wrapper.get('.backup').text()).toContain('1 nuevos');
  expect(records()).toEqual([current]);
  expect(wrapper.get('.backup .primary').attributes('disabled')).toBeDefined();
  await wrapper.findAll('.backup input[type=checkbox]').at(-1)!.setValue(true);
  await wrapper.get('.backup .primary').trigger('click');
  await flushPromises();
  expect(records().find((x) => x.id === current.id)?.title).toBe(current.title);
  await visit('/notas');
  expect(wrapper.text()).toContain(incoming.title);
});
it('impide conectar servicios externos desde la demo y oculta reuniones 1:1 en el resumen', async () => {
  await visit('/integraciones');
  expect(wrapper.get('.connector .primary').attributes('disabled')).toBeDefined();
  await wrapper.findAll('.connection-tabs button')[2].trigger('click');
  expect(wrapper.get('.connector select').text()).not.toContain('1:1');
  expect(wrapper.get('.connector select').text()).toContain('Daily del equipo');
});
