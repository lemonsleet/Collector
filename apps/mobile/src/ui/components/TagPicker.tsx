import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { createTag, listTags, type TagSummary } from "../../data/tagRepo";
import { t } from "../../i18n/copy";
import { error, selection, success } from "../haptics";
import { useColors } from "../useColors";
import { Button } from "./Button";
import { TextField } from "./TextField";

interface TagPickerProps {
  readonly visible: boolean;
  readonly initialSelectedIds: readonly string[];
  readonly onClose: () => void;
  /**
   * Receives the full selected set and performs the write. Resolves true when the
   * write succeeded (the sheet then closes) or false to stay open, so a failed
   * save never looks like a completed one.
   */
  readonly onConfirm: (tagIds: string[]) => Promise<boolean>;
}

/**
 * Multi-select tag sheet for the edit route, the sibling of FolderPicker.
 *
 * Same interaction and the same inline "new tag" row: tags are user-created
 * (REQUIREMENTS-V2 section 6 decision 5), so creating one while tagging an item
 * is the normal path, not an edge case -- and a nested dialog on Android would
 * close this sheet and lose the selection.
 */
export function TagPicker({ visible, initialSelectedIds, onClose, onConfirm }: TagPickerProps) {
  const insets = useSafeAreaInsets();
  const colors = useColors();

  const [tags, setTags] = useState<TagSummary[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creatingBusy, setCreatingBusy] = useState(false);

  // Kept in a ref: the parent rebuilds the id list on every render, so using it
  // as an effect dependency would re-seed the selection forever.
  const initialRef = useRef<readonly string[]>(initialSelectedIds);
  initialRef.current = initialSelectedIds;

  const refresh = useCallback(async (): Promise<void> => {
    try {
      setTags(await listTags());
    } catch {
      // An unreadable database is already reported by the list behind this sheet.
      setTags([]);
    }
  }, []);

  useEffect(() => {
    if (!visible) {
      return;
    }
    setSelected([...initialRef.current]);
    setSaving(false);
    setCreating(false);
    setDraftName("");
    setCreateError(null);
    void refresh();
  }, [visible, refresh]);

  const toggle = useCallback((tag: TagSummary) => {
    selection();
    setSelected((current) =>
      current.includes(tag.id) ? current.filter((id) => id !== tag.id) : [...current, tag.id],
    );
  }, []);

  const onCreate = async (): Promise<void> => {
    const name = draftName.trim();
    if (name.length === 0) {
      setCreateError(t.tags.nameErrorEmpty);
      return;
    }
    setCreatingBusy(true);
    setCreateError(null);
    try {
      const tag = await createTag(name);
      success();
      setSelected((current) => (current.includes(tag.id) ? current : [...current, tag.id]));
      setCreating(false);
      setDraftName("");
      await refresh();
    } catch (cause) {
      error();
      const code = (cause as { code?: unknown } | null)?.code;
      setCreateError(
        code === "too_long"
          ? t.tags.nameErrorTooLong
          : code === "duplicate"
            ? t.tags.nameErrorDuplicate
            : t.tags.nameErrorUnknown,
      );
    } finally {
      setCreatingBusy(false);
    }
  };

  const onConfirmPress = async (): Promise<void> => {
    if (saving) {
      return;
    }
    setSaving(true);
    try {
      if (await onConfirm(selected)) {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={{ flex: 1, justifyContent: "flex-end" }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.common.cancel}
          onPress={onClose}
          className="flex-1 bg-overlay"
        />
        <View
          className="rounded-t-2xl bg-surface px-4 pt-4"
          style={{ paddingBottom: Math.max(16, insets.bottom + 8) }}
        >
          <Text className="text-heading text-ink" accessibilityRole="header">
            {t.tags.pickTitle}
          </Text>

          <ScrollView style={{ maxHeight: 320 }} className="mt-3">
            {tags.length === 0 ? (
              <Text className="py-3 text-meta text-ink-subtle">{t.tags.pickerEmptyHint}</Text>
            ) : (
              tags.map((tag) => {
                const active = selected.includes(tag.id);
                return (
                  <Pressable
                    key={tag.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: active }}
                    accessibilityLabel={t.tags.rowA11y(tag.name, tag.itemCount)}
                    onPress={() => toggle(tag)}
                    className="min-h-12 flex-row items-center border-b border-line py-2 active:bg-sunken"
                  >
                    <Ionicons
                      name={active ? "checkmark-circle" : "ellipse-outline"}
                      size={22}
                      color={active ? colors.accent : colors.inkSubtle}
                    />
                    <Text className="ml-3 flex-1 text-label text-ink" numberOfLines={1}>
                      {tag.name}
                    </Text>
                    <Text className="ml-2 text-meta text-ink-subtle">
                      {t.tags.count(tag.itemCount)}
                    </Text>
                  </Pressable>
                );
              })
            )}

            {creating ? (
              <View className="mt-3">
                <TextField
                  variant="single"
                  value={draftName}
                  onChangeText={(next) => {
                    setDraftName(next);
                    if (createError !== null) {
                      setCreateError(null);
                    }
                  }}
                  placeholder={t.tags.namePlaceholder}
                  accessibilityLabel={t.tags.nameLabel}
                  state={createError === null ? "default" : "error"}
                  autoFocus
                  maxLength={60}
                  helperText={createError ?? undefined}
                />
                <View className="mt-2 flex-row justify-end gap-2">
                  <Button
                    label={t.common.cancel}
                    variant="secondary"
                    onPress={() => {
                      setCreating(false);
                      setDraftName("");
                      setCreateError(null);
                    }}
                  />
                  <Button
                    label={t.tags.createSubmit}
                    loading={creatingBusy}
                    onPress={() => void onCreate()}
                  />
                </View>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.tags.newAction}
                onPress={() => {
                  selection();
                  setCreating(true);
                }}
                className="min-h-12 flex-row items-center py-2 active:opacity-70"
              >
                <Ionicons name="add" size={22} color={colors.accent} />
                <Text className="ml-3 text-label text-accent">{t.tags.pickNew}</Text>
              </Pressable>
            )}
          </ScrollView>

          <View className="mt-3 flex-row gap-2">
            <View style={{ flex: 1 }}>
              <Button label={t.common.cancel} variant="secondary" block onPress={onClose} />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                label={t.tags.pickConfirm}
                block
                loading={saving}
                onPress={() => void onConfirmPress()}
              />
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
