import { View } from "react-native";

interface EdgeFadeProps {
  /** Width of the fade in points. */
  readonly width: number;
  /** Color the fade resolves to; must match what sits behind the scroller. */
  readonly color: string;
  /** Which edge of the parent to sit on. */
  readonly side?: "left" | "right";
}

const SLICES = 8;

/**
 * A scroll edge that fades out instead of cutting off.
 *
 * React Native has no CSS mask, and expo-linear-gradient would be a new native
 * module for one 62 pt strip. So this fakes the gradient with a handful of
 * one-pixel columns of decreasing opacity -- cheap, dependency-free, and it
 * composes over whatever is scrolling underneath.
 *
 * It is decoration only (`pointerEvents="none"`, `accessible={false}`): the tags
 * it covers are still reachable by scrolling, and the same information is in the
 * item's detail page.
 */
export function EdgeFade({ width, color, side = "right" }: EdgeFadeProps) {
  const sliceWidth = width / SLICES;
  return (
    <View
      pointerEvents="none"
      accessible={false}
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        width,
        [side]: 0,
        flexDirection: side === "right" ? "row" : "row-reverse",
      }}
    >
      {Array.from({ length: SLICES }, (_, index) => (
        <View
          key={index}
          style={{
            width: sliceWidth,
            backgroundColor: color,
            // The slice nearest the edge is opaque, the one nearest the content
            // is almost invisible, so the transition reads as a gradient.
            opacity: side === "right" ? (index + 1) / SLICES : (SLICES - index) / SLICES,
          }}
        />
      ))}
    </View>
  );
}
