import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t } from "../../i18n/copy";
import {
  COMMON_ICONS,
  ICON_GROUPS,
  iconsForGroup,
  searchIcons,
} from "../folderIcons";
import { selection } from "../haptics";
import { iconSize, layout } from "../tokens";
import { useColors } from "../useColors";

interface IconPickerSheetProps {
  readonly visible: boolean;
  /** Category name, shown so the sheet says what it is editing. */
  readonly title: string;
  /** Current glyph name, highlighted. */
  readonly selected: string | null;
  readonly onSelect: (glyph: string) => void;
  readonly onClose: () => void;
}

const TABS: readonly { readonly id: string; readonly label: string }[] = [
  { id: "common", label: t.icons.common },
  ...ICON_GROUPS.map((group) => ({ id: group.id, label: group.label })),
  { id: "all", label: t.icons.all },
];

/**
 * Icon picker, bottom sheet (v3 requirement: tap the row's icon to change it).
 *
 * A sheet, not an inline expander: expanding in place pushed the whole tree down,
 * so the row you were editing scrolled away from your finger. The sheet leaves the
 * list exactly where it was.
 *
 * The catalog itself lives in `src/ui/folderIcons.ts` -- search runs over all
 * 7,448 MaterialCommunityIcons glyph names, and the group tabs are a curated
 * keyword layer because the font ships no category metadata.
 */
export function IconPickerSheet({
  visible,
  title,
  selected,
  onSelect,
  onClose,
}: IconPickerSheetProps) {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const { height } = useWindowDimensions();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("common");

  const searching = query.trim().length > 0;
  const glyphs = useMemo(
    () => (searching ? searchIcons(query) : iconsForGroup(tab)),
    [query, tab, searching],
  );

  return (
    <Modal
      visible={visible}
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
          className="rounded-t-sheet bg-surface px-4 pt-3"
          style={{ height: Math.round(height * layout.iconSheetHeightRatio) }}
        >
          <View className="mb-3 h-1 w-9 self-center rounded-full bg-line-strong" />

          <View className="flex-row items-baseline justify-between">
            <Text className="text-title text-ink" accessibilityRole="header">
              {t.icons.title}
            </Text>
            <Text className="text-meta text-ink-subtle" numberOfLines={1}>
              {title}
            </Text>
          </View>

          <View className="mt-3 h-11 flex-row items-center rounded-lg bg-sunken px-3">
            <MaterialCommunityIcons name="magnify" size={iconSize.md} color={colors.inkSubtle} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t.icons.searchPlaceholder}
              placeholderTextColor={colors.inkSubtle}
              className="ml-2 flex-1 text-body text-ink"
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              accessibilityLabel={t.icons.searchPlaceholder}
            />
            {searching ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.common.close}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                onPress={() => setQuery("")}
              >
                <MaterialCommunityIcons
                  name="close-circle"
                  size={iconSize.md}
                  color={colors.inkSubtle}
                />
              </Pressable>
            ) : null}
          </View>

          {/* The tabs stay visible while searching, but dimmed: they are inert
              then (search spans the whole font), and hiding them would make the
              sheet jump when the query is cleared. */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            scrollEnabled={!searching}
            contentContainerStyle={{ gap: 8, paddingVertical: 12 }}
            style={searching ? { opacity: 0.4 } : undefined}
          >
            {TABS.map((entry) => {
              const active = !searching && entry.id === tab;
              return (
                <Pressable
                  key={entry.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  disabled={searching}
                  onPress={() => {
                    selection();
                    setTab(entry.id);
                  }}
                  className={
                    "h-8 justify-center rounded-full px-3.5 " +
                    (active ? "bg-accent-soft" : "bg-sunken")
                  }
                >
                  <Text className={"text-label " + (active ? "text-accent" : "text-ink-muted")}>
                    {entry.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {glyphs.length === 0 ? (
            <View className="flex-1 items-center justify-center px-6">
              <Text className="text-center text-body text-ink-muted">
                {t.icons.noResults(query)}
              </Text>
            </View>
          ) : (
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 16 }}>
              <View className="flex-row flex-wrap" style={{ gap: 10 }}>
                {glyphs.map((glyph) => {
                  const active = selected === glyph;
                  return (
                    <Pressable
                      key={glyph}
                      accessibilityRole="button"
                      accessibilityLabel={glyph}
                      accessibilityState={{ selected: active }}
                      onPress={() => {
                        selection();
                        onSelect(glyph);
                      }}
                      style={{ width: 48, height: 48 }}
                      className={
                        "items-center justify-center rounded-lg " +
                        (active ? "border-2 border-accent bg-accent-soft" : "bg-sunken")
                      }
                    >
                      <MaterialCommunityIcons
                        name={glyph as never}
                        size={iconSize.lg}
                        color={active ? colors.accent : colors.inkMuted}
                      />
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          )}

          <Text
            className="pt-2 text-meta text-ink-subtle"
            style={{ paddingBottom: Math.max(12, insets.bottom) }}
          >
            {t.icons.savedHint}
          </Text>
        </View>
      </View>
    </Modal>
  );
}
