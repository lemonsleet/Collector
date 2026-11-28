import { ScrollView, Text, View } from "react-native";

import { t } from "../../i18n/copy";
import { useColors } from "../useColors";
import { EdgeFade } from "./EdgeFade";

interface TagRailProps {
  readonly tags: readonly string[];
  /** Ceiling on how many chips render; the rest collapse into "+N". */
  readonly maxVisible?: number;
  /** Width of the trailing fade; 0 disables it (two-column cards). */
  readonly fadeWidth?: number;
  readonly compact?: boolean;
}

/**
 * The item's tags, laid out horizontally and allowed to overflow (v3 requirement:
 * the feed's meta row shows tags and they scroll).
 *
 * Why a rail instead of wrapping: the meta row is the last line of a fixed-height
 * card, so a second line would either grow the card (and break the list rhythm)
 * or truncate the tags to an ellipsis that hides how many there are. Scrolling
 * says "there is more, swipe me" without lying about the count.
 *
 * The fade is the affordance. Without it a clipped chip looks like a rendering
 * bug; with it the edge reads as "continues off-screen".
 */
export function TagRail({ tags, maxVisible, fadeWidth = 62, compact = false }: TagRailProps) {
  const colors = useColors();
  const visible = maxVisible === undefined ? tags : tags.slice(0, maxVisible);
  const hidden = tags.length - visible.length;

  if (tags.length === 0) {
    return null;
  }

  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEnabled={maxVisible === undefined}
        contentContainerStyle={{ gap: 6, paddingRight: fadeWidth > 0 ? fadeWidth : 0 }}
        accessibilityLabel={t.feed.tagsA11y(tags.join(", "))}
      >
        {visible.map((tag) => (
          <View
            key={tag}
            className={
              "justify-center rounded-full bg-sunken " +
              (compact ? "h-5 px-2" : "h-6 px-2.5")
            }
          >
            <Text className="text-caption text-ink-muted" numberOfLines={1}>
              {tag}
            </Text>
          </View>
        ))}
        {hidden > 0 ? (
          <View className="h-5 justify-center rounded-full bg-sunken px-2">
            <Text className="text-caption text-ink-muted">{t.feed.moreTags(hidden)}</Text>
          </View>
        ) : null}
      </ScrollView>
      {fadeWidth > 0 ? <EdgeFade width={fadeWidth} color={colors.surface} /> : null}
    </View>
  );
}
