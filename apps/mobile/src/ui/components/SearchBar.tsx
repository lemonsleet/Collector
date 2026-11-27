import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text, View } from "react-native";

import { useColors } from "../useColors";

interface SearchBarProps {
  /** Without onActivate the bar is a non-interactive placeholder. */
  readonly onActivate?: () => void;
  readonly placeholder?: string;
  /** Last query kept after leaving search mode; shown as text so it survives cancel. */
  readonly value?: string;
  readonly className?: string;
}

export function SearchBar({
  onActivate,
  placeholder = "搜索标题、摘要、备注",
  value,
  className,
}: SearchBarProps) {
  const colors = useColors();
  const keptQuery = value !== undefined && value.length > 0 ? value : null;

  const content = (
    <>
      <Ionicons name="search" size={20} color={colors.inkSubtle} accessible={false} />
      {keptQuery !== null ? (
        <Text className="ml-2 flex-1 text-body text-ink" numberOfLines={1}>
          {keptQuery}
        </Text>
      ) : (
        <Text className="ml-2 flex-1 text-body text-ink-subtle" numberOfLines={1}>
          {placeholder}
        </Text>
      )}
    </>
  );

  const barClass = "h-11 flex-row items-center rounded-md bg-sunken px-3 " + (className ?? "");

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
      accessibilityLabel={keptQuery === null ? "搜索" : "搜索：" + keptQuery}
      accessibilityHint="搜索标题、摘要和备注"
    >
      {content}
    </Pressable>
  );
}
