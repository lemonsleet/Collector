import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  createFolder,
  deleteFolder,
  renameFolder,
  type FolderSummary,
} from "../src/data/folderRepo";
import { t } from "../src/i18n/copy";
import { useFolderStore } from "../src/state/folderStore";
import {
  Button,
  EmptyState,
  ErrorState,
  FolderNameDialog,
  IconButton,
  SkeletonCard,
} from "../src/ui/components";
import { folderNameErrorText } from "../src/ui/folderMessages";
import {
  error as hapticError,
  success as hapticSuccess,
  warning as hapticWarning,
} from "../src/ui/haptics";
import { layout } from "../src/ui/tokens";
import { useToast } from "../src/ui/toast";
import { useColors } from "../src/ui/useColors";

type DialogState =
  | { readonly mode: "create" }
  | { readonly mode: "rename"; readonly folder: FolderSummary }
  | null;

/**
 * "My categories" management page (PRD P8, renamed per PRODUCT-REVIEW §8).
 *
 * Create, rename and delete live here; the destructive path always states the
 * item count and that the items themselves are kept. Long-press opens the row
 * actions (rename / delete) so a normal tap can still drill into the category.
 */
export default function FoldersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const { show } = useToast();

  const folders = useFolderStore((state) => state.folders);
  const status = useFolderStore((state) => state.status);
  const error = useFolderStore((state) => state.error);
  const hasLoaded = useFolderStore((state) => state.hasLoaded);
  const refresh = useFolderStore((state) => state.refresh);

  const [dialog, setDialog] = useState<DialogState>(null);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const goBack = (): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/settings");
    }
  };

  const onCreate = async (name: string): Promise<string | null> => {
    try {
      await createFolder(name);
      hapticSuccess();
      await refresh({ silent: true });
      show({ kind: "saved", text: t.folders.created, durationMs: 3000 });
      return null;
    } catch (cause) {
      hapticError();
      return folderNameErrorText(cause);
    }
  };

  const onRename = async (folder: FolderSummary, name: string): Promise<string | null> => {
    try {
      await renameFolder(folder.id, name);
      hapticSuccess();
      await refresh({ silent: true });
      show({ kind: "saved", text: t.folders.renamed, durationMs: 3000 });
      return null;
    } catch (cause) {
      hapticError();
      return folderNameErrorText(cause);
    }
  };

  const runDelete = async (folder: FolderSummary): Promise<void> => {
    try {
      await deleteFolder(folder.id);
      hapticWarning();
      await refresh({ silent: true });
      show({ kind: "deleted", text: t.folders.deleted });
    } catch {
      hapticError();
      show({
        kind: "failed",
        text: t.folders.deleteFailed,
        actionLabel: t.common.retry,
        onAction: () => void runDelete(folder),
      });
    }
  };

  const confirmDelete = (folder: FolderSummary): void => {
    Alert.alert(
      t.folders.deleteTitle,
      t.folders.deleteBody(folder.name, folder.itemCount),
      [
        { text: t.common.cancel, style: "cancel" },
        {
          text: t.folders.deleteAction,
          style: "destructive",
          onPress: () => void runDelete(folder),
        },
      ],
      { cancelable: true },
    );
  };

  const showRowActions = (folder: FolderSummary): void => {
    Alert.alert(folder.name, t.folders.dialogHint, [
      { text: t.folders.renameTitle, onPress: () => setDialog({ mode: "rename", folder }) },
      {
        text: t.folders.deleteAction,
        style: "destructive",
        onPress: () => confirmDelete(folder),
      },
      { text: t.common.cancel, style: "cancel" },
    ]);
  };

  const showSkeleton = status === "loading" && !hasLoaded;
  const showError = status === "error" && folders.length === 0;

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-2">
        <IconButton icon="chevron-back" label={t.common.back} onPress={goBack} />
        <Text className="text-heading text-ink" accessibilityRole="header">
          {t.folders.title}
        </Text>
        <View className="flex-1" />
        <IconButton
          icon="add"
          label={t.folders.newAction}
          onPress={() => setDialog({ mode: "create" })}
        />
      </View>

      {showSkeleton ? (
        <View
          style={{ paddingHorizontal: layout.pagePadding, paddingTop: 12, gap: 12 }}
          accessibilityState={{ busy: true }}
          accessibilityLabel={t.folders.title}
        >
          <SkeletonCard variant="card" />
          <SkeletonCard variant="card" />
        </View>
      ) : showError ? (
        <ErrorState
          variant="full"
          title={t.folders.loadFailed}
          reason={t.folders.loadFailedBody}
          detail={error ?? undefined}
          retry={{ label: t.common.retry, onPress: () => void refresh() }}
        />
      ) : folders.length === 0 ? (
        <EmptyState
          variant="feed"
          title={t.folders.emptyTitle}
          description={t.folders.emptyDescription}
          actions={[
            {
              label: t.folders.emptyAction,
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
            {folders.map((folder, index) => (
              <Pressable
                key={folder.id}
                accessibilityRole="button"
                accessibilityLabel={
                  folder.name + "，" + t.folders.countLabel(folder.itemCount)
                }
                accessibilityHint={t.folders.dialogHint}
                onPress={() => router.push({ pathname: "/folders/[id]", params: { id: folder.id } })}
                onLongPress={() => showRowActions(folder)}
                className={
                  "min-h-14 flex-row items-center bg-surface px-4 active:bg-sunken " +
                  (index < folders.length - 1 ? "border-b border-line" : "")
                }
              >
                <Ionicons name="folder-outline" size={20} color={colors.inkSubtle} />
                <Text className="ml-3 flex-1 text-label text-ink" numberOfLines={1}>
                  {folder.name}
                </Text>
                <Text className="ml-2 text-label text-ink-muted">
                  {t.folders.countLabel(folder.itemCount)}
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={20}
                  color={colors.inkSubtle}
                  style={{ marginLeft: 4 }}
                />
              </Pressable>
            ))}
          </View>

          <Text className="mt-2 text-meta text-ink-subtle">{t.folders.dialogHint}</Text>

          <View className="mt-6">
            <Button
              label={t.folders.newAction}
              variant="secondary"
              block
              onPress={() => setDialog({ mode: "create" })}
            />
          </View>
        </ScrollView>
      )}

      <FolderNameDialog
        visible={dialog !== null}
        title={dialog?.mode === "rename" ? t.folders.renameTitle : t.folders.createTitle}
        initialName={dialog?.mode === "rename" ? dialog.folder.name : ""}
        submitLabel={dialog?.mode === "rename" ? t.folders.renameSubmit : t.folders.createSubmit}
        onClose={() => setDialog(null)}
        onSubmit={(name) =>
          dialog?.mode === "rename" ? onRename(dialog.folder, name) : onCreate(name)
        }
      />
    </View>
  );
}
