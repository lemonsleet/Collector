import { Appearance, Platform } from "react-native";

import { readThemeModeSync, type ThemeMode } from "../platform/secureStore";

/**
 * The theme preference, read and handed to the OS *before* anything else runs.
 *
 * Why a separate module: NativeWind captures the current colour scheme the first
 * time it registers the compiled CSS (i.e. when `global.css` is imported) and
 * then only follows native "appearance changed" events. That event cannot arrive
 * before the first frame, so a cold start with 深色 pinned on a light phone would
 * paint one frame of light tokens. Reading the preference and calling
 * `Appearance.setColorScheme` first makes NativeWind's initial snapshot already
 * the pinned scheme, so the very first frame is right.
 *
 * `app/_layout.tsx` therefore imports this module above `global.css`. Everything
 * else should use `state/themeStore`, which reuses `STARTING_MODE` and
 * `applyThemeToNative` so there is exactly one place that talks to the OS.
 */
function readStartingMode(): ThemeMode {
  try {
    return readThemeModeSync();
  } catch {
    // No synchronous binding (web, or a dev build older than this change):
    // "system" is both the fresh-install default and the only safe guess.
    return "system";
  }
}

/** Never throws: a platform without the Appearance module keeps the system scheme. */
export function applyThemeToNative(mode: ThemeMode): void {
  if (Platform.OS === "web") {
    return;
  }
  try {
    Appearance.setColorScheme(mode === "system" ? "unspecified" : mode);
  } catch {
    // Decoration, not correctness: the store stays authoritative for useColors().
  }
}

/** The stored preference as of process start. */
export const STARTING_MODE: ThemeMode = readStartingMode();

applyThemeToNative(STARTING_MODE);
