/** Narrow an unknown JSON value to a plain object. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Read a non-empty (after trim) string field, or null. */
export function readString(source: Record<string, unknown>, key: string): string | null {
  const value = source[key];
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Read a finite number field, or null. */
export function readNumber(source: Record<string, unknown>, key: string): number | null {
  const value = source[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Read a nested object field, or null. */
export function readRecord(
  source: Record<string, unknown>,
  key: string,
): Record<string, unknown> | null {
  const value = source[key];
  return isRecord(value) ? value : null;
}

/** Write a finite number into a ParsedMeta.extra map when present. */
export function putNumber(target: Record<string, string>, key: string, value: number | null): void {
  if (value !== null && Number.isFinite(value)) {
    target[key] = String(value);
  }
}
