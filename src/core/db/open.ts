import { open as opOpen, type DB } from '@op-engineering/op-sqlite';
import { TijoriError } from '../crypto/errors';
import { toHex } from '../crypto/encoding';
import { migrate } from './schema';
import type { SqlDb, SqlRow, SqlValue } from './sql';

export const DB_NAME = 'tijori.db';

function adapt(db: DB): SqlDb {
  const exec = async (sql: string, params?: SqlValue[]) => {
    const r = await db.execute(sql, params);
    return { rows: (r.rows ?? []) as SqlRow[], rowsAffected: r.rowsAffected ?? 0 };
  };
  return {
    execute: exec,
    async transaction(fn) {
      await db.transaction(async tx => {
        await fn({
          execute: async (sql, params) => {
            const r = await tx.execute(sql, params);
            return { rows: (r.rows ?? []) as SqlRow[], rowsAffected: r.rowsAffected ?? 0 };
          },
        });
      });
    },
    close: () => db.close(),
  };
}

/**
 * Opens the SQLCipher database with the raw 32-byte DB key (x'…' syntax skips SQLCipher's own
 * PBKDF2), then proves SQLCipher is really compiled in — op-sqlite silently ignores the key
 * otherwise (spec §7.4).
 */
export async function openVaultDb(dbk: Uint8Array, name: string = DB_NAME): Promise<SqlDb> {
  let raw: DB;
  try {
    raw = opOpen({ name, encryptionKey: "x'" + toHex(dbk) + "'" });
  } catch {
    throw new TijoriError('DB_OPEN_FAILED', 'Could not open the vault database');
  }
  const db = adapt(raw);
  try {
    await assertCipher(db);
    try {
      await db.execute('PRAGMA cipher_memory_security = ON');
    } catch {
      // Not supported by every SQLCipher build; best effort.
    }
    // Wrong key → "file is not a database" on first read.
    try {
      await db.execute('SELECT count(*) AS n FROM sqlite_master');
    } catch {
      throw new TijoriError('DB_OPEN_FAILED', 'Vault database key rejected');
    }
    await db.execute('PRAGMA secure_delete = ON');
    await migrate(db);
    return db;
  } catch (e) {
    try {
      db.close();
    } catch {
      // already closed
    }
    throw e;
  }
}

export async function assertCipher(db: SqlDb): Promise<string> {
  let version = '';
  try {
    const r = await db.execute('PRAGMA cipher_version');
    const row = r.rows[0];
    version = row ? String(Object.values(row)[0] ?? '') : '';
  } catch {
    version = '';
  }
  if (!version) {
    throw new TijoriError('SQLCIPHER_MISSING', 'SQLCipher is not compiled into this build');
  }
  return version;
}
