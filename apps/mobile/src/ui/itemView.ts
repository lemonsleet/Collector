import {
  BUILTIN_PLATFORMS,
  decodeHostname,
  findPlatformDef,
  type Item,
  type Platform,
  type PlatformDef,
} from "@collector/core";

import { resolveCoverUri } from "../data/files";
import { t } from "../i18n/copy";

/** The six visible item states (SPEC 9.1 / PRD 6.2). */
export type ItemCardState =
  | "enriching_placeholder"
  | "enriching_titled"
  | "summary_high"
  | "summary_low"
  | "unorganized"
  | "title_only";

/**
 * Platforms whose records are local only: no remote page to open, no text material
 * for an AI summary (PRD §6.4 P4). Kept here once instead of as scattered
 * `platform === "image" || platform === "note"` checks.
 */
const LOCAL_ONLY_PLATFORMS: readonly string[] = ["image", "note"];

export function isLocalOnlyPlatform(platform: Platform): boolean {
  return LOCAL_ONLY_PLATFORMS.includes(platform);
}

export function cardState(item: Item): ItemCardState {
  if (item.status === "failed") {
    return "title_only";
  }
  if (item.status === "pending_enrich") {
    return item.title !== null || item.coverUrl !== null || item.coverPath !== null
      ? "enriching_titled"
      : "enriching_placeholder";
  }
  if (item.summary === null || item.summary.trim().length === 0) {
    return "unorganized";
  }
  // Badge comes from the persisted provenance only (PRD §7.7.2): enrich() decides
  // it from material length, never from a model self-assessment. YouTube is
  // forced low because oEmbed always reports no description.
  const thinMaterial = item.platform === "youtube" || item.summarySource === "meta";
  return thinMaterial ? "summary_low" : "summary_high";
}

/** Title fallback order: platform title -> share text -> decoded domain -> label. */
export function displayTitle(item: Item): string {
  const title = item.title?.trim();
  if (title !== undefined && title.length > 0) {
    return title;
  }
  const domain = displayDomain(item);
  if (domain.length > 0) {
    return domain;
  }
  if (isLocalOnlyPlatform(item.platform)) {
    return platformLabel(item.platform);
  }
  return t.common.untitled;
}

/** IDN-decoded, www-stripped host; empty for local note/image records. */
export function displayDomain(item: Item): string {
  try {
    const url = new URL(item.urlCanonical);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return "";
    }
    const host = decodeHostname(url.hostname);
    return host.startsWith("www.") ? host.slice(4) : host;
  } catch {
    return "";
  }
}

export function coverSource(item: Item): string | null {
  const local = resolveCoverUri(item.coverPath);
  if (local !== null) {
    return local;
  }
  return item.coverUrl;
}

/**
 * Display label for a platform id, registry-driven (ARCHITECTURE §3.6 rule 2).
 *
 * Resolution order: this app's copy table (zh/en), then the name stored in the
 * registry row, then the raw id. There is deliberately no switch over known ids,
 * so a platform added as a row needs no UI change; an id whose row is gone still
 * renders as itself instead of disappearing.
 */
export function platformLabel(
  platform: Platform,
  defs: readonly PlatformDef[] = BUILTIN_PLATFORMS,
): string {
  const localized: Readonly<Record<string, string>> = t.platform;
  const translated = localized[platform];
  if (translated !== undefined && translated.length > 0) {
    return translated;
  }
  const def = findPlatformDef(platform, defs);
  if (def !== null && def.name.length > 0) {
    return def.name;
  }
  return platform;
}

/** Registry color for a platform, null when the row has none (or is unknown). */
export function platformColor(
  platform: Platform,
  defs: readonly PlatformDef[] = BUILTIN_PLATFORMS,
): string | null {
  const def = findPlatformDef(platform, defs);
  return def === null ? null : def.color;
}

/**
 * Screen-reader phrase for a card state (SPEC 9.1). The same three keys the
 * StatusPill renders visually are reused here, so a card can never announce a
 * state the pill does not show.
 */
export function statePhrase(state: ItemCardState): string {
  switch (state) {
    case "enriching_placeholder":
    case "enriching_titled":
      return t.item.stateEnriching;
    case "summary_high":
      return t.item.stateSummaryHigh;
    case "summary_low":
      return t.item.stateSummaryLow;
    case "unorganized":
      return t.item.stateUnorganized;
    case "title_only":
      return t.item.stateTitleOnly;
  }
}
