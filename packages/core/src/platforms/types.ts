/**
 * Platform registry entries (ARCHITECTURE §3.6).
 *
 * A platform is DATA, not a TypeScript union: adding a platform is one row in the
 * `platforms` table plus one BUILTIN_PLATFORMS entry, with no change to Item, the
 * parser registry or the UI. Adding a *parser* is a second, optional step
 * (`parserKey`) and is the only part that still needs code.
 *
 * `Item.platform` stays a plain string on purpose (§3.6 rule 1): a platform that
 * is disabled or removed must never invalidate rows that already reference it.
 */
export interface PlatformDef {
  /** Stable id stored in `items.platform`; never renamed once released. */
  readonly id: string;
  /** Default display name; the app prefers its own localized copy when it has one. */
  readonly name: string;
  /** Ionicons name for future surfaces; not rendered by M1.5 chips. */
  readonly icon: string | null;
  /** Brand hex (#RRGGBB) for future surfaces; chips keep the neutral design. */
  readonly color: string | null;
  /**
   * Regex sources tested against the full URL, case-insensitive and in list
   * order. The first match wins, so specific platforms must be listed before a
   * catch-all such as `web` (`^https?://`).
   */
  readonly urlPatterns: readonly string[];
  /** Parser implementation key (ARCHITECTURE §9.1); null = link only, no parser. */
  readonly parserKey: string | null;
  /** Scheme tried before the https URL (PRODUCT-REVIEW §7.3); null = https only. */
  readonly deepLinkScheme: string | null;
  /** Disabled platforms keep their history: they only stop new collection + chips. */
  readonly enabled: boolean;
  /** Ascending display / resolution order; lower sorts first. */
  readonly sortOrder: number;
}

/**
 * Tolerant reader for `platforms.url_patterns` (a JSON array of regex sources).
 *
 * A hand-edited or partially migrated row must never make the chips or the
 * resolver throw, so anything that is not an array of non-empty strings is
 * dropped instead of being reported.
 */
export function parseUrlPatterns(raw: string | null | undefined): readonly string[] {
  if (raw === null || raw === undefined || raw.trim().length === 0) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }
  const patterns: string[] = [];
  for (const value of parsed) {
    if (typeof value === "string" && value.trim().length > 0) {
      patterns.push(value);
    }
  }
  return patterns;
}
