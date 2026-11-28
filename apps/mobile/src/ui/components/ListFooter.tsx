import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { t } from "../../i18n/copy";
import { useColors } from "../useColors";

interface ListFooterProps {
  readonly loading: boolean;
  readonly failed: boolean;
  readonly atEnd: boolean;
  readonly onRetry: () => void;
}

/**
 * The Feed's three-state paging footer, one row tall each.
 *
 * Shared by the 归档 and 标签 lists so all three lists end the same way: a
 * skeleton here would push the cards around on every page, which is why the row
 * height is reserved even when nothing is happening.
 */
export function ListFooter({ loading, failed, atEnd, onRetry }: ListFooterProps) {
  const colors = useColors();
  if (failed) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.feed.loadFailedRetry}
        onPress={onRetry}
        className="min-h-11 items-center justify-center active:opacity-70"
      >
        <Text className="text-meta text-danger">{t.feed.loadMoreFailed}</Text>
      </Pressable>
    );
  }
  if (loading) {
    return (
      <View
        style={{ height: 44 }}
        className="flex-row items-center justify-center"
        accessibilityState={{ busy: true }}
        accessibilityLabel={t.feed.loadingMore}
      >
        <ActivityIndicator size="small" color={colors.accent} />
      </View>
    );
  }
  if (atEnd) {
    return (
      <View style={{ height: 44 }} className="items-center justify-center">
        <Text className="text-meta text-ink-subtle">{t.feed.noMore}</Text>
      </View>
    );
  }
  return <View style={{ height: 44 }} />;
}
