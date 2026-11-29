import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { useState, type ComponentRef, type Ref } from "react";
import { TextInput, View, Text, type TextInputProps, type TextStyle } from "react-native";

import { notifyInputFocus } from "../keyboardFocus";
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
  /**
   * Use the sheet-aware input (gesture handling + keyboard target tracking).
   * Only valid inside a @gorhom/bottom-sheet.
   */
  readonly sheetInput?: boolean;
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
  sheetInput = false,
}: TextFieldProps) {
  const colors = useColors();
  const [focused, setFocused] = useState(false);

  const borderClass =
    state === "error" ? "border-danger" : focused ? "border-accent" : "border-line-strong";

  const sheetInputStyle: TextStyle = {
    paddingHorizontal: 12,
    paddingVertical: variant === "multiline" ? 12 : 0,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: state === "error" ? colors.danger : focused ? colors.accent : colors.lineStrong,
    backgroundColor: colors.surface,
    color: colors.ink,
    fontSize: 16,
    lineHeight: 24,
    minHeight: variant === "multiline" ? (minHeight ?? 96) : 44,
    textAlignVertical: variant === "multiline" ? "top" : "center",
  };

  return (
    <View>
      {sheetInput ? (
        <BottomSheetTextInput
          ref={inputRef as unknown as Ref<ComponentRef<typeof BottomSheetTextInput>>}
          value={value}
          onChangeText={onChangeText}
          multiline={variant === "multiline"}
          placeholder={placeholder}
          placeholderTextColor={colors.inkSubtle}
          editable={editable}
          autoFocus={autoFocus}
          maxLength={maxLength}
          onFocus={() => {
            setFocused(true);
            notifyInputFocus();
          }}
          onBlur={() => {
            setFocused(false);
            onBlur?.();
          }}
          accessibilityLabel={accessibilityLabel}
          textAlignVertical={variant === "multiline" ? "top" : "center"}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          // className does not reach this third-party component, so the same
          // visual contract as the branch below is expressed as a style.
          style={sheetInputStyle}
        />
      ) : (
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
          onFocus={() => {
            setFocused(true);
            notifyInputFocus();
          }}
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
          style={variant === "multiline" ? { minHeight: minHeight ?? 96 } : { minHeight: 44 }}
        />
      )}
      {helperText !== undefined ? (
        <Text
          className={"mt-1 text-meta " + (state === "error" ? "text-danger" : "text-ink-subtle")}
        >
          {helperText}
        </Text>
      ) : null}
    </View>
  );
}

export type TextFieldInputProps = TextInputProps;
