export type TimeRange = { start: string; end: string };
export type Schedule = TimeRange & { days: number[]; breaks: TimeRange[] };
export const weekdays = [
  { id: 1, name: 'Lunes' },
  { id: 2, name: 'Martes' },
  { id: 3, name: 'Miércoles' },
  { id: 4, name: 'Jueves' },
  { id: 5, name: 'Viernes' },
  { id: 6, name: 'Sábado' },
  { id: 0, name: 'Domingo' },
];
export const defaultSchedule = (): Schedule => ({
  start: '08:00',
  end: '17:00',
  days: [1, 2, 3, 4, 5],
  breaks: [],
});
export function copySchedule({ start, end, days, breaks }: Schedule): Schedule {
  return { start, end, days: [...days], breaks: breaks.map((b) => ({ ...b })) };
}
const time = /^([01]\d|2[0-3]):[0-5]\d$/;
function validRange(range: Partial<TimeRange> | null): range is TimeRange {
  return (
    typeof range?.start === 'string' &&
    typeof range.end === 'string' &&
    time.test(range.start) &&
    time.test(range.end) &&
    range.start < range.end
  );
}
export function scheduleError(schedule: Schedule) {
  if (!schedule.days.length) return 'Selecciona al menos un día laborable.';
  if (!validRange(schedule)) return 'La hora de fin debe ser posterior al inicio.';
  for (const [i, pause] of schedule.breaks.entries()) {
    if (!validRange(pause)) return 'Revisa las horas del descanso ' + (i + 1) + '.';
    if (pause.start < schedule.start || pause.end > schedule.end)
      return 'Los descansos deben estar dentro de la jornada.';
    if (schedule.breaks.slice(0, i).some((b) => b.start < pause.end && b.end > pause.start))
      return 'Los descansos se superponen. Ajusta sus horas.';
  }
  return '';
}
export function readSchedule(input: Partial<Schedule>): Schedule {
  const result = defaultSchedule();
  if (validRange(input)) {
    result.start = input.start;
    result.end = input.end;
  }
  if (Array.isArray(input.days)) {
    const days = weekdays.filter((d) => input.days!.includes(d.id)).map((d) => d.id);
    if (days.length) result.days = days;
  }
  if (Array.isArray(input.breaks) && input.breaks.every(validRange)) {
    result.breaks = input.breaks.map(({ start, end }) => ({ start, end }));
    if (scheduleError(result)) result.breaks = [];
  }
  return result;
}

export type Availability = { schedule: Schedule; absences: TimeRange[] };

const calendarDate = (value: string) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;

export function availabilityError(value: Availability) {
  const hours = value?.schedule;
  if (
    !Array.isArray(hours?.days) ||
    hours.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6) ||
    new Set(hours.days).size !== hours.days.length ||
    !Array.isArray(hours.breaks) ||
    !Array.isArray(value.absences)
  )
    return 'Revisa la disponibilidad del integrante.';
  const problem = scheduleError(hours);
  if (problem) return problem;
  return absenceError(value.absences);
}
export function absenceError(absences: TimeRange[]) {
  const ranges = [...absences];
  if (
    ranges.some(
      (range) =>
        !range || !calendarDate(range.start) || !calendarDate(range.end) || range.end < range.start
    )
  )
    return 'Completa las fechas de ausencia en orden.';
  ranges.sort((a, b) => a.start.localeCompare(b.start));
  if (ranges.some((range, i) => i > 0 && ranges[i - 1].end >= range.start))
    return 'Hay ausencias que se superponen. Revisa las fechas.';
  return '';
}
export function absenceOn(availability: Availability | undefined, date: string) {
  return availability?.absences.find((range) => range.start <= date && date <= range.end);
}
