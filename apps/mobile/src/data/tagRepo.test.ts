import type { SQLiteDatabase } from "expo-sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { asHandle, insertItem, TestDatabase } from "./__tests__/testSqlite";

/**
 * Tag repository (REQUIREMENTS-V2 §6.1, decision #5: users create tags).
 *
 * Two invariants are worth a real database here:
 *  - a tag edit must never promote or destroy the AI review queue
 *    (confirmed = 0 rows, ARCHITECTURE §9.3-3);
 *  - deleting a tag removes links only -- `items` is never written.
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

import { applyAiTags } from "./itemRepo";
import {
  createTag,
  deleteTag,
  getTag,
  listItemsByTag,
  listItemsByTagPage,
  listTags,
  listTagsForItem,
  listTagsForItems,
  normalizeTagName,
  renameTag,
  setItemTags,
  TAG_NAME_MAX_LENGTH,
  TagNameError,
} from "./tagRepo";

let db: TestDatabase;

beforeEach(() => {
  db = new TestDatabase();
  holder.db = asHandle(db);
});

afterEach(() => {
  holder.db = null;
  db.close();
});

function tagCount(): number {
  return db.count("SELECT COUNT(*) AS count FROM tags;");
}

describe("tag names", () => {
  it("trims, collapses whitespace and caps at 30 code points", async () => {
    expect(normalizeTagName("  AI   学习  ")).toBe("AI 学习");
    expect((await createTag("  AI   学习  ")).name).toBe("AI 学习");

    await expect(createTag("   ")).rejects.toMatchObject({ code: "empty" });
    await expect(createTag("x".repeat(TAG_NAME_MAX_LENGTH + 1))).rejects.toMatchObject({
      code: "too_long",
    });
    // An emoji counts as one code point, like the folder name rule.
    const emoji = await createTag("😀".repeat(TAG_NAME_MAX_LENGTH));
    expect(Array.from(emoji.name)).toHaveLength(TAG_NAME_MAX_LENGTH);
    await expect(createTag("😀".repeat(TAG_NAME_MAX_LENGTH + 1))).rejects.toMatchObject({
      code: "too_long",
    });
  });

  it("creates user tags, dedupes case-insensitively and returns the existing row", async () => {
    const first = await createTag("React");
    expect(first.kind).toBe("user");
    expect(first.itemCount).toBe(0);

    // Retyping an existing tag is the common case in a text field: it returns
    // that tag instead of failing or creating "react" beside "React".
    const again = await createTag("react");
    expect(again.id).toBe(first.id);
    expect(tagCount()).toBe(1);
  });

  it("renames a tag and rejects a clash with another tag", async () => {
    const first = await createTag("React");
    const second = await createTag("Vue");

    await renameTag(second.id, "前端");
    expect((await getTag(second.id))?.name).toBe("前端");

    await expect(renameTag(first.id, "前端")).rejects.toBeInstanceOf(TagNameError);
    await expect(renameTag(first.id, "前端")).rejects.toMatchObject({ code: "duplicate" });
    await expect(renameTag("nope", "随便")).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("setItemTags / listTagsForItem", () => {
  it("replaces the confirmed set and keeps the item", async () => {
    insertItem(db, "item-a");
    const react = await createTag("React");
    const ts = await createTag("TypeScript");

    await setItemTags("item-a", [react.id, ts.id]);
    expect((await listTagsForItem("item-a")).map((tag) => tag.name)).toEqual([
      "React",
      "TypeScript",
    ]);

    await setItemTags("item-a", [ts.id]);
    expect((await listTagsForItem("item-a")).map((tag) => tag.name)).toEqual(["TypeScript"]);
    expect(db.count("SELECT COUNT(*) AS count FROM items;")).toBe(1);

    await setItemTags("item-a", []);
    expect(await listTagsForItem("item-a")).toEqual([]);
  });

  it("skips unknown tag ids and duplicates instead of writing dangling links", async () => {
    insertItem(db, "item-a");
    const react = await createTag("React");

    await setItemTags("item-a", [react.id, react.id, "missing"]);
    expect(db.count("SELECT COUNT(*) AS count FROM item_tags;")).toBe(1);
    expect((await listTagsForItem("item-a")).map((tag) => tag.name)).toEqual(["React"]);
  });

  it("leaves the unconfirmed AI review queue alone", async () => {
    insertItem(db, "item-a");
    await applyAiTags("item-a", [], ["游戏"]);
    expect(db.count("SELECT COUNT(*) AS count FROM item_tags WHERE confirmed = 0;")).toBe(1);

    const react = await createTag("React");
    await setItemTags("item-a", [react.id]);

    // The user's edit replaced only the confirmed rows...
    expect(db.count("SELECT COUNT(*) AS count FROM item_tags WHERE confirmed = 0;")).toBe(1);
    // ...and the untouched proposal is still not part of the item's tag set.
    expect((await listTagsForItem("item-a")).map((tag) => tag.name)).toEqual(["React"]);
  });

  it("promotes a proposal the user actually picks", async () => {
    insertItem(db, "item-a");
    await applyAiTags("item-a", [], ["游戏"]);
    const proposed = await db.getFirstAsync<{ id: string }>(
      "SELECT id FROM tags WHERE name = '游戏' LIMIT 1;",
    );
    expect(proposed).not.toBeNull();

    // Choosing the proposed tag is the user adopting it: the row must flip to
    // confirmed = 1 rather than staying an unconfirmed guess.
    await setItemTags("item-a", [proposed?.id ?? ""]);

    expect((await listTagsForItem("item-a")).map((tag) => tag.name)).toEqual(["游戏"]);
    expect(db.count("SELECT COUNT(*) AS count FROM item_tags WHERE confirmed = 0;")).toBe(0);
    expect((await listTags()).map((tag) => tag.name)).toEqual(["游戏"]);
  });
});

describe("applyAiTags", () => {
  it("confirms in-vocabulary tags so auto-organize actually adds tags", async () => {
    insertItem(db, "item-a");

    await applyAiTags("item-a", ["sqlite", "教程"], []);

    // Owner, 2026-11-29: "ai整理需要支持能够自动给内容添加标签". Before this the
    // model's own tags were parsed and then thrown away, so the tag page stayed
    // empty no matter how many items were organized.
    expect((await listTagsForItem("item-a")).map((tag) => tag.name).sort()).toEqual([
      "sqlite",
      "教程",
    ]);
    expect((await listTags()).map((tag) => tag.name).sort()).toEqual(["sqlite", "教程"]);
    expect(db.count("SELECT COUNT(*) AS count FROM item_tags WHERE confirmed = 0;")).toBe(0);
  });

  it("keeps out-of-vocabulary tags as an unconfirmed proposal", async () => {
    insertItem(db, "item-a");

    await applyAiTags("item-a", ["sqlite"], ["数码"]);

    expect((await listTagsForItem("item-a")).map((tag) => tag.name)).toEqual(["sqlite"]);
    // The invented tag is queued, never counted as part of the vocabulary.
    expect((await listTags()).map((tag) => tag.name)).toEqual(["sqlite"]);
    expect(db.count("SELECT COUNT(*) AS count FROM item_tags WHERE confirmed = 0;")).toBe(1);
  });

  it("replaces its own rows on re-organize but never a manual tag", async () => {
    insertItem(db, "item-a");
    const mine = await createTag("我的标签");
    await setItemTags("item-a", [mine.id]);
    await applyAiTags("item-a", ["sqlite"], []);

    await applyAiTags("item-a", ["教程"], []);

    expect((await listTagsForItem("item-a")).map((tag) => tag.name).sort()).toEqual([
      "我的标签",
      "教程",
    ]);
  });

  it("does not demote a tag the user already confirmed by hand", async () => {
    insertItem(db, "item-a");
    const mine = await createTag("游戏");
    await setItemTags("item-a", [mine.id]);

    // The model proposes the same name as an out-of-vocabulary guess.
    await applyAiTags("item-a", [], ["游戏"]);

    expect((await listTagsForItem("item-a")).map((tag) => tag.name)).toEqual(["游戏"]);
    expect(db.count("SELECT COUNT(*) AS count FROM item_tags WHERE confirmed = 0;")).toBe(0);
  });
});

describe("listTags", () => {
  it("counts visible items per tag, most used first, proposals excluded", async () => {
    insertItem(db, "item-a");
    insertItem(db, "item-b");
    insertItem(db, "item-c", { deleted: true });

    const react = await createTag("React");
    const vue = await createTag("Vue");
    await setItemTags("item-a", [react.id]);
    await setItemTags("item-b", [react.id, vue.id]);
    // A soft-deleted item must not inflate a count.
    await setItemTags("item-c", [vue.id]);

    const tags = await listTags();
    expect(tags.map((tag) => [tag.name, tag.itemCount])).toEqual([
      ["React", 2],
      ["Vue", 1],
    ]);

    // An unconfirmed proposal is not part of the vocabulary yet.
    await applyAiTags("item-a", [], ["游戏"]);
    expect((await listTags()).map((tag) => tag.name)).toEqual(["React", "Vue"]);
  });

  it("lists a user tag nothing uses yet, so it can still be renamed or deleted", async () => {
    const created = await createTag("React");
    expect((await listTags()).map((tag) => [tag.name, tag.itemCount])).toEqual([["React", 0]]);
    expect((await getTag(created.id))?.name).toBe("React");
  });
});

describe("listTagsForItems", () => {
  it("groups confirmed tags per item in one read and omits untagged items", async () => {
    insertItem(db, "item-a");
    insertItem(db, "item-b");
    insertItem(db, "item-c");

    const react = await createTag("React");
    const vue = await createTag("Vue");
    await setItemTags("item-a", [react.id, vue.id]);
    await setItemTags("item-b", [vue.id]);

    const grouped = await listTagsForItems(["item-a", "item-b", "item-c"]);

    expect([...grouped.keys()].sort()).toEqual(["item-a", "item-b"]);
    // Sorted by name within one item, same order as listTagsForItem().
    expect(grouped.get("item-a")?.map((tag) => tag.name)).toEqual(["React", "Vue"]);
    expect(grouped.get("item-b")?.map((tag) => tag.name)).toEqual(["Vue"]);
    // A missing key means "no tags", never "not loaded".
    expect(grouped.get("item-c")).toBeUndefined();
  });

  it("never returns an unconfirmed proposal", async () => {
    insertItem(db, "item-a");
    await applyAiTags("item-a", [], ["\u6e38\u620f"]);
    expect((await listTagsForItems(["item-a"])).size).toBe(0);
  });

  it("returns an empty map for no ids and ignores duplicates", async () => {
    insertItem(db, "item-a");
    const react = await createTag("React");
    await setItemTags("item-a", [react.id]);

    expect((await listTagsForItems([])).size).toBe(0);
    const grouped = await listTagsForItems(["item-a", "item-a"]);
    expect(grouped.get("item-a")?.map((tag) => tag.name)).toEqual(["React"]);
  });
});

describe("deleteTag", () => {
  it("removes the tag and its links and never an item", async () => {
    insertItem(db, "item-a");
    const react = await createTag("React");
    const ts = await createTag("TypeScript");
    await setItemTags("item-a", [react.id, ts.id]);

    await deleteTag(react.id);

    expect(db.count("SELECT COUNT(*) AS count FROM items;")).toBe(1);
    expect(await getTag(react.id)).toBeNull();
    expect(db.count("SELECT COUNT(*) AS count FROM item_tags WHERE tag_id = ?;", react.id)).toBe(0);
    // The item keeps its other tag.
    expect((await listTagsForItem("item-a")).map((tag) => tag.name)).toEqual(["TypeScript"]);
    expect((await listTags()).map((tag) => tag.name)).toEqual(["TypeScript"]);
  });

  it("is a no-op for an unknown tag", async () => {
    insertItem(db, "item-a");
    await deleteTag("nope");
    expect(db.count("SELECT COUNT(*) AS count FROM items;")).toBe(1);
  });
});

describe("listItemsByTag", () => {
  it("returns the items carrying one tag, newest first, and pages them", async () => {
    insertItem(db, "item-1", { savedAt: 1_700_000_000_001 });
    insertItem(db, "item-2", { savedAt: 1_700_000_000_002 });
    insertItem(db, "item-3", { savedAt: 1_700_000_000_003 });
    insertItem(db, "other", { savedAt: 1_700_000_000_004 });
    insertItem(db, "archived", { savedAt: 1_700_000_000_005, archived: true });

    const react = await createTag("React");
    await setItemTags("item-1", [react.id]);
    await setItemTags("item-2", [react.id]);
    await setItemTags("item-3", [react.id]);
    await setItemTags("archived", [react.id]);

    expect((await listItemsByTag(react.id)).map((item) => item.id)).toEqual([
      "item-3",
      "item-2",
      "item-1",
    ]);
    expect((await listItemsByTag(react.id, { archived: true })).map((item) => item.id)).toEqual([
      "archived",
    ]);

    const page = await listItemsByTagPage(react.id, { limit: 2 });
    expect(page.items.map((item) => item.id)).toEqual(["item-3", "item-2"]);
    expect(page.nextCursor).not.toBeNull();

    const rest = await listItemsByTagPage(react.id, { limit: 2, cursor: page.nextCursor });
    expect(rest.items.map((item) => item.id)).toEqual(["item-1"]);
    expect(rest.nextCursor).toBeNull();
  });

  it("shows every item with the tag when the archive axis is ignored", async () => {
    // BUG-029: the tags page counted every visible item carrying the tag, but the
    // page behind it filtered to unarchived rows -- so a tag could claim "3 条"
    // and open on an empty list. Owner, 2026-11-29: a tag page now behaves like a
    // category page.
    insertItem(db, "live", { savedAt: 1_700_000_000_001 });
    insertItem(db, "done", { savedAt: 1_700_000_000_002, archived: true });
    const react = await createTag("React");
    await setItemTags("live", [react.id]);
    await setItemTags("done", [react.id]);

    // The count the tags page shows...
    expect((await listTags()).find((tag) => tag.id === react.id)?.itemCount).toBe(2);
    // ...now matches what the page behind it lists.
    const page = await listItemsByTagPage(react.id, { anyArchiveState: true });
    expect(page.items.map((item) => item.id)).toEqual(["done", "live"]);
  });

  it("never returns an unconfirmed proposal's items", async () => {
    insertItem(db, "item-a");
    await applyAiTags("item-a", [], ["游戏"]);
    const proposedId = (
      await db.getFirstAsync<{ id: string }>("SELECT id FROM tags WHERE kind = 'ai' LIMIT 1;")
    )?.id;
    expect(proposedId).toBeDefined();
    expect(await listItemsByTag(proposedId ?? "")).toEqual([]);
  });
});
