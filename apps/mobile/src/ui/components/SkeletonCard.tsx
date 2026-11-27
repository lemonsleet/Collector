import { useEffect, useRef } from "react";
import { Animated, View } from "react-native";

import { layout } from "../tokens";
import { useReduceMotion } from "../useReduceMotion";

interface SkeletonCardProps {
  readonly variant: "card" | "detail";
}

export function SkeletonCard({ variant }: SkeletonCardProps) {
  const reduceMotion = useReduceMotion();
  const opacity = useRef(new Animated.Value(reduceMotion ? 0.6 : 0.55)).current;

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

  if (variant === "detail") {
    return (
      <Animated.View style={{ opacity }} accessible={false} className="mt-4">
        <View className="rounded-lg bg-sunken" style={{ aspectRatio: 16 / 9 }} />
        <View className="mt-6 h-6 rounded-xs bg-sunken" style={{ width: "80%" }} />
        <View className="mt-3 h-3 rounded-xs bg-sunken" style={{ width: "40%" }} />
        <View className="mt-8 h-3 rounded-xs bg-sunken" style={{ width: "100%" }} />
        <View className="mt-3 h-3 rounded-xs bg-sunken" style={{ width: "90%" }} />
        <View className="mt-3 h-3 rounded-xs bg-sunken" style={{ width: "60%" }} />
      </Animated.View>
    );
  }

  return (
    <Animated.View
      style={{ opacity, minHeight: layout.cardHeight }}
      accessible={false}
      className="flex-row rounded-xl border border-line bg-surface p-3"
    >
      <View
        style={{ width: layout.coverWidth, height: layout.coverHeight }}
        className="rounded-md bg-sunken"
      />
      <View className="ml-3 flex-1 justify-center">
        <View className="h-4 rounded-xs bg-sunken" style={{ width: "70%" }} />
        <View className="mt-3 h-3 rounded-xs bg-sunken" style={{ width: "90%" }} />
        <View className="mt-3 h-3 rounded-xs bg-sunken" style={{ width: "40%" }} />
      </View>
    </Animated.View>
  );
}
