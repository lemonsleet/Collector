import type { SQLiteDatabase } from "expo-sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { asHandle, insertItem, TestDatabase } from "./__tests__/testSqlite";

/**
 * Archive state (REQUIREMENTS-V2 §6.1, decisions #2).
 *
 * "收藏" and "归档" are views over items.archived_at, not rows in folders, so the
 * whole feature is one axis in itemRepo's WHERE builder. What is locked here:
 *  - the default read is the collection: an archived item leaves the feed;
 *  - archiving is not deleting: the row, its links and its notes survive;
 *  - both operations are idempotent (a double tap must not churn timestamps);
 *  - countSystemCategories() agrees with the two list reads.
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

import { createFolder, addItemsToFolder, listItemsInFolder } from "./folderRepo";
import {
  archiveItem,
  countSystemCategories,
  countVisible,
  favoriteItem,
  getById,
  listRecent,
  restore,
  softDelete,
  unarchiveItem,
} from "./itemRepo";

let db: TestDatabase;

beforeEach(() => {
  db = new TestDatabase();
  holder.db = asHandle(db);
});

afterEach(() => {
  holder.db = null;
  db.close();
});

describe("archive axis", () => {
  it("removes an archived item from the default read and brings it back on unarchive", async () => {
    insertItem(db, "kept");
    insertItem(db, "to-archive");

    expect((await listRecent(50)).map((item) => item.id).sort()).toEqual(["kept", "to-archive"]);

    await archiveItem("to-archive");

    expect((await listRecent(50)).map((item) => item.id)).toEqual(["kept"]);
    expect((await listRecent(50, null, { archived: true })).map((item) => item.id)).toEqual([
      "to-archive",
    ]);
    expect((await getById("to-archive"))?.archivedAt).not.toBeNull();

    await unarchiveItem("to-archive");

    expect((await listRecent(50)).map((item) => item.id).sort()).toEqual(["kept", "to-archive"]);
    expect(await listRecent(50, null, { archived: true })).toEqual([]);
    expect((await getById("to-archive"))?.archivedAt).toBeNull();
  });

  it("never deletes the item, its notes or its category links", async () => {
    insertItem(db, "item-a");
    const folder = await createFolder("工作");
    await addItemsToFolder(folder.id, ["item-a"]);
    db.exec("UPDATE items SET notes = '重要' WHERE id = 'item-a';");

    await archiveItem("item-a");

    expect(db.count("SELECT COUNT(*) AS count FROM items;")).toBe(1);
    expect((await getById("item-a"))?.notes).toBe("重要");
    expect(db.count("SELECT COUNT(*) AS count FROM folder_items;")).toBe(1);
    // Archived, so it leaves the category page too -- but it is still listed
    // under the archive axis of the same category.
    expect(await listItemsInFolder(folder.id)).toEqual([]);
    expect((await listItemsInFolder(folder.id, { archived: true })).map((i) => i.id)).toEqual([
      "item-a",
    ]);
  });

  it("is idempotent in both directions", async () => {
    insertItem(db, "item-a");

    await archiveItem("item-a");
    const first = (await getById("item-a"))?.archivedAt;
    expect(first).not.toBeNull();

    // A second tap must not move the item to the top of the archive.
    await archiveItem("item-a");
    expect((await getById("item-a"))?.archivedAt).toBe(first);

    await unarchiveItem("item-a");
    await unarchiveItem("item-a");
    expect((await getById("item-a"))?.archivedAt).toBeNull();
  });

  it("ignores a soft-deleted item, which belongs to neither system category", async () => {
    insertItem(db, "item-a");
    await softDelete("item-a");

    await archiveItem("item-a");
    expect(await getById("item-a")).toBeNull();
    expect(await listRecent(50, null, { archived: true })).toEqual([]);
    expect(await countSystemCategories()).toEqual({ saved: 0, archived: 0 });

    // Restore brings it back as an unarchived, unstarred item.
    await restore("item-a");
    expect((await getById("item-a"))?.archivedAt).toBeNull();
    expect(await countSystemCategories()).toEqual({ saved: 0, archived: 0 });
  });
});

describe("countSystemCategories", () => {
  it("counts the two system categories and excludes soft-deleted rows", async () => {
    insertItem(db, "saved-1");
    insertItem(db, "saved-2");
    insertItem(db, "archived-1", { archived: true });
    insertItem(db, "deleted-1", { deleted: true });
    insertItem(db, "deleted-and-archived", { deleted: true, archived: true });
    await favoriteItem("saved-1");
    await favoriteItem("saved-2");
    await favoriteItem("deleted-1");

    // 收藏 is the star set (owner, 2026-11-29), so only the two starred rows count;
    // the feed's own count is a different number and lives in the header.
    expect(await countSystemCategories()).toEqual({ saved: 2, archived: 1 });
    expect(await countVisible({})).toBe(2);
    expect(await countVisible({ archived: true })).toBe(1);

    await archiveItem("saved-1");
    // Archiving does not remove the star: the item is in both sets now.
    expect(await countSystemCategories()).toEqual({ saved: 2, archived: 2 });
  });

  it("lists a starred item in 收藏 even after it is archived", async () => {
    insertItem(db, "item-a");
    await favoriteItem("item-a");
    await archiveItem("item-a");

    const saved = await listRecent(50, null, { favorited: true, anyArchiveState: true });
    expect(saved.map((item) => item.id)).toEqual(["item-a"]);
    // ...and it is still in 归档, because the axes are orthogonal.
    expect((await listRecent(50, null, { archived: true })).map((item) => item.id)).toEqual([
      "item-a",
    ]);
    // Unarchiving must not lose the star either.
    await unarchiveItem("item-a");
    expect((await listRecent(50, null, { favorited: true, anyArchiveState: true })).length).toBe(1);
  });

  it("leaves unstarred items out of 收藏", async () => {
    insertItem(db, "starred");
    insertItem(db, "plain");
    await favoriteItem("starred");

    const saved = await listRecent(50, null, { favorited: true, anyArchiveState: true });
    expect(saved.map((item) => item.id)).toEqual(["starred"]);
  });

  it("reports zeroes for an empty collection", async () => {
    expect(await countSystemCategories()).toEqual({ saved: 0, archived: 0 });
  });
});
