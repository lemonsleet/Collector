import type { Item } from "@collector/core";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect } from "react";
import { FlatList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { subscribeItemsChanged } from "../src/data/changeBus";
import { listFeedPage } from "../src/data/itemRepo";
import { t } from "../src/i18n/copy";
import {
  EmptyState,
  ErrorState,
  IconButton,
  ItemCard,
  ListFooter,
  SkeletonCard,
} from "../src/ui/components";
import { cardState, coverSource, displayDomain, displayTitle } from "../src/ui/itemView";
import { ITEM_PAGE_SIZE, usePagedItems } from "../src/ui/lib/usePagedItems";
import { layout } from "../src/ui/tokens";

/**
 * 归档, the second system category (REQUIREMENTS-V2 §2.2).
 *
 * Archiving is not deleting: the row keeps its folder links and tags and stays
 * readable here, it only leaves the Feed (items.archived_at). The list therefore
 * reuses the Feed's card and paging instead of a second, thinner row type.
 */
export default function ArchiveScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const load = useCallback(
    (cursor: string | null) =>
      listFeedPage({ limit: ITEM_PAGE_SIZE, cursor, filter: { archived: true } }),
    [],
  );

  const page = usePagedItems("archive", load);
  const { reload } = page;

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  // Un-archiving from the detail page must remove the row here without leaving
  // and re-entering the route.
  useEffect(() => subscribeItemsChanged(() => void reload()), [reload]);

  const goBack = (): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/categories");
    }
  };

  const header = (
    <View className="bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-2">
        <IconButton icon="chevron-back" label={t.common.back} onPress={goBack} />
        <Text className="text-heading text-ink" accessibilityRole="header">
          {t.categories.archived}
        </Text>
      </View>
    </View>
  );

  if (page.loading && page.items.length === 0) {
    return (
      <View className="flex-1 bg-canvas">
        {header}
        <View
          style={{ paddingHorizontal: layout.pagePadding, paddingTop: 12, gap: 12 }}
          accessibilityState={{ busy: true }}
          accessibilityLabel={t.categories.archived}
        >
          <SkeletonCard variant="card" />
          <SkeletonCard variant="card" />
          <SkeletonCard variant="card" />
        </View>
      </View>
    );
  }

  if (page.error !== null && page.items.length === 0) {
    return (
      <View className="flex-1 bg-canvas">
        {header}
        <ErrorState
          variant="full"
          title={t.errors.dbTitle}
          reason={t.errors.dbReason}
          detail={page.error}
          retry={{ label: t.common.retry, onPress: () => void reload() }}
        />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-canvas">
      {header}
      {page.items.length === 0 ? (
        <EmptyState
          variant="feed"
          title={t.archive.emptyTitle}
          description={t.archive.emptyDescription}
          actions={[{ label: t.archive.emptyAction, onPress: goBack, variant: "primary" }]}
        />
      ) : (
        <FlatList
          data={page.items as readonly Item[]}
          style={{ flex: 1 }}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{
            paddingHorizontal: layout.pagePadding,
            paddingTop: 12,
            paddingBottom: layout.listBottomPadding,
          }}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          onEndReached={() => void page.loadMore()}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            <ListFooter
              loading={page.loadingMore}
              failed={page.loadMoreFailed}
              atEnd={page.atEnd}
              onRetry={() => void page.loadMore()}
            />
          }
          renderItem={({ item }) => (
            <ItemCard
              state={cardState(item)}
              title={displayTitle(item)}
              domain={displayDomain(item)}
              coverUrl={coverSource(item)}
              summary={item.summary}
              platform={item.platform}
              savedAt={item.savedAt}
              invalid={page.invalidIds.has(item.id)}
              onPress={() => router.push({ pathname: "/item/[id]", params: { id: item.id } })}
            />
          )}
        />
      )}
    </View>
  );
}
