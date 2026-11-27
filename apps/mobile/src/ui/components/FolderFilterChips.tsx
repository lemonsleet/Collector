import { Pressable, ScrollView, Text } from "react-native";

import type { FolderSummary } from "../../data/folderRepo";
import { t } from "../../i18n/copy";
import { selection } from "../haptics";
import { layout } from "../tokens";

interface FolderFilterChipsProps {
  readonly folders: readonly FolderSummary[];
  /** Active folder id; null means "all categories". */
  readonly selected: string | null;
  readonly onSelect: (folderId: string | null) => void;
  readonly onCreate: () => void;
}

/**
 * Second filter row under the platform chips (PRODUCT-REVIEW §8): "all" plus one
 * chip per user category with its item count, then a create affordance. With no
 * categories yet the row is only the create chip, so an empty library never shows a
 * filter that can do nothing.
 *
 * Platform and folder are independent axes and combine with AND in SQL; this
 * component owns neither, it only renders the user axis.
 */
export function FolderFilterChips({
  folders,
  selected,
  onSelect,
  onCreate,
}: FolderFilterChipsProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ flexGrow: 0, flexShrink: 0 }}
      contentContainerStyle={{
        paddingHorizontal: layout.pagePadding,
        paddingTop: 2,
        paddingBottom: 4,
        gap: 8,
      }}
      accessibilityLabel={t.feed.foldersSection}
    >
      {folders.length === 0 ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.folders.all}
          accessibilityState={{ selected: selected === null }}
          hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
          onPress={() => {
            selection();
            onSelect(null);
          }}
          style={{ minHeight: 32 }}
          className={
            "items-center justify-center rounded-full px-3 " +
            (selected === null ? "bg-ink" : "bg-sunken")
          }
        >
          <Text
            className={"text-caption " + (selected === null ? "text-ink-inverse" : "text-ink-muted")}
            numberOfLines={1}
            maxFontSizeMultiplier={1.3}
          >
            {t.folders.all}
          </Text>
        </Pressable>
      )}

      {folders.map((folder) => {
        const active = folder.id === selected;
        return (
          <Pressable
            key={folder.id}
            accessibilityRole="button"
            accessibilityLabel={t.folders.chipAccessibility(folder.name, folder.itemCount)}
            accessibilityState={{ selected: active }}
            hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
            onPress={() => {
              selection();
              onSelect(active ? null : folder.id);
            }}
            style={{ minHeight: 32 }}
            className={
              "max-w-[180px] items-center justify-center rounded-full px-3 " +
              (active ? "bg-ink" : "bg-sunken")
            }
          >
            <Text
              className={"text-caption " + (active ? "text-ink-inverse" : "text-ink-muted")}
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
            >
              {t.folders.filterChip(folder.name, folder.itemCount)}
            </Text>
          </Pressable>
        );
      })}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.folders.newAction}
        hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
        onPress={() => {
          selection();
          onCreate();
        }}
        style={{ minHeight: 32 }}
        className="items-center justify-center rounded-full border border-line-strong bg-surface px-3 active:bg-sunken"
      >
        <Text className="text-caption text-accent" numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {t.folders.newChip}
        </Text>
      </Pressable>
    </ScrollView>
  );
}
