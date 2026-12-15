import { day, entry, type Entry, type NoteVersion } from './model.ts';
export function decision() {
  return {
    ...entry('Nota'),
    decision: {
      status: 'Propuesta' as const,
      date: day(),
      context: '',
      alternatives: '',
      rationale: '',
      consequences: '',
    },
  };
}
function snapshot(note: Entry): NoteVersion {
  return {
    title: note.title,
    details: note.details,
    document: note.document ?? '',
    references: note.references ?? [],
    decision: note.decision ?? null,
    at: note.updated,
  };
}
export function versioned(note: Entry, old?: Entry) {
  if (note.sprint || note.inbox || note.blueprint || !old || note.kind !== 'Nota') return note;
  const previous = snapshot(old);
  if (JSON.stringify(previous) === JSON.stringify({ ...snapshot(note), at: old.updated }))
    return note;
  const versions: NoteVersion[] = [];
  let size = new TextEncoder().encode(JSON.stringify({ ...note, versions })).length;
  for (const version of [previous, ...(old.versions ?? [])].slice(0, 8)) {
    size += new TextEncoder().encode(JSON.stringify(version)).length;
    if (size > 820000) break;
    versions.push(version);
  }
  return { ...note, versions };
}
export function restoreNote(note: Entry, version: NoteVersion): Entry {
  const { at, ...content } = version;
  return { ...note, ...content, decision: content.decision ? { ...content.decision } : null };
}
export function initialContent(x: Entry) {
  if (x.document) {
    try {
      const parsed = JSON.parse(x.document);
      if (parsed?.type === 'doc' && Array.isArray(parsed.content)) return parsed;
    } catch {}
  }
  return {
    type: 'doc',
    content: x.details
      .split('\n')
      .map((line) =>
        line
          ? { type: 'paragraph', content: [{ type: 'text', text: line }] }
          : { type: 'paragraph' }
      ),
  };
}
export function readDraft(key: string): Entry | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (
      value?.kind === 'Nota' &&
      typeof value.id === 'string' &&
      typeof value.details === 'string' &&
      typeof value.title === 'string'
    )
      return value;
  } catch {}
  return null;
}
