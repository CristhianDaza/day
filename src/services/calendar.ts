import { day, entry, type Entry } from '../model.ts';
import { duration, publicEvents, startTime } from '../planning.ts';
import { dateAfter, shiftTask } from '../workflow.ts';
export type GoogleEvent = {
  id: string;
  etag: string;
  summary: string;
  start: { date?: string; dateTime?: string };
  end: { date?: string; dateTime?: string };
  status?: string;
  eventType?: string;
  visibility?: string;
  attendees?: unknown[];
  recurringEventId?: string;
  organizer?: { self?: boolean };
  extendedProperties?: { private?: { dailyId?: string } };
};
export function eventFields(item: Entry) {
  if (item.kind === 'Tarea')
    return {
      summary: item.title,
      start: { date: item.date },
      end: { date: dateAfter(item.date, 1) },
    };
  const start = startTime(item);
  return {
    summary: item.title,
    start: { dateTime: new Date(start).toISOString() },
    end: { dateTime: new Date(start + duration(item) * 60000).toISOString() },
  };
}
const signature = (item: Entry) => JSON.stringify(eventFields(item));
export function fromGoogle(event: GoogleEvent, existing?: Entry): Entry | null {
  if (
    !event.etag ||
    !event.summary?.trim() ||
    event.summary.length > 150 ||
    event.status === 'cancelled' ||
    ['private', 'confidential'].includes(event.visibility ?? '') ||
    /^1\s*:\s*1\b/.test(event.summary.trim()) ||
    (event.eventType && event.eventType !== 'default')
  )
    return null;
  let result: Entry;
  if (event.start?.date) {
    if (
      event.end?.date !== dateAfter(event.start.date, 1) ||
      (existing && existing.kind !== 'Tarea')
    )
      return null;
    result = existing
      ? shiftTask(existing, event.start.date)
      : entry('Tarea', '', event.start.date);
  } else {
    const start = Date.parse(event.start?.dateTime ?? ''),
      end = Date.parse(event.end?.dateTime ?? '');
    const minutes = (end - start) / 60000;
    if (
      !Number.isInteger(minutes) ||
      minutes < 1 ||
      minutes > 1440 ||
      (existing && existing.kind !== 'Reunión')
    )
      return null;
    result = {
      ...(existing ?? entry('Reunión')),
      date: day(0, start),
      time: new Date(start).toTimeString().slice(0, 5),
      duration: minutes,
    };
  }
  result.title = event.summary;
  return linked(result, event);
}
export function linked(item: Entry, event: GoogleEvent): Entry {
  return {
    ...item,
    calendarLink: { eventId: event.id, etag: event.etag, signature: signature(item) },
  };
}
export type SyncRow = {
  local?: Entry;
  event?: GoogleEvent;
  incoming?: Entry;
  state: string;
  push: boolean;
  pull: boolean;
};
export function compareCalendar(items: Entry[], events: GoogleEvent[], start: string, end: string) {
  const all = new Map(items.map((x) => [x.id, x]));
  const eligible = publicEvents(items, all).filter((x) => !/^1\s*:\s*1\b/.test(x.title.trim()));
  const allowed = new Set(eligible);
  const byId = new Map(
    items.filter((x) => x.calendarLink).map((x) => [x.calendarLink!.eventId, x])
  );
  const seen = new Set<string>();
  const rows: SyncRow[] = [];
  for (const event of events) {
    const origin = event.extendedProperties?.private?.dailyId;
    const local = byId.get(event.id) ?? (origin ? all.get(origin) : undefined);
    if (local) seen.add(local.id);
    if (
      local &&
      (!allowed.has(local) || (local.calendarLink && local.calendarLink.eventId !== event.id))
    )
      continue;
    const incoming = fromGoogle(event, local);
    if (!incoming) continue;
    if (!local) {
      rows.push({ event, incoming, state: 'Solo en Google', pull: true, push: false });
      continue;
    }
    const same = signature(incoming) === signature(local);
    const changedHere = local.calendarLink?.signature !== signature(local);
    const changedThere = local.calendarLink?.etag !== event.etag;
    const writable = !!event.organizer?.self && !event.attendees?.length && !event.recurringEventId;
    rows.push({
      local,
      event,
      incoming,
      state: same
        ? 'Coinciden'
        : changedHere && changedThere
          ? 'Cambio en ambos'
          : changedHere
            ? 'Cambio en Daily'
            : 'Cambio en Google',
      push: !same && writable,
      pull: !same || changedThere || changedHere,
    });
  }
  for (const local of eligible) {
    if (seen.has(local.id) || local.date < start || local.date > end) continue;
    rows.push({
      local,
      state: local.calendarLink ? 'Vinculado fuera de la consulta o eliminado' : 'Solo en Daily',
      push: !local.calendarLink,
      pull: false,
    });
  }
  return rows;
}
const base = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
async function request(token: string, path: string, method = 'GET', body?: object, etag?: string) {
  const res = await fetch(base + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(etag ? { 'If-Match': etag } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'error',
    cache: 'no-store',
  });
  if (!res.ok)
    throw Error(
      [409, 412].includes(res.status)
        ? 'El evento ya existe o cambió. Vuelve a comparar.'
        : res.status === 401
          ? 'La autorización venció. Vuelve a conectar.'
          : 'Google no pudo procesar la solicitud. Revisa los permisos.'
    );
  return res.json();
}
export async function listCalendar(token: string, start: string, end: string) {
  const params = new URLSearchParams({
    timeMin: new Date(start + 'T00:00').toISOString(),
    timeMax: new Date(dateAfter(end, 1) + 'T00:00').toISOString(),
    singleEvents: 'true',
    maxResults: '250',
    fields:
      'nextPageToken,items(id,etag,summary,start,end,status,visibility,eventType,organizer(self),attendees(self),recurringEventId,extendedProperties/private)',
  });
  const events: GoogleEvent[] = [];
  let page = '';
  do {
    if (page) params.set('pageToken', page);
    const response = await request(token, '?' + params);
    events.push(...(response.items ?? []));
    page = response.nextPageToken;
  } while (page);
  return events;
}
export async function writeCalendar(
  token: string,
  item: Entry,
  event?: GoogleEvent
): Promise<GoogleEvent> {
  if (event) {
    if (!event.organizer?.self || event.attendees?.length || event.recurringEventId || !event.etag)
      throw Error('Este evento solo se puede importar.');
    return request(
      token,
      '/' + encodeURIComponent(event.id),
      'PATCH',
      eventFields(item),
      event.etag
    );
  }
  const bytes = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(item.id))
  );
  const id = 'da11' + [...bytes].map((n) => n.toString(16).padStart(2, '0')).join('');
  return request(token, '', 'POST', {
    ...eventFields(item),
    id,
    extendedProperties: { private: { dailyId: item.id } },
  });
}
