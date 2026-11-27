import { Text, View } from "react-native";

export type StatusPillState = "enriching" | "unorganized" | "retry";

interface StatusPillProps {
  readonly state: StatusPillState;
  readonly className?: string;
}

const LABELS: Record<StatusPillState, string> = {
  enriching: "整理中",
  unorganized: "未整理",
  retry: "无法获取",
};

export function StatusPill({ state, className }: StatusPillProps) {
  const tone =
    state === "retry"
      ? "bg-danger-soft text-danger"
      : "bg-sunken text-ink-subtle";
  return (
    <View
      style={{ height: 18 }}
      className={"items-center justify-center rounded-xs px-1.5 " + tone + " " + (className ?? "")}
    >
      <Text className={"text-caption " + (state === "retry" ? "text-danger" : "text-ink-subtle")} numberOfLines={1}>
        {LABELS[state]}
      </Text>
    </View>
  );
}
