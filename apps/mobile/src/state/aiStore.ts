import { create } from "zustand";

import { readApiKey, readSendToProvider } from "../platform/secureStore";

/**
 * Whether AI is configured and allowed to receive content.
 *
 * Read from secure storage and cached for the session, so the Feed and the
 * detail page can choose between "配置 AI" and nothing without touching the
 * keystore on every render. Callers refresh on focus, so a key saved in P7 is
 * visible the moment the user comes back.
 */
export interface AiConfigState {
  /** null until the first read finishes (or when storage itself failed). */
  readonly configured: boolean | null;
  /** Privacy switch, default on (PRD §6.4 P6). */
  readonly sendToProvider: boolean;
  /** Set when secure storage could not be read; the P6 AI row shows it. */
  readonly failure: string | null;
  refresh: () => Promise<void>;
}

export const useAiConfigStore = create<AiConfigState>((set) => ({
  configured: null,
  sendToProvider: true,
  failure: null,

  async refresh() {
    try {
      const [key, enabled] = await Promise.all([readApiKey(), readSendToProvider()]);
      set({ configured: key !== null, sendToProvider: enabled, failure: null });
    } catch {
      set({ configured: null, failure: "读取失败" });
    }
  },
}));
