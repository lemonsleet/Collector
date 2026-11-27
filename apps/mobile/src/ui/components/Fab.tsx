import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";

import { t } from "../../i18n/copy";
import { tap } from "../haptics";
import { elevationFor, layout } from "../tokens";
import { useColors, useIsDark } from "../useColors";

interface FabProps {
  readonly onPress: () => void;
  readonly bottom: number;
  readonly label?: string;
}

/**
 * Press feedback now runs on the UI thread (Reanimated), so the scale starts on
 * the same frame as the touch instead of waiting for a JS-thread state update.
 *
 * Spring: damping 20 / stiffness 320 / mass 0.55 -> zeta ~= 0.75, i.e. crisply
 * damped with a barely visible overshoot (the SPEC calls springs bounce-y, so
 * keep it near-critical). The active background is kept on top: color still
 * changes (SPEC 7 allowed press feedback), the scale is the new part.
 */
const PRESSED_SCALE = 0.94;
const PRESS_SPRING = { damping: 20, stiffness: 320, mass: 0.55 };

export function Fab({ onPress, bottom, label = t.fab.label }: FabProps) {
  const colors = useColors();
  // The theme store, not the OS hook: a pinned theme must drop its shadow on the
  // same frame the user switches, not one native round trip later.
  const dark = useIsDark();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          right: 16,
          bottom,
          width: layout.fabSize,
          height: layout.fabSize,
          zIndex: 10,
        },
        elevationFor("float", dark),
        animatedStyle,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        onPressIn={() => {
          tap();
          scale.value = withSpring(PRESSED_SCALE, PRESS_SPRING);
        }}
        onPressOut={() => {
          scale.value = withSpring(1, PRESS_SPRING);
        }}
        className="h-full w-full items-center justify-center rounded-full bg-accent active:bg-accent-pressed"
      >
        <Ionicons name="add" size={28} color={colors.inkInverse} />
      </Pressable>
    </Animated.View>
  );
}
