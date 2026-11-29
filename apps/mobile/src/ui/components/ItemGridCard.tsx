import type { Platform } from "@collector/core";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text, View } from "react-native";

import { t } from "../../i18n/copy";
import { usePlatformStore } from "../../state/platformStore";
import { relativeTime } from "../format";
import { platformLabel, statePhrase, type ItemCardState } from "../itemView";
import { elevationFor, hitSlop, iconSize, layout } from "../tokens";
import { useColors, useIsDark } from "../useColors";
import { InvalidBadge } from "./InvalidBadge";
import { RemoteImage } from "./RemoteImage";

interface ItemGridCardProps {
  readonly state: ItemCardState;
  readonly title: string;
  readonly domain?: string;
  readonly coverUrl?: string | null;
  readonly platform: Platform;
  readonly savedAt: number;
  /** Star state (schema v5); undefined hides the star (batch selection). */
  readonly favorited?: boolean;
  readonly invalid?: boolean;
  readonly selected?: boolean;
  readonly onPress: () => void;
  readonly onLongPress?: () => void;
  readonly onMore?: () => void;
  readonly onToggleFavorite?: () => void;
  readonly className?: string;
}

/**
 * Two-column card (direction B).
 *
 * Owner's spec (2026-11-28): ONE line of title, with the meta line tightened under
 * it. A grid cell is ~170 pt wide, so two lines of a Chinese title push the cover
 * down and make the rows ragged; one line keeps every cell the same height, which
 * is the whole point of a grid.
 *
 * No summary here: at this width a summary is either a two-word fragment or an
 * ellipsis. The star sits in the meta row, same as the list card.
 */
export function ItemGridCard({
  state,
  title,
  domain,
  coverUrl,
  platform,
  savedAt,
  favorited,
  invalid = false,
  selected,
  onPress,
  onLongPress,
  onMore,
  onToggleFavorite,
  className,
}: ItemGridCardProps) {
  const dark = useIsDark();
  const colors = useColors();
  const defs = usePlatformStore((store) => store.defs);
  const label = platformLabel(platform, defs);
  const showCover = coverUrl !== null && coverUrl !== undefined && coverUrl.length > 0;
  const coverIsPlaceholder =
    state === "enriching_placeholder" || state === "title_only" || !showCover;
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
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      onLongPress={onLongPress}
      style={elevationFor("card", dark)}
      className={"overflow-hidden rounded-xl bg-surface active:opacity-70 " + (className ?? "")}
    >
      {/* Same rule as the feed card: no picture, short strip, not a grey slab. */}
      <View
        style={{ height: showCover ? layout.gridCoverHeight : layout.cardCoverHeightEmpty }}
        className="w-full items-center justify-center bg-sunken"
      >
        {coverIsPlaceholder ? (
          <Text className="px-3 text-center text-meta text-ink-subtle" numberOfLines={1}>
            {domain !== undefined && domain.length > 0 ? domain : label}
          </Text>
        ) : (
          <RemoteImage
            uri={coverUrl}
            style={{ width: "100%", height: "100%" }}
            resizeMode="cover"
            fallback={
              <Text className="px-3 text-center text-meta text-ink-subtle" numberOfLines={1}>
                {domain !== undefined && domain.length > 0 ? domain : label}
              </Text>
            }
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

      <View className="px-3 pb-2.5 pt-2.5">
        {/* One line, always: a ragged grid reads as a layout bug. */}
        <Text className="text-label text-ink" numberOfLines={1}>
          {title}
        </Text>

        <View className="mt-1 flex-row items-center">
          <Text className="flex-1 text-meta text-ink-subtle" numberOfLines={1}>
            {source} · {relativeTime(savedAt)}
          </Text>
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
              className="h-7 w-7 items-center justify-center rounded-full active:bg-sunken"
            >
              <Ionicons
                name={favorited === true ? "star" : "star-outline"}
                size={iconSize.sm}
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
              className="-mr-1.5 h-7 w-7 items-center justify-center rounded-full active:bg-sunken"
            >
              <Ionicons name="ellipsis-horizontal" size={iconSize.sm} color={colors.inkSubtle} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}
