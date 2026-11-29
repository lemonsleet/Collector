import Ionicons from "@expo/vector-icons/Ionicons";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AccessibilityInfo, Platform, Pressable, Text, View } from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t } from "../i18n/copy";
import { motion } from "./tokens";
import { useColors } from "./useColors";
import { useReduceMotion } from "./useReduceMotion";

export type ToastKind = "saved" | "already" | "deleted" | "failed";

export interface ToastOptions {
  readonly kind: ToastKind;
  readonly text: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
  readonly durationMs?: number;
}

interface ToastEntry extends ToastOptions {
  readonly id: number;
}

interface ToastContextValue {
  show: (options: ToastOptions) => void;
  hide: () => void;
  readonly visible: boolean;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const DEFAULT_DURATION_MS = 5_000;

/** SPEC 7 motion.base: 180 ms, bezier(0.2, 0, 0, 1). */
const EASING = Easing.bezier(0.2, 0, 0, 1);

/** Toast enters from translateY(12) with opacity 0 (SPEC 7 whitelist #2). */
const ENTER_OFFSET = 12;

/**
 * How far above the safe area the toast sits.
 *
 * It used to sit 16 pt up, which is exactly where the detail screen's bottom
 * toolbar lives: every "saved" toast landed on top of 收藏 / 归档 / 编辑 and
 * swallowed the taps for five seconds. The bar is 48 pt of content plus its
 * padding, so the toast clears it with room to spare and still reads as
 * "attached to the bottom" on screens that have no bar at all.
 */
const BOTTOM_OFFSET = 84;

function iconFor(
  kind: ToastKind,
): "checkmark-circle" | "information-circle" | "trash" | "alert-circle" {
  switch (kind) {
    case "saved":
      return "checkmark-circle";
    case "already":
      return "information-circle";
    case "deleted":
      return "trash";
    case "failed":
      return "alert-circle";
  }
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const reduceMotion = useReduceMotion();
  const [toast, setToast] = useState<ToastEntry | null>(null);
  const [visible, setVisible] = useState(false);

  // One 0..1 progress drives both properties, so enter and exit can never drift
  // apart: 0 = off-screen + transparent, 1 = in place + opaque.
  const progress = useSharedValue(0);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextId = useRef(0);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * ENTER_OFFSET }],
  }));

  const clearTimer = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const unmount = useCallback(() => {
    setToast(null);
    setVisible(false);
  }, []);

  const hide = useCallback(() => {
    clearTimer();
    if (reduceMotion) {
      progress.value = 0;
      unmount();
      return;
    }
    progress.value = withTiming(
      0,
      { duration: motion.base, easing: EASING },
      (finished?: boolean) => {
        "worklet";
        if (finished) {
          runOnJS(unmount)();
        }
      },
    );
  }, [clearTimer, progress, reduceMotion, unmount]);

  const show = useCallback(
    (options: ToastOptions) => {
      clearTimer();
      nextId.current += 1;
      setToast({ ...options, id: nextId.current });
      setVisible(true);

      // Restart from the off state so a replacing toast re-enters instead of
      // snapping (same behaviour as the previous JS-thread version).
      progress.value = 0;
      progress.value = reduceMotion
        ? 1
        : withTiming(1, { duration: motion.base, easing: EASING });

      timer.current = setTimeout(() => hide(), options.durationMs ?? DEFAULT_DURATION_MS);
    },
    [clearTimer, hide, progress, reduceMotion],
  );

  useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  useEffect(() => {
    if (toast === null) {
      return;
    }
    if (Platform.OS === "ios") {
      AccessibilityInfo.announceForAccessibility(toast.text);
    }
  }, [toast]);

  const value = useMemo<ToastContextValue>(
    () => ({ show, hide, visible }),
    [hide, show, visible],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast !== null ? (
        <View
          pointerEvents="box-none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: insets.bottom + BOTTOM_OFFSET,
            zIndex: 20,
          }}
        >
          <Animated.View style={animatedStyle}>
            {/*
             * Tapping anywhere on the toast dismisses it.
             *
             * A toast can sit for five seconds over content the user has already
             * moved on from, and the only way out used to be waiting. The action
             * button is a child Pressable, so it still wins the touch when the
             * tap lands on it -- dismissing and running the action are the same
             * gesture, in that order.
             */}
            <View className="mx-4 flex-row items-center rounded-lg bg-ink px-4">
              {/*
               * The dismiss target and the action button are SIBLINGS, not nested.
               *
               * They used to be a Pressable inside a Pressable, and the action lost:
               * tapping 撤销 dismissed the toast and never ran the callback, so the
               * item stayed archived while the UI implied the undo had happened
               * (BUG-024). Two siblings cannot compete for the same touch.
               */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={toast.text + ". " + t.common.dismissA11y}
                onPress={hide}
                style={{ minHeight: 48 }}
                className="flex-1 flex-row items-center py-2 active:opacity-90"
              >
                <View
                  className="flex-1 flex-row items-center"
                  accessibilityLiveRegion="polite"
                  accessibilityRole="alert"
                >
                  <Ionicons name={iconFor(toast.kind)} size={20} color={colors.inkInverse} />
                  <Text className="ml-2 flex-1 text-label text-ink-inverse" numberOfLines={2}>
                    {toast.text}
                  </Text>
                </View>
              </Pressable>
              {toast.actionLabel !== undefined && toast.onAction !== undefined ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={toast.actionLabel}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  onPress={() => {
                    const action = toast.onAction;
                    hide();
                    action?.();
                  }}
                  style={{ minHeight: 48, justifyContent: "center" }}
                  className="ml-3 active:opacity-70"
                >
                  <Text className="text-label text-accent-inverse">{toast.actionLabel}</Text>
                </Pressable>
              ) : null}
            </View>
          </Animated.View>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const value = useContext(ToastContext);
  if (value === null) {
    throw new Error("useToast: ToastProvider is missing");
  }
  return value;
}
