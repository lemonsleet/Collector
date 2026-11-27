import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { Pressable } from "react-native";

import { useColors } from "../useColors";

export type IoniconName = ComponentProps<typeof Ionicons>["name"];

interface IconButtonProps {
  readonly icon: IoniconName;
  readonly label: string;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  readonly color?: string;
  readonly size?: number;
  readonly className?: string;
}

export function IconButton({
  icon,
  label,
  onPress,
  disabled = false,
  color,
  size = 24,
  className,
}: IconButtonProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      onPress={onPress}
      className={
        "h-11 w-11 items-center justify-center rounded-full active:bg-sunken " +
        (className ?? "")
      }
    >
      <Ionicons
        name={icon}
        size={size}
        color={disabled ? colors.inkDisabled : (color ?? colors.ink)}
      />
    </Pressable>
  );
}
