import { useFocusEffect, useRouter } from "expo-router";
import { useCallback } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useBilibiliImportStore } from "../../src/state/bilibiliImportStore";
import { useBilibiliStore } from "../../src/state/bilibiliStore";
import { Button, IconButton, SectionHeader, SettingsRow } from "../../src/ui/components";
import { error, success } from "../../src/ui/haptics";
import { layout } from "../../src/ui/tokens";
import { useToast } from "../../src/ui/toast";

/**
 * 设置 → 账号 → B站 (IMPORT-BILIBILI §4).
 *
 * The page is the only entry point to the import: it reports the three account
 * states the plan requires (未连接 / 已连接 / 已过期), owns logout, and links to the
 * QR login and the folder picker. It never renders a cookie or a mid-derived
 * secret; the mid is shown because it is the account's public id.
 */
export default function BilibiliAccountScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { show } = useToast();

  const status = useBilibiliStore((state) => state.status);
  const name = useBilibiliStore((state) => state.name);
  const mid = useBilibiliStore((state) => state.mid);
  const failure = useBilibiliStore((state) => state.failure);
  const verifying = useBilibiliStore((state) => state.verifying);
  const refresh = useBilibiliStore((state) => state.refresh);
  const disconnect = useBilibiliStore((state) => state.disconnect);

  const importRun = useBilibiliImportStore((state) => state.run);
  const clearImport = useBilibiliImportStore((state) => state.clear);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const goBack = (): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/settings");
    }
  };

  const onLogout = (): void => {
    Alert.alert("退出 B站 登录？", "只删除本机保存的登录凭据，已导入的收藏不会被删除。", [
      { text: "取消", style: "cancel" },
      {
        text: "退出登录",
        style: "destructive",
        onPress: () => {
          void (async () => {
            // Stop an in-flight import first: it would otherwise keep using a
            // session the user just removed.
            clearImport();
            try {
              await disconnect();
              success();
              show({ kind: "already", text: "已退出 B站 登录" });
            } catch {
              error();
              show({ kind: "failed", text: "退出登录失败 · 重试" });
            }
          })();
        },
      },
    ]);
  };

  const statusValue =
    status === "unknown"
      ? "读取中…"
      : status === "connected"
        ? name !== null
          ? "已连接 · " + name
          : "已连接"
        : status === "expired"
          ? "已过期"
          : "未连接";

  const connected = status === "connected";
  const expired = status === "expired";
  const activeImport = importRun !== null && importRun.phase === "running";
  const pausedImport =
    importRun !== null && (importRun.phase === "paused" || importRun.phase === "cancelled");

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-2">
        <IconButton icon="chevron-back" label="返回" onPress={goBack} />
        <Text className="text-heading text-ink">B站</Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: layout.pagePadding,
          paddingBottom: 32 + insets.bottom,
        }}
      >
        <SectionHeader title="账号" className="mt-2" />
        <View className="overflow-hidden rounded-xl border border-line">
          <SettingsRow variant="value" label="登录状态" value={statusValue} bordered />
          {connected ? (
            <>
              <SettingsRow variant="value" label="昵称" value={name ?? "未获取"} bordered />
              <SettingsRow variant="value" label="UID" value={mid ?? "未知"} />
            </>
          ) : (
            <SettingsRow
              variant="value"
              label="说明"
              value={
                expired ? "登录已过期，重新扫码即可继续导入" : "扫码一次，把 B站 收藏夹导入本机"
              }
            />
          )}
        </View>
        {!connected ? (
          <Text className="mt-2 text-meta text-ink-subtle">
            {expired
              ? "登录已过期。重新扫码后可以接着导入，已导入的条目不会重复。"
              : "扫码一次，把 B站 收藏夹导入本机，之后不用再登。"}
          </Text>
        ) : null}
        {verifying ? (
          <Text className="mt-2 text-meta text-ink-subtle" accessibilityLiveRegion="polite">
            正在检查登录状态…
          </Text>
        ) : null}
        {failure !== null ? (
          <Text className="mt-2 text-meta text-danger" accessibilityLiveRegion="polite">
            {failure}
          </Text>
        ) : null}

        {activeImport || pausedImport ? (
          <>
            <SectionHeader title="导入" className="mt-6" />
            <View className="overflow-hidden rounded-xl border border-line">
              <SettingsRow
                variant="nav"
                label={activeImport ? "导入进行中" : "导入已暂停"}
                value={
                  activeImport ? importRun.processed + " / " + importRun.totalItems : "查看结果"
                }
                description={activeImport ? "离开页面也会继续导入" : "可以从上次的页码继续"}
                onPress={() => router.push("/settings/bilibili/import-progress")}
              />
            </View>
          </>
        ) : null}

        <View className="mt-6">
          {connected ? (
            <>
              <Button
                label="导入收藏夹"
                block
                onPress={() => router.push("/settings/bilibili/import")}
              />
              <View className="mt-3">
                <Button label="退出登录" variant="secondary" block onPress={onLogout} />
              </View>
            </>
          ) : (
            <>
              <Button
                label={expired ? "重新扫码登录" : "扫码登录"}
                block
                disabled={status === "unknown"}
                onPress={() => router.push("/settings/bilibili/login")}
              />
              {expired ? (
                <View className="mt-3">
                  <Button label="退出登录" variant="secondary" block onPress={onLogout} />
                </View>
              ) : null}
            </>
          )}
        </View>

        <Text className="mt-4 text-meta text-ink-subtle">
          只读导入：不会修改、取消或删除你在 B站 的收藏夹。
        </Text>
        <Text className="mt-1 text-meta text-ink-subtle">
          登录凭据只保存在这台手机的安全存储里，不会出现在备份、日志或导出文件中。
        </Text>

        <SectionHeader title="导入说明" className="mt-6" />
        <View className="rounded-xl border border-line bg-surface p-4">
          <Text className="text-meta text-ink-muted">
            · 每条收藏会保留标题、封面、简介和 UP 主。
          </Text>
          <Text className="mt-2 text-meta text-ink-muted">
            · 条目直接进入「B站」平台分类，并排队生成 AI 摘要（不重复请求视频详情）。
          </Text>
          <Text className="mt-2 text-meta text-ink-muted">
            · B站 会对短时间内的大量请求限流，导入会自动放慢；中途可以离开。
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}
