import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Pressable, TextInput, View } from "react-native";

import { t } from "../../i18n/copy";
import { useColors } from "../useColors";

/** After revealing the key the field hides itself again (COMPONENTS §13). */
const AUTO_HIDE_MS = 5_000;

interface KeyInputProps {
  readonly value: string;
  readonly onChangeText: (text: string) => void;
  readonly state?: "default" | "error";
  readonly alreadyConfigured?: boolean;
  readonly disabled?: boolean;
  readonly className?: string;
}

/**
 * API key field: masked by default, revealable for a few seconds, never
 * prefilled with the stored key (the placeholder only says one exists).
 */
export function KeyInput({
  value,
  onChangeText,
  state = "default",
  alreadyConfigured = false,
  disabled = false,
  className,
}: KeyInputProps) {
  const colors = useColors();
  const [revealed, setRevealed] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!revealed) {
      return;
    }
    const handle = setTimeout(() => setRevealed(false), AUTO_HIDE_MS);
    return () => clearTimeout(handle);
  }, [revealed]);

  const borderClass = state === "error" ? "border-danger" : focused ? "border-accent" : "border-line-strong";

  return (
    <View
      className={
        "h-11 flex-row items-center rounded-md border bg-surface px-3 " +
        borderClass +
        " " +
        (className ?? "")
      }
    >
      <TextInput
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={!revealed}
        placeholder={
          alreadyConfigured ? t.detail.keyConfiguredPlaceholder : t.detail.keyPlaceholder
        }
        placeholderTextColor={colors.inkSubtle}
        editable={!disabled}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        autoComplete="off"
        textContentType="none"
        importantForAutofill="no"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        accessibilityLabel={t.detail.keyA11y}
        accessibilityHint={t.detail.keyHint}
        className={
          "flex-1 text-body " + (disabled ? "text-ink-disabled" : "text-ink")
        }
        style={{ minHeight: 44 }}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={revealed ? t.detail.hideKeyA11y : t.detail.showKeyA11y}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        onPress={() => setRevealed((current) => !current)}
        className="ml-2 min-h-11 min-w-11 items-center justify-center active:opacity-70"
      >
        <Ionicons
          name={revealed ? "eye-off-outline" : "eye-outline"}
          size={20}
          color={colors.inkMuted}
        />
      </Pressable>
    </View>
  );
}
