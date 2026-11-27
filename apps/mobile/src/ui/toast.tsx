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
import { AccessibilityInfo, Animated, Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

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
  const translateY = useRef(new Animated.Value(12)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextId = useRef(0);

  const clearTimer = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearTimer();
    if (reduceMotion) {
      translateY.setValue(0);
      opacity.setValue(0);
      setToast(null);
      setVisible(false);
      return;
    }
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: 12,
        duration: motion.base,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, { toValue: 0, duration: motion.base, useNativeDriver: true }),
    ]).start(() => {
      setToast(null);
      setVisible(false);
    });
  }, [clearTimer, opacity, reduceMotion, translateY]);

  const show = useCallback(
    (options: ToastOptions) => {
      clearTimer();
      nextId.current += 1;
      setToast({ ...options, id: nextId.current });
      setVisible(true);

      translateY.setValue(reduceMotion ? 0 : 12);
      opacity.setValue(0);
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: 0,
          duration: reduceMotion ? 0 : motion.base,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: reduceMotion ? 0 : motion.base,
          useNativeDriver: true,
        }),
      ]).start();

      timer.current = setTimeout(() => hide(), options.durationMs ?? DEFAULT_DURATION_MS);
    },
    [clearTimer, hide, opacity, reduceMotion, translateY],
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
          style={{ position: "absolute", left: 0, right: 0, bottom: insets.bottom + 16, zIndex: 20 }}
        >
          <Animated.View
            style={{ transform: [{ translateY }], opacity }}
            className="mx-4 flex-row items-center rounded-lg bg-ink px-4"
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
          >
            <View style={{ minHeight: 48 }} className="flex-1 flex-row items-center py-2">
              <Ionicons name={iconFor(toast.kind)} size={20} color={colors.inkInverse} />
              <Text className="ml-2 flex-1 text-label text-ink-inverse" numberOfLines={2}>
                {toast.text}
              </Text>
            </View>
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
                className="ml-2 active:opacity-70"
              >
                <Text className="text-label text-accent-inverse">{toast.actionLabel}</Text>
              </Pressable>
            ) : null}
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
