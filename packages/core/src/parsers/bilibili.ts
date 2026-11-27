import { canonicalizeUrl, extractBilibiliBvid } from "../canonical/canonicalize";
import { isShortLinkHost, platformForHost } from "../canonical/rules";
import { isHttpUrl } from "./url";
import {
  asNetworkError,
  normalizeRemoteImageUrl,
  parseErrorForPayload,
  parseErrorFromHttpStatus,
} from "./errors";
import { isRecord, putNumber, readNumber, readRecord, readString } from "./json";
import { normalizeBodyText } from "./text";
import type { Parser } from "./parser";
import type { HttpClient, HttpResponse, ParsedMeta, ParserContext } from "./types";
import { ParseError } from "./types";

const VIEW_ENDPOINT = "https://api.bilibili.com/x/web-interface/view";
const BVID_RE = /^BV[0-9A-Za-z]{10}$/;

/** Bilibili API codes that mean "gone" / "rate limited" (public view endpoint). */
const NOT_FOUND_CODES: readonly number[] = [-404, 62002, 62004];
const RATE_LIMITED_CODES: readonly number[] = [-412, -509, -799, 412, 429];

function parseErrorFromApiCode(code: number, message: string): ParseError {
  const detail = `Bilibili view: ${message} (code ${code})`;
  if (NOT_FOUND_CODES.includes(code)) {
    return new ParseError("not_found", detail, 200);
  }
  if (RATE_LIMITED_CODES.includes(code)) {
    return new ParseError("rate_limited", detail, 200);
  }
  // -400/-401/-403 (bad request / login wall / region lock) and any unknown code
  // fall back to the generic web parser instead of retrying.
  return new ParseError("unsupported", detail, 200);
}

/**
 * Bilibili parser: `x/web-interface/view?bvid=` -> title / UP / duration / cover /
 * description (ARCHITECTURE §4.1, M0-VERIFICATION §7.1).
 *
 * The HTTP client is injected in the constructor because Parser.canonicalize has no
 * ParserContext; short-link expansion happens there. fetchMeta reuses ctx.http for
 * the API call so tests and the app always talk to the same transport.
 */
export class BilibiliParser implements Parser {
  readonly platform = "bilibili" as const;

  constructor(private readonly http: HttpClient) {}

  canHandle(url: URL): boolean {
    return isHttpUrl(url) && platformForHost(url.hostname) === "bilibili";
  }

  /** Expand b23.tv / b23.cn / bili2233.cn before the canonical id is derived. */
  async canonicalize(url: URL): Promise<URL> {
    return this.expandIfShortLink(url, this.http);
  }

  async fetchMeta(url: URL, ctx: ParserContext): Promise<ParsedMeta> {
    const resolved = await this.expandIfShortLink(url, ctx.http);
    const bvid = extractBilibiliBvid(resolved);
    if (bvid === null || !BVID_RE.test(bvid)) {
      throw new ParseError("unsupported", `Bilibili: no BV id in ${resolved.href}`, null);
    }

    const requestUrl = `${VIEW_ENDPOINT}?bvid=${encodeURIComponent(bvid)}`;
    let response: HttpResponse;
    try {
      response = await ctx.http.get(requestUrl, {
        headers: {
          Accept: "application/json",
          Referer: "https://www.bilibili.com/",
        },
      });
    } catch (error) {
      throw asNetworkError(error, "Bilibili view");
    }

    if (response.status < 200 || response.status >= 300) {
      throw parseErrorFromHttpStatus(response.status, "Bilibili view");
    }

    let body: unknown;
    try {
      body = await response.json<unknown>();
    } catch (error) {
      throw parseErrorForPayload(error, "Bilibili view");
    }
    if (!isRecord(body)) {
      throw new ParseError(
        "unsupported",
        "Bilibili view returned a non-object payload",
        response.status,
      );
    }

    const code = readNumber(body, "code");
    if (code === null) {
      throw new ParseError(
        "unsupported",
        "Bilibili view payload has no numeric code",
        response.status,
      );
    }
    if (code !== 0) {
      throw parseErrorFromApiCode(code, readString(body, "message") ?? "unknown error");
    }

    const data = readRecord(body, "data");
    if (data === null) {
      throw new ParseError(
        "unsupported",
        "Bilibili view payload has no data object",
        response.status,
      );
    }

    const owner = readRecord(data, "owner");
    const extra: Record<string, string> = { bvid };
    const aid = readNumber(data, "aid");
    const cid = readNumber(data, "cid");
    const upMid = owner === null ? null : readNumber(owner, "mid");
    putNumber(extra, "aid", aid);
    putNumber(extra, "cid", cid);
    putNumber(extra, "upMid", upMid);
    const tname = readString(data, "tname");
    if (tname !== null) {
      extra.tname = tname;
    }

    const pubdate = readNumber(data, "pubdate");
    const duration = readNumber(data, "duration");

    return {
      platform: "bilibili",
      sourceItemId: bvid,
      title: readString(data, "title"),
      authorName: owner === null ? null : readString(owner, "name"),
      coverUrl: normalizeRemoteImageUrl(readString(data, "pic")),
      durationSec: duration !== null && duration >= 0 ? duration : null,
      bodyText: normalizeBodyText(readString(data, "desc")),
      publishedAt: pubdate !== null && pubdate > 0 ? pubdate * 1000 : null,
      extra,
    };
  }

  private async expandIfShortLink(url: URL, http: HttpClient): Promise<URL> {
    if (!isShortLinkHost(url.hostname)) {
      return url;
    }
    try {
      const result = await canonicalizeUrl(url.href, { http });
      return new URL(result.canonical);
    } catch {
      // canonicalize must never break the parser contract: keep the input URL.
      return url;
    }
  }
}
