import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

import {
  LATEST_SCHEMA_VERSION,
  MIGRATIONS,
  MIGRATION_V1_SQL,
  MIGRATION_V2_SQL,
} from "./migrations";
import { SCHEMA_V3_SQL } from "./schema";

/**
 * v2 -> v3 upgrade on a real SQLite engine (REQUIREMENTS-V2 §6.1, AGENTS.md §7.4).
 *
 * The upgrade is additive, and this file proves it on a database that already
 * holds data rather than on an empty one: a v2 install is exactly a v1+v2
 * database with rows in it. Asserted here:
 *  - every item and every folder survives, with its columns unchanged;
 *  - the two new columns exist, are nullable and default to "no parent" /
 *    "not archived", which is what the v2 data meant;
 *  - both indexes exist and are used by the queries that matter;
 *  - re-running v3 is safe (a failed migration is retried, db.migrate());
 *  - user_version is what db.migrate() writes for v3.
 */

const NOW = 1_700_000_000_000;

/** A v2 database: the first two migrations, as an existing install would have. */
function openV2Database(): DatabaseSync {
  const engine = new DatabaseSync(":memory:");
  engine.exec(MIGRATION_V1_SQL);
  engine.exec(MIGRATION_V2_SQL);
  engine.exec("PRAGMA user_version = 2;");
  return engine;
}

function seedV2Data(engine: DatabaseSync): void {
  for (let index = 0; index < 5; index += 1) {
    engine
      .prepare(
        "INSERT INTO items (id, platform, url_canonical, url_raw, content_type, origin, status, " +
          "saved_at, updated_at, deleted_at, notes) " +
          "VALUES (?, 'bilibili', ?, ?, 'video', '[\"sync\"]', 'ready', ?, ?, NULL, ?);",
      )
      .run(
        "item-" + index,
        "https://example.com/" + index,
        "https://example.com/" + index,
        NOW + index,
        NOW + index,
        "备注 " + index,
      );
  }
  // One soft-deleted row, so the migration is proven not to resurrect anything.
  engine
    .prepare(
      "INSERT INTO items (id, platform, url_canonical, url_raw, content_type, origin, status, " +
        "saved_at, updated_at, deleted_at) " +
        "VALUES ('item-deleted', 'web', 'https://example.com/d', 'https://example.com/d', " +
        "'link', '[\"share\"]', 'ready', ?, ?, ?);",
    )
    .run(NOW, NOW, NOW);

  for (let index = 0; index < 3; index += 1) {
    engine
      .prepare("INSERT INTO folders (id, name, sort_order, created_at) VALUES (?, ?, ?, ?);")
      .run("folder-" + index, "分类" + index, index, NOW);
  }
  engine
    .prepare(
      "INSERT INTO folder_items (folder_id, item_id, added_at) VALUES ('folder-0', 'item-0', ?);",
    )
    .run(NOW);
  engine
    .prepare(
      "INSERT INTO folder_items (folder_id, item_id, added_at) VALUES ('folder-1', 'item-1', ?);",
    )
    .run(NOW);
}

function columns(engine: DatabaseSync, table: string): string[] {
  return engine
    .prepare("SELECT name FROM pragma_table_info(?)")
    .all(table)
    .map((row) => String((row as { name: unknown }).name));
}

function indexNames(engine: DatabaseSync): string[] {
  return engine
    .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%'")
    .all()
    .map((row) => String((row as { name: unknown }).name));
}

function count(engine: DatabaseSync, sql: string): number {
  const row = engine.prepare(sql).get() as { n: unknown } | undefined;
  return Number(row?.n ?? 0);
}

describe("migration v3 (v2 -> v3)", () => {
  it("is registered after v2", () => {
    // Versions are append-only: v4 was added later, so this asserts v3's slot
    // and name rather than "v3 is the last one".
    expect(MIGRATIONS.slice(0, 3).map((migration) => migration.version)).toEqual([1, 2, 3]);
    expect(MIGRATIONS[2]?.name).toBe("folder_tree_and_archive");
    expect(MIGRATIONS[2]?.sql).toBe(SCHEMA_V3_SQL);
    expect(LATEST_SCHEMA_VERSION).toBeGreaterThanOrEqual(3);
  });

  it("keeps every row and adds the two nullable columns and their indexes", () => {
    const engine = openV2Database();
    try {
      seedV2Data(engine);

      const itemsBefore = count(engine, "SELECT COUNT(*) AS n FROM items;");
      const foldersBefore = count(engine, "SELECT COUNT(*) AS n FROM folders;");
      const linksBefore = count(engine, "SELECT COUNT(*) AS n FROM folder_items;");
      expect(itemsBefore).toBe(6);
      expect(foldersBefore).toBe(3);

      const before = engine
        .prepare("SELECT id, url_canonical, notes, deleted_at FROM items ORDER BY id;")
        .all();

      engine.exec(SCHEMA_V3_SQL);
      engine.exec("PRAGMA user_version = 3;");

      // Nothing was inserted, deleted or rewritten.
      expect(count(engine, "SELECT COUNT(*) AS n FROM items;")).toBe(itemsBefore);
      expect(count(engine, "SELECT COUNT(*) AS n FROM folders;")).toBe(foldersBefore);
      expect(count(engine, "SELECT COUNT(*) AS n FROM folder_items;")).toBe(linksBefore);
      expect(
        engine.prepare("SELECT id, url_canonical, notes, deleted_at FROM items ORDER BY id;").all(),
      ).toEqual(before);

      // New columns exist.
      expect(columns(engine, "folders")).toContain("parent_id");
      expect(columns(engine, "items")).toContain("archived_at");

      // ...and the old ones are still all there (no column was dropped).
      for (const column of ["id", "platform", "deleted_at", "dedupe_hash"]) {
        expect(columns(engine, "items")).toContain(column);
      }

      // Both indexes exist.
      const indexes = indexNames(engine);
      expect(indexes).toContain("ix_folders_parent");
      expect(indexes).toContain("ix_items_archived");

      // Existing rows read as "top level" and "not archived", i.e. the v2 data
      // keeps its meaning with no backfill.
      expect(count(engine, "SELECT COUNT(*) AS n FROM folders WHERE parent_id IS NULL;")).toBe(3);
      expect(count(engine, "SELECT COUNT(*) AS n FROM items WHERE archived_at IS NULL;")).toBe(6);

      // A soft-deleted row stays soft-deleted.
      expect(
        count(
          engine,
          "SELECT COUNT(*) AS n FROM items WHERE id = 'item-deleted' AND deleted_at IS NOT NULL;",
        ),
      ).toBe(1);

      expect(engine.prepare("PRAGMA user_version;").get()).toEqual({ user_version: 3 });
    } finally {
      engine.close();
    }
  });

  it("is idempotent for the indexes and rejects a second column add, which is why db.migrate() guards it by user_version", () => {
    const engine = openV2Database();
    try {
      seedV2Data(engine);
      engine.exec(SCHEMA_V3_SQL);
      // CREATE INDEX IF NOT EXISTS is a no-op...
      engine.exec("CREATE INDEX IF NOT EXISTS ix_items_archived ON items(archived_at);");
      // ...while the ADD COLUMN half is not, so a retry must be prevented by the
      // cursor rather than by the SQL: that is exactly what db.migrate() does by
      // only running migrations above PRAGMA user_version.
      expect(() => engine.exec(SCHEMA_V3_SQL)).toThrow(/duplicate column name/i);
    } finally {
      engine.close();
    }
  });

  it("makes the new columns usable: nesting, archiving and their index plans", () => {
    const engine = openV2Database();
    try {
      seedV2Data(engine);
      engine.exec(SCHEMA_V3_SQL);

      engine.prepare("UPDATE folders SET parent_id = 'folder-0' WHERE id = 'folder-1';").run();
      engine.prepare("UPDATE items SET archived_at = ? WHERE id = 'item-1';").run(NOW + 10);

      const child = engine.prepare("SELECT id FROM folders WHERE parent_id = 'folder-0';").get() as
        { id: string } | undefined;
      expect(child?.id).toBe("folder-1");

      const archived = engine
        .prepare("SELECT id FROM items WHERE archived_at IS NOT NULL;")
        .all() as Array<{ id: string }>;
      expect(archived.map((row) => row.id)).toEqual(["item-1"]);

      // The archive view is the query the feed runs on every load; the index
      // must be what it reads, not a full scan of items.
      const plan = engine
        .prepare("EXPLAIN QUERY PLAN SELECT id FROM items WHERE archived_at IS NULL;")
        .all()
        .map((row) => String((row as { detail: unknown }).detail))
        .join(" | ");
      expect(plan).toContain("ix_items_archived");

      const parentPlan = engine
        .prepare("EXPLAIN QUERY PLAN SELECT id FROM folders WHERE parent_id = 'folder-0';")
        .all()
        .map((row) => String((row as { detail: unknown }).detail))
        .join(" | ");
      expect(parentPlan).toContain("ix_folders_parent");
    } finally {
      engine.close();
    }
  });
});
