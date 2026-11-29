import type { Platform, Snippet } from "@collector/core";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text, View } from "react-native";

import { t } from "../../i18n/copy";
import { usePlatformStore } from "../../state/platformStore";
import { relativeTime } from "../format";
import { platformLabel, statePhrase, type ItemCardState } from "../itemView";
import { elevationFor, hitSlop, iconSize, layout } from "../tokens";
import { useColors, useIsDark } from "../useColors";
import { InvalidBadge } from "./InvalidBadge";
import { PulsingDots } from "./PulsingDots";
import { RemoteImage } from "./RemoteImage";

interface ItemCardProps {
  readonly state: ItemCardState;
  readonly title: string;
  /** Host shown instead of the platform label when the platform is the open web. */
  readonly domain?: string;
  readonly coverUrl?: string | null;
  /** Search hit context; only the search list passes one. */
  readonly snippet?: Snippet | null;
  readonly platform: Platform;
  readonly savedAt: number;
  /** Star state (schema v5). Undefined hides the star (batch selection). */
  readonly favorited?: boolean;
  /**
   * Source metadata says the item is gone (Bilibili attr != 0). Rendered as a
   * neutral invalid badge; the card is otherwise unchanged because the record is
   * still the user's.
   */
  readonly invalid?: boolean;
  readonly onPress: () => void;
  readonly onLongPress?: () => void;
  /** Opens the quick-action sheet. Omitted while batch-selecting. */
  readonly onMore?: () => void;
  /** Toggles the star. Omitted while batch-selecting. */
  readonly onToggleFavorite?: () => void;
  readonly className?: string;
}

/**
 * Feed card, direction B "Darkroom", two-row variant.
 *
 * The owner's spec (2026-11-28) is exact, so this file is deliberately literal:
 *
 *   row 1  title, up to two lines
 *   row 2  left: source (platform, or the host for the open web) + date
 *          right: star, then more
 *
 * The AI summary is NOT on this card any more. It was the third row, and the card
 * is now specified as two; the summary still owns the detail page, which is one
 * tap away. The only exception is a SEARCH hit, whose snippet is the reason the
 * row exists -- a result list without the matched words would be a title list.
 *
 * Star and archive are different actions on different columns (schema v5): a link
 * that arrives by share is in the collection but was never chosen, so its star
 * starts empty. Nothing here deletes anything.
 */
export function ItemCard({
  state,
  title,
  domain,
  coverUrl,
  snippet,
  platform,
  savedAt,
  favorited,
  invalid = false,
  onPress,
  onLongPress,
  onMore,
  onToggleFavorite,
  className,
}: ItemCardProps) {
  const dark = useIsDark();
  const colors = useColors();
  const defs = usePlatformStore((store) => store.defs);
  const label = platformLabel(platform, defs);
  const showCover = coverUrl !== null && coverUrl !== undefined && coverUrl.length > 0;
  const coverIsPlaceholder =
    state === "enriching_placeholder" || state === "title_only" || !showCover;

  // "Source" is the host for the open web (that is what identifies the page) and
  // the platform name everywhere else (the host of a Bilibili video is noise).
  const source = platform === "web" && domain !== undefined && domain.length > 0 ? domain : label;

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
      {/*
        With no picture the card drops the picture area to a short strip instead of
        a 201pt grey slab (owner, 2026-11-29: "没图片的时候一大块灰色不好看"). It is
        a strip, not nothing: the source still needs somewhere to live, and a card
        that collapses entirely reads as a different kind of row.
      */}
      <View
        style={{ height: showCover ? layout.cardCoverHeight : layout.cardCoverHeightEmpty }}
        className="w-full items-center justify-center bg-sunken"
      >
        {coverIsPlaceholder ? (
          <Text className="px-4 text-center text-meta text-ink-subtle" numberOfLines={1}>
            {domain !== undefined && domain.length > 0 ? domain : label}
          </Text>
        ) : (
          <RemoteImage
            uri={coverUrl}
            style={{ width: "100%", height: "100%" }}
            resizeMode="cover"
            fallback={
              <Text className="px-4 text-center text-meta text-ink-subtle" numberOfLines={1}>
                {domain !== undefined && domain.length > 0 ? domain : label}
              </Text>
            }
          />
        )}
      </View>

      <View className="px-4 pb-3 pt-3">
        {/* Row 1: the title, and nothing else. Two lines is the ceiling. */}
        <Text className="text-heading text-ink" numberOfLines={2}>
          {title}
        </Text>

        {/* Search-only: the matched words, because that is the hit's context. */}
        {snippet !== undefined && snippet !== null ? (
          <Text className="mt-1 text-body text-ink-muted" numberOfLines={2}>
            {snippet.before}
            <Text className="bg-accent-soft font-semibold text-ink underline">{snippet.match}</Text>
            {snippet.after}
          </Text>
        ) : null}

        {/* Row 2: source and date on the left, actions on the right. */}
        <View className="mt-2 flex-row items-center">
          <Text className="flex-1 text-meta text-ink-subtle" numberOfLines={1}>
            {source} · {relativeTime(savedAt)}
          </Text>
          {state === "enriching_placeholder" || state === "enriching_titled" ? (
            <PulsingDots />
          ) : null}
          {invalid ? <InvalidBadge /> : null}
          {onToggleFavorite !== undefined ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={favorited === true ? t.menu.unfavorite : t.menu.favorite}
              accessibilityState={{ selected: favorited === true }}
              hitSlop={hitSlop}
              onPress={(event) => {
                event.stopPropagation();
                onToggleFavorite();
              }}
              className="ml-1 h-8 w-8 items-center justify-center rounded-full active:bg-sunken"
            >
              <Ionicons
                name={favorited === true ? "star" : "star-outline"}
                size={iconSize.md}
                color={favorited === true ? colors.accent : colors.inkSubtle}
              />
            </Pressable>
          ) : null}
          {onMore !== undefined ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.menu.title}
              hitSlop={hitSlop}
              onPress={(event) => {
                event.stopPropagation();
                onMore();
              }}
              className="-mr-2 h-8 w-8 items-center justify-center rounded-full active:bg-sunken"
            >
              <Ionicons name="ellipsis-horizontal" size={iconSize.md} color={colors.inkSubtle} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}
