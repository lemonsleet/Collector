/**
 * SQLite schema v1.
 *
 * Field-for-field port of ARCHITECTURE §3.2 (tables, column names, index names,
 * soft-delete column) plus §3.3 (FTS5 index). Table names, column names and index
 * names are a contract shared with repositories and the v1 export -- do not rename.
 *
 * Rules (ARCHITECTURE §3.4, AGENTS.md §7.4):
 * - never edit an applied migration; add a new version in migrations.ts
 * - never DROP COLUMN; stop writing to it and remove it two versions later
 */

/** §3.2 tables and indexes. No PRAGMA here: PRAGMAs must run outside a transaction. */
export const SCHEMA_V1_SQL = `
CREATE TABLE IF NOT EXISTS schema_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  source_item_id TEXT,
  url_canonical TEXT NOT NULL,
  url_raw TEXT NOT NULL,
  content_type TEXT NOT NULL,
  title TEXT,
  author_name TEXT,
  cover_url TEXT,
  cover_path TEXT,
  published_at INTEGER,
  duration_sec INTEGER,
  body_text TEXT,
  summary TEXT,
  summary_source TEXT,
  notes TEXT,
  category_l1 TEXT,
  category_l2_id TEXT,
  origin TEXT NOT NULL,
  status TEXT NOT NULL,
  saved_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  dedupe_hash TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_items_canonical ON items(url_canonical);
CREATE UNIQUE INDEX IF NOT EXISTS ux_items_source ON items(platform, source_item_id)
  WHERE source_item_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_items_saved ON items(saved_at DESC);
CREATE INDEX IF NOT EXISTS ix_items_deleted ON items(deleted_at);
CREATE INDEX IF NOT EXISTS ix_items_category ON items(category_l1, category_l2_id);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  l1 TEXT NOT NULL,
  name TEXT NOT NULL,
  is_system INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS folder_items (
  folder_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  PRIMARY KEY (folder_id, item_id),
  FOREIGN KEY (folder_id) REFERENCES folders(id) ON DELETE CASCADE,
  FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS item_tags (
  item_id TEXT NOT NULL,
  tag_id TEXT NOT NULL,
  source TEXT NOT NULL,
  confidence REAL,
  confirmed INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (item_id, tag_id),
  FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS enrich_jobs (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  state TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_run_at INTEGER,
  last_error TEXT,
  FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS item_source_meta (
  item_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value_json TEXT NOT NULL,
  PRIMARY KEY (item_id, key)
);

-- M3 tables. Declared in v1 so account sync never needs a destructive migration.
CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  credential_ref TEXT,
  auth_state TEXT,
  last_sync_at INTEGER
);

CREATE TABLE IF NOT EXISTS sync_state (
  source_id TEXT NOT NULL,
  remote_collection_id TEXT NOT NULL,
  cursor TEXT,
  status TEXT,
  last_error TEXT,
  PRIMARY KEY (source_id, remote_collection_id)
);
`;

/**
 * §3.3 full-text index.
 *
 * rowid stays in sync with items.rowid; the write path (triggers vs repository
 * double-write) is still an open decision in ARCHITECTURE §3.3, so v1 deliberately
 * creates no triggers and no external-content linkage.
 */
export const FTS_V1_SQL = `
CREATE VIRTUAL TABLE IF NOT EXISTS items_fts USING fts5(
  title,
  summary,
  notes,
  body_text,
  tokenize = 'trigram'
);
`;
