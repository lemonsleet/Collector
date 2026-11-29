import { useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";

import { t } from "../../i18n/copy";
import { useColors } from "../useColors";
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
  /**
   * Secondary help shown behind a text action ("分享面板里没有？").
   *
   * It opens a MODAL, not an inline expander: the help is four lines of
   * instructions, and expanding it inside the empty state pushed the primary
   * button off-centre and made the page jump. A dialog also gives the text a
   * proper title and a way out ("Got it"), which an inline block has nowhere to
   * put.
   */
  readonly collapsible?: { readonly label: string; readonly content: string };
}

export function EmptyState({
  variant,
  title,
  description,
  actions,
  collapsible,
}: EmptyStateProps) {
  const colors = useColors();
  const [helpOpen, setHelpOpen] = useState(false);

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
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            onPress={() => setHelpOpen(true)}
            className="mt-4 active:opacity-70"
          >
            <Text className="text-label text-accent">{collapsible.label}</Text>
          </Pressable>
        ) : null}
      </View>

      {collapsible !== undefined ? (
        <Modal
          visible={helpOpen}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setHelpOpen(false)}
        >
          <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: 24 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.common.close}
              onPress={() => setHelpOpen(false)}
              className="absolute inset-0 bg-overlay"
            />
            <View className="rounded-xl bg-surface p-5">
              <Text className="text-heading text-ink" accessibilityRole="header">
                {collapsible.label}
              </Text>
              <ScrollView style={{ maxHeight: 260 }} className="mt-3">
                <Text className="text-body text-ink-muted">{collapsible.content}</Text>
              </ScrollView>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.common.gotIt}
                onPress={() => setHelpOpen(false)}
                className="mt-4 h-11 items-center justify-center rounded-md bg-accent active:bg-accent-pressed"
              >
                <Text className="text-label" style={{ color: colors.inkInverse }}>
                  {t.common.gotIt}
                </Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}
