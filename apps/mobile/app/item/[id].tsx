import type { Item } from "@collector/core";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as Clipboard from "expo-clipboard";
import * as Linking from "expo-linking";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { subscribeItemsChanged } from "../../src/data/changeBus";
import { listFoldersForItem, type FolderSummary } from "../../src/data/folderRepo";
import {
  archiveItem,
  favoriteItem,
  getById,
  getEnrichError,
  isItemInvalid,
  unarchiveItem,
  unfavoriteItem,
} from "../../src/data/itemRepo";
import { listTagsForItem, type TagSummary } from "../../src/data/tagRepo";
import { t } from "../../src/i18n/copy";
import { useAiConfigStore } from "../../src/state/aiStore";
import { useFeedStore } from "../../src/state/feedStore";
import { useIsOffline } from "../../src/state/network";
import {
  ConfidenceBadge,
  ErrorState,
  InvalidBadge,
  OfflineBanner,
  PlatformChip,
  PulsingDots,
  QuickActionSheet,
  RemoteImage,
  SectionHeader,
  SkeletonCard,
  type IoniconName,
} from "../../src/ui/components";
import { formatDuration, relativeTime } from "../../src/ui/format";
import { error as hapticError, success as hapticSuccess } from "../../src/ui/haptics";
import {
  cardState,
  coverSource,
  displayTitle,
  isLocalOnlyPlatform,
  platformLabel,
} from "../../src/ui/itemView";
import { hitSlop, iconSize, layout } from "../../src/ui/tokens";
import { usePlatformStore } from "../../src/state/platformStore";
import { useToast } from "../../src/ui/toast";
import { useColors } from "../../src/ui/useColors";
/**
 * P4 item detail, reading mode (REQUIREMENTS-V2 section 2.3).
 *
 * This screen is read-only: notes, the category picker and the delete action all
 * moved to the edit route (app/item/[id]/edit.tsx), which is where every write
 * now happens. What is left is the content plus one fixed bottom bar, so the
 * most frequent actions never require scrolling to the end of a long summary.
 */
export default function ItemDetailScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? (params.id[0] ?? "") : (params.id ?? "");
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const offline = useIsOffline();
  const { show } = useToast();
  const defs = usePlatformStore((store) => store.defs);
  const setTag = useFeedStore((state) => state.setTag);

  const seed = useFeedStore((state) => state.items.find((candidate) => candidate.id === id));
  const pendingCount = useFeedStore((state) => state.counts.pending);
  const aiConfigured = useAiConfigStore((state) => state.configured);

  const [item, setItem] = useState<Item | null>(seed ?? null);
  const [loading, setLoading] = useState(seed === undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [enrichError, setEnrichError] = useState<string | null>(null);
  /** item_source_meta says the source is gone; the page still opens. */
  const [invalid, setInvalid] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [itemFolders, setItemFolders] = useState<FolderSummary[]>([]);
  const [itemTags, setItemTags] = useState<TagSummary[]>([]);
  const [busy, setBusy] = useState(false);
  /** Quick-action sheet; same component the feed cards open. */
  const [menuOpen, setMenuOpen] = useState(false);

  const goBack = useCallback((): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  }, [router]);

  /**
   * Back to the feed, whatever is under this screen.
   *
   * Used after a write that removes the item from where the user came from:
   * archiving takes it out of the collection, deleting takes it out of existence.
   * Staying on the page would leave them looking at a record that is no longer in
   * any list they can reach (owner, 2026-11-29: "在内容详情页归档或者删除内容后，
   * 需要返回到首页"). dismissTo rather than replace: the detail page and the edit
   * page both have to come off the stack, and replacing only swaps the top one.
   */
  const goHome = useCallback((): void => {
    router.dismissTo("/");
  }, [router]);

  useEffect(() => {
    let active = true;
    setLoading(true);

    const load = async (): Promise<void> => {
      try {
        const next = await getById(id);
        if (!active) {
          return;
        }
        setItem(next);
        setLoadError(null);
        if (next !== null) {
          setEnrichError(await getEnrichError(id));
          setInvalid(await isItemInvalid(id));
        }
      } catch (cause) {
        if (active) {
          setLoadError(cause instanceof Error ? cause.message : String(cause));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void load();

    const unsubscribe = subscribeItemsChanged(() => {
      void (async () => {
        try {
          const next = await getById(id);
          if (!active) {
            return;
          }
          setItem(next);
          if (next !== null) {
            setEnrichError(await getEnrichError(id));
            setInvalid(await isItemInvalid(id));
          }
        } catch {
          // Keep the last rendered item; the next change event retries the read.
        }
      })();
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [id]);

  // Membership lives on folder_items / item_tags, not on the item row, so it is
  // read separately and refreshed on focus: an edit on the edit route must be
  // visible the moment the user comes back here.
  const loadRelations = useCallback(async (): Promise<void> => {
    try {
      const [folders, tags] = await Promise.all([listFoldersForItem(id), listTagsForItem(id)]);
      setItemFolders(folders);
      setItemTags(tags);
    } catch {
      // Keep the last known relations; the next successful read repairs them.
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void loadRelations();
    }, [loadRelations]),
  );

  const onCopyLink = useCallback(async (): Promise<void> => {
    if (item === null) {
      return;
    }
    await Clipboard.setStringAsync(item.urlCanonical);
    show({ kind: "saved", text: t.item.linkCopied, durationMs: 3000 });
  }, [item, show]);

  const onOpenOriginal = useCallback(async (): Promise<void> => {
    if (item === null || offline) {
      return;
    }
    try {
      await Linking.openURL(item.urlCanonical);
    } catch {
      show({ kind: "failed", text: t.item.openFailed });
    }
  }, [item, offline, show]);

  /**
   * Original-page entry for a source-marked-invalid item.
   *
   * The hint is a toast, not a dialog: it must not become a gate. The user
   * collected this on purpose and the page may still answer (Bilibili sometimes
   * flags a favorite that is merely private), so the open still happens.
   */
  const onOpenOriginalPressed = useCallback((): void => {
    if (invalid) {
      show({ kind: "already", text: t.common.invalidOpenToast, durationMs: 2500 });
    }
    void onOpenOriginal();
  }, [invalid, onOpenOriginal, show]);

  /**
   * Re-read this row after a write on this screen.
   *
   * The change bus only fires on mutations the repositories report, and an undo
   * runs from a toast callback rather than a render, so the screen has to ask for
   * the new value itself. Cheap: one row by primary key.
   */
  const reloadItem = useCallback(async (): Promise<void> => {
    try {
      const next = await getById(id);
      if (next !== null) {
        setItem(next);
      }
    } catch {
      // Keep the last rendered item; the change bus will retry on the next write.
    }
  }, [id]);

  /**
   * Archive toggle from the reading bar.
   *
   * Archiving is reversible and loses nothing, so it is one tap plus a toast with
   * an undo action; the item leaves the feed immediately and the toast is the
   * only confirmation needed.
   */
  /**
   * The 收藏 / 取消收藏 control and the 归档 control are the two ends of ONE
   * axis: v3 stores a single `archived_at`, and 收藏 is simply "archived_at IS
   * NULL" (REQUIREMENTS-V2 section 6.1 -- both system categories are views, not
   * rows). They are therefore rendered as the requirement lists them, but the
   * writes are shaped so they can never contradict each other: the 收藏 control
   * is the two-way toggle, and 归档 is the one-way shortcut, disabled once the
   * item is already archived.
   */
  const onArchive = useCallback(async (): Promise<void> => {
    if (item === null || busy || item.archivedAt !== null) {
      return;
    }
    setBusy(true);
    try {
      await archiveItem(item.id);
      hapticSuccess();
      // The write changes archived_at, and this screen renders the archive control
      // from that column -- without the re-read the toolbar still offered
      // 取消归档 after the toast's undo had already put the item back (BUG-024).
      // Leaving for the feed, so no re-read of this screen is needed -- the toast
      // outlives the navigation and its undo still writes by id.
      show({
        kind: "already",
        text: t.item.archived,
        actionLabel: t.item.undo,
        onAction: () => {
          void unarchiveItem(item.id);
        },
      });
      goHome();
    } catch {
      hapticError();
      show({
        kind: "failed",
        text: t.item.archiveFailed,
        actionLabel: t.common.retry,
        onAction: () => void onArchive(),
      });
    } finally {
      setBusy(false);
    }
  }, [busy, goHome, item, show]);

  /**
   * The star (schema v5), which is NOT archiving.
   *
   * These were the same write until 2026-11-29: the toolbar's 收藏 button called
   * archiveItem(), so tapping it on a freshly shared item made the item leave the
   * feed -- which reads exactly like "the shared content disappeared". They are two
   * different decisions (is it in my collection / did I pick it out) on two columns.
   */
  const onToggleFavorite = useCallback(async (): Promise<void> => {
    if (item === null || busy) {
      return;
    }
    const starred = item.favoritedAt !== null;
    setBusy(true);
    try {
      if (starred) {
        await unfavoriteItem(item.id);
      } else {
        await favoriteItem(item.id);
      }
      hapticSuccess();
      const next = await getById(item.id);
      if (next !== null) {
        setItem(next);
      }
      show({
        kind: starred ? "already" : "saved",
        text: starred ? t.menu.unfavoriteDone : t.menu.favoriteDone,
        durationMs: 1800,
      });
    } catch {
      hapticError();
      show({
        kind: "failed",
        text: starred ? t.menu.unfavoriteFailed : t.menu.favoriteFailed,
        actionLabel: t.common.retry,
        onAction: () => void onToggleFavorite(),
      });
    } finally {
      setBusy(false);
    }
  }, [busy, item, show]);

  const onToggleArchive = useCallback(async (): Promise<void> => {
    if (item === null || busy) {
      return;
    }
    const wasArchived = item.archivedAt !== null;
    setBusy(true);
    try {
      if (wasArchived) {
        await unarchiveItem(item.id);
      } else {
        await archiveItem(item.id);
      }
      hapticSuccess();
      show({
        kind: wasArchived ? "saved" : "already",
        text: wasArchived ? t.item.unarchived : t.item.archived,
        actionLabel: t.item.undo,
        onAction: () => {
          void (wasArchived ? archiveItem(item.id) : unarchiveItem(item.id));
        },
      });
      // Archiving from here means "I am done with this", and the page the user
      // came from no longer lists it -- go back to the feed instead of leaving
      // them on a record they can no longer reach. Unarchiving stays put: the item
      // just came back, and the screen still describes it correctly.
      if (!wasArchived) {
        goHome();
      } else {
        await reloadItem();
      }
    } catch {
      hapticError();
      show({
        kind: "failed",
        text: t.item.archiveFailed,
        actionLabel: t.common.retry,
        onAction: () => void onToggleArchive(),
      });
    } finally {
      setBusy(false);
    }
  }, [busy, goHome, item, reloadItem, show]);

  /**
   * Back floats over the cover (direction B), but ⋯ does not.
   *
   * ⋯ used to sit in the opposite corner, which meant the two secondary actions
   * lived in different places depending on which one you wanted. It now sits in
   * the bottom toolbar with every other action, and this corner keeps only the
   * one control that must be reachable while scrolling.
   *
   * The disc is not decoration: white glyphs on a bright photograph are
   * invisible, and this app has plenty of bright covers (a desk, a pizza, a white
   * studio shot).
   */
  const header = (
    <View
      className="absolute left-0 right-0 z-10 flex-row items-center px-4"
      style={{ top: 8 }}
      pointerEvents="box-none"
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.common.back}
        hitSlop={hitSlop}
        onPress={goBack}
        style={{ backgroundColor: "rgba(0,0,0,0.38)" }}
        className="h-9 w-9 items-center justify-center rounded-full"
      >
        <Ionicons name="chevron-back" size={iconSize.lg} color="#FFFFFF" />
      </Pressable>
    </View>
  );

  const banner = offline ? (
    <OfflineBanner
      variant="offline"
      text={pendingCount > 0 ? t.item.offlinePending(pendingCount) : t.item.offlineDetailBanner}
    />
  ) : null;

  /**
   * The status bar is a reserved strip, not part of the page.
   *
   * The cover used to bleed all the way to y=0, so scrolling a long summary ran
   * the text underneath the clock and the battery icon -- unreadable, and it made
   * the page look like it was sliding out of the phone. Direction B's own spec says
   * the cover tops out at the LOWER EDGE of the status bar (direction.md, "详情页
   * 封面顶到状态栏下沿"), so this restores what was drawn rather than inventing a
   * new layout: a spacer the colour of the canvas, and a content frame below it
   * that clips.
   */
  const statusBarSpacer = <View style={{ height: insets.top }} />;

  if (loading && item === null) {
    return (
      <View className="flex-1 bg-canvas">
        {statusBarSpacer}
        <View className="flex-1">
          {header}
          {banner}
          <ScrollView contentContainerStyle={{ paddingHorizontal: layout.pagePadding }}>
            <SkeletonCard variant="detail" />
          </ScrollView>
        </View>
      </View>
    );
  }

  if (item === null) {
    return (
      <View className="flex-1 bg-canvas">
        {statusBarSpacer}
        <View className="flex-1">
          {header}
          {banner}
          <ErrorState
            variant="full"
            title={loadError === null ? t.item.notFoundTitle : t.errors.dbTitle}
            reason={loadError === null ? t.item.notFoundReason : t.errors.dbReason}
            detail={loadError ?? undefined}
            retry={{ label: t.common.back, onPress: goBack }}
          />
        </View>
      </View>
    );
  }

  const state = cardState(item);
  const summary = item.summary?.trim() ?? "";
  const body = item.bodyText?.trim() ?? "";
  const isImage = item.platform === "image";
  const isLowConfidence = state === "summary_low";
  const cover = coverSource(item);
  const contentWidth = width - layout.pagePadding * 2;
  const coverHeight = isImage
    ? Math.min(360, Math.round(contentWidth * 0.75))
    : Math.round((contentWidth * 9) / 16);
  const duration = formatDuration(item.durationSec);
  const openLabel = originalLabel(item.platform);
  const youtubeGone =
    item.platform === "youtube" && enrichError !== null && enrichError.startsWith("not_found");
  const canCopyLink = item.platform !== "note" && item.platform !== "image";
  const archived = item.archivedAt !== null;
  const favorited = item.favoritedAt !== null;

  return (
    <View className="flex-1 bg-canvas">
      {statusBarSpacer}
      {/* Everything below the status bar, including the floating back button,
          which must travel with the content frame rather than the screen. */}
      <View className="flex-1">
        {header}
        {banner}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: layout.pagePadding,
            /*
             * A cover is what the floating Back button sits on. Without one (a
             * link with no og:image, a plain note) the button would land on the
             * title, so the content starts below it instead.
             */
            paddingTop: cover === null ? 52 : 0,
            // Clear the fixed toolbar plus the safe area.
            paddingBottom: 24 + insets.bottom + 76,
          }}
        >
        {cover !== null ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.item.viewCoverA11y}
            onPress={() => setViewerOpen(true)}
            className="mt-2 active:opacity-70"
          >
            <RemoteImage
              uri={cover}
              style={{ width: contentWidth, height: coverHeight }}
              resizeMode={isImage ? "contain" : "cover"}
              className="rounded-lg bg-sunken"
            />
          </Pressable>
        ) : null}

        <Text className="mt-4 text-title text-ink" numberOfLines={3} selectable>
          {displayTitle(item)}
        </Text>

        <View className="mt-2 flex-row flex-wrap items-center">
          {item.authorName !== null && item.authorName.length > 0 ? (
            <>
              <Text className="text-meta text-ink-muted">{item.authorName}</Text>
              <MetaDot />
            </>
          ) : null}
          <PlatformChip platform={item.platform} />
          <MetaDot />
          <Text className="text-meta text-ink-subtle">{relativeTime(item.savedAt)}</Text>
          {duration !== null ? (
            <>
              <MetaDot />
              <Text className="text-meta text-ink-subtle">{duration}</Text>
            </>
          ) : null}
        </View>

        {isLowConfidence || invalid ? (
          <View className="mt-2 flex-row items-center">
            {invalid ? <InvalidBadge size="md" /> : null}
            {isLowConfidence ? (
              <View className={invalid ? "ml-2" : ""}>
                <ConfidenceBadge size="md" />
              </View>
            ) : null}
          </View>
        ) : null}

        <View className="mt-6">
          <SectionHeader
            title={
              summary.length > 0
                ? t.item.summarySection
                : body.length > 0
                  ? t.item.descriptionSection
                  : t.item.stateUnorganized
            }
          />
          {summary.length > 0 ? (
            <Text
              className="text-body text-ink"
              numberOfLines={summaryExpanded ? undefined : 6}
              selectable
            >
              {summary}
            </Text>
          ) : item.status === "pending_enrich" ? (
            <View className="flex-row items-center">
              <Text className="text-body text-ink-muted">{t.item.summaryPending}</Text>
              <PulsingDots />
            </View>
          ) : body.length > 0 ? (
            <Text
              className="text-body text-ink-muted"
              numberOfLines={item.platform === "note" ? undefined : summaryExpanded ? undefined : 6}
              selectable
            >
              {body}
            </Text>
          ) : aiConfigured === false ? (
            <>
              <Text className="text-body text-ink-muted">{t.item.summaryConfigureAi}</Text>
              <Text className="mt-1 text-meta text-ink-subtle">{t.item.summaryNotReady}</Text>
            </>
          ) : (
            <>
              <Text className="text-body text-ink-muted">{t.item.summaryEmpty}</Text>
              <Text className="mt-1 text-meta text-ink-subtle">
                {item.status === "failed" ? t.item.summaryFailedHint : t.item.summaryNotReady}
              </Text>
            </>
          )}
          {item.platform !== "note" &&
          (summary.length > 100 || (summary.length === 0 && body.length > 100)) ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={() => setSummaryExpanded((value) => !value)}
              className="mt-2 self-start active:opacity-70"
            >
              <Text className="text-label text-accent">
                {summaryExpanded ? t.item.collapse : t.item.expand}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {item.notes !== null && item.notes.trim().length > 0 ? (
          <View className="mt-6">
            <SectionHeader title={t.item.notesSection} />
            <Text className="text-body text-ink-muted" selectable>
              {item.notes}
            </Text>
          </View>
        ) : null}

        {itemFolders.length > 0 ? (
          <View className="mt-6">
            <SectionHeader title={t.folders.title} />
            <View className="flex-row flex-wrap" style={{ gap: 8 }}>
              {itemFolders.map((folder) => (
                <View key={folder.id} className="rounded-full bg-sunken px-3 py-1">
                  <Text className="text-caption text-ink-muted" numberOfLines={1}>
                    {folder.name}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {itemTags.length > 0 ? (
          <View className="mt-6">
            <SectionHeader title={t.tags.title} />
            <View className="flex-row flex-wrap" style={{ gap: 8 }}>
              {itemTags.map((tag) => (
                <Pressable
                  key={tag.id}
                  accessibilityRole="button"
                  accessibilityLabel={tag.name}
                  onPress={() => {
                    // A tag opens as a filtered Home feed, not a tag page: the tag
                    // route was removed and the feed renders the same list.
                    void setTag(tag.id);
                    router.navigate("/");
                  }}
                  className="rounded-full bg-sunken px-3 py-1 active:opacity-70"
                >
                  <Text className="text-caption text-ink-muted" numberOfLines={1}>
                    {tag.name}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {openLabel !== null ? (
          <View className="mt-6">
            {youtubeGone ? (
              <Text className="mb-2 text-meta text-ink-muted">{t.item.youtubeGoneHint}</Text>
            ) : invalid ? (
              <Text className="mb-2 text-meta text-ink-muted">{t.common.invalidOpenHint}</Text>
            ) : null}
            {youtubeGone ? (
              <Text className="mt-2 text-meta text-ink-subtle" selectable>
                {item.urlCanonical}
              </Text>
            ) : null}
            {offline ? (
              <Text className="mt-2 text-meta text-ink-subtle">{t.item.offlineOpenHint}</Text>
            ) : null}
          </View>
        ) : null}
        </ScrollView>

        {/* Fixed bottom toolbar (REQUIREMENTS-V2 section 2.2): open original /
            copy link / save-or-unsave / archive / edit / more. Delete is
            deliberately absent -- it lives at the bottom of the edit route, where
            a mis-tap cannot reach it while reading.

            ⋯ lives here rather than floating over the cover: it opens the same
            quick actions the feed card's ⋯ opens, so it belongs with the other
            actions, not in a corner of the artwork where it competes with Back.

            The first two slots are conditional (a local note has no original page
            and no link to copy), so the bar holds three to six slots; each one is
            flex-1 and at least 48 pt tall, which keeps the touch target legal at
            the narrowest width. */}
        <View
          className="absolute bottom-0 left-0 right-0 flex-row items-stretch border-t border-line bg-surface px-1 pt-2"
          style={{ paddingBottom: insets.bottom + 8 }}
        >
          {openLabel !== null ? (
            <ToolButton
              icon="open-outline"
              label={t.item.toolOpen}
              disabled={offline}
              onPress={onOpenOriginalPressed}
            />
          ) : null}
          {canCopyLink ? (
            <ToolButton
              icon="copy-outline"
              label={t.item.toolCopy}
              onPress={() => void onCopyLink()}
            />
          ) : null}
          {/* 收藏 is the star (schema v5) and does NOT archive: the label names what
              the tap will DO, so a starred item offers 取消收藏. */}
          <ToolButton
            icon={favorited ? "star" : "star-outline"}
            label={favorited ? t.menu.unfavorite : t.menu.favorite}
            disabled={busy}
            onPress={() => void onToggleFavorite()}
          />
          {/* Archive is a two-way control here, like the star above it. It used to
              be one-way and disabled once archived, which left an archived item
              with no way back on this screen -- the label and the sheet row both
              claimed 归档 while doing nothing at all. */}
          <ToolButton
            icon={archived ? "arrow-undo-outline" : "archive-outline"}
            label={archived ? t.item.toolUnarchive : t.item.toolArchive}
            disabled={busy}
            onPress={() => void onToggleArchive()}
          />
          <ToolButton
            icon="create-outline"
            label={t.item.toolEdit}
            onPress={() => router.push({ pathname: "/item/[id]/edit", params: { id: item.id } })}
          />
          <ToolButton
            icon="ellipsis-horizontal"
            label={t.menu.title}
            onPress={() => setMenuOpen(true)}
          />
        </View>
      </View>

      <QuickActionSheet
        visible={menuOpen}
        title={displayTitle(item)}
        subtitle={
          platformLabel(item.platform, defs) +
          (duration === null ? "" : " · " + duration) +
          " · " +
          relativeTime(item.savedAt)
        }
        actions={[
          {
            id: "favorite",
            label: favorited ? t.menu.unfavorite : t.menu.favorite,
            icon: favorited ? "star" : "star-outline",
            onPress: () => void onToggleFavorite(),
          },
          {
            id: "archive",
            label: archived ? t.item.toolUnarchive : t.menu.archive,
            icon: archived ? "arrow-undo-outline" : "archive-outline",
            detail: archived ? t.item.archived : undefined,
            onPress: () => void onToggleArchive(),
          },
          {
            id: "edit-tags",
            label: t.menu.editTags,
            icon: "pricetags-outline",
            onPress: () => router.push({ pathname: "/item/[id]/edit", params: { id: item.id } }),
          },
          {
            id: "move",
            label: t.menu.moveToCategory,
            icon: "folder-outline",
            onPress: () => router.push({ pathname: "/item/[id]/edit", params: { id: item.id } }),
          },
          {
            id: "copy",
            label: t.menu.copyLink,
            icon: "link-outline",
            onPress: () => void onCopyLink(),
          },
        ]}
        onClose={() => setMenuOpen(false)}
      />

      <Modal
        visible={viewerOpen}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setViewerOpen(false)}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.item.closeCoverA11y}
          onPress={() => setViewerOpen(false)}
          className="flex-1 items-center justify-center bg-overlay"
        >
          {cover !== null ? (
            <RemoteImage
              uri={cover}
              style={{ width: width, height: Math.round((width * 3) / 4) }}
              resizeMode="contain"
            />
          ) : null}
        </Pressable>
      </Modal>
    </View>
  );
}

function MetaDot() {
  return <Text className="mx-2 text-meta text-ink-subtle">·</Text>;
}

/**
 * CTA wording for the original page. Local records have no original (PRD section
 * 6.4 P4); known remote platforms keep their tuned wording and anything added
 * later gets the generic fallback instead of losing the action.
 */
const ORIGINAL_LABELS: Readonly<Record<string, string>> = {
  bilibili: t.item.openOnBilibili,
  youtube: t.item.openOnYoutube,
  web: t.item.openWeb,
};

function originalLabel(platform: Item["platform"]): string | null {
  if (isLocalOnlyPlatform(platform)) {
    return null;
  }
  return ORIGINAL_LABELS[platform] ?? t.item.openOriginal;
}

/**
 * One toolbar slot: icon above a 12 pt caption.
 *
 * The bar has at most four slots plus the safe area, so each one is roughly a
 * quarter of the screen width; the label is what keeps it readable in grayscale
 * (SPEC section 2.3-1), and the 44 pt minimum touch target is the whole slot,
 * not the icon.
 */
function ToolButton({
  icon,
  label,
  onPress,
  disabled = false,
}: {
  readonly icon: IoniconName;
  readonly label: string;
  readonly onPress: () => void;
  readonly disabled?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{ minHeight: 48 }}
      className="flex-1 items-center justify-center py-1 active:opacity-70"
    >
      <Ionicons name={icon} size={22} color={disabled ? colors.inkDisabled : colors.ink} />
      <Text
        className="mt-1 text-caption text-ink-subtle"
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}
      >
        {label}
      </Text>
    </Pressable>
  );
}
