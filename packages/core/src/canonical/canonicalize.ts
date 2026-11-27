import type { Platform } from "../entities";
import { decodeHostname } from "./punycode";
import {
  isShortLinkHost,
  normalizeHostname,
  platformForHost,
  TRACKING_PARAM_PREFIXES,
  TRACKING_PARAMS,
} from "./rules";

/** Output of canonicalization (ARCHITECTURE §4.1 rules 1-3). */
export interface CanonicalResult {
  /** Short link expanded, tracking params stripped, IDN decoded. */
  readonly canonical: string;
  readonly platform: Platform;
  /** bvid / videoId; null for plain web pages and images. */
  readonly sourceItemId: string | null;
}

/**
 * Minimal HTTP surface required to expand short links. Structurally satisfied by
 * parsers/types.ts `HttpClient`, without making the canonical layer import parsers.
 */
export interface ShortLinkResponse {
  readonly status: number;
  /** Header names lower-cased by the injected implementation. */
  readonly headers: Readonly<Record<string, string>>;
  /** Final URL after redirects, when the transport exposes it (RN fetch does). */
  readonly url?: string;
}

export interface ShortLinkHttpClient {
  get(url: string): Promise<ShortLinkResponse>;
}

/** Options for canonicalizeUrl. `http` is only needed for Bilibili short links. */
export interface CanonicalizeOptions {
  /** Injected transport used to expand b23.tv / b23.cn / bili2233.cn links. */
  readonly http?: ShortLinkHttpClient;
  /** Redirect hops followed manually when the transport does not follow them. */
  readonly maxRedirects?: number;
}

/** Accept both `canonicalizeUrl(url, http)` and `canonicalizeUrl(url, { http })`. */
export type CanonicalizeOptionsInput = CanonicalizeOptions | ShortLinkHttpClient;

const DEFAULT_MAX_REDIRECTS = 5;
const REDIRECT_STATUSES: readonly number[] = [301, 302, 303, 307, 308];
const BV_ID_RE = /BV[0-9A-Za-z]{10}/;
const BV_ID_EXACT_RE = /^BV[0-9A-Za-z]{10}$/;
const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/**
 * Extract a Bilibili BV id from a URL.
 *
 * The share payload is a b23.tv short link and only expands to a `/video/BV...` path;
 * callers must expand first (canonicalizeUrl does this when an HttpClient is injected).
 * Also accepts `?bvid=BV...` because some share cards keep the id in the query.
 */
export function extractBilibiliBvid(url: URL): string | null {
  const fromPath = BV_ID_RE.exec(url.pathname);
  if (fromPath) {
    return fromPath[0];
  }
  const fromQuery = url.searchParams.get("bvid");
  if (fromQuery !== null && BV_ID_EXACT_RE.test(fromQuery)) {
    return fromQuery;
  }
  return null;
}

/**
 * Extract a YouTube video id from watch / youtu.be / shorts / embed / live / v URLs.
 * Returns null for channels, playlists and other non-video pages.
 */
export function extractYoutubeVideoId(url: URL): string | null {
  const host = normalizeHostname(url.hostname);
  const segments = url.pathname.split("/").filter((segment) => segment.length > 0);

  if (host === "youtu.be" || host.endsWith(".youtu.be")) {
    const candidate = segments[0];
    return candidate !== undefined && YOUTUBE_ID_RE.test(candidate) ? candidate : null;
  }

  if (host === "youtube.com" || host.endsWith(".youtube.com")) {
    const first = segments[0] ?? "";
    if (first === "watch") {
      const id = url.searchParams.get("v");
      return id !== null && YOUTUBE_ID_RE.test(id) ? id : null;
    }
    if (["shorts", "embed", "live", "v", "e"].includes(first)) {
      const candidate = segments[1];
      return candidate !== undefined && YOUTUBE_ID_RE.test(candidate) ? candidate : null;
    }
  }

  return null;
}

/**
 * Single entry point for URL normalization.
 *
 * Behavior:
 * 1. scheme-less input gets `https://` (only when it looks like a host)
 * 2. Bilibili short links are expanded with the injected HttpClient; a network
 *    failure falls back to the short URL so local saving is never blocked
 * 3. tracking params are stripped, remaining params are sorted
 * 4. Bilibili / YouTube URLs are rewritten to their long canonical form
 * 5. punycode hostnames are decoded to Unicode
 *
 * The result is idempotent: canonicalize(canonicalize(x)) === canonicalize(x).
 *
 * @throws TypeError when the input is not an absolute http(s) URL.
 */
export async function canonicalizeUrl(
  url: string,
  options: CanonicalizeOptionsInput = {},
): Promise<CanonicalResult> {
  const resolvedOptions: CanonicalizeOptions = isShortLinkHttpClient(options)
    ? { http: options }
    : options;
  const parsed = coerceToUrl(url);
  if (parsed === null) {
    throw new TypeError(`Not an absolute http(s) URL: ${url}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new TypeError(`Unsupported URL scheme: ${parsed.protocol}`);
  }

  const platform = platformForHost(parsed.hostname);
  let resolved = parsed;
  if (
    platform === "bilibili" &&
    isShortLinkHost(parsed.hostname) &&
    resolvedOptions.http !== undefined
  ) {
    resolved = await expandShortLink(
      parsed,
      resolvedOptions.http,
      resolvedOptions.maxRedirects ?? DEFAULT_MAX_REDIRECTS,
    );
  }

  return describeCanonical(resolved);
}

/** Canonical view of an already parsed URL (no network). */
function describeCanonical(url: URL): CanonicalResult {
  const platform = platformForHost(url.hostname);

  if (platform === "bilibili") {
    const bvid = extractBilibiliBvid(url);
    if (bvid !== null) {
      // Only the multipart page selector survives; every other query param on a video
      // URL is share/campaign noise, and canonical is for dedupe, not for replay.
      const page = normalizePageParam(url.searchParams.get("p"));
      const query = page === null ? "" : `?p=${page}`;
      return {
        canonical: `https://www.bilibili.com/video/${bvid}${query}`,
        platform,
        sourceItemId: bvid,
      };
    }
  }

  if (platform === "youtube") {
    const videoId = extractYoutubeVideoId(url);
    if (videoId !== null) {
      // watch?v= is the only stable identity; playlist/si/feature/t are dropped.
      return {
        canonical: `https://www.youtube.com/watch?v=${videoId}`,
        platform,
        sourceItemId: videoId,
      };
    }
  }

  const host = decodeHostname(url.hostname);
  return {
    canonical: buildGenericUrl(url, host),
    platform,
    sourceItemId: null,
  };
}

/** Bilibili multipart pages: keep `p` only when it selects a page other than 1. */
function normalizePageParam(raw: string | null): string | null {
  if (raw === null || !/^\d+$/.test(raw)) {
    return null;
  }
  const page = Number(raw);
  if (!Number.isSafeInteger(page) || page <= 1) {
    return null;
  }
  return String(page);
}

function buildGenericUrl(url: URL, decodedHost: string): string {
  const hostPart = decodedHost.includes(":") ? `[${decodedHost}]` : decodedHost;
  const port = url.port.length > 0 ? `:${url.port}` : "";
  const path = url.pathname.length > 0 ? url.pathname : "/";
  const query = buildQueryString(url.searchParams);
  const fragment = url.hash;
  return `${url.protocol}//${hostPart}${port}${path}${query}${fragment}`;
}

function buildQueryString(params: URLSearchParams): string {
  const pairs: Array<[string, string]> = [];
  for (const [key, value] of params) {
    if (!isTrackingParam(key)) {
      pairs.push([key, value]);
    }
  }
  if (pairs.length === 0) {
    return "";
  }
  pairs.sort(([aKey, aValue], [bKey, bValue]) => {
    if (aKey !== bKey) {
      return aKey < bKey ? -1 : 1;
    }
    if (aValue === bValue) {
      return 0;
    }
    return aValue < bValue ? -1 : 1;
  });
  const sorted = new URLSearchParams();
  for (const [key, value] of pairs) {
    sorted.append(key, value);
  }
  const encoded = sorted.toString();
  return encoded.length > 0 ? `?${encoded}` : "";
}

/** Exact names from rules.ts plus the `utm_*` prefix family, case-insensitive. */
function isTrackingParam(name: string): boolean {
  const lower = name.toLowerCase();
  if (TRACKING_PARAMS.includes(lower)) {
    return true;
  }
  return TRACKING_PARAM_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

/**
 * Expand a short link: trust response.url when the transport followed redirects,
 * otherwise follow Location headers manually (up to maxRedirects hops).
 * Any transport error or malformed Location falls back to the original URL.
 */
async function expandShortLink(
  start: URL,
  http: ShortLinkHttpClient,
  maxRedirects: number,
): Promise<URL> {
  let current = start;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    let response: ShortLinkResponse;
    try {
      response = await http.get(current.href);
    } catch {
      return start;
    }

    if (response.url !== undefined) {
      const followed = safeHttpUrl(response.url, current);
      if (followed !== null) {
        return followed;
      }
    }

    if (!REDIRECT_STATUSES.includes(response.status)) {
      return current;
    }

    const location = readHeader(response.headers, "location");
    const next = location === null ? null : safeHttpUrl(location, current);
    if (next === null || next.href === current.href) {
      return current;
    }
    current = next;
    if (!isShortLinkHost(current.hostname)) {
      return current;
    }
  }

  return current;
}

function readHeader(headers: Readonly<Record<string, string>>, name: string): string | null {
  const direct = headers[name];
  if (direct !== undefined) {
    return direct;
  }
  const key = Object.keys(headers).find((candidate) => candidate.toLowerCase() === name);
  return key === undefined ? null : (headers[key] ?? null);
}

function safeHttpUrl(value: string, base: URL): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(value, base);
  } catch {
    return null;
  }
  return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed : null;
}

function isShortLinkHttpClient(value: CanonicalizeOptionsInput): value is ShortLinkHttpClient {
  return typeof (value as ShortLinkHttpClient).get === "function";
}

function coerceToUrl(input: string): URL | null {
  const trimmed = input.trim();
  if (trimmed.length === 0 || /\s/.test(trimmed)) {
    return null;
  }
  let candidate = trimmed;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
    if (!looksLikeHost(candidate)) {
      return null;
    }
    candidate = `https://${candidate}`;
  }
  try {
    return new URL(candidate);
  } catch {
    return null;
  }
}

/** Bare input is only accepted when its authority looks like a host, not a word. */
function looksLikeHost(value: string): boolean {
  const authorityEnd = value.search(/[/?#]/);
  const authority = authorityEnd === -1 ? value : value.slice(0, authorityEnd);
  const host = authority.replace(/:\d+$/, "");
  if (host.length === 0) {
    return false;
  }
  if (host === "localhost" || host.startsWith("[")) {
    return true;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    return true;
  }
  return host.includes(".");
}
