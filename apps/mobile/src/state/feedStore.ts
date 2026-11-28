import type { Item, Platform } from "@collector/core";
import { create } from "zustand";

import { subscribeItemsChanged } from "../data/changeBus";
import {
  countVisible,
  FEED_PAGE_SIZE,
  getFeedCounts,
  listFeedPage,
  listInvalidItemIds,
  type FeedCounts,
} from "../data/itemRepo";

export type FeedStatus = "idle" | "loading" | "ready" | "error";

/** Footer state of the paged list; independent of the first-screen `status`. */
export type LoadMoreStatus = "idle" | "loading" | "error";

const EMPTY_COUNTS: FeedCounts = { total: 0, pending: 0, failed: 0 };

/**
 * Ceiling for a re-read window. listRecent() itself caps a read at 200 rows, and
 * 199 leaves room for listFeedPage()'s +1 has-more probe.
 *
 * The alternative -- re-reading the window page by page -- would multiply the
 * work by every page the user has scrolled, on every item-changed event, and an
 * import fires one event per imported row. One capped query is the right trade:
 * past this depth a re-read keeps the newest 199 rows and the user scrolls the
 * rest back in. That is still strictly better than the previous behaviour,
 * which collapsed the list to 100 rows on every such event.
 */
const MAX_REFRESH_WINDOW = 199;
const EMPTY_INVALID: ReadonlySet<string> = new Set<string>();

interface FeedState {
  readonly items: Item[];
  readonly status: FeedStatus;
  readonly error: string | null;
  readonly counts: FeedCounts;
  /** Rows matching the active filter (not the loaded window); drives "32 条". */
  readonly visibleCount: number;
  readonly hasLoaded: boolean;
  /** Registry id the list is narrowed to (ARCHITECTURE §3.1 platform view). */
  readonly platform: Platform | null;
  /** User folder the list is narrowed to; combines with platform via AND. */
  readonly folderId: string | null;
  /**
   * Archive axis (REQUIREMENTS-V2 §6.1). false = the collection (the Home tab),
   * true = the Archived view, which is now a state of the same screen instead of
   * a separate route: 归档 is reached from Categories and rendered by the feed.
   */
  readonly archived: boolean;
  /** Confirmed-tag axis: one tag id, read through item_tags (see tagRepo). */
  readonly tagId: string | null;
  /**
   * Cursor for the next page ("savedAt:id" of the last loaded row), or null when
   * the collection ends inside the current window. Null is what the footer reads
   * to say "没有更多了"; it is never inferred from a row count.
   */
  readonly nextCursor: string | null;
  readonly loadMoreStatus: LoadMoreStatus;
  /** Ids whose source metadata says the item is gone; drives the 已失效 badge. */
  readonly invalidIds: ReadonlySet<string>;
  /**
   * Read the first screen (and, when the list is already scrolled, re-read the
   * window the user is standing in).
   *
   * `silent` skips the first-screen skeleton (a refresh must not flash).
   * `reset` restarts paging at one page: only a filter change wants that.
   */
  load: (options?: { silent?: boolean; reset?: boolean }) => Promise<void>;
  /**
   * Append the next page; a failure only marks the footer, never the list.
   * `force` is what the footer's 重试 passes: after a failure the automatic
   * trigger stays disabled until the user asks again.
   */
  loadMore: (options?: { force?: boolean }) => Promise<void>;
  setPlatform: (platform: Platform | null) => Promise<void>;
  setFolder: (folderId: string | null) => Promise<void>;
  setArchived: (archived: boolean) => Promise<void>;
  setTag: (tagId: string | null) => Promise<void>;
  clearFilters: () => Promise<void>;
}

/**
 * Load generation: switching chips while a read is in flight must not let the
 * older query write over the newer one (SQLite is fast but not synchronous).
 * loadMore() shares the same counter, so a page that arrives after a filter
 * change is dropped instead of being appended to a list it does not belong to.
 */
let loadGeneration = 0;

export const useFeedStore = create<FeedState>((set, get) => ({
  items: [],
  status: "idle",
  error: null,
  counts: EMPTY_COUNTS,
  visibleCount: 0,
  hasLoaded: false,
  platform: null,
  folderId: null,
  archived: false,
  tagId: null,
  nextCursor: null,
  loadMoreStatus: "idle",
  invalidIds: EMPTY_INVALID,

  async load(options) {
    const silent = options?.silent ?? false;
    const reset = options?.reset ?? false;
    const generation = ++loadGeneration;
    if (!silent && !get().hasLoaded) {
      set({ status: "loading", error: null });
    }
    try {
      const { platform, folderId, archived, tagId, items } = get();
      const filter = { platform, folderId, archived, tagId };
      // A re-read keeps the window the user already scrolled through: coming
      // back from a detail page, or a write arriving from another route, must
      // not yank the list back to 50 rows. Only a filter change resets paging.
      //
      // It stays ONE query -- re-reading the window page by page would multiply
      // the work by every page scrolled, on every item-changed event (an import
      // fires one per row). The window is therefore capped; past the cap the
      // list falls back to the cap and refills as the user scrolls again.
      const limit = reset
        ? FEED_PAGE_SIZE
        : Math.min(MAX_REFRESH_WINDOW, Math.max(FEED_PAGE_SIZE, items.length));
      const [window, counts, visibleCount] = await Promise.all([
        listFeedPage({ limit, cursor: null, filter }),
        getFeedCounts(),
        countVisible(filter),
      ]);
      const invalidIds = await listInvalidItemIds(window.items.map((item) => item.id));
      if (generation !== loadGeneration) {
        return;
      }
      set({
        items: [...window.items],
        counts,
        visibleCount,
        invalidIds,
        nextCursor: window.nextCursor,
        loadMoreStatus: "idle",
        status: "ready",
        error: null,
        hasLoaded: true,
      });
    } catch (cause) {
      if (generation !== loadGeneration) {
        return;
      }
      const message = cause instanceof Error ? cause.message : String(cause);
      // A failed first-screen read replaces the list with the error state, so a
      // spinner left behind by an in-flight loadMore() would never be visible
      // again; reset it here rather than depend on the next successful read.
      set({ status: "error", error: message, loadMoreStatus: "idle" });
    }
  },

  async loadMore(options) {
    const force = options?.force ?? false;
    const { nextCursor, loadMoreStatus, hasLoaded } = get();
    // "error" blocks the automatic trigger too: FlatList calls onEndReached on
    // every scroll frame near the bottom, and silently retrying a failing query
    // there would hammer SQLite and never let the user read the retry line.
    // Recovery is the footer's explicit 重试, which passes force.
    if (!hasLoaded || nextCursor === null || loadMoreStatus === "loading") {
      return;
    }
    if (loadMoreStatus === "error" && !force) {
      return;
    }
    const generation = loadGeneration;
    set({ loadMoreStatus: "loading" });
    try {
      const { platform, folderId, archived, tagId, items } = get();
      const page = await listFeedPage({
        limit: FEED_PAGE_SIZE,
        cursor: nextCursor,
        filter: { platform, folderId, archived, tagId },
      });
      const invalidIds = await listInvalidItemIds(page.items.map((item) => item.id));
      if (generation !== loadGeneration) {
        return;
      }
      // Cursor paging cannot repeat a row, but a row inserted between two page
      // reads can still shift the window; dedupe by id so the key stays unique.
      const seen = new Set(items.map((item) => item.id));
      const appended = page.items.filter((item) => !seen.has(item.id));
      const merged = new Set(get().invalidIds);
      for (const id of invalidIds) {
        merged.add(id);
      }
      set({
        items: [...items, ...appended],
        invalidIds: merged,
        nextCursor: page.nextCursor,
        loadMoreStatus: "idle",
      });
    } catch {
      if (generation !== loadGeneration) {
        return;
      }
      // The rows already on screen stay; only the footer becomes retryable.
      set({ loadMoreStatus: "error" });
    }
  },

  async setPlatform(platform) {
    if (get().platform === platform) {
      return;
    }
    // Keep the current rows until the filtered read returns: a local query takes
    // milliseconds, and swapping in a skeleton would flash on every tap. The
    // read itself restarts paging, so the cursor always matches the new filter.
    //
    // The footer is marked busy for the same reason: nextCursor is null until
    // that read lands, and an idle footer would flash 没有更多了 underneath the
    // previous filter's rows.
    set({ platform, nextCursor: null, loadMoreStatus: "loading" });
    await get().load({ silent: true, reset: true });
  },

  async setFolder(folderId) {
    if (get().folderId === folderId) {
      return;
    }
    set({ folderId, nextCursor: null, loadMoreStatus: "loading" });
    await get().load({ silent: true, reset: true });
  },

  async setArchived(archived) {
    if (get().archived === archived) {
      return;
    }
    set({ archived, nextCursor: null, loadMoreStatus: "loading" });
    await get().load({ silent: true, reset: true });
  },

  async setTag(tagId) {
    if (get().tagId === tagId) {
      return;
    }
    // A tag view is a collection view: opening a tag must not silently show the
    // archived subset (or a leftover folder filter) as well.
    set({
      tagId,
      folderId: null,
      archived: false,
      nextCursor: null,
      loadMoreStatus: "loading",
    });
    await get().load({ silent: true, reset: true });
  },

  async clearFilters() {
    if (
      get().platform === null &&
      get().folderId === null &&
      get().tagId === null &&
      !get().archived
    ) {
      return;
    }
    set({
      platform: null,
      folderId: null,
      tagId: null,
      archived: false,
      nextCursor: null,
      loadMoreStatus: "loading",
    });
    await get().load({ silent: true, reset: true });
  },
}));

// One subscription for the session: repository writes (insert, enrich, notes,
// delete, restore, folder membership) refresh the list even when the write came
// from another route. The active filters are read from the store, so a delete
// inside a filtered view keeps the filter instead of silently resetting it.
subscribeItemsChanged(() => {
  void useFeedStore.getState().load({ silent: true });
});
