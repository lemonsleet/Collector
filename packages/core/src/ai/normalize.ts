import { CATEGORY_L1_FALLBACK, CATEGORY_L1_VALUES, type CategoryL1 } from "../entities";

import { CATEGORY_L1_SYNONYMS, TAG_SYNONYMS } from "./synonyms";
import { TAG_VOCABULARY } from "./vocabulary";

/**
 * Local normalization of model output (ARCHITECTURE §9.3-2 and §9.3-3).
 *
 * M0 §8.1: the model happily answers with labels outside both controlled lists,
 * so nothing here trusts it. A label that survives normalization is guaranteed
 * to be a member of the controlled value; everything else is either mapped by a
 * synonym or dropped (tags) / replaced by the fallback (category).
 */

/** Lower-cased, trimmed, without a leading '#', whitespace collapsed. */
export function canonicalKey(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

const TAG_BY_KEY: ReadonlyMap<string, string> = new Map(
  TAG_VOCABULARY.map((tag) => [tag.toLowerCase(), tag as string]),
);

/** Canonical vocabulary entry for a model tag, or null when out of vocabulary. */
export function normalizeTag(raw: string): string | null {
  const key = canonicalKey(raw);
  if (key.length === 0) {
    return null;
  }
  const direct = TAG_BY_KEY.get(key);
  if (direct !== undefined) {
    return direct;
  }
  const synonym = TAG_SYNONYMS[key];
  if (synonym === undefined) {
    return null;
  }
  return TAG_BY_KEY.get(synonym.toLowerCase()) ?? null;
}

export interface TagSplit {
  /** In-vocabulary tags, canonical spelling, order preserved, duplicates removed. */
  readonly accepted: readonly string[];
  /** Out-of-vocabulary tags, original spelling (trimmed), for the pending queue. */
  readonly rejected: readonly string[];
}

/** Split a raw model tag list into accepted / pending tags. */
export function splitTags(raw: unknown): TagSplit {
  if (!Array.isArray(raw)) {
    return { accepted: [], rejected: [] };
  }
  const accepted: string[] = [];
  const rejected: string[] = [];
  const seenAccepted = new Set<string>();
  const seenRejected = new Set<string>();
  for (const entry of raw) {
    if (typeof entry !== "string") {
      continue;
    }
    const shown = entry.trim().replace(/^#+/, "");
    if (shown.length === 0) {
      continue;
    }
    const canonical = normalizeTag(shown);
    if (canonical !== null) {
      if (!seenAccepted.has(canonical)) {
        seenAccepted.add(canonical);
        accepted.push(canonical);
      }
      continue;
    }
    if (!seenRejected.has(shown)) {
      seenRejected.add(shown);
      rejected.push(shown);
    }
  }
  return { accepted, rejected };
}

/**
 * Normalize an L1 category: exact enum first, then the synonym table, then the
 * fallback 待定 (never an out-of-vocabulary value).
 */
export function normalizeCategoryL1(raw: string | null | undefined): CategoryL1 {
  const key = canonicalKey(raw ?? "");
  if (key.length === 0) {
    return CATEGORY_L1_FALLBACK;
  }
  for (const value of CATEGORY_L1_VALUES) {
    if (value.toLowerCase() === key) {
      return value;
    }
  }
  return CATEGORY_L1_SYNONYMS[key] ?? CATEGORY_L1_FALLBACK;
}
