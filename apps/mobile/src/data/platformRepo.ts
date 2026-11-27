import { BUILTIN_PLATFORMS, parseUrlPatterns, type PlatformDef } from "@collector/core";

import { getDatabase } from "./database";

/**
 * Read side of the platform registry (ARCHITECTURE §3.6).
 *
 * The `platforms` table (schema v2) is the runtime registry: chips, card labels and
 * parser routing all read it. BUILTIN_PLATFORMS stays the fallback for the first
 * frame before the table is read, for a database that cannot be opened, and for a
 * table that somehow came back empty -- a registry read must never be able to
 * blank the feed's chips.
 *
 * `items.platform` is NOT joined here: history keeps rendering by id even when the
 * platform row is gone (findPlatformDef falls back to the raw id).
 */

interface PlatformRow {
  id: string;
  name: string;
  icon: string | null;
  color: string | null;
  url_patterns: string;
  parser_key: string | null;
  deep_link_scheme: string | null;
  enabled: number;
  sort_order: number;
}

const SELECT_PLATFORMS_SQL =
  "SELECT id, name, icon, color, url_patterns, parser_key, deep_link_scheme, enabled, " +
  "sort_order FROM platforms ORDER BY sort_order ASC, id ASC;";

/** snake_case row -> camelCase def. url_patterns is a JSON array of regex sources. */
export function mapPlatformRow(row: PlatformRow): PlatformDef {
  return {
    id: row.id,
    name: row.name,
    icon: row.icon,
    color: row.color,
    urlPatterns: parseUrlPatterns(row.url_patterns),
    parserKey: row.parser_key,
    deepLinkScheme: row.deep_link_scheme,
    enabled: row.enabled !== 0,
    sortOrder: row.sort_order,
  };
}

/** One read of the whole table, already ordered by sort_order. */
export async function listPlatforms(): Promise<PlatformDef[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<PlatformRow>(SELECT_PLATFORMS_SQL);
  return rows.map(mapPlatformRow);
}

let cached: readonly PlatformDef[] | null = null;
let inFlight: Promise<readonly PlatformDef[]> | null = null;

/**
 * Synchronous registry for callers that cannot await (ingest routing, UI render):
 * the cached table once loaded, core's built-ins before that.
 */
export function getPlatformDefs(): readonly PlatformDef[] {
  return cached ?? BUILTIN_PLATFORMS;
}

/**
 * Load the registry once per session. Never rejects: a missing table (failed
 * migration) or an unreadable database falls back to BUILTIN_PLATFORMS, and the
 * failed read is retried on the next call instead of being cached.
 */
export async function loadPlatforms(): Promise<readonly PlatformDef[]> {
  if (cached !== null) {
    return cached;
  }
  if (inFlight !== null) {
    return inFlight;
  }
  inFlight = (async () => {
    try {
      const defs = await listPlatforms();
      if (defs.length > 0) {
        cached = defs;
      }
      return cached ?? BUILTIN_PLATFORMS;
    } catch {
      return BUILTIN_PLATFORMS;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}
