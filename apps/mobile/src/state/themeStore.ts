import { useColorScheme } from "react-native";
import { create } from "zustand";

import { readThemeMode, writeThemeMode, type ThemeMode } from "../platform/secureStore";
import { applyThemeToNative, STARTING_MODE } from "./themeBoot";

export type { ThemeMode };

/** What the UI actually paints with: the preference folded together with the OS. */
export type ResolvedScheme = "light" | "dark";

/**
 * The theme preference (P6): "system" follows the phone, "light"/"dark" pin it.
 *
 * One source of truth drives everything, and it is the *native* appearance
 * setting, not a JS-side flag:
 *
 *   secure storage  ->  this store  ->  Appearance.setColorScheme()
 *                                   ->  Android AppCompat night mode / iOS window
 *                                       overrideUserInterfaceStyle
 *                                   ->  RN `useColorScheme()` (useColors, elevation)
 *                                   ->  NativeWind's prefers-color-scheme
 *                                       (global.css --c-* variables, dark: variants)
 *
 * Pushing the choice into the OS is what makes the CSS-variable path work
 * without a second theming layer: global.css keeps its single
 * `@media (prefers-color-scheme: dark)` block and every `bg-surface`/`text-ink`
 * class follows, exactly as it did when the app only followed the system.
 *
 * The store is still the authority for `useColors()` (see ui/useColors.ts) so a
 * tap repaints on the same frame instead of waiting for the native event.
 */
export interface ThemeState {
  /** Stored preference; "system" until the first read finishes. */
  readonly mode: ThemeMode;
  refresh: () => Promise<void>;
  /** Writes the preference; false when storage rejected it (UI keeps old value). */
  setMode: (next: ThemeMode) => Promise<boolean>;
}

/** Fold a preference and the OS scheme into the scheme the UI must paint. */
export function resolveScheme(
  mode: ThemeMode,
  systemScheme: string | null | undefined,
): ResolvedScheme {
  if (mode === "light" || mode === "dark") {
    return mode;
  }
  return systemScheme === "dark" ? "dark" : "light";
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  mode: STARTING_MODE,

  async refresh() {
    let mode: ThemeMode = "system";
    try {
      mode = await readThemeMode();
    } catch {
      // Unreadable storage must not pin a theme the user never chose: fall back
      // to following the phone, which is also the default for a fresh install.
      mode = "system";
    }
    applyThemeToNative(mode);
    set({ mode });
  },

  async setMode(next) {
    if (next === get().mode) {
      return true;
    }
    const previous = get().mode;
    // Optimistic: "切换立即生效" means the repaint cannot wait for the keystore
    // write, so the native switch and the state flip happen first and are undone
    // together if the write fails.
    applyThemeToNative(next);
    set({ mode: next });
    try {
      await writeThemeMode(next);
      return true;
    } catch {
      applyThemeToNative(previous);
      set({ mode: previous });
      return false;
    }
  },
}));

/**
 * The scheme in force right now, for native-only props (StatusBar, elevation).
 *
 * Reads the store first and the OS second, so it is already correct on the frame
 * the user taps, and it keeps tracking the OS afterwards while mode is "system".
 */
export function useThemeScheme(): ResolvedScheme {
  const mode = useThemeStore((state) => state.mode);
  const systemScheme = useColorScheme();
  return resolveScheme(mode, systemScheme);
}
