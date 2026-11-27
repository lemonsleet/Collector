import type { Platform } from "../entities";

/**
 * Bilibili short-link hosts. The share sheet hands us b23.tv links, which must be
 * expanded BEFORE hashing the canonical URL, otherwise short and long links double
 * insert (ARCHITECTURE §4.1 rule 1, AC-13).
 */
export const B23_HOSTS = ["b23.tv", "b23.cn", "bili2233.cn"] as const;

/**
 * Tracking parameters stripped before computing the canonical URL
 * (ARCHITECTURE §3.2 `url_canonical`). Match is exact and case-insensitive; the
 * `utm_*` family is handled separately by prefix in canonicalize.ts.
 *
 * Tradeoff (stage 6): `is` / `si` / `feature` / `t` are stripped on every host, not
 * just YouTube. They are share/timestamp params in the four real payloads from
 * M0-VERIFICATION §6.4 and keeping host-specific lists would have leaked YouTube
 * share tokens into canonical URLs. A web page that uses one of these names as a
 * real content parameter would be over-normalized; canonical is only used for
 * dedupe, so the failure mode is a missed duplicate rather than lost data.
 */
export const TRACKING_PARAMS: readonly string[] = [
  // Bilibili share / campaign params
  "spm_id_from",
  "from_spm_id",
  "from_spmid",
  "vd_source",
  "from",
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
  // YouTube share params (M0-VERIFICATION §6.4: `is=`, and `si=` on youtu.be)
  "is",
  "si",
  "feature",
  "t",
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

/** Prefix family stripped in addition to the exact names above (`utm_*`). */
export const TRACKING_PARAM_PREFIXES: readonly string[] = ["utm_"];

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

/** Lower-case a hostname and drop a trailing root dot. */
export function normalizeHostname(hostname: string): string {
  const lower = hostname.trim().toLowerCase();
  return lower.endsWith(".") ? lower.slice(0, -1) : lower;
}

/**
 * Suffix match on a dot boundary: `m.bilibili.com` matches `bilibili.com`, but
 * `notbilibili.com` does not.
 */
export function matchesHostSuffix(hostname: string, suffix: string): boolean {
  const host = normalizeHostname(hostname);
  const normalizedSuffix = normalizeHostname(suffix);
  return host === normalizedSuffix || host.endsWith(`.${normalizedSuffix}`);
}

/** Route a hostname to a platform using CANONICAL_RULES. */
export function platformForHost(hostname: string): Platform {
  for (const rule of CANONICAL_RULES) {
    if (rule.hostSuffixes.some((suffix) => matchesHostSuffix(hostname, suffix))) {
      return rule.platform;
    }
  }
  return CANONICAL_PLATFORM_FALLBACK;
}

/** True for the Bilibili short-link hosts that must be expanded first. */
export function isShortLinkHost(hostname: string): boolean {
  return B23_HOSTS.some((suffix) => matchesHostSuffix(hostname, suffix));
}
