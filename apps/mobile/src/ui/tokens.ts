import type { ViewStyle } from "react-native";

/**
 * Tokens that className cannot express (SPEC 11.3). Colors live in global.css;
 * this file never repeats a hex value.
 */
export const layout = {
  pagePadding: 16,
  headerHeight: 56,
  cardHeight: 144,
  coverWidth: 104,
  coverHeight: 59,
  listBottomPadding: 96,
  fabSize: 56,
  toastHeight: 48,
  touchTarget: 44,
} as const;

export const iconSize = { xs: 12, sm: 16, md: 20, lg: 24, xl: 28 } as const;

export const motion = {
  fast: 120,
  base: 180,
  slow: 240,
  pulse: 1200,
} as const;

export const hitSlop = { top: 12, bottom: 12, left: 12, right: 12 } as const;

export type ElevationLevel = "flat" | "card" | "float" | "modal";

const lightElevation: Record<ElevationLevel, ViewStyle> = {
  flat: {},
  card: {
    elevation: 1,
    shadowColor: "#000000",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  float: {
    elevation: 3,
    shadowColor: "#000000",
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  modal: {
    elevation: 8,
    shadowColor: "#000000",
    shadowOpacity: 0.16,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
  },
};

/** Dark mode disables shadows and relies on border-line instead (SPEC 6). */
export function elevationFor(level: ElevationLevel, dark: boolean): ViewStyle {
  return dark ? {} : lightElevation[level];
}
