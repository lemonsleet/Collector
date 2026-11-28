import { BUILTIN_PLATFORMS } from "@collector/core";

import {
  FTS_V1_SQL,
  SCHEMA_V1_SQL,
  SCHEMA_V2_SQL,
  SCHEMA_V3_SQL,
  SCHEMA_V4_SQL,
  SCHEMA_V5_SQL,
  platformSeedSql,
} from "./schema";

/** One versioned migration. Append-only: never edit a released entry (§3.4). */
export interface Migration {
  readonly version: number;
  readonly name: string;
  readonly sql: string;
}

/**
 * v1 SQL as a pure string: §3.2 tables/indexes plus the §3.3 FTS5 table.
 * Tools (python/node sqlite3) can execute it without the TypeScript toolchain.
 */
export const MIGRATION_V1_SQL = SCHEMA_V1_SQL + "\n" + FTS_V1_SQL;

/**
 * v2 SQL as a pure string: the §3.6 `platforms` registry table plus one
 * INSERT OR IGNORE per BUILTIN_PLATFORMS entry.
 *
 * Why an existing v1 install upgrades safely:
 *  - additive only -- CREATE TABLE IF NOT EXISTS + INSERT OR IGNORE, no ALTER, no
 *    DROP, no rewrite of `items`; the four existing rows are never touched and
 *    `items.platform` stays a plain TEXT column without a foreign key;
 *  - seeded from core's constant, so the table can never disagree with the
 *    in-memory fallback the UI uses before this migration runs;
 *  - idempotent -- re-running it after a failed attempt adds only missing rows and
 *    preserves any user change (e.g. a disabled platform);
 *  - applied by db.migrate() inside one transaction together with
 *    PRAGMA user_version = 2, so a failure rolls the whole step back and leaves
 *    the database at v1 with a readable schema_meta.last_error instead of a
 *    half-seeded table.
 */
export const MIGRATION_V2_SQL = SCHEMA_V2_SQL + "\n" + platformSeedSql(BUILTIN_PLATFORMS);

/**
 * v3 SQL as a pure string: `folders.parent_id` (unlimited nesting) plus
 * `items.archived_at` (the 归档 system category) and their two indexes.
 *
 * Why an existing v2 install upgrades safely:
 *  - additive only -- two nullable ADD COLUMNs, no table rewrite, no data copy,
 *    no DELETE; every row keeps its identity and its meaning (NULL parent =
 *    top level, NULL archived_at = not archived);
 *  - no backfill -- there is nothing to backfill: v2 categories are already
 *    top-level, and no v2 item was archived;
 *  - no foreign key on parent_id, so a dangling parent can never block a delete
 *    or cascade into folder_items; the repository enforces parent existence and
 *    cycle-free moves instead (see folderRepo.moveFolder);
 *  - idempotent indexes -- CREATE INDEX IF NOT EXISTS, so a retry after a failed
 *    attempt is a no-op;
 *  - applied by db.migrate() inside one transaction together with
 *    PRAGMA user_version = 3, so a failure rolls the whole step back and leaves
 *    the database at v2 with a readable schema_meta.last_error.
 */
export const MIGRATION_V3_SQL = SCHEMA_V3_SQL;

/**
 * v4 SQL as a pure string: `folders.icon` (the per-category glyph).
 *
 * Why an existing v3 install upgrades safely:
 *  - additive only -- one nullable ADD COLUMN, no rewrite, no data copy;
 *  - no backfill -- NULL means "use the default folder glyph", which is exactly
 *    what every existing category should show until the user picks one;
 *  - no index -- the icon is only read as part of a row that is already being
 *    selected by id or by the tree query, so an index would never be used;
 *  - applied by db.migrate() inside one transaction together with
 *    PRAGMA user_version = 4, so a failure rolls the step back and leaves the
 *    database at v3 with a readable schema_meta.last_error.
 */
export const MIGRATION_V4_SQL = SCHEMA_V4_SQL;

/**
 * v5 SQL as a pure string: `items.favorited_at` (the star, separate from archive).
 *
 * Why an existing v4 install upgrades safely:
 *  - additive only -- one nullable ADD COLUMN plus one index;
 *  - no backfill on purpose: an item that is in the collection but was never
 *    starred must render an EMPTY star, so writing "favourited" for existing rows
 *    would be inventing a choice the user never made. Existing rows read as
 *    not-favourited, which is the truthful state;
 *  - CREATE INDEX IF NOT EXISTS keeps a retry idempotent.
 */
export const MIGRATION_V5_SQL = SCHEMA_V5_SQL;

/**
 * Migration table walked by db.migrate(): migrations[n] has version n + 1.
 * PRAGMA user_version is the cursor (ARCHITECTURE §3.4).
 */
export const MIGRATIONS: readonly Migration[] = [
  { version: 1, name: "initial_schema", sql: MIGRATION_V1_SQL },
  { version: 2, name: "platform_registry", sql: MIGRATION_V2_SQL },
  { version: 3, name: "folder_tree_and_archive", sql: MIGRATION_V3_SQL },
  { version: 4, name: "folder_icon", sql: MIGRATION_V4_SQL },
  { version: 5, name: "item_favorite", sql: MIGRATION_V5_SQL },
];

/** Highest schema version this build knows about. */
export const LATEST_SCHEMA_VERSION: number = MIGRATIONS.reduce(
  (max, migration) => (migration.version > max ? migration.version : max),
  0,
);

/** Migrations still to apply, ascending. Pure, so it can be unit tested later. */
export function pendingMigrations(currentVersion: number): readonly Migration[] {
  return MIGRATIONS.filter((migration) => migration.version > currentVersion).sort(
    (a, b) => a.version - b.version,
  );
}
