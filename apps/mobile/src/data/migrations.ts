import { BUILTIN_PLATFORMS } from "@collector/core";

import { FTS_V1_SQL, SCHEMA_V1_SQL, SCHEMA_V2_SQL, platformSeedSql } from "./schema";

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
 * Migration table walked by db.migrate(): migrations[n] has version n + 1.
 * PRAGMA user_version is the cursor (ARCHITECTURE §3.4).
 */
export const MIGRATIONS: readonly Migration[] = [
  { version: 1, name: "initial_schema", sql: MIGRATION_V1_SQL },
  { version: 2, name: "platform_registry", sql: MIGRATION_V2_SQL },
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
