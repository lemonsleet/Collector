import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { BilibiliImportRun } from "../../../src/data/bilibiliImport";
import { addItemsToFolders } from "../../../src/data/folderRepo";
import { t } from "../../../src/i18n/copy";
import { useBilibiliImportStore } from "../../../src/state/bilibiliImportStore";
import { useFolderStore } from "../../../src/state/folderStore";
import { useIsOffline } from "../../../src/state/network";
import { Button, FolderPicker, IconButton } from "../../../src/ui/components";
import { error as hapticError, success as hapticSuccess } from "../../../src/ui/haptics";
import { layout } from "../../../src/ui/tokens";
import { useToast } from "../../../src/ui/toast";

/**
 * 导入进度 / 结果 (IMPORT-BILIBILI §3/§4).
 *
 * The run lives in the import store, so this screen is a pure projection: leaving
 * it does not stop anything, and coming back shows the same snapshot. A paused
 * run keeps its counters and can continue from the persisted page cursor.
 *
 * A private folder pauses with its own reason: 继续导入 after making it public is
 * the primary action, and the QR screen is offered only as the private-folder
 * alternative (never as an automatic prompt).
 */
export default function BilibiliImportProgressScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const offline = useIsOffline();

  const run = useBilibiliImportStore((state) => state.run);
  const cancelling = useBilibiliImportStore((state) => state.cancelling);
  const retrying = useBilibiliImportStore((state) => state.retrying);
  const resume = useBilibiliImportStore((state) => state.resume);
  const cancel = useBilibiliImportStore((state) => state.cancel);
  const retryFailed = useBilibiliImportStore((state) => state.retryFailed);
  const clear = useBilibiliImportStore((state) => state.clear);
  const { show } = useToast();

  const [folderPickerOpen, setFolderPickerOpen] = useState(false);
  const [savedFolderIds, setSavedFolderIds] = useState<string[]>([]);
  const [savedFolderNames, setSavedFolderNames] = useState<string[]>([]);

  const goBack = (): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/settings/bilibili");
    }
  };

  const chooseAgain = (): void => {
    clear();
    router.replace("/settings/bilibili/import");
  };

  /**
   * Batch categorization for this import (IMPORT-BILIBILI §3 follow-up).
   * run.itemIds is the exact ingest set -- new rows and deduped ones -- so the
   * write is one transaction over folder_items and never re-queries "recent".
   */
  const onConfirmFolders = async (folderIds: string[]): Promise<boolean> => {
    if (run === null || run.itemIds.length === 0) {
      return false;
    }
    if (folderIds.length === 0) {
      setSavedFolderIds([]);
      setSavedFolderNames([]);
      return true;
    }
    try {
      const added = await addItemsToFolders(folderIds, run.itemIds);
      const names = useFolderStore
        .getState()
        .folders.filter((folder) => folderIds.includes(folder.id))
        .map((folder) => folder.name);
      if (added > 0) {
        hapticSuccess();
      }
      setSavedFolderIds(folderIds);
      setSavedFolderNames(names);
      show({
        kind: "saved",
        text:
          names.length > 0
            ? t.bilibili.progress.categoryAdded(names.join("、"))
            : t.folders.batchAdded(run.itemIds.length),
      });
      return true;
    } catch {
      hapticError();
      show({
        kind: "failed",
        text: t.bilibili.progress.categoryFailed,
        actionLabel: t.common.retry,
        onAction: () => void onConfirmFolders(folderIds),
      });
      return false;
    }
  };

  if (run === null) {
    return (
      <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
        <View className="h-14 flex-row items-center px-2">
          <IconButton icon="chevron-back" label={t.common.back} onPress={goBack} />
          <Text className="text-heading text-ink">{t.bilibili.progress.title}</Text>
        </View>
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-label text-ink">{t.bilibili.progress.noRunTitle}</Text>
          <Text className="mt-1 text-center text-meta text-ink-subtle">
            {t.bilibili.progress.noRunBody}
          </Text>
          <View className="mt-4 w-full">
            <Button label={t.bilibili.progress.noRunAction} block onPress={chooseAgain} />
          </View>
        </View>
      </View>
    );
  }

  const folderTitle = run.folders[run.currentIndex]?.title ?? t.bilibili.linkImport.untitledFolder;
  // The bar counts everything walked across the batch's runs; the four result
  // counts describe the rows this run read, which is what they must sum to.
  const walkedTotal = run.processed + run.walkedBefore;
  const ratio = run.totalItems > 0 ? Math.min(1, walkedTotal / run.totalItems) : 0;
  const running = run.phase === "running";
  const paused = run.phase === "paused";
  const done = run.phase === "done";

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-2">
        <IconButton icon="chevron-back" label={t.bilibili.progress.leave} onPress={goBack} />
        <Text className="text-heading text-ink">
          {done
            ? t.bilibili.progress.doneTitle
            : paused
              ? t.bilibili.progress.pausedTitle
              : t.bilibili.progress.title}
        </Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: layout.pagePadding,
          paddingBottom: 32 + insets.bottom,
        }}
      >
        {running ? (
          <>
            <View className="mt-2 rounded-xl border border-line bg-surface p-4">
              <Text className="text-meta text-ink-subtle">{t.bilibili.progress.running}</Text>
              <Text className="mt-1 text-title text-ink" numberOfLines={2}>
                {folderTitle}
              </Text>
              <View className="mt-4 h-2 flex-row overflow-hidden rounded-full bg-sunken">
                <View
                  className="h-2 rounded-full bg-accent"
                  style={{ flex: Math.max(0.0001, ratio) }}
                />
                <View style={{ flex: Math.max(0.0001, 1 - ratio) }} />
              </View>
              <Text className="mt-2 text-label text-ink" accessibilityLiveRegion="polite">
                {t.bilibili.progress.progress(walkedTotal, run.totalItems)}
              </Text>
              <Text className="mt-1 text-meta text-ink-subtle">
                {t.bilibili.progress.page(Math.max(1, run.currentPage))}
              </Text>
            </View>

            <Text className="mt-3 text-meta text-ink-subtle">{t.bilibili.progress.leaveHint}</Text>

            <View className="mt-6">
              <Button
                label={cancelling ? t.bilibili.progress.stopping : t.bilibili.progress.stop}
                variant="secondary"
                block
                loading={cancelling}
                onPress={cancel}
              />
            </View>
          </>
        ) : null}

        {paused ? (
          <>
            <View className="mt-2 rounded-xl border border-line bg-surface p-4">
              <Text className="text-title text-ink">{pauseTitle(run)}</Text>
              <Text className="mt-1 text-label text-ink-muted">{pauseHint(run)}</Text>
              {run.pauseReason === "failed" && run.message !== null ? (
                <Text className="mt-1 text-meta text-ink-subtle">{run.message}</Text>
              ) : null}
              <Text className="mt-2 text-meta text-ink-subtle">
                {t.bilibili.progress.processed(walkedTotal, run.totalItems)}
              </Text>
            </View>

            <Counts run={run} />

            {run.failed.length > 0 ? (
              <FailedList run={run} retrying={retrying} onRetry={() => void retryFailed()} />
            ) : null}

            <View className="mt-6">
              {run.pauseReason === "unauthorized" ? (
                <>
                  <Button
                    label={t.bilibili.progress.loginAgain}
                    block
                    onPress={() => router.push("/settings/bilibili/login")}
                  />
                  <View className="mt-2">
                    <Button
                      label={t.bilibili.progress.continueAfterLogin}
                      variant="secondary"
                      block
                      disabled={offline}
                      onPress={() => void resume()}
                    />
                  </View>
                </>
              ) : run.pauseReason === "private" ? (
                <>
                  <Button
                    label={
                      offline
                        ? t.bilibili.progress.offlineContinue
                        : t.bilibili.progress.continueImport
                    }
                    block
                    disabled={offline}
                    onPress={() => void resume()}
                  />
                  <View className="mt-2">
                    <Button
                      label={t.bilibili.progress.privateLoginAction}
                      variant="secondary"
                      block
                      onPress={() => router.push("/settings/bilibili/login")}
                    />
                  </View>
                </>
              ) : (
                <>
                  <Button
                    label={
                      offline
                        ? t.bilibili.progress.offlineContinue
                        : t.bilibili.progress.continueImport
                    }
                    block
                    disabled={offline}
                    onPress={() => void resume()}
                  />
                  <View className="mt-2">
                    <Button
                      label={t.bilibili.progress.chooseAgain}
                      variant="secondary"
                      block
                      onPress={chooseAgain}
                    />
                  </View>
                </>
              )}
            </View>

            <Text className="mt-3 text-meta text-ink-subtle">{t.bilibili.progress.resumeHint}</Text>
          </>
        ) : null}

        {run.phase === "cancelled" ? (
          <>
            <View className="mt-2 rounded-xl border border-line bg-surface p-4">
              <Text className="text-title text-ink">{t.bilibili.progress.cancelledTitle}</Text>
              <Text className="mt-1 text-label text-ink-muted">
                {t.bilibili.progress.cancelledBody}
              </Text>
            </View>

            <Counts run={run} />

            {run.failed.length > 0 ? (
              <FailedList run={run} retrying={retrying} onRetry={() => void retryFailed()} />
            ) : null}

            <View className="mt-6">
              <Button
                label={
                  offline ? t.bilibili.progress.offlineContinue : t.bilibili.progress.continueImport
                }
                block
                disabled={offline}
                onPress={() => void resume()}
              />
              <View className="mt-2">
                <Button
                  label={t.bilibili.progress.chooseAgain}
                  variant="secondary"
                  block
                  onPress={chooseAgain}
                />
              </View>
            </View>
          </>
        ) : null}

        {done ? (
          <>
            <View className="mt-2 rounded-xl border border-line bg-surface p-4">
              <Text className="text-title text-ink">{t.bilibili.progress.doneTitle}</Text>
              <Text className="mt-1 text-label text-ink-muted">
                {t.bilibili.progress.doneBody(walkedTotal, run.invalid)}
              </Text>
            </View>

            <Counts run={run} />

            {run.failed.length > 0 ? (
              <FailedList run={run} retrying={retrying} onRetry={() => void retryFailed()} />
            ) : null}

            <View className="mt-6 rounded-xl border border-line bg-surface p-4">
              <Text className="text-label text-ink">{t.bilibili.progress.categoryTitle}</Text>
              <Text className="mt-1 text-meta text-ink-subtle">
                {run.itemIds.length === 0
                  ? t.bilibili.progress.categoryNoItems
                  : t.bilibili.progress.categoryBody(run.itemIds.length)}
              </Text>
              {savedFolderNames.length > 0 ? (
                <Text className="mt-2 text-meta text-accent">
                  {t.bilibili.progress.categoryAdded(savedFolderNames.join("、"))}
                </Text>
              ) : null}
              <View className="mt-3">
                <Button
                  label={
                    savedFolderIds.length > 0
                      ? t.bilibili.progress.categoryChange
                      : t.bilibili.progress.categoryButton
                  }
                  variant="secondary"
                  block
                  disabled={run.itemIds.length === 0}
                  onPress={() => setFolderPickerOpen(true)}
                />
              </View>
            </View>

            {run.failed.length === 0 ? (
              <Text className="mt-3 text-meta text-ink-subtle">{t.bilibili.progress.aiHint}</Text>
            ) : (
              <Text className="mt-3 text-meta text-ink-subtle">
                {t.bilibili.progress.retryHint}
              </Text>
            )}

            <View className="mt-6">
              <Button
                label={t.bilibili.progress.done}
                block
                onPress={() => router.replace("/settings/bilibili")}
              />
              <View className="mt-2">
                <Button
                  label={t.bilibili.progress.again}
                  variant="secondary"
                  block
                  onPress={chooseAgain}
                />
              </View>
            </View>
          </>
        ) : null}
      </ScrollView>

      <FolderPicker
        visible={folderPickerOpen}
        initialSelectedIds={savedFolderIds}
        hint={t.folders.addHint}
        confirmLabel={t.folders.pickConfirm}
        onClose={() => setFolderPickerOpen(false)}
        onConfirm={onConfirmFolders}
      />
    </View>
  );
}

/**
 * The four buckets, mutually exclusive by construction (see importOne() in
 * data/bilibiliImport.ts): every row walked lands in exactly one of them, so
 * their sum is the number of rows actually read.
 *
 * The "共读取 N 条" line underneath is what lets the user check that: before
 * this, 失效 was counted on top of 成功/已存在, so a 288-item folder could show
 * 276 + 36 = 312 and there was no stated total to compare against.
 */
function Counts({ run }: { readonly run: BilibiliImportRun }) {
  return (
    <View className="mt-4">
      <View className="flex-row flex-wrap">
        <CountCard label={t.bilibili.progress.counts.succeeded} value={run.succeeded} />
        <CountCard label={t.bilibili.progress.counts.duplicated} value={run.duplicated} />
        <CountCard label={t.bilibili.progress.counts.invalid} value={run.invalid} />
        <CountCard
          label={t.bilibili.progress.counts.failed}
          value={run.failed.length}
          danger={run.failed.length > 0}
        />
      </View>
      <Text className="text-meta text-ink-subtle">{t.common.readTotal(run.processed)}</Text>
    </View>
  );
}

function CountCard({
  label,
  value,
  danger = false,
}: {
  readonly label: string;
  readonly value: number;
  readonly danger?: boolean;
}) {
  return (
    <View className="mb-2 w-1/2 pr-2">
      <View className="rounded-xl border border-line bg-surface px-4 py-3">
        <Text className={"text-title " + (danger ? "text-danger" : "text-ink")}>{value}</Text>
        <Text className="mt-0.5 text-meta text-ink-subtle">{label}</Text>
      </View>
    </View>
  );
}

function FailedList({
  run,
  retrying,
  onRetry,
}: {
  readonly run: BilibiliImportRun;
  readonly retrying: boolean;
  readonly onRetry: () => void;
}) {
  return (
    <View className="mt-2">
      <Text className="mb-2 text-meta font-medium text-ink-subtle" accessibilityRole="header">
        {t.bilibili.progress.failedList(run.failed.length)}
      </Text>
      <View className="overflow-hidden rounded-xl border border-line">
        {run.failed.map((failure, index) => (
          <View
            key={failure.item.bvid + ":" + String(index)}
            className={
              "bg-surface px-4 py-3 " +
              (index < run.failed.length - 1 ? "border-b border-line" : "")
            }
          >
            <Text className="text-label text-ink" numberOfLines={1}>
              {failure.item.title}
            </Text>
            <Text className="mt-0.5 text-meta text-ink-subtle" numberOfLines={2}>
              {failure.reason}
            </Text>
          </View>
        ))}
      </View>
      <View className="mt-3">
        <Button
          label={t.bilibili.progress.retryFailed(run.failed.length)}
          variant="secondary"
          block
          loading={retrying}
          onPress={onRetry}
        />
      </View>
    </View>
  );
}

function pauseTitle(run: BilibiliImportRun): string {
  switch (run.pauseReason) {
    case "rate_limited":
      return t.bilibili.progress.pauseTitleRateLimited;
    case "private":
      return t.bilibili.progress.pauseTitlePrivate;
    case "unauthorized":
      return t.bilibili.progress.pauseTitleUnauthorized;
    case "network":
      return t.bilibili.progress.pauseTitleNetwork;
    default:
      return t.bilibili.progress.pauseTitleFailed;
  }
}

function pauseHint(run: BilibiliImportRun): string {
  switch (run.pauseReason) {
    case "rate_limited":
      return t.bilibili.progress.pauseHintRateLimited;
    case "private":
      return t.bilibili.progress.pauseHintPrivate;
    case "unauthorized":
      return t.bilibili.progress.pauseHintUnauthorized;
    case "network":
      return t.bilibili.progress.pauseHintNetwork;
    default:
      return t.bilibili.progress.pauseHintFailed;
  }
}
