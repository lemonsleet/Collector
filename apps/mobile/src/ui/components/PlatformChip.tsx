import type { Platform } from "@collector/core";
import { Text, View } from "react-native";

import { usePlatformStore } from "../../state/platformStore";
import { platformColor, platformLabel } from "../itemView";

interface PlatformChipProps {
  readonly platform: Platform;
  readonly size?: "sm" | "md";
  readonly className?: string;
}

/**
 * Platform chip driven by the registry (ARCHITECTURE §3.6): the label comes from
 * copy.ts / the platform row's name, and the row's brand color is rendered as a
 * small leading dot.
 *
 * Why a dot and not a tinted chip: docs/ui/SPEC.md §2.3-3 forbids platform-colored
 * chip surfaces (brand colors + trademarks) and fixes the chip to the
 * contrast-checked `bg-sunken + text-ink-muted` pair. The dot is decorative
 * (accessible=false), so the text stays the only information carrier and the chip
 * is unchanged when color is removed (SPEC §2.3-1).
 */
export function PlatformChip({ platform, size = "md", className }: PlatformChipProps) {
  const defs = usePlatformStore((state) => state.defs);
  const color = platformColor(platform, defs);
  const label = platformLabel(platform, defs);

  return (
    <View
      style={{ height: size === "sm" ? 18 : 20 }}
      className={
        "flex-row items-center justify-center rounded-full bg-sunken px-2 " + (className ?? "")
      }
    >
      {color !== null ? (
        <View
          accessible={false}
          style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: color }}
          className="mr-1"
        />
      ) : null}
      <Text className="text-caption text-ink-muted" numberOfLines={1} maxFontSizeMultiplier={1.3}>
        {label}
      </Text>
    </View>
  );
}
