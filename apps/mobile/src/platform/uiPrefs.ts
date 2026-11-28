import * as SecureStore from "expo-secure-store";

/**
 * Small UI preferences that are not secrets but ride the same on-device store
 * as the theme and the switches (ARCHITECTURE §6: the SQLite schema is frozen,
 * and no table is worth one boolean).
 *
 * A separate module rather than two more functions in secureStore.ts on purpose:
 * that file is the AI/Bilibili credential boundary and is being edited by the
 * data-layer workstream (the import feature is being removed), so the feed
 * preference must not create a merge conflict with it.
 *
 * Keys are part of the on-device contract: renaming one silently resets the
 * user's choice.
 */

/** Feed presentation: one card per row, or a two-column cover grid. */
export type FeedLayout = "list" | "grid";

export const FEED_LAYOUT_STORAGE_KEY = "collector.ui.feedLayout";

const GRID = "grid";

/** Unreadable storage means "list": the default a fresh install starts with. */
export async function readFeedLayout(): Promise<FeedLayout> {
  try {
    const raw = await SecureStore.getItemAsync(FEED_LAYOUT_STORAGE_KEY);
    return raw === GRID ? "grid" : "list";
  } catch {
    return "list";
  }
}

export async function writeFeedLayout(layout: FeedLayout): Promise<void> {
  await SecureStore.setItemAsync(FEED_LAYOUT_STORAGE_KEY, layout);
}
