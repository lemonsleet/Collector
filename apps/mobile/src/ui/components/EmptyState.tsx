import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { t } from "../../i18n/copy";
import { Button } from "./Button";

export interface EmptyAction {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: "primary" | "text";
}

interface EmptyStateProps {
  readonly variant: "feed" | "search";
  readonly title: string;
  readonly description?: string;
  readonly actions: readonly EmptyAction[];
  readonly collapsible?: { readonly label: string; readonly content: string };
}

export function EmptyState({
  variant,
  title,
  description,
  actions,
  collapsible,
}: EmptyStateProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <View
      className="flex-1 items-center justify-center px-5 py-8"
      accessibilityLabel={variant === "feed" ? t.feed.emptyA11y : t.feed.emptySearchA11y}
    >
      <Text className="text-center text-heading text-ink" accessibilityRole="header">
        {title}
      </Text>
      {description !== undefined ? (
        <Text className="mt-2 text-center text-body text-ink-muted">{description}</Text>
      ) : null}

      <View className="mt-6 items-center">
        {actions.map((action) =>
          action.variant === "text" ? (
            <Pressable
              key={action.label}
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              onPress={action.onPress}
              className="mt-4 active:opacity-70"
            >
              <Text className="text-label text-accent">{action.label}</Text>
            </Pressable>
          ) : (
            <Button
              key={action.label}
              label={action.label}
              onPress={action.onPress}
              variant="primary"
              className="min-w-[160px]"
            />
          ),
        )}

        {collapsible !== undefined ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            onPress={() => setExpanded((value) => !value)}
            className="mt-4 active:opacity-70"
          >
            <Text className="text-label text-accent">{collapsible.label}</Text>
          </Pressable>
        ) : null}
      </View>

      {expanded && collapsible !== undefined ? (
        <Text className="mt-4 self-stretch text-left text-meta text-ink-subtle">
          {collapsible.content}
        </Text>
      ) : null}
    </View>
  );
}
