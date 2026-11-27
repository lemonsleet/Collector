import type { HttpClient, HttpRequestInit } from "../parsers/types";
import { BilibiliError } from "./errors";

/** Bilibili API hosts. Passport serves the QR login, api the read-only fav chain. */
export const BILIBILI_PASSPORT_BASE = "https://passport.bilibili.com";
export const BILIBILI_API_BASE = "https://api.bilibili.com";

/** Read-only product: these are the only two headers the chain ever needs. */
export const BILIBILI_REFERER = "https://www.bilibili.com/";

export interface BilibiliJsonResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: unknown;
}

/**
 * One GET returning JSON, with the two failure classes the whole chain shares:
 * HTTP 412/429 is "slow down", everything else non-2xx is "http".
 *
 * `label` is an endpoint name ("Bilibili favorite list"), never a URL: request
 * URLs carry qrcode_key / media ids and an error object must stay log-safe.
 */
export async function getBilibiliJson(
  http: HttpClient,
  url: string,
  label: string,
  init: HttpRequestInit = {},
): Promise<BilibiliJsonResponse> {
  let response;
  try {
    response = await http.get(url, init);
  } catch {
    // The transport error message embeds the URL (parsers/http.ts), so it is
    // dropped rather than wrapped: that URL may hold the QR session key.
    throw new BilibiliError("network", label + ": network request failed");
  }

  if (response.status === 412 || response.status === 429) {
    throw new BilibiliError(
      "rate_limited",
      label + ": platform rate limited (HTTP " + response.status + ")",
      {
        httpStatus: response.status,
      },
    );
  }
  if (response.status < 200 || response.status >= 300) {
    throw new BilibiliError("http", label + ": request failed (HTTP " + response.status + ")", {
      httpStatus: response.status,
    });
  }

  let body: unknown;
  try {
    body = await response.json<unknown>();
  } catch {
    throw new BilibiliError("payload", label + ": response was not JSON", {
      httpStatus: response.status,
    });
  }

  return { status: response.status, headers: response.headers, body };
}
