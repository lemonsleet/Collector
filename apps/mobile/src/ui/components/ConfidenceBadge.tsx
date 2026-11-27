import Ionicons from "@expo/vector-icons/Ionicons";
import { Text, View } from "react-native";

import { t } from "../../i18n/copy";
import { useColors } from "../useColors";

interface ConfidenceBadgeProps {
  readonly variant?: "low";
  readonly size?: "sm" | "md";
  readonly className?: string;
}

/** M1 has a single low-confidence tier; high confidence shows no badge (SPEC 9.1). */
export function ConfidenceBadge({ size = "sm", className }: ConfidenceBadgeProps) {
  const colors = useColors();
  return (
    <View
      style={{ height: size === "sm" ? 18 : 22 }}
      className={
        "flex-row items-center rounded-xs bg-warn-soft px-1.5 " +
        (size === "md" ? "border border-warn/30 px-2 " : "") +
        (className ?? "")
      }
      accessibilityRole="text"
      accessibilityLabel={t.item.confidenceLowA11y}
    >
      <Ionicons name="warning" size={12} color={colors.warn} accessible={false} />
      <Text
        className="ml-1 text-caption text-warn"
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}
      >
        {t.item.stateSummaryLow}
      </Text>
    </View>
  );
}
