import { defaultAppearance } from './appearance.ts';
import { defaultDashboard } from './today.ts';
import { readPlans } from './dayPlanner.ts';
import { readReviews } from './weeklyReview.ts';
import {
  defaultNavigation,
  defaultNoticeData,
  labels,
  sections,
  validateSettings,
  type SettingsBackup,
  type Section,
} from './settingsBackup.ts';

const suffix: Record<Section, string> = {
  appearance: 'daily.preferences.v1',
  navigation: 'navigation.v1',
  dashboard: 'dashboard.v1',
  notices: 'noticeSettings.v1',
  reads: 'noticeReads.v1',
  plans: 'plans.v1',
  reviews: 'weeklyReview.v1',
  history: 'weeklyHistory.v1',
  tareas: 'views.tareas.v1',
  reuniones: 'views.reuniones.v1',
  calendario: 'views.calendario.v1',
  buscar: 'views.buscar.v1',
  rules: 'automations.v1',
};
type StorageAccess = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Snapshot = Map<Section, { key: string; raw: string | null }>;
export function snapshot(storage: StorageAccess, prefix: string, ids: Section[] = sections) {
  const raw: Snapshot = new Map();
  const data: SettingsBackup = {};
  for (const id of ids) {
    const key = id === 'appearance' ? suffix[id] : prefix + '.' + suffix[id];
    const text = storage.getItem(key);
    raw.set(id, { key, raw: text });
    if (text === null) continue;
    let value;
    try {
      value = JSON.parse(text);
    } catch {
      throw Error('No se pudo leer «' + labels[id] + '» de este navegador.');
    }
    if (id === 'rules' && value?.creating)
      throw Error('Hay una automatización pendiente. Revisa las reglas antes de continuar.');
    Object.assign(data, { [id]: value });
  }
  return { data: validateSettings(data), raw };
}
export function exportSettings(storage: StorageAccess, prefix: string, today: string) {
  const { data } = snapshot(storage, prefix);
  return {
    appearance: defaultAppearance,
    navigation: defaultNavigation(),
    dashboard: defaultDashboard(),
    notices: defaultNoticeData(),
    ...data,
    plans: readPlans(data.plans, today),
    reviews: readReviews(data.reviews, today),
  };
}
export function verifySnapshot(storage: StorageAccess, raw: Snapshot, changes: SettingsBackup) {
  for (const id of sections) {
    if (!changes[id]) continue;
    const row = raw.get(id);
    if (!row || storage.getItem(row.key) !== row.raw)
      throw Error(
        'Cambió «' + labels[id] + '» desde la vista previa. Vuelve a revisar el archivo.'
      );
  }
}
export function commitSettings(storage: StorageAccess, raw: Snapshot, changes: SettingsBackup) {
  validateSettings(changes);
  verifySnapshot(storage, raw, changes);
  const written: Section[] = [];
  try {
    for (const id of sections) {
      if (!changes[id]) continue;
      storage.setItem(raw.get(id)!.key, JSON.stringify(changes[id]));
      written.push(id);
    }
  } catch {
    let incomplete = false;
    for (const id of written.reverse()) {
      const old = raw.get(id)!;
      try {
        if (old.raw === null) storage.removeItem(old.key);
        else storage.setItem(old.key, old.raw);
      } catch {
        incomplete = true;
      }
    }
    throw Error(
      incomplete
        ? 'No se pudo revertir todo. Revisa tus preferencias antes de continuar.'
        : 'No se guardaron los ajustes. Revisa el almacenamiento del navegador.'
    );
  }
}
