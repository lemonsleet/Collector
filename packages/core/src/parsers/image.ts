import type { Parser } from "./parser";
import type { ParsedMeta, ParserContext } from "./types";

/** Optional metadata the caller already knows when it hands over a local image. */
export interface ImageSourceInfo {
  readonly mimeType?: string | null;
  readonly width?: number | null;
  readonly height?: number | null;
}

const MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
  bmp: "image/bmp",
  avif: "image/avif",
};

function mimeTypeFromPath(pathname: string): string | null {
  const lastSegment = pathname.slice(pathname.lastIndexOf("/") + 1);
  const dotIndex = lastSegment.lastIndexOf(".");
  if (dotIndex < 0 || dotIndex === lastSegment.length - 1) {
    return null;
  }
  const extension = lastSegment.slice(dotIndex + 1).toLowerCase();
  return MIME_BY_EXTENSION[extension] ?? null;
}

/**
 * Local image parser: never touches the network (ARCHITECTURE §4.1, hard rule 4 --
 * the app copies the file into its private directory before this runs).
 *
 * Images are designated by the caller (`type=media` share items), never inferred
 * from a URL, so `canHandle` always returns false and the parser is not part of the
 * URL registry. Mime type and dimensions are reported through `extra` because
 * ParsedMeta has no dedicated fields for them (interface is fixed, ARCHITECTURE §9.1);
 * unknown dimensions are simply omitted.
 */
export class ImageParser implements Parser {
  readonly platform = "image" as const;

  constructor(private readonly info: ImageSourceInfo = {}) {}

  canHandle(_url: URL): boolean {
    return false;
  }

  async canonicalize(url: URL): Promise<URL> {
    return url;
  }

  async fetchMeta(url: URL, _ctx: ParserContext): Promise<ParsedMeta> {
    const extra: Record<string, string> = {};
    const mimeType = this.info.mimeType ?? mimeTypeFromPath(url.pathname);
    if (mimeType !== null && mimeType.length > 0) {
      extra.mimeType = mimeType;
    }
    if (this.info.width !== undefined && this.info.width !== null) {
      extra.width = String(this.info.width);
    }
    if (this.info.height !== undefined && this.info.height !== null) {
      extra.height = String(this.info.height);
    }

    return {
      platform: "image",
      sourceItemId: null,
      title: null,
      authorName: null,
      // The image itself is the item; the app stores it as coverPath, not a remote
      // cover URL (ARCHITECTURE §3.2).
      coverUrl: null,
      durationSec: null,
      bodyText: null,
      publishedAt: null,
      extra,
    };
  }
}
