/**
 * Platform id a Parser can produce: a registry id (ARCHITECTURE §3.6), not a
 * union, so a new parser never changes a core type. "note" is a local-only
 * record with no parser (ARCHITECTURE §9.1).
 */
export type ParserPlatform = string;

export interface HttpRequestInit {
  readonly headers?: Readonly<Record<string, string>>;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
}

export interface HttpResponse {
  readonly status: number;
  /** Header names are lower-cased by the injected implementation. */
  readonly headers: Readonly<Record<string, string>>;
  /**
   * Final URL after redirects, when the transport exposes it (RN fetch does).
   * Used for short-link expansion; optional so simple transports stay valid.
   */
  readonly url?: string;
  text(): Promise<string>;
  json<T = unknown>(): Promise<T>;
}

/**
 * Parsers never call fetch directly; the HTTP implementation is injected
 * (ARCHITECTURE §10). Transports (RN fetch, tests, fixtures) stay outside core.
 */
export interface HttpClient {
  get(url: string, init?: HttpRequestInit): Promise<HttpResponse>;
}

export interface ParserContext {
  readonly http: HttpClient;
  readonly now: () => number;
}

/** Metadata a parser can produce; field-for-field from ARCHITECTURE §9.1. */
export interface ParsedMeta {
  readonly platform: ParserPlatform;
  /** bvid / videoId. */
  readonly sourceItemId: string | null;
  /** null allowed: the card falls back through a title order. */
  readonly title: string | null;
  readonly authorName: string | null;
  readonly coverUrl: string | null;
  /** YouTube oEmbed is always null. */
  readonly durationSec: number | null;
  /** Description / body, truncated to 20 KB. */
  readonly bodyText: string | null;
  readonly publishedAt: number | null;
  /** Extra fields written to item_source_meta. */
  readonly extra: Record<string, string>;
}

/** Error taxonomy from ARCHITECTURE §9.1. */
export type ParseErrorKind = "not_found" | "rate_limited" | "network" | "unsupported";

export const PARSE_ERROR_KINDS = [
  "not_found",
  "rate_limited",
  "network",
  "unsupported",
] as const satisfies readonly ParseErrorKind[];

/**
 * The only error type a parser may throw (ARCHITECTURE §9.1).
 * `kind` drives the caller retry policy; `httpStatus` feeds user-facing copy.
 */
export class ParseError extends Error {
  readonly kind: ParseErrorKind;
  readonly httpStatus: number | null;

  constructor(kind: ParseErrorKind, message: string, httpStatus: number | null = null) {
    super(message);
    this.name = "ParseError";
    this.kind = kind;
    this.httpStatus = httpStatus;
  }
}
