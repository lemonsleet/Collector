import { useCallback, useEffect, useRef, useState } from "react";
import {
  Dimensions,
  Keyboard,
  ScrollView,
  TextInput,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
} from "react-native";

import { subscribeInputFocus } from "../keyboardFocus";

/**
 * Gap kept between the focused field and the top of the keyboard, so the field
 * never sits flush against the IME and its suggestion strip.
 */
const FIELD_GAP = 16;
/**
 * How long we keep re-checking after focus. Android sends keyboardDidShow
 * before the IME finishes animating, and some OEMs send it again once the
 * suggestion strip lays out; re-measuring for a few hundred ms lands the field
 * correctly on the first tap instead of on the second.
 */
const SETTLE_MS = 450;
const SETTLE_STEP_MS = 60;

interface KeyboardAwareScrollViewProps extends ScrollViewProps {
  /**
   * Extra room under the last field (safe-area inset, page padding). Added on
   * top of the keyboard padding so the bottom of the form stays reachable.
   */
  readonly bottomInset?: number;
}

/**
 * The scroll container every form in this app uses.
 *
 * Why this exists at all: Android here is edge-to-edge (targetSdk 35 forces it),
 * so the activity window keeps its full height when the IME opens. Two things
 * follow from that, and both are the reason a plain ScrollView leaves the field
 * under the keyboard:
 *
 *  1. React Native never auto-scrolls the focused field into view, because the
 *     field is still inside the (unchanged) scroll bounds. KeyboardAvoidingView
 *     does not help either -- it reacts to layout frames that never change.
 *  2. The content ends where the window ends, so the last fields cannot even be
 *     scrolled above the keyboard without extra padding.
 *
 * So this component does exactly two things, in one place:
 *  - it adds the keyboard height as content padding while the IME is open;
 *  - on focus it measures the focused input in window coordinates and scrolls
 *    by the precise overlap with the keyboard top.
 *
 * The measurement is deliberately ours and not
 * scrollResponderScrollNativeHandleToKeyboard(): that helper positions against
 * Keyboard.metrics().screenY, which ReactRootView reports as the visible view
 * area bottom -- the full window height here -- so it computes the wrong delta.
 */
export function KeyboardAwareScrollView({
  bottomInset = 0,
  contentContainerStyle,
  onScroll,
  ...rest
}: KeyboardAwareScrollViewProps) {
  const scrollRef = useRef<ScrollView>(null);
  const offsetRef = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [padding, setPadding] = useState(0);

  const clearTimers = useCallback(() => {
    for (const timer of timers.current) {
      clearTimeout(timer);
    }
    timers.current = [];
  }, []);

  /** Keyboard height in dp, or 0 while it is closed. */
  const keyboardHeight = useCallback((): number => {
    const metrics = Keyboard.metrics();
    return metrics === undefined ? 0 : Math.round(metrics.height);
  }, []);

  const sync = useCallback(() => {
    setPadding(keyboardHeight());
  }, [keyboardHeight]);

  /** Scroll just enough that the focused field clears the keyboard. */
  const revealFocused = useCallback(() => {
    const height = keyboardHeight();
    if (height <= 0) {
      return;
    }
    const input = TextInput.State.currentlyFocusedInput();
    if (input === null || input === undefined) {
      return;
    }
    const keyboardTop = Dimensions.get("window").height - height;
    input.measureInWindow((_x, y, _width, fieldHeight) => {
      const overlap = y + fieldHeight + FIELD_GAP - keyboardTop;
      if (overlap <= 0) {
        return;
      }
      scrollRef.current?.scrollTo({
        y: offsetRef.current + overlap,
        animated: true,
      });
    });
  }, [keyboardHeight]);

  useEffect(() => {
    // A screen can mount while the IME is already up (arriving from a search
    // field, for example), so seed from the current metrics instead of zero.
    sync();
    const show = Keyboard.addListener("keyboardDidShow", sync);
    const hide = Keyboard.addListener("keyboardDidHide", sync);
    return () => {
      clearTimers();
      show.remove();
      hide.remove();
    };
  }, [sync, clearTimers]);

  useEffect(() => {
    return subscribeInputFocus(() => {
      // TextInputState records the input before TextField calls us, so the first
      // attempt can run immediately (the IME is usually still open from the
      // previous field). The rest of the window covers the first field of a form,
      // whose IME height is only known after keyboardDidShow.
      clearTimers();
      const startedAt = Date.now();
      const tick = (): void => {
        revealFocused();
        if (Date.now() - startedAt < SETTLE_MS) {
          timers.current.push(setTimeout(tick, SETTLE_STEP_MS));
        }
      };
      tick();
    });
  }, [revealFocused, clearTimers]);

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>): void => {
      offsetRef.current = event.nativeEvent.contentOffset.y;
      onScroll?.(event);
    },
    [onScroll],
  );

  return (
    <ScrollView
      ref={scrollRef}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      scrollEventThrottle={16}
      onScroll={handleScroll}
      contentContainerStyle={[
        contentContainerStyle,
        { paddingBottom: padding + bottomInset },
      ]}
      {...rest}
    />
  );
}
