import { Text, View } from "react-native";

import { t } from "../../i18n/copy";

export type StatusPillState = "enriching" | "unorganized" | "retry";

interface StatusPillProps {
  readonly state: StatusPillState;
  readonly className?: string;
}

/** Labels come from copy at render time; a module-level table would freeze the locale. */
function labelFor(state: StatusPillState): string {
  if (state === "enriching") {
    return t.item.stateEnriching;
  }
  if (state === "unorganized") {
    return t.item.stateUnorganized;
  }
  return t.item.stateTitleOnly;
}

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
        {labelFor(state)}
      </Text>
    </View>
  );
}
