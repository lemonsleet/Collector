import { useState } from "react";
import { Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";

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
  const { height: windowHeight, fontScale } = useWindowDimensions();

  /**
   * The help text is four lines of instructions at the default font size, but it
   * is a ScrollView body inside a centred dialog. A fixed 260pt cap was tuned
   * for a 2400px phone at 1.0x; at a 2.0x system font scale the same text needs
   * roughly twice the height, and on a short screen 260pt plus the title and the
   * button no longer fit inside the dialog. Scale the cap with both the window
   * and the font scale, and keep a floor so it never collapses to a sliver.
   */
  const helpMaxHeight = Math.max(180, Math.min(260 * fontScale, windowHeight * 0.5));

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
            <View
              className="rounded-xl bg-surface p-5"
              style={{ maxHeight: windowHeight * 0.85 }}
            >
              <Text className="text-heading text-ink" accessibilityRole="header">
                {collapsible.label}
              </Text>
              <ScrollView style={{ maxHeight: helpMaxHeight }} className="mt-3">
                <Text className="text-body text-ink-muted">{collapsible.content}</Text>
              </ScrollView>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.common.gotIt}
                onPress={() => setHelpOpen(false)}
                className="mt-4 min-h-11 items-center justify-center rounded-md bg-accent px-4 py-2.5 active:bg-accent-pressed"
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
