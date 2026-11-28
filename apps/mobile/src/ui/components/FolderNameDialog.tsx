import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";

import { t } from "../../i18n/copy";
import { Button } from "./Button";
import { TextField } from "./TextField";

interface FolderNameDialogProps {
  readonly visible: boolean;
  readonly title: string;
  readonly initialName?: string;
  readonly submitLabel: string;
  /**
   * Field placeholder and empty-name line. Both default to the category wording
   * because that was this dialog's only caller; the tag page passes its own so a
   * tag is never described with the category example.
   */
  readonly placeholder?: string;
  readonly emptyErrorText?: string;
  /** Field label for screen readers; defaults to the category wording. */
  readonly fieldLabel?: string;
  readonly onClose: () => void;
  /**
   * Persists the name. Resolves null on success, or a display-ready error line
   * (already localized) so the dialog can stay open without knowing the reason.
   */
  readonly onSubmit: (name: string) => Promise<string | null>;
}

/**
 * One modal for create and rename, so validation and keyboard behaviour cannot
 * drift between the two flows. It owns only the input state; the write, its
 * haptic and its toast belong to the caller.
 */
export function FolderNameDialog({
  visible,
  title,
  initialName,
  submitLabel,
  placeholder,
  emptyErrorText,
  fieldLabel,
  onClose,
  onSubmit,
}: FolderNameDialogProps) {
  const [name, setName] = useState(initialName ?? "");
  const [errorText, setErrorText] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Reopening for another row must not inherit the previous name or error.
  useEffect(() => {
    if (visible) {
      setName(initialName ?? "");
      setErrorText(null);
      setSaving(false);
    }
  }, [visible, initialName]);

  const submit = async (): Promise<void> => {
    if (saving) {
      return;
    }
    const trimmed = name.trim();
    if (trimmed.length === 0) {
      setErrorText(emptyErrorText ?? t.folders.nameErrorEmpty);
      return;
    }
    setSaving(true);
    setErrorText(null);
    try {
      const failure = await onSubmit(trimmed);
      if (failure !== null) {
        setErrorText(failure);
        return;
      }
      onClose();
    } catch {
      setErrorText(t.folders.addFailed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.common.cancel}
          onPress={onClose}
          className="flex-1 justify-center bg-overlay px-6"
        >
          {/* The card swallows presses so tapping the input does not dismiss. */}
          <Pressable onPress={() => undefined} className="rounded-xl bg-surface p-4">
            <Text className="text-heading text-ink" accessibilityRole="header">
              {title}
            </Text>
            <View className="mt-3">
              <TextField
                variant="single"
                value={name}
                onChangeText={(next) => {
                  setName(next);
                  if (errorText !== null) {
                    setErrorText(null);
                  }
                }}
                placeholder={placeholder ?? t.folders.namePlaceholder}
                accessibilityLabel={fieldLabel ?? t.folders.nameLabel}
                state={errorText === null ? "default" : "error"}
                autoFocus
                maxLength={80}
                helperText={errorText ?? undefined}
              />
            </View>
            <View className="mt-4 flex-row justify-end gap-2">
              <Button label={t.common.cancel} variant="secondary" onPress={onClose} />
              <Button
                label={submitLabel}
                onPress={() => void submit()}
                loading={saving}
              />
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
