import Ionicons from "@expo/vector-icons/Ionicons";
import Constants from "expo-constants";
import { Directory, Paths } from "expo-file-system";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { exportBackup } from "../../src/data/export";
import { enqueuePendingSummaries } from "../../src/data/ingest";
import { t } from "../../src/i18n/copy";
import { hasProvisionedKey } from "../../src/platform/aiKeyProvision";
import { writeSendToProvider } from "../../src/platform/secureStore";
import { useAiConfigStore } from "../../src/state/aiStore";
import { useLocaleStore, type LocalePreference } from "../../src/state/localeStore";
import { useThemeStore, type ThemeMode } from "../../src/state/themeStore";
import { SectionHeader, SettingsRow } from "../../src/ui/components";
import { error, selection, success as hapticSuccess } from "../../src/ui/haptics";
import { layout } from "../../src/ui/tokens";
import { useToast } from "../../src/ui/toast";
import { useColors } from "../../src/ui/useColors";

/**
 * P6 settings, slimmed to four groups (REQUIREMENTS-V2 section 6).
 *
 * What is gone and why it is not coming back here:
 *  - 导入收藏夹: the whole Bilibili import was removed (decision 1);
 *  - AI provider / key: AI is integrated by default, the user only decides
 *    whether new items are organized automatically (decision 4);
 *  - 触感反馈: no longer a user-facing preference;
 *  - 数据: the group is gone, and 导出备份 moved to the categories page, where
 *    the things it exports (categories + items) already live.
 *
 * 语言 is a read-only row on purpose: the app follows the system language and
 * there is no in-app switcher (owner decision, 2026-11-27).
 */
export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { show } = useToast();

  const sendToProvider = useAiConfigStore((state) => state.sendToProvider);
  const configured = useAiConfigStore((state) => state.configured);
  const failure = useAiConfigStore((state) => state.failure);
  const refresh = useAiConfigStore((state) => state.refresh);

  /**
   * A build without a key cannot summarize no matter where the switch is, so the
   * row says so instead of pretending (BUG-020). The check is the build-time seed
   * plus what is actually on the phone: a key seeded by an earlier build still
   * counts, because provisioning only ever adds one.
   */
  const noKeyAvailable = configured === false && !hasProvisionedKey();

  const themeMode = useThemeStore((state) => state.mode);
  const setThemeMode = useThemeStore((state) => state.setMode);

  const localePreference = useLocaleStore((state) => state.preference);
  const setLocalePreference = useLocaleStore((state) => state.setPreference);

  const [togglePending, setTogglePending] = useState(false);
  const [themePending, setThemePending] = useState(false);
  const [localePending, setLocalePending] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  // Export moved here from the categories page (v3 requirement). The flow is the
  // same repository call; only the entry point changed.
  const [exporting, setExporting] = useState(false);
  const [exportedPath, setExportedPath] = useState<string | null>(null);
  const [exportFailed, setExportFailed] = useState(false);
  const [storageLabel, setStorageLabel] = useState("—");
  const exportRunRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      // Storage is the size of the app's document directory: the SQLite file plus
      // every locally stored cover. Read on focus so an export or a big import is
      // reflected when the user comes back to this page.
      void (async () => {
        try {
          const dir = new Directory(Paths.document);
          const bytes = dir.size;
          setStorageLabel(bytes === null ? "—" : formatBytes(bytes));
        } catch {
          setStorageLabel("—");
        }
      })();
    }, [refresh]),
  );

  /**
   * The single 自动整理 switch.
   *
   * It maps onto the existing send-to-provider preference: with a key present
   * and the switch on, new items are summarized automatically; with it off they
   * are only saved. No provider name and no key field are exposed anywhere on
   * this screen (decision 4).
   */
  const onToggleAutoOrganize = async (next: boolean): Promise<void> => {
    if (togglePending) {
      return;
    }
    setTogglePending(true);
    try {
      await writeSendToProvider(next);
      await refresh();
      selection();
      if (next) {
        // Switched back on: items saved while it was off can be organized now.
        enqueuePendingSummaries();
      }
    } catch {
      error();
      show({
        kind: "failed",
        text: t.settings.autoOrganizeSaveFailed,
        actionLabel: t.common.retry,
        onAction: () => void onToggleAutoOrganize(next),
      });
    } finally {
      setTogglePending(false);
    }
  };

  /**
   * Theme picker: three rows, one selected. No confirmation (L0) -- the row the
   * user taps is the row that becomes selected, and the repaint has already
   * happened by the time the store answers, so only a storage failure needs a
   * toast.
   */
  const onSelectTheme = async (next: ThemeMode): Promise<void> => {
    if (themePending || next === themeMode) {
      return;
    }
    selection();
    setThemePending(true);
    try {
      const saved = await setThemeMode(next);
      if (!saved) {
        error();
        show({ kind: "failed", text: t.settings.themeSaveFailed });
      }
    } finally {
      setThemePending(false);
    }
  };

  /** Build the JSON backup, write it, then hand it to the share sheet. */
  const onExport = async (): Promise<void> => {
    if (exportRunRef.current) {
      return;
    }
    exportRunRef.current = true;
    setExporting(true);
    setExportFailed(false);
    setExportedPath(null);
    try {
      const outcome = await exportBackup({ appVersion: version });
      if (outcome.status === "exported") {
        hapticSuccess();
        setExportedPath(outcome.displayPath);
        show({
          kind: "saved",
          text: t.settings.export.done(outcome.itemCount, outcome.displayPath),
        });
      } else if (outcome.status === "cancelled") {
        show({ kind: "already", text: t.settings.export.cancelled });
      } else {
        error();
        setExportFailed(true);
      }
    } catch {
      error();
      setExportFailed(true);
    } finally {
      setExporting(false);
      exportRunRef.current = false;
    }
  };

  /**
   * Language picker: three rows, one selected, applied immediately.
   *
   * No confirmation and no reload: the store update repaints every screen that
   * reads `t`, and a failed write rolls the choice back with a toast rather than
   * leaving the row showing a language the app is not in.
   */
  const onSelectLocale = async (next: LocalePreference): Promise<void> => {
    if (localePending || next === localePreference) {
      return;
    }
    selection();
    setLocalePending(true);
    try {
      const saved = await setLocalePreference(next);
      if (!saved) {
        error();
        show({ kind: "failed", text: t.settings.languageSaveFailed });
      }
    } finally {
      setLocalePending(false);
    }
  };

  const version = Constants.expoConfig?.version ?? "1.0.0";

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      {/* Tab root: no back button, and the title is the page's only header. */}
      <View className="flex-row items-center px-4" style={{ height: layout.headerHeight }}>
        <Text className="text-title text-ink" accessibilityRole="header">
          {t.settings.title}
        </Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: layout.pagePadding,
          paddingBottom: 32 + insets.bottom,
        }}
      >
        <SectionHeader title={t.settings.organizeSection} className="mt-2" />
        <View className="overflow-hidden rounded-xl border border-line">
          <SettingsRow
            variant="toggle"
            label={t.settings.autoOrganize}
            description={t.settings.autoOrganizeDescription}
            toggle={{ value: sendToProvider, onChange: (next) => void onToggleAutoOrganize(next) }}
            disabled={togglePending || noKeyAvailable}
          />
        </View>
        {noKeyAvailable ? (
          <Text className="mt-2 text-meta text-ink-subtle">{t.settings.autoOrganizeNoKey}</Text>
        ) : (
          <Text className="mt-2 text-meta text-ink-subtle">{t.settings.autoOrganizeHint}</Text>
        )}
        {failure !== null ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.settings.readFailedRetry}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={() => void refresh()}
            className="mt-1 self-start active:opacity-70"
          >
            <Text className="text-meta text-danger">{t.settings.readFailedRetry}</Text>
          </Pressable>
        ) : null}

        <SectionHeader title={t.settings.theme} className="mt-6" />
        <View className="overflow-hidden rounded-xl border border-line">
          <ThemeRows
            mode={themeMode}
            disabled={themePending}
            onSelect={(next) => void onSelectTheme(next)}
          />
        </View>
        <Text className="mt-2 text-meta text-ink-subtle">{t.settings.themeDescription}</Text>

        {/* Language is switchable now (owner request, 2026-11-29) and takes effect
            on the next render: `t` reads through the live locale, so nothing here
            reloads. "Follow the phone" stays available as the default. */}
        <SectionHeader title={t.settings.languageSection} className="mt-6" />
        <View className="overflow-hidden rounded-xl">
          <LanguageRows
            preference={localePreference}
            disabled={localePending}
            onSelect={(next) => void onSelectLocale(next)}
          />
        </View>
        <Text className="mt-2 text-meta text-ink-subtle">{t.settings.languageHint}</Text>

        {/* 导出备份 lives here (v3 requirement: all data actions in one place).
            It used to be a disclosure at the bottom of Categories, which made the
            page that shows the collection the page that exports it. */}
        <SectionHeader title={t.settings.dataSection} className="mt-6" />
        <View className="overflow-hidden rounded-xl">
          <SettingsRow
            variant="nav"
            label={t.settings.export.label}
            value="JSON"
            onPress={() => void onExport()}
            bordered
          />
          <SettingsRow variant="value" label={t.settings.storageRow} value={storageLabel} />
        </View>
        {exporting ? (
          <Text className="mt-2 text-meta text-ink-subtle">{t.settings.export.busy}</Text>
        ) : exportedPath !== null ? (
          <Text className="mt-2 text-meta text-ink-subtle">
            {t.settings.export.exportedTo(exportedPath)}
          </Text>
        ) : exportFailed ? (
          <Text className="mt-2 text-meta text-danger">{t.settings.export.failed}</Text>
        ) : (
          <Text className="mt-2 text-meta text-ink-subtle">{t.settings.localOnly}</Text>
        )}

        <SectionHeader title={t.settings.aboutSection} className="mt-6" />
        <View className="overflow-hidden rounded-xl border border-line">
          <ExpandableRow
            label={t.settings.privacyTitle}
            open={privacyOpen}
            bordered
            onToggle={() => setPrivacyOpen((value) => !value)}
            body={[
              t.settings.privacyBodyLocal,
              t.settings.privacyBodyAi,
              t.settings.privacyBodyKey,
            ].join("\n")}
          />
          <SettingsRow variant="value" label={t.settings.versionRow} value={version} />
        </View>
      </ScrollView>
    </View>
  );
}

/**
 * The three theme options, rendered as one radio group.
 *
 * Rows (not a segmented control) on purpose: this is a list of settings rows and
 * a 3-way segmented control at 16 pt would give each label about 100 pt. Rows
 * keep the 56 pt touch target and the existing `SettingsRow select` look
 * (checkmark on the selected row).
 */
function ThemeRows({
  mode,
  disabled,
  onSelect,
}: {
  readonly mode: ThemeMode;
  readonly disabled: boolean;
  readonly onSelect: (next: ThemeMode) => void;
}) {
  const options: readonly { readonly mode: ThemeMode; readonly label: string }[] = [
    { mode: "system", label: t.settings.themeSystem },
    { mode: "light", label: t.settings.themeLight },
    { mode: "dark", label: t.settings.themeDark },
  ];

  return (
    <View>
      {options.map((option) => (
        <SettingsRow
          key={option.mode}
          variant="select"
          label={option.label}
          selected={mode === option.mode}
          disabled={disabled}
          onPress={() => onSelect(option.mode)}
        />
      ))}
    </View>
  );
}

/**
 * The three language options, rendered as one radio group (mirrors ThemeRows).
 *
 * A group of rows rather than a two-way toggle because "follow the phone" is a
 * third state, not the absence of a choice.
 */
function LanguageRows({
  preference,
  disabled,
  onSelect,
}: {
  readonly preference: LocalePreference;
  readonly disabled: boolean;
  readonly onSelect: (next: LocalePreference) => void;
}) {
  const options: readonly { readonly id: LocalePreference; readonly label: string }[] = [
    { id: "system", label: t.settings.languageSystem },
    { id: "zh", label: t.settings.languageZh },
    { id: "en", label: t.settings.languageEn },
  ];

  return (
    <View>
      {options.map((option) => (
        <SettingsRow
          key={option.id}
          variant="select"
          label={option.label}
          selected={preference === option.id}
          disabled={disabled}
          onPress={() => onSelect(option.id)}
        />
      ))}
    </View>
  );
}

function ExpandableRow({
  label,
  body,
  open,
  bordered,
  onToggle,
}: {
  readonly label: string;
  readonly body: string;
  readonly open: boolean;
  readonly bordered: boolean;
  readonly onToggle: () => void;
}) {
  const colors = useColors();
  return (
    <View className={bordered ? "border-b border-line" : ""}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={label}
        onPress={onToggle}
        className="min-h-14 flex-row items-center bg-surface px-4 active:bg-sunken"
      >
        <Text className="flex-1 text-label text-ink">{label}</Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={20} color={colors.inkSubtle} />
      </Pressable>
      {open ? <Text className="bg-surface px-4 pb-3 text-meta text-ink-subtle">{body}</Text> : null}
    </View>
  );
}

/** Human size for the storage row; one decimal above 1 MB, none below. */
function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return String(bytes) + " B";
  }
  if (bytes < 1024 * 1024) {
    return (bytes / 1024).toFixed(0) + " KB";
  }
  if (bytes < 1024 * 1024 * 1024) {
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }
  return (bytes / (1024 * 1024 * 1024)).toFixed(1) + " GB";
}
