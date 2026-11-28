import Ionicons from "@expo/vector-icons/Ionicons";
import { Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t } from "../../i18n/copy";
import { selection } from "../haptics";
import { iconSize } from "../tokens";
import { useColors } from "../useColors";

export interface QuickAction {
  readonly id: string;
  readonly label: string;
  readonly icon: keyof typeof Ionicons.glyphMap;
  /** A short right-hand value ("Tech › Databases", "sqlite · databases"). */
  readonly detail?: string;
  readonly onPress: () => void;
}

interface QuickActionSheetProps {
  readonly visible: boolean;
  /** Item title, so the sheet names what it is about to change. */
  readonly title: string;
  /** "YouTube · Query Planning Weekly · 24:18" under the title. */
  readonly subtitle?: string;
  readonly actions: readonly QuickAction[];
  readonly onClose: () => void;
}

/**
 * The card's ⋯ sheet (v3 requirement: quick actions without opening the item).
 *
 * Deliberately has no delete row. Deleting lives at the bottom of the edit screen,
 * one deliberate scroll away: the feed is a place people swipe through, and a
 * destructive action two taps from a scrolling finger is a data-loss bug waiting
 * to happen (owner decision, 2026-11-28).
 *
 * Rows carry their current value on the right ("Edit tags  sqlite · databases")
 * because the sheet's job is to let the user change something they can see, not to
 * make them open a second screen to find out what it currently is.
 */
export function QuickActionSheet({
  visible,
  title,
  subtitle,
  actions,
  onClose,
}: QuickActionSheetProps) {
  const insets = useSafeAreaInsets();
  const colors = useColors();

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
          style={{ paddingBottom: Math.max(16, insets.bottom + 8) }}
        >
          <View className="mb-4 h-1 w-9 self-center rounded-full bg-line-strong" />

          <Text className="text-heading text-ink" numberOfLines={2} accessibilityRole="header">
            {title}
          </Text>
          {subtitle !== undefined ? (
            <Text className="mt-1 text-meta text-ink-subtle" numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}

          <View className="mt-4">
            {actions.map((action) => (
              <Pressable
                key={action.id}
                accessibilityRole="button"
                accessibilityLabel={
                  action.detail === undefined ? action.label : action.label + ", " + action.detail
                }
                onPress={() => {
                  selection();
                  onClose();
                  action.onPress();
                }}
                className="min-h-14 flex-row items-center rounded-lg px-2 active:bg-sunken"
              >
                <Ionicons name={action.icon} size={iconSize.lg} color={colors.inkMuted} />
                <Text className="ml-3 flex-1 text-label text-ink">{action.label}</Text>
                {action.detail !== undefined ? (
                  <Text className="ml-2 max-w-[50%] text-meta text-ink-subtle" numberOfLines={1}>
                    {action.detail}
                  </Text>
                ) : null}
              </Pressable>
            ))}
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.common.cancel}
            onPress={onClose}
            className="mt-3 min-h-12 items-center justify-center rounded-lg bg-sunken active:opacity-70"
          >
            <Text className="text-label text-ink">{t.common.cancel}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
