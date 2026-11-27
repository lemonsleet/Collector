import type { Item } from "@collector/core";
import type { SQLiteDatabase } from "expo-sqlite";

import { notifyItemsChanged } from "./changeBus";
import { getDatabase } from "./database";
import { uuidv7 } from "./id";
import { listFeedPage, listRecent, type FeedPage } from "./itemRepo";

/**
 * "My categories" repository (PRODUCT-REVIEW §8, ARCHITECTURE §3.1/§3.2).
 *
 * User folders are the writable axis; platforms stay read-only views. The schema
 * already carries `folders` + `folder_items` (many-to-many), so this slice adds
 * no migration and no column.
 *
 * The one invariant this file exists to protect: deleting a category removes
 * links, never items. deleteFolder() touches folder_items and folders only --
 * there is deliberately no DELETE against `items` here, and folder_items rows are
 * removed explicitly before the parent row so the behaviour does not depend on
 * PRAGMA foreign_keys being on.
 */

export interface FolderSummary {
  readonly id: string;
  readonly name: string;
  readonly sortOrder: number;
  /** Visible items only: a soft-deleted item must not inflate a category count. */
  readonly itemCount: number;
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
  "SELECT f.id, f.name, f.sort_order, " +
  "(SELECT COUNT(*) FROM folder_items fi " +
  " JOIN items i ON i.id = fi.item_id " +
  " WHERE fi.folder_id = f.id AND i.deleted_at IS NULL) AS item_count " +
  "FROM folders f";

interface FolderRow {
  id: string;
  name: string;
  sort_order: number;
  item_count: number;
}

function mapFolder(row: FolderRow): FolderSummary {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sort_order,
    itemCount: row.item_count,
  };
}

async function findByName(
  db: SQLiteDatabase,
  name: string,
  exceptId: string | null,
): Promise<string | null> {
  const row =
    exceptId === null
      ? await db.getFirstAsync<{ id: string }>(
          "SELECT id FROM folders WHERE name = ? COLLATE NOCASE LIMIT 1;",
          name,
        )
      : await db.getFirstAsync<{ id: string }>(
          "SELECT id FROM folders WHERE name = ? COLLATE NOCASE AND id <> ? LIMIT 1;",
          name,
          exceptId,
        );
  return row?.id ?? null;
}

/** All categories in display order, each with its visible item count. */
export async function listFolders(): Promise<FolderSummary[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<FolderRow>(
    FOLDER_SELECT + " ORDER BY f.sort_order ASC, f.created_at ASC, f.id ASC;",
  );
  return rows.map(mapFolder);
}

export async function getFolder(id: string): Promise<FolderSummary | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<FolderRow>(FOLDER_SELECT + " WHERE f.id = ? LIMIT 1;", id);
  return row === null ? null : mapFolder(row);
}

/**
 * Create one category. The name is trimmed, capped at 40 code points and must be
 * unique (case-insensitive); each rejection throws FolderNameError with a code.
 */
export async function createFolder(rawName: string): Promise<FolderSummary> {
  const name = validateFolderName(rawName);
  const db = await getDatabase();
  if ((await findByName(db, name, null)) !== null) {
    throw new FolderNameError("duplicate");
  }

  const id = uuidv7();
  const now = Date.now();
  let sortOrder = 0;
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<{ next_sort: number }>(
      "SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_sort FROM folders;",
    );
    sortOrder = row?.next_sort ?? 0;
    await db.runAsync(
      "INSERT INTO folders (id, name, sort_order, created_at) VALUES (?, ?, ?, ?);",
      id,
      name,
      sortOrder,
      now,
    );
  });

  notifyItemsChanged();
  return { id, name, sortOrder, itemCount: 0 };
}

/** Rename in place; membership and item counts are untouched. */
export async function renameFolder(id: string, rawName: string): Promise<void> {
  const name = validateFolderName(rawName);
  const db = await getDatabase();
  if ((await findByName(db, name, id)) !== null) {
    throw new FolderNameError("duplicate");
  }
  await db.runAsync("UPDATE folders SET name = ? WHERE id = ?;", name, id);
  notifyItemsChanged();
}

/**
 * Delete one category. Only the link rows and the category row are removed;
 * `items` is never written here, so every item that was in the category stays in
 * the collection (PRD AC-24, PRODUCT-REVIEW §8.1).
 */
export async function deleteFolder(id: string): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync("DELETE FROM folder_items WHERE folder_id = ?;", id);
    await db.runAsync("DELETE FROM folders WHERE id = ?;", id);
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
      " ORDER BY f.sort_order ASC, f.created_at ASC, f.id ASC;",
    itemId,
  );
  return rows.map(mapFolder);
}

/**
 * One page of a category's items, newest first. The combined-filter SQL lives in
 * itemRepo (same WHERE as the feed), so this is a projection of the user axis.
 */
export async function listItemsInFolder(
  folderId: string,
  limit = 50,
  cursor?: string | null,
): Promise<Item[]> {
  return listRecent(limit, cursor, { folderId });
}

/**
 * Same page as listItemsInFolder() plus the cursor for the next one.
 *
 * The category page pages exactly like the Feed, so the has-more signal has to
 * come from the same place: one extra row in the read, never a second COUNT.
 */
export async function listItemsInFolderPage(
  folderId: string,
  options: { readonly limit?: number; readonly cursor?: string | null } = {},
): Promise<FeedPage> {
  return listFeedPage({
    limit: options.limit,
    cursor: options.cursor,
    filter: { folderId },
  });
}
