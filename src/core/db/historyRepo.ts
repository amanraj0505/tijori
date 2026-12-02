import type { SqlDb, SqlTx } from './sql';

type Exec = Pick<SqlDb, 'execute'> | SqlTx;
export const HISTORY_KEEP = 5;

export interface HistoryEntry {
  fieldKey: string;
  /** Encrypted like a field ("v1:…", AAD = itemId:fieldKey). */
  value: string;
  changedAt: number;
}

/** Adds the previous value and keeps only the newest 5 per (item, field). */
export async function addHistory(db: Exec, itemId: string, fieldKey: string, encValue: string, changedAt: number): Promise<void> {
  await db.execute('INSERT INTO field_history(item_id, field_key, value, changed_at) VALUES (?, ?, ?, ?)', [
    itemId,
    fieldKey,
    encValue,
    changedAt,
  ]);
  await db.execute(
    `DELETE FROM field_history WHERE item_id = ? AND field_key = ? AND rowid NOT IN (
       SELECT rowid FROM field_history WHERE item_id = ? AND field_key = ? ORDER BY changed_at DESC, rowid DESC LIMIT ?
     )`,
    [itemId, fieldKey, itemId, fieldKey, HISTORY_KEEP],
  );
}

export async function listHistory(db: Exec, itemId: string): Promise<HistoryEntry[]> {
  const r = await db.execute(
    'SELECT field_key, value, changed_at FROM field_history WHERE item_id = ? ORDER BY changed_at DESC, rowid DESC',
    [itemId],
  );
  return r.rows.map(row => ({ fieldKey: String(row.field_key), value: String(row.value), changedAt: Number(row.changed_at) }));
}

export async function deleteHistoryFor(db: Exec, itemId: string): Promise<void> {
  await db.execute('DELETE FROM field_history WHERE item_id = ?', [itemId]);
}
