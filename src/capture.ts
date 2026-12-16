import { active, entry, normalize, type Entry } from './model.ts';
import { validDate } from './dayPlanner.ts';
import { dateAfter } from './workflow.ts';

export interface CaptureDraft {
  kind: 'Tarea' | 'Reunión';
  title: string;
  date: string;
  time: string;
  priority: 'Alta' | 'Media' | 'Baja';
  person: string;
  project: string;
}
const weekdays = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const pad = (n: number) => String(n).padStart(2, '0');

function parseDate(raw: string, today: string) {
  const value = normalize(raw)
    .replace(/^para\s+/, '')
    .replace(/^el\s+/, '')
    .replace(/^proximo\s+/, '');
  if (value === 'hoy') return today;
  if (value === 'manana') return dateAfter(today, 1);
  if (value === 'pasado manana') return dateAfter(today, 2);
  if (value.startsWith('en ')) return dateAfter(today, Number(value.split(' ')[1]));
  const weekday = weekdays.indexOf(value);
  if (weekday !== -1) {
    const current = new Date(today + 'T12:00').getDay();
    return dateAfter(today, (weekday - current + 7) % 7 || 7);
  }
  if (value.includes('/')) {
    const [d, m, year] = value.split('/').map(Number);
    const suffix = '-' + pad(m) + '-' + pad(d);
    let y = year ?? Number(today.slice(0, 4));
    if (year === undefined && y + suffix < today) y++;
    return validDate(y + suffix) ? y + suffix : '';
  }
  return validDate(value) ? value : '';
}

function parseTime(raw: string) {
  const match = normalize(raw).match(/(\d{1,2})(?::(\d{2}))?\s*(.*)/);
  if (!match) return '';
  let h = Number(match[1]);
  const minutes = Number(match[2] || 0);
  const period = match[3];
  if (h > 23 || minutes > 59) return '';
  if (period) {
    if (h < 1 || h > 12) return '';
    h = (h % 12) + (/^p|tarde|noche/.test(period) ? 12 : 0);
  }
  return pad(h) + ':' + pad(minutes);
}

const dates =
  /(?<![\p{L}\d_/-])(?:para )?(?:pasado ma[ñn]ana|ma[ñn]ana|hoy|en \d{1,3} d[ií]as?|(?:el )?(?:pr[oó]ximo )?(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)|(?:el )?(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{4})?))(?![\p{L}\d_/-])/giu;
const times =
  /(?<![\p{L}\d_:/.+-])(?:a las? \d{1,2}(?::\d{2})?|\d{1,2}:\d{2}|\d{1,2}(?=\s*(?:[ap]\.?\s*m|de la (?:mañana|tarde|noche))))(?:\s*(?:[ap]\.?\s*m\.?|de la (?:mañana|tarde|noche)))?(?![\p{L}\d_:])/giu;
const priorities = /\bprioridad\s+(alta|media|baja)\b/gi;
const mentions = /(?<!\S)(?:(?:con|para|en|de) )?([@#])(?:"([^"]+)"|([\p{L}\p{M}\d_-]+))/giu;

// Consume only a unique match. Protected spans keep names out of date and time parsing.
export function parseCapture(source: string, today: string, items: Entry[], fallbackDate = today) {
  let text = source
    .replace(/\u0000/g, '')
    .trim()
    .replace(/\s+/g, ' ');
  const notes: string[] = [];
  const kind = /^reuni[oó]n(?=\s|:|$)/i.test(text) ? 'Reunión' : 'Tarea';
  const draft: CaptureDraft = {
    kind,
    title: '',
    date: fallbackDate,
    time: '',
    person: '',
    project: '',
    priority: 'Media',
  };
  text = text.replace(/^(?:tarea|reuni[oó]n)(?:\s*:\s*|\s+|$)/i, '');
  const references = [...text.matchAll(mentions)];
  const protectedText: string[] = [];
  const protect = (raw: string) => '\u0000' + (protectedText.push(raw) - 1) + '\u0000';
  for (const match of references.reverse()) {
    const [raw, symbol, quoted, word] = match;
    const pos = match.index!;
    const person = symbol === '@';
    const label = person ? 'persona' : 'proyecto';
    const key = person ? 'person' : 'project';
    const name = normalize(quoted ?? word ?? '');
    const candidates = items.filter(
      (x) => active(x) && x.kind === (person ? 'Persona' : 'Proyecto')
    );
    const tail = text.slice(pos + raw.length);
    // Prefer the longest complete name, then an unambiguous prefix.
    let end = 0;
    let matches = candidates.filter((x) => normalize(x.title) === name);
    if (!quoted) {
      const words = tail.match(/^(?: [\p{L}\p{M}\d_-]+)+/u)?.[0] ?? '';
      for (const part of words.matchAll(/ [^ ]+/g)) {
        const length = part.index! + part[0].length;
        const full = normalize(name + tail.slice(0, length));
        const exact = candidates.filter((x) => normalize(x.title) === full);
        if (exact.length) {
          matches = exact;
          end = length;
        }
      }
      if (!matches.length) matches = candidates.filter((x) => normalize(x.title).startsWith(name));
    }
    if (references.filter((m) => m[1] === symbol).length > 1) {
      const warning = 'Hay varias menciones de ' + label + '. Elige una en el formulario.';
      if (!notes.includes(warning)) notes.push(warning);
    } else if (matches.length === 1 && name) {
      draft[key] = matches[0].id;
      text = text.slice(0, pos) + ' ' + tail.slice(end);
      continue;
    } else {
      notes.push(
        '«' +
          raw +
          '» ' +
          (matches.length ? 'tiene varias coincidencias.' : 'no tiene coincidencias activas.')
      );
    }
    text = text.slice(0, pos) + protect(raw) + tail;
  }

  function extract(pattern: RegExp, label: string, assign: (raw: string) => boolean) {
    const matches = [...text.matchAll(pattern)];
    if (!matches.length) return;
    if (matches.length === 1 && assign(matches[0][0])) {
      text = text.replace(pattern, ' ');
    } else {
      notes.push('Revisa ' + label + '. Se conservó el texto original en el título.');
      text = text.replace(pattern, protect);
    }
  }
  extract(times, 'la hora', (raw) => {
    draft.time = parseTime(raw);
    return !!draft.time;
  });
  if ([...text.matchAll(dates)].length > 1) draft.date = '';
  extract(dates, 'la fecha', (raw) => {
    draft.date = parseDate(raw, today);
    return !!draft.date;
  });
  extract(priorities, 'la prioridad', (raw) => {
    const level = normalize(raw).split(' ')[1];
    draft.priority = level === 'alta' ? 'Alta' : level === 'baja' ? 'Baja' : 'Media';
    return true;
  });
  draft.title = text
    .replace(/\u0000(\d+)\u0000/g, (_, i) => protectedText[Number(i)])
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;])/g, '$1')
    .replace(/^[,;\s]+|[,;\s]+$/g, '');
  if (kind === 'Reunión' && /^(de|del|con|para)\s/i.test(draft.title))
    draft.title = 'Reunión ' + draft.title;
  if (!draft.title && kind === 'Reunión') {
    const person = items.find((x) => x.id === draft.person);
    draft.title = person && person.title.length <= 138 ? 'Reunión con ' + person.title : 'Reunión';
  }
  return { draft, notes };
}

export function captureEntry(draft: CaptureDraft): Entry {
  const result = entry(draft.kind, draft.title.trim(), draft.date, draft.project, draft.person);
  if (draft.kind === 'Reunión') return { ...result, time: draft.time };
  return {
    ...result,
    priority: draft.priority,
    ...(draft.time ? { reminder: draft.date + 'T' + draft.time } : {}),
  };
}
