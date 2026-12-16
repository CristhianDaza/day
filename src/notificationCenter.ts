import { active, day, isBlocked, pending, type Entry } from './model.ts';
import { actions, type RuleEvent } from './automations.ts';

export const noticeTypes = {
  reminder: 'Recordatorios',
  deadline: 'Vencimientos',
  blocked: 'Bloqueos',
  follow: 'Seguimientos',
  meeting: 'Reuniones por cerrar',
  plan: 'Plan del día',
  focus: 'Enfoque',
  automation: 'Automatizaciones',
  completed: 'Finalizaciones',
};
export type NoticeType = keyof typeof noticeTypes;
export type Notice = {
  id: string;
  type: NoticeType;
  title: string;
  detail: string;
  label: string;
  at: number;
  target: { record: string } | { path: string };
  activity?: boolean;
  urgent?: boolean;
};
interface Sources {
  items: Entry[];
  index: Map<string, Entry>;
  now: number;
  events: RuleEvent[];
  rules: Map<string, string>;
  plan: { from: number; taskId: string; task?: Entry; completed?: boolean; issue: string }[];
  automationError: boolean;
  finishedSession?: string;
}
const midnight = (date: string) => new Date(date + 'T00:00').getTime();
const dateLabel = (date: string) => date.split('-').reverse().join('/');
const timeLabel = (stamp: number) => new Date(stamp).toTimeString().slice(0, 5);

export function buildNotices(source: Sources) {
  const { now, index, items } = source;
  const today = day(0, now);
  const weekStart = midnight(day(-6, now));
  const tomorrow = midnight(day(1, now));
  const notices: Notice[] = [];
  const automatedFinishes = new Set<string>();
  for (const event of source.events) {
    const task = index.get(event.recordId);
    if (!task || !active(task) || task.kind !== 'Tarea') continue;
    if (event.action === 'finish' && event.at === task.completedAt) automatedFinishes.add(task.id);
    notices.push({
      id: ['automation', event.ruleId, task.id, event.at, event.action].join(':'),
      type: 'automation',
      label: 'Regla aplicada',
      title: task.title,
      detail: [source.rules.get(event.ruleId), actions[event.action]].filter(Boolean).join(' · '),
      target: { record: task.id },
      at: event.at,
      activity: true,
    });
  }
  for (const item of items) {
    if (!active(item)) continue;
    const { id, title, date } = item;
    const target = { record: id };
    if (item.kind === 'Persona') {
      if (item.followUp && item.followUp <= today)
        notices.push({
          id: 'follow:' + id + ':' + item.followUp,
          type: 'follow',
          label: 'Seguimiento pendiente',
          title,
          at: midnight(item.followUp),
          detail: 'Revisar el perfil y acordar la próxima fecha',
          target: { path: '/equipo/' + id },
        });
      for (const goal of item.growth ?? []) {
        if (Number(goal.progress) >= 100 || !goal.target || goal.target > today) continue;
        notices.push({
          id: ['goal', id, goal.id, goal.target].join(':'),
          type: 'follow',
          label: 'Objetivo por revisar',
          title,
          detail: 'Plan de crecimiento · ' + goal.progress + ' %',
          at: midnight(goal.target),
          target: { path: '/equipo/' + id },
        });
      }
      continue;
    }
    if (item.kind !== 'Tarea' && item.kind !== 'Reunión') continue;
    if (
      item.done &&
      item.completedAt &&
      item.completedAt >= weekStart &&
      item.completedAt < tomorrow &&
      !automatedFinishes.has(id)
    ) {
      notices.push({
        id: 'completed:' + id + ':' + item.completedAt,
        type: 'completed',
        label: item.kind === 'Tarea' ? 'Tarea completada' : 'Reunión finalizada',
        title,
        detail: '',
        target,
        at: item.completedAt,
        activity: true,
      });
    }
    if (!pending(item)) continue;
    if (item.kind === 'Reunión') {
      const follow = item.meetingState === 'Pendiente de seguimiento';
      if (date && (date < today || follow))
        notices.push({
          id: ['meeting', id, date, follow].join(':'),
          type: 'meeting',
          label: follow ? 'Seguimiento de reunión' : 'Reunión por cerrar',
          title,
          detail: 'Revisar el estado y los acuerdos',
          target,
          at: midnight(date),
        });
      continue;
    }
    const reminder = Date.parse(item.reminder ?? '');
    if (reminder <= now)
      notices.push({
        id: 'reminder:' + id + ':' + reminder,
        type: 'reminder',
        label: 'Recordatorio',
        title,
        detail: 'Aviso programado para las ' + timeLabel(reminder),
        at: reminder,
        target,
        urgent: true,
      });
    if (date && date <= today) {
      const late = date < today;
      notices.push({
        id: ['deadline', id, date, late ? 'late' : 'today'].join(':'),
        type: 'deadline',
        label: late ? 'Tarea vencida' : 'Vence hoy',
        title,
        detail: 'Prioridad ' + item.priority.toLowerCase(),
        target,
        at: midnight(date),
        urgent: late,
      });
    }
    if (isBlocked(item, index)) {
      const dependency =
        item.dependency && !index.get(item.dependency)?.done ? item.dependency : '';
      // History is newest first. Keep the start of this blocking period across unrelated edits.
      const transition =
        item.taskState === 'Bloqueada'
          ? item.history?.find((h, i, history) => h.blocked && !history[i + 1]?.blocked)
          : undefined;
      notices.push({
        id: [
          'blocked',
          id,
          dependency,
          item.taskState === 'Bloqueada' ? (transition?.at ?? 'manual') : '',
        ].join(':'),
        type: 'blocked',
        label: 'Tarea bloqueada',
        title,
        detail: dependency
          ? 'Espera a ' + (index.get(dependency)?.title || 'otra tarea')
          : item.blocker || 'Revisar el motivo del bloqueo',
        target,
        at: transition?.at ?? item.updated,
        urgent: true,
      });
    }
  }
  for (const block of source.plan) {
    if (!block.issue || block.completed) continue;
    notices.push({
      id: ['plan', block.taskId, block.from].join(':'),
      type: 'plan',
      label: 'Revisar bloque',
      title: block.task && active(block.task) ? block.task.title : 'Bloque de trabajo',
      detail: timeLabel(block.from) + ' · ' + block.issue,
      at: block.from,
      urgent: true,
      target: { path: '/planificar?fecha=' + today },
    });
  }
  if (source.automationError)
    notices.push({
      id: 'automation-error:' + today,
      type: 'automation',
      title: 'Revisa las reglas automáticas',
      label: 'Error de automatización',
      detail: 'Abre Automatizaciones para revisar el problema y reintentar.',
      at: midnight(today),
      urgent: true,
      target: { path: '/automatizaciones' },
    });
  if (source.finishedSession)
    notices.push({
      id: 'focus:' + source.finishedSession,
      type: 'focus',
      label: 'Tiempo cumplido',
      title: 'Temporizador finalizado',
      detail: 'Vuelve al temporizador para cerrar la sesión.',
      at: now,
      target: { path: '/enfoque' },
      urgent: true,
    });
  return notices.sort(
    (a, b) =>
      Number(!!a.activity) - Number(!!b.activity) ||
      Number(!!b.urgent) - Number(!!a.urgent) ||
      b.at - a.at ||
      a.id.localeCompare(b.id)
  );
}
export function noticeDate(row: Notice, today: string) {
  const date = day(0, row.at);
  const label = date === today ? 'Hoy' : dateLabel(date);
  return row.activity ? label + ' · ' + timeLabel(row.at) : label;
}
