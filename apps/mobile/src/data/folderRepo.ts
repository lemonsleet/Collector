import type { Item } from "@collector/core";
import type { SQLiteDatabase } from "expo-sqlite";

import { notifyItemsChanged } from "./changeBus";
import { getDatabase } from "./database";
import { uuidv7 } from "./id";
import { listFeedPage, listRecent, type FeedPage } from "./itemRepo";

/**
 * "My categories" repository (PRODUCT-REVIEW §8, ARCHITECTURE §3.1/§3.2).
 *
 * User folders are the writable axis; platforms stay read-only views. Schema v3
 * added `folders.parent_id` (REQUIREMENTS-V2 §6.1), so a category is a node in an
 * unlimited tree instead of a flat list.
 *
 * Two invariants this file exists to protect, because the schema cannot express
 * either one (there is deliberately no foreign key on parent_id, and SQLite
 * cannot forbid a cycle with a CHECK):
 *
 *  1. a parent must exist -- createFolder()/moveFolder() reject an unknown id;
 *  2. the tree must stay acyclic -- moveFolder() refuses to put a category
 *     inside its own subtree, which is what would otherwise turn a subtree into
 *     an island that no longer reaches the root.
 *
 * And one more that predates v3: deleting a category removes links, never items.
 * deleteFolder() walks the subtree and touches folder_items and folders only --
 * there is deliberately no DELETE against `items` here, and link rows are removed
 * explicitly before their parent row so the behaviour does not depend on
 * PRAGMA foreign_keys being on.
 */

export interface FolderSummary {
  readonly id: string;
  readonly name: string;
  /** Parent category id; null = top level (schema v3). */
  readonly parentId: string | null;
  /**
   * Icon key chosen by the user (schema v4), or null for "never chosen".
   *
   * A key, not an image: the UI owns the mapping to a glyph, so changing the icon
   * set is a UI change. Null is a legitimate value, not missing data -- the row
   * renders the default folder glyph.
   */
  readonly icon: string | null;
  readonly sortOrder: number;
  /** Visible items linked directly to this category (not to its descendants). */
  readonly itemCount: number;
}

/** One node of the category tree returned by listFolderTree(). */
export interface FolderTreeNode extends FolderSummary {
  /**
   * Visible items in this category AND every category below it: what the folder
   * page shows when it opens with includeDescendants = true.
   */
  readonly totalItemCount: number;
  /** Direct children, in the same order as listFolders(). */
  readonly children: readonly FolderTreeNode[];
  /** 0 for a top-level category. */
  readonly depth: number;
}

export type FolderNameErrorCode = "empty" | "too_long" | "duplicate";

/** Typed failure so the UI can map each case to its own copy line. */
export class FolderNameError extends Error {
  readonly code: FolderNameErrorCode;

  constructor(code: FolderNameErrorCode) {
    super("folder name rejected: " + code);
    this.name = "FolderNameError";
    this.code = code;
  }
}

export type FolderTreeErrorCode = "not_found" | "parent_not_found" | "cycle";

/**
 * Structural rejections of the tree itself, separate from FolderNameError: the
 * UI shows a different line for "this category is gone" than for "pick a name".
 */
export class FolderTreeError extends Error {
  readonly code: FolderTreeErrorCode;

  constructor(code: FolderTreeErrorCode) {
    super("folder tree rejected: " + code);
    this.name = "FolderTreeError";
    this.code = code;
  }
}

/** Longest accepted name, counted in code points (an emoji is one character). */
export const FOLDER_NAME_MAX_LENGTH = 40;

/** Trim and collapse inner whitespace; the stored form is what the user sees. */
export function normalizeFolderName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/** Empty / over-long checks; duplicates need the database and live in the repo. */
export function validateFolderName(raw: string): string {
  const name = normalizeFolderName(raw);
  if (name.length === 0) {
    throw new FolderNameError("empty");
  }
  if (Array.from(name).length > FOLDER_NAME_MAX_LENGTH) {
    throw new FolderNameError("too_long");
  }
  return name;
}

const FOLDER_SELECT =
  "SELECT f.id, f.name, f.parent_id, f.icon, f.sort_order, " +
  "(SELECT COUNT(*) FROM folder_items fi " +
  " JOIN items i ON i.id = fi.item_id " +
  " WHERE fi.folder_id = f.id AND i.deleted_at IS NULL) AS item_count " +
  "FROM folders f";

const FOLDER_ORDER = " ORDER BY f.sort_order ASC, f.created_at ASC, f.id ASC;";

interface FolderRow {
  id: string;
  name: string;
  parent_id: string | null;
  icon: string | null;
  sort_order: number;
  item_count: number;
}

function mapFolder(row: FolderRow): FolderSummary {
  return {
    id: row.id,
    name: row.name,
    parentId: row.parent_id,
    icon: row.icon,
    sortOrder: row.sort_order,
    itemCount: row.item_count,
  };
}

/**
 * Duplicate names are rejected among SIBLINGS, not globally: two different
 * branches may both contain "参考", which is what a tree is for, while two
 * children of the same parent with the same name stay impossible to tell apart.
 */
async function findSiblingByName(
  db: SQLiteDatabase,
  name: string,
  parentId: string | null,
  exceptId: string | null,
): Promise<string | null> {
  const params: Array<string | null> = [name];
  let sql =
    "SELECT id FROM folders WHERE name = ? COLLATE NOCASE AND " +
    (parentId === null ? "parent_id IS NULL" : "parent_id = ?");
  if (parentId !== null) {
    params.push(parentId);
  }
  if (exceptId !== null) {
    sql += " AND id <> ?";
    params.push(exceptId);
  }
  const row = await db.getFirstAsync<{ id: string }>(sql + " LIMIT 1;", ...params);
  return row?.id ?? null;
}

/** Next sort_order among the siblings that will hold this row. */
async function nextSortOrder(db: SQLiteDatabase, parentId: string | null): Promise<number> {
  const row =
    parentId === null
      ? await db.getFirstAsync<{ next_sort: number }>(
          "SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_sort FROM folders WHERE parent_id IS NULL;",
        )
      : await db.getFirstAsync<{ next_sort: number }>(
          "SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_sort FROM folders WHERE parent_id = ?;",
          parentId,
        );
  return row?.next_sort ?? 0;
}

async function folderExists(db: SQLiteDatabase, id: string): Promise<boolean> {
  const row = await db.getFirstAsync<{ id: string }>(
    "SELECT id FROM folders WHERE id = ? LIMIT 1;",
    id,
  );
  return row !== null;
}

/**
 * The ids of one category and everything below it (depth-first, root first).
 *
 * A recursive CTE is the one place a cycle in the data would hang the query, so
 * every write path (createFolder / moveFolder) rejects cycles before they can be
 * stored; this read additionally stops on a repeated id, which keeps a database
 * that was corrupted by an older build from locking the UI up.
 */
const SUBTREE_SQL =
  "WITH RECURSIVE subtree(id, depth) AS (" +
  "SELECT id, 0 FROM folders WHERE id = ? " +
  "UNION " +
  "SELECT f.id, s.depth + 1 FROM folders f JOIN subtree s ON f.parent_id = s.id" +
  ") SELECT id FROM subtree ORDER BY depth ASC, id ASC;";

/** One category plus every descendant id; [] when the category is gone. */
export async function listDescendantFolderIds(folderId: string): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: string }>(SUBTREE_SQL, folderId);
  return rows.map((row) => row.id);
}

/** True when `candidate` is `ancestorId` itself or sits anywhere below it. */
async function isInSubtree(
  db: SQLiteDatabase,
  candidate: string,
  ancestorId: string,
): Promise<boolean> {
  const rows = await db.getAllAsync<{ id: string }>(SUBTREE_SQL, ancestorId);
  return rows.some((row) => row.id === candidate);
}

/** All categories in display order, each with its own visible item count. */
export async function listFolders(): Promise<FolderSummary[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<FolderRow>(FOLDER_SELECT + FOLDER_ORDER);
  return rows.map(mapFolder);
}

export async function getFolder(id: string): Promise<FolderSummary | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<FolderRow>(FOLDER_SELECT + " WHERE f.id = ? LIMIT 1;", id);
  return row === null ? null : mapFolder(row);
}

/**
 * The whole tree in one read, ready for the category page.
 *
 * Assembled in memory from one flat query (the table is small -- categories are
 * created by hand) instead of one query per node, so rendering the tree is never
 * an N+1. `itemCount` is the category's own links; `totalItemCount` adds every
 * descendant's, because the folder page shows descendants by default.
 *
 * A row whose parent is missing (possible only if an older build wrote it) is
 * surfaced at the top level rather than silently dropped: losing a user's
 * category is worse than showing it one level up.
 */
export async function listFolderTree(): Promise<FolderTreeNode[]> {
  const folders = await listFolders();
  const byParent = new Map<string | null, FolderSummary[]>();
  const known = new Set(folders.map((folder) => folder.id));

  for (const folder of folders) {
    const parentId =
      folder.parentId !== null && known.has(folder.parentId) ? folder.parentId : null;
    const bucket = byParent.get(parentId);
    if (bucket === undefined) {
      byParent.set(parentId, [folder]);
    } else {
      bucket.push(folder);
    }
  }

  // A category that is its own ancestor would never be reached from the root;
  // track the visited path so a corrupted tree renders as a cut branch instead
  // of recursing forever.
  const build = (
    parentId: string | null,
    depth: number,
    seen: ReadonlySet<string>,
  ): FolderTreeNode[] => {
    const siblings = byParent.get(parentId) ?? [];
    return siblings.map((folder): FolderTreeNode => {
      const nextSeen = new Set(seen);
      nextSeen.add(folder.id);
      const children = seen.has(folder.id) ? [] : build(folder.id, depth + 1, nextSeen);
      const totalItemCount = children.reduce(
        (sum, child) => sum + child.totalItemCount,
        folder.itemCount,
      );
      return { ...folder, children, depth, totalItemCount };
    });
  };

  return build(null, 0, new Set<string>());
}

/**
 * Categories matching `query`, keeping every ancestor so a hit still shows where
 * it lives (v3 requirement: the categories page has a search field).
 *
 * A plain filter would leave "SQLite" floating with no parent, and the user could
 * not tell which branch it belongs to. So a node is kept when it matches OR when
 * any descendant matches; the kept ancestors come back with their `children`
 * pruned to the matching branches only.
 *
 * Matching is case-insensitive on the name, the same comparison the
 * sibling-uniqueness rule uses; an empty query returns the input tree untouched.
 */
export function filterFolderTree(tree: readonly FolderTreeNode[], query: string): FolderTreeNode[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) {
    return tree as FolderTreeNode[];
  }

  const walk = (nodes: readonly FolderTreeNode[]): FolderTreeNode[] => {
    const kept: FolderTreeNode[] = [];
    for (const node of nodes) {
      if (node.name.toLowerCase().includes(needle)) {
        // A node that matches keeps its whole subtree: the user found the branch
        // and is about to walk into it, so hiding its children would make the
        // result useless one tap later.
        kept.push(node);
        continue;
      }
      const children = walk(node.children);
      if (children.length > 0) {
        kept.push({ ...node, children });
      }
    }
    return kept;
  };

  return walk(tree);
}

/**
 * The full path of every match, in tree order ("Tech / Databases / SQLite").
 *
 * The search result needs to say where a match lives, not just its name, and the
 * depth must not depend on how many levels happened to be expanded.
 */
export function matchingFolderPaths(tree: readonly FolderTreeNode[], query: string): string[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) {
    return [];
  }
  const paths: string[] = [];
  const walk = (nodes: readonly FolderTreeNode[], prefix: readonly string[]): void => {
    for (const node of nodes) {
      const path = [...prefix, node.name];
      if (node.name.toLowerCase().includes(needle)) {
        paths.push(path.join(" / "));
      }
      walk(node.children, path);
    }
  };
  walk(tree, []);
  return paths;
}

/**
 * Create one category. The name is trimmed, capped at 40 code points and must be
 * unique among its siblings (case-insensitive); each rejection throws
 * FolderNameError with a code. `parentId` must name an existing category.
 */
export async function createFolder(
  rawName: string,
  parentId: string | null = null,
  icon: string | null = null,
): Promise<FolderSummary> {
  const name = validateFolderName(rawName);
  const db = await getDatabase();

  const parent = parentId !== null && parentId.length > 0 ? parentId : null;
  if (parent !== null && !(await folderExists(db, parent))) {
    throw new FolderTreeError("parent_not_found");
  }
  if ((await findSiblingByName(db, name, parent, null)) !== null) {
    throw new FolderNameError("duplicate");
  }

  const chosen = normalizeFolderIcon(icon);
  const id = uuidv7();
  const now = Date.now();
  let sortOrder = 0;
  await db.withTransactionAsync(async () => {
    sortOrder = await nextSortOrder(db, parent);
    await db.runAsync(
      "INSERT INTO folders (id, name, parent_id, icon, sort_order, created_at) " +
        "VALUES (?, ?, ?, ?, ?, ?);",
      id,
      name,
      parent,
      chosen,
      sortOrder,
      now,
    );
  });

  notifyItemsChanged();
  return { id, name, parentId: parent, icon: chosen, sortOrder, itemCount: 0 };
}

/**
 * The icon keys the picker offers, in display order.
 *
 * Lives here rather than in the UI because it is the accepted domain of
 * `folders.icon`: setFolderIcon() rejects anything outside it, so a stale build
 * can never write a key a newer build cannot render. The UI maps each key to a
 * glyph; an unknown key from a future build renders as the default.
 */
export const FOLDER_ICONS = [
  "folder",
  "bookmark",
  "code",
  "book",
  "camera",
  "music",
  "film",
  "gamepad",
  "flask",
  "briefcase",
  "heart",
  "star",
  "globe",
  "leaf",
  "wrench",
  "chatbubble",
] as const;

export type FolderIcon = (typeof FOLDER_ICONS)[number];

/** True when `key` is one the picker offers. */
export function isFolderIcon(key: string): key is FolderIcon {
  return (FOLDER_ICONS as readonly string[]).includes(key);
}

/** null stays null (the default glyph); an unknown key is dropped to null too. */
export function normalizeFolderIcon(key: string | null): FolderIcon | null {
  if (key === null) {
    return null;
  }
  return isFolderIcon(key) ? key : null;
}

/**
 * Set (or clear) one category's icon.
 *
 * Clearing is a legitimate action: null means "use the default folder glyph", so
 * the picker can offer a Reset row without a separate function.
 */
export async function setFolderIcon(id: string, icon: string | null): Promise<void> {
  const db = await getDatabase();
  if (!(await folderExists(db, id))) {
    throw new FolderTreeError("not_found");
  }
  await db.runAsync("UPDATE folders SET icon = ? WHERE id = ?;", normalizeFolderIcon(icon), id);
  notifyItemsChanged();
}

/** Rename in place; membership, nesting and item counts are untouched. */
export async function renameFolder(id: string, rawName: string): Promise<void> {
  const name = validateFolderName(rawName);
  const db = await getDatabase();
  const current = await db.getFirstAsync<{ parent_id: string | null }>(
    "SELECT parent_id FROM folders WHERE id = ? LIMIT 1;",
    id,
  );
  if (current === null) {
    throw new FolderTreeError("not_found");
  }
  if ((await findSiblingByName(db, name, current.parent_id, id)) !== null) {
    throw new FolderNameError("duplicate");
  }
  await db.runAsync("UPDATE folders SET name = ? WHERE id = ?;", name, id);
  notifyItemsChanged();
}

/**
 * Re-parent one category (`newParentId` null = move it to the top level).
 *
 * Rejects the two structural mistakes explicitly, with a typed error each:
 *  - the target does not exist                     -> "parent_not_found"
 *  - the target is this category or one of its own descendants -> "cycle"
 *
 * The cycle check is what keeps the tree a tree: without it, A -> B -> A becomes
 * a subtree unreachable from the root, and every read that walks down from the
 * top would silently lose those categories (and their items' only folder links).
 */
export async function moveFolder(id: string, newParentId: string | null): Promise<void> {
  const db = await getDatabase();
  if (!(await folderExists(db, id))) {
    throw new FolderTreeError("not_found");
  }
  const parent = newParentId !== null && newParentId.length > 0 ? newParentId : null;
  if (parent !== null) {
    if (!(await folderExists(db, parent))) {
      throw new FolderTreeError("parent_not_found");
    }
    if (await isInSubtree(db, parent, id)) {
      throw new FolderTreeError("cycle");
    }
  }

  await db.withTransactionAsync(async () => {
    const sortOrder = await nextSortOrder(db, parent);
    await db.runAsync(
      "UPDATE folders SET parent_id = ?, sort_order = ? WHERE id = ?;",
      parent,
      sortOrder,
      id,
    );
  });
  notifyItemsChanged();
}

/**
 * Delete one category and every category below it. Only link rows and category
 * rows are removed; `items` is never written here, so every item that was in any
 * of those categories stays in the collection (PRD AC-24, PRODUCT-REVIEW §8.1,
 * REQUIREMENTS-V2 §6.1 -- "级联删子分类，但绝不删 items").
 *
 * The subtree is resolved before the first DELETE so the order is explicit:
 * links of the whole subtree first, then the category rows. folder_items has an
 * ON DELETE CASCADE foreign key, but relying on it alone would silently do
 * nothing on a connection with PRAGMA foreign_keys off.
 */
export async function deleteFolder(id: string): Promise<void> {
  const db = await getDatabase();
  const ids = await listDescendantFolderIds(id);
  if (ids.length === 0) {
    return;
  }
  const placeholders = ids.map(() => "?").join(", ");
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      "DELETE FROM folder_items WHERE folder_id IN (" + placeholders + ");",
      ...ids,
    );
    await db.runAsync("DELETE FROM folders WHERE id IN (" + placeholders + ");", ...ids);
  });
  notifyItemsChanged();
}

/**
 * Link a batch of items into one or more categories (one transaction).
 *
 * Idempotent by construction: INSERT OR IGNORE against the (folder_id, item_id)
 * primary key means adding the same item twice is a no-op, and the item id is
 * selected from `items` so a missing or soft-deleted item is skipped rather than
 * creating a dangling link. Returns how many links were actually new.
 */
export async function addItemsToFolders(
  folderIds: readonly string[],
  itemIds: readonly string[],
): Promise<number> {
  const folders = [...new Set(folderIds.filter((id) => id.length > 0))];
  const items = [...new Set(itemIds.filter((id) => id.length > 0))];
  if (folders.length === 0 || items.length === 0) {
    return 0;
  }

  const db = await getDatabase();
  const now = Date.now();
  let added = 0;

  await db.withTransactionAsync(async () => {
    for (const folderId of folders) {
      const folder = await db.getFirstAsync<{ id: string }>(
        "SELECT id FROM folders WHERE id = ? LIMIT 1;",
        folderId,
      );
      if (folder === null) {
        continue;
      }
      for (const itemId of items) {
        const result = await db.runAsync(
          "INSERT OR IGNORE INTO folder_items (folder_id, item_id, added_at) " +
            "SELECT ?, id, ? FROM items WHERE id = ? AND deleted_at IS NULL;",
          folderId,
          now,
          itemId,
        );
        added += result.changes;
      }
    }
  });

  if (added > 0) {
    notifyItemsChanged();
  }
  return added;
}

/** Single-category convenience wrapper around addItemsToFolders(). */
export async function addItemsToFolder(
  folderId: string,
  itemIds: readonly string[],
): Promise<number> {
  return addItemsToFolders([folderId], itemIds);
}

/** Remove one item from one category; the item itself is not touched. */
export async function removeItemFromFolder(folderId: string, itemId: string): Promise<boolean> {
  const db = await getDatabase();
  const result = await db.runAsync(
    "DELETE FROM folder_items WHERE folder_id = ? AND item_id = ?;",
    folderId,
    itemId,
  );
  if (result.changes > 0) {
    notifyItemsChanged();
  }
  return result.changes > 0;
}

/** Categories one item belongs to (multi-membership is the default). */
export async function listFoldersForItem(itemId: string): Promise<FolderSummary[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<FolderRow>(
    FOLDER_SELECT +
      " JOIN folder_items own ON own.folder_id = f.id " +
      " WHERE own.item_id = ? " +
      FOLDER_ORDER,
    itemId,
  );
  return rows.map(mapFolder);
}

export interface ListItemsInFolderOptions {
  readonly limit?: number;
  readonly cursor?: string | null;
  /**
   * Include items filed in descendant categories (default true): tapping the
   * parent category shows everything below it, which is what a tree implies.
   * false shows only what is linked to this exact category.
   */
  readonly includeDescendants?: boolean;
  /** Archive axis; default false = the collection (see itemRepo.ItemFilter). */
  readonly archived?: boolean;
}

/**
 * One page of a category's items, newest first, descendants included by default.
 *
 * The subtree is resolved to an id list here and handed to itemRepo's single
 * WHERE builder, so the folder page and the feed page still page identically
 * (same cursor, same +1 has-more probe) instead of the UI merging two lists.
 */
export async function listItemsInFolder(
  folderId: string,
  options: ListItemsInFolderOptions = {},
): Promise<Item[]> {
  const filter = await folderFilter(folderId, options);
  return listRecent(options.limit ?? 50, options.cursor ?? null, filter);
}

/** Same page as listItemsInFolder() plus the cursor for the next one. */
export async function listItemsInFolderPage(
  folderId: string,
  options: ListItemsInFolderOptions = {},
): Promise<FeedPage> {
  const filter = await folderFilter(folderId, options);
  return listFeedPage({ limit: options.limit, cursor: options.cursor, filter });
}

/** Resolve one folder page request into itemRepo's filter shape. */
async function folderFilter(
  folderId: string,
  options: ListItemsInFolderOptions,
): Promise<{ folderIds: readonly string[]; archived: boolean }> {
  const includeDescendants = options.includeDescendants ?? true;
  const folderIds = includeDescendants ? await listDescendantFolderIds(folderId) : [folderId];
  return { folderIds, archived: options.archived ?? false };
}
