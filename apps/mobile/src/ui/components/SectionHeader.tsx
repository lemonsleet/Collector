import type { ReactNode } from "react";
import { Text, View } from "react-native";

interface SectionHeaderProps {
  readonly title: string;
  readonly right?: ReactNode;
  readonly className?: string;
}

export function SectionHeader({ title, right, className }: SectionHeaderProps) {
  return (
    <View className={"mb-2 h-6 flex-row items-center justify-between " + (className ?? "")}>
      <Text className="text-meta font-medium text-ink-subtle" accessibilityRole="header">
        {title}
      </Text>
      {right}
    </View>
  );
}
