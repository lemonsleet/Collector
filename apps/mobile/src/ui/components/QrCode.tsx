import { encodeQr } from "@collector/core";
import { memo, useMemo } from "react";
import { Text, View } from "react-native";

import { t } from "../../i18n/copy";

/** Four light modules on every side, per ISO 18004 quiet-zone rule. */
const QUIET_MODULES = 4;

/**
 * Pure black/white on purpose: the QR must stay scannable in both themes, so it
 * does not read the design tokens. The matrix comes from core's dependency-free
 * encoder; this component only draws runs of modules as Views (no SVG/image lib).
 */
const DARK = "#000000";
const LIGHT = "#FFFFFF";

interface QrCodeProps {
  readonly value: string;
  /** Rendered side length in dp (quiet zone included). */
  readonly size?: number;
  readonly label?: string;
}

interface Run {
  readonly dark: boolean;
  readonly length: number;
}

function rowRuns(row: readonly boolean[]): Run[] {
  const runs: Run[] = [];
  for (const dark of row) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.dark === dark) {
      runs[runs.length - 1] = { dark, length: last.length + 1 };
    } else {
      runs.push({ dark, length: 1 });
    }
  }
  return runs;
}

const QrCodeView = memo(function QrCodeView({ value, size = 240, label }: QrCodeProps) {
  // Read from copy at render time: a default parameter would capture the locale
  // once, at module load.
  const resolvedLabel = label ?? t.common.qrCode;
  const code = useMemo(() => {
    try {
      return encodeQr(value);
    } catch {
      return null;
    }
  }, [value]);

  if (code === null) {
    return (
      <View
        className="items-center justify-center rounded-md border border-line bg-surface p-4"
        style={{ width: size, height: size }}
      >
        <Text className="text-meta text-ink-subtle">{t.common.qrCodeFailed}</Text>
      </View>
    );
  }

  const totalModules = code.size + QUIET_MODULES * 2;
  const moduleSize = Math.max(2, Math.floor(size / totalModules));
  const side = totalModules * moduleSize;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={resolvedLabel}
      style={{
        width: side,
        height: side,
        backgroundColor: LIGHT,
        padding: QUIET_MODULES * moduleSize,
      }}
    >
      {code.modules.map((row, rowIndex) => (
        <View key={rowIndex} style={{ flexDirection: "row", height: moduleSize }}>
          {rowRuns(row).map((run, runIndex) => (
            <View
              key={runIndex}
              style={{
                width: run.length * moduleSize,
                height: moduleSize,
                backgroundColor: run.dark ? DARK : LIGHT,
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
});

/**
 * Memoized: the login screen re-renders every second for the countdown, and a QR
 * symbol is ~1-2k Views. Without memo each tick would reconcile the whole matrix.
 */
export const QrCode = QrCodeView;
