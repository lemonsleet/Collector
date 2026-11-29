import Ionicons from "@expo/vector-icons/Ionicons";
import { useMemo } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { FolderTreeNode } from "../../data/folderRepo";
import { t } from "../../i18n/copy";
import { Button } from "./Button";
import { useColors } from "../useColors";

/**
 * Destination picker for "move".
 *
 * The moved category and its whole subtree are listed but disabled: moveFolder()
 * rejects a cycle, and offering a choice that can only fail is worse than not
 * offering it at all.
 *
 * Shared by the Categories tab and by a category's own list page, which both
 * offer the same row actions (owner, 2026-11-29: "分类详情页右上角加一个更多按钮，
 * 点击后同分类列表的更多按钮").
 */
export function MoveFolderDialog({
  node,
  tree,
  onClose,
  onConfirm,
}: {
  readonly node: FolderTreeNode | null;
  readonly tree: readonly FolderTreeNode[];
  readonly onClose: () => void;
  readonly onConfirm: (parentId: string | null) => void;
}) {
  const insets = useSafeAreaInsets();
  const colors = useColors();

  const candidates = useMemo(() => {
    const flat: Array<{ node: FolderTreeNode; disabled: boolean }> = [];
    const blocked = new Set<string>();
    if (node !== null) {
      const mark = (current: FolderTreeNode): void => {
        blocked.add(current.id);
        current.children.forEach(mark);
      };
      mark(node);
    }
    const walk = (nodes: readonly FolderTreeNode[]): void => {
      for (const child of nodes) {
        flat.push({ node: child, disabled: blocked.has(child.id) });
        walk(child.children);
      }
    };
    walk(tree);
    return flat;
  }, [node, tree]);

  return (
    <Modal
      visible={node !== null}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.common.cancel}
          onPress={onClose}
          className="flex-1 bg-overlay"
        />
        <View
          className="rounded-t-2xl bg-surface px-4 pt-4"
          style={{ paddingBottom: Math.max(16, insets.bottom + 8) }}
        >
          <Text className="text-heading text-ink" accessibilityRole="header">
            {t.categories.moveTitle}
          </Text>
          <Text className="mt-1 text-meta text-ink-subtle" numberOfLines={1}>
            {node?.name ?? ""}
          </Text>

          <ScrollView style={{ maxHeight: 360 }} className="mt-3">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.categories.moveRoot}
              onPress={() => onConfirm(null)}
              className="min-h-12 flex-row items-center border-b border-line active:bg-sunken"
            >
              <Ionicons name="home-outline" size={20} color={colors.inkSubtle} />
              <Text className="ml-3 text-label text-ink">{t.categories.moveRoot}</Text>
            </Pressable>
            {candidates.map(({ node: candidate, disabled }) => (
              <Pressable
                key={candidate.id}
                accessibilityRole="button"
                accessibilityState={{ disabled }}
                accessibilityLabel={candidate.name}
                disabled={disabled}
                onPress={() => onConfirm(candidate.id)}
                className={
                  "min-h-12 flex-row items-center border-b border-line " +
                  (disabled ? "" : "active:bg-sunken")
                }
              >
                <View style={{ width: 12 + candidate.depth * 16 }} />
                <Ionicons
                  name="folder-outline"
                  size={20}
                  color={disabled ? colors.inkDisabled : colors.inkSubtle}
                />
                <Text
                  className={
                    "ml-3 flex-1 text-label " + (disabled ? "text-ink-disabled" : "text-ink")
                  }
                  numberOfLines={1}
                >
                  {candidate.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <View className="mt-3">
            <Button label={t.common.cancel} variant="secondary" block onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
