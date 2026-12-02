import type { ItemRecord, ItemSummary, ItemType, StoredField } from '../model';
import { isItemType } from '../model';
import type { SqlDb, SqlRow, SqlTx } from './sql';

type Exec = Pick<SqlDb, 'execute'> | SqlTx;

/** Columns for lists/search — deliberately excludes `fields`. */
const SUMMARY_COLS = 'i.id, i.type, i.title, i.subtitle, i.favorite, i.last_used_at, i.updated_at';
const RECENT_ORDER = 'ORDER BY COALESCE(i.last_used_at, i.updated_at) DESC, i.title COLLATE NOCASE';

function toSummary(r: SqlRow): ItemSummary {
  const type = String(r.type);
  return {
    id: String(r.id),
    type: (isItemType(type) ? type : 'custom') as ItemType,
    title: String(r.title ?? ''),
    subtitle: r.subtitle == null ? null : String(r.subtitle),
    favorite: Number(r.favorite) === 1,
    lastUsedAt: r.last_used_at == null ? null : Number(r.last_used_at),
    updatedAt: Number(r.updated_at),
  };
}

function toRecord(r: SqlRow): ItemRecord {
  let fields: StoredField[] = [];
  try {
    const parsed = JSON.parse(String(r.fields ?? '[]'));
    fields = Array.isArray(parsed) ? parsed : [];
  } catch {
    fields = [];
  }
  return {
    ...toSummary(r),
    folderId: r.folder_id == null ? null : String(r.folder_id),
    tags: String(r.tags ?? ''),
    fields,
    createdAt: Number(r.created_at),
    deletedAt: r.deleted_at == null ? null : Number(r.deleted_at),
  };
}

export async function listSummaries(db: Exec, type?: ItemType | null): Promise<ItemSummary[]> {
  const r = type
    ? await db.execute(`SELECT ${SUMMARY_COLS} FROM items i WHERE i.deleted_at IS NULL AND i.type = ? ${RECENT_ORDER}`, [type])
    : await db.execute(`SELECT ${SUMMARY_COLS} FROM items i WHERE i.deleted_at IS NULL ${RECENT_ORDER}`);
  return r.rows.map(toSummary);
}

export async function listFavorites(db: Exec): Promise<ItemSummary[]> {
  const r = await db.execute(
    `SELECT ${SUMMARY_COLS} FROM items i WHERE i.deleted_at IS NULL AND i.favorite = 1 ${RECENT_ORDER}`,
  );
  return r.rows.map(toSummary);
}

/** Each user token becomes "token"* (quotes doubled); tokens are ANDed. */
export function toFtsQuery(q: string): string | null {
  const tokens = q
    .normalize('NFKC')
    .split(/[\s]+/)
    .map(t => t.replace(/["*^:(){}[\]]/g, m => (m === '"' ? '""' : ' ')).trim())
    .filter(t => t.length > 0);
  if (tokens.length === 0) {
    return null;
  }
  return tokens.map(t => `"${t}"*`).join(' ');
}

export async function search(db: Exec, q: string, type?: ItemType | null): Promise<ItemSummary[]> {
  const fts = toFtsQuery(q);
  if (!fts) {
    return listSummaries(db, type);
  }
  const typeClause = type ? 'AND i.type = ?' : '';
  const params = type ? [fts, type] : [fts];
  const r = await db.execute(
    `SELECT ${SUMMARY_COLS} FROM items_fts f JOIN items i ON i.rowid = f.rowid
     WHERE items_fts MATCH ? AND i.deleted_at IS NULL ${typeClause} ${RECENT_ORDER}`,
    params,
  );
  return r.rows.map(toSummary);
}

export async function getItem(db: Exec, id: string): Promise<ItemRecord | null> {
  const r = await db.execute('SELECT * FROM items i WHERE i.id = ?', [id]);
  const row = r.rows[0];
  return row ? toRecord(row) : null;
}

export async function listAllRecords(db: Exec, includeDeleted = false): Promise<ItemRecord[]> {
  const r = await db.execute(`SELECT * FROM items i ${includeDeleted ? '' : 'WHERE i.deleted_at IS NULL'} ORDER BY i.created_at`);
  return r.rows.map(toRecord);
}

export async function insertItem(db: Exec, it: ItemRecord): Promise<void> {
  await db.execute(
    `INSERT INTO items (id, type, title, subtitle, favorite, folder_id, tags, fields, created_at, updated_at, last_used_at, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      it.id,
      it.type,
      it.title,
      it.subtitle,
      it.favorite ? 1 : 0,
      it.folderId,
      it.tags,
      JSON.stringify(it.fields),
      it.createdAt,
      it.updatedAt,
      it.lastUsedAt,
      it.deletedAt,
    ],
  );
}

export async function updateItem(db: Exec, it: ItemRecord): Promise<void> {
  await db.execute(
    `UPDATE items SET type = ?, title = ?, subtitle = ?, favorite = ?, folder_id = ?, tags = ?, fields = ?,
       updated_at = ?, last_used_at = ?, deleted_at = ? WHERE id = ?`,
    [
      it.type,
      it.title,
      it.subtitle,
      it.favorite ? 1 : 0,
      it.folderId,
      it.tags,
      JSON.stringify(it.fields),
      it.updatedAt,
      it.lastUsedAt,
      it.deletedAt,
      it.id,
    ],
  );
}

export async function setFavorite(db: Exec, id: string, favorite: boolean): Promise<void> {
  await db.execute('UPDATE items SET favorite = ? WHERE id = ?', [favorite ? 1 : 0, id]);
}

export async function touchUsed(db: Exec, id: string, now: number): Promise<void> {
  await db.execute('UPDATE items SET last_used_at = ? WHERE id = ?', [now, id]);
}

export async function softDelete(db: Exec, id: string, now: number): Promise<void> {
  await db.execute('UPDATE items SET deleted_at = ? WHERE id = ?', [now, id]);
}

export async function restoreDeleted(db: Exec, id: string): Promise<void> {
  await db.execute('UPDATE items SET deleted_at = NULL WHERE id = ?', [id]);
}

/** Items in the trash, most recently deleted first. Like lists, never reads `fields`. */
export async function listDeleted(db: Exec): Promise<Array<ItemSummary & { deletedAt: number }>> {
  const r = await db.execute(
    `SELECT ${SUMMARY_COLS}, i.deleted_at FROM items i WHERE i.deleted_at IS NOT NULL ORDER BY i.deleted_at DESC, i.title COLLATE NOCASE`,
  );
  return r.rows.map(row => ({ ...toSummary(row), deletedAt: Number(row.deleted_at) }));
}

export async function countDeleted(db: Exec): Promise<number> {
  const r = await db.execute('SELECT count(*) AS n FROM items WHERE deleted_at IS NOT NULL');
  return Number(r.rows[0]?.n ?? 0);
}

/** Deletes one item for good — only if it is already in the trash. */
export async function deleteForever(db: Exec, id: string): Promise<void> {
  await db.execute('DELETE FROM field_history WHERE item_id IN (SELECT id FROM items WHERE id = ? AND deleted_at IS NOT NULL)', [id]);
  await db.execute('DELETE FROM items WHERE id = ? AND deleted_at IS NOT NULL', [id]);
}

/** Deletes everything in the trash for good. */
export async function emptyTrash(db: Exec): Promise<number> {
  await db.execute('DELETE FROM field_history WHERE item_id IN (SELECT id FROM items WHERE deleted_at IS NOT NULL)');
  const r = await db.execute('DELETE FROM items WHERE deleted_at IS NOT NULL');
  return r.rowsAffected;
}

/** Purges items in the trash longer than `olderThanMs` (spec §9.3: 30 days, on each unlock). */
export async function purgeTrash(db: Exec, now: number, olderThanMs: number): Promise<number> {
  const cutoff = now - olderThanMs;
  await db.execute(
    'DELETE FROM field_history WHERE item_id IN (SELECT id FROM items WHERE deleted_at IS NOT NULL AND deleted_at < ?)',
    [cutoff],
  );
  const r = await db.execute('DELETE FROM items WHERE deleted_at IS NOT NULL AND deleted_at < ?', [cutoff]);
  return r.rowsAffected;
}

export async function deleteAllItems(db: Exec): Promise<void> {
  await db.execute('DELETE FROM field_history');
  await db.execute('DELETE FROM items');
}

export async function countItems(db: Exec): Promise<number> {
  const r = await db.execute('SELECT count(*) AS n FROM items WHERE deleted_at IS NULL');
  return Number(r.rows[0]?.n ?? 0);
}
