import { BilibiliError } from "./errors";
import { isRecord, readNumber, readString } from "../parsers/json";

/** Bilibili's standard envelope: { code, message, data }. */
export interface BilibiliEnvelope {
  readonly code: number;
  readonly message: string;
  readonly data: unknown;
}

/** Risk-control / rate-limit API codes. -352 is 风控校验失败; 412/429 mirror HTTP. */
const RATE_LIMITED_CODES: ReadonlySet<number> = new Set([-352, -412, -509, -799, 412, 429]);

/** "Not logged in" codes: -101 账号未登录, -111 csrf 校验失败 (read-only calls never send one). */
const UNAUTHORIZED_CODES: ReadonlySet<number> = new Set([-101, -111]);

export function isRateLimitedCode(code: number): boolean {
  return RATE_LIMITED_CODES.has(code);
}

export function isUnauthorizedCode(code: number): boolean {
  return UNAUTHORIZED_CODES.has(code);
}

/** Parse the envelope and classify a non-zero code. */
export function readEnvelope(body: unknown, label: string): BilibiliEnvelope {
  if (!isRecord(body)) {
    throw new BilibiliError("payload", label + ": response was not a JSON object");
  }
  const code = readNumber(body, "code");
  if (code === null) {
    throw new BilibiliError("payload", label + ": response has no numeric code");
  }
  const message = readString(body, "message") ?? "unknown error";
  if (code !== 0) {
    if (isUnauthorizedCode(code)) {
      throw new BilibiliError("unauthorized", label + ": not logged in (code " + code + ")", {
        apiCode: code,
      });
    }
    if (isRateLimitedCode(code)) {
      throw new BilibiliError(
        "rate_limited",
        label + ": platform rate limited (code " + code + ")",
        {
          apiCode: code,
        },
      );
    }
    throw new BilibiliError("api", label + ": " + message + " (code " + code + ")", {
      apiCode: code,
    });
  }
  return { code, message, data: body.data };
}

/**
 * The §4.2 trap: a GET succeeds with code 0 and data:null when the session is
 * gone. That must read as 未登录/已过期, never as "this account has no favorites".
 */
export function requireData(data: unknown, label: string): unknown {
  if (data === null || data === undefined) {
    throw new BilibiliError(
      "unauthorized",
      label + ": data is null, the session is missing or expired",
    );
  }
  return data;
}

/** Narrow unknown to a record or fail with the payload class. */
export function requireRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new BilibiliError("payload", label + ": expected an object");
  }
  return value;
}
