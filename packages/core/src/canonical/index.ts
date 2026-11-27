export type {
  CanonicalResult,
  CanonicalizeOptions,
  CanonicalizeOptionsInput,
  ShortLinkHttpClient,
  ShortLinkResponse,
} from "./canonicalize";
export { canonicalizeUrl, extractBilibiliBvid, extractYoutubeVideoId } from "./canonicalize";

export type { CanonicalRule } from "./rules";
export {
  B23_HOSTS,
  CANONICAL_NEEDS_IDN_DECODE,
  CANONICAL_PLATFORM_FALLBACK,
  CANONICAL_RULES,
  isShortLinkHost,
  matchesHostSuffix,
  normalizeHostname,
  platformForHost,
  TRACKING_PARAM_PREFIXES,
  TRACKING_PARAMS,
} from "./rules";

export { decodeHostname, decodePunycodeLabel } from "./punycode";
