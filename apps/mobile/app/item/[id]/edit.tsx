import type { Item } from "@collector/core";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { subscribeItemsChanged } from "../../../src/data/changeBus";
import {
  addItemsToFolders,
  listFoldersForItem,
  removeItemFromFolder,
  type FolderSummary,
} from "../../../src/data/folderRepo";
import {
  archiveItem,
  favoriteItem,
  getById,
  restore,
  softDelete,
  unarchiveItem,
  unfavoriteItem,
  updateMeta,
  updateNotes,
} from "../../../src/data/itemRepo";
import { retryEnrich } from "../../../src/data/ingest";
import { listTagsForItem, setItemTags, type TagSummary } from "../../../src/data/tagRepo";
import { t } from "../../../src/i18n/copy";
import { useAiConfigStore } from "../../../src/state/aiStore";
import {
  ErrorState,
  FolderPicker,
  KeyboardAwareScrollView,
  SectionHeader,
  SettingsRow,
  SkeletonCard,
  TagPicker,
  TextField,
} from "../../../src/ui/components";
import {
  error as hapticError,
  success as hapticSuccess,
  tap,
  warning as hapticWarning,
} from "../../../src/ui/haptics";
import { hitSlop, layout } from "../../../src/ui/tokens";
import { useToast } from "../../../src/ui/toast";

type SaveStatus = "idle" | "saving" | "saved" | "error";

/**
 * P4b item edit (REQUIREMENTS-V2 section 2.3).
 *
 * Everything that writes lives here, in the order the requirement lists it:
 * title, AI re-summary, category, tags, favourite/archive switches, notes, and
 * delete last. The reading route stays read-only, so a long summary can never
 * push the delete action under a mis-tap.
 */
export default function ItemEditScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? (params.id[0] ?? "") : (params.id ?? "");
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { show } = useToast();

  const aiConfigured = useAiConfigStore((state) => state.configured);

  const [item, setItem] = useState<Item | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [titleSaving, setTitleSaving] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [itemFolders, setItemFolders] = useState<FolderSummary[]>([]);
  const [itemTags, setItemTagsState] = useState<TagSummary[]>([]);
  const [folderPickerOpen, setFolderPickerOpen] = useState(false);
  const [tagPickerOpen, setTagPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState("");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");

  const notesRef = useRef(notes);
  notesRef.current = notes;
  const notesDirty = useRef(false);
  const notesErrorNotified = useRef(false);
  const titleDirty = useRef(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deletingRef = useRef(false);

  const goBack = useCallback((): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace({ pathname: "/item/[id]", params: { id } });
    }
  }, [id, router]);

  useEffect(() => {
    let active = true;

    const load = async (): Promise<void> => {
      try {
        const next = await getById(id);
        if (!active) {
          return;
        }
        setItem(next);
        setLoadError(null);
        if (next !== null) {
          if (!titleDirty.current) {
            setTitle(next.title ?? "");
          }
          if (!notesDirty.current) {
            setNotes(next.notes ?? "");
          }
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
        if (deletingRef.current) {
          return;
        }
        try {
          const next = await getById(id);
          if (!active) {
            return;
          }
          setItem(next);
          if (next !== null) {
            if (!titleDirty.current) {
              setTitle(next.title ?? "");
            }
            if (!notesDirty.current) {
              setNotes(next.notes ?? "");
            }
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

  const loadRelations = useCallback(async (): Promise<void> => {
    try {
      const [folders, tags] = await Promise.all([listFoldersForItem(id), listTagsForItem(id)]);
      setItemFolders(folders);
      setItemTagsState(tags);
    } catch {
      // Keep the last known relations; the next successful read repairs them.
    }
  }, [id]);

  useEffect(() => {
    void loadRelations();
  }, [loadRelations]);

  /** Title edits are explicit: the field commits on blur, not per keystroke. */
  const commitTitle = useCallback(async (): Promise<void> => {
    if (item === null || !titleDirty.current || titleSaving) {
      return;
    }
    const next = title.trim();
    titleDirty.current = false;
    if (next === (item.title ?? "")) {
      return;
    }
    setTitleSaving(true);
    try {
      await updateMeta(item.id, { title: next.length > 0 ? next : null });
      hapticSuccess();
    } catch {
      titleDirty.current = true;
      hapticError();
      show({
        kind: "failed",
        text: t.edit.titleSaveFailed,
        actionLabel: t.common.retry,
        onAction: () => void commitTitle(),
      });
    } finally {
      setTitleSaving(false);
    }
  }, [item, show, title, titleSaving]);

  /**
   * AI re-summary.
   *
   * retryEnrich() is the existing pipeline entry (metadata is kept, only the
   * summary step runs again through the same queue), so this button never
   * duplicates the model call or the persistence path. Without a configured key
   * the action is not offered at all: it would only produce a "skipped" job.
   */
  const onResummarize = useCallback(async (): Promise<void> => {
    if (item === null || summarizing) {
      return;
    }
    setSummarizing(true);
    try {
      await retryEnrich(item.id);
      const next = await getById(item.id);
      setItem(next);
      hapticSuccess();
      show({ kind: "saved", text: t.edit.resummarized, durationMs: 3000 });
    } catch {
      hapticError();
      show({
        kind: "failed",
        text: t.edit.resummarizeFailed,
        actionLabel: t.common.retry,
        onAction: () => void onResummarize(),
      });
    } finally {
      setSummarizing(false);
    }
  }, [item, show, summarizing]);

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
        hapticSuccess();
        await loadRelations();
        show({
          kind: folderIds.length === 0 ? "already" : "saved",
          text: folderIds.length === 0 ? t.folders.removed : t.folders.added(folderIds.length),
        });
        return true;
      } catch {
        hapticError();
        show({
          kind: "failed",
          text: t.folders.addFailed,
          actionLabel: t.common.retry,
          onAction: () => void onSaveFolders(folderIds),
        });
        return false;
      }
    },
    [item, itemFolders, loadRelations, show],
  );

  const onSaveTags = useCallback(
    async (tagIds: string[]): Promise<boolean> => {
      if (item === null) {
        return false;
      }
      try {
        await setItemTags(item.id, tagIds);
        hapticSuccess();
        await loadRelations();
        show({ kind: "saved", text: t.edit.tagsSaved });
        return true;
      } catch {
        hapticError();
        show({
          kind: "failed",
          text: t.edit.tagsSaveFailed,
          actionLabel: t.common.retry,
          onAction: () => void onSaveTags(tagIds),
        });
        return false;
      }
    },
    [item, loadRelations, show],
  );

  /** The star (schema v5); separate from the archive switch below it. */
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
      setItem(next);
    } catch {
      hapticError();
      show({
        kind: "failed",
        text: starred ? t.menu.unfavoriteFailed : t.menu.favoriteFailed,
      });
    } finally {
      setBusy(false);
    }
  }, [busy, item, show]);

  const onToggleArchive = useCallback(async (): Promise<void> => {
    if (item === null || busy) {
      return;
    }
    setBusy(true);
    try {
      if (item.archivedAt === null) {
        await archiveItem(item.id);
      } else {
        await unarchiveItem(item.id);
      }
      hapticSuccess();
    } catch {
      hapticError();
      show({ kind: "failed", text: t.item.archiveFailed });
    } finally {
      setBusy(false);
    }
  }, [busy, item, show]);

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
          hapticError();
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

  // Flush a pending note on the way out: leaving the screen must not lose the
  // last keystrokes just because the debounce had not fired yet.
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

  /**
   * Delete, with the undo window the toast provides.
   *
   * The item is soft-deleted, so the undo restores the same row (id, notes and
   * summary intact) instead of re-inserting a copy. Leaving the screen after the
   * delete is deliberate: the record no longer has a page to edit.
   */
  const runDelete = useCallback(async (): Promise<void> => {
    if (item === null) {
      return;
    }
    try {
      deletingRef.current = true;
      await softDelete(item.id);
      hapticWarning();
      show({
        kind: "deleted",
        text: t.item.deleted,
        actionLabel: t.item.undo,
        onAction: () => {
          tap();
          void restore(item.id);
        },
      });
      // The record no longer exists, so going "back" would land on its detail
      // page, which is now a dead end. The feed is the only place left with
      // something to show (owner, 2026-11-29).
      router.dismissTo("/");
    } catch {
      deletingRef.current = false;
      hapticError();
      show({
        kind: "failed",
        text: t.item.deleteFailed,
        actionLabel: t.common.retry,
        onAction: () => void runDelete(),
      });
    }
  }, [item, router, show]);

  const confirmDelete = useCallback((): void => {
    if (item === null) {
      return;
    }
    Alert.alert(t.edit.deleteTitle, t.edit.deleteBody, [
      { text: t.common.cancel, style: "cancel" },
      { text: t.edit.deleteAction, style: "destructive", onPress: () => void runDelete() },
    ]);
  }, [item, runDelete]);

  const header = (
    <View className="bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="flex-row items-center px-4" style={{ height: layout.headerHeight }}>
        <Text className="flex-1 text-title text-ink" accessibilityRole="header">
          {t.edit.title}
        </Text>
        {/* Done, not Save: every field here autosaves, so a "Save" button would be
            a lie about when the write happens. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.menu.done}
          hitSlop={hitSlop}
          onPress={goBack}
          className="min-h-11 justify-center px-1 active:opacity-70"
        >
          <Text className="text-label text-accent">{t.menu.done}</Text>
        </Pressable>
      </View>
    </View>
  );

  if (loading && item === null) {
    return (
      <View className="flex-1 bg-canvas">
        {header}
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

  const archived = item.archivedAt !== null;
  const favorited = item.favoritedAt !== null;
  const folderSummary =
    itemFolders.length === 0
      ? t.folders.notInFolder
      : itemFolders.map((folder) => folder.name).join("、");
  const tagSummary =
    itemTags.length === 0 ? t.edit.noTags : itemTags.map((tag) => tag.name).join("、");

  return (
    <View className="flex-1 bg-canvas">
      {header}
      <KeyboardAwareScrollView
        style={{ flex: 1 }}
        bottomInset={32 + insets.bottom}
        contentContainerStyle={{ paddingHorizontal: layout.pagePadding }}
      >
        <SectionHeader title={t.edit.titleSection} className="mt-2" />
        <TextField
          variant="multiline"
          value={title}
          onChangeText={(next) => {
            setTitle(next);
            titleDirty.current = true;
          }}
          onBlur={() => void commitTitle()}
          placeholder={t.edit.titlePlaceholder}
          accessibilityLabel={t.edit.titleSection}
          minHeight={72}
          maxLength={200}
        />
        <View className="mt-1 h-5 justify-center">
          {titleSaving ? (
            <Text className="text-meta text-ink-subtle">{t.common.saving}</Text>
          ) : null}
        </View>

        <View className="mt-4">
          {aiConfigured === true ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: summarizing }}
              disabled={summarizing}
              onPress={() => void onResummarize()}
              className="min-h-11 flex-row items-center rounded-md border border-line-strong bg-surface px-4 active:bg-sunken"
            >
              <Text className="flex-1 text-label text-ink">
                {summarizing ? t.edit.resummarizing : t.edit.resummarize}
              </Text>
            </Pressable>
          ) : (
            <Text className="text-meta text-ink-subtle">{t.edit.resummarizeUnavailable}</Text>
          )}
        </View>

        <SectionHeader title={t.edit.organizeSection} className="mt-6" />
        <View className="overflow-hidden rounded-xl border border-line bg-surface">
          <SettingsRow
            variant="action"
            label={t.folders.addAction}
            value={folderSummary}
            bordered
            onPress={() => setFolderPickerOpen(true)}
          />
          <SettingsRow
            variant="action"
            label={t.edit.tagsRow}
            value={tagSummary}
            onPress={() => setTagPickerOpen(true)}
          />
        </View>

        <SectionHeader title={t.edit.stateSection} className="mt-6" />
        <View className="overflow-hidden rounded-xl border border-line bg-surface">
          <SettingsRow
            variant="toggle"
            label={t.menu.favorite}
            description={t.edit.favoriteDescription}
            toggle={{ value: favorited, onChange: () => void onToggleFavorite() }}
            disabled={busy}
            bordered
          />
          <SettingsRow
            variant="toggle"
            label={t.edit.archiveToggle}
            description={t.edit.archiveToggleDescription}
            toggle={{ value: archived, onChange: () => void onToggleArchive() }}
            disabled={busy}
          />
        </View>

        <SectionHeader title={t.item.notesSection} className="mt-6" />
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
              onPress={() => void persistNotes(notesRef.current)}
              className="self-start active:opacity-70"
            >
              <Text className="text-meta text-danger">{t.item.notesUnsavedRetry}</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Last on the page, in the danger color, behind a confirmation that
            names the undo window (REQUIREMENTS-V2 section 2.3 item 7). */}
        <View className="mt-10">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.edit.deleteAction}
            onPress={confirmDelete}
            className="min-h-12 items-center justify-center rounded-md border border-danger bg-surface active:bg-danger-soft"
          >
            <Text className="text-label text-danger">{t.edit.deleteAction}</Text>
          </Pressable>
          <Text className="mt-2 text-center text-meta text-ink-subtle">{t.edit.deleteHint}</Text>
        </View>
      </KeyboardAwareScrollView>

      <FolderPicker
        visible={folderPickerOpen}
        initialSelectedIds={itemFolders.map((folder) => folder.id)}
        hint={t.folders.addHint}
        confirmLabel={t.folders.addConfirm}
        onClose={() => setFolderPickerOpen(false)}
        onConfirm={onSaveFolders}
      />

      <TagPicker
        visible={tagPickerOpen}
        initialSelectedIds={itemTags.map((tag) => tag.id)}
        onClose={() => setTagPickerOpen(false)}
        onConfirm={onSaveTags}
      />
    </View>
  );
}
