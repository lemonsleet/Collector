import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

/**
 * Semantic haptics facade. Screens ask for meaning ("tap", "success"), never for
 * an impact style, so tuning the feel later is one edit here.
 *
 * Rules:
 * - Every call is fire-and-forget. A missing native module (a dev build that has
 *   not been rebuilt yet), a device without a vibrator or a rejected promise
 *   must never surface as an app error, so every path is swallowed here.
 * - The preference switch flips one module-level flag; when it is off the calls
 *   return before touching the native module at all.
 * - web (and any other non-mobile target) is a no-op.
 */

const SUPPORTED = Platform.OS === "android" || Platform.OS === "ios";

/** Default on (P6); the settings store hydrates this at launch. */
let enabled = true;

/** Called by the settings store when the preference is loaded or changed. */
export function setHapticsEnabled(next: boolean): void {
  enabled = next;
}

function play(effect: () => Promise<void>): void {
  if (!enabled || !SUPPORTED) {
    return;
  }
  try {
    effect().catch(() => undefined);
  } catch {
    // Synchronous failures (native module not linked) are silent by design:
    // feedback is decoration, the action it accompanies must still complete.
  }
}

/** Light impact: pressing the FAB, a primary button, an inline action. */
export function tap(): void {
  play(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}

/** Positive outcome: saved, imported, connected. */
export function success(): void {
  play(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
}

/** Attention without failure: delete executed, duplicate encountered. */
export function warning(): void {
  play(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
}

/** Failed outcome: save/delete failed, invalid key. */
export function error(): void {
  play(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
}

/** Moving between states: sheet settled, settings switch flipped. */
export function selection(): void {
  play(() => Haptics.selectionAsync());
}
