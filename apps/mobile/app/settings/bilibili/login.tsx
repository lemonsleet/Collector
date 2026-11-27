import {
  BILIBILI_QR_POLL_INTERVAL_MS,
  BILIBILI_QR_TTL_MS,
  BilibiliError,
  generateBilibiliQrLogin,
  isBilibiliQrExpired,
  isBilibiliUnauthorized,
  pollBilibiliQrLogin,
  verifyBilibiliLogin,
  type BilibiliQrTicket,
  type BilibiliCredentials,
} from "@collector/core";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { appHttpClient } from "../../../src/data/http";
import { t } from "../../../src/i18n/copy";
import { useBilibiliStore } from "../../../src/state/bilibiliStore";
import { Button, IconButton, QrCode } from "../../../src/ui/components";
import { error, success } from "../../../src/ui/haptics";
import { layout } from "../../../src/ui/tokens";
import { useToast } from "../../../src/ui/toast";

/**
 * 扫码登录 (IMPORT-BILIBILI §1/§4).
 *
 * State machine: loading → waiting ⇄ scanned → confirmed | expired | error.
 * Polling is one request every 2 s, started from a setTimeout chain (never an
 * interval), stopped when the 180 s platform TTL runs out or the screen unmounts.
 * The ticket URL is only handed to the QR renderer; it is not displayed, logged
 * or copied anywhere.
 */
type LoginPhase = "loading" | "waiting" | "scanned" | "confirmed" | "expired" | "error";

function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes + ":" + (seconds < 10 ? "0" + String(seconds) : String(seconds));
}

export default function BilibiliLoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { show } = useToast();
  const saveAccount = useBilibiliStore((state) => state.saveAccount);

  const [phase, setPhase] = useState<LoginPhase>("loading");
  const [ticket, setTicket] = useState<BilibiliQrTicket | null>(null);
  const [remainingMs, setRemainingMs] = useState(BILIBILI_QR_TTL_MS);
  const [errorText, setErrorText] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const tokenRef = useRef(0);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearTimers = useCallback((): void => {
    if (pollTimerRef.current !== null) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (countdownTimerRef.current !== null) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
  }, []);

  const finishNavigation = useCallback((): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/settings/bilibili");
    }
  }, [router]);

  const goBack = (): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/settings/bilibili");
    }
  };

  const finishLogin = useCallback(
    async (credentials: BilibiliCredentials, token: number): Promise<void> => {
      clearTimers();
      setPhase("confirmed");
      try {
        const profile = await verifyBilibiliLogin(appHttpClient, credentials);
        if (!mountedRef.current || token !== tokenRef.current) {
          return;
        }
        if (!profile.isLogin) {
          setPhase("error");
          setErrorText("登录没有生效，请重新扫码");
          return;
        }
        await saveAccount(credentials, profile);
        success();
        show({ kind: "saved", text: "已连接 B站" });
        finishNavigation();
      } catch (cause) {
        if (!mountedRef.current || token !== tokenRef.current) {
          return;
        }
        if (isBilibiliUnauthorized(cause)) {
          setPhase("error");
          setErrorText("登录已失效，请重新扫码");
          return;
        }
        // The scan itself succeeded; only the nav verification failed. Keep the
        // session and let the account page re-verify, instead of making the user
        // scan again because of one bad request.
        try {
          await saveAccount(credentials, {
            isLogin: true,
            mid: credentials.dedeUserId,
            name: null,
          });
          success();
          show({ kind: "saved", text: "已登录，昵称稍后同步" });
          finishNavigation();
        } catch {
          error();
          setPhase("error");
          setErrorText("保存登录状态失败，请重试");
        }
      }
    },
    [clearTimers, finishNavigation, saveAccount, show],
  );

  const pollOnce = useCallback(
    async (activeTicket: BilibiliQrTicket, token: number): Promise<void> => {
      if (!mountedRef.current || token !== tokenRef.current) {
        return;
      }
      if (isBilibiliQrExpired(activeTicket)) {
        setPhase("expired");
        return;
      }
      try {
        const result = await pollBilibiliQrLogin(appHttpClient, activeTicket);
        if (!mountedRef.current || token !== tokenRef.current) {
          return;
        }
        if (result.phase === "confirmed") {
          await finishLogin(result.credentials, token);
          return;
        }
        setPhase(result.phase);
        if (result.phase === "expired") {
          return;
        }
        pollTimerRef.current = setTimeout(() => {
          void pollOnce(activeTicket, token);
        }, BILIBILI_QR_POLL_INTERVAL_MS);
      } catch (cause) {
        if (!mountedRef.current || token !== tokenRef.current) {
          return;
        }
        if (cause instanceof BilibiliError && cause.kind === "rate_limited") {
          setPhase("error");
          setErrorText("平台限流中，请稍后再试");
          return;
        }
        if (isBilibiliUnauthorized(cause)) {
          // An invalid/expired qrcode_key is not a network problem: offer a new QR.
          setPhase("expired");
          return;
        }
        setPhase("error");
        setErrorText("网络异常，请刷新二维码后重试");
      }
    },
    [finishLogin],
  );

  const start = useCallback(async (): Promise<void> => {
    clearTimers();
    tokenRef.current += 1;
    const token = tokenRef.current;
    setPhase("loading");
    setErrorText(null);
    setTicket(null);
    try {
      const next = await generateBilibiliQrLogin(appHttpClient);
      if (!mountedRef.current || token !== tokenRef.current) {
        return;
      }
      setTicket(next);
      setPhase("waiting");
      setRemainingMs(BILIBILI_QR_TTL_MS);

      const tick = (): void => {
        if (!mountedRef.current || token !== tokenRef.current) {
          return;
        }
        const remaining = BILIBILI_QR_TTL_MS - (Date.now() - next.issuedAt);
        setRemainingMs(Math.max(0, remaining));
        if (remaining <= 0) {
          clearTimers();
          setPhase("expired");
        }
      };
      tick();
      countdownTimerRef.current = setInterval(tick, 1000);
      pollTimerRef.current = setTimeout(() => {
        void pollOnce(next, token);
      }, BILIBILI_QR_POLL_INTERVAL_MS);
    } catch (cause) {
      if (!mountedRef.current || token !== tokenRef.current) {
        return;
      }
      setPhase("error");
      setErrorText(
        cause instanceof BilibiliError && cause.kind === "rate_limited"
          ? "平台限流中，请稍后再试"
          : "获取二维码失败，请检查网络",
      );
    }
  }, [clearTimers, pollOnce]);

  // One QR per mount. The ref keeps the latest start closure without making the
  // effect re-run (which would request a new QR on every render).
  const startRef = useRef(start);
  startRef.current = start;

  useEffect(() => {
    mountedRef.current = true;
    void startRef.current();
    return () => {
      mountedRef.current = false;
      tokenRef.current += 1;
      if (pollTimerRef.current !== null) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      if (countdownTimerRef.current !== null) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
    };
  }, []);

  const statusTitle =
    phase === "waiting"
      ? "用 B站 App 扫码"
      : phase === "scanned"
        ? "已扫码"
        : phase === "confirmed"
          ? "登录成功"
          : phase === "expired"
            ? "二维码已过期"
            : phase === "error"
              ? "登录失败"
              : "正在获取二维码…";

  const statusHint =
    phase === "waiting"
      ? "B站 App → 我的 → 扫一扫"
      : phase === "scanned"
        ? "请在手机上点「确认登录」"
        : phase === "confirmed"
          ? "正在读取账号信息…"
          : phase === "expired"
            ? "二维码 180 秒有效，刷新可重新获取"
            : (errorText ?? "请稍后重试");

  const showQr =
    ticket !== null && (phase === "waiting" || phase === "scanned" || phase === "confirmed");

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-2">
        <IconButton icon="chevron-back" label="返回" onPress={goBack} />
        <Text className="text-heading text-ink">扫码登录</Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: layout.pagePadding,
          paddingBottom: 24 + insets.bottom,
          alignItems: "center",
        }}
      >
        <View className="mt-4 items-center rounded-xl border border-line bg-surface p-4">
          {showQr && ticket !== null ? (
            <QrCode value={ticket.url} size={240} label="B站登录二维码" />
          ) : (
            <View style={{ width: 240, height: 240 }} className="items-center justify-center">
              {phase === "loading" ? (
                <ActivityIndicator />
              ) : (
                <Text className="text-meta text-ink-subtle">二维码不可用</Text>
              )}
            </View>
          )}
        </View>

        <Text
          className="mt-4 text-title text-ink"
          accessibilityLiveRegion="polite"
          accessibilityRole="header"
        >
          {statusTitle}
        </Text>
        <Text className="mt-1 text-center text-label text-ink-muted">{statusHint}</Text>

        {phase === "waiting" || phase === "scanned" ? (
          <Text className="mt-2 text-meta text-ink-subtle" accessibilityLiveRegion="polite">
            {"二维码 " + formatRemaining(remainingMs) + " 后过期"}
          </Text>
        ) : null}

        {phase === "expired" || phase === "error" ? (
          <View className="mt-4 w-full">
            <Button label="刷新二维码" block onPress={() => void start()} />
          </View>
        ) : (
          <View className="mt-4 w-full">
            <Button
              label="重新获取"
              variant="secondary"
              block
              disabled={phase === "loading" || phase === "confirmed"}
              onPress={() => void start()}
            />
          </View>
        )}

        <Text className="mt-4 text-center text-meta text-ink-subtle">
          {t.bilibili.login.advancedHint}
        </Text>
        <Text className="mt-2 text-center text-meta text-ink-subtle">
          扫码只用于读取收藏夹，不会修改你的 B站 账号。
        </Text>
        <Text className="mt-1 text-center text-meta text-ink-subtle">
          登录凭据只保存在这台手机的安全存储里。
        </Text>
      </ScrollView>
    </View>
  );
}
