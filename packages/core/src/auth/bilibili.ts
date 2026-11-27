import type { HttpClient } from "../parsers/types";
import { isRecord, readNumber, readString } from "../parsers/json";
import {
  BILIBILI_PASSPORT_BASE,
  BILIBILI_API_BASE,
  BILIBILI_REFERER,
  BilibiliError,
  buildBilibiliCookie,
  credentialsFromPoll,
  getBilibiliJson,
  readEnvelope,
  requireData,
  requireRecord,
} from "../bilibili";
import type { BilibiliCredentials } from "../bilibili";

/**
 * Bilibili QR login (ARCHITECTURE §4.2, IMPORT-BILIBILI §1). Read-only: the chain
 * never calls a write endpoint, and `bili_jct` is kept only because it is part of
 * the cookie the platform hands back.
 *
 * The QR lifetime is the platform's 180 s. The app owns the polling timer; core
 * exposes one request per call so the UI can render a countdown and a retry.
 */

/** The platform expires the QR after 180 s (IMPORT-BILIBILI §1). */
export const BILIBILI_QR_TTL_MS = 180_000;

/** Poll cadence: one request every 2 s. Slow on purpose (20 req / 20 min budget). */
export const BILIBILI_QR_POLL_INTERVAL_MS = 2_000;

export interface BilibiliQrTicket {
  /** Opaque session key; treated as a secret and never logged. */
  readonly qrcodeKey: string;
  /** Content to encode in the QR image (a passport URL with the key inside). */
  readonly url: string;
  /** Date.now() when the platform issued it, for the 180 s countdown. */
  readonly issuedAt: number;
}

/** The four states the login screen renders. */
export type BilibiliQrPhase = "waiting" | "scanned" | "confirmed" | "expired";

export type BilibiliQrPollResult =
  | { readonly phase: "waiting" }
  | { readonly phase: "scanned" }
  | { readonly phase: "expired" }
  | { readonly phase: "confirmed"; readonly credentials: BilibiliCredentials };

export interface BilibiliAccountProfile {
  readonly isLogin: boolean;
  /** Account mid as a string (it is a number in the payload). */
  readonly mid: string | null;
  readonly name: string | null;
}

/** Platform poll codes (passport qrcode/poll). Unknown codes are a contract break. */
const QR_CODE_SUCCESS = 0;
const QR_CODE_WAITING = 86101;
const QR_CODE_SCANNED = 86090;
const QR_CODE_EXPIRED = 86038;

/** Pure mapping so the state machine is unit-testable without HTTP. */
export function bilibiliQrPhaseForCode(code: number): BilibiliQrPhase | null {
  switch (code) {
    case QR_CODE_SUCCESS:
      return "confirmed";
    case QR_CODE_WAITING:
      return "waiting";
    case QR_CODE_SCANNED:
      return "scanned";
    case QR_CODE_EXPIRED:
      return "expired";
    default:
      return null;
  }
}

export interface BilibiliAuthOptions {
  /** Injected clock, so the 180 s countdown is testable. */
  readonly now?: () => number;
}

/** One QR ticket for the login screen. A new ticket replaces an expired one. */
export async function generateBilibiliQrLogin(
  http: HttpClient,
  options: BilibiliAuthOptions = {},
): Promise<BilibiliQrTicket> {
  const response = await getBilibiliJson(
    http,
    BILIBILI_PASSPORT_BASE + "/x/passport-login/web/qrcode/generate",
    "Bilibili QR login",
    { headers: { Accept: "application/json", Referer: BILIBILI_REFERER } },
  );
  const envelope = readEnvelope(response.body, "Bilibili QR login");
  const data = requireRecord(requireData(envelope.data, "Bilibili QR login"), "Bilibili QR login");
  const qrcodeKey = readString(data, "qrcode_key");
  const url = readString(data, "url");
  if (qrcodeKey === null || url === null) {
    throw new BilibiliError("payload", "Bilibili QR login: payload has no qrcode_key/url");
  }
  const now = options.now ?? Date.now;
  return { qrcodeKey, url, issuedAt: now() };
}

/**
 * Poll once. Confirmed credentials come from Set-Cookie when the platform exposes
 * them and from the poll URL otherwise; failing to parse them is a payload error,
 * not a silent "logged in".
 */
export async function pollBilibiliQrLogin(
  http: HttpClient,
  ticket: BilibiliQrTicket,
): Promise<BilibiliQrPollResult> {
  const response = await getBilibiliJson(
    http,
    BILIBILI_PASSPORT_BASE +
      "/x/passport-login/web/qrcode/poll?qrcode_key=" +
      encodeURIComponent(ticket.qrcodeKey),
    "Bilibili QR poll",
    { headers: { Accept: "application/json", Referer: BILIBILI_REFERER } },
  );
  const envelope = readEnvelope(response.body, "Bilibili QR poll");
  const data = requireRecord(requireData(envelope.data, "Bilibili QR poll"), "Bilibili QR poll");
  const code = readNumber(data, "code");
  if (code === null) {
    throw new BilibiliError("payload", "Bilibili QR poll: payload has no numeric code");
  }

  const phase = bilibiliQrPhaseForCode(code);
  if (phase === null) {
    throw new BilibiliError("payload", "Bilibili QR poll: unknown state code " + code, {
      apiCode: code,
    });
  }
  if (phase !== "confirmed") {
    return { phase };
  }

  const loginUrl = readString(data, "url");
  const credentials = credentialsFromPoll(response.headers, loginUrl);
  if (credentials === null) {
    throw new BilibiliError(
      "payload",
      "Bilibili QR poll: confirmed without a complete credential set",
    );
  }
  return { phase: "confirmed", credentials };
}

/** True once the platform clock has passed the 180 s window. */
export function isBilibiliQrExpired(ticket: BilibiliQrTicket, now: number = Date.now()): boolean {
  return now - ticket.issuedAt >= BILIBILI_QR_TTL_MS;
}

/**
 * `nav` is the only authority on whether the stored session is still alive
 * (IMPORT-BILIBILI §1). It also supplies the nickname and mid the account row and
 * the folder list need.
 */
export async function verifyBilibiliLogin(
  http: HttpClient,
  credentials: BilibiliCredentials,
): Promise<BilibiliAccountProfile> {
  const response = await getBilibiliJson(
    http,
    BILIBILI_API_BASE + "/x/web-interface/nav",
    "Bilibili nav",
    {
      headers: {
        Accept: "application/json",
        Referer: BILIBILI_REFERER,
        Cookie: buildBilibiliCookie(credentials),
      },
    },
  );

  if (!isRecord(response.body)) {
    throw new BilibiliError("payload", "Bilibili nav: response was not a JSON object");
  }
  const code = readNumber(response.body, "code");
  if (code === null) {
    throw new BilibiliError("payload", "Bilibili nav: response has no numeric code");
  }
  // nav reports "not logged in" as -101 with data still present.
  if (code === -101) {
    return { isLogin: false, mid: null, name: null };
  }
  const envelope = readEnvelope(response.body, "Bilibili nav");
  const data = requireRecord(requireData(envelope.data, "Bilibili nav"), "Bilibili nav");
  const isLogin = data.isLogin === true;
  if (!isLogin) {
    return { isLogin: false, mid: null, name: null };
  }
  const mid = readNumber(data, "mid");
  return {
    isLogin: true,
    mid: mid === null ? credentials.dedeUserId : String(mid),
    name: readString(data, "uname"),
  };
}
