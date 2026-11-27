import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text, View } from "react-native";

import { useColors } from "../useColors";

interface SearchBarProps {
  /** A slice has no search yet; without onActivate the bar is a non-interactive placeholder. */
  readonly onActivate?: () => void;
  readonly placeholder?: string;
  readonly className?: string;
}

export function SearchBar({
  onActivate,
  placeholder = "搜索标题、摘要、备注",
  className,
}: SearchBarProps) {
  const colors = useColors();
  const content = (
    <>
      <Ionicons name="search" size={20} color={colors.inkSubtle} accessible={false} />
      <Text className="ml-2 flex-1 text-body text-ink-subtle" numberOfLines={1}>
        {placeholder}
      </Text>
    </>
  );

  const barClass =
    "h-11 flex-row items-center rounded-md bg-sunken px-3 " + (className ?? "");

  if (onActivate === undefined) {
    return (
      <View
        className={barClass}
        accessibilityRole="search"
        accessibilityLabel="搜索"
        accessibilityState={{ disabled: true }}
      >
        {content}
      </View>
    );
  }

  return (
    <Pressable
      className={barClass + " active:opacity-70"}
      onPress={onActivate}
      accessibilityRole="button"
      accessibilityLabel="搜索"
      accessibilityHint="搜索标题、摘要和备注"
    >
      {content}
    </Pressable>
  );
}
