import type { Platform } from "../entities";

/**
 * Bilibili short-link hosts. The share sheet hands us b23.tv links, which must be
 * expanded BEFORE hashing the canonical URL, otherwise short and long links double
 * insert (ARCHITECTURE §4.1 rule 1, AC-13).
 */
export const B23_HOSTS = ["b23.tv", "b23.cn", "bili2233.cn"] as const;

/**
 * Tracking parameters stripped before computing the canonical URL
 * (ARCHITECTURE §3.2 `url_canonical`). Exact, case-insensitive name match only --
 * no prefix guessing, so unrelated params survive.
 */
export const TRACKING_PARAMS: readonly string[] = [
  // Bilibili share / campaign params
  "spm_id_from",
  "vd_source",
  "from",
  "from_spm_id",
  "share_source",
  "share_medium",
  "share_plat",
  "share_session_id",
  "share_tag",
  "share_times",
  "share_from",
  "is_story_h5",
  "plat_id",
  "up_id",
  "unique_k",
  "bbid",
  "seid",
  "buvid",
  "ts",
  // Generic campaign params
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "gclid",
  "fbclid",
  "yclid",
];

/** Host-suffix -> platform routing rule; unmatched hosts fall back to "web". */
export interface CanonicalRule {
  readonly hostSuffixes: readonly string[];
  readonly platform: Platform;
}

export const CANONICAL_RULES: readonly CanonicalRule[] = [
  {
    hostSuffixes: ["bilibili.com", "bilibili.tv", "b23.tv", "b23.cn", "bili2233.cn"],
    platform: "bilibili",
  },
  {
    hostSuffixes: ["youtube.com", "youtu.be", "m.youtube.com"],
    platform: "youtube",
  },
];

/** Platform used when no rule matches. */
export const CANONICAL_PLATFORM_FALLBACK: Platform = "web";

/**
 * IDN handling: RN/Hermes keeps non-ASCII domains in punycode
 * (xn--9kqz23b19z.com). Decode before storing AND before rendering
 * (ARCHITECTURE §4.1 rule 3).
 */
export const CANONICAL_NEEDS_IDN_DECODE = true;
