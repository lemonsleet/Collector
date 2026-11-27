import { BilibiliError, listFavoriteFolders, type BilibiliFavoriteFolder } from "@collector/core";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { appHttpClient } from "../../../src/data/http";
import { readBilibiliSyncCursor, type BilibiliSyncCursor } from "../../../src/data/syncState";
import { readBilibiliAccount } from "../../../src/platform/secureStore";
import { useBilibiliImportStore } from "../../../src/state/bilibiliImportStore";
import { useBilibiliStore } from "../../../src/state/bilibiliStore";
import { useIsOffline } from "../../../src/state/network";
import { Button, IconButton, SectionHeader } from "../../../src/ui/components";
import { layout } from "../../../src/ui/tokens";
import { useColors } from "../../../src/ui/useColors";

/**
 * 选择收藏夹 (IMPORT-BILIBILI §4).
 *
 * Folders are listed with their media_count, all selected by default. A folder
 * with a paused/running cursor shows its resume page and starts there; a folder
 * that finished before is marked and starts over. The actual import starts in the
 * store so this screen can navigate away immediately.
 */

type LoadErrorKind = "unauthorized" | "rate_limited" | "network" | "other";

export default function BilibiliFolderPickerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const offline = useIsOffline();

  const refreshAccount = useBilibiliStore((state) => state.refresh);
  const markExpired = useBilibiliStore((state) => state.markExpired);
  const run = useBilibiliImportStore((state) => state.run);
  const startImport = useBilibiliImportStore((state) => state.start);

  const [folders, setFolders] = useState<readonly BilibiliFavoriteFolder[] | null>(null);
  const [cursors, setCursors] = useState<Record<string, BilibiliSyncCursor | null>>({});
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [errorKind, setErrorKind] = useState<LoadErrorKind | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setErrorKind(null);
    setErrorText(null);
    try {
      const account = await readBilibiliAccount();
      if (account === null || account.authState === "expired") {
        setErrorKind("unauthorized");
        setErrorText("登录已过期，请重新扫码");
        return;
      }
      const list = await listFavoriteFolders(appHttpClient, account.credentials);
      const loaded: Record<string, BilibiliSyncCursor | null> = {};
      for (const folder of list) {
        try {
          loaded[folder.mediaId] = await readBilibiliSyncCursor(folder.mediaId);
        } catch {
          loaded[folder.mediaId] = null;
        }
      }
      setFolders(list);
      setCursors(loaded);
      setSelected(new Set(list.map((folder) => folder.mediaId)));
    } catch (cause) {
      if (cause instanceof BilibiliError) {
        switch (cause.kind) {
          case "unauthorized":
            setErrorKind("unauthorized");
            setErrorText("登录已过期，请重新扫码");
            void markExpired().catch(() => undefined);
            break;
          case "rate_limited":
            setErrorKind("rate_limited");
            setErrorText("平台限流中，请稍后再试");
            break;
          case "network":
            setErrorKind("network");
            setErrorText("网络异常，请检查网络后重试");
            break;
          default:
            setErrorKind("other");
            setErrorText("读取收藏夹失败 · " + cause.message);
            break;
        }
        return;
      }
      setErrorKind("other");
      setErrorText("读取登录状态失败");
    } finally {
      setLoading(false);
    }
  }, [markExpired]);

  useFocusEffect(
    useCallback(() => {
      void refreshAccount();
      void load();
    }, [load, refreshAccount]),
  );

  const goBack = (): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/settings/bilibili");
    }
  };

  const allSelected = folders !== null && folders.length > 0 && selected.size === folders.length;

  const toggle = (mediaId: string): void => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(mediaId)) {
        next.delete(mediaId);
      } else {
        next.add(mediaId);
      }
      return next;
    });
  };

  const toggleAll = (): void => {
    if (folders === null) {
      return;
    }
    setSelected(allSelected ? new Set() : new Set(folders.map((folder) => folder.mediaId)));
  };

  const selectedFolders = (folders ?? []).filter((folder) => selected.has(folder.mediaId));
  const selectedCount = selectedFolders.reduce(
    (total, folder) => total + Math.max(0, folder.mediaCount),
    0,
  );

  const onStart = (): void => {
    if (selectedFolders.length === 0 || offline) {
      return;
    }
    const targets = selectedFolders.map((folder) => {
      const cursor = cursors[folder.mediaId] ?? null;
      const resumable =
        cursor !== null &&
        (cursor.status === "paused" || cursor.status === "running") &&
        cursor.page > 0;
      return {
        mediaId: folder.mediaId,
        title: folder.title,
        total: Math.max(0, folder.mediaCount),
        startPage: resumable ? cursor.page + 1 : 1,
        processedBefore: resumable ? Math.min(cursor.processed, folder.mediaCount) : 0,
      };
    });
    // Not awaited: the run belongs to the store and must survive this screen.
    void startImport(targets);
    router.push("/settings/bilibili/import-progress");
  };

  const activeRun = run !== null && run.phase === "running";
  const pausedRun = run !== null && (run.phase === "paused" || run.phase === "cancelled");

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-2">
        <IconButton icon="chevron-back" label="返回" onPress={goBack} />
        <Text className="text-heading text-ink">选择收藏夹</Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: layout.pagePadding,
          paddingBottom: 24 + insets.bottom,
        }}
      >
        {activeRun || pausedRun ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="查看导入进度"
            onPress={() => router.push("/settings/bilibili/import-progress")}
            className="mb-4 flex-row items-center rounded-xl border border-line bg-surface px-4 py-3 active:bg-sunken"
          >
            <View className="flex-1">
              <Text className="text-label text-ink">
                {activeRun ? "导入进行中" : "上次导入已暂停"}
              </Text>
              <Text className="mt-0.5 text-meta text-ink-subtle">
                {run !== null
                  ? "已导入 " + (run.processed + run.walkedBefore) + " / 共 " + run.totalItems
                  : ""}
              </Text>
            </View>
            <Text className="text-label text-accent">{activeRun ? "查看进度" : "继续"}</Text>
          </Pressable>
        ) : null}

        {offline ? (
          <Text className="mb-3 text-meta text-ink-subtle">离线，联网后才能导入。</Text>
        ) : null}

        {loading ? (
          <View className="items-center py-16">
            <ActivityIndicator />
            <Text className="mt-3 text-meta text-ink-subtle">正在读取收藏夹…</Text>
          </View>
        ) : errorKind !== null ? (
          <View className="rounded-xl border border-line bg-surface p-4">
            <Text className="text-label text-ink">{errorText ?? "读取失败"}</Text>
            {errorKind === "unauthorized" ? (
              <View className="mt-3">
                <Button
                  label="重新扫码登录"
                  block
                  onPress={() => router.push("/settings/bilibili/login")}
                />
              </View>
            ) : (
              <View className="mt-3">
                <Button label="重试" variant="secondary" block onPress={() => void load()} />
              </View>
            )}
          </View>
        ) : folders !== null && folders.length === 0 ? (
          <View className="items-center rounded-xl border border-line bg-surface px-4 py-10">
            <Text className="text-label text-ink">这个账号还没有收藏夹</Text>
            <Text className="mt-1 text-meta text-ink-subtle">
              在 B站 里收藏一些视频后，再回来导入。
            </Text>
          </View>
        ) : (
          <>
            <SectionHeader
              title={"收藏夹（" + selectedFolders.length + " / " + (folders?.length ?? 0) + "）"}
              className="mt-2"
              right={
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={allSelected ? "取消全选" : "全选"}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  onPress={toggleAll}
                >
                  <Text className="text-label text-accent">
                    {allSelected ? "取消全选" : "全选"}
                  </Text>
                </Pressable>
              }
            />
            <View className="overflow-hidden rounded-xl border border-line">
              {(folders ?? []).map((folder, index) => {
                const checked = selected.has(folder.mediaId);
                const cursor = cursors[folder.mediaId] ?? null;
                const resumable =
                  cursor !== null &&
                  (cursor.status === "paused" || cursor.status === "running") &&
                  cursor.page > 0;
                const done = cursor !== null && cursor.status === "done";
                const detail = resumable
                  ? "上次到第 " + cursor.page + " 页 · 继续"
                  : done
                    ? "上次已导完 · 可重新导入"
                    : folder.mediaCount + " 条";
                return (
                  <Pressable
                    key={folder.mediaId}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked }}
                    accessibilityLabel={folder.title + "，" + folder.mediaCount + " 条"}
                    onPress={() => toggle(folder.mediaId)}
                    className={
                      "min-h-14 flex-row items-center bg-surface px-4 active:bg-sunken " +
                      (index < (folders?.length ?? 0) - 1 ? "border-b border-line" : "")
                    }
                  >
                    <View
                      className="h-5 w-5 items-center justify-center rounded-full border"
                      style={{
                        borderColor: checked ? colors.accent : colors.lineStrong,
                        backgroundColor: checked ? colors.accent : "transparent",
                      }}
                    >
                      {checked ? <Text className="text-meta text-ink-inverse">✓</Text> : null}
                    </View>
                    <View className="ml-3 flex-1">
                      <Text className="text-label text-ink" numberOfLines={1}>
                        {folder.title}
                      </Text>
                      <Text className="mt-0.5 text-meta text-ink-subtle">{detail}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
            <Text className="mt-2 text-meta text-ink-subtle">
              导入会直接进入「B站」平台分类，并排队生成 AI 摘要。
            </Text>
          </>
        )}
      </ScrollView>

      <View
        style={{ paddingHorizontal: layout.pagePadding, paddingBottom: insets.bottom + 16 }}
        className="bg-canvas pt-2"
      >
        <Button
          label={
            selectedFolders.length === 0 ? "选择收藏夹" : "开始导入（" + selectedCount + " 条）"
          }
          block
          disabled={
            selectedFolders.length === 0 || selectedCount === 0 || offline || loading || activeRun
          }
          onPress={onStart}
        />
      </View>
    </View>
  );
}
