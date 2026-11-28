import { DatabaseSync } from "node:sqlite";
import type { SQLiteDatabase } from "expo-sqlite";

import {
  MIGRATION_V1_SQL,
  MIGRATION_V2_SQL,
  MIGRATION_V3_SQL,
  MIGRATION_V4_SQL,
  MIGRATION_V5_SQL,
} from "../migrations";

/**
 * Real SQLite for repository tests, not a hand-written fake.
 *
 * The behaviour under test (recursive subtree reads, cascade deletes, the
 * archive axis, tag counting) IS SQL, so a fake would only prove that the fake
 * works. expo-sqlite is replaced through the `../database` module boundary; this
 * adapter implements the four async methods the repositories call, with the
 * same positional/array binding rules.
 *
 * Lives under `__tests__/` on purpose: vitest's default include only collects
 * `*.test.ts`, so this file is never run as a suite, and nothing in the app
 * imports it (no node:sqlite in a shipped bundle).
 */

export type Bind = string | number | bigint | null | Uint8Array;

/** Schema SQL in migration order; tests assert against the shipped DDL. */
export const MIGRATION_SQL_IN_ORDER = [
  MIGRATION_V1_SQL,
  MIGRATION_V2_SQL,
  MIGRATION_V3_SQL,
  MIGRATION_V4_SQL,
  MIGRATION_V5_SQL,
] as const;

export class TestDatabase {
  private readonly engine: DatabaseSync;

  /** `upTo` applies only the first N migrations (v1 = 1, v2 = 2, ...). */
  constructor(upTo: number = MIGRATION_SQL_IN_ORDER.length) {
    this.engine = new DatabaseSync(":memory:");
    for (const sql of MIGRATION_SQL_IN_ORDER.slice(0, upTo)) {
      this.engine.exec(sql);
    }
  }

  /** Raw engine, for the migration test that must inspect pragmas. */
  get raw(): DatabaseSync {
    return this.engine;
  }

  private static binds(params: readonly unknown[]): Bind[] {
    const flat =
      params.length === 1 && Array.isArray(params[0]) ? (params[0] as unknown[]) : [...params];
    return flat as Bind[];
  }

  exec(sql: string, ...params: readonly unknown[]): void {
    this.engine.prepare(sql).run(...TestDatabase.binds(params));
  }

  count(sql: string, ...params: readonly unknown[]): number {
    const row = this.engine.prepare(sql).get(...TestDatabase.binds(params));
    if (row === undefined) {
      return 0;
    }
    const value = (row as Record<string, unknown>).count;
    return typeof value === "number" ? value : Number(value ?? 0);
  }

  async runAsync(
    sql: string,
    ...params: readonly unknown[]
  ): Promise<{ changes: number; lastInsertRowId: number }> {
    const info = this.engine.prepare(sql).run(...TestDatabase.binds(params));
    return { changes: Number(info.changes), lastInsertRowId: Number(info.lastInsertRowid) };
  }

  async getFirstAsync<T>(sql: string, ...params: readonly unknown[]): Promise<T | null> {
    const row = this.engine.prepare(sql).get(...TestDatabase.binds(params));
    return row === undefined ? null : (row as T);
  }

  async getAllAsync<T>(sql: string, ...params: readonly unknown[]): Promise<T[]> {
    return this.engine.prepare(sql).all(...TestDatabase.binds(params)) as T[];
  }

  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    this.engine.exec("BEGIN");
    try {
      await task();
      this.engine.exec("COMMIT");
    } catch (cause) {
      this.engine.exec("ROLLBACK");
      throw cause;
    }
  }

  close(): void {
    this.engine.close();
  }
}

/** Insert one visible item; `savedAt` defaults to a fixed value for stable order. */
export function insertItem(
  db: TestDatabase,
  id: string,
  options: {
    platform?: string;
    savedAt?: number;
    deleted?: boolean;
    archived?: boolean;
  } = {},
): void {
  const savedAt = options.savedAt ?? 1_700_000_000_000;
  db.exec(
    "INSERT INTO items (id, platform, url_canonical, url_raw, content_type, origin, status, " +
      "saved_at, updated_at, deleted_at, archived_at) " +
      "VALUES (?, ?, ?, ?, 'video', '[\"manual\"]', 'ready', ?, ?, ?, ?);",
    id,
    options.platform ?? "bilibili",
    "https://example.com/" + id,
    "https://example.com/" + id,
    savedAt,
    savedAt,
    options.deleted === true ? savedAt : null,
    options.archived === true ? savedAt : null,
  );
}

/** Point the repositories at one in-memory database. */
export function asHandle(db: TestDatabase): SQLiteDatabase {
  return db as unknown as SQLiteDatabase;
}
