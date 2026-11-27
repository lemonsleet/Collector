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

import { createFolder, type FolderSummary } from "../../data/folderRepo";
import { t } from "../../i18n/copy";
import { useFolderStore } from "../../state/folderStore";
import { folderNameErrorText } from "../folderMessages";
import { error, selection, success } from "../haptics";
import { useColors } from "../useColors";
import { Button } from "./Button";
import { TextField } from "./TextField";

interface FolderPickerProps {
  readonly visible: boolean;
  readonly initialSelectedIds: readonly string[];
  readonly confirmLabel?: string;
  readonly hint?: string;
  readonly onClose: () => void;
  /**
   * Receives the full selected set and performs the write. Resolves true when the
   * write succeeded (the sheet then closes) or false to stay open with the
   * caller's chosen selection, so a failed save never looks like a completed one.
   */
  readonly onConfirm: (folderIds: string[]) => Promise<boolean>;
}

/**
 * Multi-select category sheet shared by the detail page and the import result.
 *
 * It is deliberately a Modal (not a bottom sheet): it is reused on three screens
 * with different hosts, and the interaction is a list plus two buttons -- a modal
 * keeps one implementation instead of three sheet states.
 *
 * "New category" is inline rather than a nested dialog: Android renders a second
 * Modal over the first unreliably, and creating a category must not close the
 * picker and lose the current selection.
 */
export function FolderPicker({
  visible,
  initialSelectedIds,
  confirmLabel,
  hint,
  onClose,
  onConfirm,
}: FolderPickerProps) {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const folders = useFolderStore((state) => state.folders);
  const refresh = useFolderStore((state) => state.refresh);

  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creatingBusy, setCreatingBusy] = useState(false);

  // Kept in a ref: the parent rebuilds the id list on every render, so using it
  // as an effect dependency would re-seed the selection (and refetch) forever.
  const initialRef = useRef<readonly string[]>(initialSelectedIds);
  initialRef.current = initialSelectedIds;

  useEffect(() => {
    if (!visible) {
      return;
    }
    setSelected([...initialRef.current]);
    setSaving(false);
    setCreating(false);
    setDraftName("");
    setCreateError(null);
    void refresh({ silent: true });
  }, [visible, refresh]);

  const toggle = useCallback((folder: FolderSummary) => {
    selection();
    setSelected((current) =>
      current.includes(folder.id)
        ? current.filter((id) => id !== folder.id)
        : [...current, folder.id],
    );
  }, []);

  const onCreate = async (): Promise<void> => {
    const name = draftName.trim();
    if (name.length === 0) {
      setCreateError(t.folders.nameErrorEmpty);
      return;
    }
    setCreatingBusy(true);
    setCreateError(null);
    try {
      const folder = await createFolder(name);
      success();
      setSelected((current) =>
        current.includes(folder.id) ? current : [...current, folder.id],
      );
      setCreating(false);
      setDraftName("");
      await refresh({ silent: true });
    } catch (cause) {
      error();
      setCreateError(folderNameErrorText(cause));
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
            {t.folders.pickTitle}
          </Text>
          {hint !== undefined ? (
            <Text className="mt-1 text-meta text-ink-subtle">{hint}</Text>
          ) : null}

          <ScrollView style={{ maxHeight: 320 }} className="mt-3">
            {folders.length === 0 ? (
              <Text className="py-3 text-meta text-ink-subtle">{t.folders.pickerEmptyHint}</Text>
            ) : (
              folders.map((folder) => {
                const active = selected.includes(folder.id);
                return (
                  <Pressable
                    key={folder.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: active }}
                    accessibilityLabel={t.folders.chipAccessibility(
                      folder.name,
                      folder.itemCount,
                    )}
                    onPress={() => toggle(folder)}
                    className="min-h-12 flex-row items-center border-b border-line py-2 active:bg-sunken"
                  >
                    <Ionicons
                      name={active ? "checkmark-circle" : "ellipse-outline"}
                      size={22}
                      color={active ? colors.accent : colors.inkSubtle}
                    />
                    <Text className="ml-3 flex-1 text-label text-ink" numberOfLines={1}>
                      {folder.name}
                    </Text>
                    <Text className="ml-2 text-meta text-ink-subtle">
                      {t.folders.summaryCount(folder.itemCount)}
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
                  placeholder={t.folders.namePlaceholder}
                  accessibilityLabel={t.folders.nameLabel}
                  state={createError === null ? "default" : "error"}
                  autoFocus
                  maxLength={80}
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
                    label={t.folders.createSubmit}
                    loading={creatingBusy}
                    onPress={() => void onCreate()}
                  />
                </View>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.folders.newAction}
                onPress={() => {
                  selection();
                  setCreating(true);
                }}
                className="min-h-12 flex-row items-center py-2 active:opacity-70"
              >
                <Ionicons name="add" size={22} color={colors.accent} />
                <Text className="ml-3 text-label text-accent">{t.folders.pickNew}</Text>
              </Pressable>
            )}
          </ScrollView>

          <View className="mt-3 flex-row gap-2">
            <View style={{ flex: 1 }}>
              <Button label={t.common.cancel} variant="secondary" block onPress={onClose} />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                label={confirmLabel ?? t.folders.addConfirm}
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
