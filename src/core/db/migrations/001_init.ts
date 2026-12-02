export const m001_init = {
  version: 1,
  name: '001_init',
  statements: [
    `CREATE TABLE items (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT,
      favorite INTEGER NOT NULL DEFAULT 0,
      folder_id TEXT,
      tags TEXT NOT NULL DEFAULT '',
      fields TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      last_used_at INTEGER,
      deleted_at INTEGER
    )`,
    'CREATE INDEX idx_items_recent ON items(deleted_at, last_used_at DESC)',
    'CREATE INDEX idx_items_type ON items(deleted_at, type)',
    'CREATE TABLE folders (id TEXT PRIMARY KEY, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0)',
    `CREATE TABLE field_history (
      item_id TEXT NOT NULL, field_key TEXT NOT NULL, value TEXT NOT NULL, changed_at INTEGER NOT NULL
    )`,
    'CREATE INDEX idx_history ON field_history(item_id, field_key, changed_at DESC)',
    'CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
    `CREATE VIRTUAL TABLE items_fts USING fts5(
      title, subtitle, tags, content='items', content_rowid='rowid',
      tokenize='unicode61 remove_diacritics 2'
    )`,
    `CREATE TRIGGER items_ai AFTER INSERT ON items BEGIN
      INSERT INTO items_fts(rowid, title, subtitle, tags) VALUES (new.rowid, new.title, new.subtitle, new.tags);
    END`,
    `CREATE TRIGGER items_ad AFTER DELETE ON items BEGIN
      INSERT INTO items_fts(items_fts, rowid, title, subtitle, tags) VALUES ('delete', old.rowid, old.title, old.subtitle, old.tags);
    END`,
    `CREATE TRIGGER items_au AFTER UPDATE OF title, subtitle, tags ON items BEGIN
      INSERT INTO items_fts(items_fts, rowid, title, subtitle, tags) VALUES ('delete', old.rowid, old.title, old.subtitle, old.tags);
      INSERT INTO items_fts(rowid, title, subtitle, tags) VALUES (new.rowid, new.title, new.subtitle, new.tags);
    END`,
  ],
};
