import type { Platform, Snippet } from "@collector/core";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Image, Pressable, Text, View } from "react-native";

import { t } from "../../i18n/copy";
import { usePlatformStore } from "../../state/platformStore";
import { relativeTime } from "../format";
import { platformLabel, statePhrase, type ItemCardState } from "../itemView";
import { elevationFor, iconSize, layout } from "../tokens";
import { useColors, useIsDark } from "../useColors";
import { ConfidenceBadge } from "./ConfidenceBadge";
import { InvalidBadge } from "./InvalidBadge";
import { PulsingDots } from "./PulsingDots";
import { TagRail } from "./TagRail";

interface ItemCardProps {
  readonly state: ItemCardState;
  readonly title: string;
  readonly domain?: string;
  readonly coverUrl?: string | null;
  readonly summary?: string | null;
  /**
   * Search hit context (P3). When present it replaces the summary slot and the
   * match is highlighted; the UI decides the style because core only splits the
   * text into before / match / after.
   */
  readonly snippet?: Snippet | null;
  readonly platform: Platform;
  readonly savedAt: number;
  /** Confirmed tag names, rendered as a scrolling rail in the meta row. */
  readonly tags?: readonly string[];
  /**
   * Source metadata says the item is gone (Bilibili attr != 0). Rendered as a
   * neutral invalid badge; the card is otherwise unchanged because the record is
   * still the user's (PRODUCT: mark, do not clean up).
   */
  readonly invalid?: boolean;
  readonly onPress: () => void;
  /**
   * Optional secondary gesture. The Feed uses it to enter batch selection; the
   * card itself does not change appearance for it.
   */
  readonly onLongPress?: () => void;
  /** Opens the quick-action sheet. Omitted while batch-selecting. */
  readonly onMore?: () => void;
  readonly onConfigureAi?: () => void;
  readonly className?: string;
}

/**
 * Feed card, direction B "Darkroom" (docs/ui/v2-directions/b-anfang).
 *
 * The shape is driven by one rule: the cover is the only light source, so it
 * bleeds to the card's top edge and the text sits under it, on the raised
 * surface. No border: in the dark the surface step (1.25:1) already separates the
 * card from the canvas, and a border would draw a second, competing edge.
 *
 * The 6 states still exist and still differ only inside the text block, so a card
 * never changes height because of what state it is in -- that is what keeps the
 * list rhythm stable while items are being enriched.
 */
export function ItemCard({
  state,
  title,
  domain,
  coverUrl,
  summary,
  snippet,
  platform,
  savedAt,
  tags,
  invalid = false,
  onPress,
  onLongPress,
  onMore,
  onConfigureAi,
  className,
}: ItemCardProps) {
  const dark = useIsDark();
  const colors = useColors();
  // Same registry the chip uses: the accessibility label must match the visible
  // platform even after a platform is renamed in the platforms table.
  const defs = usePlatformStore((store) => store.defs);
  const label = platformLabel(platform, defs);
  const showCover = coverUrl !== null && coverUrl !== undefined && coverUrl.length > 0;
  const coverIsPlaceholder =
    state === "enriching_placeholder" || state === "title_only" || !showCover;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t.item.a11y(
        title,
        label,
        relativeTime(savedAt),
        statePhrase(state),
        invalid,
      )}
      onPress={onPress}
      onLongPress={onLongPress}
      style={elevationFor("card", dark)}
      className={"overflow-hidden rounded-xl bg-surface active:opacity-70 " + (className ?? "")}
    >
      <View
        style={{ height: layout.cardCoverHeight }}
        className="w-full items-center justify-center bg-sunken"
      >
        {coverIsPlaceholder ? (
          <Text className="px-4 text-center text-meta text-ink-subtle" numberOfLines={2}>
            {domain !== undefined && domain.length > 0 ? domain : label}
          </Text>
        ) : (
          <Image
            source={{ uri: coverUrl }}
            style={{ width: "100%", height: "100%" }}
            resizeMode="cover"
          />
        )}
      </View>

      <View className="p-4">
        {/*
          One row, title and the more button: the button is a sibling of the text
          block, not an overlay, so it can never cover the title, the summary or
          the tag rail no matter how long the title gets.
        */}
        <View className="flex-row items-start">
          <Text className="flex-1 text-heading text-ink" numberOfLines={2}>
            {title}
          </Text>
          {onMore !== undefined ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.menu.title}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              onPress={(event) => {
                event.stopPropagation();
                onMore();
              }}
              className="-mr-2 ml-2 h-8 w-8 items-center justify-center rounded-full active:bg-sunken"
            >
              <Ionicons name="ellipsis-horizontal" size={iconSize.md} color={colors.inkSubtle} />
            </Pressable>
          ) : null}
        </View>

        <View className="mt-1">
          <SummaryArea
            state={state}
            summary={summary}
            snippet={snippet}
            onConfigureAi={onConfigureAi}
          />
        </View>

        <View className="mt-3 h-6 flex-row items-center">
          <Text className="text-meta text-ink-subtle" numberOfLines={1}>
            {label} · {relativeTime(savedAt)}
          </Text>
          {/*
            The divider only exists when there is something on the other side of
            it: a lone "|" after the time reads as a rendering bug, not as a
            separator (seen on device).
          */}
          {tags !== undefined && tags.length > 0 ? (
            <>
              <View className="mx-2 h-3 w-px bg-line" />
              <TagRail tags={tags} fadeWidth={62} />
            </>
          ) : (
            <View className="flex-1" />
          )}
          {invalid ? <InvalidBadge /> : null}
        </View>
      </View>
    </Pressable>
  );
}

function SummaryArea({
  state,
  summary,
  snippet,
  onConfigureAi,
}: {
  readonly state: ItemCardState;
  readonly summary?: string | null;
  readonly snippet?: Snippet | null;
  readonly onConfigureAi?: () => void;
}) {
  if (snippet !== undefined && snippet !== null) {
    return (
      <Text className="text-body text-ink-muted" numberOfLines={2}>
        {snippet.before}
        <Text className="bg-accent-soft font-semibold text-ink underline">{snippet.match}</Text>
        {snippet.after}
      </Text>
    );
  }

  if (state === "enriching_placeholder") {
    return (
      <View accessible={false}>
        <View className="h-3 rounded-xs bg-sunken" style={{ width: "90%" }} />
        <View className="mt-2 h-3 rounded-xs bg-sunken" style={{ width: "70%" }} />
      </View>
    );
  }

  if (state === "enriching_titled") {
    return (
      <View className="flex-row items-center">
        <Text className="text-body text-ink-subtle">{t.item.summaryPending}</Text>
        <PulsingDots />
      </View>
    );
  }

  if (state === "title_only") {
    return (
      <Text className="text-meta text-ink-muted" numberOfLines={1}>
        {t.item.summaryFailedRetry}
      </Text>
    );
  }

  if (state === "unorganized") {
    return (
      <View className="flex-row items-center">
        <Text className="text-body text-ink-subtle">{t.item.stateUnorganized}</Text>
        {onConfigureAi !== undefined ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={(event) => {
              event.stopPropagation();
              onConfigureAi();
            }}
            className="ml-2 active:opacity-70"
          >
            <Text className="text-label text-accent">{t.item.configureAi}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  if (state === "summary_low") {
    return (
      <View>
        <ConfidenceBadge size="sm" />
        <Text className="mt-1 text-body text-ink-muted" numberOfLines={2}>
          {summary ?? ""}
        </Text>
      </View>
    );
  }

  return (
    <Text className="text-body text-ink-muted" numberOfLines={2}>
      {summary ?? ""}
    </Text>
  );
}
