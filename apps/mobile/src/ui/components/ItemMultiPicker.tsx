import type { Item } from "@collector/core";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t } from "../../i18n/copy";
import { displayTitle } from "../itemView";
import { useColors } from "../useColors";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";
import { ErrorState } from "./ErrorState";

interface ItemMultiPickerProps {
  readonly visible: boolean;
  /** Page of candidates, loaded by the caller when the sheet opens. */
  readonly items: readonly Item[];
  readonly loading: boolean;
  readonly error: string | null;
  /** Ids already filed where the picker is adding to; shown as ticked. */
  readonly existingIds: readonly string[];
  readonly onClose: () => void;
  readonly onRetry: () => void;
  /**
   * Receives the full selected set and performs the write. Resolves true when
   * the write succeeded (the sheet then closes) or false to stay open with the
   * selection intact, so a failed save never looks like a completed one.
   */
  readonly onConfirm: (itemIds: string[]) => Promise<boolean>;
}

/**
 * "Add from all items": pick existing rows and file them here.
 *
 * The sibling of FolderPicker, mirrored on purpose -- same Modal, same scrim,
 * same footer button -- so the two ways of adding to a category feel like one
 * gesture. It exists because the only other way to file something was to leave
 * the category, find the row in the feed, long-press and use the batch sheet.
 *
 * Rows already in this category are shown ticked and locked: adding them again
 * is a no-op in the database, so offering it would just be a dead tap.
 */
export function ItemMultiPicker({
  visible,
  items,
  loading,
  error,
  existingIds,
  onClose,
  onRetry,
  onConfirm,
}: ItemMultiPickerProps) {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const existing = useMemo(() => new Set(existingIds), [existingIds]);

  // Reopening must not inherit the previous selection.
  useEffect(() => {
    if (visible) {
      setSelected([]);
      setSaving(false);
    }
  }, [visible]);

  const toggle = useCallback((id: string): void => {
    setSelected((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  }, []);

  const confirm = async (): Promise<void> => {
    if (saving || selected.length === 0) {
      return;
    }
    setSaving(true);
    try {
      await onConfirm(selected);
    } finally {
      setSaving(false);
    }
  };

  const body = error !== null ? (
    <ErrorState
      variant="full"
      title={t.errors.dbTitle}
      reason={t.errors.dbReason}
      detail={error}
      retry={{ label: t.common.retry, onPress: onRetry }}
    />
  ) : loading ? (
    <View className="items-center py-10">
      <ActivityIndicator color={colors.accent} />
    </View>
  ) : items.length === 0 ? (
    <EmptyState
      variant="feed"
      title={t.browse.addFromAllEmpty}
      description={t.browse.addFromAllEmptyHint}
      actions={[]}
    />
  ) : (
    <FlatList
      data={items}
      keyExtractor={(item) => item.id}
      keyboardShouldPersistTaps="handled"
      style={{ maxHeight: 420 }}
      renderItem={({ item }) => {
        const already = existing.has(item.id);
        const picked = selected.includes(item.id);
        return (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: already || picked, disabled: already }}
            accessibilityLabel={displayTitle(item)}
            disabled={already}
            onPress={() => toggle(item.id)}
            className={
              "min-h-14 flex-row items-center border-b border-line px-4 active:bg-sunken " +
              (already ? "opacity-50" : "")
            }
          >
            <View className="flex-1 pr-3">
              <Text className="text-body text-ink" numberOfLines={2}>
                {displayTitle(item)}
              </Text>
            </View>
            <Ionicons
              name={already || picked ? "checkmark-circle" : "ellipse-outline"}
              size={22}
              color={already || picked ? colors.accent : colors.inkSubtle}
            />
          </Pressable>
        );
      }}
    />
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View className="flex-1 justify-end">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.common.close}
          onPress={onClose}
          className="absolute inset-0 bg-overlay"
        />
        <View
          className="rounded-t-2xl bg-surface px-4 pt-4"
          style={{ paddingBottom: Math.max(16, insets.bottom + 8) }}
        >
          <View className="mb-3 flex-row items-center">
            <Text className="flex-1 text-heading text-ink" accessibilityRole="header">
              {t.browse.addFromAll}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.common.close}
              onPress={onClose}
              className="h-11 w-11 items-center justify-center rounded-full active:bg-sunken"
            >
              <Ionicons name="close" size={22} color={colors.inkMuted} />
            </Pressable>
          </View>
          <Text className="mb-3 text-meta text-ink-subtle">{t.browse.addFromAllHint}</Text>
          {body}
          <View className="mt-3">
            <Button
              label={
                selected.length === 0
                  ? t.common.confirm
                  : t.common.confirmCount(selected.length)
              }
              block
              loading={saving}
              disabled={selected.length === 0 || loading || error !== null}
              onPress={() => void confirm()}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}
