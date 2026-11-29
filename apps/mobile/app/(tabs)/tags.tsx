import type { TagSummary } from "../../src/data/tagRepo";
import { createTag, deleteTag, listTags, renameTag } from "../../src/data/tagRepo";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { subscribeItemsChanged } from "../../src/data/changeBus";
import { t } from "../../src/i18n/copy";
import {
  EmptyState,
  ErrorState,
  Fab,
  FolderNameDialog,
  SkeletonCard,
} from "../../src/ui/components";
import {
  error as hapticError,
  selection as hapticSelection,
  success as hapticSuccess,
  warning as hapticWarning,
} from "../../src/ui/haptics";
import { layout } from "../../src/ui/tokens";
import { useToast } from "../../src/ui/toast";
import { useColors } from "../../src/ui/useColors";
import { useKeyboardHeight } from "../../src/ui/useKeyboardHeight";

type Dialog =
  { readonly mode: "create" } | { readonly mode: "rename"; readonly tag: TagSummary } | null;

/**
 * P5 tags (REQUIREMENTS-V2 section 6, decision 5: tags are user-created).
 *
 * The list is "name + usage count", most used first; tapping a row opens that
 * tag's items (the Feed card, paged the same way). Rename and delete live behind
 * the row menu so a normal tap stays "show me what is in here".
 *
 * Deleting a tag removes links only: `items` is never written (tagRepo), so the
 * confirmation says so instead of warning about data loss that cannot happen.
 */
export default function TagsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const { show } = useToast();
  const keyboardHeight = useKeyboardHeight();

  const [tags, setTags] = useState<TagSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  /** Filter text; the list is short enough to filter in memory. */
  const [query, setQuery] = useState("");

  const load = useCallback(async (): Promise<void> => {
    try {
      setTags(await listTags());
      setLoadError(null);
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => subscribeItemsChanged(() => void load()), [load]);

  const onCreate = async (name: string): Promise<string | null> => {
    try {
      await createTag(name);
      hapticSuccess();
      await load();
      show({ kind: "saved", text: t.tags.created, durationMs: 3000 });
      return null;
    } catch (cause) {
      hapticError();
      return tagNameErrorText(cause);
    }
  };

  const onRename = async (tag: TagSummary, name: string): Promise<string | null> => {
    try {
      await renameTag(tag.id, name);
      hapticSuccess();
      await load();
      show({ kind: "saved", text: t.tags.renamed, durationMs: 3000 });
      return null;
    } catch (cause) {
      hapticError();
      return tagNameErrorText(cause);
    }
  };

  const runDelete = async (tag: TagSummary): Promise<void> => {
    try {
      await deleteTag(tag.id);
      hapticWarning();
      await load();
      show({ kind: "deleted", text: t.tags.deleted });
    } catch {
      hapticError();
      show({
        kind: "failed",
        text: t.tags.deleteFailed,
        actionLabel: t.common.retry,
        onAction: () => void runDelete(tag),
      });
    }
  };

  const confirmDelete = (tag: TagSummary): void => {
    Alert.alert(t.tags.deleteTitle, t.tags.deleteBody(tag.name, tag.itemCount), [
      { text: t.common.cancel, style: "cancel" },
      {
        text: t.tags.deleteAction,
        style: "destructive",
        onPress: () => void runDelete(tag),
      },
    ]);
  };

  const showRowActions = (tag: TagSummary): void => {
    Alert.alert(tag.name, t.tags.rowHint, [
      { text: t.tags.renameTitle, onPress: () => setDialog({ mode: "rename", tag }) },
      {
        text: t.tags.deleteAction,
        style: "destructive",
        onPress: () => confirmDelete(tag),
      },
      { text: t.common.cancel, style: "cancel" },
    ]);
  };

  /**
   * Opening a tag shows its items in the feed, filtered by that tag, instead of
   * pushing a second list screen: the tag route was removed, and the feed already
   * renders exactly this (same cards, same paging, same empty states).
   */
  const openTag = (tag: TagSummary): void => {
    hapticSelection();
    router.push({ pathname: "/browse", params: { kind: "tag", id: tag.id, name: tag.name } });
  };

  const showSkeleton = loading && tags.length === 0;
  const showError = loadError !== null && tags.length === 0;
  /**
   * Case-insensitive substring filter, applied to the already-sorted list.
   *
   * Deliberately NOT re-sorted by match quality: listTags() orders by usage, and
   * reordering on every keystroke would make rows jump under the finger.
   */
  const visibleTags =
    query.trim().length === 0
      ? tags
      : tags.filter((tag) => tag.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      {/*
        Tab root, so no back button. Title only; creating a tag is the same
        floating button the Categories tab uses (owner, 2026-11-29: the two list
        tabs must not offer the same action in two different places).
      */}
      <View className="flex-row items-center px-4" style={{ height: layout.headerHeight }}>
        <Text className="flex-1 text-title text-ink" accessibilityRole="header">
          {t.tags.title}
        </Text>
      </View>

      {showSkeleton ? (
        <View
          style={{ paddingHorizontal: layout.pagePadding, paddingTop: 12, gap: 12 }}
          accessibilityState={{ busy: true }}
          accessibilityLabel={t.tags.title}
        >
          <SkeletonCard variant="card" />
          <SkeletonCard variant="card" />
        </View>
      ) : showError ? (
        <ErrorState
          variant="full"
          title={t.tags.loadFailed}
          reason={t.folders.loadFailedBody}
          detail={loadError ?? undefined}
          retry={{ label: t.common.retry, onPress: () => void load() }}
        />
      ) : tags.length === 0 ? (
        <EmptyState
          variant="feed"
          title={t.tags.emptyTitle}
          description={t.tags.emptyDescription}
          actions={[
            {
              label: t.tags.emptyAction,
              onPress: () => setDialog({ mode: "create" }),
              variant: "primary",
            },
          ]}
        />
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: layout.pagePadding,
            paddingTop: 8,
            // Room for the floating create button, exactly like Categories.
            paddingBottom: 24 + insets.bottom + layout.fabClearance,
          }}
        >
          <View className="mb-3 h-11 flex-row items-center rounded-lg bg-sunken px-3">
            <Ionicons name="search" size={20} color={colors.inkSubtle} accessible={false} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t.tags.searchPlaceholder}
              placeholderTextColor={colors.inkSubtle}
              className="ml-2 flex-1 text-body text-ink"
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              accessibilityLabel={t.tags.searchPlaceholder}
            />
            {query.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.feed.clearSearchA11y}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                onPress={() => setQuery("")}
              >
                <Ionicons name="close-circle" size={20} color={colors.inkSubtle} />
              </Pressable>
            ) : null}
          </View>

          {/*
            No dot next to the name (v3 requirement): the dot was a selection
            marker in the old design, and a row that always has a dot reads as a
            bullet list. The trailing chevron carries "this opens something"
            instead, matching the category rows.
          */}
          <View className="overflow-hidden rounded-xl bg-surface">
            {visibleTags.map((tag) => (
              <Pressable
                key={tag.id}
                accessibilityRole="button"
                accessibilityLabel={t.tags.rowA11y(tag.name, tag.itemCount)}
                accessibilityHint={t.tags.rowHint}
                onPress={() => openTag(tag)}
                onLongPress={() => showRowActions(tag)}
                className="min-h-14 flex-row items-center px-4 active:bg-sunken"
              >
                <Text className="flex-1 text-label text-ink" numberOfLines={1}>
                  {tag.name}
                </Text>
                <Text className="ml-2 text-meta text-ink-subtle">
                  {t.tags.count(tag.itemCount)}
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={colors.inkSubtle}
                  style={{ marginLeft: 8 }}
                />
              </Pressable>
            ))}
          </View>

          {visibleTags.length === 0 ? (
            <Text className="mt-6 text-center text-body text-ink-muted">
              {t.tags.noMatch(query)}
            </Text>
          ) : (
            <Text className="mt-2 text-meta text-ink-subtle">{t.tags.rowHint}</Text>
          )}
        </ScrollView>
      )}

      {/* Lifted above the keyboard: edge-to-edge means the window does not shrink
          for the IME, so a bottom-pinned button would sit under the keys while
          the user is typing in the search field. */}
      <Fab
        onPress={() => setDialog({ mode: "create" })}
        bottom={keyboardHeight > 0 ? keyboardHeight + 16 : insets.bottom + 16}
        label={t.tags.newAction}
      />

      <FolderNameDialog
        visible={dialog !== null}
        title={dialog?.mode === "rename" ? t.tags.renameTitle : t.tags.createTitle}
        initialName={dialog?.mode === "rename" ? dialog.tag.name : ""}
        submitLabel={dialog?.mode === "rename" ? t.folders.renameSubmit : t.tags.createSubmit}
        placeholder={t.tags.namePlaceholder}
        emptyErrorText={t.tags.nameErrorEmpty}
        fieldLabel={t.tags.nameLabel}
        onClose={() => setDialog(null)}
        onSubmit={(name) =>
          dialog?.mode === "rename" ? onRename(dialog.tag, name) : onCreate(name)
        }
      />
    </View>
  );
}

/** Tag rejections in the same shape as folder ones (empty / too long / duplicate). */
function tagNameErrorText(cause: unknown): string {
  const code = (cause as { code?: unknown } | null)?.code;
  if (code === "empty") {
    return t.tags.nameErrorEmpty;
  }
  if (code === "too_long") {
    return t.tags.nameErrorTooLong;
  }
  if (code === "duplicate") {
    return t.tags.nameErrorDuplicate;
  }
  if (code === "not_found") {
    return t.tags.nameErrorNotFound;
  }
  return t.folders.nameErrorUnknown;
}
