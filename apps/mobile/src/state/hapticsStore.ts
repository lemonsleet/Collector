import { create } from "zustand";

import { readHapticsEnabled, writeHapticsEnabled } from "../platform/secureStore";
import { setHapticsEnabled } from "../ui/haptics";

/**
 * The "触感反馈" preference (P6), default on.
 *
 * The flag is mirrored into ui/haptics so the semantic helpers can no-op without
 * a hook or a context read on every press. Persistence rides the existing
 * preference mechanism (secure storage beside the AI switch); the SQLite schema
 * stays frozen.
 */
export interface HapticsState {
  readonly enabled: boolean;
  refresh: () => Promise<void>;
  /** Writes the preference; false when storage rejected it (UI keeps old value). */
  setEnabled: (next: boolean) => Promise<boolean>;
}

export const useHapticsStore = create<HapticsState>((set) => ({
  enabled: true,

  async refresh() {
    try {
      const enabled = await readHapticsEnabled();
      setHapticsEnabled(enabled);
      set({ enabled });
    } catch {
      // Storage unreadable: fall back to the default rather than losing feedback
      // for the whole session.
      setHapticsEnabled(true);
      set({ enabled: true });
    }
  },

  async setEnabled(next) {
    try {
      await writeHapticsEnabled(next);
    } catch {
      return false;
    }
    setHapticsEnabled(next);
    set({ enabled: next });
    return true;
  },
}));
