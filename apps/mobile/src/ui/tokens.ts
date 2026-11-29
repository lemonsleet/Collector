import type { ViewStyle } from "react-native";

/**
 * Tokens that className cannot express (SPEC 11.3). Colors live in global.css;
 * this file never repeats a hex value.
 *
 * Numbers come from direction B ("Darkroom"): an 18 pt card radius, a 22 pt sheet
 * top, a 58 pt settings row, and a feed card whose cover is a 16:10 bleed.
 */
export const layout = {
  /** Horizontal page padding, the only value used at the edges. */
  pagePadding: 16,
  /** Top bar height (title row / search row). */
  headerHeight: 58,
  /** Cover height inside a feed card: 358 wide * 10/16, rounded. */
  cardCoverHeight: 201,
  /**
   * Cover height when there is no picture at all.
   *
   * Owner, 2026-11-29: "没图片的时候一大块灰色不好看". A full 201pt grey slab for a
   * page that simply has no og:image was the largest thing on the screen and said
   * nothing. The card keeps a picture area -- a card that sometimes has one and
   * sometimes does not would jump around the feed -- but at thumbnail height.
   */
  cardCoverHeightEmpty: 72,
  /** Cover height inside a two-column grid card. */
  gridCoverHeight: 176,
  /** Ceiling for the icon picker sheet, as a fraction of the window height. */
  iconSheetHeightRatio: 0.64,
  /** Right-hand clearance a row needs to stay clear of the floating action button. */
  fabClearance: 72,
  listBottomPadding: 104,
  fabSize: 56,
  settingsRowHeight: 58,
  touchTarget: 44,
} as const;

export const radius = {
  xs: 2,
  sm: 4,
  md: 8,
  lg: 14,
  xl: 18,
  sheet: 22,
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
  // Light mode separates a card from the canvas by a hairline shadow only; the
  // canvas was darkened for direction B so the surface step is already 1.20:1.
  card: {
    elevation: 1,
    shadowColor: "#171614",
    shadowOpacity: 0.06,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  float: {
    elevation: 3,
    shadowColor: "#171614",
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  modal: {
    elevation: 8,
    shadowColor: "#171614",
    shadowOpacity: 0.16,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
  },
};

/**
 * Dark mode has no shadows at all (direction B): a card sits on the canvas as a
 * raised surface (1.25:1) and never draws a border. Anything that must separate
 * two surfaces in the dark uses `border-line` instead of a shadow.
 */
export function elevationFor(level: ElevationLevel, dark: boolean): ViewStyle {
  return dark ? {} : lightElevation[level];
}
