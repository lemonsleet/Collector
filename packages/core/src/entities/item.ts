import type { CategoryL1 } from "./category";

/**
 * Source platform id (ARCHITECTURE §3.1 / `items.platform`).
 *
 * Deliberately a plain string, not a union: the platform list is data
 * (ARCHITECTURE §3.6 `platforms` registry, BUILTIN_PLATFORMS). Adding a platform
 * must not require touching this type, the parsers or the UI, and historical
 * rows must keep rendering after a platform is disabled or removed. Validate ids
 * with `findPlatformDef` / `resolvePlatform` where a registry is available.
 *
 * Platform collections are views (WHERE platform = ?), never folder_items rows.
 */
export type Platform = string;

/** Content shape, maps to `items.content_type`. */
export type ContentType = "video" | "article" | "image" | "note" | "link";

/**
 * Summary provenance, V1 has exactly four values (ARCHITECTURE §3.2
 * `items.summary_source`). "none" means no summary yet.
 */
export type SummarySource = "web" | "meta" | "user_note" | "none";

export const SUMMARY_SOURCE_VALUES = [
  "web",
  "meta",
  "user_note",
  "none",
] as const satisfies readonly SummarySource[];

/** How the item was collected; stored as a JSON array in `items.origin`. */
export type ItemOrigin = "share" | "sync" | "manual";

export const ITEM_ORIGIN_VALUES = [
  "share",
  "sync",
  "manual",
] as const satisfies readonly ItemOrigin[];

/** Enrichment state, maps to `items.status`. */
export type ItemStatus = "pending_enrich" | "ready" | "failed";

export const ITEM_STATUS_VALUES = [
  "pending_enrich",
  "ready",
  "failed",
] as const satisfies readonly ItemStatus[];

/**
 * One collected item, camelCase domain view.
 *
 * snake_case <-> camelCase mapping lives in apps/mobile/src/data (stage 6);
 * core must not know about SQLite.
 *
 * `deletedAt` is a soft delete: NULL = visible. M1 already writes it,
 * the recycle-bin UI arrives in M2 (ARCHITECTURE §3.2).
 *
 * `archivedAt` is the "归档" state (REQUIREMENTS-V2 §6.1): non-NULL means the
 * item left the feed but is still in the collection, reachable from the 归档
 * system category. It is orthogonal to `deletedAt` -- archived items are still
 * visible everywhere `deleted_at IS NULL` is the filter.
 */
export interface Item {
  readonly id: string;
  readonly platform: Platform;
  readonly sourceItemId: string | null;
  readonly urlCanonical: string;
  readonly urlRaw: string;
  readonly contentType: ContentType;
  readonly title: string | null;
  readonly authorName: string | null;
  readonly coverUrl: string | null;
  readonly coverPath: string | null;
  readonly publishedAt: number | null;
  readonly durationSec: number | null;
  readonly bodyText: string | null;
  readonly summary: string | null;
  readonly summarySource: SummarySource | null;
  readonly notes: string | null;
  readonly categoryL1: CategoryL1 | null;
  readonly categoryL2Id: string | null;
  readonly origin: readonly ItemOrigin[];
  readonly status: ItemStatus;
  readonly savedAt: number;
  readonly updatedAt: number;
  readonly deletedAt: number | null;
  /** When the item was archived; null = not archived (it shows in the feed). */
  readonly archivedAt: number | null;
  /**
   * When the user starred the item; null = never starred.
   *
   * Separate from `archivedAt` on purpose (schema v5): being in the collection
   * (which a shared link is the moment it arrives) is not the same as the user
   * having chosen it. The card's star reads this column, so a freshly shared item
   * starts unstarred.
   */
  readonly favoritedAt: number | null;
  readonly dedupeHash: string | null;
}
