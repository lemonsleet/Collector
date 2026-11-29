import {
  buildSearchQuery,
  buildSnippet,
  rankResults,
  SNIPPET_RADIUS,
  type CategoryL1,
  type ContentType,
  type Item,
  type ItemOrigin,
  type ItemStatus,
  type Platform,
  type SearchColumn,
  type SearchHit,
  type SummarySource,
} from "@collector/core";
import type { SQLiteDatabase } from "expo-sqlite";

import { notifyItemsChanged } from "./changeBus";
import { getDatabase } from "./database";
import { uuidv7 } from "./id";

/**
 * Item repository (ARCHITECTURE 9.2).
 *
 * snake_case <-> camelCase translation lives here and nowhere else: the UI only
 * ever sees core's Item type. Queries always filter deleted_at IS NULL unless the
 * caller is explicitly restoring.
 *
 * FTS double-write (ARCHITECTURE 3.3 leaves triggers vs repository open): this
 * repository owns the write. Reasons:
 *  - soft delete must remove the index row immediately; a trigger would need a
 *    second trigger plus a restore trigger, and restore re-inserts a rowid that
 *    FTS5 has already dropped;
 *  - one place to test (insert / update / delete) instead of SQLite trigger
 *    semantics that are invisible from TypeScript;
 *  - schema v1 ships without triggers, so v2 can add them without reconciling
 *    rows written by both mechanisms.
 * Every method that touches title/summary/notes/body_text calls syncFts().
 */

const ITEM_COLUMNS = [
  "id",
  "platform",
  "source_item_id",
  "url_canonical",
  "url_raw",
  "content_type",
  "title",
  "author_name",
  "cover_url",
  "cover_path",
  "published_at",
  "duration_sec",
  "body_text",
  "summary",
  "summary_source",
  "notes",
  "category_l1",
  "category_l2_id",
  "origin",
  "status",
  "saved_at",
  "updated_at",
  "deleted_at",
  "archived_at",
  "favorited_at",
  "dedupe_hash",
] as const;

const SELECT_COLUMNS = ITEM_COLUMNS.join(", ");

/** Same list, qualified for the two-table search join (title/summary exist on both). */
const SELECT_COLUMNS_QUALIFIED = ITEM_COLUMNS.map((column) => "i." + column).join(", ");

/**
 * LIKE fallback (1-2 code points). Only three columns are scanned, and the
 * matched_field CASE follows the ranking weight so the first hit is the one the
 * result is ranked by: summary > notes > title.
 */
const SEARCH_LIKE_SQL =
  "SELECT " +
  SELECT_COLUMNS_QUALIFIED +
  ", CASE" +
  " WHEN i.summary LIKE ? ESCAPE '\\' THEN 'summary'" +
  " WHEN i.notes LIKE ? ESCAPE '\\' THEN 'notes'" +
  " ELSE 'title' END AS matched_field" +
  " FROM items i" +
  " WHERE i.deleted_at IS NULL AND (" +
  "i.title LIKE ? ESCAPE '\\' OR" +
  " i.summary LIKE ? ESCAPE '\\' OR" +
  " i.notes LIKE ? ESCAPE '\\')" +
  " ORDER BY i.saved_at DESC, i.id DESC LIMIT ?;";

/**
 * FTS5 path (>= 3 code points). items_fts.rowid is written from items.rowid by
 * syncFts(), so the join is on the implicit rowid -- never on item text.
 *
 * matched_field comes from the FTS engine itself: highlight() wraps hits with
 * the sentinel pair char(1)/char(2) (control characters cannot occur in a
 * title), so instr() tells which column actually holds the hit. Empty markers
 * would NOT work -- highlight() returns the column text for every column of a
 * matching row, never NULL, which would misreport every hit as the first CASE
 * branch.
 *
 * bm25() only picks the candidate window (LIMIT); the final order is
 * rankResults() in the application layer.
 */
const SEARCH_FTS_SQL =
  "SELECT " +
  SELECT_COLUMNS_QUALIFIED +
  ", CASE" +
  " WHEN instr(highlight(items_fts, 1, char(1), char(2)), char(1)) > 0 THEN 'summary'" +
  " WHEN instr(highlight(items_fts, 3, char(1), char(2)), char(1)) > 0 THEN 'body_text'" +
  " WHEN instr(highlight(items_fts, 2, char(1), char(2)), char(1)) > 0 THEN 'notes'" +
  " ELSE 'title' END AS matched_field" +
  " FROM items_fts JOIN items i ON i.rowid = items_fts.rowid" +
  " WHERE items_fts MATCH ? AND i.deleted_at IS NULL" +
  " ORDER BY bm25(items_fts) ASC LIMIT ?;";

interface ItemRow {
  id: string;
  platform: string;
  source_item_id: string | null;
  url_canonical: string;
  url_raw: string;
  content_type: string;
  title: string | null;
  author_name: string | null;
  cover_url: string | null;
  cover_path: string | null;
  published_at: number | null;
  duration_sec: number | null;
  body_text: string | null;
  summary: string | null;
  summary_source: string | null;
  notes: string | null;
  category_l1: string | null;
  category_l2_id: string | null;
  origin: string;
  status: string;
  saved_at: number;
  updated_at: number;
  deleted_at: number | null;
  archived_at: number | null;
  favorited_at: number | null;
  dedupe_hash: string | null;
}

export interface NewItemInput {
  /** Caller-generated id so note/image URLs can embed it before insert. */
  readonly id?: string;
  readonly platform: Platform;
  readonly sourceItemId?: string | null;
  readonly urlCanonical: string;
  readonly urlRaw: string;
  readonly contentType: ContentType;
  readonly title?: string | null;
  readonly authorName?: string | null;
  readonly coverUrl?: string | null;
  readonly coverPath?: string | null;
  readonly publishedAt?: number | null;
  readonly durationSec?: number | null;
  readonly bodyText?: string | null;
  readonly summary?: string | null;
  readonly summarySource?: SummarySource | null;
  readonly notes?: string | null;
  readonly origin: readonly ItemOrigin[];
  readonly status?: ItemStatus;
  readonly savedAt?: number;
  readonly dedupeHash?: string | null;
  /** Notes have no remote metadata, so no job is queued for them. */
  readonly needsEnrich?: boolean;
}

export interface InsertNewResult {
  readonly item: Item;
  /** True when the canonical URL (or platform source id) already existed. */
  readonly duplicated: boolean;
}

export interface ItemMetaPatch {
  readonly sourceItemId?: string | null;
  readonly title?: string | null;
  readonly authorName?: string | null;
  readonly coverUrl?: string | null;
  readonly coverPath?: string | null;
  readonly publishedAt?: number | null;
  readonly durationSec?: number | null;
  readonly bodyText?: string | null;
  readonly summary?: string | null;
  readonly summarySource?: SummarySource | null;
  /** Controlled L1 category; written by the AI step, not editable in M1 UI. */
  readonly categoryL1?: CategoryL1 | null;
  readonly status?: ItemStatus;
}

export interface FeedCounts {
  readonly total: number;
  readonly pending: number;
  readonly failed: number;
}

/**
 * One search hit (ARCHITECTURE §9.2): the item, the field that matched, and a
 * display-ready context window around the hit. The UI re-splits `snippet` with
 * core's buildSnippet() to style the match, so no markup crosses this boundary.
 */
export interface SearchResult {
  readonly item: Item;
  readonly matchedField: SearchColumn;
  readonly snippet: string;
}

interface SearchRow extends ItemRow {
  matched_field: string | null;
}

function mapRow(row: ItemRow): Item {
  return {
    id: row.id,
    platform: row.platform,
    sourceItemId: row.source_item_id,
    urlCanonical: row.url_canonical,
    urlRaw: row.url_raw,
    contentType: row.content_type as ContentType,
    title: row.title,
    authorName: row.author_name,
    coverUrl: row.cover_url,
    coverPath: row.cover_path,
    publishedAt: row.published_at,
    durationSec: row.duration_sec,
    bodyText: row.body_text,
    summary: row.summary,
    summarySource: row.summary_source as SummarySource | null,
    notes: row.notes,
    categoryL1: row.category_l1 as CategoryL1 | null,
    categoryL2Id: row.category_l2_id,
    origin: parseOrigin(row.origin),
    status: row.status as ItemStatus,
    savedAt: row.saved_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    archivedAt: row.archived_at,
    favoritedAt: row.favorited_at,
    dedupeHash: row.dedupe_hash,
  };
}

function parseOrigin(raw: string): readonly ItemOrigin[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return ["manual"];
    }
    return parsed.filter((value): value is ItemOrigin => typeof value === "string");
  } catch {
    return ["manual"];
  }
}

/** Replace the FTS row for one item; safe when the index row is missing. */
async function syncFts(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync(
    "DELETE FROM items_fts WHERE rowid = (SELECT rowid FROM items WHERE id = ?);",
    id,
  );
  // A soft-deleted row must never be re-indexed by a late metadata or notes write.
  await db.runAsync(
    "INSERT INTO items_fts (rowid, title, summary, notes, body_text) " +
      "SELECT rowid, COALESCE(title, ''), COALESCE(summary, ''), COALESCE(notes, ''), " +
      "COALESCE(body_text, '') FROM items WHERE id = ? AND deleted_at IS NULL;",
    id,
  );
}

async function removeFts(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync(
    "DELETE FROM items_fts WHERE rowid = (SELECT rowid FROM items WHERE id = ?);",
    id,
  );
}

async function ensureEnrichJob(db: SQLiteDatabase, itemId: string, now: number): Promise<void> {
  await db.runAsync(
    "INSERT OR IGNORE INTO enrich_jobs (id, item_id, kind, state, attempts, next_run_at) " +
      "VALUES (?, ?, 'meta', 'pending', 0, ?);",
    "job_" + itemId,
    itemId,
    now,
  );
}

/**
 * Insert one item and its index row in a single transaction.
 *
 * A canonical match returns the existing visible item. A canonical match on a
 * soft-deleted item re-collects that row (same id, notes and summary preserved)
 * instead of creating a duplicate the unique index would reject anyway.
 */
export async function insertNew(input: NewItemInput): Promise<InsertNewResult> {
  const db = await getDatabase();
  const now = input.savedAt ?? Date.now();
  const id = input.id ?? uuidv7(now);

  let result: InsertNewResult | null = null;

  await db.withTransactionAsync(async () => {
    const byCanonical = await db.getFirstAsync<ItemRow>(
      "SELECT " + SELECT_COLUMNS + " FROM items WHERE url_canonical = ? LIMIT 1;",
      input.urlCanonical,
    );
    if (byCanonical !== null) {
      if (byCanonical.deleted_at !== null) {
        await db.runAsync(
          "UPDATE items SET deleted_at = NULL, updated_at = ? WHERE id = ?;",
          now,
          byCanonical.id,
        );
        await syncFts(db, byCanonical.id);
        result = {
          item: mapRow({ ...byCanonical, deleted_at: null, updated_at: now }),
          duplicated: false,
        };
        return;
      }
      result = { item: mapRow(byCanonical), duplicated: true };
      return;
    }

    if (input.sourceItemId !== null && input.sourceItemId !== undefined) {
      const bySource = await db.getFirstAsync<ItemRow>(
        "SELECT " +
          SELECT_COLUMNS +
          " FROM items WHERE platform = ? AND source_item_id = ? LIMIT 1;",
        input.platform,
        input.sourceItemId,
      );
      if (bySource !== null) {
        if (bySource.deleted_at !== null) {
          await db.runAsync(
            "UPDATE items SET deleted_at = NULL, updated_at = ? WHERE id = ?;",
            now,
            bySource.id,
          );
          await syncFts(db, bySource.id);
          result = {
            item: mapRow({ ...bySource, deleted_at: null, updated_at: now }),
            duplicated: false,
          };
          return;
        }
        result = { item: mapRow(bySource), duplicated: true };
        return;
      }
    }

    const status: ItemStatus = input.status ?? "pending_enrich";
    await db.runAsync(
      "INSERT INTO items (" +
        "id, platform, source_item_id, url_canonical, url_raw, content_type, title, " +
        "author_name, cover_url, cover_path, published_at, duration_sec, body_text, " +
        "summary, summary_source, notes, origin, status, saved_at, updated_at, archived_at, " +
        "dedupe_hash" +
        ") VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?);",
      id,
      input.platform,
      input.sourceItemId ?? null,
      input.urlCanonical,
      input.urlRaw,
      input.contentType,
      input.title ?? null,
      input.authorName ?? null,
      input.coverUrl ?? null,
      input.coverPath ?? null,
      input.publishedAt ?? null,
      input.durationSec ?? null,
      input.bodyText ?? null,
      input.summary ?? null,
      input.summarySource ?? null,
      input.notes ?? null,
      JSON.stringify(input.origin),
      status,
      now,
      now,
      // A freshly collected item is never archived; archiving is an explicit act.
      null,
      input.dedupeHash ?? null,
    );

    const inserted = await db.getFirstAsync<ItemRow>(
      "SELECT " + SELECT_COLUMNS + " FROM items WHERE id = ?;",
      id,
    );
    if (inserted === null) {
      throw new Error("insertNew: inserted row not readable");
    }
    await syncFts(db, id);
    if (input.needsEnrich !== false) {
      await ensureEnrichJob(db, id, now);
    }
    result = { item: mapRow(inserted), duplicated: false };
  });

  notifyItemsChanged();
  if (result === null) {
    throw new Error("insertNew: transaction produced no result");
  }
  return result;
}

export async function getById(id: string): Promise<Item | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<ItemRow>(
    "SELECT " + SELECT_COLUMNS + " FROM items WHERE id = ? AND deleted_at IS NULL;",
    id,
  );
  return row === null ? null : mapRow(row);
}

/**
 * Orthogonal narrowing axes (ARCHITECTURE §3.1): platform is a registry id read
 * from `items.platform`, folder is a user category read through folder_items.
 * They combine with AND, so "B站 + AI学习" is one SQL query, not two lists
 * intersected in the UI.
 */
export interface ItemFilter {
  readonly platform?: Platform | null;
  readonly folderId?: string | null;
  /**
   * Archive axis (REQUIREMENTS-V2 §6.1). Default false: the feed shows the
   * collection, and an archived item leaves it. true reads the 归档 view.
   */
  readonly archived?: boolean;
  /**
   * Ignore the archive axis entirely (owner, 2026-11-29: "分类详情中，只要数据
   * 加入到某个分类，不论有没有归档都显示"). A category is a place the user put
   * something; whether it is also archived is a different question, and hiding an
   * archived row from its own category made the category look wrong.
   *
   * Only category browsing sets this. The feed and the archive view keep the
   * axis, because there the axis IS the view.
   */
  readonly anyArchiveState?: boolean;
  /**
   * Star axis (owner, 2026-11-29: "收藏的内容也可以归档，归档不会影响收藏状态").
   * true reads only the items the user starred; false/absent does not filter on
   * the star at all.
   *
   * Deliberately independent of `archived`: starring records "I chose this", and
   * archiving records "I am done with it". An item can be both, so the star axis
   * must not inherit the archive axis' default. The 收藏 system category sets
   * anyArchiveState alongside it for exactly that reason.
   */
  readonly favorited?: boolean;
  /**
   * Set when `folderId` names a category whose descendants must be included:
   * the folder page shows everything below the category, not just its own links.
   * The id list is resolved by folderRepo (see listDescendantFolderIds) so the
   * recursive CTE stays in one place.
   */
  readonly folderIds?: readonly string[] | null;
  /** Confirmed-tag axis: one tag id, read through item_tags (see tagRepo). */
  readonly tagId?: string | null;
}

/** A bare platform string keeps the pre-folder call sites working. */
export type ItemFilterInput = ItemFilter | Platform | null | undefined;

function normalizeFilter(input: ItemFilterInput): {
  platform: Platform | null;
  folderId: string | null;
  folderIds: readonly string[] | null;
  tagId: string | null;
  archived: boolean;
  anyArchiveState: boolean;
  favorited: boolean;
} {
  if (input === null || input === undefined) {
    return {
      platform: null,
      folderId: null,
      folderIds: null,
      tagId: null,
      archived: false,
      anyArchiveState: false,
      favorited: false,
    };
  }
  if (typeof input === "string") {
    return {
      platform: input.length > 0 ? input : null,
      folderId: null,
      folderIds: null,
      tagId: null,
      archived: false,
      anyArchiveState: false,
      favorited: false,
    };
  }
  const platform = input.platform ?? null;
  const folderId = input.folderId ?? null;
  const ids = input.folderIds ?? null;
  const tagId = input.tagId ?? null;
  return {
    platform: platform !== null && platform.length > 0 ? platform : null,
    folderId: folderId !== null && folderId.length > 0 ? folderId : null,
    folderIds: ids !== null && ids.length > 0 ? ids : null,
    tagId: tagId !== null && tagId.length > 0 ? tagId : null,
    archived: input.archived ?? false,
    anyArchiveState: input.anyArchiveState ?? false,
    favorited: input.favorited ?? false,
  };
}

/**
 * WHERE clauses shared by the list and count queries, so a filtered header count
 * can never disagree with the rows below it.
 *
 * The folder axis is an EXISTS subquery, not a JOIN: folder_items is a
 * many-to-many link, and EXISTS keeps one row per item by construction -- no
 * DISTINCT pass, no row multiplication, and LIMIT/cursor paging stays exact.
 */
function filterClauses(input: ItemFilterInput): {
  conditions: string[];
  params: Array<string | number>;
} {
  const { platform, folderId, folderIds, tagId, archived, anyArchiveState, favorited } =
    normalizeFilter(input);
  const conditions: string[] = ["i.deleted_at IS NULL"];
  const params: Array<string | number> = [];

  // Archive axis: the default read is the collection (archived_at IS NULL), so
  // an archived item disappears from the feed by construction rather than by a
  // UI filter that a new caller could forget. anyArchiveState skips the axis
  // entirely for category browsing (see ItemFilter.anyArchiveState).
  if (!anyArchiveState) {
    conditions.push(archived ? "i.archived_at IS NOT NULL" : "i.archived_at IS NULL");
  }

  // Star axis. Independent of the archive axis on purpose: an item that is both
  // starred and archived still belongs to 收藏 (owner, 2026-11-29).
  if (favorited) {
    conditions.push("i.favorited_at IS NOT NULL");
  }

  if (platform !== null) {
    conditions.push("i.platform = ?");
    params.push(platform);
  }
  // folderIds (a whole subtree) wins over folderId; folderRepo always passes the
  // resolved list, and an explicit empty list means "nothing selected".
  if (folderIds !== null) {
    const placeholders = folderIds.map(() => "?").join(", ");
    conditions.push(
      "EXISTS (SELECT 1 FROM folder_items fi WHERE fi.folder_id IN (" +
        placeholders +
        ") AND fi.item_id = i.id)",
    );
    params.push(...folderIds);
  } else if (folderId !== null) {
    conditions.push(
      "EXISTS (SELECT 1 FROM folder_items fi WHERE fi.folder_id = ? AND fi.item_id = i.id)",
    );
    params.push(folderId);
  }
  // Confirmed tag links only (ARCHITECTURE §9.3-3: an unconfirmed AI proposal
  // must never reach a filter). Same EXISTS shape as the folder axis, so one
  // item carrying several tags still appears exactly once.
  if (tagId !== null) {
    conditions.push(
      "EXISTS (SELECT 1 FROM item_tags it WHERE it.tag_id = ? AND it.item_id = i.id " +
        "AND it.confirmed = 1)",
    );
    params.push(tagId);
  }

  return { conditions, params };
}

/**
 * Newest first. Cursor is the previous page's last item encoded as
 * savedAt:id (see decodeCursor), so equal timestamps never repeat a row.
 *
 * `filter` narrows the list to a platform registry id (ARCHITECTURE §3.1: a
 * platform collection is a view, `WHERE platform = ?`, never a folder_items row)
 * and/or to a user folder through folder_items. The filter runs in SQL rather
 * than in the UI, so paging and the header count see the same set.
 */
export async function listRecent(
  limit = 50,
  cursor?: string | null,
  filter?: ItemFilterInput,
): Promise<Item[]> {
  const db = await getDatabase();
  const safeLimit = Math.max(1, Math.min(200, Math.trunc(limit)));
  const decoded = decodeCursor(cursor);

  const { conditions, params } = filterClauses(filter);

  if (decoded !== null) {
    conditions.push("(i.saved_at < ? OR (i.saved_at = ? AND i.id < ?))");
    params.push(decoded.savedAt, decoded.savedAt, decoded.id);
  }
  params.push(safeLimit);

  const rows = await db.getAllAsync<ItemRow>(
    "SELECT " +
      SELECT_COLUMNS_QUALIFIED +
      " FROM items i WHERE " +
      conditions.join(" AND ") +
      " ORDER BY i.saved_at DESC, i.id DESC LIMIT ?;",
    ...params,
  );

  return rows.map(mapRow);
}

/**
 * Number of visible rows matching the same filter listRecent() pages through.
 * The feed header ("B站 · AI学习 · 32 条") must count the filtered set, not the
 * capped page, so it comes from SQL instead of `items.length`.
 */
export async function countVisible(filter?: ItemFilterInput): Promise<number> {
  const db = await getDatabase();
  const { conditions, params } = filterClauses(filter);
  const row = await db.getFirstAsync<{ count: number }>(
    "SELECT COUNT(*) AS count FROM items i WHERE " + conditions.join(" AND ") + ";",
    ...params,
  );
  return row?.count ?? 0;
}

/** Rows the Feed asks for per page; also the unit the cursor advances by. */
export const FEED_PAGE_SIZE = 50;

/** Cursor value for listRecent(): the page's last row as "savedAt:id". */
export function encodeCursor(item: Item): string {
  return String(item.savedAt) + ":" + item.id;
}

export interface FeedPage {
  readonly items: readonly Item[];
  /** Pass to the next listFeedPage() call; null means this was the last page. */
  readonly nextCursor: string | null;
}

/**
 * One Feed page plus the cursor that reads the next one.
 *
 * "Is there more" is answered by asking for one row beyond the page instead of
 * running a second COUNT: the extra row is dropped before returning, and its
 * presence is exactly the has-more signal. One read, one window, no way for the
 * footer and the list to disagree about where the end is.
 *
 * The cap is 199 so the +1 probe stays inside listRecent()'s own 200-row limit.
 */
export async function listFeedPage(options: {
  readonly limit?: number;
  readonly cursor?: string | null;
  readonly filter?: ItemFilterInput;
}): Promise<FeedPage> {
  const requested = Math.trunc(options.limit ?? FEED_PAGE_SIZE);
  const limit = Math.max(1, Math.min(199, requested));
  const rows = await listRecent(limit + 1, options.cursor ?? null, options.filter);
  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  const hasMore = rows.length > limit && last !== undefined;
  return { items, nextCursor: hasMore ? encodeCursor(last) : null };
}

/**
 * item_source_meta key the Bilibili importer writes for a favorite whose
 * platform row carries attr != 0 (gone / private): "1" invalid, "0" fine.
 *
 * It stays in the side table rather than becoming an items column on purpose:
 * marking an item invalid is metadata about the source, and it must never touch
 * the search index or force a schema migration.
 */
export const SOURCE_META_INVALID = "invalid";

/** Read one item_source_meta value (written as JSON); null when absent. */
export async function readSourceMeta(itemId: string, key: string): Promise<string | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value_json: string }>(
    "SELECT value_json FROM item_source_meta WHERE item_id = ? AND key = ? LIMIT 1;",
    itemId,
    key,
  );
  if (row === null) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(row.value_json);
    return typeof parsed === "string" ? parsed : String(parsed);
  } catch {
    return row.value_json;
  }
}

/** True when the source marked this item as gone (已失效). */
export async function isItemInvalid(itemId: string): Promise<boolean> {
  return (await readSourceMeta(itemId, SOURCE_META_INVALID)) === "1";
}

/**
 * Which of `itemIds` are marked invalid, in one query per chunk.
 *
 * The Feed and the category page ask this once for the page they are about to
 * render, so the badge costs one extra read per page instead of a lookup per
 * card (and never an N+1 over the list).
 */
export async function listInvalidItemIds(itemIds: readonly string[]): Promise<Set<string>> {
  const invalid = new Set<string>();
  if (itemIds.length === 0) {
    return invalid;
  }
  const db = await getDatabase();
  // SQLite's default host-parameter limit is 999; chunk so a big batch cannot fail.
  for (let offset = 0; offset < itemIds.length; offset += 500) {
    const chunk = itemIds.slice(offset, offset + 500);
    const placeholders = chunk.map(() => "?").join(", ");
    const rows = await db.getAllAsync<{ item_id: string }>(
      "SELECT item_id FROM item_source_meta WHERE key = ? AND value_json = ? " +
        "AND item_id IN (" +
        placeholders +
        ");",
      SOURCE_META_INVALID,
      JSON.stringify("1"),
      ...chunk,
    );
    for (const row of rows) {
      invalid.add(row.item_id);
    }
  }
  return invalid;
}

/**
 * Full-text search over local data only (ARCHITECTURE §3.3, PRD §7.4).
 *
 * The length decision happens here, never in the UI: 1-2 code points go to LIKE
 * over title/summary/notes, >= 3 go to items_fts MATCH. Empty or whitespace-only
 * input is not a search and returns [] (the UI shows recent items instead).
 *
 * Both paths filter deleted_at, return at most `limit` candidates, and hand the
 * same {matchedField, savedAt} shape to core's rankResults(), so bm25 and LIKE
 * scores are never compared with each other.
 */
export async function search(text: string, limit = 50): Promise<SearchResult[]> {
  const route = buildSearchQuery(text);
  if (route === null) {
    return [];
  }

  const db = await getDatabase();
  const safeLimit = Math.max(1, Math.min(200, Math.trunc(limit)));

  let rows: SearchRow[];
  if (route.mode === "like") {
    if (route.likePattern === null) {
      return [];
    }
    const pattern = route.likePattern;
    rows = await db.getAllAsync<SearchRow>(
      SEARCH_LIKE_SQL,
      pattern,
      pattern,
      pattern,
      pattern,
      pattern,
      safeLimit,
    );
  } else {
    if (route.matchExpression === null) {
      return [];
    }
    rows = await db.getAllAsync<SearchRow>(SEARCH_FTS_SQL, route.matchExpression, safeLimit);
  }

  const hits: Array<SearchHit & { readonly item: Item }> = [];
  for (const row of rows) {
    const matchedField = toSearchColumn(row.matched_field);
    if (matchedField === null) {
      continue;
    }
    const item = mapRow(row);
    const window = buildSnippet(fieldText(item, matchedField), route.text, SNIPPET_RADIUS);
    hits.push({
      itemId: item.id,
      matchedField,
      snippet: window.before + window.match + window.after,
      savedAt: item.savedAt,
      item,
    });
  }

  return rankResults(hits).map(({ item, matchedField, snippet }) => ({
    item,
    matchedField,
    snippet,
  }));
}

function toSearchColumn(value: string | null): SearchColumn | null {
  switch (value) {
    case "title":
    case "summary":
    case "notes":
    case "body_text":
      return value;
    default:
      return null;
  }
}

function fieldText(item: Item, field: SearchColumn): string {
  switch (field) {
    case "title":
      return item.title ?? "";
    case "summary":
      return item.summary ?? "";
    case "notes":
      return item.notes ?? "";
    case "body_text":
      return item.bodyText ?? "";
  }
}

function decodeCursor(cursor?: string | null): { savedAt: number; id: string } | null {
  if (cursor === null || cursor === undefined) {
    return null;
  }
  const separator = cursor.indexOf(":");
  if (separator <= 0) {
    return null;
  }
  const savedAt = Number(cursor.slice(0, separator));
  if (!Number.isSafeInteger(savedAt)) {
    return null;
  }
  return { savedAt, id: cursor.slice(separator + 1) };
}

/**
 * Merge a metadata patch. undefined means "leave as is"; null clears.
 * The caller supplies parser output, so unrelated fields stay untouched.
 */
export async function updateMeta(id: string, patch: ItemMetaPatch): Promise<Item | null> {
  const db = await getDatabase();
  const current = await db.getFirstAsync<ItemRow>(
    "SELECT " + SELECT_COLUMNS + " FROM items WHERE id = ?;",
    id,
  );
  if (current === null) {
    return null;
  }

  const next = {
    sourceItemId: patch.sourceItemId !== undefined ? patch.sourceItemId : current.source_item_id,
    title: patch.title !== undefined ? patch.title : current.title,
    authorName: patch.authorName !== undefined ? patch.authorName : current.author_name,
    coverUrl: patch.coverUrl !== undefined ? patch.coverUrl : current.cover_url,
    coverPath: patch.coverPath !== undefined ? patch.coverPath : current.cover_path,
    publishedAt: patch.publishedAt !== undefined ? patch.publishedAt : current.published_at,
    durationSec: patch.durationSec !== undefined ? patch.durationSec : current.duration_sec,
    bodyText: patch.bodyText !== undefined ? patch.bodyText : current.body_text,
    summary: patch.summary !== undefined ? patch.summary : current.summary,
    summarySource: patch.summarySource !== undefined ? patch.summarySource : current.summary_source,
    categoryL1: patch.categoryL1 !== undefined ? patch.categoryL1 : current.category_l1,
    status: patch.status !== undefined ? patch.status : current.status,
  };

  const now = Date.now();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      "UPDATE items SET " +
        "source_item_id = ?, title = ?, author_name = ?, cover_url = ?, cover_path = ?, " +
        "published_at = ?, duration_sec = ?, body_text = ?, summary = ?, " +
        "summary_source = ?, category_l1 = ?, status = ?, updated_at = ? WHERE id = ?;",
      next.sourceItemId,
      next.title,
      next.authorName,
      next.coverUrl,
      next.coverPath,
      next.publishedAt,
      next.durationSec,
      next.bodyText,
      next.summary,
      next.summarySource,
      next.categoryL1,
      next.status,
      now,
      id,
    );
    await syncFts(db, id);
  });

  notifyItemsChanged();
  const updated = await db.getFirstAsync<ItemRow>(
    "SELECT " + SELECT_COLUMNS + " FROM items WHERE id = ?;",
    id,
  );
  return updated === null ? null : mapRow(updated);
}

export async function updateNotes(id: string, notes: string): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      "UPDATE items SET notes = ?, updated_at = ? WHERE id = ?;",
      notes,
      Date.now(),
      id,
    );
    await syncFts(db, id);
  });
  notifyItemsChanged();
}

/** Soft delete: hidden from every read and removed from the search index. */
export async function softDelete(id: string): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await removeFts(db, id);
    await db.runAsync(
      "UPDATE items SET deleted_at = ?, updated_at = ? WHERE id = ?;",
      Date.now(),
      Date.now(),
      id,
    );
  });
  notifyItemsChanged();
}

/** Undo for softDelete; the FTS row is rebuilt from the item row. */
export async function restore(id: string): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      "UPDATE items SET deleted_at = NULL, updated_at = ? WHERE id = ?;",
      Date.now(),
      id,
    );
    await syncFts(db, id);
  });
  notifyItemsChanged();
}

/**
 * Move an item into the 归档 system category (REQUIREMENTS-V2 §2.2).
 *
 * Archiving is NOT deleting: `deleted_at` stays NULL, the row keeps its folder
 * links and tags, and the item is still readable from the archive view. Only the
 * feed query stops returning it (filterClauses' archive axis).
 *
 * Idempotent: archiving an already-archived item keeps the original timestamp
 * rather than moving the item to the top of the archive on every tap.
 */
export async function archiveItem(id: string): Promise<void> {
  const db = await getDatabase();
  const now = Date.now();
  const result = await db.runAsync(
    "UPDATE items SET archived_at = ?, updated_at = ? " +
      "WHERE id = ? AND deleted_at IS NULL AND archived_at IS NULL;",
    now,
    now,
    id,
  );
  if (result.changes > 0) {
    notifyItemsChanged();
  }
}

/** Take an item out of the archive, back into the feed. Idempotent like archiveItem(). */
export async function unarchiveItem(id: string): Promise<void> {
  const db = await getDatabase();
  const result = await db.runAsync(
    "UPDATE items SET archived_at = NULL, updated_at = ? " +
      "WHERE id = ? AND deleted_at IS NULL AND archived_at IS NOT NULL;",
    Date.now(),
    id,
  );
  if (result.changes > 0) {
    notifyItemsChanged();
  }
}

/**
 * Star an item (the card's 收藏 action, schema v5).
 *
 * Distinct from archiving: this records that the user chose the item, and it does
 * NOT change where the item shows up. A link that arrives by share is in the
 * collection but unstarred, which is why the star starts empty.
 *
 * Idempotent: starring an already-starred item keeps the original timestamp so the
 * "starred on" date does not move on every tap.
 */
export async function favoriteItem(id: string): Promise<void> {
  const db = await getDatabase();
  const now = Date.now();
  const result = await db.runAsync(
    "UPDATE items SET favorited_at = ?, updated_at = ? " +
      "WHERE id = ? AND deleted_at IS NULL AND favorited_at IS NULL;",
    now,
    now,
    id,
  );
  if (result.changes > 0) {
    notifyItemsChanged();
  }
}

/** Remove the star; the item stays in the collection. Idempotent like favoriteItem(). */
export async function unfavoriteItem(id: string): Promise<void> {
  const db = await getDatabase();
  const result = await db.runAsync(
    "UPDATE items SET favorited_at = NULL, updated_at = ? " +
      "WHERE id = ? AND deleted_at IS NULL AND favorited_at IS NOT NULL;",
    Date.now(),
    id,
  );
  if (result.changes > 0) {
    notifyItemsChanged();
  }
}

/**
 * Counts behind the two system categories.
 *
 * Renamed from ArchiveStateCounts when 收藏 became the star set (owner,
 * 2026-11-29): "收藏" used to mean "everything not archived", which was the feed
 * under another name and collided with the star's own 收藏.
 */
export interface SystemCategoryCounts {
  /**
   * Visible starred items, archived or not. Deliberately not "not archived":
   * an item keeps its star when it is archived.
   */
  readonly saved: number;
  /** Visible items that are archived, starred or not. */
  readonly archived: number;
}

/**
 * Both system-category counts in one read.
 *
 * One query, not two: the two numbers are shown next to each other in the
 * category page, and a pair from two statements could disagree when an archive
 * lands in between. Soft-deleted rows are excluded from both.
 */
export async function countSystemCategories(): Promise<SystemCategoryCounts> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ saved: number; archived: number }>(
    "SELECT " +
      // The two axes are orthogonal: an item can be starred AND archived, and
      // then it counts once in each. Summing them is not the total.
      "COALESCE(SUM(CASE WHEN favorited_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS saved, " +
      "COALESCE(SUM(CASE WHEN archived_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS archived " +
      "FROM items WHERE deleted_at IS NULL;",
  );
  return { saved: row?.saved ?? 0, archived: row?.archived ?? 0 };
}

export async function getFeedCounts(): Promise<FeedCounts> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ total: number; pending: number; failed: number }>(
    "SELECT COUNT(*) AS total, " +
      "COALESCE(SUM(CASE WHEN status = 'pending_enrich' THEN 1 ELSE 0 END), 0) AS pending, " +
      "COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) AS failed " +
      "FROM items WHERE deleted_at IS NULL;",
  );
  return { total: row?.total ?? 0, pending: row?.pending ?? 0, failed: row?.failed ?? 0 };
}

/** Visible duplicate lookup used by the paste sheet before it inserts. */
export async function findVisibleByCanonical(urlCanonical: string): Promise<Item | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<ItemRow>(
    "SELECT " +
      SELECT_COLUMNS +
      " FROM items WHERE url_canonical = ? AND deleted_at IS NULL LIMIT 1;",
    urlCanonical,
  );
  return row === null ? null : mapRow(row);
}

export async function setItemStatus(id: string, status: ItemStatus): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    "UPDATE items SET status = ?, updated_at = ? WHERE id = ?;",
    status,
    Date.now(),
    id,
  );
  notifyItemsChanged();
}

/** Parser extras land in item_source_meta (ARCHITECTURE 3.2). */
export async function saveSourceMeta(
  itemId: string,
  extra: Readonly<Record<string, string>>,
): Promise<void> {
  const entries = Object.entries(extra);
  if (entries.length === 0) {
    return;
  }
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    for (const [key, value] of entries) {
      await db.runAsync(
        "INSERT INTO item_source_meta (item_id, key, value_json) VALUES (?, ?, ?) " +
          "ON CONFLICT(item_id, key) DO UPDATE SET value_json = excluded.value_json;",
        itemId,
        key,
        JSON.stringify(value),
      );
    }
  });
}

/**
 * Last enrich failure as "kind:httpStatus" (empty string when none).
 * The detail page uses the kind to distinguish "platform removed" from a
 * transient rate limit without exposing parse internals to the UI.
 */
export async function getEnrichError(itemId: string): Promise<string | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ last_error: string | null }>(
    "SELECT last_error FROM enrich_jobs WHERE item_id = ? ORDER BY attempts DESC LIMIT 1;",
    itemId,
  );
  return row?.last_error ?? null;
}

export async function startEnrichJob(itemId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    "UPDATE enrich_jobs SET state = 'running', attempts = attempts + 1 WHERE id = ?;",
    "job_" + itemId,
  );
}

export async function finishEnrichJob(
  itemId: string,
  state: "done" | "failed" | "pending",
  lastError: string | null,
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    "UPDATE enrich_jobs SET state = ?, last_error = ?, next_run_at = ? WHERE id = ?;",
    state,
    lastError,
    state === "pending" ? Date.now() + 60_000 : null,
    "job_" + itemId,
  );
}

/**
 * Items whose enrich job never finished (cold start after a crash / kill):
 * `running` is treated as interrupted (ARCHITECTURE §9.4).
 */
export async function listRecoverableEnrichItemIds(limit = 100): Promise<string[]> {
  const db = await getDatabase();
  const safeLimit = Math.max(1, Math.min(200, Math.trunc(limit)));
  const rows = await db.getAllAsync<{ item_id: string }>(
    "SELECT j.item_id FROM enrich_jobs j JOIN items i ON i.id = j.item_id " +
      "WHERE j.state IN ('pending', 'running') AND i.deleted_at IS NULL " +
      "ORDER BY COALESCE(j.next_run_at, 0) ASC, j.rowid ASC LIMIT ?;",
    safeLimit,
  );
  return rows.map((row) => row.item_id);
}

/**
 * Saved items that have metadata but no summary yet, newest first. Used after
 * the user configures AI: the earlier items get organized too, not just the
 * next share.
 */
export async function listUnsummarizedItemIds(limit = 50): Promise<string[]> {
  const db = await getDatabase();
  const safeLimit = Math.max(1, Math.min(200, Math.trunc(limit)));
  const rows = await db.getAllAsync<{ id: string }>(
    "SELECT id FROM items WHERE deleted_at IS NULL AND status = 'ready' " +
      "AND (summary IS NULL OR TRIM(summary) = '') " +
      "AND platform IN ('bilibili', 'youtube', 'web') " +
      "ORDER BY saved_at DESC LIMIT ?;",
    safeLimit,
  );
  return rows.map((row) => row.id);
}

/**
 * Apply the tags the model picked to one item.
 *
 * Owner, 2026-11-29: "ai整理需要支持能够自动给内容添加标签". Until now the model's
 * in-vocabulary tags were parsed, validated, and then dropped on the floor --
 * only the out-of-vocabulary ones were kept, as an unconfirmed review queue. So
 * auto-organize produced a summary and a category but the tag page stayed empty.
 *
 * Both sets are now written, but they are not equal:
 *
 *  - in-vocabulary tags become CONFIRMED rows (confirmed = 1, source = 'ai'), so
 *    they appear on the tag page and filter immediately -- that is what "自动加
 *    标签" has to mean to be worth anything;
 *  - out-of-vocabulary tags stay unconfirmed proposals, exactly as before, so a
 *    guess the model invented cannot enter the user's vocabulary unreviewed.
 *
 * Re-organizing replaces this item's AI rows and leaves the user's own
 * (source = 'user') rows alone, so a re-run can never undo a manual edit.
 */
export async function applyAiTags(
  itemId: string,
  confirmed: readonly string[],
  proposed: readonly string[],
): Promise<void> {
  const clean = (values: readonly string[]): string[] => {
    const seen: string[] = [];
    for (const raw of values) {
      const name = raw.trim();
      if (name.length > 0 && !seen.includes(name)) {
        seen.push(name);
      }
    }
    return seen;
  };

  const confirmedNames = clean(confirmed);
  const proposedNames = clean(proposed).filter((name) => !confirmedNames.includes(name));
  if (confirmedNames.length === 0 && proposedNames.length === 0) {
    return;
  }

  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    // Only this item's AI rows: a user's manual tag survives a re-organize.
    await db.runAsync("DELETE FROM item_tags WHERE item_id = ? AND source = 'ai';", itemId);

    const link = async (name: string, isConfirmed: boolean): Promise<void> => {
      await db.runAsync(
        "INSERT OR IGNORE INTO tags (id, name, kind) VALUES (?, ?, 'ai');",
        "tag_ai_" + name,
        name,
      );
      // Read the id back: a same-named row (user/system) may already own the name.
      const row = await db.getFirstAsync<{ id: string }>(
        "SELECT id FROM tags WHERE name = ? COLLATE NOCASE LIMIT 1;",
        name,
      );
      if (row === null) {
        return;
      }
      // ON CONFLICT, not INSERT OR IGNORE: a name the user already tagged by hand
      // must not be demoted from confirmed to a pending proposal.
      await db.runAsync(
        "INSERT INTO item_tags (item_id, tag_id, source, confidence, confirmed) " +
          "VALUES (?, ?, 'ai', NULL, ?) " +
          "ON CONFLICT(item_id, tag_id) DO UPDATE SET " +
          "confirmed = MAX(confirmed, excluded.confirmed), " +
          "source = CASE WHEN item_tags.confirmed = 1 THEN item_tags.source ELSE 'ai' END;",
        itemId,
        row.id,
        isConfirmed ? 1 : 0,
      );
    };

    for (const name of confirmedNames) {
      await link(name, true);
    }
    for (const name of proposedNames) {
      await link(name, false);
    }

    // Drop AI tag rows nothing points at any more, so re-organizing does not
    // leave an ever-growing graveyard of unused names.
    await db.runAsync(
      "DELETE FROM tags WHERE kind = 'ai' AND id NOT IN (SELECT tag_id FROM item_tags);",
    );
  });
  notifyItemsChanged();
}


