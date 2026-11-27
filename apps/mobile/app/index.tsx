import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useIsOffline } from "../src/state/network";
import { useFeedStore } from "../src/state/feedStore";
import {
  EmptyState,
  ErrorState,
  Fab,
  ItemCard,
  OfflineBanner,
  SearchBar,
  SkeletonCard,
} from "../src/ui/components";
import { cardState, coverSource, displayDomain, displayTitle } from "../src/ui/itemView";
import { layout } from "../src/ui/tokens";
import { useToast } from "../src/ui/toast";

export default function FeedScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const offline = useIsOffline();
  const { visible: toastVisible } = useToast();

  const items = useFeedStore((state) => state.items);
  const status = useFeedStore((state) => state.status);
  const error = useFeedStore((state) => state.error);
  const counts = useFeedStore((state) => state.counts);
  const hasLoaded = useFeedStore((state) => state.hasLoaded);
  const load = useFeedStore((state) => state.load);

  const [jobsExpanded, setJobsExpanded] = useState(false);

  useEffect(() => {
    void load();
  }, [load]);

  const showSkeleton = status === "loading" || (!hasLoaded && items.length === 0);
  const showError = status === "error" && items.length === 0;
  const showEmpty = !showSkeleton && !showError && items.length === 0 && status === "ready";

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-4">
        <View className="flex-1">
          <SearchBar />
        </View>
      </View>

      {offline ? (
        <OfflineBanner
          variant="offline"
          text={
            counts.pending > 0
              ? "离线 · " + counts.pending + " 条待整理"
              : "离线 · 收藏和浏览都正常"
          }
        />
      ) : null}

      {counts.pending > 0 ? (
        <OfflineBanner
          variant="jobs"
          text={counts.pending + " 条整理中"}
          expanded={jobsExpanded}
          onToggleExpand={() => setJobsExpanded((value) => !value)}
          jobLines={[
            "待处理 " + counts.pending + " 条",
            "失败 " + counts.failed + " 条",
          ]}
        />
      ) : null}

      {showError ? (
        <ErrorState
          variant="full"
          title="数据打不开"
          reason="本地数据库没有响应"
          detail={error ?? undefined}
          retry={{ label: "重试", onPress: () => void load() }}
        />
      ) : showEmpty ? (
        <EmptyState
          variant="feed"
          title="还没有收藏"
          description="在 B站 / YouTube 点分享，选 Collector"
          actions={[
            {
              label: "粘贴链接",
              onPress: () => router.push("/save"),
              variant: "primary",
            },
          ]}
          collapsible={{
            label: "分享面板里没有？",
            content:
              "在 B站 / YouTube / Chrome 里点分享，找到 Collector。\n系统分享面板可以左右滑动换页。\n也可以点右下角 + 直接粘贴链接。",
          }}
        />
      ) : showSkeleton ? (
        <View
          style={{ paddingHorizontal: layout.pagePadding, paddingTop: 12, gap: 12 }}
          accessibilityState={{ busy: true }}
          accessibilityLabel="正在加载"
        >
          <SkeletonCard variant="card" />
          <SkeletonCard variant="card" />
          <SkeletonCard variant="card" />
          <SkeletonCard variant="card" />
        </View>
      ) : (
        <FlatList
          data={items}
          style={{ flex: 1 }}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{
            paddingHorizontal: layout.pagePadding,
            paddingTop: 12,
            paddingBottom: layout.listBottomPadding,
          }}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <ItemCard
              state={cardState(item)}
              title={displayTitle(item)}
              domain={displayDomain(item)}
              coverUrl={coverSource(item)}
              summary={item.summary}
              platform={item.platform}
              savedAt={item.savedAt}
              onPress={() =>
                router.push({ pathname: "/item/[id]", params: { id: item.id } })
              }
            />
          )}
        />
      )}

      {items.length > 0 && !showError ? (
        <Fab
          onPress={() => router.push("/save")}
          bottom={insets.bottom + (toastVisible ? 76 : 16)}
        />
      ) : null}
    </View>
  );
}
