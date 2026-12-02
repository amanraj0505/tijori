import type { SqlDb } from './sql';
import { m001_init } from './migrations/001_init';

export interface Migration {
  version: number;
  name: string;
  statements: string[];
}

export const MIGRATIONS: Migration[] = [m001_init];
export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;

export async function getSchemaVersion(db: SqlDb): Promise<number> {
  await db.execute('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  const r = await db.execute("SELECT value FROM meta WHERE key = 'schema_version'");
  const v = r.rows[0]?.value;
  return v == null ? 0 : Number(v);
}

/** Applies pending migrations, each in its own transaction, tracking meta.schema_version. */
export async function migrate(db: SqlDb): Promise<number> {
  let current = await getSchemaVersion(db);
  for (const m of MIGRATIONS) {
    if (m.version <= current) {
      continue;
    }
    await db.transaction(async tx => {
      for (const s of m.statements) {
        await tx.execute(s);
      }
      await tx.execute(
        "INSERT INTO meta(key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [String(m.version)],
      );
    });
    current = m.version;
  }
  return current;
}
