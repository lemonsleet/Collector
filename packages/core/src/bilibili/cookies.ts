/**
 * Cookie handling for the Bilibili QR login.
 *
 * Two transports return the same three values and are both supported because the
 * device decides which one works:
 *  - `Set-Cookie` response headers (desktop browsers, and Android when the
 *    transport exposes them);
 *  - the `url` field of a successful poll, which carries the values as query
 *    parameters (this is what the M0 probe used, and what React Native needs
 *    when Set-Cookie is hidden).
 *
 * Nothing here logs, throws with, or stringifies a credential value.
 */

export const SESSDATA_COOKIE = "SESSDATA";
export const BILI_JCT_COOKIE = "bili_jct";
export const DEDE_USER_ID_COOKIE = "DedeUserID";

/** The three values the read-only import chain needs. All secret except the mid. */
export interface BilibiliCredentials {
  readonly sessData: string;
  readonly biliJct: string;
  readonly dedeUserId: string;
}

/** Cookie header value for one read-only API request. */
export function buildBilibiliCookie(credentials: BilibiliCredentials): string {
  return (
    SESSDATA_COOKIE +
    "=" +
    credentials.sessData +
    "; " +
    BILI_JCT_COOKIE +
    "=" +
    credentials.biliJct +
    "; " +
    DEDE_USER_ID_COOKIE +
    "=" +
    credentials.dedeUserId
  );
}

/** Find one cookie value inside a (possibly comma-joined) Set-Cookie string. */
export function readSetCookieValue(setCookie: string, name: string): string | null {
  const pattern = new RegExp("(?:^|[;,\\s])" + name + "=([^;,\\s]*)");
  const match = pattern.exec(setCookie);
  if (match === null) {
    return null;
  }
  const value = (match[1] ?? "").trim();
  return value.length > 0 ? value : null;
}

/** Collect every set-cookie header value without assuming one header per cookie. */
function setCookieHeader(headers: Readonly<Record<string, string>>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === "set-cookie") {
      parts.push(value);
    }
  }
  return parts.join("; ");
}

/** Read one value from a set-cookie map, or null. */
export function credentialsFromSetCookieHeaders(
  headers: Readonly<Record<string, string>>,
): BilibiliCredentials | null {
  return mergeCredentials({
    sessData: readSetCookieValue(setCookieHeader(headers), SESSDATA_COOKIE),
    biliJct: readSetCookieValue(setCookieHeader(headers), BILI_JCT_COOKIE),
    dedeUserId: readSetCookieValue(setCookieHeader(headers), DEDE_USER_ID_COOKIE),
  });
}

/**
 * Read the credential parameters from the poll `data.url`.
 *
 * The URL nests the Bilibili home page inside `gourl`; only top-level query
 * parameters are read, so a nested `SESSDATA` (if any) cannot win.
 */
export function credentialsFromLoginUrl(rawUrl: string): BilibiliCredentials | null {
  return mergeCredentials({
    sessData: readRawUrlParam(rawUrl, SESSDATA_COOKIE),
    biliJct: readRawUrlParam(rawUrl, BILI_JCT_COOKIE),
    dedeUserId: readRawUrlParam(rawUrl, DEDE_USER_ID_COOKIE),
  });
}

/** Both sources, headers first; missing fields are filled from the URL. */
export function credentialsFromPoll(
  headers: Readonly<Record<string, string>>,
  loginUrl: string | null,
): BilibiliCredentials | null {
  const headerValue = credentialsFromSetCookieHeaders(headers);
  const urlValue = loginUrl === null ? null : credentialsFromLoginUrl(loginUrl);
  return mergeCredentials({
    sessData: headerValue?.sessData ?? urlValue?.sessData ?? null,
    biliJct: headerValue?.biliJct ?? urlValue?.biliJct ?? null,
    dedeUserId: headerValue?.dedeUserId ?? urlValue?.dedeUserId ?? null,
  });
}

function mergeCredentials(parts: {
  readonly sessData: string | null;
  readonly biliJct: string | null;
  readonly dedeUserId: string | null;
}): BilibiliCredentials | null {
  if (parts.sessData === null || parts.biliJct === null || parts.dedeUserId === null) {
    return null;
  }
  return {
    sessData: parts.sessData,
    biliJct: parts.biliJct,
    dedeUserId: parts.dedeUserId,
  };
}

/**
 * Read one raw (still percent-encoded) query parameter.
 *
 * Deliberately not URLSearchParams: the SESSDATA cookie value itself contains
 * "%2C" separators, and decoding them to literal commas would produce a Cookie
 * header the platform does not accept. The nested `gourl` value is
 * percent-encoded, so its own "?" never looks like a top-level parameter.
 */
function readRawUrlParam(rawUrl: string, name: string): string | null {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const pattern = new RegExp("[?&#]" + name + "=([^&;\\s#]+)");
  const match = pattern.exec(trimmed);
  if (match === null) {
    return null;
  }
  const value = (match[1] ?? "").trim();
  return value.length > 0 ? value : null;
}
