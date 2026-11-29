import type { Item } from "@collector/core";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { subscribeItemsChanged } from "../src/data/changeBus";
import {
  addItemsToFolder,
  deleteFolder,
  getFolder,
  listFolderTree,
  listItemsInFolderPage,
  moveFolder,
  renameFolder,
  setFolderIcon,
  type FolderTreeNode,
} from "../src/data/folderRepo";
import {
  favoriteItem,
  listFeedPage,
  listInvalidItemIds,
  unfavoriteItem,
} from "../src/data/itemRepo";
import {
  addTagToItems,
  deleteTag,
  getTag,
  listItemsByTagPage,
  renameTag,
} from "../src/data/tagRepo";
import { t } from "../src/i18n/copy";
import { useFeedStore } from "../src/state/feedStore";
import {
  ActionSheet,
  EmptyState,
  ErrorState,
  Fab,
  FolderNameDialog,
  IconButton,
  IconPickerSheet,
  ItemCard,
  ItemMultiPicker,
  MoveFolderDialog,
  SkeletonCard,
} from "../src/ui/components";
import { folderNameErrorText, tagNameErrorText } from "../src/ui/folderMessages";
import { relativeTime } from "../src/ui/format";
import {
  error as hapticError,
  selection,
  success as hapticSuccess,
  warning as hapticWarning,
} from "../src/ui/haptics";
import { cardState, coverSource, displayDomain, displayTitle } from "../src/ui/itemView";
import { hitSlop, layout } from "../src/ui/tokens";
import { useToast } from "../src/ui/toast";

/** Same page size as the Feed, so every list in the app scrolls identically. */
const PAGE_SIZE = 50;

/**
 * The one list screen behind four entry points: a category, a tag, Saved and
 * Archived.
 *
 * Why one screen instead of four: they are the same list over the same rows with a
 * different WHERE clause, and the app already had four near-copies of it (the feed,
 * the old archive page, the old folder page, the old tag page) drifting apart. The
 * route param picks the loader; everything else -- paging, the card, the star, the
 * empty and error states -- is shared.
 *
 * This is also the answer to "tapping a category should open it, not jump back to
 * the feed and filter it": browsing a category is a place you go, with its own
 * title and its own back button, and the feed keeps its own state.
 */
type BrowseKind = "folder" | "tag" | "saved" | "archived";

export default function BrowseScreen() {
  const params = useLocalSearchParams<{
    kind?: string | string[];
    id?: string | string[];
    name?: string | string[];
  }>();
  const kindParam = Array.isArray(params.kind) ? (params.kind[0] ?? "") : (params.kind ?? "");
  const id = Array.isArray(params.id) ? (params.id[0] ?? "") : (params.id ?? "");
  const nameParam = Array.isArray(params.name) ? (params.name[0] ?? "") : (params.name ?? "");

  const kind: BrowseKind =
    kindParam === "tag" || kindParam === "saved" || kindParam === "archived"
      ? kindParam
      : "folder";

  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { show } = useToast();
  const loadFeed = useFeedStore((state) => state.load);

  const [title, setTitle] = useState(nameParam);
  const [items, setItems] = useState<Item[]>([]);
  const [invalidIds, setInvalidIds] = useState<ReadonlySet<string>>(new Set<string>());
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  /**
   * Derived, not state: the saved <-> archived flip is gone from every entry point
   * (a category and a tag now list both archive states at once), so nothing can
   * change this after mount.
   */
  const archived = kind === "archived";

  /**
   * One page of the current view.
   *
   * `archived` is read from state, not from `kind`: Saved and Archived are the same
   * query with one flag flipped, and the screen can flip it (the header action), so
   * the flag has to be able to change without re-mounting the route.
   */
  const loader = useCallback(
    async (cursor: string | null) => {
      if (kind === "folder") {
        // A category shows everything filed in it, archived or not (owner,
        // 2026-11-29): filing something here and then archiving it used to make
        // the category look empty, which reads as data loss.
        return listItemsInFolderPage(id, {
          limit: PAGE_SIZE,
          cursor,
          anyArchiveState: true,
        });
      }
      if (kind === "tag") {
        // A tag now behaves exactly like a category (owner, 2026-11-29): it lists
        // everything carrying it, archived or not. That is also what makes the
        // count on the tags page agree with the list behind it (BUG-029).
        return listItemsByTagPage(id, {
          limit: PAGE_SIZE,
          cursor,
          anyArchiveState: true,
        });
      }
      if (kind === "saved") {
        // 收藏 is the star set, not "everything not archived" (owner, 2026-11-29:
        // "收藏的内容也可以归档，归档不会影响收藏状态"). anyArchiveState keeps an
        // archived item visible here; without it the star would silently drop off
        // the moment the user archived the item it was on.
        return listFeedPage({
          limit: PAGE_SIZE,
          cursor,
          filter: { favorited: true, anyArchiveState: true },
        });
      }
      return listFeedPage({ limit: PAGE_SIZE, cursor, filter: { archived } });
    },
    [archived, id, kind],
  );

  const load = useCallback(async (): Promise<void> => {
    try {
      const [page, resolvedName] = await Promise.all([
        loader(null),
        (async (): Promise<string> => {
          if (kind === "saved") {
            return t.categories.saved;
          }
          if (kind === "archived") {
            return t.categories.archived;
          }
          if (kind === "tag") {
            const tag = await getTag(id);
            return tag?.name ?? nameParam;
          }
          const folder = await getFolder(id);
          return folder?.name ?? nameParam;
        })(),
      ]);
      const invalid = await listInvalidItemIds(page.items.map((item) => item.id));
      setTitle(resolvedName);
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
  }, [id, kind, loader, nameParam]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load();
    }, [load]),
  );

  useEffect(() => subscribeItemsChanged(() => void load()), [load]);

  const loadMore = useCallback(async (): Promise<void> => {
    if (nextCursor === null || loadingMore) {
      return;
    }
    setLoadingMore(true);
    setLoadMoreFailed(false);
    try {
      const page = await loader(nextCursor);
      const invalid = await listInvalidItemIds(page.items.map((item) => item.id));
      setItems((previous) => {
        const seen = new Set(previous.map((item) => item.id));
        return [...previous, ...page.items.filter((item) => !seen.has(item.id))];
      });
      setInvalidIds((previous) => {
        const merged = new Set(previous);
        for (const id of invalid) {
          merged.add(id);
        }
        return merged;
      });
      setNextCursor(page.nextCursor);
    } catch {
      setLoadMoreFailed(true);
    } finally {
      setLoadingMore(false);
    }
  }, [loader, loadingMore, nextCursor]);

  const goBack = (): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/categories");
    }
  };

  const toggleFavorite = useCallback(
    async (item: Item): Promise<void> => {
      const starred = item.favoritedAt !== null;
      try {
        if (starred) {
          await unfavoriteItem(item.id);
        } else {
          await favoriteItem(item.id);
        }
        selection();
        await load();
        // The feed shows the same rows; keep its copy honest too.
        void loadFeed({ silent: true });
      } catch {
        hapticError();
        show({
          kind: "failed",
          text: starred ? t.menu.unfavoriteFailed : t.menu.favoriteFailed,
          actionLabel: t.common.retry,
          onAction: () => void toggleFavorite(item),
        });
      }
    },
    [load, loadFeed, show],
  );

  /**
   * "Add from all items" (owner, 2026-11-29): inside one category, the header's
   * action files existing rows into it. Only categories get it -- Saved and
   * Archived are not places you file things into, and a tag's membership is
   * edited on the item itself.
   */
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerItems, setPickerItems] = useState<Item[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);

  const loadCandidates = useCallback(async (): Promise<void> => {
    setPickerLoading(true);
    setPickerError(null);
    try {
      // Everything the user can see, newest first: archived rows are not
      // candidates because filing one into a category would not make it
      // visible there anyway (the list hides archived rows by default).
      const page = await listFeedPage({ limit: PAGE_SIZE, filter: { archived: false } });
      setPickerItems([...page.items]);
    } catch (cause) {
      setPickerError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPickerLoading(false);
    }
  }, []);

  const openPicker = useCallback((): void => {
    setPickerOpen(true);
    void loadCandidates();
  }, [loadCandidates]);

  /**
   * A tag page files rows into the tag, exactly as a category page does (owner,
   * 2026-11-29: "标签详情页的功能按照分类详情页来"). The two differ only in which
   * link table the write lands in.
   */
  const onConfirmTagPicker = useCallback(
    async (itemIds: string[]): Promise<boolean> => {
      if (itemIds.length === 0) {
        show({ kind: "already", text: t.browse.pickOne });
        return false;
      }
      try {
        await addTagToItems(id, itemIds);
        selection();
        show({ kind: "saved", text: t.browse.addFromAllDone(itemIds.length) });
        setPickerOpen(false);
        await load();
        return true;
      } catch {
        hapticError();
        show({
          kind: "failed",
          text: t.browse.addFromAllFailed,
          actionLabel: t.common.retry,
          onAction: () => void onConfirmTagPicker(itemIds),
        });
        return false;
      }
    },
    [id, load, show],
  );

  const onConfirmPicker = useCallback(
    async (itemIds: string[]): Promise<boolean> => {
      if (itemIds.length === 0) {
        show({ kind: "already", text: t.browse.pickOne });
        return false;
      }
      try {
        await addItemsToFolder(id, itemIds);
        selection();
        show({ kind: "saved", text: t.browse.addFromAllDone(itemIds.length) });
        setPickerOpen(false);
        await load();
        return true;
      } catch {
        hapticError();
        show({
          kind: "failed",
          text: t.browse.addFromAllFailed,
          actionLabel: t.common.retry,
          onAction: () => void onConfirmPicker(itemIds),
        });
        return false;
      }
    },
    [id, load, show],
  );

  /**
   * The category's own "more" sheet.
   *
   * A category's list page is where a user notices a category is wrong (empty,
   * misfiled, badly named), so the same four actions the Categories tab offers on
   * the row are offered here -- without a trip back to the tree just to rename
   * what you are looking at.
   */
  const [actionsOpen, setActionsOpen] = useState(false);
  const [node, setNode] = useState<FolderTreeNode | null>(null);
  const [tree, setTree] = useState<readonly FolderTreeNode[]>([]);
  const [renaming, setRenaming] = useState(false);
  const [moving, setMoving] = useState<FolderTreeNode | null>(null);
  const [iconOpen, setIconOpen] = useState(false);

  const loadNode = useCallback(async (): Promise<void> => {
    if (kind !== "folder") {
      return;
    }
    try {
      const [nextTree, next] = await Promise.all([listFolderTree(), getFolder(id)]);
      setTree(nextTree);
      if (next !== null) {
        setNode({
          ...next,
          totalItemCount: 0,
          children: [],
          depth: 0,
        });
      }
    } catch {
      // Keep the last known node; the sheet stays usable with stale data.
    }
  }, [id, kind]);

  useFocusEffect(
    useCallback(() => {
      void loadNode();
    }, [loadNode]),
  );

  const onRename = useCallback(
    async (name: string): Promise<string | null> => {
      try {
        await renameFolder(id, name);
        selection();
        setTitle(name);
        show({ kind: "saved", text: t.categories.renamed, durationMs: 3000 });
        return null;
      } catch (cause) {
        hapticError();
        return folderNameErrorText(cause);
      }
    },
    [id, show],
  );

  const runDelete = useCallback(async (): Promise<void> => {
    try {
      if (kind === "tag") {
        await deleteTag(id);
      } else {
        await deleteFolder(id);
      }
      hapticWarning();
      // Whatever this page described is gone, so it has nothing left to show.
      goBack();
      show({
        kind: "deleted",
        text: kind === "tag" ? t.tags.deleted : t.categories.deleted,
      });
    } catch {
      hapticError();
      show({
        kind: "failed",
        text: kind === "tag" ? t.tags.deleteFailed : t.categories.deleteFailed,
        actionLabel: t.common.retry,
        onAction: () => void runDelete(),
      });
    }
  }, [goBack, id, kind, show]);

  const confirmDelete = useCallback((): void => {
    if (kind === "tag") {
      Alert.alert(t.tags.deleteTitle, t.tags.deleteBody(title, items.length), [
        { text: t.common.cancel, style: "cancel" },
        { text: t.tags.deleteAction, style: "destructive", onPress: () => void runDelete() },
      ]);
      return;
    }
    Alert.alert(t.categories.deleteTitle, t.categories.deleteBody(title, items.length), [
      { text: t.common.cancel, style: "cancel" },
      { text: t.categories.deleteAction, style: "destructive", onPress: () => void runDelete() },
    ]);
  }, [items.length, kind, runDelete, title]);

  const onRenameTag = useCallback(
    async (name: string): Promise<string | null> => {
      try {
        await renameTag(id, name);
        selection();
        setTitle(name);
        show({ kind: "saved", text: t.tags.renamed, durationMs: 3000 });
        return null;
      } catch (cause) {
        hapticError();
        return tagNameErrorText(cause);
      }
    },
    [id, show],
  );

  const runMove = useCallback(
    async (parentId: string | null): Promise<void> => {
      try {
        await moveFolder(id, parentId);
        hapticSuccess();
        show({ kind: "saved", text: t.categories.moved, durationMs: 3000 });
      } catch {
        hapticError();
        show({
          kind: "failed",
          text: t.categories.moveFailed,
          actionLabel: t.common.retry,
          onAction: () => void runMove(parentId),
        });
      }
    },
    [id, show],
  );

  const header = (
    <View className="bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="flex-row items-center px-2" style={{ height: layout.headerHeight }}>
        <IconButton icon="chevron-back" label={t.common.back} onPress={goBack} />
        <Text className="flex-1 text-heading text-ink" numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
        {/* Owner, 2026-11-29: the saved <-> archived flip is gone from every entry
            point. A category now lists everything filed in it regardless of archive
            state, so there is nothing left to flip to; Saved and Archived are
            reached from Categories, each as its own page. */}

        {/*
          A category's "more" is the same sheet the Categories tab opens on its
          row menu (owner, 2026-11-29: "分类详情页右上角加一个更多按钮，点击后同分类
          列表的更多按钮"). Same actions, same order, one implementation.
        */}
        {kind === "folder" || kind === "tag" ? (
          <IconButton
            icon="ellipsis-horizontal"
            label={
              kind === "folder"
                ? t.categories.rowActionsA11y(title)
                : t.tags.rowActionsA11y(title)
            }
            size={22}
            onPress={() => setActionsOpen(true)}
          />
        ) : null}
      </View>
    </View>
  );

  const emptyText = useMemo(() => {
    if (archived) {
      return {
        title: t.archive.emptyTitle,
        description: t.archive.emptyDescription,
      };
    }
    if (kind === "tag") {
      return {
        title: t.tags.emptyItemsTitle,
        description: t.tags.emptyItemsDescription,
      };
    }
    if (kind === "folder") {
      return {
        title: t.folders.emptyTitle,
        description: t.folders.emptyDescription,
      };
    }
    return { title: t.feed.emptyTitle, description: t.feed.emptyDescription };
  }, [archived, kind]);

  const body = error !== null ? (
    <ErrorState
      variant="full"
      title={t.errors.dbTitle}
      reason={t.errors.dbReason}
      detail={error}
      retry={{ label: t.common.retry, onPress: () => void load() }}
    />
  ) : loading && items.length === 0 ? (
    <View style={{ paddingHorizontal: layout.pagePadding, paddingTop: 12, gap: 12 }}>
      <SkeletonCard variant="card" />
      <SkeletonCard variant="card" />
    </View>
  ) : items.length === 0 ? (
    <EmptyState
      variant="feed"
      title={emptyText.title}
      description={emptyText.description}
      actions={[]}
    />
  ) : (
    <FlatList
      data={items}
      style={{ flex: 1 }}
      keyExtractor={(item) => item.id}
      contentContainerStyle={{
        paddingHorizontal: layout.pagePadding,
        paddingTop: 8,
        paddingBottom: insets.bottom + 24,
      }}
      ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
      onEndReached={() => void loadMore()}
      onEndReachedThreshold={0.5}
      ListFooterComponent={
        <View className="items-center py-4">
          {loadMoreFailed ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.feed.loadMoreFailed}
              hitSlop={hitSlop}
              onPress={() => void loadMore()}
            >
              <Text className="text-meta text-accent">{t.feed.loadMoreFailed}</Text>
            </Pressable>
          ) : nextCursor !== null ? (
            <Text className="text-meta text-ink-subtle">{t.feed.loadingMore}</Text>
          ) : (
            <Text className="text-meta text-ink-subtle">{t.feed.noMore}</Text>
          )}
        </View>
      }
      renderItem={({ item }) => (
        <ItemCard
          state={cardState(item)}
          title={displayTitle(item)}
          domain={displayDomain(item)}
          coverUrl={coverSource(item)}
          platform={item.platform}
          savedAt={item.savedAt}
          favorited={item.favoritedAt !== null}
          invalid={invalidIds.has(item.id)}
          onToggleFavorite={() => void toggleFavorite(item)}
          onPress={() => router.push({ pathname: "/item/[id]", params: { id: item.id } })}
        />
      )}
    />
  );

  return (
    <View className="flex-1 bg-canvas">
      {header}
      <Text
        style={{ paddingHorizontal: layout.pagePadding, paddingBottom: 4 }}
        className="text-meta text-ink-subtle"
      >
        {t.browse.count(items.length)}
        {items.length > 0 ? " · " + relativeTime(items[0]?.savedAt ?? Date.now()) : ""}
      </Text>
      <View style={{ flex: 1 }}>{body}</View>
      {/*
        Owner, 2026-11-29: "新增按钮需要固定定位". The add action was a header
        icon here while Categories and Tags put theirs in a floating button at the
        bottom right -- the same action, two different places. It is a Fab now, so
        the thumb reaches it and every list page agrees.
      */}
      {kind === "folder" || kind === "tag" ? (
        <Fab onPress={openPicker} bottom={insets.bottom + 16} label={t.browse.addFromAll} />
      ) : null}
      {kind === "folder" || kind === "tag" ? (
        <ItemMultiPicker
          visible={pickerOpen}
          items={pickerItems}
          loading={pickerLoading}
          error={pickerError}
          existingIds={items.map((item) => item.id)}
          onClose={() => setPickerOpen(false)}
          onRetry={() => void loadCandidates()}
          onConfirm={kind === "tag" ? onConfirmTagPicker : onConfirmPicker}
        />
      ) : null}

      {/*
        A category's sheet is the one the Categories tab shows on its row: rename,
        change icon, move, delete. A tag's sheet is the same sheet minus the two
        that need folder structure (a tag has no parent, no children and no icon
        column), because a tag page now offers a "more" too (owner, 2026-11-29:
        "标签详情页的功能按照分类详情页来").
      */}
      <ActionSheet
        visible={actionsOpen}
        title={title}
        onClose={() => setActionsOpen(false)}
        actions={
          kind === "tag"
            ? [
                {
                  label: t.tags.renameTitle,
                  onPress: () => setRenaming(true),
                },
                {
                  label: t.tags.deleteAction,
                  destructive: true,
                  onPress: () => confirmDelete(),
                },
              ]
            : [
                {
                  label: t.categories.renameAction,
                  onPress: () => setRenaming(true),
                },
                {
                  label: t.categories.changeIconAction,
                  onPress: () => setIconOpen(true),
                },
                {
                  label: t.categories.moveAction,
                  onPress: () => setMoving(node),
                },
                {
                  label: t.categories.deleteAction,
                  destructive: true,
                  onPress: () => confirmDelete(),
                },
              ]
        }
      />

      <FolderNameDialog
        visible={renaming}
        title={kind === "tag" ? t.tags.renameTitle : t.categories.renameTitle}
        initialName={title}
        submitLabel={t.folders.renameSubmit}
        onClose={() => setRenaming(false)}
        onSubmit={async (name) => {
          const error = kind === "tag" ? await onRenameTag(name) : await onRename(name);
          if (error === null) {
            setRenaming(false);
          }
          return error;
        }}
      />

      {kind === "folder" ? (
        <IconPickerSheet
          visible={iconOpen}
          title={title}
          selected={node?.icon ?? null}
          onClose={() => setIconOpen(false)}
          onSelect={(glyph) => {
            setIconOpen(false);
            void (async () => {
              try {
                await setFolderIcon(id, glyph);
                hapticSuccess();
              } catch {
                hapticError();
                show({
                  kind: "failed",
                  text: t.categories.iconSaveFailed,
                  actionLabel: t.common.retry,
                  onAction: () => setIconOpen(true),
                });
              }
            })();
          }}
        />
      ) : null}

      {kind === "folder" ? (
        <MoveFolderDialog
          node={moving}
          tree={tree}
          onClose={() => setMoving(null)}
          onConfirm={(parentId) => {
            setMoving(null);
            void runMove(parentId);
          }}
        />
      ) : null}
    </View>
  );
}
