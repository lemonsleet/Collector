import { buildSearchQuery, buildSnippet, type Item, type Snippet } from "@collector/core";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import * as Clipboard from "expo-clipboard";
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  FlatList,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { subscribeItemsChanged } from "../../src/data/changeBus";
import { addItemsToFolders, createFolder } from "../../src/data/folderRepo";
import {
  favoriteItem,
  listInvalidItemIds,
  search,
  type SearchResult,
  unfavoriteItem,
} from "../../src/data/itemRepo";
import { archiveItem, unarchiveItem } from "../../src/data/itemRepo";
import { listTagsForItems } from "../../src/data/tagRepo";
import { t } from "../../src/i18n/copy";
import { readFeedLayout, writeFeedLayout, type FeedLayout } from "../../src/platform/uiPrefs";
import { useFeedStore, type LoadMoreStatus } from "../../src/state/feedStore";
import { useFolderStore } from "../../src/state/folderStore";
import { useIsOffline } from "../../src/state/network";
import { usePlatformStore } from "../../src/state/platformStore";
import {
  EmptyState,
  ErrorState,
  Fab,
  Button,
  FolderNameDialog,
  FolderPicker,
  IconButton,
  ItemCard,
  ItemGridCard,
  OfflineBanner,
  QuickActionSheet,
  SearchBar,
  SearchInput,
  SkeletonCard,
  type EmptyAction,
  type QuickAction,
} from "../../src/ui/components";
import { folderNameErrorText } from "../../src/ui/folderMessages";
import {
  error as hapticError,
  selection as hapticSelection,
  success as hapticSuccess,
} from "../../src/ui/haptics";
import {
  cardState,
  coverSource,
  displayDomain,
  displayTitle,
  platformLabel,
} from "../../src/ui/itemView";
import { relativeTime } from "../../src/ui/format";
import { layout } from "../../src/ui/tokens";
import { useToast } from "../../src/ui/toast";
import { useColors } from "../../src/ui/useColors";
import { useKeyboardHeight } from "../../src/ui/useKeyboardHeight";

/** PRD §7.4 / SCREENS P3: 180 ms debounce, no spinner while a query runs. */
const SEARCH_DEBOUNCE_MS = 180;
const SEARCH_RESULT_LIMIT = 50;
const RECENT_LIMIT = 20;

export default function FeedScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const offline = useIsOffline();
  const { show } = useToast();
  const colors = useColors();
  // 0 when closed. See the add button below for why the bottom edge needs it.
  const keyboardHeight = useKeyboardHeight();

  const items = useFeedStore((state) => state.items);
  const status = useFeedStore((state) => state.status);
  const error = useFeedStore((state) => state.error);
  const counts = useFeedStore((state) => state.counts);
  const hasLoaded = useFeedStore((state) => state.hasLoaded);
  const load = useFeedStore((state) => state.load);
  // Platform view (ARCHITECTURE §3.1): one registry id or null for "all".
  const platform = useFeedStore((state) => state.platform);
  // User axis (PRODUCT-REVIEW §8): combines with platform via AND in SQL.
  const folderId = useFeedStore((state) => state.folderId);
  const setFolder = useFeedStore((state) => state.setFolder);
  const clearFilters = useFeedStore((state) => state.clearFilters);
  const visibleCount = useFeedStore((state) => state.visibleCount);
  const nextCursor = useFeedStore((state) => state.nextCursor);
  const loadMore = useFeedStore((state) => state.loadMore);
  const loadMoreStatus = useFeedStore((state) => state.loadMoreStatus);
  const invalidIds = useFeedStore((state) => state.invalidIds);
  const platformDefs = usePlatformStore((state) => state.defs);

  const folders = useFolderStore((state) => state.folders);
  const foldersLoaded = useFolderStore((state) => state.hasLoaded);
  const refreshFolders = useFolderStore((state) => state.refresh);
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);

  // Presentation only (REQUIREMENTS-V2 §6 决定 6): the same store slice feeds both
  // layouts, so switching never re-reads the feed and never loses the page the
  // user already scrolled to.
  const [feedLayout, setFeedLayout] = useState<FeedLayout>("list");
  useEffect(() => {
    let active = true;
    void (async () => {
      const stored = await readFeedLayout();
      if (active) {
        setFeedLayout(stored);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const toggleLayout = useCallback((): void => {
    hapticSelection();
    const next: FeedLayout = feedLayout === "list" ? "grid" : "list";
    // Optimistic: the repaint is the feedback, the write only has to survive a
    // restart. A rejected write keeps the old choice so the icon never lies.
    setFeedLayout(next);
    void writeFeedLayout(next).catch(() => {
      setFeedLayout(feedLayout);
    });
  }, [feedLayout]);

  // Batch selection (PRD P11, minimal slice): the acceptance flow adds many
  // items to a category at once; long-press starts it, the header "选择" button
  // is the discoverable entry.
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchPickerOpen, setBatchPickerOpen] = useState(false);

  // Quick-action sheet (卡片 ⋯). One item at a time, so the sheet is state on
  // the screen rather than a route: opening it must not unmount the list.
  const [menuFor, setMenuFor] = useState<Item | null>(null);
  const [menuPickerOpen, setMenuPickerOpen] = useState(false);
  /**
   * The item the category picker is filing.
   *
   * It cannot be read from `menuFor`: the sheet closes (clearing menuFor) BEFORE it
   * runs the row's action, so by the time the picker confirms there was nothing
   * left to move and "Move to category" silently did nothing. Holding the target in
   * its own state is what makes the write independent of the sheet's lifecycle.
   */
  const [moveTarget, setMoveTarget] = useState<Item | null>(null);

  // Tags per visible item, for the meta row's tag rail. One batched read per page
  // (listTagsForItems) instead of one query per card -- a page of 50 would
  // otherwise be 50 round trips on every scroll.
  const [tagsByItem, setTagsByItem] = useState<ReadonlyMap<string, readonly string[]>>(
    new Map<string, readonly string[]>(),
  );

  // P6 is behind the gear; the "配置 AI" affordance only appears when AI is
  // known to be unconfigured (null = still reading, so no flicker).

  const [jobsExpanded, setJobsExpanded] = useState(false);

  // P3 lives on this screen: entering search never pushes a route, so the Feed
  // list stays mounted underneath and its scroll offset is preserved for free.
  const [searchActive, setSearchActive] = useState(false);
  const [query, setQuery] = useState("");
  const [settledQuery, setSettledQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  // Query that produced the visible results (success only: highlight needle).
  const [resultsQuery, setResultsQuery] = useState("");
  // Query the repository last finished with, success or failure, so a failed
  // search does not leave the "waiting" skeleton up forever.
  const [searchSettledFor, setSearchSettledFor] = useState("");
  const [searchError, setSearchError] = useState<string | null>(null);
  /** Invalid marks for the current hit set; search reads its own rows, so it
   *  cannot reuse the Feed page's invalidIds (the hits may not be loaded). */
  const [searchInvalidIds, setSearchInvalidIds] = useState<ReadonlySet<string>>(new Set<string>());
  const [retryToken, setRetryToken] = useState(0);
  const [changeToken, setChangeToken] = useState(0);

  // Deep link `collector:///?q=字幕` opens the same-screen search prefilled.
  // Keeps P3 as a mode of Feed (no extra route) while making it testable and
  // shareable; the query param only seeds the box, the user can clear it.
  const params = useLocalSearchParams<{ q?: string }>();
  const seedQuery = typeof params.q === "string" ? params.q : "";
  useEffect(() => {
    if (!seedQuery) {
      return;
    }
    setSearchActive(true);
    setQuery(seedQuery);
    setSettledQuery(seedQuery);
  }, [seedQuery]);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * Load the tag rail for the items currently on screen.
   *
   * Keyed on the id list, so scrolling one more page reads only that page's tags;
   * an item that already has an entry is not re-read. Failures are swallowed on
   * purpose: a missing tag rail must never break the feed, and the next page
   * (or a change-bus event) retries it for free.
   */
  useEffect(() => {
    if (items.length === 0) {
      return;
    }
    let active = true;
    void (async () => {
      const missing = items.filter((item) => !tagsByItem.has(item.id)).map((item) => item.id);
      if (missing.length === 0) {
        return;
      }
      try {
        const grouped = await listTagsForItems(missing);
        if (!active) {
          return;
        }
        setTagsByItem((previous) => {
          const next = new Map(previous);
          for (const id of missing) {
            next.set(
              id,
              (grouped.get(id) ?? []).map((tag) => tag.name),
            );
          }
          return next;
        });
      } catch {
        // Leave the rail empty; the card is still usable.
      }
    })();
    return () => {
      active = false;
    };
  }, [items, tagsByItem]);

  /**
   * Toggle the star (schema v5).
   *
   * Optimistic is deliberately NOT used: the write is a local UPDATE (sub-ms) and
   * the change bus re-reads the list immediately, so a flicker of the wrong state
   * would cost more than the wait. Failures surface as a toast with retry.
   */
  const toggleFavorite = useCallback(
    async (item: Item): Promise<void> => {
      const starred = item.favoritedAt !== null;
      try {
        if (starred) {
          await unfavoriteItem(item.id);
        } else {
          await favoriteItem(item.id);
        }
        hapticSelection();
        await load({ silent: true });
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
    [load, show],
  );

  /**
   * Archive / unarchive from the feed, with the undo the delete flow already has
   * (owner, 2026-11-29: "归档功能也出一个可撤销的框").
   *
   * Archiving is reversible and loses nothing, so it is one tap plus a toast with
   * an undo action -- the same contract as the detail page, so the two entry
   * points cannot behave differently. The list refreshes either way: an archived
   * row leaves the feed, and the undo has to bring it back.
   */
  const toggleArchive = useCallback(
    async (item: Item): Promise<void> => {
      const wasArchived = item.archivedAt !== null;
      try {
        if (wasArchived) {
          await unarchiveItem(item.id);
        } else {
          await archiveItem(item.id);
        }
        hapticSuccess();
        await load({ silent: true });
        show({
          kind: wasArchived ? "saved" : "already",
          text: wasArchived ? t.item.unarchived : t.item.archived,
          actionLabel: t.item.undo,
          onAction: () => {
            void (async () => {
              if (wasArchived) {
                await archiveItem(item.id);
              } else {
                await unarchiveItem(item.id);
              }
              await load({ silent: true });
            })();
          },
        });
      } catch {
        hapticError();
        show({
          kind: "failed",
          text: t.item.archiveFailed,
          actionLabel: t.common.retry,
          onAction: () => void toggleArchive(item),
        });
      }
    },
    [load, show],
  );

  /**
   * One row of the quick-action sheet, resolved for the item under it.
   *
   * No delete row by design (owner decision 2026-11-28): deleting lives at the
   * bottom of the edit screen, one deliberate scroll away from a scrolling finger.
   */
  const menuActions = useCallback(
    (item: Item): QuickAction[] => {
      const archived = item.archivedAt !== null;
      const tags = tagsByItem.get(item.id) ?? [];
      return [
        {
          id: "favorite",
          label: item.favoritedAt !== null ? t.menu.unfavorite : t.menu.favorite,
          icon: item.favoritedAt !== null ? "star" : "star-outline",
          onPress: () => {
            void toggleFavorite(item);
          },
        },
        /*
         * ONE archive row, two-way.
         *
         * Before schema v5 this sheet had two rows for archiving: "收藏 / 取消收藏"
         * (which was really the archive axis back then) and "归档". Once the star
         * became its own column the first row kept its old label and its old write,
         * so the sheet offered 收藏 twice -- once as the star, once as the archive
         * toggle -- and neither label told the truth. Now the star is the row above
         * and this is the archive axis, labelled by what the tap will do.
         */
        {
          id: "archive",
          label: archived ? t.item.toolUnarchive : t.menu.archive,
          icon: archived ? "arrow-undo-outline" : "archive-outline",
          detail: archived ? t.item.archived : undefined,
          onPress: () => {
            void toggleArchive(item);
          },
        },
        {
          id: "tags",
          label: t.menu.editTags,
          icon: "pricetags-outline",
          detail: tags.length > 0 ? tags.join(" · ") : t.edit.noTags,
          onPress: () => setMenuPickerOpen(true),
        },
        {
          id: "move",
          label: t.menu.moveToCategory,
          icon: "folder-outline",
          onPress: () => {
            setMoveTarget(item);
            setMenuPickerOpen(true);
          },
        },
        {
          id: "copy",
          label: t.menu.copyLink,
          icon: "link-outline",
          onPress: () => {
            void (async () => {
              try {
                await Clipboard.setStringAsync(item.urlCanonical);
                show({ kind: "saved", text: t.menu.copied, durationMs: 2000 });
              } catch {
                show({ kind: "failed", text: t.menu.copyFailed });
              }
            })();
          },
        },
      ];
    },
    [load, show, tagsByItem],
  );

  /**
   * Re-read the feed whenever this screen is looked at.
   *
   * The change bus already reloads on a write, but it only helps if the write and
   * the subscriber are both alive at the same moment. A share that arrives while the
   * app is backgrounded, or while another route is on top, can therefore land in
   * SQLite with the Feed never re-reading it -- the reported symptom was "I shared
   * something and it is not in the list" (it was, the list was just stale).
   *
   * Two triggers, because they cover different gaps:
   *  - focus: coming back from a detail page, a category, or a tab switch;
   *  - AppState `active`: resuming from the background, which does NOT re-fire
   *    focus for the tab that was already selected.
   *
   * `silent` keeps the current rows on screen while the read runs, so this is a
   * refresh, never a flash of skeletons.
   */
  useFocusEffect(
    useCallback(() => {
      void refreshFolders();
      void load({ silent: true });
    }, [load, refreshFolders]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        void load({ silent: true });
      }
    });
    return () => subscription.remove();
  }, [load]);

  // A category deleted elsewhere must not leave the feed filtered by an id that
  // no longer has a chip; once the list is known, drop the stale filter.
  useEffect(() => {
    if (!foldersLoaded || folderId === null) {
      return;
    }
    if (!folders.some((folder) => folder.id === folderId)) {
      void setFolder(null);
    }
  }, [folderId, folders, foldersLoaded, setFolder]);

  const onCreateFolder = useCallback(
    async (name: string): Promise<string | null> => {
      try {
        await createFolder(name);
        hapticSuccess();
        void refreshFolders({ silent: true });
        return null;
      } catch (cause) {
        hapticError();
        return folderNameErrorText(cause);
      }
    },
    [refreshFolders],
  );

  const exitSelection = useCallback((): void => {
    setSelecting(false);
    setSelectedIds([]);
    setBatchPickerOpen(false);
  }, []);

  /**
   * Entry to batch selection.
   *
   * The cards no longer start it on long-press (owner, 2026-11-29: "去掉首页长按多选
   * 的功能"): a long press is also how a user pauses to read a card, and it began
   * a mode that repaints every row. Selection is entered explicitly, from the
   * header's select button.
   */
  const beginSelection = useCallback((): void => {
    hapticSelection();
    setSelecting(true);
    setSelectedIds([]);
  }, []);

  const toggleSelected = useCallback((id: string): void => {
    hapticSelection();
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  }, []);

  /**
   * One transaction for the whole batch: either every link lands or none does.
   * Ids are the exact selection, so a later filter change cannot widen the write.
   */
  const onConfirmBatch = useCallback(
    async (folderIds: string[]): Promise<boolean> => {
      if (selectedIds.length === 0) {
        return false;
      }
      if (folderIds.length === 0) {
        show({ kind: "already", text: t.selection.pickOne });
        return false;
      }
      try {
        await addItemsToFolders(folderIds, selectedIds);
        hapticSuccess();
        show({ kind: "saved", text: t.selection.added(selectedIds.length) });
        exitSelection();
        return true;
      } catch {
        hapticError();
        show({
          kind: "failed",
          text: t.folders.addFailed,
          actionLabel: t.common.retry,
          onAction: () => void onConfirmBatch(folderIds),
        });
        return false;
      }
    },
    [selectedIds, exitSelection, show],
  );

  const clearAllFilters = (): void => {
    exitSelection();
    void clearFilters();
  };

  /*
   * The card no longer carries a "配置 AI" link: the owner's spec for this card is
   * exactly two rows (title; source + date, then actions), and a third inline
   * action broke it. Auto-organize is a Settings switch, and the detail page states
   * why an item has no summary, so nothing is unreachable -- it is one tap deeper.
   */

  // Debounce keystrokes; the previous batch of results stays on screen until
  // the new one replaces it (no spinner, no empty flash).
  useEffect(() => {
    if (!searchActive) {
      return;
    }
    const handle = setTimeout(() => setSettledQuery(query), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [query, searchActive]);

  // Run the query through the repository. The length decision lives there, so
  // this screen never chooses between LIKE and full-text itself.
  useEffect(() => {
    if (!searchActive) {
      return;
    }
    if (buildSearchQuery(settledQuery) === null) {
      setResults([]);
      setResultsQuery("");
      setSearchSettledFor("");
      setSearchError(null);
      return;
    }

    let active = true;
    void (async () => {
      try {
        const hits = await search(settledQuery, SEARCH_RESULT_LIMIT);
        const invalid = await listInvalidItemIds(hits.map((hit) => hit.item.id));
        if (!active) {
          return;
        }
        setResults(hits);
        setSearchInvalidIds(invalid);
        setResultsQuery(settledQuery);
        setSearchSettledFor(settledQuery);
        setSearchError(null);
      } catch (cause) {
        if (!active) {
          return;
        }
        // Keep the previous result batch on screen, but mark this query as
        // finished so the UI shows the inline error instead of a skeleton.
        setSearchSettledFor(settledQuery);
        setSearchError(cause instanceof Error ? cause.message : String(cause));
      }
    })();

    return () => {
      active = false;
    };
  }, [settledQuery, searchActive, retryToken, changeToken]);

  // Notes edits and deletes arrive through the change bus; refresh the result
  // set so a deleted item stops matching immediately (PRD §7.5).
  useEffect(() => {
    if (!searchActive) {
      return;
    }
    return subscribeItemsChanged(() => setChangeToken((value) => value + 1));
  }, [searchActive]);

  // Android back leaves search mode once instead of leaving the app (SCREENS P3).
  // Registered only while this screen is focused: otherwise the handler would
  // also swallow Back on the detail screen pushed on top of it.
  useFocusEffect(
    useCallback(() => {
      if (!searchActive) {
        return undefined;
      }
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        setSearchActive(false);
        Keyboard.dismiss();
        return true;
      });
      return () => subscription.remove();
    }, [searchActive]),
  );

  // Back leaves batch selection first, matching search mode; without this the
  // hardware back button would leave the app from a half-finished selection.
  useFocusEffect(
    useCallback(() => {
      if (!selecting) {
        return undefined;
      }
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        exitSelection();
        return true;
      });
      return () => subscription.remove();
    }, [selecting, exitSelection]),
  );

  const typedRoute = buildSearchQuery(query);
  const settledRoute = buildSearchQuery(settledQuery);
  const resultsRoute = buildSearchQuery(resultsQuery);
  const highlightQuery = resultsRoute?.text ?? "";

  /**
   * "Reached the end" for the paged Feed. Only true once a real page read has
   * come back without a cursor: while the first screen is still loading,
   * nextCursor is null too, and claiming 没有更多了 then would be a lie.
   */
  const feedAtEnd = hasLoaded && status === "ready" && nextCursor === null;

  const recentItems = items.slice(0, RECENT_LIMIT);
  const showRecent = searchActive && settledRoute === null;
  const awaiting = searchActive && !showRecent && searchSettledFor !== settledQuery;
  const showGuidance =
    searchActive &&
    !showRecent &&
    !awaiting &&
    searchError === null &&
    results.length === 0 &&
    typedRoute !== null;

  const pendingCount = counts.pending;

  const exitSearch = (): void => {
    setSearchActive(false);
    Keyboard.dismiss();
  };

  const clearQuery = (): void => {
    setQuery("");
    setSettledQuery("");
  };

  const shortenQuery = (): void => {
    const route = typedRoute ?? settledRoute;
    if (route === null) {
      return;
    }
    const chars = Array.from(route.text);
    if (chars.length <= 1) {
      return;
    }
    const shorter = chars.slice(0, chars.length - 1).join("");
    setQuery(shorter);
    setSettledQuery(shorter);
  };

  const headerLines: string[] = [];
  if (searchActive) {
    if (showRecent) {
      headerLines.push(t.feed.searchRecent(RECENT_LIMIT));
    } else {
      if (typedRoute?.mode === "like" && !showGuidance) {
        headerLines.push(t.feed.shortQueryHint);
      }
      if (pendingCount > 0 && results.length > 0) {
        headerLines.push(t.feed.pendingLeft(pendingCount));
      }
    }
  }

  const guidanceTitle =
    typedRoute?.mode === "like"
      ? t.feed.shortQueryHint
      : t.feed.noResultsFor(shortQuery(typedRoute?.text ?? query));
  const guidanceDescription = pendingCount > 0 ? t.feed.pendingSearchHint(pendingCount) : undefined;
  const guidanceActions: EmptyAction[] = [];
  if (typedRoute !== null && Array.from(typedRoute.text).length > 1) {
    guidanceActions.push({
      label: t.feed.tryShorter,
      onPress: shortenQuery,
      variant: "primary",
    });
  }
  guidanceActions.push({
    label: t.feed.viewRecent(RECENT_LIMIT),
    onPress: clearQuery,
    variant: guidanceActions.length === 0 ? "primary" : "text",
  });

  const showSkeleton = status === "loading" || (!hasLoaded && items.length === 0);
  const showError = status === "error" && items.length === 0;
  const showEmpty = !showSkeleton && !showError && items.length === 0 && status === "ready";
  // A filtered view can be empty while the collection is not: that deserves a
  // way out (clear filters), not the first-run empty state.
  const filtersActive = platform !== null || folderId !== null;
  const showFilterEmpty = showEmpty && filtersActive && counts.total > 0;
  const activePlatformLabel = platform === null ? null : platformLabel(platform, platformDefs);
  const activeFolder = folderId === null ? null : (folders.find((f) => f.id === folderId) ?? null);
  const filterLabels =
    activePlatformLabel === null
      ? activeFolder === null
        ? []
        : [activeFolder.name]
      : activeFolder === null
        ? [activePlatformLabel]
        : [activePlatformLabel, activeFolder.name];
  const filterSummaryText =
    filterLabels.length === 0
      ? t.folders.summaryCount(visibleCount)
      : t.feed.filterSummary(filterLabels, visibleCount);
  // Chips appear with the collection and stay while a filter is active, so the
  // user can always undo the filter even if the view it produced is empty.

  const feedBody: ReactNode = showError ? (
    <ErrorState
      variant="full"
      title={t.errors.dbTitle}
      reason={t.errors.dbReason}
      detail={error ?? undefined}
      retry={{ label: t.common.retry, onPress: () => void load() }}
    />
  ) : showEmpty ? (
    showFilterEmpty ? (
      <EmptyState
        variant="feed"
        title={t.folders.filteredEmptyTitle}
        description={t.folders.filteredEmptyDescription(filterLabels)}
        actions={[
          {
            label: t.feed.clearFilters,
            onPress: clearAllFilters,
            variant: "primary",
          },
        ]}
      />
    ) : (
      <EmptyState
        variant="feed"
        title={t.feed.emptyTitle}
        description={t.feed.emptyDescription}
        // No inline "paste a link" action: the floating button is now always on
        // screen, and two identical buttons for one action is a choice, not a
        // convenience. The help line stays -- it teaches a different path.
        actions={[]}
        collapsible={{
          label: t.feed.shareHelpLabel,
          content: t.feed.shareHelpBody,
        }}
      />
    )
  ) : showSkeleton ? (
    <View
      style={{ paddingHorizontal: layout.pagePadding, paddingTop: 12, gap: 12 }}
      accessibilityState={{ busy: true }}
      accessibilityLabel={t.feed.loadingA11y}
    >
      <SkeletonCard variant="card" />
      <SkeletonCard variant="card" />
      <SkeletonCard variant="card" />
      <SkeletonCard variant="card" />
    </View>
  ) : feedLayout === "grid" ? (
    // Two-column cover grid (REQUIREMENTS-V2 §6 决定 6). Same FlatList props and
    // the same paging callbacks as the list, so the two layouts cannot drift in
    // behaviour; only the cell changes.
    <FlatList
      key="grid"
      data={items}
      numColumns={2}
      style={{ flex: 1 }}
      keyExtractor={(item) => item.id}
      contentContainerStyle={{
        paddingHorizontal: layout.pagePadding - 6,
        paddingTop: 12,
        paddingBottom: selecting ? insets.bottom + 96 : layout.listBottomPadding,
      }}
      columnWrapperStyle={{ paddingHorizontal: 0 }}
      ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
      keyboardShouldPersistTaps="handled"
      onEndReached={() => void loadMore()}
      onEndReachedThreshold={0.5}
      ListFooterComponent={
        <FeedFooter
          status={loadMoreStatus}
          atEnd={feedAtEnd}
          hasItems={items.length > 0}
          onRetry={() => void loadMore({ force: true })}
        />
      }
      renderItem={({ item }) => (
        <View style={{ flex: 1, paddingHorizontal: 6 }}>
          <ItemGridCard
            state={cardState(item)}
            title={displayTitle(item)}
            domain={displayDomain(item)}
            coverUrl={coverSource(item)}
            platform={item.platform}
            savedAt={item.savedAt}
            favorited={selecting ? undefined : item.favoritedAt !== null}
            invalid={invalidIds.has(item.id)}
            selected={selecting ? selectedIds.includes(item.id) : undefined}
            onToggleFavorite={selecting ? undefined : () => void toggleFavorite(item)}
            onMore={selecting ? undefined : () => setMenuFor(item)}
            onPress={() =>
              selecting
                ? toggleSelected(item.id)
                : router.push({ pathname: "/item/[id]", params: { id: item.id } })
            }
          />
        </View>
      )}
    />
  ) : (
    <FlatList
      key="list"
      data={items}
      style={{ flex: 1 }}
      keyExtractor={(item) => item.id}
      contentContainerStyle={{
        paddingHorizontal: layout.pagePadding,
        paddingTop: 12,
        paddingBottom: selecting ? insets.bottom + 96 : layout.listBottomPadding,
      }}
      ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
      keyboardShouldPersistTaps="handled"
      // Half a screen of lead time: the next page is usually in place before the
      // user sees the end of the current one, so scrolling does not stutter.
      onEndReached={() => void loadMore()}
      onEndReachedThreshold={0.5}
      ListFooterComponent={
        <FeedFooter
          status={loadMoreStatus}
          atEnd={feedAtEnd}
          hasItems={items.length > 0}
          onRetry={() => void loadMore({ force: true })}
        />
      }
      renderItem={({ item }) => {
        const checked = selectedIds.includes(item.id);
        return (
          <View className="flex-row items-center">
            {selecting ? (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
                accessibilityLabel={displayTitle(item)}
                onPress={() => toggleSelected(item.id)}
                className="mr-1 h-11 w-11 items-center justify-center active:opacity-70"
              >
                <Ionicons
                  name={checked ? "checkmark-circle" : "ellipse-outline"}
                  size={22}
                  color={checked ? colors.accent : colors.inkSubtle}
                />
              </Pressable>
            ) : null}
            <View className="flex-1">
              <ItemCard
                state={cardState(item)}
                title={displayTitle(item)}
                domain={displayDomain(item)}
                coverUrl={coverSource(item)}
                platform={item.platform}
                savedAt={item.savedAt}
                favorited={selecting ? undefined : item.favoritedAt !== null}
                invalid={invalidIds.has(item.id)}
                onToggleFavorite={selecting ? undefined : () => void toggleFavorite(item)}
                onMore={selecting ? undefined : () => setMenuFor(item)}
                onPress={() =>
                  selecting
                    ? toggleSelected(item.id)
                    : router.push({ pathname: "/item/[id]", params: { id: item.id } })
                }
              />
            </View>
          </View>
        );
      }}
    />
  );

  const resultCard = (result: SearchResult) => (
    <ItemCard
      state={cardState(result.item)}
      title={displayTitle(result.item)}
      domain={displayDomain(result.item)}
      coverUrl={coverSource(result.item)}
      snippet={result.matchedField === "title" ? null : snippetWindow(result, highlightQuery)}
      platform={result.item.platform}
      savedAt={result.item.savedAt}
      favorited={result.item.favoritedAt !== null}
      invalid={searchInvalidIds.has(result.item.id)}
      onToggleFavorite={() => void toggleFavorite(result.item)}
      onMore={() => setMenuFor(result.item)}
      onPress={() => router.push({ pathname: "/item/[id]", params: { id: result.item.id } })}
    />
  );

  let searchBody: ReactNode;
  if (showRecent) {
    searchBody =
      recentItems.length === 0 ? (
        <EmptyState
          variant="search"
          title={t.feed.emptyTitle}
          description={t.feed.emptyDescription}
          actions={[
            { label: t.fab.label, onPress: () => router.push("/save"), variant: "primary" },
          ]}
        />
      ) : (
        <FlatList
          data={recentItems}
          style={{ flex: 1 }}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{
            paddingHorizontal: layout.pagePadding,
            paddingTop: 12,
            paddingBottom: layout.listBottomPadding,
          }}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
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
              onMore={() => setMenuFor(item)}
              onPress={() => router.push({ pathname: "/item/[id]", params: { id: item.id } })}
            />
          )}
        />
      );
  } else if (awaiting && results.length === 0) {
    searchBody = (
      <View
        style={{ paddingHorizontal: layout.pagePadding, paddingTop: 12, gap: 12 }}
        accessibilityState={{ busy: true }}
        accessibilityLabel={t.feed.searching}
      >
        <SkeletonCard variant="card" />
        <SkeletonCard variant="card" />
        <SkeletonCard variant="card" />
      </View>
    );
  } else if (showGuidance) {
    searchBody = (
      <EmptyState
        variant="search"
        title={guidanceTitle}
        description={guidanceDescription}
        actions={guidanceActions}
      />
    );
  } else {
    searchBody = (
      <FlatList
        data={results}
        style={{ flex: 1 }}
        keyExtractor={(result) => result.item.id}
        contentContainerStyle={{
          paddingHorizontal: layout.pagePadding,
          paddingTop: 12,
          paddingBottom: layout.listBottomPadding,
        }}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        renderItem={({ item }) => resultCard(item)}
      />
    );
  }

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="flex-row items-center px-4" style={{ height: layout.headerHeight }}>
        {selecting ? (
          <>
            <Text
              className="flex-1 text-heading text-ink"
              accessibilityLiveRegion="polite"
              numberOfLines={1}
            >
              {t.selection.count(selectedIds.length)}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.selection.exit}
              onPress={exitSelection}
              className="ml-2 min-h-11 justify-center px-1 active:opacity-70"
            >
              <Text className="text-label text-accent">{t.selection.exit}</Text>
            </Pressable>
          </>
        ) : searchActive ? (
          <>
            <SearchInput
              value={query}
              onChangeText={setQuery}
              onSubmit={() => {
                setSettledQuery(query);
                Keyboard.dismiss();
              }}
              onClear={clearQuery}
              autoFocus
              className="flex-1"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.feed.cancelSearchA11y}
              onPress={exitSearch}
              className="ml-2 min-h-11 justify-center px-1 active:opacity-70"
            >
              <Text className="text-label text-accent">{t.common.cancel}</Text>
            </Pressable>
          </>
        ) : (
          <>
            {/*
              The top bar is one row: a search field that takes whatever width is
              left, then the layout switch. The page title is gone on purpose --
              the tab bar already says "Home", and a 22 pt "Saved" above a search
              field was two headers for one screen (v3 requirement).
            */}
            <View className="flex-1">
              <SearchBar value={query} onActivate={() => setSearchActive(true)} />
            </View>
            {/* Layout switch (REQUIREMENTS-V2 §6 decision 6). One icon that flips
                between the two modes; the label always names the mode the tap will
                produce, so a screen reader announces the action. */}
            <IconButton
              icon={feedLayout === "list" ? "grid-outline" : "list-outline"}
              label={feedLayout === "list" ? t.feed.switchToGrid : t.feed.switchToList}
              size={22}
              onPress={toggleLayout}
            />
            {items.length > 0 ? (
              <IconButton
                icon="checkmark-circle-outline"
                label={t.selection.enter}
                size={22}
                onPress={beginSelection}
              />
            ) : null}
          </>
        )}
      </View>

      {offline ? (
        <OfflineBanner
          variant="offline"
          text={
            counts.pending > 0 ? t.feed.offlinePending(counts.pending) : t.feed.offlineBrowsable
          }
        />
      ) : null}

      {counts.pending > 0 ? (
        <OfflineBanner
          variant="jobs"
          text={t.feed.jobsRunning(counts.pending)}
          expanded={jobsExpanded}
          onToggleExpand={() => setJobsExpanded((value) => !value)}
          jobLines={[t.feed.jobsPending(counts.pending), t.feed.jobsFailed(counts.failed)]}
        />
      ) : null}

      <View style={{ flex: 1 }}>
        {/*
          One quiet line instead of the old chip rows (direction B): the platform
          and category axes moved to their own tabs, so a filter is now something
          you arrive with from Categories or Tags -- not something to browse here.
          When one IS active it is stated in words with a way out; otherwise the
          line just says how much is saved and when the newest arrived.
        */}
        {!selecting && !searchActive ? (
          filtersActive ? (
            <View
              style={{ paddingHorizontal: layout.pagePadding, paddingBottom: 8 }}
              className="flex-row items-center"
            >
              <Text className="flex-1 text-meta text-ink-subtle" numberOfLines={1}>
                {filterSummaryText}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.feed.clearFilters}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                onPress={clearAllFilters}
                className="ml-2 min-h-8 justify-center active:opacity-70"
              >
                <Text className="text-label text-accent">{t.feed.clearFilters}</Text>
              </Pressable>
            </View>
          ) : items.length > 0 ? (
            /*
             * `visibleCount`, not `counts.total`: the latter counts every item on
             * the device regardless of the archive axis, so an all-archived
             * collection showed "3 saved" above an empty list. visibleCount is the
             * same filter the list runs, and the line is hidden entirely while the
             * list is empty -- the empty state already says what is going on.
             */
            <Text
              style={{ paddingHorizontal: layout.pagePadding, paddingBottom: 8 }}
              className="text-meta text-ink-subtle"
              numberOfLines={1}
            >
              {t.feed.countLine(visibleCount, relativeTime(items[0]?.savedAt ?? Date.now()))}
            </Text>
          ) : null
        ) : null}

        {feedBody}

        {searchActive ? (
          <View style={StyleSheet.absoluteFill} className="bg-canvas">
            {headerLines.length > 0 ? (
              <View
                style={{
                  paddingHorizontal: layout.pagePadding,
                  paddingTop: 8,
                  paddingBottom: 2,
                  gap: 2,
                }}
              >
                {headerLines.map((line) => (
                  <Text key={line} className="text-meta text-ink-subtle">
                    {line}
                  </Text>
                ))}
              </View>
            ) : null}

            {searchError !== null ? (
              <View style={{ paddingHorizontal: layout.pagePadding, paddingTop: 8 }}>
                <ErrorState
                  variant="inline"
                  title={t.feed.searchErrorTitle}
                  reason={t.feed.searchErrorReason}
                  retry={{
                    label: t.common.retry,
                    onPress: () => setRetryToken((value) => value + 1),
                  }}
                />
              </View>
            ) : null}

            <View style={{ flex: 1 }}>{searchBody}</View>
          </View>
        ) : null}
      </View>

      {/*
        The add button is on screen whenever the feed is (owner, 2026-11-29: it
        "disappears"). Three conditions used to unmount it, and two of them were
        wrong:

        - items.length > 0 removed it as soon as the collection was empty -- which
          is exactly when "add something" is the only useful action left. The empty
          state offers a button of its own, but that one scrolls away with the
          content; the floating one does not.
        - toastVisible flipped its bottom between 16 and 76, so it jumped 60pt up
          and back on every toast. The toast sits at insets.bottom + 84 and the
          button ends at insets.bottom + 72, so they never overlapped in the first
          place -- the shift was pure movement with nothing to avoid.
        - The software keyboard covered it. Edge-to-edge means the window no longer
          shrinks for the IME, so a bottom-pinned view stays put and ends up under
          the keys; it is lifted explicitly instead.

        Selection mode still hides it: the selection bar owns the bottom edge then.
      */}
      {!showError && !selecting ? (
        <Fab
          onPress={() => router.push("/save")}
          bottom={
            keyboardHeight > 0 ? keyboardHeight + 16 : insets.bottom + 16
          }
        />
      ) : null}

      {selecting ? (
        <View
          className="absolute left-0 right-0 flex-row items-center border-t border-line bg-surface px-4 pt-3"
          style={{ bottom: 0, paddingBottom: insets.bottom + 12 }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              items.length > 0 && items.every((item) => selectedIds.includes(item.id))
                ? t.selection.clearAll
                : t.selection.selectAll
            }
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={() => {
              hapticSelection();
              setSelectedIds(
                items.length > 0 && items.every((item) => selectedIds.includes(item.id))
                  ? []
                  : items.map((item) => item.id),
              );
            }}
            className="min-h-11 justify-center active:opacity-70"
          >
            <Text className="text-label text-accent">
              {items.length > 0 && items.every((item) => selectedIds.includes(item.id))
                ? t.selection.clearAll
                : t.selection.selectAll}
            </Text>
          </Pressable>
          <View className="flex-1" />
          <Button
            label={t.selection.addCount(selectedIds.length)}
            disabled={selectedIds.length === 0}
            onPress={() => setBatchPickerOpen(true)}
          />
        </View>
      ) : null}

      <QuickActionSheet
        visible={menuFor !== null}
        title={menuFor === null ? "" : displayTitle(menuFor)}
        subtitle={
          menuFor === null
            ? undefined
            : platformLabel(menuFor.platform, platformDefs) + " · " + relativeTime(menuFor.savedAt)
        }
        actions={menuFor === null ? [] : menuActions(menuFor)}
        onClose={() => setMenuFor(null)}
      />

      <FolderPicker
        visible={menuPickerOpen}
        initialSelectedIds={[]}
        hint={t.folders.addHint}
        confirmLabel={t.menu.done}
        onClose={() => {
          setMenuPickerOpen(false);
          setMoveTarget(null);
        }}
        onConfirm={async (folderIds) => {
          // Resolves the promise so the picker only closes on a real write: a
          // rejected insert must leave the sheet open with the selection intact.
          if (moveTarget === null || folderIds.length === 0) {
            setMenuPickerOpen(false);
            setMoveTarget(null);
            return true;
          }
          try {
            const added = await addItemsToFolders(folderIds, [moveTarget.id]);
            hapticSuccess();
            await load({ silent: true });
            show({ kind: "saved", text: t.menu.moved(added), durationMs: 2500 });
            setMenuPickerOpen(false);
            setMoveTarget(null);
            return true;
          } catch {
            hapticError();
            show({ kind: "failed", text: t.menu.moveFailed });
            return false;
          }
        }}
      />

      <FolderNameDialog
        visible={folderDialogOpen}
        title={t.folders.createTitle}
        submitLabel={t.folders.createSubmit}
        onClose={() => setFolderDialogOpen(false)}
        onSubmit={onCreateFolder}
      />

      <FolderPicker
        visible={batchPickerOpen}
        initialSelectedIds={[]}
        hint={t.folders.addHint}
        confirmLabel={t.selection.addAction}
        onClose={() => setBatchPickerOpen(false)}
        onConfirm={onConfirmBatch}
      />
    </View>
  );
}

/**
 * Turn the repository's plain window into highlight parts. The window is already
 * radius-limited, so re-splitting with its own length cannot clip it again.
 */
function snippetWindow(result: SearchResult, query: string): Snippet | null {
  if (query.length === 0 || result.snippet.length === 0) {
    return null;
  }
  return buildSnippet(result.snippet, query, result.snippet.length);
}

/**
 * Bottom of the paged Feed: one small line, never a full-screen skeleton.
 *
 * The three states are mutually exclusive and each one is one row tall, so the
 * list below keeps its scroll position while a page loads (a skeleton here would
 * push the cards up and down on every page).
 */
function FeedFooter({
  status,
  atEnd,
  hasItems,
  onRetry,
}: {
  readonly status: LoadMoreStatus;
  readonly atEnd: boolean;
  readonly hasItems: boolean;
  readonly onRetry: () => void;
}) {
  const colors = useColors();
  if (!hasItems) {
    return null;
  }
  if (status === "error") {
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
  if (status === "loading") {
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
  // Space held for the next page's spinner: reserving it keeps the last card
  // from jumping when onEndReached fires.
  return <View style={{ height: 44 }} />;
}

/**
 * Keep the empty-state title short (PRD §7.7.1: title <= 14 characters). The
 * surrounding quotes are locale-specific, so they live in t.feed.noResultsFor.
 */
function shortQuery(text: string): string {
  const chars = Array.from(text);
  return chars.length <= 7 ? text : chars.slice(0, 7).join("") + "…";
}
