import type { SQLiteDatabase } from "expo-sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { asHandle, insertItem, TestDatabase } from "./__tests__/testSqlite";

/**
 * Folder tree against a real SQLite engine (node:sqlite).
 *
 * The four contracts this file locks (REQUIREMENTS-V2 §6.1):
 *  - a category may nest arbitrarily deep, and the tree comes back assembled;
 *  - tapping a parent shows everything filed below it (includeDescendants);
 *  - a move may not put a category inside its own subtree (no cycles);
 *  - deleting a category takes its sub-categories and their links, and never
 *    takes an item.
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
  createFolder,
  deleteFolder,
  filterFolderTree,
  FolderNameError,
  FolderTreeError,
  getFolder,
  listDescendantFolderIds,
  listFolderTree,
  listFolders,
  listItemsInFolder,
  listItemsInFolderPage,
  matchingFolderPaths,
  moveFolder,
  setFolderIcon,
  renameFolder,
} from "./folderRepo";
import { countVisible, listRecent } from "./itemRepo";

let db: TestDatabase;

beforeEach(() => {
  db = new TestDatabase();
  holder.db = asHandle(db);
});

afterEach(() => {
  holder.db = null;
  db.close();
});

function itemCount(): number {
  return db.count("SELECT COUNT(*) AS count FROM items;");
}

function folderCount(): number {
  return db.count("SELECT COUNT(*) AS count FROM folders;");
}

describe("listFolderTree", () => {
  it("nests children under their parent and totals the items below them", async () => {
    insertItem(db, "a");
    insertItem(db, "b");
    insertItem(db, "c");

    const root = await createFolder("工作");
    const child = await createFolder("前端", root.id);
    const grandchild = await createFolder("React", child.id);
    const other = await createFolder("学习");

    await addItemsToFolder(root.id, ["a"]);
    await addItemsToFolder(child.id, ["b"]);
    await addItemsToFolder(grandchild.id, ["c"]);

    const tree = await listFolderTree();
    expect(tree.map((node) => node.name)).toEqual(["工作", "学习"]);

    const work = tree[0];
    expect(work?.depth).toBe(0);
    // Own link only...
    expect(work?.itemCount).toBe(1);
    // ...versus the whole branch, which is what the folder page shows.
    expect(work?.totalItemCount).toBe(3);
    expect(work?.children.map((node) => node.name)).toEqual(["前端"]);

    const frontend = work?.children[0];
    expect(frontend?.depth).toBe(1);
    expect(frontend?.totalItemCount).toBe(2);
    expect(frontend?.children.map((node) => node.name)).toEqual(["React"]);
    expect(frontend?.children[0]?.depth).toBe(2);

    expect(tree[1]?.children).toEqual([]);
    expect(tree[1]?.totalItemCount).toBe(0);
    expect(other.parentId).toBeNull();
  });

  it("shows a category whose parent is missing at the top level instead of losing it", async () => {
    const orphan = await createFolder("孤儿");
    // Only reachable if an older build wrote a dangling parent_id: there is no
    // foreign key on folders.parent_id by design (ARCHITECTURE §3.6 rule 1).
    db.exec("UPDATE folders SET parent_id = 'missing-parent' WHERE id = ?;", orphan.id);

    const tree = await listFolderTree();
    expect(tree.map((node) => node.name)).toEqual(["孤儿"]);
    expect(tree[0]?.parentId).toBe("missing-parent");
  });
});

describe("moveFolder", () => {
  it("re-parents a category and moves its subtree with it", async () => {
    const a = await createFolder("A");
    const b = await createFolder("B");
    const child = await createFolder("A1", a.id);

    await moveFolder(a.id, b.id);

    expect((await getFolder(a.id))?.parentId).toBe(b.id);
    const tree = await listFolderTree();
    expect(tree.map((node) => node.name)).toEqual(["B"]);
    expect(tree[0]?.children.map((node) => node.name)).toEqual(["A"]);
    expect(tree[0]?.children[0]?.children.map((node) => node.name)).toEqual(["A1"]);
    expect((await getFolder(child.id))?.parentId).toBe(a.id);

    // Moving back to the top level clears the parent.
    await moveFolder(a.id, null);
    expect((await getFolder(a.id))?.parentId).toBeNull();
  });

  it("refuses to put a category inside itself or its own descendant", async () => {
    const root = await createFolder("根");
    const child = await createFolder("子", root.id);
    const grandchild = await createFolder("孙", child.id);

    await expect(moveFolder(root.id, root.id)).rejects.toMatchObject({ code: "cycle" });
    await expect(moveFolder(root.id, child.id)).rejects.toMatchObject({ code: "cycle" });
    await expect(moveFolder(root.id, grandchild.id)).rejects.toMatchObject({ code: "cycle" });
    await expect(moveFolder(root.id, child.id)).rejects.toBeInstanceOf(FolderTreeError);

    // Nothing moved, so the tree is still one branch rooted at 根.
    const tree = await listFolderTree();
    expect(tree).toHaveLength(1);
    expect(tree[0]?.name).toBe("根");
    expect((await getFolder(root.id))?.parentId).toBeNull();
  });

  it("rejects a missing category or a missing parent", async () => {
    const root = await createFolder("根");
    await expect(moveFolder("nope", root.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(moveFolder(root.id, "nope")).rejects.toMatchObject({
      code: "parent_not_found",
    });
  });
});

describe("createFolder with a parent", () => {
  it("rejects an unknown parent and a duplicate name among siblings only", async () => {
    const root = await createFolder("工作");
    const other = await createFolder("学习");

    await expect(createFolder("前端", "missing")).rejects.toMatchObject({
      code: "parent_not_found",
    });

    await createFolder("参考", root.id);
    // Same name under a different parent is a different category: that is the
    // point of a tree, and a global unique name would forbid it.
    await expect(createFolder("参考", other.id)).resolves.toMatchObject({ parentId: other.id });
    await expect(createFolder("参考", root.id)).rejects.toBeInstanceOf(FolderNameError);
    await expect(createFolder("参考", root.id)).rejects.toMatchObject({ code: "duplicate" });

    // Renaming into a sibling's name is still a duplicate...
    const sibling = await createFolder("其他", root.id);
    await expect(renameFolder(sibling.id, "参考")).rejects.toMatchObject({ code: "duplicate" });
    // ...while renaming a category in another branch to that name is fine.
    await expect(renameFolder(other.id, "参考")).resolves.toBeUndefined();
  });
});

describe("folder icon", () => {
  it("defaults to null and stores a chosen key", async () => {
    const plain = await createFolder("Reading");
    expect(plain.icon).toBeNull();

    const withIcon = await createFolder("Tech", null, "code");
    expect(withIcon.icon).toBe("code");
    expect((await getFolder(withIcon.id))?.icon).toBe("code");
  });

  it("drops an unknown key instead of storing it", async () => {
    const folder = await createFolder("Odd", null, "not-a-real-icon");
    expect(folder.icon).toBeNull();
  });

  it("sets, changes and clears an icon", async () => {
    const folder = await createFolder("Photos");

    await setFolderIcon(folder.id, "camera");
    expect((await getFolder(folder.id))?.icon).toBe("camera");

    await setFolderIcon(folder.id, "film");
    expect((await getFolder(folder.id))?.icon).toBe("film");

    // Clearing is a real action: the row falls back to the default glyph.
    await setFolderIcon(folder.id, null);
    expect((await getFolder(folder.id))?.icon).toBeNull();
  });

  it("rejects an unknown category", async () => {
    await expect(setFolderIcon("nope", "code")).rejects.toMatchObject({ code: "not_found" });
  });

  it("carries the icon through the tree", async () => {
    const tech = await createFolder("Tech", null, "code");
    await createFolder("Databases", tech.id, "flask");
    const tree = await listFolderTree();

    expect(tree[0]?.icon).toBe("code");
    expect(tree[0]?.children[0]?.icon).toBe("flask");
  });
});

describe("filterFolderTree", () => {
  it("keeps ancestors of a match and prunes branches that do not match", async () => {
    const tech = await createFolder("Tech");
    const db_ = await createFolder("Databases", tech.id);
    const sqlite = await createFolder("SQLite", db_.id);
    const reading = await createFolder("Reading");
    await createFolder("Fiction", reading.id);

    const tree = await listFolderTree();

    const hit = filterFolderTree(tree, "sqlite");
    expect(hit.map((node) => node.name)).toEqual(["Tech"]);
    expect(hit[0]?.children.map((node) => node.name)).toEqual(["Databases"]);
    expect(hit[0]?.children[0]?.children.map((node) => node.name)).toEqual(["SQLite"]);
    expect(hit[0]?.children[0]?.children[0]?.id).toBe(sqlite.id);

    // "Reading" and its child are gone: nothing below them matched.
    expect(hit.map((node) => node.name)).not.toContain("Reading");
  });

  it("returns the whole tree for an empty query and nothing for a miss", async () => {
    const tech = await createFolder("Tech");
    await createFolder("Databases", tech.id);
    const tree = await listFolderTree();

    expect(filterFolderTree(tree, "   ")).toBe(tree);
    expect(filterFolderTree(tree, "zzz")).toEqual([]);
  });

  it("matches case-insensitively and keeps a parent that itself matches", async () => {
    const tech = await createFolder("Tech");
    await createFolder("Databases", tech.id);
    const tree = await listFolderTree();

    const hit = filterFolderTree(tree, "TECH");
    expect(hit.map((node) => node.name)).toEqual(["Tech"]);
    // A parent match keeps all of its children: the user is looking at the branch.
    expect(hit[0]?.children.map((node) => node.name)).toEqual(["Databases"]);
  });
});

describe("matchingFolderPaths", () => {
  it("reports the full path of each match regardless of expansion", async () => {
    const tech = await createFolder("Tech");
    const databases = await createFolder("Databases", tech.id);
    await createFolder("SQLite", databases.id);
    const reading = await createFolder("Reading");
    await createFolder("SQL notes", reading.id);

    const tree = await listFolderTree();

    expect(matchingFolderPaths(tree, "sql")).toEqual([
      "Tech / Databases / SQLite",
      "Reading / SQL notes",
    ]);
    expect(matchingFolderPaths(tree, "")).toEqual([]);
  });
});

describe("deleteFolder", () => {
  it("deletes the sub-categories and their links, and never an item", async () => {
    insertItem(db, "item-a");
    insertItem(db, "item-b");
    insertItem(db, "item-c");

    const root = await createFolder("工作");
    const child = await createFolder("前端", root.id);
    const grandchild = await createFolder("React", child.id);
    const keep = await createFolder("学习");

    await addItemsToFolder(root.id, ["item-a"]);
    await addItemsToFolder(child.id, ["item-b"]);
    await addItemsToFolder(grandchild.id, ["item-c"]);
    await addItemsToFolder(keep.id, ["item-a"]);

    const itemsBefore = itemCount();
    const visibleBefore = await countVisible({});

    await deleteFolder(root.id);

    // The assertion behind "删分类不删条目": no item row was touched.
    expect(itemCount()).toBe(itemsBefore);
    expect(await countVisible({})).toBe(visibleBefore);
    expect(folderCount()).toBe(1);
    expect((await listFolders()).map((folder) => folder.name)).toEqual(["学习"]);
    expect(
      db.count(
        "SELECT COUNT(*) AS count FROM folder_items WHERE folder_id IN (?, ?, ?);",
        root.id,
        child.id,
        grandchild.id,
      ),
    ).toBe(0);
    // The untouched branch keeps its own link.
    expect(
      db.count("SELECT COUNT(*) AS count FROM folder_items WHERE folder_id = ?;", keep.id),
    ).toBe(1);
  });

  it("is a no-op for an unknown category", async () => {
    await createFolder("工作");
    await deleteFolder("nope");
    expect(folderCount()).toBe(1);
  });
});

describe("listItemsInFolder", () => {
  it("includes descendant categories by default and can be narrowed to one", async () => {
    insertItem(db, "own");
    insertItem(db, "child-item");
    insertItem(db, "grandchild-item");
    insertItem(db, "elsewhere");

    const root = await createFolder("工作");
    const child = await createFolder("前端", root.id);
    const grandchild = await createFolder("React", child.id);
    const other = await createFolder("学习");

    await addItemsToFolder(root.id, ["own"]);
    await addItemsToFolder(child.id, ["child-item"]);
    await addItemsToFolder(grandchild.id, ["grandchild-item"]);
    await addItemsToFolder(other.id, ["elsewhere"]);

    expect((await listItemsInFolder(root.id)).map((item) => item.id).sort()).toEqual([
      "child-item",
      "grandchild-item",
      "own",
    ]);
    expect(
      (await listItemsInFolder(root.id, { includeDescendants: false })).map((item) => item.id),
    ).toEqual(["own"]);
    // A leaf category still shows its own items either way.
    expect(
      (await listItemsInFolder(grandchild.id, { includeDescendants: false })).map(
        (item) => item.id,
      ),
    ).toEqual(["grandchild-item"]);
  });

  it("pages the descendant set with one cursor, no duplicates", async () => {
    const root = await createFolder("工作");
    const child = await createFolder("前端", root.id);
    for (let index = 0; index < 6; index += 1) {
      insertItem(db, "item-" + index, { savedAt: 1_700_000_000_000 + index });
    }
    // The same item sits in both the parent and the child: it must appear once.
    await addItemsToFolder(root.id, ["item-0", "item-1", "item-2", "item-3"]);
    await addItemsToFolder(child.id, ["item-3", "item-4", "item-5"]);

    const seen: string[] = [];
    let cursor: string | null = null;
    for (;;) {
      const page = await listItemsInFolderPage(root.id, { limit: 2, cursor });
      seen.push(...page.items.map((item) => item.id));
      if (page.nextCursor === null) {
        break;
      }
      cursor = page.nextCursor;
    }
    expect(seen.sort()).toEqual(["item-0", "item-1", "item-2", "item-3", "item-4", "item-5"]);
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("keeps the archive axis out of a category page by default", async () => {
    insertItem(db, "visible");
    insertItem(db, "archived", { archived: true });
    const folder = await createFolder("工作");
    await addItemsToFolder(folder.id, ["visible", "archived"]);

    expect((await listItemsInFolder(folder.id)).map((item) => item.id)).toEqual(["visible"]);
    expect((await listItemsInFolder(folder.id, { archived: true })).map((item) => item.id)).toEqual(
      ["archived"],
    );
  });
});

describe("listDescendantFolderIds", () => {
  it("returns the whole subtree root first, and [] for an unknown id", async () => {
    const root = await createFolder("根");
    const child = await createFolder("子", root.id);
    const grandchild = await createFolder("孙", child.id);
    const sibling = await createFolder("兄弟", root.id);

    const ids = await listDescendantFolderIds(root.id);
    expect(new Set(ids)).toEqual(new Set([root.id, child.id, grandchild.id, sibling.id]));
    expect(ids[0]).toBe(root.id);
    expect(await listDescendantFolderIds("nope")).toEqual([]);
  });
});

describe("legacy listRecent folder filter", () => {
  it("still narrows to exactly one category", async () => {
    insertItem(db, "in");
    insertItem(db, "out");
    const folder = await createFolder("工作");
    await addItemsToFolder(folder.id, ["in"]);

    expect((await listRecent(50, null, { folderId: folder.id })).map((item) => item.id)).toEqual([
      "in",
    ]);
  });
});
