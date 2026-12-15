// @vitest-environment jsdom
import { it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import { createPinia, disposePinia, type Pinia } from 'pinia';
import { useDaily } from '../src/stores/daily';
import { items, save } from '../src/services/records';
import { entry, day } from '../src/model';
import Integrations from '../src/views/Integrations.vue';
vi.mock('../src/services/records', async () => {
  const { ref } = await import('vue');
  return {
    demo: false,
    identity: async () => 'test',
    draftKey: 'test',
    items: ref([]),
    save: vi.fn(),
    cached: ref(false),
    unsynced: ref(false),
    syncFailure: ref(''),
    failed: ref([]),
    conflicts: ref([]),
  };
});
let ui: VueWrapper, pinia: Pinia, store: ReturnType<typeof useDaily>;
beforeEach(async () => {
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test');
  localStorage.clear();
  items.value = [
    entry('Reunión', 'Daily', day(), '', '', 'Apuntes originales'),
    entry('Reunión', '1:1 interna', day()),
  ];
  pinia = createPinia();
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/integraciones', component: Integrations }],
  });
  await router.push('/integraciones');
  ui = mount(Integrations, { global: { plugins: [pinia, router] } });
  store = useDaily(pinia);
});
afterEach(() => {
  ui.unmount();
  disposePinia(pinia);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
it('no envía texto hasta autorizarlo y propone acuerdos sin guardar automáticamente', async () => {
  const request = vi
    .fn()
    .mockResolvedValue(Response.json({ summary: 'Resumen de prueba', actions: ['Revisar'] }));
  vi.stubGlobal('fetch', request);
  await ui.findAll('.connection-tabs button')[2].trigger('click');
  await flushPromises();
  await ui.get('select').setValue(items.value[0].id);
  expect(ui.get('select').text()).not.toContain('1:1 interna');
  await ui.get('form').trigger('submit');
  expect(request).not.toHaveBeenCalled();
  await ui.get('textarea').setValue('Texto revisado');
  await ui.get('input[type=checkbox]').setValue(true);
  await ui.get('form').trigger('submit');
  await flushPromises();
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
    action: 'summary',
    notes: 'Texto revisado',
  });
  const review = ui.findAll('form')[1];
  await review.get('input').setValue(true);
  await review.trigger('submit');
  expect(store.editor?.item?.details).toBe('Apuntes originales\n\nResumen\n\nResumen de prueba');
  expect(store.editor?.item?.agreements?.[0].title).toBe('Revisar');
  expect(save).not.toHaveBeenCalled();
});
it('abre una tarea vinculada al PR y evita crear otra para el mismo número', async () => {
  const request = vi.fn().mockResolvedValue(
    Response.json({
      repo: 'org/app',
      more: false,
      rows: [{ type: 'PR', number: 32, title: 'Cambio', state: 'open', updated: '2026-12-15' }],
    })
  );
  vi.stubGlobal('fetch', request);
  await ui.findAll('.connection-tabs button')[1].trigger('click');
  await flushPromises();
  await ui.get('input').setValue('org/app');
  await ui.get('form').trigger('submit');
  await flushPromises();
  await ui.get('.feature-row button').trigger('click');
  expect(store.editor?.item?.github).toEqual({ repo: 'org/app', number: 32, type: 'PR' });
  items.value.push(store.editor!.item!);
  await flushPromises();
  expect(ui.text()).not.toContain('Crear tarea');
  expect(request).toHaveBeenCalledOnce();
});
it('permite consultar y confirmar un evento sin escribir en Google ni en Daily al previsualizar', async () => {
  const scope = 'https://www.googleapis.com/auth/calendar.events.owned';
  vi.stubGlobal('google', {
    accounts: {
      oauth2: {
        initTokenClient: ({ callback }: any) => ({
          requestAccessToken: () => callback({ access_token: 'local', scope, expires_in: 600 }),
        }),
      },
    },
  });
  const request = vi.fn().mockResolvedValue(
    Response.json({
      items: [
        {
          id: '123',
          summary: 'Importada',
          etag: 'v1',
          start: { date: '2026-12-15' },
          end: { date: '2026-12-16' },
        },
      ],
    })
  );
  vi.stubGlobal('fetch', request);
  await ui.get('.connector .primary').trigger('click');
  await ui.get('form').trigger('submit');
  await flushPromises();
  const row = ui.findAll('.feature-row').find((x) => x.text().includes('Importada'))!;
  await row.get('button').trigger('click');
  expect(save).not.toHaveBeenCalled();
  await row.get('.primary').trigger('click');
  await flushPromises();
  expect(request).toHaveBeenCalledOnce();
  expect(vi.mocked(save).mock.calls[0][0]).toMatchObject({
    kind: 'Tarea',
    title: 'Importada',
    calendarLink: { eventId: '123' },
  });
});
