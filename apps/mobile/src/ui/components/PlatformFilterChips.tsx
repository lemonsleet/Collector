import type { PlatformDef } from "@collector/core";
import { Pressable, ScrollView, Text } from "react-native";

import { t } from "../../i18n/copy";
import { selection } from "../haptics";
import { platformLabel } from "../itemView";
import { layout } from "../tokens";

interface PlatformFilterChipsProps {
  readonly defs: readonly PlatformDef[];
  /** Active registry id; null means "all". */
  readonly selected: string | null;
  readonly onSelect: (platform: string | null) => void;
}

interface ChipItem {
  readonly id: string | null;
  readonly label: string;
}

/**
 * Feed platform chips (PRODUCT-REVIEW §3, §7.4): "all" plus one chip per ENABLED
 * registry row, in sortOrder. Nothing is hardcoded here -- adding a platform row
 * adds its chip, disabling the row removes it, and both happen without touching
 * this file.
 *
 * Selected state is the neutral inverse (`bg-ink` + `text-ink-inverse`), not
 * accent: the Feed already spends its single accent on the FAB (SPEC §2.3-2).
 */
export function PlatformFilterChips({ defs, selected, onSelect }: PlatformFilterChipsProps) {
  const items: ChipItem[] = [
    { id: null, label: t.feed.allPlatforms },
    ...defs
      .filter((def) => def.enabled)
      .map((def) => ({ id: def.id, label: platformLabel(def.id, defs) })),
  ];

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      // ScrollView's horizontal base style is flexGrow/flexShrink 1: inside the
      // feed's column it would otherwise stretch and squeeze the list.
      style={{ flexGrow: 0, flexShrink: 0 }}
      contentContainerStyle={{
        paddingHorizontal: layout.pagePadding,
        paddingTop: 8,
        paddingBottom: 4,
        gap: 8,
      }}
      accessibilityLabel={t.feed.platformFilterA11y}
    >
      {items.map((item) => {
        const active = item.id === selected;
        return (
          <Pressable
            key={item.id ?? "all"}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: active }}
            hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
            onPress={() => {
              selection();
              onSelect(item.id);
            }}
            style={{ minHeight: 32 }}
            className={
              "items-center justify-center rounded-full px-3 " + (active ? "bg-ink" : "bg-sunken")
            }
          >
            <Text
              className={"text-caption " + (active ? "text-ink-inverse" : "text-ink-muted")}
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
            >
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
