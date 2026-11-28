import type { Item } from "@collector/core";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { subscribeItemsChanged } from "../../src/data/changeBus";
import { getTag, listItemsByTagPage, type TagSummary } from "../../src/data/tagRepo";
import { t } from "../../src/i18n/copy";
import {
  EmptyState,
  ErrorState,
  IconButton,
  ItemCard,
  ListFooter,
  SkeletonCard,
} from "../../src/ui/components";
import { cardState, coverSource, displayDomain, displayTitle } from "../../src/ui/itemView";
import { ITEM_PAGE_SIZE, usePagedItems } from "../../src/ui/lib/usePagedItems";
import { layout } from "../../src/ui/tokens";

/**
 * Items carrying one tag (REQUIREMENTS-V2 section 2.1: tag -> its content list).
 *
 * Same card and same paging as the Feed: the tag page is a filter over the same
 * collection, not a different kind of list, so nothing here is a second card type.
 */
export default function TagDetailScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? (params.id[0] ?? "") : (params.id ?? "");
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [tag, setTag] = useState<TagSummary | null>(null);
  const [tagLoaded, setTagLoaded] = useState(false);

  const load = useCallback(
    (cursor: string | null) => listItemsByTagPage(id, { limit: ITEM_PAGE_SIZE, cursor }),
    [id],
  );

  const page = usePagedItems(id, load);
  const { reload } = page;

  const loadTag = useCallback(async (): Promise<void> => {
    try {
      setTag(await getTag(id));
    } catch {
      // The list below already reports an unreadable database; the title falls
      // back to the generic one instead of adding a second error surface.
      setTag(null);
    } finally {
      setTagLoaded(true);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void loadTag();
      void reload();
    }, [loadTag, reload]),
  );

  useEffect(
    () =>
      subscribeItemsChanged(() => {
        void reload();
        void loadTag();
      }),
    [reload, loadTag],
  );

  const goBack = (): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/tags");
    }
  };

  const header = (
    <View className="bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-2">
        <IconButton icon="chevron-back" label={t.common.back} onPress={goBack} />
        <Text className="flex-1 text-heading text-ink" numberOfLines={1} accessibilityRole="header">
          {tag?.name ?? t.tags.title}
        </Text>
        {tag !== null ? (
          <Text className="mr-2 text-meta text-ink-subtle">{t.tags.count(tag.itemCount)}</Text>
        ) : null}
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
          accessibilityLabel={t.tags.title}
        >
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

  if (tagLoaded && tag === null) {
    return (
      <View className="flex-1 bg-canvas">
        {header}
        <ErrorState
          variant="full"
          title={t.tags.notFoundTitle}
          reason={t.tags.notFoundBody}
          retry={{ label: t.common.back, onPress: goBack }}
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
          title={t.tags.emptyItemsTitle}
          description={t.tags.emptyItemsDescription}
          actions={[{ label: t.tags.emptyItemsAction, onPress: goBack, variant: "primary" }]}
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
