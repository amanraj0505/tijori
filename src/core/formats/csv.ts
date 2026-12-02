/**
 * Bitwarden-compatible CSV (spec §10.3). v1.1 feature: parser/serializer ship in v1 behind
 * `CSV_ENABLED`. Pure: no I/O, no logging.
 *
 * - login → login_uri / login_username / login_password; `notes` field → notes column; every
 *   other non-empty field → `fields` column as `Label: value` lines.
 * - other types → type=note; `notes` field (or a secure note's body) → notes column; first
 *   `fields` line is `tijori_type: <type>`, then `Label: value` lines so we round-trip.
 * - values inside `fields` escape `\` as `\\` and newlines as `\n`.
 */
import { isItemType, type ItemType, type PlainField } from '@/core/model';
import { TEMPLATES } from '@/features/vault/templates';

export const CSV_ENABLED = false;

export interface CsvItem {
  type: ItemType;
  title: string;
  favorite: boolean;
  fields: PlainField[];
}

export const CSV_COLUMNS = [
  'folder',
  'favorite',
  'type',
  'name',
  'notes',
  'fields',
  'reprompt',
  'login_uri',
  'login_username',
  'login_password',
  'login_totp',
] as const;
type Column = (typeof CSV_COLUMNS)[number];
type Row = Record<Column, string>;

const TYPE_MARKER = 'tijori_type';
const LOGIN_COLUMNS: Record<string, Column> = {
  username: 'login_username',
  password: 'login_password',
  website: 'login_uri',
};

// ---- RFC 4180 ---------------------------------------------------------------------------------

function quote(cell: string): string {
  return /[",\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
}

/** Splits RFC 4180 text into rows of cells. Accepts CRLF or LF; quoted cells may span lines. */
function parseRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const endRow = () => {
    row.push(cell);
    rows.push(row);
    row = [];
    cell = '';
  };
  for (; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\r' && text[i + 1] === '\n') {
      endRow();
      i++;
    } else if (c === '\n' || c === '\r') {
      endRow();
    } else {
      cell += c;
    }
  }
  if (cell !== '' || row.length > 0) {
    endRow();
  }
  return rows.filter(r => r.some(c => c !== ''));
}

// ---- `fields` column --------------------------------------------------------------------------

function escapeValue(v: string): string {
  return v.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n');
}

function unescapeValue(v: string): string {
  return v.replace(/\\(\\|n)/g, (_, c: string) => (c === 'n' ? '\n' : '\\'));
}

function parseFieldLines(cell: string): { label: string; value: string }[] {
  return cell
    .split(/\r?\n/)
    .filter(l => l.trim() !== '')
    .map(l => {
      const at = l.indexOf(': ');
      const colon = l.indexOf(':');
      if (at >= 0) {
        return { label: l.slice(0, at).trim(), value: unescapeValue(l.slice(at + 2)) };
      }
      if (colon >= 0) {
        return { label: l.slice(0, colon).trim(), value: unescapeValue(l.slice(colon + 1)) };
      }
      return { label: l.trim(), value: '' };
    });
}

// ---- serialize --------------------------------------------------------------------------------

function emptyRow(): Row {
  return Object.fromEntries(CSV_COLUMNS.map(c => [c, ''])) as Row;
}

function itemToRow(item: CsvItem): Row {
  const row = emptyRow();
  row.favorite = item.favorite ? '1' : '';
  row.name = item.title;
  row.reprompt = '0';
  const lines: string[] = [];
  if (item.type === 'login') {
    row.type = 'login';
  } else {
    row.type = 'note';
    lines.push(`${TYPE_MARKER}: ${item.type}`);
  }
  for (const f of item.fields) {
    if (f.value === '' || f.kind === 'image') {
      continue; // card photos don't fit a CSV; the .tijori backup carries them
    }
    const builtin = !f.custom;
    if (builtin && (f.key === 'notes' || (item.type === 'note' && f.key === 'body'))) {
      row.notes = f.value;
    } else if (builtin && item.type === 'login' && LOGIN_COLUMNS[f.key]) {
      row[LOGIN_COLUMNS[f.key] as Column] = f.value;
    } else {
      lines.push(`${f.label}: ${escapeValue(f.value)}`);
    }
  }
  row.fields = lines.join('\n');
  return row;
}

export function serializeCsv(items: CsvItem[]): string {
  const out = [CSV_COLUMNS.join(',')];
  for (const item of items) {
    const row = itemToRow(item);
    out.push(CSV_COLUMNS.map(c => quote(row[c])).join(','));
  }
  return out.join('\r\n') + '\r\n';
}

// ---- parse ------------------------------------------------------------------------------------

function customField(label: string, value: string, n: number): PlainField {
  return {
    key: `custom_${n}`,
    label: label || `Field ${n + 1}`,
    kind: value.includes('\n') ? 'multiline' : 'text',
    // Sensitivity is not carried by the CSV format; assume secret.
    sensitive: true,
    value,
    custom: true,
  };
}

function rowToItem(get: (c: Column) => string): CsvItem {
  const csvType = get('type').trim().toLowerCase();
  let pairs = parseFieldLines(get('fields'));
  // Foreign notes become custom items (secure notes are retired, D-039); Tijori's own CSVs
  // name the type in a marker line, which still restores older note/wifi/upi items.
  let type: ItemType = csvType === 'login' ? 'login' : 'custom';
  const marker = pairs[0];
  if (csvType !== 'login' && marker && marker.label === TYPE_MARKER && isItemType(marker.value.trim())) {
    type = marker.value.trim() as ItemType;
    pairs = pairs.slice(1);
  }
  const values: Record<string, string> = {};
  const extras: PlainField[] = [];
  const defs = TEMPLATES[type].fields;
  for (const { label, value } of pairs) {
    const def = defs.find(d => d.label === label);
    if (def && values[def.key] === undefined) {
      values[def.key] = value;
    } else {
      extras.push(customField(label, value, extras.length));
    }
  }
  const notesCol = get('notes');
  if (type === 'note') {
    values.body = notesCol;
  } else if (defs.some(d => d.key === 'notes')) {
    values.notes = notesCol;
  } else if (notesCol) {
    extras.push(customField('Notes', notesCol, extras.length));
  }
  if (type === 'login') {
    values.username = get('login_username');
    values.password = get('login_password');
    const uri = get('login_uri');
    if (uri) {
      extras.push({ ...customField('Website', uri, extras.length), sensitive: false });
    }
    const totp = get('login_totp');
    if (totp) {
      extras.push({ ...customField('TOTP secret', totp, extras.length), kind: 'secret' });
    }
  }
  const fields: PlainField[] = defs.map(d => ({
    key: d.key,
    label: d.label,
    kind: d.kind,
    sensitive: d.sensitive,
    value: values[d.key] ?? '',
  }));
  const fav = get('favorite').trim().toLowerCase();
  return {
    type,
    title: get('name') || TEMPLATES[type].label,
    favorite: fav === '1' || fav === 'true',
    fields: [...fields, ...extras],
  };
}

/** Parses a Bitwarden-style CSV. Returns [] when there is no header with a `name` column. */
export function parseCsv(text: string): CsvItem[] {
  const rows = parseRows(text);
  const header = rows[0]?.map(h => h.trim().toLowerCase()) ?? [];
  if (!header.includes('name')) {
    return [];
  }
  const index = new Map<string, number>(header.map((h, i) => [h, i]));
  return rows.slice(1).map(cells =>
    rowToItem(c => {
      const i = index.get(c);
      return i === undefined ? '' : cells[i] ?? '';
    }),
  );
}
