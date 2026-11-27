import { canonicalizeUrl, extractUrlFromShareText, type Platform } from "@collector/core";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform as RNPlatform,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ingest } from "../src/data/ingest";
import { shortLinkHttpClient } from "../src/data/http";
import { useIsOffline } from "../src/state/network";
import { Button } from "../src/ui/components/Button";
import { OfflineBanner } from "../src/ui/components/OfflineBanner";
import { PlatformChip } from "../src/ui/components/PlatformChip";
import { TextField } from "../src/ui/components/TextField";
import { shortUrl } from "../src/ui/format";
import { useColors } from "../src/ui/useColors";

interface Preview {
  readonly canonical: string;
  readonly platform: Platform;
}

interface Feedback {
  readonly text: string;
  readonly tone: "error" | "info";
  readonly action?: "note" | "view" | "retry";
}

const NOTE_MIN_CHARS = 10;

export default function SaveScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const colors = useColors();
  const offline = useIsOffline();

  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [duplicateId, setDuplicateId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const trimmed = text.trim();
  const candidate = extractUrlFromShareText(trimmed);

  useEffect(() => {
    let active = true;

    if (trimmed.length === 0) {
      setPreview(null);
      setFeedback(null);
      setDuplicateId(null);
      return () => {
        active = false;
      };
    }

    if (candidate === null) {
      setPreview(null);
      setDuplicateId(null);
      if (trimmed.length < NOTE_MIN_CHARS) {
        setFeedback({ text: "这看起来不是链接", tone: "error" });
      } else {
        setFeedback({
          text: "这看起来不是链接，要存成笔记吗？",
          tone: "info",
          action: "note",
        });
      }
      return () => {
        active = false;
      };
    }

    setFeedback(null);
    setDuplicateId(null);

    const timer = setTimeout(() => {
      void (async () => {
        try {
          const canonical = await canonicalizeUrl(candidate, { http: shortLinkHttpClient });
          if (!active) {
            return;
          }
          setPreview({ canonical: canonical.canonical, platform: canonical.platform });
        } catch {
          if (!active) {
            return;
          }
          setPreview(null);
          setFeedback({ text: "这看起来不是链接", tone: "error" });
        }
      })();
    }, 300);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [candidate, trimmed]);

  const close = (): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  const openItem = (id: string): void => {
    router.replace({ pathname: "/item/[id]", params: { id } });
  };

  const onSave = async (): Promise<void> => {
    if (preview === null || saving) {
      return;
    }
    setSaving(true);
    setFeedback(null);
    setDuplicateId(null);
    try {
      const result = await ingest({
        kind: "text",
        url: preview.canonical,
        text: trimmed,
        origin: "manual",
      });
      if (result.duplicated) {
        setDuplicateId(result.item.id);
        setFeedback({ text: "已在收藏里", tone: "info", action: "view" });
        setSaving(false);
        return;
      }
      openItem(result.item.id);
    } catch {
      setFeedback({ text: "没存上（E_DB）· 重试", tone: "error", action: "retry" });
      setSaving(false);
    }
  };

  const onSaveNote = async (): Promise<void> => {
    if (saving) {
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const result = await ingest({ kind: "note", text: trimmed, origin: "manual" });
      openItem(result.item.id);
    } catch {
      setFeedback({ text: "没存上（E_DB）· 重试", tone: "error", action: "retry" });
      setSaving(false);
    }
  };

  const onReadClipboard = async (): Promise<void> => {
    try {
      const value = await Clipboard.getStringAsync();
      if (value.trim().length === 0) {
        setFeedback({ text: "剪贴板里没有链接", tone: "error" });
        return;
      }
      setFeedback(null);
      setDuplicateId(null);
      setText(value.trim());
    } catch {
      setFeedback({ text: "剪贴板里没有链接", tone: "error" });
    }
  };

  const runFeedbackAction = (): void => {
    if (feedback === null) {
      return;
    }
    if (feedback.action === "note") {
      void onSaveNote();
    } else if (feedback.action === "view" && duplicateId !== null) {
      openItem(duplicateId);
    } else if (feedback.action === "retry") {
      if (preview === null) {
        void onSaveNote();
      } else {
        void onSave();
      }
    }
  };

  const canSave = preview !== null && !saving;

  return (
    <View className="flex-1 justify-end">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="取消"
        onPress={close}
        className="absolute inset-0 bg-overlay"
      />

      <KeyboardAvoidingView
        behavior={RNPlatform.OS === "ios" ? "padding" : "height"}
        style={{ width: "100%" }}
      >
        <View
          className="rounded-t-xl bg-surface px-4"
          style={{
            minHeight: Math.round(height * 0.45),
            maxHeight: Math.round(height * 0.85),
            paddingBottom: insets.bottom + 16,
          }}
        >
          <View className="mt-2 h-1 w-9 self-center rounded-full bg-line" />

          {offline ? (
            <View className="mt-2 overflow-hidden rounded-md">
              <OfflineBanner variant="offline" text="离线 · 仍可本地保存" />
            </View>
          ) : null}

          <Text className="mt-4 text-heading text-ink" accessibilityRole="header">
            粘贴链接
          </Text>

          <View className="mt-4">
            <TextField
              variant="multiline"
              value={text}
              onChangeText={(value) => {
                setText(value);
                setDuplicateId(null);
                setFeedback(null);
              }}
              placeholder="粘贴 B站 / YouTube / 网页链接"
              autoFocus
              minHeight={96}
              accessibilityLabel="链接"
            />
          </View>

          <Pressable
            accessibilityRole="button"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={() => void onReadClipboard()}
            className="mt-2 h-11 flex-row items-center self-start active:opacity-70"
          >
            <Ionicons name="clipboard-outline" size={20} color={colors.accent} />
            <Text className="ml-2 text-label text-accent">读取剪贴板</Text>
          </Pressable>

          {preview !== null ? (
            <View className="mt-2 h-5 flex-row items-center">
              <PlatformChip platform={preview.platform} />
              <Text className="ml-2 flex-1 text-meta text-ink-subtle" numberOfLines={1}>
                {shortUrl(preview.canonical)}
              </Text>
            </View>
          ) : null}

          {feedback !== null ? (
            <View
              className={
                "mt-2 rounded-md p-3 " +
                (feedback.tone === "error" ? "bg-danger-soft" : "bg-sunken")
              }
              accessibilityLiveRegion="polite"
            >
              <View className="flex-row items-center">
                <Text
                  className={
                    "flex-1 text-meta " +
                    (feedback.tone === "error" ? "text-danger" : "text-ink-muted")
                  }
                >
                  {feedback.text}
                </Text>
                {feedback.action !== undefined ? (
                  <Pressable
                    accessibilityRole="button"
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    onPress={runFeedbackAction}
                    className="ml-2 active:opacity-70"
                  >
                    <Text className="text-label text-accent">{feedbackActionLabel(feedback)}</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}

          <View className="mt-4 flex-row gap-3">
            <View className="flex-1">
              <Button label="取消" variant="secondary" onPress={close} />
            </View>
            <View className="flex-1">
              <Button
                label={saving ? "保存中" : "保存"}
                onPress={() => void onSave()}
                disabled={!canSave}
                loading={saving}
              />
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

function feedbackActionLabel(feedback: Feedback): string {
  if (feedback.action === "note") {
    return "改为保存为笔记";
  }
  if (feedback.action === "view") {
    return "查看那条";
  }
  return "重试";
}
