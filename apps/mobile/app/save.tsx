import { canonicalizeUrl, extractUrlFromShareText, type Platform } from "@collector/core";
import BottomSheet, {
  BottomSheetBackdrop,
  BottomSheetFooter,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
  type BottomSheetFooterProps,
} from "@gorhom/bottom-sheet";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Pressable, Text, View } from "react-native";
import type { TextInput } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ingest } from "../src/data/ingest";
import { shortLinkHttpClient } from "../src/data/http";
import { t } from "../src/i18n/copy";
import { useIsOffline } from "../src/state/network";
import { OfflineBanner } from "../src/ui/components/OfflineBanner";
import { PlatformChip } from "../src/ui/components/PlatformChip";
import { TextField } from "../src/ui/components/TextField";
import { Button } from "../src/ui/components/ui/button";
import { shortUrl } from "../src/ui/format";
import { error, selection, success, tap, warning } from "../src/ui/haptics";
import { hitSlop, layout } from "../src/ui/tokens";
import { useColors } from "../src/ui/useColors";

interface Preview {
  readonly canonical: string;
  readonly platform: Platform;
}

interface Feedback {
  readonly text: string;
  readonly tone: "error" | "info";
  readonly action?: "note" | "view" | "retry";
}

const NOTE_MIN_CHARS = 10;

/**
 * P5 as a real bottom sheet.
 *
 * The route stays /save with presentation: "transparentModal" (SCREENS §P5) so
 * the Feed underneath stays mounted and visible behind the scrim. The sheet is
 * an in-page BottomSheet rather than a BottomSheetModal on purpose: a
 * BottomSheetModal mounts its own native Modal window on top of this transparent
 * route window, i.e. two composite layers for one sheet — the same class of
 * Android transparent-window flash this POC is fixing. In-page, everything the
 * user sees (scrim + surface) lives in the single window the route already owns,
 * and the navigator animation is turned off in app/_layout.tsx so the sheet is
 * the only thing that moves.
 */
/**
 * No fixed snap point: the sheet is sized to its content (dynamic sizing).
 *
 * It used to open at 55% of the screen, which is right for a long URL plus a
 * preview but leaves a large dead gap above the buttons when the input is empty --
 * the sheet said "there is more here" while showing nothing. With dynamic sizing
 * the sheet hugs whatever it actually contains, and the ceiling below keeps a long
 * note from filling the screen.
 *
 * The ceiling is in points, not a percentage: `maxDynamicContentSize` takes a
 * number, and 620 is roughly 86% of the shortest phone this app targets.
 */
const MAX_CONTENT_HEIGHT = 620;
/** SPEC radius.xl (sheet top corners). */
const SHEET_RADIUS = 16;
/** Let the entrance settle before the keyboard opens (autoFocus on mount races it). */
const FOCUS_FALLBACK_MS = 400;
/**
 * Safety net if the sheet never reports its closed state. The library's own
 * close animation is 250 ms (Android timing) / a fast spring (iOS), so 600 ms
 * only fires when onChange(-1) is genuinely missed.
 */
const CLOSE_FALLBACK_MS = 600;

export default function SaveScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const offline = useIsOffline();

  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [duplicateId, setDuplicateId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const sheetRef = useRef<BottomSheet>(null);
  const inputRef = useRef<TextInput>(null);
  const focusedOnce = useRef(false);
  /** Selection haptic fires once, on the entrance settle (not on every re-open). */
  const settledOnce = useRef(false);
  /** Navigation to run once the sheet has finished closing. */
  const pendingNav = useRef<(() => void) | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigated = useRef(false);

  const trimmed = text.trim();
  const candidate = extractUrlFromShareText(trimmed);

  useEffect(() => {
    let active = true;

    if (trimmed.length === 0) {
      setPreview(null);
      setFeedback(null);
      setDuplicateId(null);
      return () => {
        active = false;
      };
    }

    if (candidate === null) {
      setPreview(null);
      setDuplicateId(null);
      if (trimmed.length < NOTE_MIN_CHARS) {
        setFeedback({ text: t.save.notALink, tone: "error" });
      } else {
        setFeedback({
          text: t.save.notALinkQuestion,
          tone: "info",
          action: "note",
        });
      }
      return () => {
        active = false;
      };
    }

    setFeedback(null);
    setDuplicateId(null);

    const timer = setTimeout(() => {
      void (async () => {
        try {
          const canonical = await canonicalizeUrl(candidate, { http: shortLinkHttpClient });
          if (!active) {
            return;
          }
          setPreview({ canonical: canonical.canonical, platform: canonical.platform });
        } catch {
          if (!active) {
            return;
          }
          setPreview(null);
          setFeedback({ text: t.save.notALink, tone: "error" });
        }
      })();
    }, 300);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [candidate, trimmed]);

  const goBack = useCallback((): void => {
    if (navigated.current) {
      return;
    }
    navigated.current = true;
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  }, [router]);

  const openItem = useCallback(
    (id: string): void => {
      if (navigated.current) {
        return;
      }
      navigated.current = true;
      router.replace({ pathname: "/item/[id]", params: { id } });
    },
    [router],
  );

  /** Run the queued navigation exactly once, however the close was triggered. */
  const runPendingNav = useCallback((): void => {
    if (closeTimer.current !== null) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    const next = pendingNav.current ?? goBack;
    pendingNav.current = null;
    next();
  }, [goBack]);

  /**
   * Ask the sheet to close and hand navigation to runPendingNav. Closing first
   * (instead of popping the route) is what keeps the exit animated: the sheet
   * slides down over the Feed, then the transparent route is popped.
   */
  const requestClose = useCallback(
    (after?: () => void): void => {
      if (pendingNav.current !== null) {
        // Already closing: a late save result may still upgrade "back to Feed"
        // into "open the item", which keeps the old close-then-navigate parity.
        if (after !== undefined) {
          pendingNav.current = after;
        }
        return;
      }
      pendingNav.current = after ?? goBack;
      sheetRef.current?.close();
      if (closeTimer.current === null) {
        closeTimer.current = setTimeout(() => {
          closeTimer.current = null;
          runPendingNav();
        }, CLOSE_FALLBACK_MS);
      }
    },
    [goBack, runPendingNav],
  );

  // Focus after the entrance. onChange(0) fires when the sheet settles at its
  // snap point; the timer below covers the case where it never reports one.
  const focusInput = useCallback((): void => {
    if (focusedOnce.current) {
      return;
    }
    focusedOnce.current = true;
    inputRef.current?.focus();
  }, []);

  const handleChange = useCallback(
    (index: number): void => {
      if (index === -1) {
        runPendingNav();
        return;
      }
      if (!settledOnce.current) {
        settledOnce.current = true;
        selection();
      }
      focusInput();
    },
    [focusInput, runPendingNav],
  );

  useEffect(() => {
    const timer = setTimeout(focusInput, FOCUS_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [focusInput]);

  useEffect(() => {
    return () => {
      if (closeTimer.current !== null) {
        clearTimeout(closeTimer.current);
        closeTimer.current = null;
      }
    };
  }, []);

  // Android hardware back = cancel: close the sheet first so the exit animates,
  // instead of letting the navigator pop the transparent route instantly.
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      requestClose();
      return true;
    });
    return () => subscription.remove();
  }, [requestClose]);

  const onSave = async (): Promise<void> => {
    if (preview === null || saving) {
      return;
    }
    setSaving(true);
    setFeedback(null);
    setDuplicateId(null);
    try {
      const result = await ingest({
        kind: "text",
        url: preview.canonical,
        text: trimmed,
        origin: "manual",
      });
      if (result.duplicated) {
        setDuplicateId(result.item.id);
        setFeedback({ text: t.save.alreadySaved, tone: "info", action: "view" });
        warning();
        setSaving(false);
        return;
      }
      success();
      requestClose(() => openItem(result.item.id));
    } catch {
      error();
      setFeedback({ text: t.save.saveFailed, tone: "error", action: "retry" });
      setSaving(false);
    }
  };

  const onSaveNote = async (): Promise<void> => {
    if (saving) {
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const result = await ingest({ kind: "note", text: trimmed, origin: "manual" });
      success();
      requestClose(() => openItem(result.item.id));
    } catch {
      error();
      setFeedback({ text: t.save.saveFailed, tone: "error", action: "retry" });
      setSaving(false);
    }
  };

  const onReadClipboard = async (): Promise<void> => {
    try {
      const value = await Clipboard.getStringAsync();
      if (value.trim().length === 0) {
        setFeedback({ text: t.save.clipboardEmpty, tone: "error" });
        return;
      }
      setFeedback(null);
      setDuplicateId(null);
      setText(value.trim());
    } catch {
      setFeedback({ text: t.save.clipboardEmpty, tone: "error" });
    }
  };

  const runFeedbackAction = (): void => {
    if (feedback === null) {
      return;
    }
    if (feedback.action === "note") {
      void onSaveNote();
    } else if (feedback.action === "view" && duplicateId !== null) {
      tap();
      requestClose(() => openItem(duplicateId));
    } else if (feedback.action === "retry") {
      if (preview === null) {
        void onSaveNote();
      } else {
        void onSave();
      }
    }
  };

  const canSave = preview !== null && !saving;

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        // The scrim animates with the sheet position (UI thread); opacity is left
        // at 1 because the alpha already lives in the overlay token.
        opacity={1}
        pressBehavior="none"
        onPress={() => requestClose()}
        style={{ backgroundColor: colors.overlay }}
        accessibilityLabel={t.common.close}
      />
    ),
    [colors.overlay, requestClose],
  );

  /**
   * The action row, as the sheet's own footer.
   *
   * `BottomSheetFooter` is positioned by the library against the sheet's animated
   * position, so it rides above the keyboard and can never be scrolled away --
   * which is exactly what the two buttons need. It is deliberately NOT inside the
   * scroll view any more: with dynamic sizing the sheet is sized from its content,
   * and a footer inside that content was being clipped once the content hit the
   * ceiling (the reported symptom: the buttons simply were not there).
   */
  const renderFooter = useCallback(
    (props: BottomSheetFooterProps) => (
      <BottomSheetFooter {...props} bottomInset={insets.bottom}>
        <View
          className="bg-surface"
          style={{
            paddingHorizontal: layout.pagePadding,
            paddingTop: 12,
            paddingBottom: insets.bottom + 16,
          }}
        >
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Button
                variant="secondary"
                onPress={() => {
                  tap();
                  requestClose();
                }}
              >
                {t.common.cancel}
              </Button>
            </View>
            <View className="flex-1">
              <Button onPress={() => void onSave()} disabled={!canSave} loading={saving}>
                {saving ? t.common.saving : t.common.save}
              </Button>
            </View>
          </View>
        </View>
      </BottomSheetFooter>
    ),
    [canSave, insets.bottom, onSave, requestClose, saving],
  );

  return (
    <View className="flex-1" accessibilityViewIsModal>
      <BottomSheet
        ref={sheetRef}
        index={0}
        enableDynamicSizing
        maxDynamicContentSize={MAX_CONTENT_HEIGHT}
        enablePanDownToClose
        animateOnMount
        topInset={insets.top}
        // Following the keyboard is the library's job now: the old
        // KeyboardAvoidingView (Android "height" / iOS "padding") is gone.
        // "interactive" translates the whole sheet above the keyboard. On
        // Android the library skips that offset when it is told adjustResize,
        // because it expects the window itself to shrink. Expo SDK 57 is
        // edge-to-edge, where adjustResize no longer resizes the window (RN
        // reports IME insets instead), so the sheet stayed at 55% and the action
        // row sat behind the keyboard. Telling the library adjustPan ("the
        // window will not make room for you") makes it apply the offset itself.
        // The field below must be a BottomSheetTextInput too: a plain TextInput
        // never registers as the keyboard target, so the library drops the
        // keyboard event instead of following it.
        keyboardBehavior="interactive"
        keyboardBlurBehavior="restore"
        android_keyboardInputMode="adjustPan"
        enableBlurKeyboardOnGesture
        backdropComponent={renderBackdrop}
        backgroundStyle={{
          backgroundColor: colors.surface,
          borderTopLeftRadius: SHEET_RADIUS,
          borderTopRightRadius: SHEET_RADIUS,
        }}
        handleIndicatorStyle={{ backgroundColor: colors.line, width: 36, height: 4 }}
        onChange={handleChange}
        footerComponent={renderFooter}
      >
        {/* Only the scrolling content lives here. The action row is the sheet's
            `footerComponent` (see below), not a sibling View: with dynamic sizing
            the library measures THIS subtree to size the sheet, and a footer inside
            it was measured as part of the scroll content -- past the content ceiling
            it got clipped, which is why the two buttons disappeared. */}
        <BottomSheetScrollView
          contentContainerStyle={{
            paddingHorizontal: layout.pagePadding,
            paddingBottom: 16,
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          /*
           * The action row is the sheet's footerComponent, drawn ON TOP of this
           * scroll view. Without this flag the scroll content is not padded for
           * the footer's height, so the last row (读取剪贴板) slid underneath the
           * two buttons and could not be tapped.
           */
          enableFooterMarginAdjustment
        >
          {offline ? (
            <View className="mt-2 overflow-hidden rounded-md">
              <OfflineBanner variant="offline" text={t.save.offlineBanner} />
            </View>
          ) : null}

          <Text className="mt-2 text-heading text-ink" accessibilityRole="header">
            {t.save.title}
          </Text>

          <View className="mt-4">
            <TextField
              variant="multiline"
              value={text}
              onChangeText={(value) => {
                setText(value);
                setDuplicateId(null);
                setFeedback(null);
              }}
              placeholder={t.save.placeholder}
              inputRef={inputRef}
              minHeight={96}
              sheetInput
              accessibilityLabel={t.save.inputLabel}
            />
          </View>

          {/* asChild keeps this row's own layout while reusing the button's
              press/semantics contract (Slot merges the classNames). */}
          <Button
            variant="link"
            size="none"
            asChild
            hitSlop={hitSlop}
            onPress={() => void onReadClipboard()}
          >
            <Pressable
              accessibilityRole="button"
              className="mt-2 h-11 flex-row items-center self-start"
            >
              <Ionicons name="clipboard-outline" size={20} color={colors.accent} />
              <Text className="ml-2 text-label text-accent">{t.save.readClipboard}</Text>
            </Pressable>
          </Button>

          {preview !== null ? (
            <View className="mt-2 h-5 flex-row items-center">
              <PlatformChip platform={preview.platform} />
              <Text className="ml-2 flex-1 text-meta text-ink-subtle" numberOfLines={1}>
                {shortUrl(preview.canonical)}
              </Text>
            </View>
          ) : null}

          {feedback !== null ? (
            <View
              className={
                "mt-2 rounded-md p-3 " +
                (feedback.tone === "error" ? "bg-danger-soft" : "bg-sunken")
              }
              accessibilityLiveRegion="polite"
            >
              <View className="flex-row items-center">
                <Text
                  className={
                    "flex-1 text-meta " +
                    (feedback.tone === "error" ? "text-danger" : "text-ink-muted")
                  }
                >
                  {feedback.text}
                </Text>
                {feedback.action !== undefined ? (
                  <Button
                    variant="link"
                    size="none"
                    className="ml-2"
                    hitSlop={hitSlop}
                    onPress={runFeedbackAction}
                  >
                    {feedbackActionLabel(feedback)}
                  </Button>
                ) : null}
              </View>
            </View>
          ) : null}
        </BottomSheetScrollView>
      </BottomSheet>
    </View>
  );
}

function feedbackActionLabel(feedback: Feedback): string {
  if (feedback.action === "note") {
    return t.save.saveAsNote;
  }
  if (feedback.action === "view") {
    return t.common.viewItem;
  }
  return t.common.retry;
}
