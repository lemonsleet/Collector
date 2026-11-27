import { canonicalizeUrl, extractYoutubeVideoId } from "../canonical/canonicalize";
import { platformForHost } from "../canonical/rules";
import { isHttpUrl } from "./url";
import {
  asNetworkError,
  normalizeRemoteImageUrl,
  parseErrorForPayload,
  parseErrorFromHttpStatus,
} from "./errors";
import { isRecord, readString } from "./json";
import type { Parser } from "./parser";
import type { HttpResponse, ParsedMeta, ParserContext } from "./types";
import { ParseError } from "./types";

const OEMBED_ENDPOINT = "https://www.youtube.com/oembed";

/**
 * YouTube parser: oEmbed only (ARCHITECTURE §4.1 default, no API key).
 *
 * M0-VERIFICATION §7.2 measured that oEmbed returns title / author_name /
 * thumbnail_url and NOT duration, description or publish date. Those three stay
 * null here -- forging them from width/height would be a lie on the card.
 */
export class YoutubeParser implements Parser {
  readonly platform = "youtube" as const;

  canHandle(url: URL): boolean {
    return isHttpUrl(url) && platformForHost(url.hostname) === "youtube";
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
    const videoId = extractYoutubeVideoId(url);
    if (videoId === null) {
      throw new ParseError("unsupported", `YouTube: no video id in ${url.href}`, null);
    }

    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const requestUrl = `${OEMBED_ENDPOINT}?url=${encodeURIComponent(watchUrl)}&format=json`;

    let response: HttpResponse;
    try {
      response = await ctx.http.get(requestUrl, { headers: { Accept: "application/json" } });
    } catch (error) {
      throw asNetworkError(error, "YouTube oEmbed");
    }

    if (response.status < 200 || response.status >= 300) {
      throw parseErrorFromHttpStatus(response.status, "YouTube oEmbed", {
        forbiddenAsNotFound: true,
      });
    }

    let body: unknown;
    try {
      body = await response.json<unknown>();
    } catch (error) {
      throw parseErrorForPayload(error, "YouTube oEmbed");
    }
    if (!isRecord(body)) {
      throw new ParseError(
        "unsupported",
        "YouTube oEmbed returned a non-object payload",
        response.status,
      );
    }

    return {
      platform: "youtube",
      sourceItemId: videoId,
      title: readString(body, "title"),
      authorName: readString(body, "author_name"),
      coverUrl: normalizeRemoteImageUrl(readString(body, "thumbnail_url")),
      // oEmbed has no duration / description / publish date (M0-VERIFICATION §7.2).
      durationSec: null,
      bodyText: null,
      publishedAt: null,
      extra: { videoId, provider: "youtube-oembed" },
    };
  }
}
