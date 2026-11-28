import { useEffect, useRef } from "react";
import { Animated, View } from "react-native";

import { layout } from "../tokens";
import { useReduceMotion } from "../useReduceMotion";

interface SkeletonCardProps {
  readonly variant: "card" | "detail";
}

/**
 * Loading placeholder shaped like the real thing (direction B).
 *
 * The card variant mirrors ItemCard's new geometry -- a bleed cover block, then
 * the text block -- so the list does not jump when the data lands. A skeleton of
 * the OLD left-cover layout would resize every row on first paint.
 */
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
    <Animated.View style={{ opacity }} accessible={false} className="overflow-hidden rounded-xl bg-surface">
      <View style={{ height: layout.cardCoverHeight }} className="w-full bg-sunken" />
      <View className="p-4">
        <View className="h-4 rounded-xs bg-sunken" style={{ width: "70%" }} />
        <View className="mt-3 h-3 rounded-xs bg-sunken" style={{ width: "90%" }} />
        <View className="mt-2 h-3 rounded-xs bg-sunken" style={{ width: "60%" }} />
        <View className="mt-4 h-3 rounded-xs bg-sunken" style={{ width: "35%" }} />
      </View>
    </Animated.View>
  );
}
