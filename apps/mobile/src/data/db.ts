import { BUILTIN_PLATFORMS } from "@collector/core";
import * as SQLite from "expo-sqlite";

import { LATEST_SCHEMA_VERSION, pendingMigrations } from "./migrations";
import { platformSeedSql } from "./schema";

/** App-private database file name. */
export const DATABASE_NAME = "collector.db";

/**
 * Open (creating when missing) the app database and apply pending migrations.
 *
 * PRAGMA foreign_keys is per-connection and must be set outside a transaction, so it
 * runs before migrate(). WAL keeps reads usable while an enrich job writes.
 */
export async function openDatabase(name: string = DATABASE_NAME): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync(name);
  await db.execAsync("PRAGMA journal_mode = WAL;");
  await db.execAsync("PRAGMA foreign_keys = ON;");
  await migrate(db);
  await syncBuiltinPlatforms(db);
  return db;
}

/**
 * Re-assert the built-in platform rows once per launch (ARCHITECTURE §3.6).
 *
 * The v2 migration seeds the registry, but a build that ADDS a built-in platform
 * must not need a new schema version just to insert one row: this runs the same
 * INSERT OR IGNORE seed, so new built-ins appear on upgraded installs while
 * existing rows -- including a platform the user disabled -- are left untouched.
 * It is data, not schema, so it stays outside the migration cursor.
 */
async function syncBuiltinPlatforms(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(platformSeedSql(BUILTIN_PLATFORMS));
}

/**
 * Apply every migration above PRAGMA user_version (ARCHITECTURE §3.4).
 *
 * Each migration runs in a single transaction. A failure rolls that migration back,
 * records a readable reason in schema_meta.last_error and rethrows, so the app can
 * show an error page instead of a white screen.
 *
 * @returns the schema version after migrating.
 * @throws when the database is newer than the build, or a migration fails.
 */
export async function migrate(db: SQLite.SQLiteDatabase): Promise<number> {
  const currentVersion = await readUserVersion(db);

  if (currentVersion > LATEST_SCHEMA_VERSION) {
    throw new Error(
      "database schema v" + currentVersion + " is newer than app schema v" + LATEST_SCHEMA_VERSION,
    );
  }

  for (const migration of pendingMigrations(currentVersion)) {
    try {
      await db.withTransactionAsync(async () => {
        await db.execAsync(migration.sql);
        // PRAGMA takes no bind parameters; the value is a code constant, not input.
        await db.execAsync("PRAGMA user_version = " + migration.version + ";");
      });
    } catch (cause) {
      const message =
        "migration v" + migration.version + " (" + migration.name + ") failed: " + describe(cause);
      await recordMigrationFailure(db, message);
      throw new Error(message, { cause });
    }
  }

  return LATEST_SCHEMA_VERSION;
}

async function readUserVersion(db: SQLite.SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
  return row?.user_version ?? 0;
}

async function recordMigrationFailure(db: SQLite.SQLiteDatabase, message: string): Promise<void> {
  try {
    await db.runAsync(
      "INSERT INTO schema_meta (key, value) VALUES (?, ?) " +
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value;",
      ["last_error", message],
    );
  } catch {
    // schema_meta does not exist when the very first migration itself fails.
  }
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
