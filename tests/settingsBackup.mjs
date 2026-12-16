import test from 'node:test';
import assert from 'node:assert/strict';
import { entry } from '../src/model.ts';
import { exportJSON, readBackup, parseBackup } from '../src/backup.ts';
import {
  defaultNavigation,
  defaultNoticeData,
  settingsPlan,
  validateSettings,
} from '../src/settingsBackup.ts';
import { snapshot, commitSettings, exportSettings } from '../src/settingsStorage.ts';
import { defaultDashboard } from '../src/today.ts';
import { defaultAppearance } from '../src/appearance.ts';
import { newRule } from '../src/automations.ts';
import { captureWeek } from '../src/trends.ts';

const today = '2026-12-15';
const prefix = 'test.account';
function storage() {
  const entries = new Map();
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
  };
}
const rule = { ...newRule('schedule'), enabled: true, name: 'Recordar', title: 'Enviar informe' };
const task = entry('Tarea', 'Revisar', today);
const block = { taskId: task.id, start: '09:00', minutes: 30 };
const monday = '2026-12-14';
const view = { name: 'Mañana', filters: { vista: 'lista', estado: 'pendientes' } };
const full = {
  appearance: { ...defaultAppearance, name: 'Diana' },
  navigation: { ...defaultNavigation(), home: '/notas', stars: ['/equipo'] },
  dashboard: { ...defaultDashboard(), days: [3, 1, 2], hidden: ['stats'] },
  notices: { ...defaultNoticeData(), delays: { 'reminder:a:123': 100 }, dismissed: today },
  reads: ['completed:abc:2'],
  plans: { [today]: [block] },
  reviews: { [monday]: { step: 4, priorities: [task.id] } },
  history: { [monday]: captureWeek([task], monday, Date.now(), [task.id]) },
  tareas: [view],
  reuniones: [{ name: 'Por cerrar', filters: { estado: 'anteriores' } }],
  calendario: [{ name: 'Mes', filters: { periodo: 'Mes' } }],
  rules: {
    rules: [rule],
    seen: [rule.id + ':schedule:' + today + ':'],
    history: [{ recordId: task.id, ruleId: rule.id, action: 'create', at: Date.now() }],
  },
};
test('copia integral y versión anterior conservan registros y aíslan los ajustes', () => {
  const legacy = exportJSON([task]);
  assert.equal(JSON.parse(legacy).version, 1);
  assert.equal(readBackup(legacy).preferences, undefined);
  const archive = exportJSON([task], full);
  assert.equal(JSON.parse(archive).version, 2);
  assert.deepEqual(parseBackup(archive), [task]);
  assert.deepEqual(validateSettings(readBackup(archive).preferences), full);
  const local = storage();
  for (const key of [
    'auth',
    'offline',
    'notifications',
    'repo',
    'focus',
    'other.appearance',
    'notifications.shown',
    'outbox',
  ])
    local.setItem(prefix + '.' + key, 'privado');
  local.setItem('otra.cuenta.plans.v1', 'privado');
  commitSettings(local, snapshot(local, prefix).raw, full);
  const copy = exportSettings(local, prefix, today);
  assert.deepEqual(copy, full);
  assert.ok(!JSON.stringify(copy).includes('privado'));
});
test('rechaza secciones y tipos extraños antes de aplicar cambios', () => {
  for (const sample of [
    { sessions: {} },
    { navigation: { ...full.navigation, home: 'https://example.org' } },
    { dashboard: { ...full.dashboard, days: [8] } },
    { appearance: { ...full.appearance, theme: 'invalido' } },
    {
      notices: {
        ...full.notices,
        settings: { ...full.notices.settings, quiet: true, end: '22:00' },
      },
    },
    { reads: ['texto'] },
    { history: { [monday]: { ...full.history[monday], credentials: 'abc' } } },
    { reviews: { [today]: { step: 2, priorities: [] } } },
    { plans: { [today]: [{ ...block, minutes: -1 }] } },
    { rules: { ...full.rules, rules: [{ ...rule, action: 'no existe' }] } },
    { tareas: [view, view] },
    { calendario: [{ name: 'Mes', filters: { periodo: 'Mes', tokens: 'abc' } }] },
  ])
    assert.throws(() => validateSettings(sample));
  assert.throws(() =>
    readBackup(
      '{"format":"daily.workspace","version":2,"entries":[],"preferences":{"__proto__":{}}}'
    )
  );
});
test('fusiona por fecha y nombre normalizado, mantiene lo local y pausa solo las reglas importadas', () => {
  const other = { ...rule, id: crypto.randomUUID(), name: 'Local' };
  const local = {
    tareas: [{ name: 'manana', filters: { vista: 'kanban' } }],
    rules: { rules: [other], seen: [], history: [] },
    plans: { [today]: [{ ...block, minutes: 90 }] },
  };
  const source = {
    ...full,
    tareas: [view, { ...view, name: 'Otra' }],
    plans: { ...full.plans, '2026-12-14': [block] },
  };
  const plan = settingsPlan(source, local, today, { tareas: 'add', rules: 'add', plans: 'add' });
  assert.equal(plan.preview.find((x) => x.id === 'plans').expired, 1);
  assert.equal(plan.changes.plans, undefined);
  assert.equal(plan.changes.appearance, undefined);
  assert.deepEqual(plan.changes.tareas, [local.tareas[0], source.tareas[1]]);
  assert.equal(plan.changes.rules.rules[0].enabled, true);
  assert.equal(plan.changes.rules.rules[1].enabled, false);
  assert.deepEqual(plan.changes.rules.seen, full.rules.seen);
  assert.deepEqual(plan.changes.rules.history, full.rules.history);
  const replacement = settingsPlan(source, local, today, { tareas: 'replace', plans: 'replace' });
  assert.deepEqual(replacement.changes.plans, full.plans);
  assert.deepEqual(replacement.changes.tareas, source.tareas);
  assert.deepEqual(validateSettings(replacement.changes), replacement.changes);
});
test('detecta ediciones entre vista previa y confirmación y revierte una escritura incompleta', () => {
  const local = storage();
  const before = snapshot(local, prefix);
  const key = prefix + '.plans.v1';
  local.setItem(key, '{}');
  assert.throws(() => commitSettings(local, before.raw, full), /vista previa/);
  assert.equal(local.getItem('daily.preferences.v1'), null);
  local.setItem('daily.preferences.v1', JSON.stringify(defaultAppearance));
  const current = snapshot(local, prefix);
  const write = local.setItem;
  local.setItem = (k, s) => {
    if (k === prefix + '.dashboard.v1') throw Error('quota');
    write(k, s);
  };
  assert.throws(() => commitSettings(local, current.raw, full), /almacenamiento/);
  assert.equal(local.getItem('daily.preferences.v1'), JSON.stringify(defaultAppearance));
  assert.equal(local.getItem(prefix + '.navigation.v1'), null);
  assert.equal(local.getItem(key), '{}');
});

test('admite menús anteriores y conserva el orden de los accesos sin aceptar modos inválidos', () => {
  const { essential, ...legacy } = full.navigation;
  const migrated = validateSettings({ navigation: legacy });
  assert.deepEqual(
    validateSettings({ navigation: { stars: ['/notas'], closed: ['Gestión'] } }).navigation,
    { ...defaultNavigation(), stars: ['/notas'], closed: ['Gestión'] }
  );
  assert.equal(migrated.navigation.essential, false);
  assert.equal(Object.hasOwn(legacy, 'essential'), false);
  const local = storage();
  local.setItem(prefix + '.navigation.v1', JSON.stringify(legacy));
  assert.deepEqual(exportSettings(local, prefix, today).navigation, full.navigation);
  const custom = { navigation: { ...legacy, essential: true, stars: ['/sprints', '/notas'] } };
  commitSettings(local, snapshot(local, prefix).raw, custom);
  assert.deepEqual(exportSettings(local, prefix, today).navigation, custom.navigation);
  for (const bad of [{ essential: 'false' }, { extra: true }, { stars: ['/notas', '/notas'] }]) {
    assert.throws(() => validateSettings({ navigation: { ...legacy, ...bad } }));
  }
});
