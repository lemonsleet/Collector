import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { subscribeItemsChanged } from "../../src/data/changeBus";
import {
  createFolder,
  deleteFolder,
  listFolderTree,
  moveFolder,
  renameFolder,
  setFolderIcon,
  type FolderTreeNode,
} from "../../src/data/folderRepo";
import { countSystemCategories } from "../../src/data/itemRepo";
import { t } from "../../src/i18n/copy";
import {
  ActionSheet,
  Button,
  Fab,
  FolderIcon,
  FolderNameDialog,
  IconButton,
  IconPickerSheet,
  SkeletonCard,
} from "../../src/ui/components";
import { folderNameErrorText } from "../../src/ui/folderMessages";
import {
  error as hapticError,
  selection as hapticSelection,
  success as hapticSuccess,
  warning as hapticWarning,
} from "../../src/ui/haptics";
import { hitSlop, layout } from "../../src/ui/tokens";
import { useToast } from "../../src/ui/toast";
import { useColors } from "../../src/ui/useColors";

/** Depth whose rows start expanded: two levels visible, everything deeper folded. */
const DEFAULT_EXPANDED_DEPTH = 0;

type RowDialog =
  | { readonly mode: "create"; readonly parent: FolderTreeNode | null }
  | { readonly mode: "rename"; readonly node: FolderTreeNode }
  | null;

/**
 * P2 categories (REQUIREMENTS-V2 section 2.1, decision 3).
 *
 * Two blocks, exactly as the requirement splits them:
 *  - system categories (收藏 / 归档) are views over `items.archived_at`, never
 *    rows in `folders`, so they cannot be renamed or deleted here;
 *  - user categories are a tree, arbitrarily deep, edited in place.
 *
 * The tree is read with listFolderTree() (one query, no N+1) and flattened for
 * rendering, so a category can be added at any depth without the page losing its
 * scroll position or reading one node at a time.
 *
 * 导出备份 lives at the bottom of this page rather than in 设置: the 数据 group
 * was removed from 设置 (REQUIREMENTS-V2 section 6), and this is the page that
 * already owns what the backup contains -- the categories and the collection they
 * point at. It sits below the fold behind a disclosure so it can never be tapped
 * by accident while managing categories.
 */
export default function CategoriesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { show } = useToast();

  const [tree, setTree] = useState<FolderTreeNode[]>([]);
  const [counts, setCounts] = useState<{ saved: number; archived: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set<string>());
  const [dialog, setDialog] = useState<RowDialog>(null);
  const [actionFor, setActionFor] = useState<FolderTreeNode | null>(null);
  const [moving, setMoving] = useState<FolderTreeNode | null>(null);
  /** Row whose icon is being picked; null keeps the sheet closed. */
  const [iconFor, setIconFor] = useState<FolderTreeNode | null>(null);

  const load = useCallback(async (): Promise<void> => {
    try {
      const [nextTree, nextCounts] = await Promise.all([listFolderTree(), countSystemCategories()]);
      setTree(nextTree);
      setCounts(nextCounts);
      setLoadError(null);
      // Default expansion is seeded on every read: a level the user opened stays
      // open, and the two top levels are open by default (requirement: 默认展开两层).
      setExpanded((current) => {
        const next = new Set(current);
        const seed = (nodes: readonly FolderTreeNode[]): void => {
          for (const node of nodes) {
            if (node.depth <= DEFAULT_EXPANDED_DEPTH) {
              next.add(node.id);
            }
            seed(node.children);
          }
        };
        seed(nextTree);
        return next;
      });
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

  const toggle = useCallback((id: string): void => {
    hapticSelection();
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  /**
   * Every category opens its own list screen (v3 owner request): browsing a
   * category is a place you go, not a filter you apply to the home feed. The feed
   * keeps its own scroll position and its own (unfiltered) state.
   */
  const openSaved = (): void => {
    hapticSelection();
    router.push({ pathname: "/browse", params: { kind: "saved" } });
  };

  /**
   * 归档 is a state of the Home tab, not a route (the separate archive screen was
   * removed): the feed already renders exactly this list, and a second screen for
   * it meant a second copy of paging, empty states and the card renderer.
   */
  const openArchived = (): void => {
    hapticSelection();
    router.push({ pathname: "/browse", params: { kind: "archived" } });
  };

  const openFolder = (node: FolderTreeNode): void => {
    hapticSelection();
    router.push({ pathname: "/browse", params: { kind: "folder", id: node.id, name: node.name } });
  };

  const onCreate = async (name: string): Promise<string | null> => {
    const parentId = dialog?.mode === "create" ? (dialog.parent?.id ?? null) : null;
    try {
      await createFolder(name, parentId);
      hapticSuccess();
      if (parentId !== null) {
        setExpanded((current) => new Set(current).add(parentId));
      }
      await load();
      show({ kind: "saved", text: t.categories.created, durationMs: 3000 });
      return null;
    } catch (cause) {
      hapticError();
      return folderNameErrorText(cause);
    }
  };

  const onRename = async (node: FolderTreeNode, name: string): Promise<string | null> => {
    try {
      await renameFolder(node.id, name);
      hapticSuccess();
      await load();
      show({ kind: "saved", text: t.categories.renamed, durationMs: 3000 });
      return null;
    } catch (cause) {
      hapticError();
      return folderNameErrorText(cause);
    }
  };

  const runDelete = async (node: FolderTreeNode): Promise<void> => {
    try {
      await deleteFolder(node.id);
      hapticWarning();
      await load();
      show({ kind: "deleted", text: t.categories.deleted });
    } catch {
      hapticError();
      show({
        kind: "failed",
        text: t.categories.deleteFailed,
        actionLabel: t.common.retry,
        onAction: () => void runDelete(node),
      });
    }
  };

  /**
   * Deletion is confirmed with the item count spelled out (REQUIREMENTS-V2
   * section 2.1): "里面的 N 条内容不会被删除" is the one sentence that must survive,
   * so it is written by the copy function and never assembled here.
   */
  const confirmDelete = (node: FolderTreeNode): void => {
    Alert.alert(t.categories.deleteTitle, t.categories.deleteBody(node.name, node.totalItemCount), [
      { text: t.common.cancel, style: "cancel" },
      {
        text: t.categories.deleteAction,
        style: "destructive",
        onPress: () => void runDelete(node),
      },
    ]);
  };

  const runMove = async (node: FolderTreeNode, parentId: string | null): Promise<void> => {
    try {
      await moveFolder(node.id, parentId);
      hapticSuccess();
      if (parentId !== null) {
        setExpanded((current) => new Set(current).add(parentId));
      }
      await load();
      show({ kind: "saved", text: t.categories.moved, durationMs: 3000 });
    } catch {
      hapticError();
      show({
        kind: "failed",
        text: t.categories.moveFailed,
        actionLabel: t.common.retry,
        onAction: () => void runMove(node, parentId),
      });
    }
  };

  /** Depth-first rows; a node is rendered only when every ancestor is expanded. */
  const rows = useMemo(() => {
    const flat: FolderTreeNode[] = [];
    const walk = (nodes: readonly FolderTreeNode[]): void => {
      for (const node of nodes) {
        flat.push(node);
        if (expanded.has(node.id)) {
          walk(node.children);
        }
      }
    };
    walk(tree);
    return flat;
  }, [tree, expanded]);

  const hasAnyFolder = tree.length > 0;
  const showSkeleton = loading && tree.length === 0;
  const showError = loadError !== null && tree.length === 0;

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      {/*
        No back button: this is a tab root, not a pushed page. The title stays
        because the tab bar's label is 10-12 pt and the page needs one anchor.
      */}
      <View className="flex-row items-center px-4" style={{ height: layout.headerHeight }}>
        <Text className="text-title text-ink" accessibilityRole="header">
          {t.categories.title}
        </Text>
      </View>

      {showSkeleton ? (
        <View
          style={{ paddingHorizontal: layout.pagePadding, paddingTop: 12, gap: 12 }}
          accessibilityState={{ busy: true }}
          accessibilityLabel={t.categories.title}
        >
          <SkeletonCard variant="card" />
          <SkeletonCard variant="card" />
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: layout.pagePadding,
            paddingTop: 4,
            paddingBottom: 24 + insets.bottom + 72,
          }}
        >
          {showError ? (
            <View className="mt-4 rounded-xl border border-line bg-surface px-4 py-3">
              <Text className="text-label text-danger">{t.folders.loadFailed}</Text>
              <Text className="mt-1 text-meta text-ink-subtle">{t.folders.loadFailedBody}</Text>
              <View className="mt-3 self-start">
                <Button label={t.common.retry} variant="secondary" onPress={() => void load()} />
              </View>
            </View>
          ) : null}

          {/*
            The two system views come first with NO section heading (v3
            requirement: drop the "System" / "By category" labels). They are two
            fixed destinations, and a label above two rows was chrome. The user
            block below does keep its heading -- that asymmetry is the divider.
          */}
          <View className="overflow-hidden rounded-xl bg-surface">
            <SystemRow
              icon="bookmark-outline"
              label={t.categories.saved}
              count={counts?.saved ?? 0}
              bordered
              onPress={openSaved}
            />
            <SystemRow
              icon="archive-outline"
              label={t.categories.archived}
              count={counts?.archived ?? 0}
              onPress={openArchived}
            />
          </View>

          {/*
            One line, because 收藏 is the star and not the feed (owner,
            2026-11-29). Without it the two numbers look like a partition of the
            collection -- they are not: an item can be starred AND archived, so
            they can add up to more than the feed shows.
          */}
          <Text className="mt-2 text-meta text-ink-subtle">{t.categories.savedHint}</Text>

          <Text className="mb-2 mt-6 text-meta font-medium text-ink-subtle">
            {t.categories.userSection}
          </Text>

          {hasAnyFolder ? (
            <View className="overflow-hidden rounded-xl bg-surface">
              {rows.map((node) => (
                <FolderRow
                  key={node.id}
                  node={node}
                  expanded={expanded.has(node.id)}
                  onToggle={() => toggle(node.id)}
                  onOpen={() => openFolder(node)}
                  onActions={() => setActionFor(node)}
                  onPickIcon={() => setIconFor(node)}
                />
              ))}
            </View>
          ) : (
            <View className="rounded-xl bg-surface px-4 py-6">
              <Text className="text-label text-ink">{t.categories.emptyUserTitle}</Text>
              <Text className="mt-1 text-meta text-ink-subtle">
                {t.categories.emptyUserDescription}
              </Text>
            </View>
          )}

          <Text className="mt-3 text-meta text-ink-subtle">{t.categories.deleteHint}</Text>
        </ScrollView>
      )}

      {/* Same floating button as the feed (v3 requirement: "新增分类的按钮改为和
          首页一样"). It floats over the tree, so nothing is reserved for it at the
          bottom of the scroll view. */}
      <Fab
        onPress={() => {
          hapticSelection();
          setDialog({ mode: "create", parent: null });
        }}
        bottom={insets.bottom + 16}
      />

      <ActionSheet
        visible={actionFor !== null}
        title={actionFor?.name ?? ""}
        onClose={() => setActionFor(null)}
        actions={
          actionFor === null
            ? []
            : [
                {
                  label: t.categories.newChildAction,
                  onPress: () => setDialog({ mode: "create", parent: actionFor }),
                },
                {
                  label: t.categories.renameAction,
                  onPress: () => setDialog({ mode: "rename", node: actionFor }),
                },
                {
                  label: t.categories.moveAction,
                  onPress: () => setMoving(actionFor),
                },
                {
                  label: t.categories.deleteAction,
                  destructive: true,
                  onPress: () => confirmDelete(actionFor),
                },
              ]
        }
      />

      <FolderNameDialog
        visible={dialog !== null}
        title={
          dialog?.mode === "rename"
            ? t.categories.renameTitle
            : dialog?.mode === "create" && dialog.parent !== null
              ? t.categories.newChildTitle
              : t.categories.createTitle
        }
        initialName={dialog?.mode === "rename" ? dialog.node.name : ""}
        submitLabel={dialog?.mode === "rename" ? t.folders.renameSubmit : t.folders.createSubmit}
        onClose={() => setDialog(null)}
        onSubmit={(name) =>
          dialog?.mode === "rename" ? onRename(dialog.node, name) : onCreate(name)
        }
      />

      <IconPickerSheet
        visible={iconFor !== null}
        title={iconFor?.name ?? ""}
        selected={iconFor?.icon ?? null}
        onClose={() => setIconFor(null)}
        onSelect={(glyph) => {
          const target = iconFor;
          setIconFor(null);
          if (target === null) {
            return;
          }
          void (async () => {
            try {
              await setFolderIcon(target.id, glyph);
              hapticSuccess();
              await load();
            } catch {
              hapticError();
              show({
                kind: "failed",
                text: t.categories.iconSaveFailed,
                actionLabel: t.common.retry,
                onAction: () => setIconFor(target),
              });
            }
          })();
        }}
      />

      <MoveDialog
        node={moving}
        tree={tree}
        onClose={() => setMoving(null)}
        onConfirm={(parentId) => {
          const node = moving;
          setMoving(null);
          if (node !== null) {
            void runMove(node, parentId);
          }
        }}
      />
    </View>
  );
}

function SystemRow({
  icon,
  label,
  count,
  bordered = false,
  onPress,
}: {
  readonly icon: "bookmark-outline" | "archive-outline";
  readonly label: string;
  readonly count: number;
  readonly bordered?: boolean;
  readonly onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label + "，" + t.categories.count(count)}
      onPress={onPress}
      className={
        "min-h-14 flex-row items-center px-4 active:bg-sunken " +
        (bordered ? "border-b border-line " : "")
      }
    >
      <Ionicons name={icon} size={20} color={colors.inkSubtle} />
      <Text className="ml-3 flex-1 text-label text-ink" numberOfLines={1}>
        {label}
      </Text>
      <Text className="ml-2 text-label text-ink-muted">{t.categories.count(count)}</Text>
      <Ionicons
        name="chevron-forward"
        size={20}
        color={colors.inkSubtle}
        style={{ marginLeft: 4 }}
      />
    </Pressable>
  );
}

/**
 * One tree row: indentation, expand arrow, name, count, overflow menu.
 *
 * The arrow and the name are two targets on purpose: tapping the name opens the
 * category (the common case), tapping the arrow expands it (the tree case). One
 * shared target would have to guess, and guessing wrong on a 56 pt row is worse
 * than one extra hit area.
 */
function FolderRow({
  node,
  expanded,
  onToggle,
  onOpen,
  onActions,
  onPickIcon,
}: {
  readonly node: FolderTreeNode;
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly onOpen: () => void;
  readonly onActions: () => void;
  readonly onPickIcon: () => void;
}) {
  const colors = useColors();
  const hasChildren = node.children.length > 0;

  return (
    <View className="flex-row items-center bg-surface">
      {/*
        Pure indentation, no connector lines (v3 requirement: "分类不要显示树状
       线"). Depth also tints the row: a nested name is drawn in the secondary ink
        so the eye reads the level even where the indent is only 20 pt.
      */}
      <View style={{ width: node.depth * 20 }} />
      {hasChildren ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={
            expanded ? t.categories.collapseA11y(node.name) : t.categories.expandA11y(node.name)
          }
          hitSlop={hitSlop}
          onPress={onToggle}
          className="h-11 w-8 items-center justify-center active:opacity-70"
        >
          <Ionicons
            name="chevron-forward"
            size={16}
            color={colors.inkSubtle}
            style={{ transform: [{ rotate: expanded ? "90deg" : "0deg" }] }}
          />
        </Pressable>
      ) : (
        <View className="h-11 w-8" />
      )}

      {/*
        The icon is its own target: tapping it opens the picker, tapping anywhere
        else opens the category. That is the one place a row needs two gestures,
        and the icon is small enough (24 pt + hitSlop) that a mistap is unlikely.
      */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.categories.changeIconA11y(node.name)}
        hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
        onPress={onPickIcon}
        className="mr-1 h-11 w-9 items-center justify-center rounded-md active:bg-sunken"
      >
        <FolderIcon icon={node.icon} />
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={node.name + "，" + t.categories.count(node.totalItemCount)}
        onPress={onOpen}
        className="min-h-14 flex-1 flex-row items-center active:opacity-70"
      >
        <Text
          className={"flex-1 text-label " + (node.depth === 0 ? "text-ink" : "text-ink-muted")}
          numberOfLines={1}
        >
          {node.name}
        </Text>
        <Text className="ml-2 text-meta text-ink-subtle">
          {t.categories.count(node.totalItemCount)}
        </Text>
      </Pressable>

      <IconButton
        icon="ellipsis-horizontal"
        label={t.categories.rowActionsA11y(node.name)}
        size={20}
        onPress={onActions}
      />
    </View>
  );
}

/**
 * Destination picker for "move".
 *
 * The moved category and its whole subtree are listed but disabled: moveFolder()
 * rejects a cycle, and offering a choice that can only fail is worse than not
 * offering it at all.
 */
function MoveDialog({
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
