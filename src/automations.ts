import {
  active,
  day,
  entry,
  isBlocked,
  pending,
  setTaskState,
  taskState,
  type Entry,
} from './model.ts';
import { teamTasks } from './productivity.ts';
import { clock } from './dayPlanner.ts';

export const triggers = {
  today: 'La tarea vence hoy',
  tomorrow: 'La tarea vence mañana',
  late: 'La tarea está vencida',
  blocked: 'La tarea está bloqueada',
  steps: 'Todas las subtareas están listas',
  follow: 'Llega un seguimiento de equipo',
  schedule: 'Llega una hora programada',
};
export const actions = {
  priority: 'Subir la prioridad a Alta',
  reminder: 'Añadir un recordatorio',
  favorite: 'Marcar como favorita',
  assign: 'Asignar si falta responsable',
  start: 'Pasar a En progreso',
  review: 'Pasar a En revisión',
  finish: 'Completar la tarea',
  create: 'Crear una tarea',
};
export type Trigger = keyof typeof triggers;
export type Action = keyof typeof actions;
export interface RuleEvent {
  ruleId: string;
  recordId: string;
  action: Action;
  at: number;
}
export interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  trigger: Trigger;
  action: Action;
  project: string;
  person: string;
  time: string;
  frequency: 'Diaria' | 'Laborable' | 'Semanal';
  weekday: number;
  title: string;
}
export function newRule(trigger: Trigger = 'late'): Rule {
  return {
    id: crypto.randomUUID(),
    name: '',
    enabled: false,
    trigger,
    action: choices(trigger)[0],
    project: '',
    person: '',
    time: '09:00',
    frequency: 'Laborable',
    weekday: 1,
    title: '',
  };
}
export function choices(trigger: Trigger): Action[] {
  if (trigger === 'follow' || trigger === 'schedule') return ['create'];
  const basic: Action[] = ['priority', 'reminder', 'favorite', 'assign'];
  if (trigger === 'blocked') return basic;
  if (trigger === 'steps') return ['review', 'finish', ...basic];
  return [...basic, 'start', 'review'];
}
export function validRule(rule: Rule) {
  return (
    !!rule &&
    typeof rule.id === 'string' &&
    /^[a-f0-9-]{36}$/.test(rule.id) &&
    typeof rule.name === 'string' &&
    !!rule.name.trim() &&
    rule.name.length <= 80 &&
    typeof rule.enabled === 'boolean' &&
    Object.hasOwn(triggers, rule.trigger) &&
    choices(rule.trigger).includes(rule.action) &&
    typeof rule.project === 'string' &&
    typeof rule.person === 'string' &&
    (rule.action !== 'assign' || !!rule.person) &&
    typeof rule.title === 'string' &&
    rule.title.length <= 150 &&
    (rule.trigger !== 'schedule' || !!rule.title.trim()) &&
    ['Diaria', 'Laborable', 'Semanal'].includes(rule.frequency) &&
    Number.isInteger(rule.weekday) &&
    rule.weekday >= 0 &&
    rule.weekday <= 6 &&
    typeof rule.time === 'string' &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(rule.time)
  );
}
export function missingTarget(rule: Rule, index: Map<string, Entry>) {
  const project = index.get(rule.project);
  const person = index.get(rule.person);
  if (rule.project && (!project || project.kind !== 'Proyecto' || !active(project)))
    return 'El proyecto ya no está disponible.';
  if (rule.person && (!person || person.kind !== 'Persona' || !active(person)))
    return 'La persona ya no está disponible.';
  return '';
}
export interface Change {
  key: string;
  record: Entry;
  create: boolean;
}
export interface Context {
  now: number;
  workdays: number[];
  items: Entry[];
  index: Map<string, Entry>;
}
function matches(trigger: Trigger, task: Entry, ctx: Context) {
  const today = day(0, ctx.now);
  switch (trigger) {
    case 'today':
      return task.date === today;
    case 'tomorrow':
      return task.date === day(1, ctx.now);
    case 'late':
      return !!task.date && task.date < today;
    case 'blocked':
      return isBlocked(task, ctx.index);
    case 'steps':
      return !!task.steps?.length && task.steps.every((step) => step.done);
    default:
      return false;
  }
}
function modify(task: Entry, rule: Rule, ctx: Context): Entry | undefined {
  switch (rule.action) {
    case 'priority':
      return task.priority !== 'Alta' ? { ...task, priority: 'Alta' } : undefined;
    case 'favorite':
      return task.favorite ? undefined : { ...task, favorite: true };
    case 'assign':
      return task.person ? undefined : { ...task, person: rule.person };
    case 'reminder':
      return task.reminder ? undefined : { ...task, reminder: day(0, ctx.now) + 'T' + rule.time };
    case 'start':
    case 'review':
    case 'finish': {
      if (isBlocked(task, ctx.index) || (task.start && task.start > day(0, ctx.now))) return;
      const state = taskState(task);
      if (rule.action === 'finish') return setTaskState(task, 'Completada', ctx.now);
      if (state === 'En revisión' || (rule.action === 'start' && state !== 'Por hacer')) return;
      return setTaskState(task, rule.action === 'start' ? 'En progreso' : 'En revisión', ctx.now);
    }
  }
}

export function preview(rule: Rule, ctx: Context, seen: ReadonlySet<string>): Change[] {
  if (!validRule(rule) || missingTarget(rule, ctx.index)) return [];
  const today = day(0, ctx.now);
  const changes: Change[] = [];
  function create(date: string, person: string, title: string) {
    const key = [rule.id, rule.trigger, date, rule.trigger === 'follow' ? person : ''].join(':');
    if (seen.has(key)) return;
    const record: Entry = entry('Tarea', title.slice(0, 150), today, rule.project, person);
    if (rule.trigger === 'follow') record.excludeDaily = true;
    changes.push({ key, record, create: true });
  }
  if (rule.trigger === 'schedule') {
    const weekday = new Date(ctx.now).getDay();
    if (
      clock(ctx.now) >= rule.time &&
      (rule.frequency === 'Diaria' ||
        (rule.frequency === 'Semanal' ? weekday === rule.weekday : ctx.workdays.includes(weekday)))
    )
      create(today, rule.person, rule.title);
  } else if (rule.trigger === 'follow') {
    for (const p of ctx.items) {
      if (
        p.kind !== 'Persona' ||
        !active(p) ||
        !p.followUp ||
        p.followUp > today ||
        (rule.person && rule.person !== p.id)
      )
        continue;
      create(p.followUp, p.id, 'Seguimiento con ' + p.title);
    }
  } else {
    for (const task of teamTasks(ctx.items, rule.project)) {
      if (!pending(task) || !matches(rule.trigger, task, ctx)) continue;
      const key = [rule.id, rule.trigger, rule.action, task.id, task.date].join(':');
      if (seen.has(key)) continue;
      const record = modify(task, rule, ctx);
      if (record) changes.push({ key, record, create: false });
    }
  }
  return changes;
}
