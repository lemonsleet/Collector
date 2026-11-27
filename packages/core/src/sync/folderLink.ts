import type { HttpClient, HttpResponse } from "../parsers/types";
import { isShortLinkHost, matchesHostSuffix, normalizeHostname } from "../canonical/rules";

/**
 * Parsing and short-link expansion for a shared Bilibili favorite folder.
 *
 * The user pastes one of:
 *   - https://space.bilibili.com/<mid>/favlist?fid=<media_id>&ftype=create
 *   - https://www.bilibili.com/medialist/detail/ml<media_id>
 *   - https://b23.tv/<code> (follow the redirect first)
 *   - a bare numeric media_id
 *
 * Nothing here carries a credential: link resolution and the anonymous import
 * chain are deliberately cookie-free (IMPORT-BILIBILI §7.3).
 */

/** Why a pasted value could not be turned into a favorite folder. */
export type BilibiliFolderLinkErrorKind =
  | "not_folder" // unparseable, or a Bilibili page that is not a favorite folder
  | "video" // a video share link was pasted instead of a folder link
  | "network" // the b23.tv short link could not be opened
  | "rate_limited"; // Bilibili answered the short-link request with 412/429

export class BilibiliFolderLinkError extends Error {
  readonly kind: BilibiliFolderLinkErrorKind;

  constructor(kind: BilibiliFolderLinkErrorKind, message: string) {
    super(message);
    this.name = "BilibiliFolderLinkError";
    this.kind = kind;
  }
}

/** Pure parse result; short links still need one network hop. */
export type ParsedBilibiliFolderLink =
  | { readonly kind: "folder"; readonly mediaId: string; readonly url: string | null }
  | { readonly kind: "short_link"; readonly url: string }
  | { readonly kind: "video"; readonly url: string }
  | { readonly kind: "invalid" };

export interface ResolvedBilibiliFolderLink {
  readonly mediaId: string;
  /** Final folder URL when the user pasted a link; null for a bare numeric id. */
  readonly url: string | null;
}

const MEDIA_ID_RE = /^[1-9]\d{0,19}$/;
const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES: readonly number[] = [301, 302, 303, 307, 308];
const VIDEO_PATH_RE = /\/video\/(?:BV[0-9A-Za-z]{10}|av\d+)/i;
const MEDIALIST_PATH_RE = /\/medialist\/detail\/ml(\d+)\/?$/i;
const MEDIA_LIST_PATH_RE = /\/list\/ml(\d+)\/?$/i;
const FAVLIST_PATH_RE = /(?:^|[/#])favlist(?:[/?#]|$)/i;

/** A share payload usually wraps the link in a title; take the first URL. */
const URL_IN_TEXT_RE = /https?:\/\/[^\s<>"'，。；：！？、（）【】《》]+/i;
const BARE_URL_IN_TEXT_RE =
  /(?:^|[\s【（(])((?:(?:space|m|www)\.)?bilibili\.com\/[^\s<>"'，。；：！？、（）【】《》]+|(?:b23\.tv|b23\.cn|bili2233\.cn)\/[^\s<>"'，。；：！？、（）【】《》]+)/i;
const TRAILING_PUNCTUATION_RE = /[.,;:!?，。；：！？、)）\]】》]+$/u;

/**
 * Pure parse of the pasted value. Does not touch the network; a short link is
 * returned as such so the caller can decide whether it wants to expand it.
 */
export function parseBilibiliFolderLink(input: string): ParsedBilibiliFolderLink {
  const trimmed = input.trim();
  if (MEDIA_ID_RE.test(trimmed)) {
    return { kind: "folder", mediaId: trimmed, url: null };
  }

  const candidate = readCandidateUrl(trimmed);
  if (candidate === null) {
    return { kind: "invalid" };
  }
  const url = toHttpUrl(candidate);
  if (url === null) {
    return { kind: "invalid" };
  }
  return parseParsedUrl(url);
}

/**
 * Resolve a pasted value to a folder media id. A b23.tv (or b23.cn /
 * bili2233.cn) short link is expanded first; a video target is reported as
 * such instead of being silently treated as "not a folder".
 */
export async function resolveBilibiliFolderLink(
  input: string,
  http: HttpClient,
): Promise<ResolvedBilibiliFolderLink> {
  const parsed = parseBilibiliFolderLink(input);
  switch (parsed.kind) {
    case "folder":
      return { mediaId: parsed.mediaId, url: parsed.url };
    case "video":
      throw new BilibiliFolderLinkError("video", "Bilibili video link, not a favorite folder");
    case "invalid":
      throw new BilibiliFolderLinkError(
        "not_folder",
        "Input is not a Bilibili favorite folder link",
      );
    case "short_link": {
      const finalUrl = await followShortLink(parsed.url, http);
      const resolved = parseBilibiliFolderLink(finalUrl);
      if (resolved.kind === "folder") {
        return { mediaId: resolved.mediaId, url: resolved.url };
      }
      if (resolved.kind === "video") {
        throw new BilibiliFolderLinkError("video", "Short link points to a video, not a folder");
      }
      throw new BilibiliFolderLinkError(
        "not_folder",
        "Short link does not point to a Bilibili favorite folder",
      );
    }
  }
}

function parseParsedUrl(url: URL): ParsedBilibiliFolderLink {
  const host = normalizeHostname(url.hostname);
  if (isShortLinkHost(host)) {
    return { kind: "short_link", url: url.href };
  }
  if (!matchesHostSuffix(host, "bilibili.com")) {
    return { kind: "invalid" };
  }
  if (VIDEO_PATH_RE.test(url.pathname)) {
    return { kind: "video", url: url.href };
  }

  const folderPath = FAVLIST_PATH_RE.test(url.pathname) || FAVLIST_PATH_RE.test(url.hash);
  const mediaId = mediaIdFromPath(url.pathname) ?? (folderPath ? mediaIdFromQuery(url) : null);
  if (mediaId !== null) {
    return { kind: "folder", mediaId, url: url.href };
  }
  return { kind: "invalid" };
}

/** /medialist/detail/ml<id> and /list/ml<id>. */
function mediaIdFromPath(pathname: string): string | null {
  const match = MEDIALIST_PATH_RE.exec(pathname) ?? MEDIA_LIST_PATH_RE.exec(pathname);
  const raw = match?.[1];
  return raw !== undefined && MEDIA_ID_RE.test(raw) ? raw : null;
}

/**
 * fid / media_id from the query, or from the hash query used by the old
 * space.bilibili.com/<mid>#/favlist?fid=<id> layout.
 */
function mediaIdFromQuery(url: URL): string | null {
  const direct = readMediaId(url.searchParams);
  if (direct !== null) {
    return direct;
  }
  const hashQuery = url.hash.indexOf("?");
  if (hashQuery === -1) {
    return null;
  }
  return readMediaId(new URLSearchParams(url.hash.slice(hashQuery + 1)));
}

function readMediaId(params: URLSearchParams): string | null {
  const raw = params.get("fid") ?? params.get("media_id");
  return raw !== null && MEDIA_ID_RE.test(raw.trim()) ? raw.trim() : null;
}

/** Pull a link out of share text, or accept a whitespace-free scheme-less host. */
function readCandidateUrl(input: string): string | null {
  if (input.length === 0) {
    return null;
  }
  const inText = URL_IN_TEXT_RE.exec(input);
  if (inText !== null) {
    return stripTrailingPunctuation(inText[0]);
  }
  const bareInText = BARE_URL_IN_TEXT_RE.exec(input);
  if (bareInText !== null) {
    const value = bareInText[1];
    if (value !== undefined) {
      return stripTrailingPunctuation(value);
    }
  }
  if (!/\s/.test(input) && input.includes(".")) {
    return stripTrailingPunctuation(input);
  }
  return null;
}

function stripTrailingPunctuation(value: string): string {
  return value.replace(TRAILING_PUNCTUATION_RE, "");
}

function toHttpUrl(candidate: string): URL | null {
  let value = candidate;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) {
    value = "https://" + value;
  }
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/**
 * Expand a short link. Trusts response.url when the transport followed the
 * redirect (React Native fetch does), otherwise follows Location headers.
 */
async function followShortLink(start: string, http: HttpClient): Promise<string> {
  let current = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    let response: HttpResponse;
    try {
      response = await http.get(current, { headers: { Accept: "text/html" } });
    } catch {
      // The transport error embeds the URL; do not copy it into a user-visible
      // message (the URL itself is harmless, but this keeps the contract).
      throw new BilibiliFolderLinkError("network", "Bilibili short link could not be opened");
    }

    if (response.status === 412 || response.status === 429) {
      throw new BilibiliFolderLinkError(
        "rate_limited",
        "Bilibili rate limited the short-link request",
      );
    }

    if (response.url !== undefined && response.url.trim().length > 0) {
      return safeHttpUrl(response.url, current)?.href ?? current;
    }

    if (!REDIRECT_STATUSES.includes(response.status)) {
      return current;
    }
    const location = readHeader(response.headers, "location");
    if (location === null) {
      return current;
    }
    const next = safeHttpUrl(location, current);
    if (next === null || next.href === current) {
      return current;
    }
    current = next.href;
    if (!isShortLinkHost(next.hostname)) {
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
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === name) {
      return value;
    }
  }
  return null;
}

function safeHttpUrl(value: string, base: string): URL | null {
  try {
    const parsed = new URL(value, base);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed : null;
  } catch {
    return null;
  }
}
