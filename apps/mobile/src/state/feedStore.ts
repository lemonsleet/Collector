import type { Item, Platform } from "@collector/core";
import { create } from "zustand";

import { subscribeItemsChanged } from "../data/changeBus";
import { countVisible, getFeedCounts, listRecent, type FeedCounts } from "../data/itemRepo";

export type FeedStatus = "idle" | "loading" | "ready" | "error";

const EMPTY_COUNTS: FeedCounts = { total: 0, pending: 0, failed: 0 };

interface FeedState {
  readonly items: Item[];
  readonly status: FeedStatus;
  readonly error: string | null;
  readonly counts: FeedCounts;
  /** Rows matching the active filter (not the capped page); drives "32 条". */
  readonly visibleCount: number;
  readonly hasLoaded: boolean;
  /** Registry id the list is narrowed to (ARCHITECTURE §3.1 platform view). */
  readonly platform: Platform | null;
  /** User folder the list is narrowed to; combines with platform via AND. */
  readonly folderId: string | null;
  load: (options?: { silent?: boolean }) => Promise<void>;
  setPlatform: (platform: Platform | null) => Promise<void>;
  setFolder: (folderId: string | null) => Promise<void>;
  clearFilters: () => Promise<void>;
}

/**
 * Load generation: switching chips while a read is in flight must not let the
 * older query write over the newer one (SQLite is fast but not synchronous).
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

  async load(options) {
    const silent = options?.silent ?? false;
    const generation = ++loadGeneration;
    if (!silent && !get().hasLoaded) {
      set({ status: "loading", error: null });
    }
    try {
      const { platform, folderId } = get();
      const filter = { platform, folderId };
      const [items, counts, visibleCount] = await Promise.all([
        listRecent(100, null, filter),
        getFeedCounts(),
        countVisible(filter),
      ]);
      if (generation !== loadGeneration) {
        return;
      }
      set({ items, counts, visibleCount, status: "ready", error: null, hasLoaded: true });
    } catch (cause) {
      if (generation !== loadGeneration) {
        return;
      }
      const message = cause instanceof Error ? cause.message : String(cause);
      set({ status: "error", error: message });
    }
  },

  async setPlatform(platform) {
    if (get().platform === platform) {
      return;
    }
    // Keep the current rows until the filtered read returns: a local query takes
    // milliseconds, and swapping in a skeleton would flash on every tap.
    set({ platform });
    await get().load({ silent: true });
  },

  async setFolder(folderId) {
    if (get().folderId === folderId) {
      return;
    }
    set({ folderId });
    await get().load({ silent: true });
  },

  async clearFilters() {
    if (get().platform === null && get().folderId === null) {
      return;
    }
    set({ platform: null, folderId: null });
    await get().load({ silent: true });
  },
}));

// One subscription for the session: repository writes (insert, enrich, notes,
// delete, restore, folder membership) refresh the list even when the write came
// from another route. The active filters are read from the store, so a delete
// inside a filtered view keeps the filter instead of silently resetting it.
subscribeItemsChanged(() => {
  void useFeedStore.getState().load({ silent: true });
});
