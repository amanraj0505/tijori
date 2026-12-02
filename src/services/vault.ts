/**
 * Item CRUD, field encrypt/decrypt, search, trash, history. Lists and search never decrypt.
 * Decryption happens only in revealField / copyField / decryptForEdit / exportPlain.
 */
import { TijoriError } from '@/core/crypto/errors';
import { toHex, utf8Encode } from '@/core/crypto/encoding';
import * as keys from '@/core/crypto/keys';
import * as items from '@/core/db/itemsRepo';
import * as history from '@/core/db/historyRepo';
import { uuidv7 } from '@/core/ids';
import type { ItemRecord, ItemSummary, ItemType, PlainField, StoredField } from '@/core/model';
import {
  TEMPLATES,
  computeMask,
  deriveSubtitle,
  fieldDef,
  normalizeValue,
  primaryCopyKey,
} from '@/features/vault/templates';
import NativeSecureClipboard from '@/native/NativeSecureClipboard';
import * as session from './session';

// ---- read (no decryption) ------------------------------------------------------------------------

export function listItems(type?: ItemType | null): Promise<ItemSummary[]> {
  return items.listSummaries(session.requireDb(), type);
}

export function listFavorites(): Promise<ItemSummary[]> {
  return items.listFavorites(session.requireDb());
}

export function searchItems(q: string, type?: ItemType | null): Promise<ItemSummary[]> {
  return items.search(session.requireDb(), q, type);
}

export function countItems(): Promise<number> {
  return items.countItems(session.requireDb());
}

/** Detail view: sensitive values stay as ciphertext; masks are pre-computed. */
export async function getItem(id: string): Promise<ItemRecord> {
  const it = await items.getItem(session.requireDb(), id);
  if (!it || it.deletedAt !== null) {
    throw new TijoriError('NOT_FOUND');
  }
  return it;
}

// ---- decryption entry points ---------------------------------------------------------------------

function fieldValue(it: ItemRecord, f: StoredField): string {
  if (!f.sensitive) {
    return f.value;
  }
  if (!f.value) {
    return '';
  }
  return keys.decryptField(session.provider(), session.requireFk(), it.id, f.key, f.value);
}

export async function revealField(id: string, fieldKey: string): Promise<string> {
  const it = await getItem(id);
  const f = it.fields.find(x => x.key === fieldKey);
  if (!f) {
    throw new TijoriError('NOT_FOUND');
  }
  return fieldValue(it, f);
}

/** Card numbers without spaces; IFSC/PAN uppercase (spec §9.1). */
export function copyText(type: ItemType, f: Pick<StoredField, 'key' | 'custom'>, value: string): string {
  if (f.custom) {
    return value;
  }
  return normalizeValue(fieldDef(type, f.key), value);
}

export async function copyField(id: string, fieldKey: string): Promise<{ label: string; seconds: number }> {
  const it = await getItem(id);
  const f = it.fields.find(x => x.key === fieldKey);
  if (!f || f.kind === 'image') {
    throw new TijoriError('NOT_FOUND'); // photos are never copied
  }
  const seconds = session.getHeader().prefs.clipboardClearSeconds;
  let text = copyText(it.type, f, fieldValue(it, f));
  await NativeSecureClipboard.copy(text, seconds, f.sensitive);
  text = '';
  await items.touchUsed(session.requireDb(), id, session.now());
  return { label: f.label, seconds };
}

export async function copyPrimary(id: string): Promise<{ label: string; seconds: number } | null> {
  const it = await getItem(id);
  const key = primaryCopyKey(it.type, it.fields.filter(f => f.value && f.kind !== 'image'));
  return key ? copyField(id, key) : null;
}

export async function copyTitle(id: string): Promise<{ label: string; seconds: number }> {
  const it = await getItem(id);
  const seconds = session.getHeader().prefs.clipboardClearSeconds;
  await NativeSecureClipboard.copy(it.title, seconds, false);
  return { label: 'Title', seconds };
}

export async function clearClipboard(): Promise<void> {
  await NativeSecureClipboard.clearNow();
}

export interface EditableItem {
  id: string | null;
  type: ItemType;
  title: string;
  favorite: boolean;
  fields: PlainField[];
}

/** Decrypts every field for the edit form. Values live only in that screen's state. */
export async function decryptForEdit(id: string): Promise<EditableItem> {
  const it = await getItem(id);
  const fields: PlainField[] = it.fields.map(f => ({
    key: f.key,
    label: f.label,
    kind: f.kind,
    sensitive: f.sensitive,
    value: fieldValue(it, f),
    custom: f.custom,
  }));
  // Template fields added in later versions appear empty.
  for (const def of TEMPLATES[it.type].fields) {
    if (!fields.some(f => f.key === def.key && !f.custom)) {
      fields.push({ key: def.key, label: def.label, kind: def.kind, sensitive: def.sensitive, value: '' });
    }
  }
  const order = TEMPLATES[it.type].fields.map(f => f.key);
  fields.sort((a, b) => rank(order, a) - rank(order, b));
  return { id: it.id, type: it.type, title: it.title, favorite: it.favorite, fields };
}

function rank(order: string[], f: PlainField): number {
  if (f.custom) {
    return 1000;
  }
  const i = order.indexOf(f.key);
  return i < 0 ? 999 : i;
}

// ---- write -------------------------------------------------------------------------------------

function plainValues(fields: PlainField[]): Record<string, string> {
  const v: Record<string, string> = {};
  for (const f of fields) {
    if (!f.custom) {
      v[f.key] = f.value;
    }
  }
  return v;
}

/** "1 photo" / "3 photos" for items whose template gives no subtitle (e.g. a custom photo note). */
function photoCount(fields: PlainField[]): string | null {
  const n = fields.filter(f => f.kind === 'image' && f.value).length;
  return n === 0 ? null : `${n} photo${n === 1 ? '' : 's'}`;
}

/** Encrypts sensitive values, computes masks + subtitle, records history, saves atomically. */
export async function saveItem(input: EditableItem): Promise<string> {
  const db = session.requireDb();
  const fk = session.requireFk();
  const p = session.provider();
  const now = session.now();
  const id = input.id ?? uuidv7(p, now);
  const existing = input.id ? await items.getItem(db, input.id) : null;
  const values = plainValues(input.fields);
  const title = input.title.trim() || TEMPLATES[input.type].label;

  const stored: StoredField[] = [];
  const historyAdds: Array<{ key: string; value: string }> = [];
  for (const f of input.fields) {
    const def = f.custom ? undefined : fieldDef(input.type, f.key);
    const value = f.custom ? f.value : normalizeValue(def, f.value);
    if (!value && !f.custom) {
      continue; // empty template fields aren't stored
    }
    if (f.sensitive && value) {
      stored.push({
        key: f.key,
        label: f.label,
        kind: f.kind,
        sensitive: true,
        value: keys.encryptField(p, fk, id, f.key, value),
        mask: f.custom ? undefined : computeMask(input.type, f.key, value, values),
        custom: f.custom || undefined,
      });
    } else {
      stored.push({ key: f.key, label: f.label, kind: f.kind, sensitive: f.sensitive, value, custom: f.custom || undefined });
    }
    // Password history (logins/bank): keep the old ciphertext if the value changed.
    if (existing && TEMPLATES[input.type].history && f.sensitive && !f.custom) {
      const old = existing.fields.find(x => x.key === f.key);
      if (old?.value) {
        const oldPlain = keys.decryptField(p, fk, id, f.key, old.value);
        if (oldPlain !== value) {
          historyAdds.push({ key: f.key, value: old.value });
        }
      }
    }
  }

  const rec: ItemRecord = {
    id,
    type: input.type,
    title,
    subtitle: deriveSubtitle(input.type, title, values) ?? photoCount(input.fields),
    favorite: input.favorite,
    folderId: existing?.folderId ?? null,
    tags: existing?.tags ?? '',
    fields: stored,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    lastUsedAt: existing?.lastUsedAt ?? now,
    deletedAt: null,
  };
  await db.transaction(async tx => {
    if (existing) {
      await items.updateItem(tx, rec);
    } else {
      await items.insertItem(tx, rec);
    }
    for (const h of historyAdds) {
      await history.addHistory(tx, id, h.key, h.value, now);
    }
  });
  return id;
}

export async function setFavorite(id: string, favorite: boolean): Promise<void> {
  await items.setFavorite(session.requireDb(), id, favorite);
}

export async function moveToTrash(id: string): Promise<void> {
  await items.softDelete(session.requireDb(), id, session.now());
}

export async function restoreFromTrash(id: string): Promise<void> {
  await items.restoreDeleted(session.requireDb(), id);
}

/** Days an item stays in the trash before the purge on unlock (spec §9.3). */
export const TRASH_DAYS = 30;

export type TrashedItem = ItemSummary & { deletedAt: number };

export function listTrash(): Promise<TrashedItem[]> {
  return items.listDeleted(session.requireDb());
}

export function countTrash(): Promise<number> {
  return items.countDeleted(session.requireDb());
}

export async function deleteForever(id: string): Promise<void> {
  const db = session.requireDb();
  await db.transaction(tx => items.deleteForever(tx, id));
}

export async function emptyTrash(): Promise<number> {
  const db = session.requireDb();
  let n = 0;
  await db.transaction(async tx => {
    n = await items.emptyTrash(tx);
  });
  return n;
}

export async function duplicateItem(id: string): Promise<string> {
  const e = await decryptForEdit(id);
  return saveItem({ ...e, id: null, title: e.title + ' (copy)', favorite: false });
}

export interface HistoryView {
  fieldKey: string;
  label: string;
  changedAt: number;
}

export async function listFieldHistory(id: string): Promise<HistoryView[]> {
  const it = await getItem(id);
  const h = await history.listHistory(session.requireDb(), id);
  return h.map(e => ({
    fieldKey: e.fieldKey,
    label: it.fields.find(f => f.key === e.fieldKey)?.label ?? e.fieldKey,
    changedAt: e.changedAt,
  }));
}

/** Copies an old value (history is encrypted like a field). */
export async function copyHistoryValue(id: string, index: number): Promise<{ label: string; seconds: number }> {
  const it = await getItem(id);
  const h = (await history.listHistory(session.requireDb(), id))[index];
  if (!h) {
    throw new TijoriError('NOT_FOUND');
  }
  const seconds = session.getHeader().prefs.clipboardClearSeconds;
  const label = it.fields.find(f => f.key === h.fieldKey)?.label ?? 'Value';
  let text = keys.decryptField(session.provider(), session.requireFk(), id, h.fieldKey, h.value);
  await NativeSecureClipboard.copy(text, seconds, true);
  text = '';
  return { label: 'Old ' + label.toLowerCase(), seconds };
}

// ---- bulk (backup / import) ----------------------------------------------------------------------

export interface ItemPlain {
  id: string;
  type: ItemType;
  title: string;
  favorite: boolean;
  folderId: string | null;
  tags: string;
  fields: PlainField[];
  createdAt: number;
  updatedAt: number;
  lastUsedAt: number | null;
}

/** Every live item with all fields decrypted — only for the backup pipeline. */
export async function exportPlain(): Promise<ItemPlain[]> {
  const db = session.requireDb();
  const all = await items.listAllRecords(db);
  return all.map(it => ({
    id: it.id,
    type: it.type,
    title: it.title,
    favorite: it.favorite,
    folderId: it.folderId,
    tags: it.tags,
    fields: it.fields.map(f => ({
      key: f.key,
      label: f.label,
      kind: f.kind,
      sensitive: f.sensitive,
      value: fieldValue(it, f),
      ...(f.custom ? { custom: true } : {}),
    })),
    createdAt: it.createdAt,
    updatedAt: it.updatedAt,
    lastUsedAt: it.lastUsedAt,
  }));
}

function primaryValue(it: Pick<ItemPlain, 'type' | 'fields'>): string {
  const k = primaryCopyKey(it.type, it.fields.filter(f => f.value));
  return k ? it.fields.find(f => f.key === k)?.value ?? '' : '';
}

/** type + title + primary-field hash — for skipping exact duplicates on merge. */
export function dedupeKey(it: Pick<ItemPlain, 'type' | 'title' | 'fields'>): string {
  const h = toHex(session.provider().sha256(utf8Encode(primaryValue(it))));
  return `${it.type}\u0000${it.title.trim().toLowerCase()}\u0000${h}`;
}

export interface ImportResult {
  added: number;
  skipped: number;
  renamed: number;
}

/**
 * Inserts plaintext items with fresh ids and fresh encryption under this vault's FK.
 * merge: skip exact duplicates; same type+title but different content → keep both, " (restored)".
 * replace: wipe all items first (caller has re-confirmed the master password).
 */
export async function importPlain(list: ItemPlain[], mode: 'merge' | 'replace' | 'fresh'): Promise<ImportResult> {
  const db = session.requireDb();
  if (mode === 'replace') {
    await items.deleteAllItems(db);
  }
  const existing = mode === 'merge' ? await exportPlain() : [];
  const exact = new Set(existing.map(dedupeKey));
  const titles = new Set(existing.map(e => `${e.type}\u0000${e.title.trim().toLowerCase()}`));
  const res: ImportResult = { added: 0, skipped: 0, renamed: 0 };
  for (const src of list) {
    let title = src.title;
    if (mode === 'merge') {
      if (exact.has(dedupeKey(src))) {
        res.skipped++;
        continue;
      }
      if (titles.has(`${src.type}\u0000${title.trim().toLowerCase()}`)) {
        title = title + ' (restored)';
        res.renamed++;
      }
    }
    const id = await saveItem({ id: null, type: src.type, title, favorite: src.favorite, fields: src.fields });
    // Keep original timestamps.
    await db.execute('UPDATE items SET created_at = ?, updated_at = ?, last_used_at = ? WHERE id = ?', [
      src.createdAt,
      src.updatedAt,
      src.lastUsedAt,
      id,
    ]);
    res.added++;
  }
  return res;
}
