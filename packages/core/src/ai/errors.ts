import type { AiFailureKind } from "./provider";
import { AiTransportError } from "./http";

/**
 * Failure taxonomy for summarize() and friends. The four public classes from
 * ARCHITECTURE §9.3 live here plus the internal ones needed to decide retries.
 *
 * Messages are developer-facing English and never contain the API key or a
 * response body: the key is a bearer credential held by the transport caller.
 */
export type AiErrorKind =
  | "unauthorized" // 401: key invalid
  | "payment_required" // 402: account out of balance
  | "rate_limited" // 429
  | "network" // timeout / DNS / transport
  | "server" // 5xx
  | "invalid_output" // 2xx but the model returned unusable content
  | "rejected" // other 4xx (bad request shape, forbidden)
  | "unavailable"; // local config problem (secure storage unreadable)

/** Kinds worth exactly one retry (ARCHITECTURE §9.3, M0 §8.3). */
const RETRYABLE_KINDS: ReadonlySet<AiErrorKind> = new Set<AiErrorKind>([
  "network",
  "rate_limited",
  "server",
  "invalid_output",
]);

export class AiError extends Error {
  readonly kind: AiErrorKind;
  readonly httpStatus: number | null;
  readonly retryable: boolean;

  constructor(
    kind: AiErrorKind,
    message: string,
    options: { readonly httpStatus?: number | null; readonly retryable?: boolean } = {},
  ) {
    super(message);
    this.name = "AiError";
    this.kind = kind;
    this.httpStatus = options.httpStatus ?? null;
    this.retryable = options.retryable ?? RETRYABLE_KINDS.has(kind);
  }
}

/** Map a non-2xx chat-completions status onto the taxonomy. */
export function aiErrorFromStatus(status: number): AiError {
  if (status === 401) {
    return new AiError("unauthorized", "AI provider rejected the key (HTTP 401)", {
      httpStatus: status,
    });
  }
  if (status === 402) {
    return new AiError("payment_required", "AI provider account needs a top-up (HTTP 402)", {
      httpStatus: status,
    });
  }
  if (status === 429) {
    return new AiError("rate_limited", "AI provider is rate limiting (HTTP 429)", {
      httpStatus: status,
    });
  }
  if (status >= 500) {
    return new AiError("server", "AI provider is temporarily unavailable (HTTP " + status + ")", {
      httpStatus: status,
    });
  }
  return new AiError("rejected", "AI request was refused (HTTP " + status + ")", {
    httpStatus: status,
  });
}

/**
 * Normalize anything thrown by the transport or the JSON reader.
 * A transport error is never retried once the caller aborted on purpose.
 */
export function toAiError(cause: unknown): AiError {
  if (cause instanceof AiError) {
    return cause;
  }
  if (cause instanceof AiTransportError) {
    const aborted = cause.failure === "aborted";
    return new AiError("network", cause.message, { retryable: !aborted });
  }
  const detail = cause instanceof Error ? cause.message : String(cause);
  return new AiError("network", "AI request failed: " + detail);
}

/** The four public classes a connection test can report (ARCHITECTURE §9.3). */
export function toAiFailureKind(kind: AiErrorKind): AiFailureKind {
  switch (kind) {
    case "unauthorized":
      return "unauthorized";
    case "payment_required":
      return "payment_required";
    case "rate_limited":
      return "rate_limited";
    case "network":
    case "server":
    case "invalid_output":
    case "rejected":
    case "unavailable":
      return "network";
  }
}
