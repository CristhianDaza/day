//file:noinspection JSVoidFunctionReturnValueUsed
// @vitest-environment jsdom
import { it, expect, vi, afterEach, beforeEach } from 'vitest';
import { mount, flushPromises, type DOMWrapper, type VueWrapper } from '@vue/test-utils';
import { createPinia, disposePinia, type Pinia } from 'pinia';
import { createRouter, createMemoryHistory, type Router } from 'vue-router';
import { exportJSON } from '../src/backup';
import { entry, type Entry } from '../src/model';

type AppWrapper = Omit<VueWrapper, 'get'> & {
  get(selector: string): Omit<DOMWrapper<Element>, 'exists'>;
};
let wrapper: AppWrapper, router: Router, pinia: Pinia;
const records = (): Entry[] => JSON.parse(localStorage.getItem('daily.demo.v1') ?? '[]');
async function visit(path: string) {
  await router.push(path);
  await flushPromises();
}
async function boot() {
  const { default: App } = await import('../src/App.vue');
  const { routes, configureStartPage } = await import('../src/router');
  const { useNavigation } = await import('../src/stores/navigation');
  router = createRouter({ history: createMemoryHistory(), routes });
  pinia = createPinia();
  configureStartPage(router, useNavigation(pinia).settings.home);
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
  await flushPromises();
  expect(router.currentRoute.value.query.servicio).toBe('ia');
  expect(wrapper.get('.connector select').text()).not.toContain('1:1');
  expect(wrapper.get('.connector select').text()).toContain('Daily del equipo');
});

it('busca una guía, vuelve a los resultados y abre el módulo correspondiente', async () => {
  await visit('/ayuda');
  const search = wrapper.get('[aria-label="Buscar en la ayuda"]');
  await search.setValue('cronometro');
  await flushPromises();
  await wrapper.get('.match').trigger('click');
  await flushPromises();
  expect(wrapper.get('.guide-title').text()).toContain('Enfoque');
  expect(wrapper.get('.manual ol').text()).toContain('Iniciar');
  expect(wrapper.get('.manual').text()).not.toContain('**');
  await wrapper.get('.reading .back').trigger('click');
  await flushPromises();
  expect((wrapper.get('.manual-search input').element as HTMLInputElement).value).toBe(
    'cronometro'
  );
  await visit('/ayuda?guia=papelera');
  await wrapper.get('.guide-action').trigger('click');
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/papelera'));
  await visit('/ayuda?guia=inexistente');
  expect(wrapper.text()).toContain('Esta guía no está disponible');
});
it('abre la ayuda de todos los módulos y navega por los artículos sin salir del formulario', async () => {
  const { pageTopics } = await import('../src/help/topics');
  const { byId } = await import('../src/help/catalog');
  const { useDaily } = await import('../src/stores/daily');
  const store = useDaily(pinia);
  const panel = () => document.querySelector<HTMLDialogElement>('dialog.guide-panel[open]')!;
  for (const [path, topic] of Object.entries(pageTopics)) {
    await visit(
      path.replace(':id', path.startsWith('/equipo') ? store.people[0].id : store.projects[0].id)
    );
    const help = wrapper.get('.page-label [data-guide]');
    expect(help.attributes('data-guide')).toBe(topic);
    await help.trigger('click');
    await vi.waitFor(() =>
      expect(panel()?.querySelector('.guide-title')?.textContent).toBe(byId.get(topic)!.title)
    );
    panel().querySelector<HTMLButtonElement>('[aria-label="Cerrar ayuda"]')!.click();
    await flushPromises();
    expect(panel()).toBeNull();
  }
  await visit('/tareas');
  await wrapper.get('header .primary').trigger('click');
  await flushPromises();
  const input = wrapper.get('.editor input[maxlength="150"]');
  await input.setValue('Sin guardar');
  await wrapper.get('.editor [data-guide="planificacion"]').trigger('click');
  await vi.waitFor(() => expect(panel()).toBeTruthy());
  panel().querySelector<HTMLButtonElement>('.guide-more button')!.click();
  await flushPromises();
  expect(panel().textContent).toContain('Kanban');
  panel().querySelector<HTMLButtonElement>('[aria-label="Artículo anterior"]')!.click();
  await flushPromises();
  expect(panel().textContent).toContain('formulario de tarea');
  panel().querySelector<HTMLButtonElement>('[aria-label="Cerrar ayuda"]')!.click();
  await flushPromises();
  expect(wrapper.find('.editor[open]').exists()).toBe(true);
  expect((input.element as HTMLInputElement).value).toBe('Sin guardar');
  expect(records()).toHaveLength(0);
}, 15000);

it('permite omitir, reanudar y repetir el recorrido sin tocar los registros, y conserva la lista', async () => {
  const { steps } = await import('../src/help/orientation');
  await wrapper.get('.checklist-toggle').trigger('click');
  await wrapper.get('.practice input').setValue(true);
  const start = async () => {
    await wrapper.get('.start-tour').trigger('click');
    await vi.waitFor(() =>
      expect(wrapper.find('.walk .primary:not(:disabled)').exists()).toBe(true)
    );
  };
  const advance = async (n: number) => {
    await wrapper.get('.walk .primary').trigger('click');
    await vi.waitFor(() => expect(wrapper.get('#tour-title').text()).toBe(steps[n].title));
    expect(router.currentRoute.value.path).toBe(steps[n].path);
    expect(wrapper.find('[data-walk="' + steps[n].target + '"]').exists()).toBe(true);
  };
  await start();
  await advance(1);
  await advance(2);
  await wrapper.get('.walk-bottom .link').trigger('click');
  await vi.waitFor(() => expect(wrapper.find('.start-tour').exists()).toBe(true));
  stop();
  vi.resetModules();
  await boot();
  expect(wrapper.get('.checklist-toggle').text()).toContain('1 de 6');
  expect(wrapper.get('.start-tour').text()).toBe('Retomar recorrido');
  await wrapper.get('[aria-label="Ocultar primeros pasos de Hoy"]').trigger('click');
  expect(wrapper.find('.welcome').exists()).toBe(false);
  await visit('/ayuda');
  await start();
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/proyectos'));
  for (let i = 3; i < steps.length; i++) await advance(i);
  await wrapper.get('.walk .primary').trigger('click');
  await vi.waitFor(() => expect(wrapper.get('.start-tour').text()).toBe('Repetir recorrido'));
  expect(router.currentRoute.value.path).toBe('/ayuda');
  await start();
  expect(wrapper.get('#tour-title').text()).toBe(steps[0].title);
  await wrapper.get('.tour').trigger('cancel');
  await vi.waitFor(() => expect(wrapper.find('.tour').exists()).toBe(false));
  await visit('/');
  expect(wrapper.find('.welcome').exists()).toBe(false);
  expect(records()).toHaveLength(0);
}, 15000);

it('renderiza todas las guías y abre cada integración desde su artículo en la pestaña correcta', async () => {
  const { articles, groups } = await import('../src/help/catalog');
  await visit('/ayuda');
  expect(wrapper.findAll('.guide-grid section')).toHaveLength(Object.keys(groups).length);
  const links = wrapper.findAll('.guide-row').map((a) => a.attributes('href'));
  expect(links).toHaveLength(articles.length);
  for (const a of articles) {
    const path = '/ayuda?guia=' + a.id;
    expect(links).toContain(path);
    await visit(path);
    expect(wrapper.get('.manual h1').text()).toBe(a.title);
    expect(wrapper.get('.manual').text()).not.toContain('**');
    expect(wrapper.findAll('.guide-more a')).toHaveLength(a.related.length);
    if (['google', 'github', 'ia'].includes(a.id)) {
      await wrapper.get('.guide-action').trigger('click');
      await vi.waitFor(() =>
        expect(wrapper.find('.connector [data-guide="' + a.id + '"]').exists()).toBe(true)
      );
    }
  }
}, 12000);
it('filtra, limpia y conserva la categoría al consultar guías relacionadas', async () => {
  await visit('/ayuda');
  await wrapper.get('.help-filters select').setValue('equipo');
  await flushPromises();
  expect(wrapper.findAll('.guide-grid section')).toHaveLength(1);
  await wrapper.get('.manual-search input').setValue('xyzxyzxyz');
  await flushPromises();
  expect(wrapper.text()).toContain('Sin resultados');
  await wrapper.get('.manual-search input').trigger('keydown', { key: 'Escape' });
  await flushPromises();
  await wrapper.get('.guide-row').trigger('click');
  await flushPromises();
  await wrapper.get('.guide-more a').trigger('click');
  await flushPromises();
  await wrapper.get('.reading .back').trigger('click');
  await flushPromises();
  expect(router.currentRoute.value.query.categoria).toBe('equipo');
  expect(wrapper.findAll('.guide-grid section')).toHaveLength(1);
});

it('recupera las preferencias anteriores y conserva las nuevas al reabrir la demo', async () => {
  stop();
  vi.resetModules();
  localStorage.setItem(
    'daily.preferences.v1',
    JSON.stringify({ name: 'Ana', theme: 'system', compact: true, collapsed: false })
  );
  localStorage.setItem(
    'daily.draft.demo.navigation.v1',
    JSON.stringify({ stars: ['/notas'], closed: ['Gestión'] })
  );
  localStorage.setItem(
    'daily.draft.demo.dashboard.v1',
    JSON.stringify({ start: '07:30', end: '16:30', hidden: ['stats'] })
  );
  await boot();
  expect(wrapper.get('.hero').text()).toContain('Ana');
  expect(document.documentElement.dataset.accent).toBe('violet');
  expect(wrapper.find('.stats').exists()).toBe(false);
  expect(wrapper.get('.capacity').text()).toContain('07:30');
  expect(wrapper.get('.desktop .nav-group a').attributes('href')).toBe('/notas');
  await visit('/preferencias');
  await wrapper.get('button[data-accent="amber"]').trigger('click');
  await wrapper.get('[aria-label="Página de inicio"]').setValue('/tareas');
  await wrapper.get('[aria-label="Acceso móvil 2"]').setValue('/notas');
  await visit('/tareas?vista=kanban&prioridad=Alta');
  await wrapper.get('.saved-views > button').trigger('click');
  await flushPromises();
  await wrapper.get('.saved-editor input').setValue('Pendientes de revisión');
  await wrapper.get('.saved-editor form').trigger('submit');
  await flushPromises();
  stop();
  vi.resetModules();
  await boot();
  expect(document.documentElement.dataset).toMatchObject({ theme: 'system', accent: 'amber' });
  expect(document.documentElement.classList.contains('compact')).toBe(true);
  expect(router.currentRoute.value.path).toBe('/tareas');
  expect(wrapper.findAll('.dock a')[1].attributes('href')).toBe('/notas');
  await wrapper.get('.saved-view button').trigger('click');
  await vi.waitFor(() =>
    expect(router.currentRoute.value.query).toMatchObject({ vista: 'kanban', prioridad: 'Alta' })
  );
  await visit('/');
  expect(wrapper.get('.capacity').text()).toContain('07:30');
  expect(records()).toHaveLength(0);
});

it('conserva los bloques aceptados al reabrir y evita repetir minutos en otra jornada', async () => {
  const { day } = await import('../src/model');
  const { nextWorkday } = await import('../src/dayPlanner');
  const { defaultSchedule } = await import('../src/schedule');
  const first = nextWorkday(day(), defaultSchedule());
  const second = nextWorkday(first, defaultSchedule());
  const task = { ...entry('Tarea', 'Revisión del prototipo', first), estimate: 90 };
  stop();
  localStorage.setItem('daily.demo.v1', JSON.stringify([task]));
  vi.resetModules();
  await boot();
  await visit('/planificar?fecha=' + first);
  await wrapper.get('.plan-controls .primary').trigger('click');
  await wrapper.get('.plan-inputs [type=number]').setValue('60');
  await wrapper.get('.day-planner form').trigger('submit');
  expect(wrapper.get('.saved-block').text()).toContain('08:00 – 09:00');
  stop();
  vi.resetModules();
  await boot();
  await visit('/planificar?fecha=' + first);
  expect(wrapper.get('.saved-block').text()).toContain(task.title);
  await wrapper.get('.plan-date [type=date]').setValue(second);
  await wrapper.get('.plan-controls .primary').trigger('click');
  expect((wrapper.get('.plan-inputs [type=number]').element as HTMLInputElement).value).toBe('30');
  await wrapper.get('.day-planner form').trigger('submit');
  expect(wrapper.get('.saved-block').text()).toContain('08:00 – 08:30');
  await wrapper.get('.plan-date [type=date]').setValue(first);
  expect(wrapper.get('.saved-block').text()).toContain('08:00 – 09:00');
  expect(records()).toEqual([task]);
});

it('mantiene la disponibilidad y la asignación al reabrir la demo', async () => {
  const { day } = await import('../src/model');
  const person = entry('Persona', 'Sol');
  const ticket = { ...entry('Tarea', 'Revisar permisos', day()), estimate: 40 };
  stop();
  localStorage.setItem('daily.demo.v1', JSON.stringify([person, ticket]));
  vi.resetModules();
  await boot();
  await visit('/equipo/' + person.id);
  await wrapper.get('.capacity-person button').trigger('click');
  await flushPromises();
  await wrapper.get('.availability-fields .secondary').trigger('click');
  await wrapper.get('.availability-fields > .link').trigger('click');
  await wrapper.get('dialog[open] form').trigger('submit');
  await flushPromises();
  await visit('/liderazgo');
  const [select, owner] = wrapper.findAll('.assignment-fields select');
  await select.setValue(ticket.id);
  await owner.setValue(person.id);
  expect(wrapper.get('.assignment-preview').text()).toContain('Sobrecarga');
  await wrapper.get('.assignment-preview .primary').trigger('click');
  await flushPromises();
  stop();
  vi.resetModules();
  await boot();
  await visit('/liderazgo');
  expect(wrapper.get('.capacity-person').text()).toContain('Ausencia');
  expect(wrapper.get('.capacity-gap').text()).toContain('Revisar permisos');
  expect(records().find((x) => x.id === ticket.id)?.person).toBe(person.id);
  expect(records().find((x) => x.id === person.id)?.availability?.absences).toHaveLength(1);
});

it('aplica las reglas al abrir Daily y evita duplicar seguimientos y recurrencias', async () => {
  const { day } = await import('../src/model');
  const { newRule } = await import('../src/automations');
  const person = { ...entry('Persona', 'Luis'), followUp: day() };
  const task = {
    ...entry('Tarea', 'Rutina semanal', day()),
    steps: [{ id: 'uno', title: 'Paso', done: true }],
    recurrence: 'Semanal' as const,
  };
  stop();
  localStorage.setItem('daily.demo.v1', JSON.stringify([person, task]));
  localStorage.setItem(
    'daily.draft.demo.automations.v1',
    JSON.stringify({
      rules: [
        { ...newRule('follow'), name: 'Revisar', enabled: true },
        { ...newRule('steps'), name: 'Terminar', action: 'finish', enabled: true },
      ],
      seen: [],
      history: [],
    })
  );
  vi.resetModules();
  await boot();
  await visit('/automatizaciones');
  expect(wrapper.findAll('.rule-event')).toHaveLength(2);
  expect(records()).toHaveLength(4);
  const completed = records().find((x) => x.id === task.id)!;
  expect(completed.done).toBe(true);
  expect(records().find((x) => x.id === completed.nextTask)?.done).toBe(false);
  expect(records().find((x) => x.person === person.id)?.excludeDaily).toBe(true);
  stop();
  vi.resetModules();
  await boot();
  await visit('/automatizaciones');
  await wrapper.get('.automations .heading .secondary').trigger('click');
  await flushPromises();
  expect(wrapper.findAll('.rule-event')).toHaveLength(2);
  expect(records()).toHaveLength(4);
});

it('conserva la lectura al reabrir la demo y mantiene cada aviso asociado a su registro', async () => {
  const { day } = await import('../src/model');
  const t = { ...entry('Tarea', 'Revisión pendiente', day(-1)), taskState: 'Bloqueada' };
  stop();
  localStorage.setItem('daily.demo.v1', JSON.stringify([t]));
  vi.resetModules();
  await boot();
  await visit('/notificaciones');
  expect(wrapper.get('.notice-bell b').text()).toBe('2');
  await wrapper.get('[data-kind=blocked] .read-toggle').trigger('click');
  stop();
  vi.resetModules();
  await boot();
  await visit('/notificaciones');
  expect(wrapper.get('.notice-bell b').text()).toBe('1');
  expect(wrapper.get('[data-kind=blocked]').classes()).not.toContain('unread');
  expect(wrapper.get('[data-kind=deadline]').classes()).toContain('unread');
  await wrapper.get('[data-kind=deadline] .notice-open').trigger('click');
  await flushPromises();
  expect((wrapper.get('.editor input[maxlength="150"]').element as HTMLInputElement).value).toBe(
    t.title
  );
  expect(records()).toEqual([t]);
});

it('conserva categorías y aplazamientos tras reabrir la demo sin cambiar los registros', async () => {
  const { day } = await import('../src/model');
  const task = { ...entry('Tarea', 'Pendiente', day(-1)), taskState: 'Bloqueada' };
  stop();
  localStorage.setItem('daily.demo.v1', JSON.stringify([task]));
  vi.resetModules();
  await boot();
  await visit('/preferencias');
  await wrapper.get('.category-options input[value=blocked]').setValue(false);
  await wrapper.get('.notice-settings').trigger('submit');
  await visit('/notificaciones');
  await wrapper.get('[data-kind=deadline] .pause-toggle').trigger('click');
  await wrapper.get('.pause-form .secondary').trigger('click');
  stop();
  vi.resetModules();
  await boot();
  await visit('/notificaciones');
  expect(wrapper.find('.notice-bell b').exists()).toBe(false);
  await wrapper.get('.later-switch').trigger('click');
  expect(wrapper.get('.notice-row').attributes('data-kind')).toBe('deadline');
  await visit('/preferencias');
  expect(
    (wrapper.get('.category-options input[value=blocked]').element as HTMLInputElement).checked
  ).toBe(false);
  await wrapper.get('.notice-settings .secondary').trigger('click');
  await wrapper.get('.notice-settings').trigger('submit');
  expect(wrapper.get('.notice-bell b').text()).toBe('1');
  expect(records()).toEqual([task]);
});

it('respeta el silencio y solo emite el resumen una vez al reabrir con permisos', async () => {
  stop();
  vi.resetModules();
  const calls: NotificationOptions[] = [];
  vi.stubGlobal(
    'Notification',
    class {
      static permission = 'granted';
      static requestPermission = async () => 'granted';
      constructor(_title: string, options: NotificationOptions) {
        calls.push(options);
      }
    }
  );
  try {
    const { day } = await import('../src/model');
    const now = new Date(2026, 11, 15, 8).getTime();
    const task = {
      ...entry('Tarea', 'Dato privado', day(0, now)),
      reminder: day(0, now) + 'T08:00',
    };
    localStorage.setItem('daily.demo.v1', JSON.stringify([task]));
    const { useDaily } = await import('../src/stores/daily');
    const { useNoticePreferences } = await import('../src/stores/noticePreferences');
    const { defaultNotices } = await import('../src/noticePreferences');
    const { changeNotifications } = await import('../src/services/notifications');
    await boot();
    const store = useDaily(pinia);
    store.now = now;
    const prefs = useNoticePreferences(pinia);
    const settings = { ...defaultNotices(), digest: true, quiet: true, end: '08:15' };
    prefs.save(settings);
    await changeNotifications();
    await flushPromises();
    expect(calls).toHaveLength(0);
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 900000);
    const visible = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await flushPromises();
    visible.mockRestore();
    clock.mockRestore();
    expect(store.now).toBe(now + 900000);
    expect(calls).toHaveLength(2);
    expect(calls.map((c) => c.tag)).toContain('digest-' + day(0, now));
    expect(JSON.stringify(calls)).not.toContain(task.title);
    await visit('/notificaciones');
    await wrapper.get('[data-kind=reminder] .pause-toggle').trigger('click');
    await wrapper.get('.pause-form .secondary').trigger('click');
    store.now += 900000;
    await flushPromises();
    expect(calls).toHaveLength(3);
    expect(new Set(calls.map((c) => c.tag)).size).toBe(3);
    stop();
    vi.resetModules();
    vi.spyOn(Date, 'now').mockReturnValue(store.now);
    await boot();
    expect(calls).toHaveLength(3);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('retoma una revisión semanal y conserva sus prioridades locales sin editar la tarea', async () => {
  const { day } = await import('../src/model');
  const task = entry('Tarea', 'Diseño de la API', day(4));
  stop();
  localStorage.setItem('daily.demo.v1', JSON.stringify([task]));
  vi.resetModules();
  await boot();
  await wrapper.get('.desktop a[href="/revision-semanal"]').trigger('click');
  await flushPromises();
  await wrapper.get('.review-steps button:last-child').trigger('click');
  await wrapper.get('.review-pick').trigger('click');
  stop();
  vi.resetModules();
  await boot();
  await visit('/revision-semanal');
  expect(wrapper.get('.review-steps [aria-current=step]').text()).toContain('Prioridades');
  expect(wrapper.get('.review-selected').text()).toContain(task.title);
  expect(records()).toEqual([task]);
});

it('conserva el historial local al reabrir y sigue prioridades aunque expire el progreso semanal', async () => {
  const { day } = await import('../src/model');
  const { monday } = await import('../src/planning');
  const { dateAfter } = await import('../src/workflow');
  const start = monday(day());
  const task = entry('Tarea', 'Título privado', dateAfter(start, 7));
  stop();
  localStorage.setItem('daily.demo.v1', JSON.stringify([task]));
  vi.resetModules();
  await boot();
  await visit('/revision-semanal');
  await wrapper.get('.review-steps button:last-child').trigger('click');
  await wrapper.get('.review-pick').trigger('click');
  await wrapper.get('.review-actions .primary').trigger('click');
  expect(wrapper.find('.review-finished').exists()).toBe(true);
  expect(localStorage.getItem('daily.draft.demo.weeklyHistory.v1')).not.toContain(task.title);
  stop();
  const finished = Date.parse(task.date + 'T12:00');
  localStorage.setItem(
    'daily.demo.v1',
    JSON.stringify([{ ...task, done: true, completedAt: finished }])
  );
  vi.resetModules();
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse(dateAfter(start, 21) + 'T12:00'));
  await boot();
  await visit('/tendencias');
  expect(wrapper.findAll('.trend-close')).toHaveLength(1);
  expect(wrapper.get('.trend-close progress').attributes('value')).toBe('1');
  await wrapper.get('.trend-filters select:first-child').setValue('week');
  await wrapper.get('.trend-chart select').setValue('fulfillment');
  expect(wrapper.get('.trend-bars').text()).toContain('100 %');
});

async function reviewBackup(text: string) {
  const file = new File([text], 'daily.json', { type: 'application/json' });
  Object.defineProperty(file, 'text', { value: async () => text });
  const input = wrapper.get('.backup input[type=file]');
  Object.defineProperty(input.element, 'files', { value: [file], configurable: true });
  await input.trigger('change');
  await flushPromises();
}
const confirmBackup = () => wrapper.findAll('.backup input[type=checkbox]').at(-1)!.setValue(true);
it('restaura ajustes de una copia integral sin tocar registros y refleja los cambios al instante y tras reabrir', async () => {
  const { defaultAppearance } = await import('../src/appearance');
  const { defaultNavigation, defaultNoticeData } = await import('../src/settingsBackup');
  const { defaultDashboard } = await import('../src/today');
  const { newRule } = await import('../src/automations');
  const { day } = await import('../src/model');
  const { monday } = await import('../src/planning');
  const { captureWeek } = await import('../src/trends');
  const before = records();
  const task = entry('Tarea', 'No importar', day());
  const start = monday(day());
  const rule = {
    ...newRule('schedule'),
    enabled: true,
    name: 'Probar pausa',
    title: 'Evitar ejecución',
    frequency: 'Diaria' as const,
    time: '00:00',
  };
  const settings = {
    appearance: { ...defaultAppearance, theme: 'light', name: 'Otro perfil', compact: true },
    navigation: {
      ...defaultNavigation(),
      essential: true,
      stars: ['/tendencias', '/notas'],
      home: '/tareas',
      dock: ['/notas', '/tareas', '/equipo', '/calendario'],
    },
    dashboard: { ...defaultDashboard(), start: '07:00' },
    notices: {
      ...defaultNoticeData(),
      settings: { ...defaultNoticeData().settings, hidden: ['reminder' as const] },
    },
    rules: { rules: [rule], seen: [], history: [] },
    plans: { [day()]: [{ taskId: task.id, start: '09:00', minutes: 25 }] },
    reviews: { [start]: { priorities: [task.id], step: 2 } },
    history: { [start]: captureWeek([task], start, Date.now(), [task.id]) },
    tareas: [{ name: 'Mi vista', filters: { estado: 'hoy', vista: 'lista' } }],
    buscar: [{ name: 'Mi consulta', filters: { tipo: 'Nota', q: 'ideas' } }],
  };
  await visit('/preferencias');
  await reviewBackup(exportJSON([task], settings));
  expect(wrapper.get('.backup').text()).toContain('en conflicto');
  await wrapper.get('.backup-records input').setValue(false);
  expect(wrapper.get('.backup').text()).toContain('referencias');
  await confirmBackup();
  await wrapper.get('[data-section=appearance] select').setValue('replace');
  expect(wrapper.get('.backup .primary').attributes('disabled')).toBeDefined();
  await confirmBackup();
  await wrapper.get('.backup .primary').trigger('click');
  await flushPromises();
  expect(wrapper.get('.backup [role=status]').text()).toContain('Secciones restauradas');
  expect(records()).toEqual(before);
  expect(document.documentElement.dataset.theme).toBe('light');
  expect(wrapper.get('.desktop .workspace-mode button').attributes('aria-pressed')).toBe('true');
  expect((wrapper.get('[data-walk=settings] input').element as HTMLInputElement).value).toBe(
    'Otro perfil'
  );
  expect((wrapper.get('.hours input').element as HTMLInputElement).value).toBe('07:00');
  expect((wrapper.get('[aria-label="Acceso móvil 1"]').element as HTMLSelectElement).value).toBe(
    '/notas'
  );
  expect(
    (wrapper.get('.category-options input[value=reminder]').element as HTMLInputElement).checked
  ).toBe(false);
  const { useAutomations } = await import('../src/stores/automations');
  expect(useAutomations(pinia).enabled).toHaveLength(0);
  expect(useAutomations(pinia).rules[0].name).toBe('Probar pausa');
  await visit('/buscar');
  expect(wrapper.get('.saved-view').text()).toBe('Mi consulta');
  expect(wrapper.find('.search-history').exists()).toBe(false);
  await visit('/revision-semanal');
  expect(wrapper.get('.review-steps [aria-current]').text()).toContain('Equipo');
  await visit('/tendencias');
  expect(wrapper.findAll('.trend-close')).toHaveLength(1);
  stop();
  vi.resetModules();
  await boot();
  expect(router.currentRoute.value.path).toBe('/tareas');
  expect(wrapper.text()).toContain('Mi vista');
  expect(wrapper.get('.drawer .workspace-mode button').attributes('aria-pressed')).toBe('true');
  expect(
    wrapper
      .findAll('.desktop .nav-item a')
      .slice(0, 2)
      .map((a) => a.attributes('href'))
  ).toEqual(['/tendencias', '/notas']);
  expect(records()).toEqual(before);
});
it('detecta cambios locales posteriores a la vista previa antes de escribir registros', async () => {
  const { defaultNavigation } = await import('../src/settingsBackup');
  const task = entry('Nota', 'Solo tras confirmar');
  const before = records();
  await visit('/preferencias');
  await reviewBackup(
    exportJSON([task], { navigation: { ...defaultNavigation(), home: '/equipo' } })
  );
  await wrapper.get('[aria-label="Página de inicio"]').setValue('/notas');
  await confirmBackup();
  await wrapper.get('.backup .primary').trigger('click');
  await flushPromises();
  expect(wrapper.get('.backup [role=alert]').text()).toContain('vista previa');
  expect(records()).toEqual(before);
  expect((wrapper.get('[aria-label="Página de inicio"]').element as HTMLSelectElement).value).toBe(
    '/notas'
  );
});
it('rechaza ajustes ajenos a la lista permitida y permite cancelar sin guardar', async () => {
  await visit('/preferencias');
  const before = records();
  const file = JSON.stringify({
    format: 'daily.workspace',
    version: 2,
    entries: [],
    preferences: { auth: { secret: 'no' } },
  });
  await reviewBackup(file);
  expect(wrapper.get('.backup [role=alert]').text()).toContain('desconocida');
  expect(wrapper.find('.backup .primary').exists()).toBe(false);
  await reviewBackup(exportJSON([entry('Nota', 'Cancelar')], { reads: ['reminder:abc:30'] }));
  await wrapper.get('.backup-preview .quick:last-child button:last-child').trigger('click');
  expect(wrapper.find('.backup-preview').exists()).toBe(false);
  expect(records()).toEqual(before);
  expect(localStorage.getItem('daily.draft.demo.noticeReads.v1')).toBeNull();
});

it('descarga y vuelve a validar los tres formatos desde Preferencias sin transferir sesiones ni permisos', async () => {
  const planning = await import('../src/planning');
  const { readBackup } = await import('../src/backup');
  const { validateSettings } = await import('../src/settingsBackup');
  const download = vi.spyOn(planning, 'download').mockImplementation(() => {});
  const restricted = 'secreto-de-prueba';
  for (const key of [
    'daily.draft.demo.notifications',
    'daily.draft.demo.notifications.shown',
    'daily.draft.demo.repo',
    'daily.draft.otra.plans.v1',
    'firebase:authUser:demo',
  ])
    localStorage.setItem(key, restricted);
  sessionStorage.setItem('daily.draft.demo.focus', restricted);
  await visit('/preferencias');
  await wrapper.get('[aria-label="Página de inicio"]').setValue('/notas');
  for (const mode of ['all', 'settings', 'records']) {
    await wrapper.get('.backup select').setValue(mode);
    await wrapper.get('.backup > .secondary').trigger('click');
    expect(download).toHaveBeenCalledTimes(1);
    const [filename, text, mime] = download.mock.calls[0];
    expect(filename.endsWith('.json')).toBe(true);
    expect(mime).toBe('application/json');
    expect(text).not.toContain(restricted);
    const data = readBackup(text);
    if (mode === 'settings') expect(data.entries).toEqual([]);
    else expect(data.entries.length).toBeGreaterThan(0);
    if (mode === 'records') expect(data.preferences).toBeUndefined();
    else expect(validateSettings(data.preferences).navigation?.home).toBe('/notas');
    download.mockClear();
  }
});

it('guarda una búsqueda, la reabre desde la paleta, la modifica y la elimina sin alterar registros', async () => {
  const before = records();
  await visit('/buscar?q=equipo&tipo=Tarea');
  await wrapper.get('.saved-views > button').trigger('click');
  await flushPromises();
  await wrapper.get('.saved-editor input').setValue('Pendientes del equipo');
  await wrapper.get('.saved-editor form').trigger('submit');
  await flushPromises();
  expect(wrapper.get('.saved-view button').attributes('aria-pressed')).toBe('true');
  const { exportSettings } = await import('../src/settingsStorage');
  const copy = exportSettings(localStorage, 'daily.draft.demo', '2026-12-16');
  expect(copy.buscar).toEqual([
    { name: 'Pendientes del equipo', filters: { q: 'equipo', tipo: 'Tarea' } },
  ]);
  expect(JSON.stringify(copy)).not.toContain('daily.search');
  stop();
  vi.resetModules();
  await boot();
  await wrapper.get('.palette-toggle').trigger('click');
  await flushPromises();
  const input = wrapper.get('.palette input');
  expect(wrapper.get('.commands').text()).toContain('Búsqueda avanzada');
  expect(wrapper.get('.commands').text()).toContain('Reciente');
  await input.setValue('pendientes del equipo');
  expect(wrapper.get('.commands [aria-selected=true] mark').text()).toBe('Pendientes del equipo');
  await input.trigger('keydown', { key: 'Enter' });
  await vi.waitFor(() =>
    expect(router.currentRoute.value.query).toEqual({ q: 'equipo', tipo: 'Tarea' })
  );
  await flushPromises();
  expect(wrapper.get('.record').text()).toContain('Compartir acuerdos del equipo');
  await wrapper.get('[type=search]').setValue('flújo');
  await flushPromises();
  await wrapper.get('.saved-view .icon').trigger('click');
  await flushPromises();
  await wrapper.get('.saved-editor input[type=checkbox]').setValue(true);
  await wrapper.get('.saved-editor form').trigger('submit');
  await flushPromises();
  expect(exportSettings(localStorage, 'daily.draft.demo', '2026-12-16').buscar?.[0].filters.q).toBe(
    'flújo'
  );
  await wrapper.get('.saved-view .icon').trigger('click');
  await flushPromises();
  await wrapper.get('.saved-editor .danger').trigger('click');
  await wrapper.get('.saved-editor form').trigger('submit');
  await flushPromises();
  expect(wrapper.find('.saved-view').exists()).toBe(false);
  expect(records()).toEqual(before);
});

it('crea una reunión desde la paleta, sin idea intermedia, y la conserva al reabrir', async () => {
  const { useDaily } = await import('../src/stores/daily');
  const store = useDaily(pinia);
  const before = store.items.map((x) => x.id);
  const stored = records();
  await wrapper.get('.palette-toggle').trigger('click');
  await flushPromises();
  await wrapper.get('.palette input').setValue('captura inteligente');
  await wrapper.get('.palette input').trigger('keydown', { key: 'Enter' });
  await flushPromises();
  await wrapper
    .get('.quick-sheet textarea')
    .setValue('Reunión: Definir alcance mañana 16:15 con @Laura #Portal');
  await wrapper.get('.capture-phrase').trigger('submit');
  expect(records()).toEqual(stored);
  expect(store.items.map((x) => x.id)).toEqual(before);
  await wrapper.get('.capture-preview').trigger('submit');
  await flushPromises();
  expect(records()).toHaveLength(before.length + 1);
  const result = records().find((x) => x.title === 'Definir alcance')!;
  expect(records().filter((x) => !before.includes(x.id))).toEqual([result]);
  expect(result).toMatchObject({
    kind: 'Reunión',
    time: '16:15',
    person: records().find((x) => x.title === 'Laura Gómez')!.id,
    project: records().find((x) => x.title === 'Portal de clientes')!.id,
  });
  expect(result.reminder).toBeUndefined();
  stop();
  vi.resetModules();
  await boot();
  await visit('/reuniones');
  expect(wrapper.get('.records').text()).toContain('Definir alcance');
  expect(records().find((x) => x.id === result.id)).toEqual(result);
});

async function openIdeas(initial: Entry[]) {
  stop();
  localStorage.setItem('daily.demo.v1', JSON.stringify(initial));
  vi.resetModules();
  await boot();
  await visit('/bandeja');
  await wrapper.get('.inbox-list .panel-head .secondary').trigger('click');
  await wrapper.get('.inbox-selection .link').trigger('click');
  await wrapper.get('.inbox-selection .primary').trigger('click');
}
it('ajusta propuestas, excluye una idea y confirma solo el resultado revisado tras cancelar', async () => {
  const project = entry('Proyecto', 'Portal');
  const person = entry('Persona', 'Laura');
  const a = {
    ...entry('Nota', 'Enviar avances mañana 14:00'),
    inbox: true,
    details: 'Sprint 3',
    favorite: true,
  };
  const b = { ...entry('Nota', 'Reunión de seguimiento a las 10'), inbox: true };
  const c = { ...entry('Nota', 'Dejar para después'), inbox: true };
  const initial = [a, b, c, project, person];
  await openIdeas(initial);
  const next = () => wrapper.get('.idea-footer .primary').trigger('click');
  await next();
  await wrapper.get('[aria-label="Cerrar revisión"]').trigger('click');
  expect(records()).toEqual(initial);
  await wrapper.get('.inbox-selection .primary').trigger('click');
  await wrapper.get('[aria-label="Incluir Dejar para después"]').setValue(false);
  const [, projects, people] = wrapper.findAll('.idea-bulk select');
  await projects.setValue(project.id);
  await people.setValue(person.id);
  await wrapper.get('.idea-bulk input').setValue('2027-01-20');
  expect(wrapper.get('.idea-footer .primary').attributes('disabled')).toBeDefined();
  await wrapper.get('.idea-bulk .secondary').trigger('click');
  await next();
  expect(wrapper.findAll('.idea-card')).toHaveLength(2);
  expect(wrapper.get('.inbox-review').text()).toContain('Portal · Laura');
  await wrapper.get('.idea-footer .link').trigger('click');
  const card = wrapper.findAll('.idea-card').find((x) => x.text().includes('Enviar avances'))!;
  await card.get('.idea-original button').trigger('click');
  await card.get('input[maxlength="150"]').setValue('Enviar informe');
  await next();
  expect(wrapper.get('.inbox-review').text()).toContain('Enviar informe');
  expect(records()).toEqual(initial);
  await next();
  await flushPromises();
  expect(wrapper.find('.inbox-review').exists()).toBe(false);
  expect(records()).toHaveLength(initial.length);
  expect(records().find((x) => x.id === a.id)).toMatchObject({
    title: 'Enviar informe',
    kind: 'Tarea',
    inbox: false,
    details: a.details,
    favorite: true,
    reminder: '2027-01-20T14:00',
    project: project.id,
    person: person.id,
  });
  expect(records().find((x) => x.id === b.id)).toMatchObject({
    kind: 'Reunión',
    time: '10:00',
    date: '2027-01-20',
    project: project.id,
    person: person.id,
  });
  expect(records().find((x) => x.id === c.id)).toEqual(c);
  stop();
  vi.resetModules();
  await boot();
  await visit('/bandeja');
  expect(wrapper.findAll('.inbox-list .feature-row')).toHaveLength(1);
  expect(wrapper.get('.inbox-list').text()).toContain(c.title);
  await wrapper.get('.inbox-list .feature-row .quick button:last-child').trigger('click');
  expect(wrapper.find('.idea-bulk').exists()).toBe(false);
  await wrapper.get('.idea-card select').setValue('Nota');
  await next();
  await next();
  await flushPromises();
  expect(records().find((x) => x.id === c.id)).toMatchObject({
    kind: 'Nota',
    title: c.title,
    inbox: false,
  });
});
it('evita escrituras parciales si otra pestaña actualiza una idea después de la vista previa', async () => {
  const a = { ...entry('Nota', 'Primera'), inbox: true };
  const b = { ...entry('Nota', 'Segunda'), inbox: true };
  await openIdeas([a, b]);
  await wrapper.get('.idea-footer .primary').trigger('click');
  const updated = [a, { ...b, updated: b.updated + 1, details: 'Otra pestaña' }];
  localStorage.setItem('daily.demo.v1', JSON.stringify(updated));
  await wrapper.get('.idea-footer .primary').trigger('click');
  await flushPromises();
  expect(wrapper.get('.idea-footer [role="alert"]').text()).toContain('cambió');
  expect(records()).toEqual(updated);
  await wrapper.get('.idea-footer .link').trigger('click');
  await wrapper.get('[aria-label="Incluir Segunda"]').setValue(false);
  await wrapper.get('.idea-footer .primary').trigger('click');
  await wrapper.get('.idea-footer .primary').trigger('click');
  await flushPromises();
  expect(records().find((x) => x.id === a.id)?.kind).toBe('Tarea');
  expect(records().find((x) => x.id === b.id)).toEqual(updated[1]);
});

it('compara versiones tras recargar, filtra ambos títulos, deshace y limpia sin borrar los registros', async () => {
  const { save } = await import('../src/services/records');
  const first = entry('Nota', 'Guía técnica', '', '', '', 'Contenido inicial');
  await save(first);
  const before = records()[0];
  await save({ ...before, title: 'Diseño', details: 'Nuevo contenido' });
  const saved = records();
  stop();
  vi.resetModules();
  await boot();
  await visit('/notificaciones');
  await wrapper.get('.notice-options a[href="/actividad"]').trigger('click');
  await flushPromises();
  expect(wrapper.findAll('.activity-row')).toHaveLength(2);
  const search = wrapper.get('.activity-filters input[type=search]');
  await search.setValue('guia');
  expect(wrapper.findAll('.activity-row')).toHaveLength(2);
  await search.setValue('diseno');
  expect(wrapper.findAll('.activity-row')).toHaveLength(1);
  await wrapper.get('.activity-row').trigger('click');
  await flushPromises();
  expect(wrapper.get('.activity-dialog').text()).toContain('Contenido inicial');
  expect(wrapper.get('.activity-dialog').text()).toContain('Nuevo contenido');
  const primary = () => wrapper.get('.activity-dialog .primary').trigger('click');
  await primary();
  expect(records()).toEqual(saved);
  await wrapper.get('.activity-dialog .actions .link').trigger('click');
  expect(records()).toEqual(saved);
  await primary();
  await primary();
  await flushPromises();
  expect(records().find((x) => x.id === before.id)).toMatchObject({
    title: before.title,
    details: before.details,
  });
  expect(records().find((x) => x.id === before.id)!.updated).toBeGreaterThan(saved[0].updated);
  await wrapper.get('.activity-count .link').trigger('click');
  expect(wrapper.findAll('.activity-row')).toHaveLength(3);
  await wrapper.findAll('.activity-row')[1].trigger('click');
  await flushPromises();
  expect(wrapper.get('.activity-dialog [role=alert]').text()).toContain('cambió');
  expect(wrapper.get('.activity-dialog .primary').attributes('disabled')).toBeDefined();
  await wrapper.get('.activity-dialog .icon').trigger('click');
  const unchanged = records();
  await wrapper.get('.activity-page .heading .secondary').trigger('click');
  await flushPromises();
  await primary();
  expect(wrapper.findAll('.activity-row')).toHaveLength(0);
  expect(records()).toEqual(unchanged);
});
it('deshace la conversión de un lote completo aun si el filtro solo encuentra una idea', async () => {
  const a = { ...entry('Nota', 'Comprar mañana'), inbox: true };
  const b = { ...entry('Nota', 'Reunión de diseño a las 11'), inbox: true };
  await openIdeas([a, b]);
  await wrapper.get('.idea-footer .primary').trigger('click');
  await wrapper.get('.idea-footer .primary').trigger('click');
  await flushPromises();
  await visit('/actividad');
  await wrapper.get('.activity-filters select').setValue('Tarea');
  expect(wrapper.findAll('.activity-row')).toHaveLength(1);
  await wrapper.get('.activity-row').trigger('click');
  await flushPromises();
  expect(wrapper.findAll('.activity-change')).toHaveLength(2);
  expect(wrapper.get('.activity-dialog .primary').text()).toBe('Deshacer lote');
  await wrapper.get('.activity-dialog .primary').trigger('click');
  await wrapper.get('.activity-dialog .primary').trigger('click');
  await flushPromises();
  expect(records()).toHaveLength(2);
  for (const x of [a, b])
    expect(records().find((row) => row.id === x.id)).toMatchObject({
      title: x.title,
      kind: 'Nota',
      inbox: true,
    });
  await visit('/bandeja');
  expect(wrapper.findAll('.inbox-list .feature-row')).toHaveLength(2);
});
it('deshacer una creación solo la mueve a la papelera y purgarla elimina sus versiones', async () => {
  const { save, activityLog } = await import('../src/services/records');
  const target = entry('Nota', 'Temporal');
  await save(target);
  await visit('/actividad');
  await wrapper.get('.activity-row').trigger('click');
  await flushPromises();
  await wrapper.get('.activity-footer .primary').trigger('click');
  expect(wrapper.get('.activity-change').text()).toContain('Se moverá a la papelera');
  await wrapper.get('.activity-footer .primary').trigger('click');
  await flushPromises();
  const trashed = records().find((x) => x.id === target.id)!;
  expect(trashed.deletedAt).toBeTruthy();
  expect(activityLog.events.value).toHaveLength(2);
  await save(trashed, true);
  expect(activityLog.events.value).toHaveLength(0);
  expect(records().some((x) => x.id === target.id)).toBe(false);
});
