import {
  BilibiliError,
  isBilibiliUnauthorized,
  verifyBilibiliLogin,
  type BilibiliAccountProfile,
  type BilibiliCredentials,
} from "@collector/core";
import { create } from "zustand";

import { appHttpClient } from "../data/http";
import {
  clearBilibiliAccount,
  markBilibiliAccountExpired,
  readBilibiliAccount,
  writeBilibiliAccount,
  type BilibiliStoredAccount,
} from "../platform/secureStore";

/**
 * Bilibili connection state for the settings/account UI.
 *
 * The stored account is the source of truth; this store only caches the three
 * facts the UI needs (status, nickname, mid) so tabs do not hit SecureStore on
 * every render. \`refresh\` is cheap (one SecureStore read); \`verify\` costs a nav
 * request and is therefore gated to once per five minutes per launch.
 */

export const BILIBILI_VERIFY_INTERVAL_MS = 5 * 60 * 1000;

export type BilibiliConnectionStatus = "unknown" | "disconnected" | "connected" | "expired";

interface BilibiliState {
  readonly status: BilibiliConnectionStatus;
  readonly name: string | null;
  readonly mid: string | null;
  /** Set only when reading local storage failed; it is not an auth failure. */
  readonly failure: string | null;
  readonly verifying: boolean;
  refresh: () => Promise<void>;
  verify: () => Promise<void>;
  saveAccount: (credentials: BilibiliCredentials, profile: BilibiliAccountProfile) => Promise<void>;
  disconnect: () => Promise<void>;
  markExpired: () => Promise<void>;
}

export const useBilibiliStore = create<BilibiliState>((set, get) => ({
  status: "unknown",
  name: null,
  mid: null,
  failure: null,
  verifying: false,

  async refresh() {
    try {
      const account = await readBilibiliAccount();
      if (account === null) {
        set({ status: "disconnected", name: null, mid: null, failure: null });
        return;
      }
      set({
        status: account.authState === "expired" ? "expired" : "connected",
        name: account.name,
        mid: account.mid,
        failure: null,
      });
      // A first-time or stale session is checked in the background; the row can
      // render "已连接" from the cached state in the meantime.
      if (
        account.authState === "connected" &&
        (account.verifiedAt === 0 || Date.now() - account.verifiedAt > BILIBILI_VERIFY_INTERVAL_MS)
      ) {
        void get().verify();
      }
    } catch {
      set({ status: "unknown", failure: "读取登录状态失败" });
    }
  },

  async verify() {
    if (get().verifying) {
      return;
    }
    set({ verifying: true });
    try {
      const account = await readBilibiliAccount();
      if (account === null) {
        set({ status: "disconnected", name: null, mid: null });
        return;
      }
      try {
        const profile = await verifyBilibiliLogin(appHttpClient, account.credentials);
        if (!profile.isLogin) {
          await markBilibiliAccountExpired();
          set({ status: "expired", failure: null });
          return;
        }
        const next: BilibiliStoredAccount = {
          ...account,
          name: profile.name ?? account.name,
          mid: profile.mid ?? account.mid,
          authState: "connected",
          verifiedAt: Date.now(),
        };
        await writeBilibiliAccount(next);
        set({
          status: "connected",
          name: next.name,
          mid: next.mid,
          failure: null,
        });
      } catch (cause) {
        // A network failure is not an expired session: keep the cached connected
        // state and report that the check itself did not complete.
        if (isBilibiliUnauthorized(cause)) {
          await markBilibiliAccountExpired();
          set({ status: "expired", failure: null });
        } else if (cause instanceof BilibiliError && cause.kind === "network") {
          set({ failure: "网络异常，未验证登录状态" });
        } else {
          set({ failure: "登录状态检查失败，稍后重试" });
        }
      }
    } catch {
      set({ failure: "读取登录状态失败" });
    } finally {
      set({ verifying: false });
    }
  },

  async saveAccount(credentials, profile) {
    const account: BilibiliStoredAccount = {
      credentials,
      name: profile.name,
      mid: profile.mid ?? credentials.dedeUserId,
      authState: "connected",
      verifiedAt: profile.isLogin ? Date.now() : 0,
      savedAt: Date.now(),
    };
    await writeBilibiliAccount(account);
    set({
      status: "connected",
      name: account.name,
      mid: account.mid,
      failure: null,
    });
  },

  async disconnect() {
    await clearBilibiliAccount();
    set({ status: "disconnected", name: null, mid: null, failure: null });
  },

  async markExpired() {
    await markBilibiliAccountExpired();
    set({ status: "expired", failure: null });
  },
}));
