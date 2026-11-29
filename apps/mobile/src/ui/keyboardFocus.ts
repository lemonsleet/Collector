/**
 * One tiny bus for "an input just took focus".
 *
 * Why it exists: on Android this app runs edge-to-edge, so the activity window
 * is NOT resized when the IME opens (the frame stays 0..screenHeight). Android's
 * ScrollView therefore never auto-scrolls a focused field into view, because the
 * field is technically still inside the (unchanged) scroll bounds. The only way
 * to keep a form usable is to measure the focused input and scroll it above the
 * keyboard ourselves -- and that needs a focus signal.
 *
 * React Native has no global focus event, so TextField reports here on its own
 * onFocus. Keeping the report out of props means a new form cannot forget it:
 * any TextField anywhere in the tree participates automatically.
 */

type Listener = () => void;

/**
 * Registration order approximates stacking order: a screen mounts before the
 * modal opened on top of it, so the last listener is the innermost form and the
 * only one that should react.
 */
const listeners: Listener[] = [];

export function subscribeInputFocus(listener: Listener): () => void {
  listeners.push(listener);
  return () => {
    const index = listeners.indexOf(listener);
    if (index >= 0) {
      listeners.splice(index, 1);
    }
  };
}

/** Called from TextField's onFocus, after TextInputState has recorded the input. */
export function notifyInputFocus(): void {
  const innermost = listeners[listeners.length - 1];
  if (innermost !== undefined) {
    innermost();
  }
}
