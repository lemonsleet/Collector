import {
  ParseError,
  type HttpClient,
  type HttpRequestInit,
  type HttpResponse,
  type ShortLinkHttpClient,
} from "@collector/core";

/** Parsers never touch fetch directly (ARCHITECTURE 10); this is the only transport. */
const DEFAULT_TIMEOUT_MS = 15_000;
const USER_AGENT = "CollectorApp/1.0 (Android)";

function readHeaders(response: Response): Readonly<Record<string, string>> {
  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  return headers;
}

/**
 * React Native fetch adapter for core's HttpClient.
 *
 * - one timeout per request (parsers retry at a higher level, not here)
 * - a stable User-Agent so platforms do not see the bare RN default
 * - response.url is forwarded: it is how canonicalizeUrl learns the final
 *   short-link target on a transport that follows redirects (RN does)
 */
export function createHttpClient(fetchImpl: typeof fetch = fetch): HttpClient {
  return {
    async get(url: string, init: HttpRequestInit = {}): Promise<HttpResponse> {
      const controller = new AbortController();
      const timeoutMs = Math.max(1_000, init.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const external = init.signal;
      const forwardAbort = (): void => controller.abort();
      if (external !== undefined) {
        if (external.aborted) {
          controller.abort();
        } else {
          external.addEventListener("abort", forwardAbort);
        }
      }

      try {
        const response = await fetchImpl(url, {
          method: "GET",
          headers: {
            "User-Agent": USER_AGENT,
            ...(init.headers ?? {}),
          },
          signal: controller.signal,
        });

        let textPromise: Promise<string> | null = null;
        const readText = (): Promise<string> => {
          if (textPromise === null) {
            textPromise = response.text();
          }
          return textPromise;
        };
        const finalUrl = response.url.length > 0 ? response.url : undefined;

        return {
          status: response.status,
          headers: readHeaders(response),
          url: finalUrl,
          text: readText,
          json: async <T = unknown>(): Promise<T> => JSON.parse(await readText()) as T,
        };
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        if (controller.signal.aborted) {
          throw new ParseError("network", "Request timed out: " + url, null);
        }
        throw new ParseError("network", "Request failed: " + url + " (" + detail + ")", null);
      } finally {
        clearTimeout(timer);
        external?.removeEventListener("abort", forwardAbort);
      }
    },
  };
}

export const appHttpClient: HttpClient = createHttpClient();

/**
 * Short-link expansion sits on the critical path before insert. A dedicated
 * 3 s budget keeps an offline b23.tv share from holding the sheet open for the
 * full 15 s request timeout; failure falls back to the short URL inside
 * canonicalizeUrl, and enrich retries the expansion in the background.
 */
export const shortLinkHttpClient: ShortLinkHttpClient = {
  get: (url: string) => appHttpClient.get(url, { timeoutMs: 3_000 }),
};
