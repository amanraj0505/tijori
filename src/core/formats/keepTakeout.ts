/**
 * Google Keep Takeout parser (spec §10.4).
 *
 * Takeout writes one JSON file per note into `Takeout/Keep/`. We only read the handful of fields
 * the import wizard needs. Pure: no I/O, no logging.
 */

export interface KeepNote {
  fileName: string;
  title: string;
  /** `textContent`, or `listContent` rendered as "☐ item" / "☑ item" lines. */
  text: string;
  labels: string[];
  trashed: boolean;
  archived: boolean;
  /** `userEditedTimestampUsec` converted to milliseconds. */
  editedAt: number | null;
}

export interface KeepFilterOptions {
  includeTrashed?: boolean;
  includeArchived?: boolean;
}

type Json = Record<string, unknown>;

function isObject(v: unknown): v is Json {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function looksLikeKeepNote(o: Json): boolean {
  const hasBody = typeof o.textContent === 'string' || Array.isArray(o.listContent);
  const hasKeepMeta =
    typeof o.isTrashed === 'boolean' ||
    typeof o.isArchived === 'boolean' ||
    o.userEditedTimestampUsec !== undefined ||
    o.createdTimestampUsec !== undefined;
  return hasBody && hasKeepMeta;
}

function renderList(items: unknown[]): string {
  const lines: string[] = [];
  for (const item of items) {
    if (!isObject(item) || typeof item.text !== 'string') {
      continue;
    }
    lines.push((item.isChecked === true ? '☑ ' : '☐ ') + item.text);
  }
  return lines.join('\n');
}

function toMillis(usec: unknown): number | null {
  const n = typeof usec === 'string' ? Number(usec) : usec;
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) {
    return null;
  }
  return Math.floor(n / 1000);
}

/** Parses one Takeout note. Returns null for invalid JSON or JSON that is not a Keep note. */
export function parseKeepNote(json: string, fileName: string): KeepNote | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isObject(raw) || !looksLikeKeepNote(raw)) {
    return null;
  }
  const textContent = typeof raw.textContent === 'string' ? raw.textContent : '';
  const text =
    textContent.length > 0 || !Array.isArray(raw.listContent) ? textContent : renderList(raw.listContent);
  const labels = Array.isArray(raw.labels)
    ? raw.labels.flatMap(l => (isObject(l) && typeof l.name === 'string' ? [l.name] : []))
    : [];
  return {
    fileName,
    title: typeof raw.title === 'string' ? raw.title : '',
    text,
    labels,
    trashed: raw.isTrashed === true,
    archived: raw.isArchived === true,
    editedAt: toMillis(raw.userEditedTimestampUsec),
  };
}

/** Trashed notes are skipped by default (spec §10.4); archived notes are kept. */
export function filterNotes(notes: KeepNote[], opts: KeepFilterOptions = {}): KeepNote[] {
  const { includeTrashed = false, includeArchived = true } = opts;
  return notes.filter(n => (includeTrashed || !n.trashed) && (includeArchived || !n.archived));
}
