import type { Item } from "@collector/core";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as Clipboard from "expo-clipboard";
import * as Linking from "expo-linking";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Image, Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { subscribeItemsChanged } from "../../src/data/changeBus";
import {
  addItemsToFolders,
  listFoldersForItem,
  removeItemFromFolder,
  type FolderSummary,
} from "../../src/data/folderRepo";
import {
  getById,
  getEnrichError,
  isItemInvalid,
  restore,
  softDelete,
  updateNotes,
} from "../../src/data/itemRepo";
import { retryEnrich } from "../../src/data/ingest";
import { t } from "../../src/i18n/copy";
import { useAiConfigStore } from "../../src/state/aiStore";
import { useFeedStore } from "../../src/state/feedStore";
import { useIsOffline } from "../../src/state/network";
import {
  Button,
  ConfidenceBadge,
  ErrorState,
  FolderPicker,
  IconButton,
  InvalidBadge,
  OfflineBanner,
  PlatformChip,
  PulsingDots,
  SectionHeader,
  SettingsRow,
  SkeletonCard,
  TextField,
  type IoniconName,
} from "../../src/ui/components";
import { formatDuration, relativeTime } from "../../src/ui/format";
import { error, success, tap, warning } from "../../src/ui/haptics";
import {
  cardState,
  coverSource,
  displayTitle,
  isLocalOnlyPlatform,
} from "../../src/ui/itemView";
import { layout } from "../../src/ui/tokens";
import { useToast } from "../../src/ui/toast";
import { useColors } from "../../src/ui/useColors";

type SaveStatus = "idle" | "saving" | "saved" | "error";

export default function ItemDetailScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? (params.id[0] ?? "") : (params.id ?? "");
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const offline = useIsOffline();
  const { show } = useToast();
  const colors = useColors();

  const seed = useFeedStore((state) => state.items.find((candidate) => candidate.id === id));
  const pendingCount = useFeedStore((state) => state.counts.pending);
  const aiConfigured = useAiConfigStore((state) => state.configured);

  const [item, setItem] = useState<Item | null>(seed ?? null);
  const [loading, setLoading] = useState(seed === undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [enrichError, setEnrichError] = useState<string | null>(null);
  /** item_source_meta says the source is gone; the page still opens. */
  const [invalid, setInvalid] = useState(false);
  const [notes, setNotes] = useState(seed?.notes ?? "");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [retrying, setRetrying] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [itemFolders, setItemFolders] = useState<FolderSummary[]>([]);
  const [folderPickerOpen, setFolderPickerOpen] = useState(false);

  const notesRef = useRef(notes);
  notesRef.current = notes;
  const goBack = useCallback((): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  }, [router]);
  const notesDirty = useRef(false);
  /** One error buzz per failed notes autosave, not one per keystroke burst. */
  const notesErrorNotified = useRef(false);
  const deletingRef = useRef(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
          if (!notesDirty.current) {
            setNotes(next.notes ?? "");
          }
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
          if (deletingRef.current) {
            return;
          }
          const next = await getById(id);
          if (!active) {
            return;
          }
          setItem(next);
          if (next !== null && !notesDirty.current) {
            setNotes(next.notes ?? "");
          }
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

  // Membership lives on folder_items, not on the item, so it is read separately
  // and refreshed on focus (a rename/delete on the manage page changes the names
  // shown here without touching this item).
  const loadItemFolders = useCallback(async (): Promise<void> => {
    try {
      const next = await listFoldersForItem(id);
      setItemFolders(next);
    } catch {
      // Keep the last known membership; the picker still opens with an empty
      // selection and the next successful read repairs it.
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void loadItemFolders();
    }, [loadItemFolders]),
  );

  const onSaveFolders = useCallback(
    async (folderIds: string[]): Promise<boolean> => {
      if (item === null) {
        return false;
      }
      const before = new Set(itemFolders.map((folder) => folder.id));
      const after = new Set(folderIds);
      const toAdd = folderIds.filter((folderId) => !before.has(folderId));
      const toRemove = itemFolders
        .filter((folder) => !after.has(folder.id))
        .map((folder) => folder.id);
      try {
        if (toAdd.length > 0) {
          await addItemsToFolders(toAdd, [item.id]);
        }
        for (const folderId of toRemove) {
          await removeItemFromFolder(folderId, item.id);
        }
        success();
        await loadItemFolders();
        show({
          kind: folderIds.length === 0 ? "already" : "saved",
          text: folderIds.length === 0 ? t.folders.removed : t.folders.added(folderIds.length),
        });
        return true;
      } catch {
        error();
        show({
          kind: "failed",
          text: t.folders.addFailed,
          actionLabel: t.common.retry,
          onAction: () => void onSaveFolders(folderIds),
        });
        return false;
      }
    },
    [item, itemFolders, loadItemFolders, show],
  );

  const persistNotes = useCallback(
    async (value: string): Promise<void> => {
      if (id.length === 0) {
        return;
      }
      setSaveStatus("saving");
      try {
        await updateNotes(id, value);
        // A newer keystroke may have arrived while this write was in flight; only
        // the write that matches the current text may clear the dirty flag.
        if (value === notesRef.current) {
          notesDirty.current = false;
          notesErrorNotified.current = false;
          setSaveStatus("saved");
          if (savedTimerRef.current !== null) {
            clearTimeout(savedTimerRef.current);
          }
          savedTimerRef.current = setTimeout(() => setSaveStatus("idle"), 1500);
        }
      } catch {
        if (!notesErrorNotified.current) {
          notesErrorNotified.current = true;
          error();
        }
        setSaveStatus("error");
      }
    },
    [id],
  );

  const onChangeNotes = (value: string): void => {
    setNotes(value);
    notesDirty.current = true;
    setSaveStatus("idle");
    if (debounceRef.current !== null) {
      clearTimeout(debounceRef.current);
    }
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      void persistNotes(value);
    }, 400);
  };

  const onBlurNotes = (): void => {
    if (debounceRef.current !== null) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (notesDirty.current) {
      void persistNotes(notesRef.current);
    }
  };

  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        clearTimeout(debounceRef.current);
      }
      if (savedTimerRef.current !== null) {
        clearTimeout(savedTimerRef.current);
      }
      if (notesDirty.current && id.length > 0) {
        void updateNotes(id, notesRef.current);
      }
    };
  }, [id]);

  const onDelete = useCallback(async (): Promise<void> => {
    if (item === null) {
      return;
    }
    try {
      deletingRef.current = true;
      await softDelete(item.id);
      warning();
      show({
        kind: "deleted",
        text: t.item.deleted,
        actionLabel: t.item.undo,
        onAction: () => {
          tap();
          void restore(item.id);
        },
      });
      goBack();
    } catch {
      deletingRef.current = false;
      error();
      show({
        kind: "failed",
        text: t.item.deleteFailed,
        actionLabel: t.common.retry,
        onAction: () => {
          void onDelete();
        },
      });
    }
  }, [goBack, item, show]);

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

  const onRetry = useCallback(async (): Promise<void> => {
    if (item === null) {
      return;
    }
    setRetrying(true);
    try {
      await retryEnrich(item.id);
      const next = await getById(item.id);
      setItem(next);
      setEnrichError(await getEnrichError(item.id));
    } catch {
      error();
      show({
        kind: "failed",
        text: t.item.enrichFailed,
        actionLabel: t.common.retry,
        onAction: () => void onRetry(),
      });
    } finally {
      setRetrying(false);
    }
  }, [item, show]);

  const header = (
    <View className="bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-2">
        <IconButton icon="chevron-back" label={t.common.back} onPress={goBack} />
      </View>
    </View>
  );

  const banner = offline ? (
    <OfflineBanner
      variant="offline"
      text={
        pendingCount > 0
          ? t.item.offlinePending(pendingCount)
          : t.item.offlineDetailBanner
      }
    />
  ) : null;

  if (loading && item === null) {
    return (
      <View className="flex-1 bg-canvas">
        {header}
        {banner}
        <ScrollView contentContainerStyle={{ paddingHorizontal: layout.pagePadding }}>
          <SkeletonCard variant="detail" />
        </ScrollView>
      </View>
    );
  }

  if (item === null) {
    return (
      <View className="flex-1 bg-canvas">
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

  return (
    <View className="flex-1 bg-canvas">
      {header}
      {banner}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: layout.pagePadding,
          paddingBottom: 32 + insets.bottom,
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {cover !== null ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.item.viewCoverA11y}
            onPress={() => setViewerOpen(true)}
            className="mt-2 active:opacity-70"
          >
            <Image
              source={{ uri: cover }}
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

        {isImage ? (
          <NotesBlock
            notes={notes}
            onChangeNotes={onChangeNotes}
            onBlurNotes={onBlurNotes}
            saveStatus={saveStatus}
            onRetrySave={() => void persistNotes(notesRef.current)}
          />
        ) : (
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
                numberOfLines={
                  item.platform === "note" ? undefined : summaryExpanded ? undefined : 6
                }
                selectable
              >
                {body}
              </Text>
            ) : aiConfigured === false ? (
              <>
                <Text className="text-body text-ink-muted">{t.item.summaryConfigureAi}</Text>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  onPress={() => router.push("/settings/ai")}
                  className="mt-1 self-start active:opacity-70"
                >
                  <Text className="text-label text-accent">{t.item.configureAction}</Text>
                </Pressable>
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
        )}

        {!isImage ? (
          <NotesBlock
            notes={notes}
            onChangeNotes={onChangeNotes}
            onBlurNotes={onBlurNotes}
            saveStatus={saveStatus}
            onRetrySave={() => void persistNotes(notesRef.current)}
          />
        ) : null}

        {openLabel !== null ? (
          <View className="mt-6">
            {youtubeGone ? (
              <Text className="mb-2 text-meta text-ink-muted">{t.item.youtubeGoneHint}</Text>
            ) : invalid ? (
              <Text className="mb-2 text-meta text-ink-muted">
                {t.common.invalidOpenHint}
              </Text>
            ) : null}
            <Button
              label={openLabel}
              variant="secondary"
              block
              disabled={offline}
              onPress={onOpenOriginalPressed}
              leftIcon={
                <Ionicons
                  name="open-outline"
                  size={20}
                  color={offline ? colors.inkDisabled : colors.ink}
                />
              }
            />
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

        <View className="mt-6">
          <SectionHeader title={t.folders.title} />
          <View className="overflow-hidden rounded-xl border border-line bg-surface">
            <SettingsRow
              variant="action"
              label={t.folders.addAction}
              value={
                itemFolders.length === 0
                  ? t.folders.notInFolder
                  : itemFolders.map((folder) => folder.name).join("、")
              }
              onPress={() => setFolderPickerOpen(true)}
            />
          </View>
        </View>

        <View className="mt-6 overflow-hidden rounded-xl border border-line bg-surface">
          {item.status === "failed" ? (
            <ActionRow
              icon="refresh"
              label={retrying ? t.item.retrying : t.item.retryEnrich}
              disabled={retrying || offline}
              bordered
              onPress={() => void onRetry()}
            />
          ) : null}
          {canCopyLink ? (
            <ActionRow
              icon="copy-outline"
              label={t.item.copyLink}
              bordered
              onPress={() => void onCopyLink()}
            />
          ) : null}
          <ActionRow
            icon="trash-outline"
            label={t.item.deleteAction}
            danger
            onPress={() => void onDelete()}
          />
        </View>
        <Text className="mt-2 text-meta text-ink-subtle">{t.item.deleteUndoHint}</Text>
        {item.status === "failed" && offline ? (
          <Text className="mt-1 text-meta text-ink-subtle">{t.item.offlineRetryHint}</Text>
        ) : null}
      </ScrollView>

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
            <Image
              source={{ uri: cover }}
              style={{ width: width, height: Math.round((width * 3) / 4) }}
              resizeMode="contain"
            />
          ) : null}
        </Pressable>
      </Modal>

      <FolderPicker
        visible={folderPickerOpen}
        initialSelectedIds={itemFolders.map((folder) => folder.id)}
        hint={t.folders.addHint}
        confirmLabel={t.folders.addConfirm}
        onClose={() => setFolderPickerOpen(false)}
        onConfirm={onSaveFolders}
      />
    </View>
  );
}

function MetaDot() {
  return <Text className="mx-2 text-meta text-ink-subtle">·</Text>;
}

/**
 * CTA for the "open the original" row. Local records have no original page
 * (PRD §6.4 P4); known remote platforms keep their tuned wording and anything
 * added later gets the generic fallback instead of losing the row.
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

function NotesBlock({
  notes,
  onChangeNotes,
  onBlurNotes,
  saveStatus,
  onRetrySave,
}: {
  readonly notes: string;
  readonly onChangeNotes: (value: string) => void;
  readonly onBlurNotes: () => void;
  readonly saveStatus: SaveStatus;
  readonly onRetrySave: () => void;
}) {
  return (
    <View className="mt-6">
      <SectionHeader title={t.item.notesSection} />
      <TextField
        variant="multiline"
        value={notes}
        onChangeText={onChangeNotes}
        onBlur={onBlurNotes}
        placeholder={t.item.notesPlaceholder}
        accessibilityLabel={t.item.notesSection}
        minHeight={96}
      />
      <View className="mt-1 h-5 justify-center">
        {saveStatus === "saving" ? (
          <Text className="text-meta text-ink-subtle">{t.common.saving}</Text>
        ) : saveStatus === "saved" ? (
          <Text className="text-meta text-ink-subtle">{t.item.notesSaved}</Text>
        ) : saveStatus === "error" ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={onRetrySave}
            className="self-start active:opacity-70"
          >
            <Text className="text-meta text-danger">{t.item.notesUnsavedRetry}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function ActionRow({
  icon,
  label,
  onPress,
  danger = false,
  bordered = false,
  disabled = false,
}: {
  readonly icon: IoniconName;
  readonly label: string;
  readonly onPress: () => void;
  readonly danger?: boolean;
  readonly bordered?: boolean;
  readonly disabled?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={
        "min-h-11 flex-row items-center px-4 active:bg-sunken " +
        (bordered ? "border-b border-line " : "")
      }
    >
      <Ionicons name={icon} size={20} color={danger ? colors.danger : colors.ink} />
      <Text className={"ml-3 text-label " + (danger ? "text-danger" : "text-ink")}>{label}</Text>
    </Pressable>
  );
}
