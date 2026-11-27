import type { Platform, Snippet } from "@collector/core";
import { Image, Pressable, Text, View } from "react-native";

import { t } from "../../i18n/copy";
import { usePlatformStore } from "../../state/platformStore";
import { relativeTime } from "../format";
import { platformLabel, statePhrase, type ItemCardState } from "../itemView";
import { elevationFor, layout } from "../tokens";
import { useIsDark } from "../useColors";
import { ConfidenceBadge } from "./ConfidenceBadge";
import { InvalidBadge } from "./InvalidBadge";
import { PlatformChip } from "./PlatformChip";
import { PulsingDots } from "./PulsingDots";
import { StatusPill, type StatusPillState } from "./StatusPill";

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
  readonly onConfigureAi?: () => void;
  readonly className?: string;
}

/**
 * Status pill per card state.
 *
 * "unorganized" deliberately has no pill: the summary slot already says
 * unorganized next to the configure-AI action, and rendering both was a visible
 * duplicate.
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

export function ItemCard({
  state,
  title,
  domain,
  coverUrl,
  summary,
  snippet,
  platform,
  savedAt,
  invalid = false,
  onPress,
  onLongPress,
  onConfigureAi,
  className,
}: ItemCardProps) {
  const dark = useIsDark();
  // Same registry the chip uses: the accessibility label must match the visible
  // chip even after a platform is renamed in the platforms table.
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
      onPress={onPress}
      onLongPress={onLongPress}
      style={[{ minHeight: layout.cardHeight }, elevationFor("card", dark)]}
      className={
        "flex-row rounded-xl border border-line bg-surface p-3 active:opacity-70 " +
        (className ?? "")
      }
    >
      <View
        style={{ width: layout.coverWidth, height: layout.coverHeight }}
        className="items-center justify-center overflow-hidden rounded-md bg-sunken"
      >
        {coverIsPlaceholder ? (
          <Text className="px-1 text-center text-meta text-ink-subtle" numberOfLines={2}>
            {domain !== undefined && domain.length > 0 ? domain : label}
          </Text>
        ) : (
          <Image
            source={{ uri: coverUrl }}
            style={{ width: layout.coverWidth, height: layout.coverHeight }}
            resizeMode="cover"
          />
        )}
      </View>

      <View className="ml-3 flex-1">
        <View style={{ height: 48 }}>
          {state === "enriching_placeholder" ? (
            <View accessible={false}>
              <View className="h-4 rounded-xs bg-sunken" style={{ width: "60%" }} />
              <View className="mt-2 h-4 rounded-xs bg-sunken" style={{ width: "40%" }} />
            </View>
          ) : (
            <Text className="text-heading text-ink" numberOfLines={2} style={{ height: 48 }}>
              {title}
            </Text>
          )}
        </View>

        <View style={{ height: 48 }} className="justify-center">
          <SummaryArea
            state={state}
            summary={summary}
            snippet={snippet}
            onConfigureAi={onConfigureAi}
          />
        </View>

        <View style={{ height: 20 }} className="flex-row items-center">
          <PlatformChip platform={platform} />
          <Text className="ml-2 text-meta text-ink-subtle" numberOfLines={1}>
            {relativeTime(savedAt)}
          </Text>
          <View className="flex-1" />
          {/*
           * One trailing slot, not two: the card column is ~188 pt wide and a
           * platform chip + time already fill half of it, so the invalid badge
           * and the pill together would overflow on a 360 pt screen. The invalid
           * marker wins because it is the state the user asked to see; nothing
           * is lost, since the summary area already spells out the pending and
           * failed phrases for exactly the two states that have a pill.
           */}
          {invalid ? <InvalidBadge /> : pill !== null ? <StatusPill state={pill} /> : null}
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
        <Text className="mt-1 text-body text-ink-muted" numberOfLines={1}>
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
