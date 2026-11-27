import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, useColorScheme } from "react-native";

import { elevationFor, layout } from "../tokens";
import { useColors } from "../useColors";

interface FabProps {
  readonly onPress: () => void;
  readonly bottom: number;
  readonly label?: string;
}

export function Fab({ onPress, bottom, label = "粘贴链接" }: FabProps) {
  const colors = useColors();
  const dark = useColorScheme() === "dark";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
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
      ]}
      className="items-center justify-center rounded-full bg-accent active:bg-accent-pressed"
    >
      <Ionicons name="add" size={28} color={colors.inkInverse} />
    </Pressable>
  );
}
