import Ionicons from "@expo/vector-icons/Ionicons";
import { Text, View } from "react-native";

import { t } from "../../i18n/copy";
import { useColors } from "../useColors";

interface InvalidBadgeProps {
  readonly size?: "sm" | "md";
  readonly className?: string;
}

/**
 * "Invalid" marker for an item whose source says it is gone (Bilibili attr != 0).
 *
 * Deliberately neutral: the item is still a valid record the user chose to keep,
 * so this is a provenance note, not an error. It therefore uses the same
 * sunken/ink-subtle pair as StatusPill's non-error tone instead of the warn or
 * danger colors ConfidenceBadge reserves for "the summary may be wrong".
 *
 * Same shape as ConfidenceBadge (height 18, rounded-xs, icon + caption) so the
 * two read as members of one badge family.
 */
export function InvalidBadge({ size = "sm", className }: InvalidBadgeProps) {
  const colors = useColors();
  return (
    <View
      style={{ height: size === "sm" ? 18 : 22 }}
      className={
        "flex-row items-center rounded-xs bg-sunken px-1.5 " +
        (size === "md" ? "px-2 " : "") +
        (className ?? "")
      }
      accessibilityRole="text"
      accessibilityLabel={t.common.invalidA11y}
    >
      <Ionicons name="eye-off-outline" size={12} color={colors.inkSubtle} accessible={false} />
      <Text
        className="ml-1 text-caption text-ink-subtle"
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}
      >
        {t.common.invalid}
      </Text>
    </View>
  );
}
