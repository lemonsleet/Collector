import Ionicons from "@expo/vector-icons/Ionicons";
import Constants from "expo-constants";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { enqueuePendingSummaries } from "../src/data/ingest";
import { t } from "../src/i18n/copy";
import { writeSendToProvider } from "../src/platform/secureStore";
import { useAiConfigStore } from "../src/state/aiStore";
import { useHapticsStore } from "../src/state/hapticsStore";
import { IconButton, SectionHeader, SettingsRow } from "../src/ui/components";
import { Button } from "../src/ui/components/ui/button";
import { error, selection } from "../src/ui/haptics";
import { hitSlop, layout } from "../src/ui/tokens";
import { useToast } from "../src/ui/toast";
import { useColors } from "../src/ui/useColors";

/**
 * P6 settings (PRD §6.4 P6, SCREENS §P6).
 *
 * Four "is it still alive" groups: AI, interaction, data, about. No skeleton:
 * everything is read synchronously from the session cache. The export row is a placeholder
 * until the D slice ships the exporter, and it says so rather than pretending.
 */
export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { show } = useToast();

  const configured = useAiConfigStore((state) => state.configured);
  const sendToProvider = useAiConfigStore((state) => state.sendToProvider);
  const failure = useAiConfigStore((state) => state.failure);
  const refresh = useAiConfigStore((state) => state.refresh);

  const hapticsEnabled = useHapticsStore((state) => state.enabled);
  const setHapticsEnabled = useHapticsStore((state) => state.setEnabled);

  const [togglePending, setTogglePending] = useState(false);
  const [hapticsPending, setHapticsPending] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const aiValue =
    failure !== null
      ? "读取失败"
      : configured === null
        ? "读取中…"
        : configured
          ? "已配置"
          : "未配置";

  const onToggleSend = async (next: boolean): Promise<void> => {
    if (togglePending) {
      return;
    }
    setTogglePending(true);
    try {
      await writeSendToProvider(next);
      await refresh();
      selection();
      if (next) {
        // Switched back on: items saved while it was off can be organized now.
        enqueuePendingSummaries();
      }
    } catch {
      error();
      show({
        kind: "failed",
        text: "没保存成功",
        actionLabel: "重试",
        onAction: () => void onToggleSend(next),
      });
    } finally {
      setTogglePending(false);
    }
  };

  const onToggleHaptics = async (next: boolean): Promise<void> => {
    if (hapticsPending) {
      return;
    }
    // Turning feedback off is itself a switch flip, so give the last tick before
    // the flag flips. Turning it on cannot tick until the write succeeds.
    if (!next) {
      selection();
    }
    setHapticsPending(true);
    try {
      const saved = await setHapticsEnabled(next);
      if (!saved) {
        error();
        show({ kind: "failed", text: t.settings.hapticsSaveFailed });
        return;
      }
      if (next) {
        selection();
      }
    } finally {
      setHapticsPending(false);
    }
  };

  const version = Constants.expoConfig?.version ?? "1.0.0";

  const goBack = (): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-2">
        <IconButton icon="chevron-back" label="返回" onPress={goBack} />
        <Text className="text-heading text-ink">设置</Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: layout.pagePadding,
          paddingBottom: 32 + insets.bottom,
        }}
      >
        <SectionHeader title="AI" className="mt-2" />
        <View className="overflow-hidden rounded-xl border border-line">
          <SettingsRow
            variant="nav"
            label="AI 服务商"
            value={aiValue}
            bordered
            onPress={() => router.push("/settings/ai")}
          />
          <SettingsRow
            variant="toggle"
            label="发送内容到 AI 服务商"
            description="标题与简介会发送到该服务商，用来生成摘要"
            toggle={{ value: sendToProvider, onChange: (next) => void onToggleSend(next) }}
            disabled={togglePending}
          />
        </View>
        <Text className="mt-2 text-meta text-ink-subtle">关闭后只保存，不生成摘要。</Text>
        {failure !== null ? (
          // Evidence that the reusables Button lands on the existing tokens: the
          // link variant contributes no box, textClassName keeps meta/danger, so
          // this renders exactly like the plain Pressable it replaced.
          <Button
            variant="link"
            size="none"
            className="mt-1 self-start"
            textClassName="text-meta text-danger"
            hitSlop={hitSlop}
            onPress={() => void refresh()}
          >
            {t.settings.readFailedRetry}
          </Button>
        ) : null}

        <SectionHeader title={t.settings.interaction} className="mt-6" />
        <View className="overflow-hidden rounded-xl border border-line">
          <SettingsRow
            variant="toggle"
            label={t.settings.haptics}
            toggle={{ value: hapticsEnabled, onChange: (next) => void onToggleHaptics(next) }}
            disabled={hapticsPending}
          />
        </View>
        <Text className="mt-2 text-meta text-ink-subtle">{t.settings.hapticsDescription}</Text>

        <SectionHeader title="数据" className="mt-6" />
        <View className="overflow-hidden rounded-xl border border-line">
          <SettingsRow variant="action" label="导出备份（JSON）" value="下一版" disabled />
        </View>
        <Text className="mt-2 text-meta text-ink-subtle">数据只存在这台手机上。</Text>
        <Text className="mt-1 text-meta text-ink-subtle">图片不包含在本次备份中。</Text>

        <SectionHeader title="关于" className="mt-6" />
        <View className="overflow-hidden rounded-xl border border-line">
          <ExpandableRow
            label="隐私说明"
            open={privacyOpen}
            bordered
            onToggle={() => setPrivacyOpen((value) => !value)}
            body={[
              "收藏、摘要和备注只保存在这台手机上，不上传服务器。",
              "配置 AI 后，新收藏的标题与简介会发送给你的 AI 服务商来生成摘要；随时可以在上面关掉。",
              "Key 只保存在这台手机的安全存储里，不会写进备份，也不会显示在任何页面。",
            ].join("\n")}
          />
          <ExpandableRow
            label="分享面板里没有 Collector？"
            open={shareOpen}
            bordered
            onToggle={() => setShareOpen((value) => !value)}
            body={[
              "在 B站 / YouTube / Chrome 里点分享，找到 Collector。",
              "系统分享面板可以左右滑动换页。",
              "也可以回到首页点右下角 + 直接粘贴链接。",
            ].join("\n")}
          />
          <SettingsRow variant="value" label="版本号" value={version} />
        </View>
      </ScrollView>
    </View>
  );
}

function ExpandableRow({
  label,
  body,
  open,
  bordered,
  onToggle,
}: {
  readonly label: string;
  readonly body: string;
  readonly open: boolean;
  readonly bordered: boolean;
  readonly onToggle: () => void;
}) {
  const colors = useColors();
  return (
    <View className={bordered ? "border-b border-line" : ""}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={label}
        onPress={onToggle}
        className="min-h-14 flex-row items-center bg-surface px-4 active:bg-sunken"
      >
        <Text className="flex-1 text-label text-ink">{label}</Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={20} color={colors.inkSubtle} />
      </Pressable>
      {open ? <Text className="bg-surface px-4 pb-3 text-meta text-ink-subtle">{body}</Text> : null}
    </View>
  );
}
