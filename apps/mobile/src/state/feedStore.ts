import type { Item } from "@collector/core";
import { create } from "zustand";

import { subscribeItemsChanged } from "../data/changeBus";
import { getFeedCounts, listRecent, type FeedCounts } from "../data/itemRepo";

export type FeedStatus = "idle" | "loading" | "ready" | "error";

const EMPTY_COUNTS: FeedCounts = { total: 0, pending: 0, failed: 0 };

interface FeedState {
  readonly items: Item[];
  readonly status: FeedStatus;
  readonly error: string | null;
  readonly counts: FeedCounts;
  readonly hasLoaded: boolean;
  load: (options?: { silent?: boolean }) => Promise<void>;
}

export const useFeedStore = create<FeedState>((set, get) => ({
  items: [],
  status: "idle",
  error: null,
  counts: EMPTY_COUNTS,
  hasLoaded: false,

  async load(options) {
    const silent = options?.silent ?? false;
    if (!silent && !get().hasLoaded) {
      set({ status: "loading", error: null });
    }
    try {
      const [items, counts] = await Promise.all([listRecent(100), getFeedCounts()]);
      set({ items, counts, status: "ready", error: null, hasLoaded: true });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      set({ status: "error", error: message });
    }
  },
}));

// One subscription for the session: repository writes (insert, enrich, notes,
// delete, restore) refresh the list even when the write came from another route.
subscribeItemsChanged(() => {
  void useFeedStore.getState().load({ silent: true });
});
