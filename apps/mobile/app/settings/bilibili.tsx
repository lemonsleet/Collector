import { useFocusEffect, useRouter } from "expo-router";
import { useCallback } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t } from "../../src/i18n/copy";
import { useBilibiliImportStore } from "../../src/state/bilibiliImportStore";
import { useBilibiliStore } from "../../src/state/bilibiliStore";
import { IconButton, SectionHeader, SettingsRow } from "../../src/ui/components";
import { error, success } from "../../src/ui/haptics";
import { layout } from "../../src/ui/tokens";
import { useToast } from "../../src/ui/toast";

/**
 * Settings → Account → Bilibili (IMPORT-BILIBILI §7.3/§7.4).
 *
 * The primary action is "导入收藏夹": public folders need no account at all.
 * The QR login is still here, but collapsed into 高级 and described as the
 * private-folder path only. The page never renders a cookie; the mid is shown
 * because it is the account's public id.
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
    Alert.alert(t.bilibili.logout.title, t.bilibili.logout.body, [
      { text: t.common.cancel, style: "cancel" },
      {
        text: t.bilibili.logout.action,
        style: "destructive",
        onPress: () => {
          void (async () => {
            // Stop an in-flight import first: it would otherwise keep using a
            // session the user just removed.
            clearImport();
            try {
              await disconnect();
              success();
              show({ kind: "already", text: t.bilibili.logout.done });
            } catch {
              error();
              show({ kind: "failed", text: t.bilibili.logout.failed });
            }
          })();
        },
      },
    ]);
  };

  const statusValue =
    status === "connected"
      ? name !== null
        ? t.bilibili.account.connectedAs(name)
        : t.bilibili.account.connected
      : status === "expired"
        ? t.bilibili.account.expired
        : status === "unknown"
          ? t.bilibili.account.unknown
          : t.bilibili.account.disconnected;

  const accountHint =
    status === "expired"
      ? t.bilibili.account.expiredHint
      : status === "connected"
        ? t.bilibili.account.connectedHint
        : t.bilibili.account.disconnectedHint;

  const activeImport = importRun !== null && importRun.phase === "running";
  const pausedImport =
    importRun !== null && (importRun.phase === "paused" || importRun.phase === "cancelled");

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-2">
        <IconButton icon="chevron-back" label={t.common.back} onPress={goBack} />
        <Text className="text-heading text-ink">{t.bilibili.title}</Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: layout.pagePadding,
          paddingBottom: 32 + insets.bottom,
        }}
      >
        <SectionHeader title={t.bilibili.importEntry.section} className="mt-2" />
        <View className="overflow-hidden rounded-xl border border-line">
          <SettingsRow
            variant="nav"
            label={t.bilibili.importEntry.label}
            value={t.bilibili.importEntry.value}
            description={t.bilibili.importEntry.description}
            bordered={activeImport || pausedImport}
            onPress={() => router.push("/settings/bilibili/import")}
          />
          {activeImport || pausedImport ? (
            <SettingsRow
              variant="nav"
              label={activeImport ? t.bilibili.importEntry.running : t.bilibili.importEntry.paused}
              value={
                activeImport && importRun !== null
                  ? String(importRun.processed) + " / " + String(importRun.totalItems)
                  : t.bilibili.importEntry.viewResult
              }
              description={
                activeImport
                  ? t.bilibili.importEntry.runningDescription
                  : t.bilibili.importEntry.pausedDescription
              }
              onPress={() => router.push("/settings/bilibili/import-progress")}
            />
          ) : null}
        </View>

        <SectionHeader title={t.bilibili.account.section} className="mt-6" />
        <View className="overflow-hidden rounded-xl border border-line">
          <SettingsRow
            variant="value"
            label={t.bilibili.account.loginStatus}
            value={statusValue}
            bordered={status === "connected"}
          />
          {status === "connected" ? (
            <>
              <SettingsRow
                variant="value"
                label={t.bilibili.account.nickname}
                value={name ?? t.bilibili.account.notFetched}
                bordered
              />
              <SettingsRow
                variant="value"
                label={t.bilibili.account.uid}
                value={mid ?? t.bilibili.account.unknownValue}
              />
            </>
          ) : null}
        </View>
        <Text className="mt-2 text-meta text-ink-subtle">{accountHint}</Text>
        {verifying ? (
          <Text className="mt-2 text-meta text-ink-subtle" accessibilityLiveRegion="polite">
            {t.bilibili.account.checking}
          </Text>
        ) : null}
        {failure !== null ? (
          <Text className="mt-2 text-meta text-danger" accessibilityLiveRegion="polite">
            {failure}
          </Text>
        ) : null}

        <SectionHeader title={t.bilibili.advanced.title} className="mt-6" />
        <View className="overflow-hidden rounded-xl border border-line">
          <SettingsRow
            variant="nav"
            label={t.bilibili.advanced.login}
            value={statusValue}
            description={t.bilibili.advanced.loginDescription}
            bordered={status === "connected" || status === "expired"}
            onPress={() => router.push("/settings/bilibili/login")}
          />
          {status === "connected" ? (
            <SettingsRow
              variant="nav"
              label={t.bilibili.advanced.folders}
              description={t.bilibili.advanced.foldersDescription}
              bordered
              onPress={() => router.push("/settings/bilibili/folders")}
            />
          ) : null}
          {status === "connected" || status === "expired" ? (
            <SettingsRow
              variant="action"
              label={t.bilibili.advanced.logout}
              destructive
              onPress={onLogout}
            />
          ) : null}
        </View>

        <Text className="mt-4 text-meta text-ink-subtle">{t.bilibili.notes.readOnly}</Text>
        <Text className="mt-1 text-meta text-ink-subtle">{t.bilibili.notes.credentials}</Text>

        <SectionHeader title={t.bilibili.notes.title} className="mt-6" />
        <View className="rounded-xl border border-line bg-surface p-4">
          <Text className="text-meta text-ink-muted">{"· " + t.bilibili.notes.item}</Text>
          <Text className="mt-2 text-meta text-ink-muted">{"· " + t.bilibili.notes.category}</Text>
          <Text className="mt-2 text-meta text-ink-muted">{"· " + t.bilibili.notes.pacing}</Text>
        </View>
      </ScrollView>
    </View>
  );
}
