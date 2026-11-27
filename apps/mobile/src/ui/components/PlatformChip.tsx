import type { Platform } from "@collector/core";
import { Text, View } from "react-native";

import { platformLabel } from "../itemView";

interface PlatformChipProps {
  readonly platform: Platform;
  readonly size?: "sm" | "md";
  readonly className?: string;
}

/** Neutral chip only: brand colors are forbidden (SPEC 2.3-3). */
export function PlatformChip({ platform, size = "md", className }: PlatformChipProps) {
  return (
    <View
      style={{ height: size === "sm" ? 18 : 20 }}
      className={"items-center justify-center rounded-full bg-sunken px-2 " + (className ?? "")}
    >
      <Text className="text-caption text-ink-muted" numberOfLines={1}>
        {platformLabel(platform)}
      </Text>
    </View>
  );
}
