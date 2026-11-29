import { collapseWhitespace } from "./text";

/** Raw HTML metadata extracted before URL resolution (web parser's input). */
export interface HtmlMetaFields {
  readonly ogTitle: string | null;
  readonly titleTag: string | null;
  readonly description: string | null;
  readonly image: string | null;
}

const META_TAG_RE = /<meta\b(?:"[^"]*"|'[^']*'|[^>"'])*>/gi;
/**
 * <img> tags, used only as a last resort for a cover.
 *
 * Plenty of pages carry no og:image at all -- a plain blog or a small product
 * site often only has its logo in the header and real pictures in the body. The
 * card then had nothing to show. Reading the first <img> is a heuristic, so it is
 * applied last and only when the tag looks like content rather than chrome.
 */
const IMG_TAG_RE = /<img\b(?:"[^"]*"|'[^']*'|[^>"'])*>/gi;
const LAZY_SRC_ATTRIBUTES = ["src", "data-src", "data-original", "data-lazy-src"] as const;
/** Filenames that are almost always UI chrome, not a picture of the page. */
const CHROME_IMAGE_RE =
  /(?:^|[\\/_-])(?:logo|icon|favicon|sprite|avatar|badge|placeholder|spacer|pixel|blank|loading)(?:[\\/_.-]|$)/i;
const ATTRIBUTE_RE = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+))/g;
const TITLE_RE = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i;

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
  ndash: "\u2013",
  mdash: "\u2014",
  hellip: "\u2026",
  middot: "\u00b7",
  lsquo: "\u2018",
  rsquo: "\u2019",
  ldquo: "\u201c",
  rdquo: "\u201d",
  laquo: "\u00ab",
  raquo: "\u00bb",
  copy: "\u00a9",
  reg: "\u00ae",
  trade: "\u2122",
  times: "\u00d7",
  divide: "\u00f7",
  deg: "\u00b0",
  euro: "\u20ac",
  pound: "\u00a3",
  yen: "\u00a5",
  sect: "\u00a7",
  para: "\u00b6",
  bull: "\u2022",
  dagger: "\u2020",
  prime: "\u2032",
  Prime: "\u2033",
};

/**
 * Decode the small HTML entity set that appears in titles/descriptions.
 * Unknown entities are left verbatim (no data loss, no throw).
 */
export function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (entity, body: string) => {
    if (body.startsWith("#")) {
      const isHex = body[1] !== undefined && body[1].toLowerCase() === "x";
      const digits = isHex ? body.slice(2) : body.slice(1);
      const codePoint = Number.parseInt(digits, isHex ? 16 : 10);
      if (
        !Number.isFinite(codePoint) ||
        codePoint <= 0 ||
        codePoint > 0x10ffff ||
        (codePoint >= 0xd800 && codePoint <= 0xdfff)
      ) {
        return entity;
      }
      return String.fromCodePoint(codePoint);
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? entity;
  });
}

function parseAttributes(tag: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  ATTRIBUTE_RE.lastIndex = 0;
  let match = ATTRIBUTE_RE.exec(tag);
  while (match !== null) {
    const name = (match[1] ?? "").toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? "";
    if (name.length > 0 && attributes[name] === undefined) {
      attributes[name] = decodeHtmlEntities(value);
    }
    match = ATTRIBUTE_RE.exec(tag);
  }
  return attributes;
}

function clean(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const collapsed = collapseWhitespace(value);
  return collapsed.length > 0 ? collapsed : null;
}

/**
 * Minimal, dependency-free HTML head parser: `<title>`, `og:title`,
 * `og:description` (falling back to `meta[name=description]`) and `og:image`.
 *
 * Regex-based on purpose: core must not add a DOM parser dependency and the only
 * fields needed are in the document head. It is tolerant of attribute order,
 * single/double/unquoted attribute values, and malformed markup -- it never throws,
 * it returns nulls. It does not execute scripts, follow `<base>`, or parse JSON-LD.
 */
export function parseHtmlMeta(html: string): HtmlMetaFields {
  let ogTitle: string | null = null;
  let description: string | null = null;
  let nameDescription: string | null = null;
  let image: string | null = null;

  META_TAG_RE.lastIndex = 0;
  let metaMatch = META_TAG_RE.exec(html);
  while (metaMatch !== null) {
    const attributes = parseAttributes(metaMatch[0]);
    const key = (attributes.property ?? attributes.name ?? "").toLowerCase();
    const content = attributes.content;
    if (content !== undefined && content.trim().length > 0) {
      if (key === "og:title" && ogTitle === null) {
        ogTitle = clean(content);
      } else if (key === "og:description" && description === null) {
        description = clean(content);
      } else if (key === "description" && nameDescription === null) {
        nameDescription = clean(content);
      } else if (key === "og:image" && image === null) {
        image = clean(content);
      }
    }
    metaMatch = META_TAG_RE.exec(html);
  }

  let titleTag: string | null = null;
  const titleMatch = TITLE_RE.exec(html);
  if (titleMatch !== null) {
    const rawTitle = (titleMatch[1] ?? "").replace(/<[^>]*>/g, " ");
    titleTag = clean(decodeHtmlEntities(rawTitle));
  }

  // Last resort: no declared cover, so look for the first plausible content
  // image. Skipped when og:image exists -- a declared cover always wins over a
  // guess about the body.
  if (image === null) {
    image = firstContentImage(html);
  }

  return {
    ogTitle,
    titleTag,
    description: description ?? nameDescription,
    image,
  };
}

/**
 * First <img> in the document that could be a real picture.
 *
 * Deliberately conservative: a wrong cover is worse than no cover, so an image
 * whose filename or path looks like chrome (logo, icon, avatar, sprite, a
 * tracking pixel) is skipped rather than shown. Lazy-loaded images put the real
 * URL in data-src and a placeholder in src, hence the attribute order.
 */
function firstContentImage(html: string): string | null {
  IMG_TAG_RE.lastIndex = 0;
  let match = IMG_TAG_RE.exec(html);
  while (match !== null) {
    const attributes = parseAttributes(match[0]);
    for (const name of LAZY_SRC_ATTRIBUTES) {
      const value = attributes[name];
      if (value === undefined) {
        continue;
      }
      const candidate = clean(value);
      if (candidate === null) {
        continue;
      }
      if (candidate.startsWith("data:")) {
        // A data: URI is either a real inline picture or a 1x1 placeholder; there
        // is no way to tell from the markup, and the card cannot size it.
        continue;
      }
      if (CHROME_IMAGE_RE.test(candidate)) {
        continue;
      }
      return candidate;
    }
    match = IMG_TAG_RE.exec(html);
  }
  return null;
}
