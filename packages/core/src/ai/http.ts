/**
 * Transport boundary for the AI provider (ARCHITECTURE §10: core never calls
 * fetch). The parser-side HttpClient (parsers/types.ts) is GET-only by design
 * and stays untouched; chat completions are POST, so the AI layer declares its
 * own minimal transport and the app injects the adapter.
 */
export interface AiHttpRequestInit {
  readonly headers?: Readonly<Record<string, string>>;
  /** Already-serialized JSON request body. */
  readonly body?: string;
  /** Per-request budget; the provider passes 30_000 (ARCHITECTURE §9.3). */
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
}

export interface AiHttpResponse {
  readonly status: number;
  /** Header names are lower-cased by the injected implementation. */
  readonly headers?: Readonly<Record<string, string>>;
  text(): Promise<string>;
  json<T = unknown>(): Promise<T>;
}

export interface AiHttpClient {
  post(url: string, init?: AiHttpRequestInit): Promise<AiHttpResponse>;
}

/** Why a transport-level (non-HTTP) failure happened. Never carries a key. */
export type AiTransportFailure = "timeout" | "aborted" | "transport";

/**
 * The only error an AiHttpClient may throw for a transport failure. The provider
 * maps it to the "network" failure class; any other thrown value is treated the
 * same way, so an adapter cannot break the taxonomy.
 */
export class AiTransportError extends Error {
  readonly failure: AiTransportFailure;

  constructor(failure: AiTransportFailure, message: string) {
    super(message);
    this.name = "AiTransportError";
    this.failure = failure;
  }
}
