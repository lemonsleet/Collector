import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text, View } from "react-native";

import { t } from "../../i18n/copy";
import { useColors } from "../useColors";

interface SearchBarProps {
  /** Without onActivate the bar is a non-interactive placeholder. */
  readonly onActivate?: () => void;
  readonly placeholder?: string;
  /** Last query kept after leaving search mode; shown as text so it survives cancel. */
  readonly value?: string;
  readonly className?: string;
}

export function SearchBar({ onActivate, placeholder, value, className }: SearchBarProps) {
  const colors = useColors();
  // Resolved here, not as a default parameter: a default would freeze the copy
  // of whichever locale was active at module load.
  const shownPlaceholder = placeholder ?? t.feed.searchPlaceholder;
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
          {shownPlaceholder}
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
        accessibilityLabel={t.feed.searchA11y}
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
      accessibilityLabel={
        keptQuery === null ? t.feed.searchA11y : t.feed.searchWithQuery(keptQuery)
      }
      accessibilityHint={t.feed.searchHint}
    >
      {content}
    </Pressable>
  );
}
