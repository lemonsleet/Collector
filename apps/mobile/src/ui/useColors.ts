import { useThemeScheme } from "../state/themeStore";

/**
 * Native color values only (SPEC 11.3): ActivityIndicator, placeholderTextColor,
 * icon tints and StatusBar. Tailwind classes cannot reach those props.
 *
 * Values mirror global.css (direction B "Darkroom"); the two must stay in sync.
 * Every pair used as text on a background was measured, see
 * docs/ui/v2-directions/b-anfang/direction.md.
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
  readonly accentPressed: string;
  readonly accentSoft: string;
  readonly accentInverse: string;
  readonly danger: string;
  readonly success: string;
  readonly warn: string;
}

const light: AppColors = {
  canvas: "#ECEAE4",
  surface: "#FFFFFF",
  sunken: "#E3E1D9",
  overlay: "rgba(23,22,20,0.38)",
  ink: "#171614",
  inkMuted: "#54534D",
  inkSubtle: "#62615B",
  inkDisabled: "#A8A79F",
  inkInverse: "#FFFFFF",
  line: "#DCDAD2",
  lineStrong: "#CBC9C1",
  accent: "#1A56C4",
  accentPressed: "#1548A8",
  accentSoft: "#D6E1F6",
  accentInverse: "#FFFFFF",
  danger: "#B3261E",
  success: "#1F6B3B",
  warn: "#8A4B00",
};

const dark: AppColors = {
  canvas: "#08080B",
  surface: "#212128",
  sunken: "#15151A",
  overlay: "rgba(0,0,0,0.66)",
  ink: "#DFDFE5",
  inkMuted: "#A8A8B2",
  inkSubtle: "#8F8F99",
  inkDisabled: "#565660",
  inkInverse: "#071310",
  line: "#2B2B33",
  lineStrong: "#3D3D46",
  accent: "#5B9DFF",
  accentPressed: "#7AB0FF",
  accentSoft: "#16233A",
  accentInverse: "#071310",
  danger: "#FF6B6B",
  success: "#6FD79B",
  warn: "#F0B24A",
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
