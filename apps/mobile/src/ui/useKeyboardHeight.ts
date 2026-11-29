import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";

/**
 * Height of the software keyboard, 0 when it is closed.
 *
 * Needed because this app is edge-to-edge on Android (targetSdk >= 35 forces it):
 * the window no longer shrinks for the IME, so a view pinned to the bottom of the
 * window stays where it is and simply ends up UNDER the keyboard. Anything
 * floating near the bottom edge -- the feed's add button, a toast -- has to be
 * lifted by hand.
 *
 * Android reports keyboardDidShow/DidHide (there is no willShow there); iOS
 * reports both, and willShow gives a usable height before the animation starts,
 * so the bar can move with the keyboard instead of after it.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

    const show = Keyboard.addListener(showEvent, (event) => {
      setHeight(event.endCoordinates.height);
    });
    const hide = Keyboard.addListener(hideEvent, () => {
      setHeight(0);
    });

    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return height;
}
