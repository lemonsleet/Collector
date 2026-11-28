import type { Platform } from "@collector/core";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Image, Pressable, Text, View } from "react-native";

import { t } from "../../i18n/copy";
import { usePlatformStore } from "../../state/platformStore";
import { relativeTime } from "../format";
import { platformLabel, statePhrase, type ItemCardState } from "../itemView";
import { elevationFor } from "../tokens";
import { useColors, useIsDark } from "../useColors";
import { InvalidBadge } from "./InvalidBadge";
import { PlatformChip } from "./PlatformChip";
import { StatusPill, type StatusPillState } from "./StatusPill";

interface ItemGridCardProps {
  readonly state: ItemCardState;
  readonly title: string;
  readonly domain?: string;
  readonly coverUrl?: string | null;
  readonly summary?: string | null;
  readonly platform: Platform;
  readonly savedAt: number;
  readonly invalid?: boolean;
  /** Undefined hides the selection dot; boolean renders it (batch selection). */
  readonly selected?: boolean;
  readonly onPress: () => void;
  readonly onLongPress?: () => void;
  readonly className?: string;
}

/**
 * Two-column card for the cover grid layout (REQUIREMENTS-V2 §6 决定 6).
 *
 * Same data, same six states as ItemCard; only the arrangement changes: the
 * cover runs the full card width at 16:9, the title keeps two lines, the summary
 * drops to one and the meta row is unchanged. Nothing here reads the database,
 * so switching layouts never re-reads the feed.
 */
function pillFor(state: ItemCardState): StatusPillState | null {
  if (state === "enriching_placeholder" || state === "enriching_titled") {
    return "enriching";
  }
  if (state === "title_only") {
    return "retry";
  }
  return null;
}

export function ItemGridCard({
  state,
  title,
  domain,
  coverUrl,
  summary,
  platform,
  savedAt,
  invalid = false,
  selected,
  onPress,
  onLongPress,
  className,
}: ItemGridCardProps) {
  const dark = useIsDark();
  const colors = useColors();
  const defs = usePlatformStore((store) => store.defs);
  const label = platformLabel(platform, defs);
  const pill = pillFor(state);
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
      className={"overflow-hidden rounded-xl border border-line bg-surface active:opacity-70 " + (className ?? "")}
    >
      <View style={{ aspectRatio: 16 / 9 }} className="w-full items-center justify-center bg-sunken">
        {coverIsPlaceholder ? (
          <Text className="px-2 text-center text-meta text-ink-subtle" numberOfLines={2}>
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
              size={24}
              color={selected ? colors.accent : colors.inkInverse}
            />
          </View>
        ) : null}
      </View>

      <View className="p-3">
        <Text className="text-heading text-ink" numberOfLines={2} style={{ height: 48 }}>
          {title}
        </Text>
        <Text className="mt-1 text-body text-ink-muted" numberOfLines={1}>
          {summary ?? ""}
        </Text>
        <View className="mt-2 h-5 flex-row items-center">
          <PlatformChip platform={platform} size="sm" />
          <Text className="ml-2 text-meta text-ink-subtle" numberOfLines={1}>
            {relativeTime(savedAt)}
          </Text>
          <View className="flex-1" />
          {invalid ? <InvalidBadge /> : pill !== null ? <StatusPill state={pill} /> : null}
        </View>
      </View>
    </Pressable>
  );
}
