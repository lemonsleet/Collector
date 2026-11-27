import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text, View } from "react-native";

import { t } from "../../i18n/copy";
import { useColors } from "../useColors";

interface OfflineBannerAction {
  readonly label: string;
  readonly onPress: () => void;
}

interface OfflineBannerProps {
  readonly variant: "offline" | "ai-missing" | "jobs";
  readonly text: string;
  readonly action?: OfflineBannerAction;
  readonly onDismiss?: () => void;
  readonly expanded?: boolean;
  readonly onToggleExpand?: () => void;
  /** Expanded job summary lines; each is already user-facing copy. */
  readonly jobLines?: readonly string[];
}

export function OfflineBanner({
  variant,
  text,
  action,
  onDismiss,
  expanded = false,
  onToggleExpand,
  jobLines,
}: OfflineBannerProps) {
  const colors = useColors();

  if (variant === "ai-missing") {
    return (
      <View style={{ minHeight: 44 }} className="flex-row items-center bg-warn-soft px-4">
        <Text className="flex-1 text-meta text-warn" numberOfLines={2}>
          {text}
        </Text>
        {action !== undefined ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            onPress={action.onPress}
            className="ml-2 active:opacity-70"
          >
            <Text className="text-meta text-ink">{action.label}</Text>
          </Pressable>
        ) : null}
        {onDismiss !== undefined ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.common.dismissA11y}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            onPress={onDismiss}
            className="ml-1 h-11 w-11 items-center justify-center active:opacity-70"
          >
            <Ionicons name="close" size={20} color={colors.inkMuted} />
          </Pressable>
        ) : null}
      </View>
    );
  }

  if (variant === "offline") {
    return (
      <View style={{ height: 32 }} className="justify-center bg-sunken px-4">
        <Text className="text-meta text-ink-muted" numberOfLines={1}>
          {text}
        </Text>
      </View>
    );
  }

  return (
    <View className="border-b border-line bg-canvas">
      <View style={{ height: 32 }} className="flex-row items-center px-4">
        <Text className="flex-1 text-meta text-ink-muted" numberOfLines={1}>
          {text}
        </Text>
        {onToggleExpand !== undefined ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={expanded ? t.feed.collapseJobs : t.feed.expandJobs}
            accessibilityState={{ expanded }}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            onPress={onToggleExpand}
            className="h-11 w-11 items-center justify-center active:opacity-70"
          >
            <Ionicons
              name={expanded ? "chevron-up" : "chevron-down"}
              size={20}
              color={colors.inkMuted}
            />
          </Pressable>
        ) : null}
      </View>
      {expanded && jobLines !== undefined ? (
        <View className="pb-2">
          {jobLines.map((line) => (
            <Text key={line} className="px-4 text-meta text-ink-subtle">
              {line}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}
