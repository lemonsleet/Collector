import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { t } from "../../i18n/copy";
import { useColors } from "../useColors";
import { Button } from "./Button";

interface ErrorAction {
  readonly label?: string;
  readonly onPress: () => void;
}

interface ErrorStateProps {
  readonly variant: "full" | "inline";
  readonly title: string;
  readonly reason?: string;
  readonly detail?: string;
  readonly retry?: ErrorAction;
  readonly secondaryAction?: { readonly label: string; readonly onPress: () => void };
}

export function ErrorState({
  variant,
  title,
  reason,
  detail,
  retry,
  secondaryAction,
}: ErrorStateProps) {
  const colors = useColors();
  const [expanded, setExpanded] = useState(false);

  if (variant === "inline") {
    return (
      <View
        className="flex-row rounded-md bg-danger-soft p-3"
        accessibilityRole="text"
      >
        <Ionicons name="warning" size={16} color={colors.danger} accessible={false} />
        <View className="ml-2 flex-1">
          <Text className="text-label text-danger">{title}</Text>
          {reason !== undefined ? (
            <Text className="mt-1 text-meta text-danger">{reason}</Text>
          ) : null}
          {retry !== undefined ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={retry.onPress}
              className="mt-2 self-start active:opacity-70"
            >
              <Text className="text-label text-danger">{retry.label ?? t.common.retry}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View className="flex-1 items-center justify-center px-5 py-8" accessibilityRole="alert">
      <Text className="text-center text-heading text-ink">{title}</Text>
      {reason !== undefined ? (
        <Text className="mt-2 text-center text-body text-ink-muted">{reason}</Text>
      ) : null}

      {retry !== undefined ? (
        <Button
          label={retry.label ?? t.common.retry}
          onPress={retry.onPress}
          variant="primary"
          className="mt-6 min-w-[160px]"
        />
      ) : null}

      {secondaryAction !== undefined ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          onPress={secondaryAction.onPress}
          className="mt-4 active:opacity-70"
        >
          <Text className="text-label text-accent">{secondaryAction.label}</Text>
        </Pressable>
      ) : null}

      {detail !== undefined && detail.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          onPress={() => setExpanded((value) => !value)}
          className="mt-6 active:opacity-70"
        >
          <Text className="text-meta text-ink-subtle">{t.errors.details}</Text>
        </Pressable>
      ) : null}

      {expanded && detail !== undefined ? (
        <Text className="mt-2 text-center text-meta text-ink-subtle" selectable>
          {detail}
        </Text>
      ) : null}
    </View>
  );
}
