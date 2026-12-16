import { accents, defaultAppearance } from './appearance.ts';
import { actions, validRule, type Rule, type RuleEvent } from './automations.ts';
import { validId } from './backup.ts';
import { readPlans, validDate, type Plans } from './dayPlanner.ts';
import { normalize } from './model.ts';
import { defaultNavigation, isSection } from './navigation.ts';
import { defaultNotices, readNoticeSettings } from './noticePreferences.ts';
import { monday } from './planning.ts';
import { readViews, type SavedView } from './savedViews.ts';
import { defaultDashboard, readDashboard } from './today.ts';
import { parseHistory, type History } from './trends.ts';
import { readReviews, type Reviews } from './weeklyReview.ts';

export const labels = {
  appearance: 'Perfil y apariencia',
  navigation: 'Inicio, menú y barra móvil',
  dashboard: 'Hoy, jornada y descansos',
  notices: 'Avisos, silencio y aplazamientos',
  reads: 'Lectura de notificaciones',
  plans: 'Planes diarios',
  reviews: 'Revisión y prioridades semanales',
  history: 'Historial de cierres y tendencias',
  tareas: 'Vistas de tareas',
  reuniones: 'Vistas de reuniones',
  calendario: 'Vistas de calendario',
  buscar: 'Búsquedas guardadas',
  rules: 'Automatizaciones e historial',
};
export type Section = keyof typeof labels;
export const sections = Object.keys(labels) as Section[];
export { defaultNavigation };
export const defaultNoticeData = () => ({
  settings: defaultNotices(),
  delays: {} as Record<string, number>,
  dismissed: '',
});
type Rules = { rules: Rule[]; seen: string[]; history: RuleEvent[] };
export type SettingsBackup = Partial<{
  appearance: typeof defaultAppearance;
  navigation: ReturnType<typeof defaultNavigation>;
  dashboard: ReturnType<typeof defaultDashboard>;
  notices: ReturnType<typeof defaultNoticeData>;
  reads: string[];
  plans: Plans;
  reviews: Reviews;
  history: History;
  tareas: SavedView[];
  reuniones: SavedView[];
  calendario: SavedView[];
  buscar: SavedView[];
  rules: Rules;
}>;

function object(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === 'object' && !Array.isArray(x);
}
function exact(x: unknown, fields: string[]) {
  return (
    object(x) && Object.keys(x).length === fields.length && fields.every((k) => Object.hasOwn(x, k))
  );
}
export function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((v, i) => equal(v, b[i]));
  return (
    object(a) &&
    object(b) &&
    exact(b, Object.keys(a)) &&
    Object.keys(a).every((k) => equal(a[k], b[k]))
  );
}
function uniqueStrings(values: unknown, valid: (s: string) => boolean) {
  return (
    Array.isArray(values) &&
    values.every((s) => typeof s === 'string' && valid(s)) &&
    new Set(values).size === values.length
  );
}
const noticeId = (s: string) => s.includes(':') && s.length <= 1000;
function validRules(value: Rules) {
  if (
    !exact(value, ['rules', 'seen', 'history']) ||
    !Array.isArray(value.rules) ||
    !Array.isArray(value.history)
  )
    return false;
  const ids = new Set(value.rules.map((r) => r.id));
  return (
    ids.size === value.rules.length &&
    value.rules.every(
      (r) =>
        validRule(r) &&
        exact(r, [
          'id',
          'name',
          'enabled',
          'trigger',
          'action',
          'project',
          'person',
          'time',
          'frequency',
          'weekday',
          'title',
        ]) &&
        (!r.person || validId(r.person)) &&
        (!r.project || validId(r.project))
    ) &&
    uniqueStrings(value.seen, (s) => ids.has(s.split(':')[0]) && noticeId(s)) &&
    value.history.length <= 40 &&
    value.history.every(
      (e) =>
        exact(e, ['ruleId', 'recordId', 'action', 'at']) &&
        ids.has(e.ruleId) &&
        validId(e.recordId) &&
        typeof e.action === 'string' &&
        Object.hasOwn(actions, e.action) &&
        Number.isSafeInteger(e.at) &&
        e.at > 0
    )
  );
}
function validSection(id: Section, data: SettingsBackup) {
  switch (id) {
    case 'appearance': {
      const x = data.appearance!;
      return (
        exact(x, Object.keys(defaultAppearance)) &&
        typeof x.name === 'string' &&
        x.name.length <= 50 &&
        ['dark', 'light', 'system'].includes(x.theme) &&
        typeof x.accent === 'string' &&
        Object.hasOwn(accents, x.accent) &&
        typeof x.compact === 'boolean' &&
        typeof x.collapsed === 'boolean'
      );
    }
    case 'navigation': {
      const x = data.navigation!;
      return (
        exact(x, Object.keys(defaultNavigation())) &&
        typeof x.essential === 'boolean' &&
        isSection(x.home) &&
        uniqueStrings(x.stars, isSection) &&
        uniqueStrings(x.dock, isSection) &&
        x.dock.length === 4 &&
        uniqueStrings(x.closed, (s) => s.length <= 80)
      );
    }
    case 'dashboard': {
      const parsed = readDashboard(data.dashboard);
      const days = data.dashboard!.days;
      return (
        Array.isArray(days) &&
        new Set(days).size === parsed.days.length &&
        days.length === parsed.days.length &&
        days.every((d) => parsed.days.includes(d)) &&
        equal(data.dashboard, { ...parsed, days })
      );
    }
    case 'notices': {
      const x = data.notices!;
      return (
        exact(x, ['settings', 'delays', 'dismissed']) &&
        equal(x.settings, readNoticeSettings(x.settings)) &&
        (x.dismissed === '' || validDate(x.dismissed)) &&
        object(x.delays) &&
        Object.entries(x.delays).every(
          ([key, stamp]) =>
            noticeId(key) && Number.isSafeInteger(stamp) && stamp > 0 && stamp < 8640000000000000
        )
      );
    }
    case 'reads':
      return uniqueStrings(data.reads, noticeId);
    case 'plans':
      return (
        equal(data.plans, readPlans(data.plans, '')) &&
        Object.values(data.plans!).every((blocks) => blocks.every((b) => validId(b.taskId)))
      );
    case 'reviews':
      return (
        object(data.reviews) &&
        Object.entries(data.reviews).every(
          ([date, review]) =>
            validDate(date) &&
            monday(date) === date &&
            equal(review, readReviews({ [date]: review }, date)[date]) &&
            review.priorities.every(validId)
        )
      );
    case 'history':
      return Object.values(parseHistory(data.history)).every(
        (c) =>
          exact(c, ['start', 'at', 'projects']) &&
          c.projects.every(
            (row) =>
              exact(row, ['project', 'counts', 'priorities']) &&
              (!row.project || validId(row.project)) &&
              row.priorities.every(validId) &&
              exact(row.counts, [
                'completed',
                'due',
                'remaining',
                'late',
                'held',
                'blocked',
                'tracked',
                'estimated',
                'unknown',
              ])
          )
      );
    case 'rules':
      return validRules(data.rules!);
    default:
      return equal(data[id], readViews(id, data[id]));
  }
}

export function validateSettings(raw: unknown): SettingsBackup {
  if (!object(raw) || Object.keys(raw).some((k) => !Object.hasOwn(labels, k)))
    throw Error('Sección de preferencias desconocida.');
  let input = raw;
  // Older devices may still have just the sidebar, or the sidebar and the mobile dock.
  const nav = raw.navigation;
  if (
    object(nav) &&
    (exact(nav, ['stars', 'closed']) || exact(nav, ['stars', 'closed', 'home', 'dock']))
  ) {
    input = { ...raw, navigation: { ...defaultNavigation(), ...nav } };
  }
  for (const id of sections) {
    if (!Object.hasOwn(input, id)) continue;
    try {
      if (validSection(id, input as SettingsBackup)) continue;
    } catch {}
    throw Error('Datos inválidos en «' + labels[id] + '».');
  }
  return input as SettingsBackup;
}

export type Decision = 'skip' | 'add' | 'replace';
export type Decisions = Partial<Record<Section, Decision>>;
type Row = { key: string; label: string; value: unknown };
function rows(id: Section, data: SettingsBackup, today: string): Row[] {
  const value = data[id];
  if (!value) return [];
  switch (id) {
    case 'tareas':
    case 'reuniones':
    case 'buscar':
    case 'calendario':
      return data[id]!.map((view) => ({
        key: normalize(view.name),
        label: view.name,
        value: view,
      }));
    case 'plans':
    case 'history':
    case 'reviews': {
      const entries =
        id === 'reviews'
          ? readReviews(value, today)
          : id === 'plans'
            ? readPlans(value, today)
            : data.history!;
      return Object.entries(entries).map(([date, item]) => ({
        key: date,
        label: date,
        value: item,
      }));
    }
    case 'rules':
      return data.rules!.rules.map((rule) => ({
        key: rule.id,
        label: rule.name,
        value: {
          rule,
          seen: data.rules!.seen.filter((k) => k.startsWith(rule.id + ':')),
          history: data.rules!.history.filter((e) => e.ruleId === rule.id),
        },
      }));
    case 'reads':
      return data.reads!.map((key) => ({ key, label: '', value: key }));
    default:
      return [{ key: id, label: labels[id], value }];
  }
}

function mergeRules(local: Rules | undefined, source: Rules, changed: Row[]): Rules {
  const incoming = new Set(changed.map((x) => x.key));
  const rules = (local?.rules ?? []).filter((r) => !incoming.has(r.id));
  for (const rule of source.rules)
    if (incoming.has(rule.id)) rules.push({ ...rule, enabled: false });
  const seen = [
    ...new Set([
      ...(local?.seen ?? []),
      ...source.seen.filter((s) => incoming.has(s.split(':')[0])),
    ]),
  ];
  const history = [
    ...(local?.history ?? []),
    ...source.history.filter((e) => incoming.has(e.ruleId)),
  ]
    .sort((a, b) => b.at - a.at)
    .filter((e, i, all) => all.findIndex((other) => equal(e, other)) === i)
    .slice(0, 40);
  return { rules, seen, history };
}
export function settingsPlan(
  source: SettingsBackup,
  local: SettingsBackup,
  today: string,
  decisions: Decisions
) {
  const changes: SettingsBackup = {};
  const preview = sections
    .filter((id) => source[id] !== undefined)
    .map((id) => {
      const existing = rows(id, local, today);
      const byKey = new Map(existing.map((r) => [r.key, r]));
      const incoming = rows(id, source, today);
      const added = incoming.filter((r) => !byKey.has(r.key));
      const conflicts = incoming.filter(
        (r) => byKey.has(r.key) && !equal(r.value, byKey.get(r.key)?.value)
      );
      const decision = decisions[id] ?? 'skip';
      const writes =
        decision === 'skip' ? [] : decision === 'add' ? added : [...added, ...conflicts];
      if (writes.length) {
        for (const row of writes) byKey.set(row.key, row);
        const merged = [...byKey.values()];
        switch (id) {
          case 'rules':
            changes.rules = mergeRules(local.rules, source.rules!, writes);
            break;
          case 'reads':
            changes.reads = [...byKey.keys()];
            break;
          case 'tareas':
          case 'reuniones':
          case 'buscar':
          case 'calendario':
            changes[id] = merged.map((r) => r.value as SavedView);
            break;
          case 'plans':
          case 'history':
          case 'reviews':
            Object.assign(changes, {
              [id]: Object.fromEntries(merged.map((r) => [r.key, r.value])),
            });
            break;
          default:
            Object.assign(changes, { [id]: source[id] });
        }
      }
      const expired =
        id === 'plans' || id === 'reviews' ? Object.keys(source[id]!).length - incoming.length : 0;
      return {
        id,
        label: labels[id],
        added: added.length,
        conflicts: conflicts.map((r) => r.label),
        same: incoming.length - added.length - conflicts.length,
        expired,
      };
    });
  return { changes, preview };
}
