import { create } from "zustand";

import { subscribeItemsChanged } from "../data/changeBus";
import { listFolders, type FolderSummary } from "../data/folderRepo";

export type FolderStatus = "idle" | "loading" | "ready" | "error";

interface FolderState {
  readonly folders: FolderSummary[];
  readonly status: FolderStatus;
  readonly error: string | null;
  readonly hasLoaded: boolean;
  /** Re-read every category and its visible count; silent keeps the last list. */
  refresh: (options?: { silent?: boolean }) => Promise<void>;
}

/**
 * One session-wide snapshot of "my categories".
 *
 * The feed chips, the manage page and the detail picker all read the same list,
 * so creating/renaming/deleting a category updates every surface at once. Folder
 * writes announce themselves on the change bus (they also change per-item
 * membership), which is why the subscription below is the only wiring needed.
 */
export const useFolderStore = create<FolderState>((set, get) => ({
  folders: [],
  status: "idle",
  error: null,
  hasLoaded: false,

  async refresh(options) {
    const silent = options?.silent ?? false;
    if (!silent && !get().hasLoaded) {
      set({ status: "loading", error: null });
    }
    try {
      const folders = await listFolders();
      set({ folders, status: "ready", error: null, hasLoaded: true });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      set({ status: "error", error: message });
    }
  },
}));

subscribeItemsChanged(() => {
  void useFolderStore.getState().refresh({ silent: true });
});
