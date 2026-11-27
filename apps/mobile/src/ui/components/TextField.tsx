import { useState, type Ref } from "react";
import { TextInput, View, Text, type TextInputProps } from "react-native";

import { useColors } from "../useColors";

interface TextFieldProps {
  readonly value: string;
  readonly onChangeText: (text: string) => void;
  readonly variant: "single" | "multiline";
  readonly placeholder?: string;
  readonly state?: "default" | "error";
  readonly autoFocus?: boolean;
  readonly editable?: boolean;
  readonly minHeight?: number;
  readonly helperText?: string;
  readonly accessibilityLabel?: string;
  readonly onBlur?: () => void;
  readonly maxLength?: number;
  readonly className?: string;
  /** Optional handle on the inner TextInput (e.g. focus after a sheet settles). */
  readonly inputRef?: Ref<TextInput>;
}

export function TextField({
  value,
  onChangeText,
  variant,
  placeholder,
  state = "default",
  autoFocus = false,
  editable = true,
  minHeight,
  helperText,
  accessibilityLabel,
  onBlur,
  maxLength,
  className,
  inputRef,
}: TextFieldProps) {
  const colors = useColors();
  const [focused, setFocused] = useState(false);

  const borderClass =
    state === "error"
      ? "border-danger"
      : focused
        ? "border-accent"
        : "border-line-strong";

  return (
    <View>
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={onChangeText}
        multiline={variant === "multiline"}
        placeholder={placeholder}
        placeholderTextColor={colors.inkSubtle}
        editable={editable}
        autoFocus={autoFocus}
        maxLength={maxLength}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          onBlur?.();
        }}
        accessibilityLabel={accessibilityLabel}
        textAlignVertical={variant === "multiline" ? "top" : "center"}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        className={
          "rounded-md border bg-surface px-3 text-body text-ink " +
          borderClass +
          (variant === "multiline" ? " py-3 " : " ") +
          (className ?? "")
        }
        style={
          variant === "multiline"
            ? { minHeight: minHeight ?? 96 }
            : { minHeight: 44 }
        }
      />
      {helperText !== undefined ? (
        <Text
          className={
            "mt-1 text-meta " + (state === "error" ? "text-danger" : "text-ink-subtle")
          }
        >
          {helperText}
        </Text>
      ) : null}
    </View>
  );
}

export type TextFieldInputProps = TextInputProps;
