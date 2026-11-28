import type { TagSummary } from "../../src/data/tagRepo";
import { createTag, deleteTag, listTags, renameTag } from "../../src/data/tagRepo";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { subscribeItemsChanged } from "../../src/data/changeBus";
import { t } from "../../src/i18n/copy";
import {
  Button,
  EmptyState,
  ErrorState,
  FolderNameDialog,
  IconButton,
  SkeletonCard,
} from "../../src/ui/components";
import {
  error as hapticError,
  success as hapticSuccess,
  warning as hapticWarning,
} from "../../src/ui/haptics";
import { layout } from "../../src/ui/tokens";
import { useToast } from "../../src/ui/toast";

type Dialog =
  | { readonly mode: "create" }
  | { readonly mode: "rename"; readonly tag: TagSummary }
  | null;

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
  const { show } = useToast();

  const [tags, setTags] = useState<TagSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);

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

  const goBack = (): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/categories");
    }
  };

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

  const showSkeleton = loading && tags.length === 0;
  const showError = loadError !== null && tags.length === 0;

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-2">
        <IconButton icon="chevron-back" label={t.common.back} onPress={goBack} />
        <Text className="text-heading text-ink" accessibilityRole="header">
          {t.tags.title}
        </Text>
        <View className="flex-1" />
        <IconButton
          icon="add"
          label={t.tags.newAction}
          onPress={() => setDialog({ mode: "create" })}
        />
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
            paddingBottom: 32 + insets.bottom,
          }}
        >
          <View className="overflow-hidden rounded-xl border border-line">
            {tags.map((tag, index) => (
              <Pressable
                key={tag.id}
                accessibilityRole="button"
                accessibilityLabel={t.tags.rowA11y(tag.name, tag.itemCount)}
                accessibilityHint={t.tags.rowHint}
                onPress={() =>
                  router.push({ pathname: "/tags/[id]", params: { id: tag.id } })
                }
                onLongPress={() => showRowActions(tag)}
                className={
                  "min-h-14 flex-row items-center bg-surface px-4 active:bg-sunken " +
                  (index < tags.length - 1 ? "border-b border-line " : "")
                }
              >
                <Text className="flex-1 text-label text-ink" numberOfLines={1}>
                  {tag.name}
                </Text>
                <Text className="ml-2 text-label text-ink-muted">
                  {t.tags.count(tag.itemCount)}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text className="mt-2 text-meta text-ink-subtle">{t.tags.rowHint}</Text>

          <View className="mt-6">
            <Button
              label={t.tags.newAction}
              variant="secondary"
              block
              onPress={() => setDialog({ mode: "create" })}
            />
          </View>
        </ScrollView>
      )}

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
