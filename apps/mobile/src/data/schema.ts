import type { PlatformDef } from "@collector/core";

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

/**
 * Schema v2: platform registry (ARCHITECTURE §3.6).
 *
 * Additive only (ARCHITECTURE §3.4): one new table plus its seed rows. Nothing in
 * `items` is altered -- `items.platform` keeps holding plain id strings and gains
 * no foreign key on purpose (§3.6 rule 1): disabling or removing a platform must
 * never invalidate, cascade or block the history that references it.
 *
 * Re-running this block is safe (IF NOT EXISTS + INSERT OR IGNORE), so a failed
 * migration can simply be retried.
 */
export const SCHEMA_V2_SQL = `
CREATE TABLE IF NOT EXISTS platforms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT,
  color TEXT,
  url_patterns TEXT NOT NULL,
  parser_key TEXT,
  deep_link_scheme TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);
`;

/**
 * Schema v3: folder tree + archive state (REQUIREMENTS-V2 §6.1).
 *
 * Additive only (ARCHITECTURE §3.4): two nullable columns and two indexes. No
 * column is rewritten, no row is copied, and every existing row keeps working
 * with parent_id = NULL (a top-level category) and archived_at = NULL (not
 * archived), which is exactly what the v2 data already meant.
 *
 * No foreign key on folders.parent_id, on purpose and for the same reason
 * `items.platform` has none (§3.6 rule 1): SQLite cannot express "delete the
 * subtree" as a plain FK cascade over a self-reference without also cascading
 * into folder_items, and a dangling parent must never block a delete. The
 * repository owns both invariants instead: a parent must exist, and a move must
 * not create a cycle (folderRepo.moveFolder).
 *
 * `items.archived_at` is a timestamp, not a boolean, so "when was it archived"
 * stays available without a second column. It is orthogonal to `deleted_at`:
 * archived = out of the feed but still in the collection, deleted = soft-deleted.
 * The two system categories ("收藏" / "归档") are views over these two columns
 * and never rows in `folders` (§6.1).
 *
 * Re-running this block is safe: ALTER TABLE ... ADD COLUMN is guarded by the
 * user_version cursor in db.migrate(), and CREATE INDEX IF NOT EXISTS is
 * idempotent, so a failed attempt can simply be retried.
 */
export const SCHEMA_V3_SQL = `
ALTER TABLE folders ADD COLUMN parent_id TEXT;
ALTER TABLE items ADD COLUMN archived_at INTEGER;

CREATE INDEX IF NOT EXISTS ix_folders_parent ON folders(parent_id);
CREATE INDEX IF NOT EXISTS ix_items_archived ON items(archived_at);
`;

/**
 * Schema v4: `folders.icon`.
 *
 * A category row shows an icon before its name, and the user may pick a different
 * one (v3 UI requirement). The column stores an icon KEY, not an image: the app
 * maps the key to a vector glyph, so a future icon set is a UI change and not a
 * data migration. NULL means "never chosen", which the UI renders as the default
 * folder glyph -- so the existing rows keep working with no backfill.
 */
export const SCHEMA_V4_SQL = `
ALTER TABLE folders ADD COLUMN icon TEXT;
`;

/**
 * Schema v5: `items.favorited_at`.
 *
 * v3 shipped with ONE binary axis (`archived_at`), and the UI read it as "saved".
 * That conflated two different decisions: whether an item is in your collection at
 * all, and whether you have marked it as one of the ones you actually care about.
 * A shared link is in the collection the moment it arrives, but nobody chose it --
 * so the card's star has to start empty.
 *
 *  - NULL  = never favourited (the default for anything that arrives by share);
 *  - value = the moment the user starred it.
 *
 * `archived_at` keeps its meaning (moved out of the feed, still in the collection),
 * which is why unstarring and archiving are now separate actions on separate
 * columns instead of two readings of the same one.
 */
export const SCHEMA_V5_SQL = `
ALTER TABLE items ADD COLUMN favorited_at INTEGER;

CREATE INDEX IF NOT EXISTS ix_items_favorited ON items(favorited_at);
`;

/** SQL literal for one nullable text value (single quotes escaped, never interpolated). */
function sqlText(value: string | null): string {
  if (value === null) {
    return "NULL";
  }
  return "'" + value.replace(/'/g, "''") + "'";
}

/**
 * Seed rows for the built-in registry, built from core's BUILTIN_PLATFORMS so the
 * table and the in-memory fallback can never drift apart.
 *
 * INSERT OR IGNORE (not REPLACE) keeps this migration append-only: a user who
 * later disables a platform keeps that choice, and re-running the migration only
 * adds the rows that are genuinely missing.
 */
export function platformSeedSql(defs: readonly PlatformDef[]): string {
  const columns =
    "(id, name, icon, color, url_patterns, parser_key, deep_link_scheme, enabled, sort_order)";
  return defs
    .map((def) => {
      const values = [
        sqlText(def.id),
        sqlText(def.name),
        sqlText(def.icon),
        sqlText(def.color),
        sqlText(JSON.stringify(def.urlPatterns)),
        sqlText(def.parserKey),
        sqlText(def.deepLinkScheme),
        def.enabled ? "1" : "0",
        String(def.sortOrder),
      ].join(", ");
      return "INSERT OR IGNORE INTO platforms " + columns + " VALUES (" + values + ");";
    })
    .join("\n");
}
