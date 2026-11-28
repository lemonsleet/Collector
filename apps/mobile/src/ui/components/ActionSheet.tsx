import { Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t } from "../../i18n/copy";
import { selection } from "../haptics";
import { useColors } from "../useColors";

export interface SheetAction {
  readonly label: string;
  readonly onPress: () => void;
  /** Destructive rows read in the danger color and are never the default. */
  readonly destructive?: boolean;
}

interface ActionSheetProps {
  readonly visible: boolean;
  readonly title: string;
  readonly actions: readonly SheetAction[];
  readonly onClose: () => void;
}

/**
 * Bottom action list for row operations (categories, tags).
 *
 * A Modal instead of Alert.alert on purpose: Android's Alert renders at most
 * three buttons, and a category row needs four (new child / rename / move /
 * delete). Keeping one implementation also keeps the accessibility contract
 * (role button, cancel row last) identical on both platforms.
 */
export function ActionSheet({ visible, title, actions, onClose }: ActionSheetProps) {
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
          className="rounded-t-2xl bg-surface px-4 pt-4"
          style={{ paddingBottom: Math.max(16, insets.bottom + 8) }}
        >
          <Text className="text-heading text-ink" numberOfLines={2} accessibilityRole="header">
            {title}
          </Text>

          <View className="mt-3 overflow-hidden rounded-xl border border-line">
            {actions.map((action, index) => (
              <Pressable
                key={action.label}
                accessibilityRole="button"
                accessibilityLabel={action.label}
                onPress={() => {
                  selection();
                  onClose();
                  action.onPress();
                }}
                className={
                  "min-h-12 justify-center bg-surface px-4 active:bg-sunken " +
                  (index < actions.length - 1 ? "border-b border-line " : "")
                }
              >
                <Text className={"text-label " + (action.destructive ? "text-danger" : "text-ink")}>
                  {action.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.common.cancel}
            onPress={onClose}
            className="mt-3 min-h-12 items-center justify-center rounded-xl bg-sunken active:opacity-70"
          >
            <Text className="text-label text-ink" style={{ color: colors.ink }}>
              {t.common.cancel}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
