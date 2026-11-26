import { FTS_V1_SQL, SCHEMA_V1_SQL } from "./schema";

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
 * Migration table walked by db.migrate(): migrations[n] has version n + 1.
 * PRAGMA user_version is the cursor (ARCHITECTURE §3.4).
 */
export const MIGRATIONS: readonly Migration[] = [
  { version: 1, name: "initial_schema", sql: MIGRATION_V1_SQL },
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
