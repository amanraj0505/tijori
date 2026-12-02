/** The small slice of a SQLite connection Tijori needs. op-sqlite in the app; node:sqlite in tests. */
export type SqlValue = string | number | null;
export type SqlRow = Record<string, SqlValue>;

export interface SqlDb {
  execute(sql: string, params?: SqlValue[]): Promise<{ rows: SqlRow[]; rowsAffected: number }>;
  /** Runs fn inside BEGIN/COMMIT; rolls back if it throws. */
  transaction(fn: (tx: SqlTx) => Promise<void>): Promise<void>;
  close(): void;
}

export interface SqlTx {
  execute(sql: string, params?: SqlValue[]): Promise<{ rows: SqlRow[]; rowsAffected: number }>;
}
