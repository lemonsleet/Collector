/**
 * Failure taxonomy for the read-only Bilibili import chain.
 *
 * Messages are developer-facing English and deliberately contain no request URL,
 * cookie, qrcode_key or response body: every one of those can carry a credential
 * (AGENTS.md §7.1: SESSDATA never reaches a log).
 */
export type BilibiliErrorKind =
  | "rate_limited" // HTTP 412 / 429 or an API risk-control code
  | "unauthorized" // data:null, -101, -111: not logged in / session expired
  | "network" // transport failure: timeout, DNS, offline
  | "http" // any other non-2xx status
  | "api" // HTTP 200 but code != 0
  | "payload"; // unparseable / contract-violating payload

export interface BilibiliErrorOptions {
  /** HTTP status when the failure was an HTTP response. */
  readonly httpStatus?: number | null;
  /** Bilibili envelope `code` when the failure came from the API. */
  readonly apiCode?: number | null;
}

export class BilibiliError extends Error {
  readonly kind: BilibiliErrorKind;
  readonly httpStatus: number | null;
  readonly apiCode: number | null;

  constructor(kind: BilibiliErrorKind, message: string, options: BilibiliErrorOptions = {}) {
    super(message);
    this.name = "BilibiliError";
    this.kind = kind;
    this.httpStatus = options.httpStatus ?? null;
    this.apiCode = options.apiCode ?? null;
  }
}

/**
 * True when the session itself is gone (not a transient failure). The account row
 * flips to "已过期" from this, never from a network error.
 */
export function isBilibiliUnauthorized(error: unknown): boolean {
  return error instanceof BilibiliError && error.kind === "unauthorized";
}

/** True when the platform asked us to slow down; the caller backs off. */
export function isBilibiliRateLimited(error: unknown): boolean {
  return error instanceof BilibiliError && error.kind === "rate_limited";
}
