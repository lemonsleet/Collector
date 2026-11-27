import { ParseError } from "./types";

export interface StatusErrorOptions {
  /**
   * YouTube oEmbed reports private/removed videos as 401/403 as well as 404.
   * Treating them as not_found keeps the caller from retrying forever.
   */
  readonly forbiddenAsNotFound?: boolean;
}

/** Map a non-2xx HTTP status to the ARCHITECTURE §9.1 taxonomy. */
export function parseErrorFromHttpStatus(
  status: number,
  subject: string,
  options: StatusErrorOptions = {},
): ParseError {
  if (status === 404 || status === 410) {
    return new ParseError("not_found", `${subject} not found (HTTP ${status})`, status);
  }
  if (status === 400 || status === 401 || status === 403) {
    if (options.forbiddenAsNotFound === true && status !== 400) {
      return new ParseError(
        "not_found",
        `${subject} is private or removed (HTTP ${status})`,
        status,
      );
    }
    return new ParseError("unsupported", `${subject} refused access (HTTP ${status})`, status);
  }
  if (status === 412 || status === 429) {
    return new ParseError("rate_limited", `${subject} rate limited (HTTP ${status})`, status);
  }
  return new ParseError("network", `${subject} request failed (HTTP ${status})`, status);
}

/** Wrap a transport failure (timeout / DNS / abort) as ParseError.network. */
export function asNetworkError(error: unknown, subject: string): ParseError {
  if (error instanceof ParseError) {
    return error;
  }
  const detail = error instanceof Error ? error.message : String(error);
  return new ParseError("network", `${subject} request failed: ${detail}`, null);
}

/**
 * A 2xx response whose JSON could not be parsed. Not `network` (the request
 * succeeded) and not retryable: the platform contract changed or a proxy replied.
 */
export function parseErrorForPayload(error: unknown, subject: string): ParseError {
  if (error instanceof ParseError) {
    return error;
  }
  const detail = error instanceof Error ? error.message : String(error);
  return new ParseError(
    "unsupported",
    `${subject} returned an unparseable payload: ${detail}`,
    null,
  );
}

/** Protocol-relative and http image URLs are upgraded so Android can load them. */
export function normalizeRemoteImageUrl(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.startsWith("//")) {
    return `https:${trimmed}`;
  }
  if (trimmed.startsWith("http://")) {
    return `https://${trimmed.slice("http://".length)}`;
  }
  return trimmed;
}
