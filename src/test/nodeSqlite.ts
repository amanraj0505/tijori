/// <reference types="node" />
/* Test-only SqlDb on node:sqlite (FTS5 included). Not encrypted — encryption is verified on device. */
import type { SqlDb, SqlValue } from '../core/db/sql';

const { DatabaseSync } = require('node:sqlite');

export function openNodeDb(path = ':memory:'): SqlDb {
  const d = new DatabaseSync(path);
  const execute = async (sql: string, params: SqlValue[] = []) => {
    const stmt = d.prepare(sql);
    if (/^\s*(SELECT|PRAGMA|WITH)/i.test(sql)) {
      const rows = stmt.all(...params).map((r: object) => ({ ...r }));
      return { rows, rowsAffected: 0 };
    }
    const res = stmt.run(...params);
    return { rows: [], rowsAffected: Number(res.changes ?? 0) };
  };
  return {
    execute,
    async transaction(fn) {
      d.exec('BEGIN');
      try {
        await fn({ execute });
        d.exec('COMMIT');
      } catch (e) {
        d.exec('ROLLBACK');
        throw e;
      }
    },
    close: () => d.close(),
  };
}
