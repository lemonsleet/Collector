import { collapseWhitespace, truncateChars } from "./text";

/** Upper bound for a title derived from share text. */
export const MAX_SHARE_TITLE_CHARS = 120;

// ASCII URL characters only: stops before Chinese prose and punctuation without
// needing a lookbehind (Hermes does not reliably support lookbehind).
const URL_BODY = "[A-Za-z0-9\\-._~:\\/?#\\[\\]@!$&'()*+,;=%]+";
const SCHEME_URL = "https?:\\/\\/" + URL_BODY;
const BARE_HOST =
  "(?:www\\.)?(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}(?::\\d{1,5})?(?:\\/" +
  URL_BODY +
  ")?";
const URL_PATTERN = new RegExp("(" + SCHEME_URL + "|" + BARE_HOST + ")", "gi");

/** Sentence punctuation that a share sheet glues onto the end of a URL. */
const TRAILING_PUNCTUATION_RE = /[.,;:!?'")\]}>]+$/;
const HAS_SCHEME_RE = /^https?:\/\//i;

interface TextUrlMatch {
  readonly value: string;
  readonly start: number;
  readonly end: number;
}

function findUrls(text: string): TextUrlMatch[] {
  const matches: TextUrlMatch[] = [];
  URL_PATTERN.lastIndex = 0;
  let match = URL_PATTERN.exec(text);
  while (match !== null) {
    const start = match.index;
    let value = match[0];

    const trailing = TRAILING_PUNCTUATION_RE.exec(value);
    if (trailing !== null) {
      value = value.slice(0, value.length - trailing[0].length);
    }

    const hasScheme = HAS_SCHEME_RE.test(value);
    const previous = start > 0 ? text[start - 1] : undefined;
    // Skip e-mail addresses: the bare-host branch would otherwise match "bar.com".
    const insideWord =
      !hasScheme && previous !== undefined && (previous === "@" || /[A-Za-z0-9_.-]/.test(previous));

    if (!insideWord && value.length > 0) {
      matches.push({ value, start, end: start + value.length });
    }

    match = URL_PATTERN.exec(text);
  }
  return matches;
}

/**
 * First URL in a share payload such as
 * `"字节拿大结果，你拿大红果 https://b23.tv/ToLLZTE"` (M0-VERIFICATION §6.4).
 *
 * Scheme-less hosts (`b23.tv/ToLLZTE`, `www.example.com/a`) are returned as-is;
 * canonicalizeUrl adds `https://`. Returns null when there is no URL.
 */
export function extractUrlFromShareText(text: string): string | null {
  const match = findUrls(text)[0];
  return match === undefined ? null : match.value;
}

/**
 * Title candidate from the remaining text: URLs removed, whitespace collapsed,
 * capped at 120 code points. Used as the Bilibili fallback when the platform
 * returns no title (ARCHITECTURE §4.1 rule 2). Returns null when nothing remains.
 */
export function deriveTitleFromShareText(text: string): string | null {
  let remaining = "";
  let cursor = 0;
  for (const match of findUrls(text)) {
    remaining += text.slice(cursor, match.start) + " ";
    cursor = match.end;
  }
  remaining += text.slice(cursor);

  const cleaned = collapseWhitespace(remaining);
  if (cleaned.length === 0) {
    return null;
  }
  return truncateChars(cleaned, MAX_SHARE_TITLE_CHARS);
}
