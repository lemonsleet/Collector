import type { Item, Tag, TagKind } from "@collector/core";

import { notifyItemsChanged } from "./changeBus";
import { getDatabase } from "./database";
import { listFeedPage, listRecent, type FeedPage } from "./itemRepo";

/**
 * Tag repository (ARCHITECTURE §3.2 `tags` / `item_tags`, REQUIREMENTS-V2 §6.1).
 *
 * Tags were "V1 暂缓" until the v2 requirement change; the tables already existed
 * and needed no migration, only `kind = 'user'` as an accepted value (core's
 * TagKind already lists it, ARCHITECTURE §3.2).
 *
 * Two rules shape every function here:
 *
 *  1. A tag is user data, an item is more important data: deleting a tag removes
 *     its links and the tag row, and never touches `items`.
 *  2. AI proposals (`kind = 'ai'`, `confirmed = 0`) are a review queue, not
 *     user data (ARCHITECTURE §9.3-3). They stay out of listTags() counts and out
 *     of setItemTags(), so a user editing tags can never promote a proposal by
 *     accident -- only the review flow can confirm one.
 */

/** Longest accepted tag name, counted in code points (an emoji is one character). */
export const TAG_NAME_MAX_LENGTH = 30;

export type TagNameErrorCode = "empty" | "too_long" | "duplicate" | "not_found";

/** Typed failure so the UI can map each case to its own copy line. */
export class TagNameError extends Error {
  readonly code: TagNameErrorCode;

  constructor(code: TagNameErrorCode) {
    super("tag name rejected: " + code);
    this.name = "TagNameError";
    this.code = code;
  }
}

/** Trim and collapse inner whitespace; the stored form is what the user sees. */
export function normalizeTagName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

export function validateTagName(raw: string): string {
  const name = normalizeTagName(raw);
  if (name.length === 0) {
    throw new TagNameError("empty");
  }
  if (Array.from(name).length > TAG_NAME_MAX_LENGTH) {
    throw new TagNameError("too_long");
  }
  return name;
}

/** A tag plus how many visible items carry it. */
export interface TagSummary extends Tag {
  /** Visible items only: a soft-deleted item must not inflate a tag count. */
  readonly itemCount: number;
}

interface TagRow {
  id: string;
  name: string;
  kind: string;
  item_count: number;
}

/**
 * Counted through item_tags JOIN items so the number matches what the tag page
 * will actually show; unconfirmed AI proposals are excluded on both sides.
 */
const TAG_SELECT =
  "SELECT t.id, t.name, t.kind, " +
  "(SELECT COUNT(*) FROM item_tags it JOIN items i ON i.id = it.item_id " +
  " WHERE it.tag_id = t.id AND it.confirmed = 1 AND i.deleted_at IS NULL) AS item_count " +
  "FROM tags t";

function mapTag(row: TagRow): TagSummary {
  return { id: row.id, name: row.name, kind: row.kind as TagKind, itemCount: row.item_count };
}

/**
 * Every tag the user may act on, most used first (then by name), with its count.
 *
 * Two visibility rules, for different reasons:
 *  - a user/system tag is always listed, even at count 0: the tag page is where
 *    it gets renamed or deleted, and a tag that vanishes the moment its last
 *    item loses it would be impossible to clean up;
 *  - an `ai` tag is listed only once something confirmed it. Unconfirmed
 *    proposals are a review queue (ARCHITECTURE §9.3-3), and listing them here
 *    would let an unconfirmed guess pass for part of the user's vocabulary.
 */
export async function listTags(): Promise<TagSummary[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<TagRow>(
    TAG_SELECT +
      " WHERE t.kind <> 'ai' " +
      " OR EXISTS (SELECT 1 FROM item_tags it WHERE it.tag_id = t.id AND it.confirmed = 1) " +
      " ORDER BY item_count DESC, t.name COLLATE NOCASE ASC;",
  );
  return rows.map(mapTag);
}

export async function getTag(id: string): Promise<TagSummary | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<TagRow>(TAG_SELECT + " WHERE t.id = ? LIMIT 1;", id);
  return row === null ? null : mapTag(row);
}

/**
 * Create one user tag (`kind = 'user'`).
 *
 * The name is trimmed, capped at 30 code points and unique case-insensitively
 * across all kinds -- `tags.name` carries a UNIQUE constraint, so "React" and
 * "react" would otherwise be two rows that look identical in the UI. Creating an
 * existing tag returns it unchanged instead of failing: the caller is usually a
 * text field where the user just retyped a tag they already have.
 */
export async function createTag(rawName: string): Promise<TagSummary> {
  const name = validateTagName(rawName);
  const db = await getDatabase();

  const existing = await db.getFirstAsync<TagRow>(
    TAG_SELECT + " WHERE t.name = ? COLLATE NOCASE LIMIT 1;",
    name,
  );
  if (existing !== null) {
    return mapTag(existing);
  }

  const id = "tag_user_" + uuidLike();
  await db.runAsync("INSERT INTO tags (id, name, kind) VALUES (?, ?, 'user');", id, name);
  notifyItemsChanged();
  return { id, name, kind: "user", itemCount: 0 };
}

/** Rename one tag; links, item counts and kind are untouched. */
export async function renameTag(id: string, rawName: string): Promise<void> {
  const name = validateTagName(rawName);
  const db = await getDatabase();
  const current = await db.getFirstAsync<{ id: string }>(
    "SELECT id FROM tags WHERE id = ? LIMIT 1;",
    id,
  );
  if (current === null) {
    throw new TagNameError("not_found");
  }
  const clash = await db.getFirstAsync<{ id: string }>(
    "SELECT id FROM tags WHERE name = ? COLLATE NOCASE AND id <> ? LIMIT 1;",
    name,
    id,
  );
  if (clash !== null) {
    throw new TagNameError("duplicate");
  }
  await db.runAsync("UPDATE tags SET name = ? WHERE id = ?;", name, id);
  notifyItemsChanged();
}

/**
 * Delete one tag and every link to it. `items` is never written here, so no
 * item is lost and no other tag is affected (the mirror of deleteFolder).
 *
 * The links are removed explicitly before the tag row so the behaviour does not
 * depend on PRAGMA foreign_keys being on (item_tags has ON DELETE CASCADE).
 */
export async function deleteTag(id: string): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync("DELETE FROM item_tags WHERE tag_id = ?;", id);
    await db.runAsync("DELETE FROM tags WHERE id = ?;", id);
  });
  notifyItemsChanged();
}

/** Confirmed tags on one item, by name. */
export async function listTagsForItem(itemId: string): Promise<TagSummary[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<TagRow>(
    TAG_SELECT +
      " JOIN item_tags own ON own.tag_id = t.id " +
      " WHERE own.item_id = ? AND own.confirmed = 1 " +
      " ORDER BY t.name COLLATE NOCASE ASC;",
    itemId,
  );
  return rows.map(mapTag);
}

/**
 * Confirmed tags for many items in one read, grouped by item id.
 *
 * The Feed shows a tag row on every card (v3 requirement: the list meta line
 * carries the item's tags). Calling listTagsForItem() per card would be an N+1
 * over a page of 50, so this does one query with an IN list and groups in
 * memory. An item with no confirmed tag is simply absent from the map -- callers
 * read a missing key as "no tags", never as "not loaded yet".
 *
 * The chunking exists because SQLite caps a statement at SQLITE_MAX_VARIABLE_NUMBER
 * (32766 on 3.32+, but 999 on older builds); a 50-item page never reaches it, yet
 * a caller passing a whole export window would.
 */
export async function listTagsForItems(
  itemIds: readonly string[],
): Promise<Map<string, TagSummary[]>> {
  const grouped = new Map<string, TagSummary[]>();
  const unique = [...new Set(itemIds.filter((id) => id.length > 0))];
  if (unique.length === 0) {
    return grouped;
  }

  const db = await getDatabase();
  const CHUNK = 400;
  for (let start = 0; start < unique.length; start += CHUNK) {
    const chunk = unique.slice(start, start + CHUNK);
    const placeholders = chunk.map(() => "?").join(", ");
    const rows = await db.getAllAsync<TagRow & { item_id: string }>(
      "SELECT own.item_id AS item_id, t.id, t.name, t.kind, 0 AS item_count " +
        "FROM item_tags own JOIN tags t ON t.id = own.tag_id " +
        "WHERE own.confirmed = 1 AND own.item_id IN (" +
        placeholders +
        ") ORDER BY t.name COLLATE NOCASE ASC;",
      ...chunk,
    );
    for (const row of rows) {
      const bucket = grouped.get(row.item_id);
      const tag = { id: row.id, name: row.name, kind: row.kind as TagKind, itemCount: 0 };
      if (bucket === undefined) {
        grouped.set(row.item_id, [tag]);
      } else {
        bucket.push(tag);
      }
    }
  }
  return grouped;
}

/**
 * Replace the confirmed tag set of one item.
 *
 * One transaction, and the two sides are deliberately asymmetric:
 *  - confirmed rows are deleted, then re-inserted from `tagIds` -- this is the
 *    user's edit, so it replaces what was there;
 *  - unconfirmed AI proposals are left alone, so an edit cannot destroy the
 *    review queue (and INSERT OR IGNORE keeps an already-proposed tag from
 *    being duplicated as a confirmed row).
 *
 * Ids that do not exist in `tags` are skipped rather than creating a dangling
 * link; `confirmed = 1` is what makes a tag count in listTags().
 */
export async function setItemTags(itemId: string, tagIds: readonly string[]): Promise<void> {
  const unique = [...new Set(tagIds.filter((id) => id.length > 0))];
  const db = await getDatabase();

  await db.withTransactionAsync(async () => {
    await db.runAsync("DELETE FROM item_tags WHERE item_id = ? AND confirmed = 1;", itemId);
    for (const tagId of unique) {
      // ON CONFLICT, not INSERT OR IGNORE: choosing a tag the model already
      // proposed is the user adopting that proposal, so the existing
      // confirmed = 0 row must be promoted. INSERT OR IGNORE would leave it
      // unconfirmed, and the tag would silently not count.
      await db.runAsync(
        "INSERT INTO item_tags (item_id, tag_id, source, confidence, confirmed) " +
          "SELECT ?, id, 'user', NULL, 1 FROM tags WHERE id = ? " +
          "ON CONFLICT(item_id, tag_id) DO UPDATE SET " +
          "source = 'user', confirmed = 1, confidence = NULL;",
        itemId,
        tagId,
      );
    }
  });
  notifyItemsChanged();
}


/**
 * Attach one tag to many items in one transaction.
 *
 * The tag page's "add from all items" (owner, 2026-11-29: "标签详情页的功能按照分类
 * 详情页来"). Additive, unlike setItemTags(): filing an item under a tag must not
 * silently drop its other tags, so existing confirmed rows are kept and only the
 * missing link is inserted.
 *
 * Items that no longer exist and ids that do not resolve are skipped; a partial
 * batch is still a correct batch here because every row is independent.
 */
export async function addTagToItems(
  tagId: string,
  itemIds: readonly string[],
): Promise<number> {
  const items = [...new Set(itemIds.filter((id) => id.length > 0))];
  if (items.length === 0) {
    return 0;
  }

  const db = await getDatabase();
  const tag = await db.getFirstAsync<{ id: string }>(
    "SELECT id FROM tags WHERE id = ? LIMIT 1;",
    tagId,
  );
  if (tag === null) {
    return 0;
  }

  let added = 0;
  await db.withTransactionAsync(async () => {
    for (const itemId of items) {
      const result = await db.runAsync(
        "INSERT INTO item_tags (item_id, tag_id, source, confidence, confirmed) " +
          "SELECT id, ?, 'user', NULL, 1 FROM items WHERE id = ? AND deleted_at IS NULL " +
          "ON CONFLICT(item_id, tag_id) DO UPDATE SET " +
          "source = 'user', confirmed = 1, confidence = NULL;",
        tagId,
        itemId,
      );
      added += result.changes;
    }
  });

  if (added > 0) {
    notifyItemsChanged();
  }
  return added;
}

export interface ListItemsByTagOptions {
  readonly limit?: number;
  readonly cursor?: string | null;
  /** Archive axis; default false = the collection (see itemRepo.ItemFilter). */
  readonly archived?: boolean;
  /**
   * Ignore the archive axis entirely. The tag page now reads everything carrying
   * the tag, the same way a category does (owner, 2026-11-29: "标签详情页的功能
   * 按照分类详情页来").
   *
   * This also fixes the count mismatch: listTags counted every visible item with
   * the tag, while the page only showed unarchived ones, so a tag could claim
   * "3 条" and then open on an empty list (BUG-029).
   */
  readonly anyArchiveState?: boolean;
}

/** One page of the items carrying one tag, newest first. */
export async function listItemsByTag(
  tagId: string,
  options: ListItemsByTagOptions = {},
): Promise<Item[]> {
  return listRecent(options.limit ?? 50, options.cursor ?? null, tagFilter(tagId, options));
}

/** Same page as listItemsByTag() plus the cursor for the next one. */
export async function listItemsByTagPage(
  tagId: string,
  options: ListItemsByTagOptions = {},
): Promise<FeedPage> {
  return listFeedPage({
    limit: options.limit,
    cursor: options.cursor,
    filter: tagFilter(tagId, options),
  });
}

/**
 * One tag page request in itemRepo's filter shape.
 *
 * The tag axis lives in itemRepo's single WHERE builder (same EXISTS shape as
 * the folder axis) so the tag page pages exactly like the feed -- same cursor,
 * same +1 has-more probe -- instead of the screen intersecting two lists.
 */
function tagFilter(
  tagId: string,
  options: ListItemsByTagOptions,
): { tagId: string; archived: boolean; anyArchiveState: boolean } {
  return {
    tagId,
    archived: options.archived ?? false,
    anyArchiveState: options.anyArchiveState ?? false,
  };
}

/** Short unique suffix for a user tag id; the row id, not a secret. */
function uuidLike(): string {
  const random = Math.random().toString(36).slice(2, 10);
  return Date.now().toString(36) + random;
}
