import type { Folder } from '../model';
import type { SqlDb, SqlTx } from './sql';

type Exec = Pick<SqlDb, 'execute'> | SqlTx;

export async function listFolders(db: Exec): Promise<Folder[]> {
  const r = await db.execute('SELECT id, name, sort FROM folders ORDER BY sort, name');
  return r.rows.map(row => ({ id: String(row.id), name: String(row.name), sort: Number(row.sort) }));
}

export async function upsertFolder(db: Exec, f: Folder): Promise<void> {
  await db.execute(
    'INSERT INTO folders(id, name, sort) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, sort = excluded.sort',
    [f.id, f.name, f.sort],
  );
}

export async function deleteFolder(db: Exec, id: string): Promise<void> {
  await db.execute('UPDATE items SET folder_id = NULL WHERE folder_id = ?', [id]);
  await db.execute('DELETE FROM folders WHERE id = ?', [id]);
}
