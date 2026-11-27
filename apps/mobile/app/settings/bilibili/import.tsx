import { BilibiliError, BilibiliFolderLinkError, isBilibiliFolderPrivate } from "@collector/core";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  previewBilibiliFolder,
  type BilibiliFolderPreview,
} from "../../../src/data/bilibiliFolderPreview";
import { readBilibiliSyncCursor, type BilibiliSyncCursor } from "../../../src/data/syncState";
import { t } from "../../../src/i18n/copy";
import { useBilibiliImportStore } from "../../../src/state/bilibiliImportStore";
import { useIsOffline } from "../../../src/state/network";
import { Button, IconButton, SectionHeader, TextField } from "../../../src/ui/components";
import { layout } from "../../../src/ui/tokens";

/**
 * Paste-a-link import (IMPORT-BILIBILI §7.3).
 *
 * Step 1 only previews the folder: title + item count, no cursor and no item
 * write. Step 2 hands one target to the store-owned runner and navigates to the
 * existing progress screen (stop / resume / retry are unchanged).
 *
 * A private folder shows the "make it public" guidance here; it never opens the
 * QR screen by itself. That screen lives under 高级 and only an already stored
 * session is tried, silently, before this guidance is shown.
 */

type ImportErrorKind = "private" | "not_folder" | "video" | "network" | "rate_limited" | "other";

interface ImportError {
  readonly kind: ImportErrorKind;
}

export default function BilibiliFolderImportScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const offline = useIsOffline();

  const run = useBilibiliImportStore((state) => state.run);
  const startImport = useBilibiliImportStore((state) => state.start);

  const [input, setInput] = useState("");
  const [reading, setReading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [preview, setPreview] = useState<BilibiliFolderPreview | null>(null);
  const [importError, setImportError] = useState<ImportError | null>(null);

  // Deep link `collector://settings/bilibili/import?link=...` seeds the box and
  // runs the preview, so the flow is testable and shareable without typing.
  const params = useLocalSearchParams<{ link?: string }>();
  const seedLink = typeof params.link === "string" ? params.link : "";
  useEffect(() => {
    if (!seedLink) {
      return;
    }
    setInput(seedLink);
    void (async () => {
      setReading(true);
      setPreview(null);
      setImportError(null);
      try {
        setPreview(await previewBilibiliFolder(seedLink));
      } catch (cause) {
        setImportError(toImportError(cause));
      } finally {
        setReading(false);
      }
    })();
  }, [seedLink]);

  const goBack = (): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/settings/bilibili");
    }
  };

  const resetResult = (): void => {
    setPreview(null);
    setImportError(null);
  };

  const read = async (): Promise<void> => {
    if (reading || offline) {
      return;
    }
    const value = input.trim();
    if (value.length === 0) {
      return;
    }
    setReading(true);
    resetResult();
    try {
      setPreview(await previewBilibiliFolder(value));
    } catch (cause) {
      setImportError(toImportError(cause));
    } finally {
      setReading(false);
    }
  };

  const activeRun = run !== null && run.phase === "running";
  const pausedRun = run !== null && (run.phase === "paused" || run.phase === "cancelled");
  const empty = preview !== null && preview.mediaCount === 0;

  const confirm = async (): Promise<void> => {
    if (preview === null || reading || starting || offline || activeRun) {
      return;
    }
    setStarting(true);
    try {
      let cursor: BilibiliSyncCursor | null = null;
      try {
        cursor = await readBilibiliSyncCursor(preview.mediaId);
      } catch {
        // A missing cursor is a fresh start, not a failed preview.
      }
      const total = Math.max(preview.mediaCount, preview.firstPageCount);
      const resumable =
        cursor !== null &&
        (cursor.status === "paused" || cursor.status === "running") &&
        cursor.page > 0;
      const startPage = cursor !== null && resumable ? cursor.page + 1 : 1;
      const processedBefore = cursor !== null && resumable ? Math.min(cursor.processed, total) : 0;
      const target = {
        mediaId: preview.mediaId,
        title: preview.title ?? t.bilibili.linkImport.untitledFolder,
        total,
        startPage,
        processedBefore,
        access: preview.access,
      };
      // Not awaited: the run belongs to the store and must survive navigation.
      void startImport([target]);
      router.push("/settings/bilibili/import-progress");
    } finally {
      setStarting(false);
    }
  };

  const errorTitle =
    importError === null
      ? null
      : importError.kind === "private"
        ? t.bilibili.linkImport.errorPrivateTitle
        : importError.kind === "video"
          ? t.bilibili.linkImport.errorVideo
          : importError.kind === "not_folder"
            ? t.bilibili.linkImport.errorNotFolder
            : importError.kind === "network"
              ? t.bilibili.linkImport.errorNetwork
              : importError.kind === "rate_limited"
                ? t.bilibili.linkImport.errorRateLimited
                : t.bilibili.linkImport.errorGeneric;

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-2">
        <IconButton icon="chevron-back" label={t.common.back} onPress={goBack} />
        <Text className="text-heading text-ink">{t.bilibili.linkImport.title}</Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: layout.pagePadding,
          paddingBottom: 24 + insets.bottom,
        }}
        keyboardShouldPersistTaps="handled"
      >
        {activeRun || pausedRun ? (
          <View className="mb-4 flex-row items-center rounded-xl border border-line bg-surface px-4 py-3">
            <View className="flex-1">
              <Text className="text-label text-ink">
                {activeRun ? t.bilibili.importEntry.running : t.bilibili.importEntry.paused}
              </Text>
              <Text className="mt-0.5 text-meta text-ink-subtle">
                {run !== null
                  ? t.bilibili.progress.progress(run.processed + run.walkedBefore, run.totalItems)
                  : ""}
              </Text>
            </View>
            <Button
              variant="secondary"
              label={t.bilibili.importEntry.viewResult}
              onPress={() => router.push("/settings/bilibili/import-progress")}
            />
          </View>
        ) : null}

        {offline ? (
          <Text className="mb-3 text-meta text-ink-subtle">{t.bilibili.linkImport.offline}</Text>
        ) : null}

        <SectionHeader title={t.bilibili.linkImport.stepPaste} className="mt-2" />
        <View className="rounded-xl border border-line bg-surface p-4">
          <TextField
            value={input}
            onChangeText={(text) => {
              setInput(text);
              if (preview !== null || importError !== null) {
                resetResult();
              }
            }}
            variant="multiline"
            minHeight={72}
            placeholder={t.bilibili.linkImport.placeholder}
            accessibilityLabel={t.bilibili.linkImport.inputLabel}
            helperText={t.bilibili.linkImport.inputHint}
            editable={!reading}
          />
          <View className="mt-3">
            <Button
              label={t.bilibili.linkImport.read}
              block
              loading={reading}
              disabled={offline || input.trim().length === 0}
              onPress={() => void read()}
            />
          </View>
        </View>

        {importError !== null && errorTitle !== null ? (
          <View className="mt-4 rounded-xl border border-line bg-surface p-4">
            <Text className="text-label text-ink" accessibilityLiveRegion="polite">
              {errorTitle}
            </Text>
            {importError.kind === "private" ? (
              <>
                <Text className="mt-1 text-meta text-ink-muted">
                  {t.bilibili.linkImport.errorPrivateBody}
                </Text>
                <Text className="mt-3 text-label text-ink">
                  {t.bilibili.linkImport.errorPrivateHowToTitle}
                </Text>
                <Text className="mt-1 text-meta text-ink-subtle">
                  {t.bilibili.linkImport.errorPrivateHowTo}
                </Text>
              </>
            ) : null}
            <View className="mt-4">
              <Button
                label={t.bilibili.linkImport.retry}
                block
                disabled={offline || reading}
                onPress={() => void read()}
              />
            </View>
            <View className="mt-2">
              <Button
                label={t.bilibili.linkImport.otherLink}
                variant="secondary"
                block
                onPress={() => {
                  setInput("");
                  resetResult();
                }}
              />
            </View>
          </View>
        ) : null}

        {preview !== null ? (
          <>
            <SectionHeader title={t.bilibili.linkImport.stepConfirm} className="mt-6" />
            <View className="rounded-xl border border-line bg-surface p-4">
              <Text className="text-title text-ink" numberOfLines={2}>
                {preview.title ?? t.bilibili.linkImport.untitledFolder}
              </Text>
              <Text className="mt-1 text-label text-ink-muted">
                {preview.countKnown
                  ? t.bilibili.linkImport.count(preview.mediaCount)
                  : t.bilibili.linkImport.countAtLeast(preview.mediaCount)}
              </Text>
              <Text
                className={
                  "mt-2 text-meta " +
                  (preview.access === "anonymous" ? "text-ink-subtle" : "text-accent")
                }
              >
                {preview.access === "anonymous"
                  ? t.bilibili.linkImport.publicBadge
                  : t.bilibili.linkImport.privateBadge}
              </Text>
              {empty ? (
                <>
                  <Text className="mt-3 text-label text-ink">
                    {t.bilibili.linkImport.emptyTitle}
                  </Text>
                  <Text className="mt-1 text-meta text-ink-subtle">
                    {t.bilibili.linkImport.emptyBody}
                  </Text>
                </>
              ) : (
                <>
                  <Text className="mt-3 text-meta text-ink-subtle">
                    {t.bilibili.linkImport.previewHint}
                  </Text>
                  <View className="mt-4">
                    <Button
                      label={t.bilibili.linkImport.confirm(preview.mediaCount)}
                      block
                      loading={starting}
                      disabled={offline || activeRun}
                      onPress={() => void confirm()}
                    />
                  </View>
                  <Text className="mt-2 text-meta text-ink-subtle">
                    {t.bilibili.linkImport.startHint}
                  </Text>
                </>
              )}
              <View className="mt-3">
                <Button
                  label={t.bilibili.linkImport.otherLink}
                  variant="secondary"
                  block
                  onPress={() => {
                    setInput("");
                    resetResult();
                  }}
                />
              </View>
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

function toImportError(cause: unknown): ImportError {
  if (isBilibiliFolderPrivate(cause)) {
    return { kind: "private" };
  }
  if (cause instanceof BilibiliFolderLinkError) {
    switch (cause.kind) {
      case "video":
        return { kind: "video" };
      case "network":
        return { kind: "network" };
      case "rate_limited":
        return { kind: "rate_limited" };
      default:
        return { kind: "not_folder" };
    }
  }
  if (cause instanceof BilibiliError) {
    switch (cause.kind) {
      case "network":
        return { kind: "network" };
      case "rate_limited":
        return { kind: "rate_limited" };
      case "unauthorized":
        // The private-folder path must never turn into a login prompt here.
        return { kind: "private" };
      default:
        return { kind: "other" };
    }
  }
  return { kind: "other" };
}
