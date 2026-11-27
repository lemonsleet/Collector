import Ionicons from "@expo/vector-icons/Ionicons";
import Constants from "expo-constants";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { exportBackup, type ExportProgress } from "../src/data/export";
import { enqueuePendingSummaries } from "../src/data/ingest";
import { getFeedCounts } from "../src/data/itemRepo";
import { t } from "../src/i18n/copy";
import { writeSendToProvider } from "../src/platform/secureStore";
import { useAiConfigStore } from "../src/state/aiStore";
import { useBilibiliStore } from "../src/state/bilibiliStore";
import { useFolderStore } from "../src/state/folderStore";
import { useHapticsStore } from "../src/state/hapticsStore";
import { useThemeStore, type ThemeMode } from "../src/state/themeStore";
import { IconButton, SectionHeader, SettingsRow } from "../src/ui/components";
import { Button } from "../src/ui/components/ui/button";
import { error, selection, success } from "../src/ui/haptics";
import { hitSlop, layout } from "../src/ui/tokens";
import { useToast } from "../src/ui/toast";
import { useColors } from "../src/ui/useColors";

/** Progress is only worth showing when the export takes more than one page. */
const EXPORT_PROGRESS_VISIBLE_OVER = 200;

/** How long the inline "saved to ..." confirmation stays (SCREENS §P6). */
const EXPORT_DONE_VISIBLE_MS = 5000;

/**
 * P6 settings (PRD §6.4 P6, SCREENS §P6).
 *
 * Four "is it still alive" groups: AI, interaction, data, about. No skeleton:
 * everything except the item count is read synchronously from the session cache.
 * The export row runs the real backup (D slice): build, page-by-page write,
 * then the system save panel; the row itself reports progress and cancellation.
 */
export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { show } = useToast();

  const configured = useAiConfigStore((state) => state.configured);
  const sendToProvider = useAiConfigStore((state) => state.sendToProvider);
  const failure = useAiConfigStore((state) => state.failure);
  const refresh = useAiConfigStore((state) => state.refresh);

  const bilibiliStatus = useBilibiliStore((state) => state.status);
  const bilibiliName = useBilibiliStore((state) => state.name);
  const refreshBilibili = useBilibiliStore((state) => state.refresh);

  const hapticsEnabled = useHapticsStore((state) => state.enabled);
  const setHapticsEnabled = useHapticsStore((state) => state.setEnabled);

  const themeMode = useThemeStore((state) => state.mode);
  const setThemeMode = useThemeStore((state) => state.setMode);

  const folders = useFolderStore((state) => state.folders);
  const refreshFolders = useFolderStore((state) => state.refresh);

  const [togglePending, setTogglePending] = useState(false);
  const [hapticsPending, setHapticsPending] = useState(false);
  const [themePending, setThemePending] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  const [itemCount, setItemCount] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportedPath, setExportedPath] = useState<string | null>(null);
  const [exportFailed, setExportFailed] = useState(false);
  // A ref, not state: a second tap in the same frame must see the guard already set.
  const exportRunRef = useRef(false);
  const cancelExportRef = useRef(false);
  const restoreExportRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadItemCount = useCallback(async (): Promise<void> => {
    try {
      const counts = await getFeedCounts();
      setItemCount(counts.total);
    } catch {
      // An unreadable database is already surfaced by the Feed; the export row
      // simply keeps its neutral description.
      setItemCount(null);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      void refreshBilibili();
      void loadItemCount();
      void refreshFolders();
    }, [refresh, refreshBilibili, loadItemCount, refreshFolders]),
  );

  useEffect(
    () => () => {
      if (restoreExportRef.current !== null) {
        clearTimeout(restoreExportRef.current);
      }
    },
    [],
  );

  const bilibiliValue =
    bilibiliStatus === "unknown"
      ? t.bilibili.row.valueUnknown
      : bilibiliStatus === "connected"
        ? bilibiliName !== null
          ? t.bilibili.account.connectedAs(bilibiliName)
          : t.bilibili.row.valueConnected
        : bilibiliStatus === "expired"
          ? t.bilibili.row.valueExpired
          : t.bilibili.row.valueDisconnected;

  const aiValue =
    failure !== null
      ? t.settings.aiValueReadFailed
      : configured === null
        ? t.settings.aiValueReading
        : configured
          ? t.settings.aiValueConfigured
          : t.settings.aiValueUnconfigured;

  const onToggleSend = async (next: boolean): Promise<void> => {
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
        text: t.settings.sendToggleSaveFailed,
        actionLabel: t.common.retry,
        onAction: () => void onToggleSend(next),
      });
    } finally {
      setTogglePending(false);
    }
  };

  const onToggleHaptics = async (next: boolean): Promise<void> => {
    if (hapticsPending) {
      return;
    }
    // Turning feedback off is itself a switch flip, so give the last tick before
    // the flag flips. Turning it on cannot tick until the write succeeds.
    if (!next) {
      selection();
    }
    setHapticsPending(true);
    try {
      const saved = await setHapticsEnabled(next);
      if (!saved) {
        error();
        show({ kind: "failed", text: t.settings.hapticsSaveFailed });
        return;
      }
      if (next) {
        selection();
      }
    } finally {
      setHapticsPending(false);
    }
  };

  /**
   * Theme picker: three rows, one selected. No confirmation (L0) — the row the
   * user taps is the row that becomes selected, and the repaint has already
   * happened by the time the store answers, so only a storage failure needs a
   * toast.
   */
  const onSelectTheme = async (next: ThemeMode): Promise<void> => {
    if (themePending || next === themeMode) {
      return;
    }
    // The tick belongs to the tap, not to the write: the repaint is optimistic,
    // so waiting for the keystore would make the feedback arrive late (or, on a
    // slow keystore, after the user already started another action).
    selection();
    setThemePending(true);
    try {
      const saved = await setThemeMode(next);
      if (!saved) {
        // The store rolled the native override back; say so instead of leaving
        // the user with a theme that will not survive a restart.
        error();
        show({ kind: "failed", text: t.settings.themeSaveFailed });
      }
    } finally {
      setThemePending(false);
    }
  };

  const version = Constants.expoConfig?.version ?? "1.0.0";

  const exportProgressText =
    exportProgress !== null && exportProgress.total > EXPORT_PROGRESS_VISIBLE_OVER
      ? t.settings.export.progress(exportProgress.written, exportProgress.total)
      : t.settings.export.busy;

  const onExport = async (): Promise<void> => {
    if (exportRunRef.current) {
      return;
    }
    exportRunRef.current = true;
    cancelExportRef.current = false;
    if (restoreExportRef.current !== null) {
      clearTimeout(restoreExportRef.current);
      restoreExportRef.current = null;
    }
    setExportFailed(false);
    setExportedPath(null);
    setExportProgress(null);
    setExporting(true);

    try {
      const outcome = await exportBackup({
        appVersion: version,
        isCancelled: () => cancelExportRef.current,
        onProgress: (progress) => setExportProgress(progress),
      });

      if (outcome.status === "exported") {
        success();
        setItemCount(outcome.itemCount);
        setExportedPath(outcome.displayPath);
        show({
          kind: "saved",
          text: t.settings.export.done(outcome.itemCount, outcome.displayPath),
        });
        // SCREENS §P6: the inline confirmation restores after five seconds.
        restoreExportRef.current = setTimeout(() => {
          setExportedPath(null);
          restoreExportRef.current = null;
        }, EXPORT_DONE_VISIBLE_MS);
        return;
      }

      if (outcome.status === "cancelled") {
        show({ kind: "already", text: t.settings.export.cancelled });
        return;
      }

      error();
      setExportFailed(true);
      show({
        kind: "failed",
        text: t.settings.export.failed,
        actionLabel: t.common.retry,
        onAction: () => void onExport(),
      });
    } finally {
      setExporting(false);
      setExportProgress(null);
      exportRunRef.current = false;
    }
  };

  const onCancelExport = (): void => {
    cancelExportRef.current = true;
  };

  const goBack = (): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="h-14 flex-row items-center px-2">
        <IconButton icon="chevron-back" label={t.common.back} onPress={goBack} />
        <Text className="text-heading text-ink">{t.settings.title}</Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: layout.pagePadding,
          paddingBottom: 32 + insets.bottom,
        }}
      >
        <SectionHeader title={t.settings.accountSection} className="mt-2" />
        <View className="overflow-hidden rounded-xl border border-line">
          <SettingsRow
            variant="nav"
            label={t.bilibili.row.label}
            value={bilibiliValue}
            description={t.bilibili.row.description}
            onPress={() => router.push("/settings/bilibili")}
          />
        </View>

        <SectionHeader title={t.settings.aiSection} className="mt-6" />
        <View className="overflow-hidden rounded-xl border border-line">
          <SettingsRow
            variant="nav"
            label={t.settings.aiProviderRow}
            value={aiValue}
            bordered
            onPress={() => router.push("/settings/ai")}
          />
          <SettingsRow
            variant="toggle"
            label={t.settings.sendToProvider}
            description={t.settings.sendToProviderDescription}
            toggle={{ value: sendToProvider, onChange: (next) => void onToggleSend(next) }}
            disabled={togglePending}
          />
        </View>
        <Text className="mt-2 text-meta text-ink-subtle">{t.settings.sendToProviderHint}</Text>
        {failure !== null ? (
          // Evidence that the reusables Button lands on the existing tokens: the
          // link variant contributes no box, textClassName keeps meta/danger, so
          // this renders exactly like the plain Pressable it replaced.
          <Button
            variant="link"
            size="none"
            className="mt-1 self-start"
            textClassName="text-meta text-danger"
            hitSlop={hitSlop}
            onPress={() => void refresh()}
          >
            {t.settings.readFailedRetry}
          </Button>
        ) : null}

        <SectionHeader title={t.settings.interaction} className="mt-6" />
        <View className="overflow-hidden rounded-xl border border-line">
          <SettingsRow
            variant="toggle"
            label={t.settings.haptics}
            toggle={{ value: hapticsEnabled, onChange: (next) => void onToggleHaptics(next) }}
            disabled={hapticsPending}
            bordered
          />
          <ThemeRows
            mode={themeMode}
            disabled={themePending}
            onSelect={(next) => void onSelectTheme(next)}
          />
        </View>
        <Text className="mt-2 text-meta text-ink-subtle">{t.settings.hapticsDescription}</Text>
        <Text className="mt-1 text-meta text-ink-subtle">{t.settings.themeDescription}</Text>

        <SectionHeader title={t.settings.dataSection} className="mt-6" />
        <View className="overflow-hidden rounded-xl border border-line">
          <SettingsRow
            variant="nav"
            label={t.folders.title}
            value={t.folders.categoryCount(folders.length)}
            bordered
            onPress={() => router.push("/folders")}
          />
          {exporting ? (
            <View className="min-h-14 flex-row items-center bg-surface px-4">
              <Text
                className="flex-1 text-label text-ink"
                numberOfLines={1}
                accessibilityLiveRegion="polite"
              >
                {exportProgressText}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.common.cancel}
                hitSlop={hitSlop}
                onPress={onCancelExport}
                className="ml-2 active:opacity-70"
              >
                <Text className="text-label text-accent">{t.common.cancel}</Text>
              </Pressable>
            </View>
          ) : (
            <SettingsRow
              variant="action"
              label={t.settings.export.label}
              description={itemCount === 0 ? t.settings.export.emptyHint : undefined}
              onPress={() => void onExport()}
            />
          )}
          {!exporting && exportedPath !== null ? (
            <View className="border-t border-line bg-surface px-4 py-2">
              <Text className="text-meta text-ink-subtle">
                {t.settings.export.exportedTo(exportedPath)}
              </Text>
            </View>
          ) : null}
          {!exporting && exportFailed ? (
            <View className="flex-row items-center border-t border-line bg-surface px-4 py-2">
              <Text className="flex-1 text-meta text-danger">{t.settings.export.failed}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.common.retry}
                hitSlop={hitSlop}
                onPress={() => void onExport()}
                className="ml-2 active:opacity-70"
              >
                <Text className="text-meta text-accent">{t.common.retry}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
        <Text className="mt-2 text-meta text-ink-subtle">{t.settings.localOnly}</Text>
        <Text className="mt-1 text-meta text-ink-subtle">{t.settings.imagesExcluded}</Text>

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
          <ExpandableRow
            label={t.settings.shareTitle}
            open={shareOpen}
            bordered
            onToggle={() => setShareOpen((value) => !value)}
            body={[
              t.settings.shareBodyOpen,
              t.settings.shareBodySwipe,
              t.settings.shareBodyPaste,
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
 * Rows (not a segmented control) on purpose: SPEC §P6 is a list of settings rows
 * and a 3-way segmented control at 16 pt would give each label ~100 pt. Rows keep
 * the 56 pt touch target, the existing `SettingsRow select` look (checkmark on
 * the selected row) and the row-group border rhythm. Accessibility follows
 * SettingsRow's own contract for `select` (role button + selected state, SPEC
 * §12), so this needs no new component.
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
      {/* A group label, not a row: the three options below are one choice, so
          they read as a nested list under Theme rather than three peers of
          Haptic feedback. It also gives the radio group the name a screen reader
          needs. */}
      <View className="flex-row items-center bg-surface px-4 pb-1 pt-3">
        <Text className="text-meta text-ink-subtle">{t.settings.theme}</Text>
      </View>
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
