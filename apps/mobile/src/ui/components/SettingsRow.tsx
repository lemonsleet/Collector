import Ionicons from "@expo/vector-icons/Ionicons";
import type { ReactNode } from "react";
import { Pressable, Switch, Text, View } from "react-native";

import { useColors } from "../useColors";

export type SettingsRowVariant = "nav" | "value" | "toggle" | "action" | "select";

interface SettingsRowProps {
  readonly variant: SettingsRowVariant;
  readonly label: string;
  /** Right-side value; a status such as "not configured" is also announced in the label. */
  readonly value?: string;
  readonly description?: string;
  readonly leadingIcon?: ReactNode;
  readonly onPress?: () => void;
  readonly toggle?: { readonly value: boolean; readonly onChange: (next: boolean) => void };
  readonly selected?: boolean;
  readonly destructive?: boolean;
  readonly disabled?: boolean;
  readonly bordered?: boolean;
  readonly className?: string;
}

/**
 * One settings row (COMPONENTS §12). Used by P6 and by the P7 provider list so
 * both screens share one interaction and one accessibility contract.
 */
export function SettingsRow({
  variant,
  label,
  value,
  description,
  leadingIcon,
  onPress,
  toggle,
  selected = false,
  destructive = false,
  disabled = false,
  bordered = false,
  className,
}: SettingsRowProps) {
  const colors = useColors();
  const containerClass =
    "min-h-14 flex-row items-center bg-surface px-4 " +
    (bordered ? "border-b border-line " : "") +
    (className ?? "");
  const labelClass =
    "text-label " + (destructive ? "text-danger" : disabled ? "text-ink-disabled" : "text-ink");
  const accessibleLabel =
    value !== undefined && (variant === "nav" || variant === "value" || variant === "select")
      ? label + "，" + value
      : label;

  if (variant === "toggle") {
    return (
      <View
        className={containerClass}
        accessible
        accessibilityRole="switch"
        accessibilityState={{ checked: toggle?.value ?? false, disabled }}
        accessibilityLabel={label}
      >
        <Text className={labelClass}>{label}</Text>
        <View className="flex-1" />
        <Switch
          value={toggle?.value ?? false}
          onValueChange={(next) => toggle?.onChange(next)}
          disabled={disabled || toggle === undefined}
          trackColor={{ false: colors.lineStrong, true: colors.accent }}
          thumbColor={colors.surface}
          accessibilityLabel={label}
        />
      </View>
    );
  }

  const right =
    variant === "nav" || variant === "select" ? (
      <View className="ml-2 flex-row items-center">
        {value !== undefined ? (
          <Text className="mr-1 text-label text-ink-muted" numberOfLines={1}>
            {value}
          </Text>
        ) : null}
        {variant === "select" && selected ? (
          <Ionicons name="checkmark" size={16} color={colors.accent} />
        ) : variant === "nav" ? (
          <Ionicons name="chevron-forward" size={20} color={colors.inkSubtle} />
        ) : null}
      </View>
    ) : variant === "action" ? (
      <View className="ml-2 flex-row items-center">
        {value !== undefined ? (
          <Text className="mr-1 text-label text-ink-muted" numberOfLines={1}>
            {value}
          </Text>
        ) : null}
        <Ionicons name="chevron-forward" size={20} color={colors.inkSubtle} />
      </View>
    ) : value !== undefined ? (
      <Text className="ml-2 text-label text-ink-muted" numberOfLines={1}>
        {value}
      </Text>
    ) : null;

  if (variant === "value") {
    return (
      <View className={containerClass} accessible accessibilityRole="text" accessibilityLabel={accessibleLabel}>
        <Text className={labelClass}>{label}</Text>
        <View className="flex-1" />
        {right}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected: variant === "select" ? selected : undefined }}
      accessibilityLabel={accessibleLabel}
      disabled={disabled}
      onPress={onPress}
      className={containerClass + (disabled ? "" : " active:bg-sunken")}
    >
      {leadingIcon !== undefined ? <View className="mr-3">{leadingIcon}</View> : null}
      <View className="flex-1">
        <Text className={labelClass}>{label}</Text>
        {description !== undefined ? (
          <Text className="mt-0.5 text-meta text-ink-subtle" numberOfLines={2}>
            {description}
          </Text>
        ) : null}
      </View>
      {right}
    </Pressable>
  );
}
