import { draftKey } from './services/records';
const key = (date: string) => draftKey + '.jornada.' + date;
export const newRoutine = () => ({
  priorities: [] as string[],
  opened: false,
  closed: false,
  achievement: '',
  reflection: '',
});
export function readRoutine(date: string) {
  const raw = JSON.parse(sessionStorage.getItem(key(date)) ?? 'null');
  const routine = newRoutine();
  if (!raw) return routine;
  routine.opened = raw.opened === true;
  routine.closed = raw.closed === true;
  routine.priorities = Array.isArray(raw.priorities)
    ? Array.from(
        new Set<string>(raw.priorities.filter((id: unknown) => typeof id === 'string'))
      ).slice(0, 3)
    : [];
  routine.achievement = typeof raw.achievement === 'string' ? raw.achievement : '';
  routine.reflection = typeof raw.reflection === 'string' ? raw.reflection : '';
  return routine;
}
export function saveRoutine(date: string, value: ReturnType<typeof newRoutine>) {
  sessionStorage.setItem(key(date), JSON.stringify(value));
}
