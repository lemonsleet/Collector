import type { Platform } from "@collector/core";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Image, Pressable, Text, View } from "react-native";

import { t } from "../../i18n/copy";
import { usePlatformStore } from "../../state/platformStore";
import { relativeTime } from "../format";
import { platformLabel, statePhrase, type ItemCardState } from "../itemView";
import { elevationFor, iconSize, layout } from "../tokens";
import { useColors, useIsDark } from "../useColors";
import { InvalidBadge } from "./InvalidBadge";
import { TagRail } from "./TagRail";

interface ItemGridCardProps {
  readonly state: ItemCardState;
  readonly title: string;
  readonly domain?: string;
  readonly coverUrl?: string | null;
  readonly summary?: string | null;
  readonly platform: Platform;
  readonly savedAt: number;
  /** One chip plus a "+N" is all that fits; the rail does not scroll here. */
  readonly tags?: readonly string[];
  readonly invalid?: boolean;
  /** Undefined hides the selection dot; boolean renders it (batch selection). */
  readonly selected?: boolean;
  readonly onPress: () => void;
  readonly onLongPress?: () => void;
  readonly onMore?: () => void;
  readonly className?: string;
}

/**
 * Two-column card for the cover grid (REQUIREMENTS-V2 §6 decision 6).
 *
 * Same data, same six states as ItemCard; the arrangement is what changes: a
 * shorter cover, a two-line title, ONE line of summary (added after review: the
 * summary is the product's core value, and a grid without it made the two layouts
 * feel like two different apps), and a meta row that shows one tag plus a count.
 *
 * Nothing here reads the database, so switching layouts never re-reads the feed.
 */
export function ItemGridCard({
  state,
  title,
  domain,
  coverUrl,
  summary,
  platform,
  savedAt,
  tags,
  invalid = false,
  selected,
  onPress,
  onLongPress,
  onMore,
  className,
}: ItemGridCardProps) {
  const dark = useIsDark();
  const colors = useColors();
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
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      onLongPress={onLongPress}
      style={elevationFor("card", dark)}
      className={"overflow-hidden rounded-xl bg-surface active:opacity-70 " + (className ?? "")}
    >
      <View
        style={{ height: layout.gridCoverHeight }}
        className="w-full items-center justify-center bg-sunken"
      >
        {coverIsPlaceholder ? (
          <Text className="px-3 text-center text-meta text-ink-subtle" numberOfLines={2}>
            {domain !== undefined && domain.length > 0 ? domain : label}
          </Text>
        ) : (
          <Image
            source={{ uri: coverUrl }}
            style={{ width: "100%", height: "100%" }}
            resizeMode="cover"
          />
        )}
        {selected !== undefined ? (
          <View className="absolute right-2 top-2">
            <Ionicons
              name={selected ? "checkmark-circle" : "ellipse-outline"}
              size={iconSize.lg}
              color={selected ? colors.accent : colors.inkInverse}
            />
          </View>
        ) : null}
      </View>

      <View className="p-3">
        <View className="flex-row items-start">
          <Text className="flex-1 text-heading text-ink" numberOfLines={2}>
            {title}
          </Text>
          {onMore !== undefined ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.menu.title}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={(event) => {
                event.stopPropagation();
                onMore();
              }}
              className="-mr-1.5 ml-1 h-7 w-7 items-center justify-center rounded-full active:bg-sunken"
            >
              <Ionicons name="ellipsis-horizontal" size={iconSize.sm} color={colors.inkSubtle} />
            </Pressable>
          ) : null}
        </View>

        <Text className="mt-1 text-body text-ink-muted" numberOfLines={1}>
          {state === "enriching_placeholder"
            ? ""
            : state === "enriching_titled"
              ? t.item.summaryPending
              : (summary ?? "")}
        </Text>

        <View className="mt-2 h-6 flex-row items-center">
          <Text className="text-meta text-ink-subtle" numberOfLines={1}>
            {label} · {relativeTime(savedAt)}
          </Text>
          <View className="flex-1" />
          {invalid ? (
            <InvalidBadge />
          ) : tags !== undefined && tags.length > 0 ? (
            <TagRail tags={tags} maxVisible={1} fadeWidth={0} compact />
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}
