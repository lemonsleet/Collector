/** Body text budget from ARCHITECTURE §9.1: "简介/正文，截断 20 KB". */
export const MAX_BODY_TEXT_BYTES = 20 * 1024;

/** Number of UTF-8 bytes in a string, without TextEncoder (Hermes-safe, pure TS). */
export function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (const char of value) {
    const codePoint = char.codePointAt(0) ?? 0;
    if (codePoint <= 0x7f) {
      bytes += 1;
    } else if (codePoint <= 0x7ff) {
      bytes += 2;
    } else if (codePoint <= 0xffff) {
      bytes += 3;
    } else {
      bytes += 4;
    }
  }
  return bytes;
}

/** Collapse all whitespace runs (including U+3000 / NBSP) to one space and trim. */
export function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Truncate by Unicode code points (never splits a surrogate pair). */
export function truncateChars(value: string, maxChars: number): string {
  const chars = Array.from(value);
  if (chars.length <= maxChars) {
    return value;
  }
  return chars.slice(0, maxChars).join("");
}

/**
 * Normalize a description/body value: trim, drop empty, truncate to 20 KB of UTF-8.
 * Returns null for missing/blank input so cards can fall back cleanly.
 */
export function normalizeBodyText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (utf8ByteLength(trimmed) <= MAX_BODY_TEXT_BYTES) {
    return trimmed;
  }
  let bytes = 0;
  let output = "";
  for (const char of trimmed) {
    const codePoint = char.codePointAt(0) ?? 0;
    const size = codePoint <= 0x7f ? 1 : codePoint <= 0x7ff ? 2 : codePoint <= 0xffff ? 3 : 4;
    if (bytes + size > MAX_BODY_TEXT_BYTES) {
      break;
    }
    output += char;
    bytes += size;
  }
  return output;
}
