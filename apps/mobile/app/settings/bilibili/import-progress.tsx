import { useRouter } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { BilibiliImportRun } from "../../../src/data/bilibiliImport";
import { useBilibiliImportStore } from "../../../src/state/bilibiliImportStore";
import { useIsOffline } from "../../../src/state/network";
import { Button, IconButton } from "../../../src/ui/components";
import { layout } from "../../../src/ui/tokens";

/**
 * 导入进度 / 结果 (IMPORT-BILIBILI §3/§4).
 *
 * The run lives in the import store, so this screen is a pure projection: leaving
 * it does not stop anything, and coming back shows the same snapshot. A paused
 * run keeps its counters and can continue from the persisted page cursor.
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

  if (run === null) {
    return (
      <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
        <View className="h-14 flex-row items-center px-2">
          <IconButton icon="chevron-back" label="返回" onPress={goBack} />
          <Text className="text-heading text-ink">导入收藏夹</Text>
        </View>
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-label text-ink">没有正在进行的导入</Text>
          <Text className="mt-1 text-center text-meta text-ink-subtle">
            先选择一个收藏夹，再开始导入。
          </Text>
          <View className="mt-4 w-full">
            <Button label="选择收藏夹" block onPress={chooseAgain} />
          </View>
        </View>
      </View>
    );
  }

  const folderTitle = run.folders[run.currentIndex]?.title ?? "收藏夹";
  const ratio = run.totalItems > 0 ? Math.min(1, run.processed / run.totalItems) : 0;
  const running = run.phase === "running";
  const paused = run.phase === "paused";
  const done = run.phase === "done";

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-2">
        <IconButton icon="chevron-back" label="离开" onPress={goBack} />
        <Text className="text-heading text-ink">
          {done ? "导入完成" : paused ? "导入已暂停" : "导入收藏夹"}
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
              <Text className="text-meta text-ink-subtle">正在导入</Text>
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
                {"已导入 " + run.processed + " / 共 " + run.totalItems}
              </Text>
              <Text className="mt-1 text-meta text-ink-subtle">
                {"第 " + Math.max(1, run.currentPage) + " 页 · 每页之间自动停顿 1.5 秒"}
              </Text>
            </View>

            <Text className="mt-3 text-meta text-ink-subtle">
              可以离开此页，导入会在后台继续；下次回到这里能看到最新进度。
            </Text>

            <View className="mt-6">
              <Button
                label={cancelling ? "正在停止…" : "停止导入"}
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
              <Text className="mt-1 text-label text-ink-muted">
                {run.pauseReason === "failed" ? (run.message ?? pauseHint(run)) : pauseHint(run)}
              </Text>
              <Text className="mt-2 text-meta text-ink-subtle">
                {"已处理 " + run.processed + " / 共 " + run.totalItems}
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
                    label="重新扫码登录"
                    block
                    onPress={() => router.push("/settings/bilibili/login")}
                  />
                  <View className="mt-2">
                    <Button
                      label="登录后继续导入"
                      variant="secondary"
                      block
                      disabled={offline}
                      onPress={() => void resume()}
                    />
                  </View>
                </>
              ) : (
                <>
                  <Button
                    label={offline ? "离线，无法继续" : "继续导入"}
                    block
                    disabled={offline}
                    onPress={() => void resume()}
                  />
                  <View className="mt-2">
                    <Button
                      label="重新选择收藏夹"
                      variant="secondary"
                      block
                      onPress={chooseAgain}
                    />
                  </View>
                </>
              )}
            </View>

            <Text className="mt-3 text-meta text-ink-subtle">
              继续会从上次完成的页码之后开始；已导入的条目不会重复。
            </Text>
          </>
        ) : null}

        {run.phase === "cancelled" ? (
          <>
            <View className="mt-2 rounded-xl border border-line bg-surface p-4">
              <Text className="text-title text-ink">已停止导入</Text>
              <Text className="mt-1 text-label text-ink-muted">
                已导入的条目都已保存，可以随时继续。
              </Text>
            </View>

            <Counts run={run} />

            {run.failed.length > 0 ? (
              <FailedList run={run} retrying={retrying} onRetry={() => void retryFailed()} />
            ) : null}

            <View className="mt-6">
              <Button
                label={offline ? "离线，无法继续" : "继续导入"}
                block
                disabled={offline}
                onPress={() => void resume()}
              />
              <View className="mt-2">
                <Button label="重新选择收藏夹" variant="secondary" block onPress={chooseAgain} />
              </View>
            </View>
          </>
        ) : null}

        {done ? (
          <>
            <View className="mt-2 rounded-xl border border-line bg-surface p-4">
              <Text className="text-title text-ink">导入完成</Text>
              <Text className="mt-1 text-label text-ink-muted">
                {"处理了 " + run.processed + " 条，其中 " + run.invalid + " 条已失效。"}
              </Text>
            </View>

            <Counts run={run} />

            {run.failed.length > 0 ? (
              <FailedList run={run} retrying={retrying} onRetry={() => void retryFailed()} />
            ) : null}

            <View className="mt-6 rounded-xl border border-line bg-surface p-4">
              {/* TODO(M2): once the folder UI lands, add this batch's item ids to
                  folder_items in one transaction instead of a disabled button. */}
              <Text className="text-label text-ink">加入我的分类</Text>
              <Text className="mt-1 text-meta text-ink-subtle">
                「我的分类」在 M2
                开放，届时可以一次把这批条目放进去。现在它们都在平台分类「B站」下。
              </Text>
              <View className="mt-3">
                <Button
                  label="选择分类（M2 开放）"
                  variant="secondary"
                  block
                  disabled
                  onPress={() => undefined}
                />
              </View>
            </View>

            {run.failed.length === 0 ? (
              <Text className="mt-3 text-meta text-ink-subtle">
                AI 摘要会在后台继续生成，可以回到首页查看。
              </Text>
            ) : (
              <Text className="mt-3 text-meta text-ink-subtle">
                重试只会补上失败项，已成功的条目不会重复。
              </Text>
            )}

            <View className="mt-6">
              <Button label="完成" block onPress={() => router.replace("/settings/bilibili")} />
              <View className="mt-2">
                <Button label="再导一次" variant="secondary" block onPress={chooseAgain} />
              </View>
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

function Counts({ run }: { readonly run: BilibiliImportRun }) {
  return (
    <View className="mt-4 flex-row flex-wrap">
      <CountCard label="成功" value={run.succeeded} />
      <CountCard label="已存在" value={run.duplicated} />
      <CountCard label="失效" value={run.invalid} />
      <CountCard label="失败" value={run.failed.length} danger={run.failed.length > 0} />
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
        {"失败清单（" + run.failed.length + "）"}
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
          label={"重试失败项（" + run.failed.length + "）"}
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
      return "平台限流中，已暂停";
    case "unauthorized":
      return "登录已过期";
    case "network":
      return "网络异常，已暂停";
    default:
      return "导入出错，已暂停";
  }
}

function pauseHint(run: BilibiliImportRun): string {
  switch (run.pauseReason) {
    case "rate_limited":
      return "B站 需要慢一点，稍等几分钟后继续即可。";
    case "unauthorized":
      return "重新扫码后可以接着导入，已导入的条目不会重复。";
    case "network":
      return "检查网络后继续，已导入的条目不会重复。";
    default:
      return "可以继续或重新选择收藏夹。";
  }
}
