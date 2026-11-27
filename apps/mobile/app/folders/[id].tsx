import type { Item } from "@collector/core";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, FlatList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { subscribeItemsChanged } from "../../src/data/changeBus";
import {
  getFolder,
  listItemsInFolder,
  removeItemFromFolder,
  type FolderSummary,
} from "../../src/data/folderRepo";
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

/** One page is enough for a personal library (<=1000 items, PRD §3.1). */
const PAGE_SIZE = 200;

/**
 * One category's items (PRD P9). Removing a row only deletes the folder_items
 * link, never the item, so the collection count is unchanged by this screen.
 */
export default function FolderDetailScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? (params.id[0] ?? "") : (params.id ?? "");
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { show } = useToast();

  const [folder, setFolder] = useState<FolderSummary | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    try {
      const [nextFolder, nextItems] = await Promise.all([
        getFolder(id),
        listItemsInFolder(id, PAGE_SIZE),
      ]);
      setFolder(nextFolder);
      setItems(nextItems);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }, [id]);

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
      router.replace("/folders");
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
          retry={{ label: "返回", onPress: goBack }}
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
