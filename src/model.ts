export const kinds = ['Tarea', 'Proyecto', 'Persona', 'Reunión', 'Nota'] as const;
export type Kind = (typeof kinds)[number];
export function entry(kind: Kind, title = '', date = '', project = '', person = '', details = '') {
  return {
    id: crypto.randomUUID(),
    kind,
    title,
    date,
    project,
    person,
    details,
    done: false,
    priority: 'Media',
    time: '',
    updated: Date.now(),
  };
}
export type Entry = ReturnType<typeof entry>;
export function day(offset = 0) {
  const now = new Date();
  now.setDate(now.getDate() + offset);
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}
export function agenda(items: Entry[], today: string) {
  return items
    .filter(
      (x) => !x.done && (x.kind === 'Tarea' || x.kind === 'Reunión') && x.date && x.date <= today
    )
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}
export function seed() {
  const a = entry('Proyecto', 'Portal de clientes'),
    b = entry('Proyecto', 'Plataforma de pagos');
  const p = entry('Persona', 'Laura Gómez', '', '', '', 'Frontend · Vue'),
    q = entry('Persona', 'Andrés Ruiz', '', '', '', 'Backend · Node.js');
  return [
    a,
    b,
    p,
    q,
    {
      ...entry('Tarea', 'Revisar la propuesta de arquitectura', day(-1), a.id, p.id),
      priority: 'Alta',
    },
    entry('Tarea', 'Preparar el plan del sprint', day(), a.id),
    entry('Tarea', 'Validar el flujo de reintentos', day(), b.id, q.id),
    { ...entry('Tarea', 'Compartir acuerdos del equipo', day()), done: true },
    entry('Tarea', 'Revisar métricas de rendimiento', day(1), a.id),
    { ...entry('Reunión', 'Daily del equipo', day(), a.id), time: '09:00' },
    {
      ...entry(
        'Reunión',
        '1:1 con Laura',
        day(),
        '',
        p.id,
        '¿Qué te está bloqueando?\n¿En qué puedo ayudarte?'
      ),
      time: '11:30',
    },
    { ...entry('Reunión', 'Refinamiento técnico', day(), b.id), time: '15:00' },
    entry(
      'Nota',
      'Decisiones de arquitectura',
      '',
      a.id,
      '',
      'Registrar el contexto, las alternativas y la decisión.'
    ),
    entry(
      'Nota',
      'Ideas para la retrospectiva',
      '',
      '',
      '',
      '¿Qué podemos simplificar en el próximo sprint?'
    ),
  ];
}
