import type { Item } from "@collector/core";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { subscribeItemsChanged } from "../../src/data/changeBus";
import {
  getFolder,
  listItemsInFolderPage,
  removeItemFromFolder,
  type FolderSummary,
} from "../../src/data/folderRepo";
import { listInvalidItemIds } from "../../src/data/itemRepo";
import { t } from "../../src/i18n/copy";
import {
  EmptyState,
  ErrorState,
  IconButton,
  ItemCard,
  SkeletonCard,
} from "../../src/ui/components";
import { error as hapticError, warning as hapticWarning } from "../../src/ui/haptics";
import { cardState, coverSource, displayDomain, displayTitle } from "../../src/ui/itemView";
import { layout } from "../../src/ui/tokens";
import { useToast } from "../../src/ui/toast";
import { useColors } from "../../src/ui/useColors";

/** Same page size as the Feed, so the two lists feel identical to scroll. */
const PAGE_SIZE = 50;

/**
 * One category's items (PRD P9). Removing a row only deletes the folder_items
 * link, never the item, so the collection count is unchanged by this screen.
 *
 * Paging mirrors the Feed: 50 rows first, cursor at the bottom, a one-line
 * footer. The invalid badge comes from item_source_meta, so an imported
 * favorite that the platform reports as gone is marked here too.
 */
export default function FolderDetailScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? (params.id[0] ?? "") : (params.id ?? "");
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { show } = useToast();

  const [folder, setFolder] = useState<FolderSummary | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [invalidIds, setInvalidIds] = useState<ReadonlySet<string>>(new Set<string>());
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    try {
      const [nextFolder, page] = await Promise.all([
        getFolder(id),
        listItemsInFolderPage(id, { limit: PAGE_SIZE }),
      ]);
      const invalid = await listInvalidItemIds(page.items.map((item) => item.id));
      setFolder(nextFolder);
      setItems([...page.items]);
      setInvalidIds(invalid);
      setNextCursor(page.nextCursor);
      setLoadMoreFailed(false);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }, [id]);

  const loadMore = useCallback(async (): Promise<void> => {
    if (nextCursor === null || loadingMore) {
      return;
    }
    setLoadingMore(true);
    setLoadMoreFailed(false);
    try {
      const page = await listItemsInFolderPage(id, { limit: PAGE_SIZE, cursor: nextCursor });
      const invalid = await listInvalidItemIds(page.items.map((item) => item.id));
      setItems((current) => {
        const seen = new Set(current.map((item) => item.id));
        return [...current, ...page.items.filter((item) => !seen.has(item.id))];
      });
      setInvalidIds((current) => {
        const merged = new Set(current);
        for (const itemId of invalid) {
          merged.add(itemId);
        }
        return merged;
      });
      setNextCursor(page.nextCursor);
    } catch {
      // Rows already on screen stay; only the footer offers a retry.
      setLoadMoreFailed(true);
    } finally {
      setLoadingMore(false);
    }
  }, [id, loadingMore, nextCursor]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // A delete on the detail page (or a membership write elsewhere) must be
  // reflected here without leaving and re-entering the route.
  useEffect(() => subscribeItemsChanged(() => void load()), [load]);

  const goBack = (): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/categories");
    }
  };

  const runRemove = async (item: Item): Promise<void> => {
    try {
      await removeItemFromFolder(id, item.id);
      hapticWarning();
      await load();
      show({ kind: "already", text: t.folders.removed, durationMs: 3000 });
    } catch {
      hapticError();
      show({
        kind: "failed",
        text: t.folders.removeFailed,
        actionLabel: t.common.retry,
        onAction: () => void runRemove(item),
      });
    }
  };

  const confirmRemove = (item: Item): void => {
    if (folder === null) {
      return;
    }
    Alert.alert(
      t.folders.removeTitle,
      t.folders.removeBody(folder.name),
      [
        { text: t.common.cancel, style: "cancel" },
        {
          text: t.folders.removeAction,
          style: "destructive",
          onPress: () => void runRemove(item),
        },
      ],
      { cancelable: true },
    );
  };

  const header = (
    <View className="bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-2">
        <IconButton icon="chevron-back" label={t.common.back} onPress={goBack} />
        <Text className="flex-1 text-heading text-ink" numberOfLines={1} accessibilityRole="header">
          {folder?.name ?? t.folders.title}
        </Text>
        {folder !== null ? (
          <Text className="mr-2 text-meta text-ink-subtle">
            {t.folders.detailCount(folder.itemCount)}
          </Text>
        ) : null}
      </View>
    </View>
  );

  if (loading && folder === null) {
    return (
      <View className="flex-1 bg-canvas">
        {header}
        <View
          style={{ paddingHorizontal: layout.pagePadding, paddingTop: 12, gap: 12 }}
          accessibilityState={{ busy: true }}
          accessibilityLabel={t.folders.title}
        >
          <SkeletonCard variant="card" />
          <SkeletonCard variant="card" />
          <SkeletonCard variant="card" />
        </View>
      </View>
    );
  }

  if (folder === null) {
    return (
      <View className="flex-1 bg-canvas">
        {header}
        <ErrorState
          variant="full"
          title={error === null ? t.folders.notFoundTitle : t.folders.loadFailed}
          reason={error === null ? t.folders.notFoundBody : t.folders.loadFailedBody}
          detail={error ?? undefined}
          retry={{ label: t.common.back, onPress: goBack }}
        />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-canvas">
      {header}
      {items.length === 0 ? (
        <EmptyState
          variant="feed"
          title={t.folders.folderEmptyTitle}
          description={t.folders.folderEmptyDescription}
          actions={[
            {
              label: t.folders.folderEmptyAction,
              onPress: () => router.replace("/"),
              variant: "primary",
            },
          ]}
        />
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
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            <FolderFooter
              loading={loadingMore}
              failed={loadMoreFailed}
              atEnd={nextCursor === null}
              onRetry={() => void loadMore()}
            />
          }
          renderItem={({ item }) => (
            <View className="flex-row items-center">
              <View className="flex-1">
                <ItemCard
                  state={cardState(item)}
                  title={displayTitle(item)}
                  domain={displayDomain(item)}
                  coverUrl={coverSource(item)}
                  summary={item.summary}
                  platform={item.platform}
                  savedAt={item.savedAt}
                  invalid={invalidIds.has(item.id)}
                  onPress={() =>
                    router.push({ pathname: "/item/[id]", params: { id: item.id } })
                  }
                />
              </View>
              <View className="ml-1">
                <IconButton
                  icon="remove-circle-outline"
                  label={t.folders.removeAction}
                  size={22}
                  onPress={() => confirmRemove(item)}
                />
              </View>
            </View>
          )}
        />
      )}
    </View>
  );
}

/** Same three states as the Feed footer, one row tall each. */
function FolderFooter({
  loading,
  failed,
  atEnd,
  onRetry,
}: {
  readonly loading: boolean;
  readonly failed: boolean;
  readonly atEnd: boolean;
  readonly onRetry: () => void;
}) {
  const colors = useColors();
  if (failed) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.feed.loadFailedRetry}
        onPress={onRetry}
        className="min-h-11 items-center justify-center active:opacity-70"
      >
        <Text className="text-meta text-danger">{t.feed.loadMoreFailed}</Text>
      </Pressable>
    );
  }
  if (loading) {
    return (
      <View
        style={{ height: 44 }}
        className="flex-row items-center justify-center"
        accessibilityState={{ busy: true }}
        accessibilityLabel={t.feed.loadingMore}
      >
        <ActivityIndicator size="small" color={colors.accent} />
      </View>
    );
  }
  if (atEnd) {
    return (
      <View style={{ height: 44 }} className="items-center justify-center">
        <Text className="text-meta text-ink-subtle">{t.feed.noMore}</Text>
      </View>
    );
  }
  return <View style={{ height: 44 }} />;
}
