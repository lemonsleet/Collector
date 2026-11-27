import { useEffect, useRef } from "react";
import { Animated, View } from "react-native";

import { useColors } from "../useColors";
import { useReduceMotion } from "../useReduceMotion";

/** Three-dot pulse that follows "generating summary"; static under Reduce Motion (SPEC 7). */
export function PulsingDots() {
  const reduceMotion = useReduceMotion();
  const colors = useColors();
  const opacity = useRef(new Animated.Value(0.55)).current;

  useEffect(() => {
    if (reduceMotion) {
      opacity.setValue(0.6);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 600, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.55, duration: 600, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity, reduceMotion]);

  return (
    <Animated.View style={{ opacity }} className="ml-1 flex-row items-center" accessible={false}>
      <View className="mx-0.5 h-1 w-1 rounded-full" style={{ backgroundColor: colors.inkSubtle }} />
      <View className="mx-0.5 h-1 w-1 rounded-full" style={{ backgroundColor: colors.inkSubtle }} />
      <View className="mx-0.5 h-1 w-1 rounded-full" style={{ backgroundColor: colors.inkSubtle }} />
    </Animated.View>
  );
}
