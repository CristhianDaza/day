import { active, byDate, pending, type Entry } from './model.ts';
import { weeklyStats, monday } from './planning.ts';
import { dateAfter, shiftTask } from './workflow.ts';
import { validDate } from './dayPlanner.ts';

export const steps = ['Balance', 'Vencidas', 'Equipo', 'Prioridades'] as const;
export type ReviewProgress = { step: number; priorities: string[] };
export type Reviews = Record<string, ReviewProgress>;
export const emptyReview = (): ReviewProgress => ({ step: 0, priorities: [] });

export function readReviews(raw: unknown, today: string): Reviews {
  const result: Reviews = {};
  if (!raw || typeof raw !== 'object') return result;
  const current = monday(today);
  for (const start of [dateAfter(current, -7), current]) {
    const data = (raw as Reviews)[start];
    if (!data || typeof data !== 'object') continue;
    result[start] = {
      step:
        Number.isInteger(data.step) && data.step >= 0 && data.step <= steps.length ? data.step : 0,
      priorities: Array.isArray(data.priorities)
        ? [...new Set(data.priorities.filter((id) => typeof id === 'string' && id))]
        : [],
    };
  }
  return result;
}

export function openTask(item?: Entry): item is Entry {
  return !!item && item.kind === 'Tarea' && active(item) && pending(item);
}
export function weeklyPriorities(ids: string[], index: ReadonlyMap<string, Entry>) {
  return ids.map((id) => index.get(id)).filter(openTask);
}
export function moveOverdue(task: Entry, until: string, today: string) {
  if (
    !openTask(task) ||
    !validDate(task.date) ||
    task.date >= today ||
    !validDate(until) ||
    until < today
  )
    return null;
  return shiftTask(task, until);
}
export function reviewBalance(items: Entry[], start: string, today: string, now: number) {
  const current = weeklyStats(items, start, today, '', now);
  const previous = weeklyStats(items, dateAfter(start, -7), today, '', now);
  const remaining = current.due.filter(pending);
  const metrics = [
    {
      label: 'Tareas completadas',
      value: current.completed.length,
      previous: previous.completed.length,
    },
    { label: 'Reuniones realizadas', value: current.held.length, previous: previous.held.length },
    { label: 'Con vencimiento', value: current.due.length, previous: previous.due.length },
    {
      label: 'Aún pendientes',
      value: remaining.length,
      previous: previous.due.filter(pending).length,
    },
  ];
  return { current, previous, remaining, metrics };
}
export function reviewTeam(items: Entry[], today: string) {
  const linked = new Set(
    items
      .filter((x) => x.kind === 'Tarea' && x.meetingId && x.agreementId)
      .map((x) => JSON.stringify([x.meetingId, x.agreementId]))
  );
  const agreements = items
    .filter((x) => active(x) && x.kind === 'Reunión' && x.meetingState !== 'Cancelada')
    .flatMap((meeting) =>
      (meeting.agreements ?? [])
        .filter((a) => !a.done && !linked.has(JSON.stringify([meeting.id, a.id])))
        .map((a) => ({ meeting, agreement: a }))
    );
  const followUps = items
    .filter((x) => active(x) && x.kind === 'Persona')
    .flatMap((person) => {
      const dates = [
        person.followUp,
        ...(person.growth ?? []).filter((g) => Number(g.progress) < 100).map((g) => g.target),
      ]
        .filter((date): date is string => !!date && date <= today)
        .sort();
      return dates.length ? [{ person, date: dates[0] }] : [];
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  return { agreements, followUps };
}
export function priorityChoices(items: Entry[], target: string) {
  const end = dateAfter(target, 6);
  return items.filter(openTask).sort((a, b) => {
    const rank = (x: Entry) =>
      x.date >= target && x.date <= end ? 0 : x.date && x.date < target ? 1 : 2;
    return rank(a) - rank(b) || byDate(a, b);
  });
}
export const shortDate = (date: string) =>
  new Date(date + 'T12:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
