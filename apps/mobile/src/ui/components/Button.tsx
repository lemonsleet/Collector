import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, Text } from "react-native";

import { t } from "../../i18n/copy";
import { useColors } from "../useColors";

type ButtonVariant = "primary" | "secondary" | "destructive";
type ButtonSize = "md" | "lg";

interface ButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly block?: boolean;
  readonly loading?: boolean;
  readonly disabled?: boolean;
  readonly leftIcon?: ReactNode;
  readonly className?: string;
}

function containerClass(variant: ButtonVariant, disabled: boolean): string {
  const base =
    "flex-row items-center justify-center rounded-md px-4 active:opacity-70";
  if (variant === "primary") {
    return disabled
      ? base + " bg-sunken"
      : base + " bg-accent active:bg-accent-pressed";
  }
  if (variant === "secondary") {
    return disabled
      ? base + " border border-line bg-surface"
      : base + " border border-line-strong bg-surface active:bg-sunken";
  }
  return base + " bg-transparent active:bg-sunken";
}

function labelClass(variant: ButtonVariant, disabled: boolean): string {
  if (disabled) {
    return "text-label text-ink-disabled";
  }
  if (variant === "primary") {
    return "text-label text-ink-inverse";
  }
  if (variant === "destructive") {
    return "text-label text-danger";
  }
  return "text-label text-ink";
}

export function Button({
  label,
  onPress,
  variant = "primary",
  size = "md",
  block = false,
  loading = false,
  disabled = false,
  leftIcon,
  className,
}: ButtonProps) {
  const colors = useColors();
  const isDisabled = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      accessibilityLabel={loading ? t.common.busyLabel(label) : label}
      disabled={isDisabled}
      onPress={onPress}
      className={
        containerClass(variant, isDisabled || disabled) +
        (block ? " w-full" : "") +
        " " +
        (className ?? "")
      }
      style={{ minHeight: size === "lg" ? 48 : 44 }}
    >
      {loading ? (
        <ActivityIndicator size="small" color={variant === "primary" ? colors.inkInverse : colors.ink} />
      ) : (
        leftIcon
      )}
      <Text
        className={labelClass(variant, isDisabled || disabled)}
        style={loading ? { marginLeft: 8 } : undefined}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export type { ButtonProps };
