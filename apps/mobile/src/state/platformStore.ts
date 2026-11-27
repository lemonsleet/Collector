import { BUILTIN_PLATFORMS, type PlatformDef } from "@collector/core";
import { create } from "zustand";

import { loadPlatforms } from "../data/platformRepo";

/**
 * In-memory copy of the platforms registry for the UI.
 *
 * Starts from BUILTIN_PLATFORMS so chips and card labels are correct on the very
 * first frame (no empty chip row while SQLite opens); hydrate() replaces it with
 * the table contents once the database is up. Like the feed, this store is a
 * projection of local data only -- no network.
 */
interface PlatformState {
  readonly defs: readonly PlatformDef[];
  hydrate: () => Promise<void>;
}

export const usePlatformStore = create<PlatformState>((set) => ({
  defs: BUILTIN_PLATFORMS,
  async hydrate() {
    const defs = await loadPlatforms();
    set({ defs });
  },
}));
