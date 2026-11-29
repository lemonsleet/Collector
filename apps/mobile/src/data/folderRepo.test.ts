import { DatabaseSync } from "node:sqlite";
import type { SQLiteDatabase } from "expo-sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  MIGRATION_V1_SQL,
  MIGRATION_V2_SQL,
  MIGRATION_V3_SQL,
  MIGRATION_V4_SQL,
  MIGRATION_V5_SQL,
} from "./migrations";

/**
 * Folder repository tests against a real SQLite engine (node:sqlite), not a
 * hand-written fake: the delete and filter behaviour under test IS SQL, so a
 * fake would only prove that the fake works.
 *
 * expo-sqlite is replaced through the `./database` module boundary; the adapter
 * below implements the four expo methods the repositories call. The schema is
 * imported from the app's own v1 DDL, so the test cannot drift from production.
 */

const holder = vi.hoisted(() => ({ db: null as SQLiteDatabase | null }));

vi.mock("./database", () => ({
  getDatabase: async (): Promise<SQLiteDatabase> => {
    if (holder.db === null) {
      throw new Error("test database is not open");
    }
    return holder.db;
  },
}));

import {
  addItemsToFolder,
  addItemsToFolders,
  createFolder,
  deleteFolder,
  FolderNameError,
  listFolders,
  listFoldersForItem,
  listItemsInFolder,
  normalizeFolderName,
  removeItemFromFolder,
  renameFolder,
} from "./folderRepo";
import { countVisible, listRecent } from "./itemRepo";

type Bind = string | number | bigint | null | Uint8Array;

/** Minimal expo-sqlite surface: async methods, positional or array bindings. */
class TestDatabase {
  private readonly engine: DatabaseSync;

  constructor() {
    this.engine = new DatabaseSync(":memory:");
    // Every migration, in order: the repositories are written against the latest
    // schema, and a test that stopped at v1 would pass while the real database
    // (folders.parent_id, items.archived_at) rejects the same SQL.
    for (const sql of [
      MIGRATION_V1_SQL,
      MIGRATION_V2_SQL,
      MIGRATION_V3_SQL,
      MIGRATION_V4_SQL,
      MIGRATION_V5_SQL,
    ]) {
      this.engine.exec(sql);
    }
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

let db: TestDatabase;

function archiveRow(id: string): void {
  const now = Date.now();
  db.exec("UPDATE items SET archived_at = ?, updated_at = ? WHERE id = ?;", now, now, id);
}

function insertItem(id: string, platform = "bilibili", deleted = false): void {
  const now = Date.now();
  db.exec(
    "INSERT INTO items (id, platform, url_canonical, url_raw, content_type, origin, status, " +
      "saved_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, 'video', '[\"sync\"]', 'ready', ?, ?, ?);",
    // (origin stays valid JSON even though only id presence matters here)
    id,
    platform,
    "https://example.com/" + id,
    "https://example.com/" + id,
    now,
    now,
    deleted ? now : null,
  );
}

function itemCount(): number {
  return db.count("SELECT COUNT(*) AS count FROM items;");
}

beforeEach(() => {
  db = new TestDatabase();
  holder.db = db as unknown as SQLiteDatabase;
});

afterEach(() => {
  holder.db = null;
  db.close();
});

describe("deleteFolder", () => {
  it("keeps every item and only removes the category and its links", async () => {
    insertItem("item-a");
    insertItem("item-b");
    insertItem("item-c", "bilibili", true);

    const work = await createFolder("工作");
    const study = await createFolder("学习");
    await addItemsToFolder(work.id, ["item-a", "item-b"]);
    await addItemsToFolder(study.id, ["item-a"]);

    const itemsBefore = itemCount();
    const visibleBefore = await countVisible({});
    expect(itemsBefore).toBe(3);
    expect(visibleBefore).toBe(2);

    await deleteFolder(work.id);

    // The assertion behind "删分类不删条目": no item row was touched.
    expect(itemCount()).toBe(itemsBefore);
    expect(await countVisible({})).toBe(visibleBefore);
    expect(db.count("SELECT COUNT(*) AS count FROM items WHERE id = 'item-a';")).toBe(1);
    expect(db.count("SELECT COUNT(*) AS count FROM items WHERE id = 'item-b';")).toBe(1);
    // Only the deleted category's links are gone; the other category keeps its own.
    expect(
      db.count("SELECT COUNT(*) AS count FROM folder_items WHERE folder_id = ?;", work.id),
    ).toBe(0);
    expect(await listFoldersForItem("item-a")).toHaveLength(1);
    expect((await listFolders())[0]?.name).toBe("学习");
    expect((await listFolders())[0]?.itemCount).toBe(1);
  });
});

describe("folder membership", () => {
  it("is idempotent and ignores missing or soft-deleted items", async () => {
    insertItem("item-a");
    insertItem("item-b", "bilibili", true);
    const folder = await createFolder("稍后看");

    expect(await addItemsToFolder(folder.id, ["item-a", "item-a"])).toBe(1);
    expect(await addItemsToFolder(folder.id, ["item-a"])).toBe(0);
    expect(await addItemsToFolder(folder.id, ["item-b", "missing"])).toBe(0);
    expect(
      db.count("SELECT COUNT(*) AS count FROM folder_items WHERE folder_id = ?;", folder.id),
    ).toBe(1);

    expect(await removeItemFromFolder(folder.id, "item-a")).toBe(true);
    expect(await removeItemFromFolder(folder.id, "item-a")).toBe(false);
    expect(itemCount()).toBe(2);
  });

  it("adds one batch to several categories in one call", async () => {
    insertItem("item-a");
    insertItem("item-b");
    const first = await createFolder("A");
    const second = await createFolder("B");

    expect(await addItemsToFolders([first.id, second.id], ["item-a", "item-b"])).toBe(4);
    expect((await listFoldersForItem("item-a")).map((folder) => folder.name).sort()).toEqual([
      "A",
      "B",
    ]);
  });
});

describe("folder names", () => {
  it("trims and collapses whitespace", async () => {
    expect(normalizeFolderName("  AI   学习  ")).toBe("AI 学习");
    const folder = await createFolder("  AI   学习  ");
    expect(folder.name).toBe("AI 学习");
  });

  it("rejects empty, over-long and duplicate names with a code", async () => {
    await createFolder("AI");

    await expect(createFolder("   ")).rejects.toMatchObject({ code: "empty" });
    await expect(createFolder("x".repeat(41))).rejects.toMatchObject({ code: "too_long" });
    await expect(createFolder("ai")).rejects.toMatchObject({ code: "duplicate" });

    const other = await createFolder("其他");
    await expect(renameFolder(other.id, "AI")).rejects.toBeInstanceOf(FolderNameError);
    await expect(renameFolder(other.id, "")).rejects.toMatchObject({ code: "empty" });
  });

  it("accepts exactly 40 code points", async () => {
    const folder = await createFolder("😀".repeat(40));
    expect(Array.from(folder.name)).toHaveLength(40);
    await expect(createFolder("😀".repeat(41))).rejects.toMatchObject({ code: "too_long" });
  });
});

describe("combined platform + folder filter", () => {
  it("returns the intersection and never duplicates a multi-category item", async () => {
    insertItem("bili-a", "bilibili");
    insertItem("bili-b", "bilibili");
    insertItem("web-a", "web");
    const folder = await createFolder("AI学习");
    const other = await createFolder("其他");
    // One item linked to two categories must still appear exactly once.
    await addItemsToFolders([folder.id, other.id], ["bili-a", "bili-b", "web-a"]);

    const rows = await listRecent(50, null, { platform: "bilibili", folderId: folder.id });
    expect(rows.map((row) => row.id)).toEqual(["bili-b", "bili-a"]);
    expect(await countVisible({ platform: "bilibili", folderId: folder.id })).toBe(2);
    expect(await countVisible({ folderId: folder.id })).toBe(3);
    expect(await countVisible({ platform: "web", folderId: folder.id })).toBe(1);
    expect(await countVisible({ platform: "web", folderId: other.id })).toBe(1);

    // Same timestamp for all three rows, so the tie-break is id DESC.
    expect((await listItemsInFolder(folder.id)).map((row) => row.id)).toEqual([
      "web-a",
      "bili-b",
      "bili-a",
    ]);
  });
});

/**
 * Owner, 2026-11-29: "分类详情中，只要数据加入到某个分类，不论有没有归档都显示".
 *
 * A category is a place the user filed something. Whether the item is ALSO
 * archived is a different question, and hiding it from its own category made the
 * category look like the data had been lost.
 */
describe("a category ignores the archive axis", () => {
  it("lists archived and unarchived items filed in it", async () => {
    insertItem("kept");
    insertItem("archived");
    const folder = await createFolder("稍后看");
    await addItemsToFolder(folder.id, ["kept", "archived"]);
    archiveRow("archived");

    // The default read is the collection: an archived row is not in it.
    expect((await listItemsInFolder(folder.id)).map((row) => row.id)).toEqual(["kept"]);

    // The category page asks for both states at once.
    expect(
      (await listItemsInFolder(folder.id, { anyArchiveState: true })).map((row) => row.id).sort(),
    ).toEqual(["archived", "kept"]);
  });

  it("still honours the axis when it is asked for explicitly", async () => {
    insertItem("kept");
    insertItem("archived");
    const folder = await createFolder("稍后看");
    await addItemsToFolder(folder.id, ["kept", "archived"]);
    archiveRow("archived");

    // The archive VIEW is still a view: asking for archived rows returns them.
    expect(
      (await listItemsInFolder(folder.id, { archived: true })).map((row) => row.id),
    ).toEqual(["archived"]);
  });
});
