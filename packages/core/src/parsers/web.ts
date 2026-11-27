import { canonicalizeUrl } from "../canonical/canonicalize";
import { asNetworkError, parseErrorFromHttpStatus } from "./errors";
import { parseHtmlMeta } from "./html";
import { isHttpUrl } from "./url";
import type { Parser } from "./parser";
import { normalizeBodyText } from "./text";
import type { HttpResponse, ParsedMeta, ParserContext } from "./types";

const HTML_CONTENT_TYPES = ["text/html", "application/xhtml+xml"];

function emptyWebMeta(): ParsedMeta {
  return {
    platform: "web",
    sourceItemId: null,
    title: null,
    authorName: null,
    coverUrl: null,
    durationSec: null,
    bodyText: null,
    publishedAt: null,
    extra: {},
  };
}

function resolveImageUrl(raw: string | null, pageUrl: URL): string | null {
  if (raw === null) {
    return null;
  }
  try {
    const resolved = new URL(raw, pageUrl);
    return resolved.protocol === "http:" || resolved.protocol === "https:" ? resolved.href : null;
  } catch {
    return null;
  }
}

/**
 * Generic web parser: fetch the page, read `<title>`, `og:title`,
 * `og:description`, `og:image` (ARCHITECTURE §4.1).
 *
 * Degrades instead of throwing when the body is empty or the content type is not
 * HTML -- the share has already been saved locally by then, so a blank card beats a
 * failed import. HTTP errors still throw ParseError for the caller's retry policy.
 */
export class WebParser implements Parser {
  readonly platform = "web" as const;

  /** Accepts every http(s) URL; the registry tries Bilibili/YouTube first. */
  canHandle(url: URL): boolean {
    return isHttpUrl(url);
  }

  async canonicalize(url: URL): Promise<URL> {
    try {
      const result = await canonicalizeUrl(url.href);
      return new URL(result.canonical);
    } catch {
      return url;
    }
  }

  async fetchMeta(url: URL, ctx: ParserContext): Promise<ParsedMeta> {
    let response: HttpResponse;
    try {
      response = await ctx.http.get(url.href, {
        headers: {
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        },
      });
    } catch (error) {
      throw asNetworkError(error, "Web page");
    }

    if (response.status < 200 || response.status >= 300) {
      throw parseErrorFromHttpStatus(response.status, "Web page");
    }

    const contentType = (response.headers["content-type"] ?? "").toLowerCase();
    const isHtml =
      contentType.length === 0 || HTML_CONTENT_TYPES.some((type) => contentType.includes(type));
    if (!isHtml) {
      return emptyWebMeta();
    }

    let html: string;
    try {
      html = await response.text();
    } catch (error) {
      throw asNetworkError(error, "Web page");
    }
    if (html.trim().length === 0) {
      return emptyWebMeta();
    }

    const meta = parseHtmlMeta(html);
    return {
      platform: "web",
      sourceItemId: null,
      title: meta.ogTitle ?? meta.titleTag,
      authorName: null,
      coverUrl: resolveImageUrl(meta.image, url),
      durationSec: null,
      bodyText: normalizeBodyText(meta.description),
      publishedAt: null,
      extra: {},
    };
  }
}
