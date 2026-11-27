import type { HttpClient, HttpRequestInit, HttpResponse } from "../parsers/types";
import { ParseError } from "../parsers/types";

/** One scripted HTTP response; only the fields the parser reads are required. */
export interface FakeResponseSpec {
  readonly status?: number;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;
  /** Final URL after redirects, mirroring HttpResponse.url. */
  readonly url?: string;
}

export type FakeResponder = (
  url: string,
  init?: HttpRequestInit,
) => FakeResponseSpec | Promise<FakeResponseSpec>;

export interface FakeHttpClient extends HttpClient {
  /** Every URL requested, in order -- used to assert "no network" claims. */
  readonly calls: string[];
}

/**
 * Test-only HttpClient. Not exported from parsers/index.ts and never used by
 * production code; it lives under src/ so it is typechecked with the rest of core.
 */
export function createFakeHttp(responder: FakeResponder): FakeHttpClient {
  const calls: string[] = [];
  return {
    calls,
    async get(url: string, init?: HttpRequestInit): Promise<HttpResponse> {
      calls.push(url);
      const spec = await responder(url, init);
      const body = spec.body ?? "";
      return {
        status: spec.status ?? 200,
        headers: spec.headers ?? {},
        url: spec.url,
        text: async (): Promise<string> => body,
        json: async <T = unknown>(): Promise<T> => JSON.parse(body) as T,
      };
    },
  };
}

/** Build a parser context around a fake transport. */
export function fakeContext(http: HttpClient): { http: HttpClient; now: () => number } {
  return { http, now: () => 1732600000000 };
}

/**
 * Await a parser call expected to throw, and return the ParseError.
 * Fails loudly when the call resolves or throws something else.
 */
export async function captureParseError(promise: Promise<unknown>): Promise<ParseError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ParseError) {
      return error;
    }
    throw error;
  }
  throw new Error("expected ParseError, but the parser resolved");
}
