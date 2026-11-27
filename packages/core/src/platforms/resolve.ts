import { BUILTIN_PLATFORMS } from "./builtin";
import type { PlatformDef } from "./types";

/** Registry regexes are matched case-insensitively; hosts arrive lower-cased. */
const PATTERN_FLAGS = "i";

/**
 * Compile one registry regex source. An invalid pattern (hand-edited row, future
 * syntax) is skipped rather than thrown: a broken row must not break collection
 * or the chips for every other platform.
 */
export function compileUrlPattern(pattern: string): RegExp | null {
  try {
    return new RegExp(pattern, PATTERN_FLAGS);
  } catch {
    return null;
  }
}

/** Ascending sortOrder, tie-broken by id so the order is deterministic. */
export function sortPlatformDefs(defs: readonly PlatformDef[]): readonly PlatformDef[] {
  return [...defs].sort(
    (a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

/**
 * Look up a platform by id without filtering on `enabled`: history must keep
 * rendering for a platform that was switched off or removed from the table.
 */
export function findPlatformDef(
  id: string,
  defs: readonly PlatformDef[] = BUILTIN_PLATFORMS,
): PlatformDef | null {
  for (const def of defs) {
    if (def.id === id) {
      return def;
    }
  }
  return null;
}

/**
 * Resolve a URL to a platform id by testing `urlPatterns` in list order
 * (ARCHITECTURE §3.6 rule 2).
 *
 * @param url absolute URL string or URL object.
 * @param defs registry ordered by sortOrder; the first matching ENABLED def wins.
 * @returns the platform id, or null when nothing matched (no catch-all present).
 *
 * Matching is done on the href as given: callers pass a canonical absolute URL.
 * Disabled platforms are skipped because resolution is the collection path
 * (§3.6 rule 3); display code looks the id up with findPlatformDef instead.
 */
export function resolvePlatform(
  url: string | URL,
  defs: readonly PlatformDef[] = BUILTIN_PLATFORMS,
): string | null {
  const href = typeof url === "string" ? url : url.href;
  if (href.length === 0) {
    return null;
  }
  for (const def of defs) {
    if (!def.enabled || def.id.length === 0) {
      continue;
    }
    for (const pattern of def.urlPatterns) {
      const regex = compileUrlPattern(pattern);
      if (regex !== null && regex.test(href)) {
        return def.id;
      }
    }
  }
  return null;
}
