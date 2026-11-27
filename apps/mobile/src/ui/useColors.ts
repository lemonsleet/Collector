import { useThemeScheme } from "../state/themeStore";

/**
 * Native color values only (SPEC 11.3): ActivityIndicator, placeholderTextColor,
 * icon tints and StatusBar. Tailwind classes cannot reach those props.
 * Values mirror global.css; the two must stay in sync.
 */
export interface AppColors {
  readonly canvas: string;
  readonly surface: string;
  readonly sunken: string;
  /** Sheet / image-viewer scrim; includes its own alpha (global.css --c-overlay). */
  readonly overlay: string;
  readonly ink: string;
  readonly inkMuted: string;
  readonly inkSubtle: string;
  readonly inkDisabled: string;
  readonly inkInverse: string;
  readonly line: string;
  readonly lineStrong: string;
  readonly accent: string;
  readonly accentInverse: string;
  readonly danger: string;
  readonly success: string;
  readonly warn: string;
}

const light: AppColors = {
  canvas: "#F6F6F7",
  surface: "#FFFFFF",
  sunken: "#EFEFF2",
  overlay: "rgba(26,26,30,0.40)",
  ink: "#1A1A1E",
  inkMuted: "#55555E",
  inkSubtle: "#65656F",
  inkDisabled: "#A6A6AE",
  inkInverse: "#FFFFFF",
  line: "#E3E3E7",
  lineStrong: "#D2D2D8",
  accent: "#2563EB",
  accentInverse: "#A9C4FF",
  danger: "#C0261E",
  success: "#1F6B3B",
  warn: "#8A4B00",
};

const dark: AppColors = {
  canvas: "#0E0E10",
  surface: "#1A1A1E",
  sunken: "#26262B",
  overlay: "rgba(0,0,0,0.60)",
  ink: "#F2F2F4",
  inkMuted: "#B4B4BC",
  inkSubtle: "#9A9AA4",
  inkDisabled: "#6B6B74",
  inkInverse: "#0B1020",
  line: "#33333A",
  lineStrong: "#4A4A53",
  accent: "#7EA6FF",
  accentInverse: "#1D4ED8",
  danger: "#FF8A80",
  success: "#7BD69B",
  warn: "#F0B429",
};

/**
 * The tokens for the scheme in force right now.
 *
 * The scheme comes from the theme store (system / light / dark), not straight
 * from `useColorScheme()`: a pinned theme must repaint on the same frame the
 * user taps, while the OS-level override that drives the className side lands
 * one native event later. Both ends up at the same value.
 */
export function useColors(): AppColors {
  return useThemeScheme() === "dark" ? dark : light;
}

/** The scheme in force, for callers that need the flag and not the tokens. */
export function useIsDark(): boolean {
  return useThemeScheme() === "dark";
}
