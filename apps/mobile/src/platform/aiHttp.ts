import {
  AiTransportError,
  type AiHttpClient,
  type AiHttpRequestInit,
  type AiHttpResponse,
} from "@collector/core";

/**
 * React Native fetch adapter for core's AiHttpClient (POST + timeout).
 *
 * Lives in src/platform because it is the only place a provider request turns
 * into a real socket (ARCHITECTURE §10). It never logs the request: the
 * Authorization header carries the API key.
 */
const DEFAULT_TIMEOUT_MS = 30_000;
const USER_AGENT = "CollectorApp/1.0 (Android)";

export function createAiHttpClient(fetchImpl: typeof fetch = fetch): AiHttpClient {
  return {
    async post(url: string, init: AiHttpRequestInit = {}): Promise<AiHttpResponse> {
      const controller = new AbortController();
      const timeoutMs = Math.max(1_000, init.timeoutMs ?? DEFAULT_TIMEOUT_MS);
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);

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
          method: "POST",
          headers: {
            "User-Agent": USER_AGENT,
            ...(init.headers ?? {}),
          },
          body: init.body,
          signal: controller.signal,
        });

        let textPromise: Promise<string> | null = null;
        const readText = (): Promise<string> => {
          if (textPromise === null) {
            textPromise = response.text();
          }
          return textPromise;
        };

        return {
          status: response.status,
          headers: {},
          text: readText,
          json: async <T = unknown>(): Promise<T> => JSON.parse(await readText()) as T,
        };
      } catch (cause) {
        if (timedOut) {
          throw new AiTransportError("timeout", "AI request timed out after " + timeoutMs + " ms");
        }
        if (external?.aborted === true) {
          throw new AiTransportError("aborted", "AI request was aborted");
        }
        throw new AiTransportError("transport", "AI request failed: " + describe(cause));
      } finally {
        clearTimeout(timer);
        external?.removeEventListener("abort", forwardAbort);
      }
    },
  };
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/** One shared transport for every provider call. */
export const aiHttpClient: AiHttpClient = createAiHttpClient();
