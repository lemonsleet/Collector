import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, TextInput, View } from "react-native";

import { t } from "../../i18n/copy";
import { useColors } from "../useColors";

interface SearchInputProps {
  readonly value: string;
  readonly onChangeText: (text: string) => void;
  readonly onSubmit: () => void;
  readonly onClear: () => void;
  readonly autoFocus?: boolean;
  readonly className?: string;
}

/** Active search field for the P3 state (Feed stays mounted underneath). */
export function SearchInput({
  value,
  onChangeText,
  onSubmit,
  onClear,
  autoFocus = false,
  className,
}: SearchInputProps) {
  const colors = useColors();

  return (
    <View className={"h-11 flex-row items-center rounded-md bg-sunken px-3 " + (className ?? "")}>
      <Ionicons name="search" size={20} color={colors.inkSubtle} accessible={false} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        placeholder={t.feed.searchPlaceholder}
        placeholderTextColor={colors.inkSubtle}
        autoFocus={autoFocus}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        accessibilityLabel={t.feed.searchKeywordA11y}
        className="ml-2 flex-1 text-body text-ink"
        style={{ minHeight: 44, paddingVertical: 0, textAlignVertical: "center" }}
      />
      {value.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.feed.clearSearchA11y}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          onPress={onClear}
          className="ml-1 h-11 w-11 items-center justify-center active:opacity-70"
        >
          <Ionicons name="close-circle" size={18} color={colors.inkSubtle} />
        </Pressable>
      ) : null}
    </View>
  );
}
