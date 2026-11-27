import {
  AiTransportError,
  type AiHttpClient,
  type AiHttpRequestInit,
  type AiHttpResponse,
  type AiTransportFailure,
} from "../ai/http";

/** One scripted AI response; only the fields the provider reads are required. */
export interface FakeAiResponseSpec {
  readonly status?: number;
  readonly body?: string;
  /** Throw a transport failure instead of answering (timeout / aborted / transport). */
  readonly transportFailure?: AiTransportFailure;
}

export type FakeAiResponder = (
  url: string,
  init?: AiHttpRequestInit,
) => FakeAiResponseSpec | Promise<FakeAiResponseSpec>;

export interface FakeAiCall {
  readonly url: string;
  /** Serialized request body; tests assert on the prompt from here. */
  readonly body: string | null;
  /** Request headers as handed to the transport (lower-case keys are not enforced). */
  readonly headers: Readonly<Record<string, string>>;
}

export interface FakeAiHttpClient extends AiHttpClient {
  readonly calls: readonly FakeAiCall[];
}

/**
 * Test-only AiHttpClient. Never exported from ai/index.ts and never used by
 * production code; lives under src/ so it is typechecked with the rest of core.
 */
export function createFakeAiHttp(responder: FakeAiResponder): FakeAiHttpClient {
  const calls: FakeAiCall[] = [];
  return {
    calls,
    async post(url: string, init?: AiHttpRequestInit): Promise<AiHttpResponse> {
      calls.push({ url, body: init?.body ?? null, headers: init?.headers ?? {} });
      const spec = await responder(url, init);
      if (spec.transportFailure !== undefined) {
        throw new AiTransportError(
          spec.transportFailure,
          "AI transport " + spec.transportFailure + ": " + url,
        );
      }
      const body = spec.body ?? "";
      return {
        status: spec.status ?? 200,
        headers: {},
        text: async (): Promise<string> => body,
        json: async <T = unknown>(): Promise<T> => JSON.parse(body) as T,
      };
    },
  };
}

/** A 200 chat-completions envelope whose assistant content is `content`. */
export function completionBody(content: string): FakeAiResponseSpec {
  return {
    status: 200,
    body: JSON.stringify({
      id: "fake-completion",
      choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
      usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
    }),
  };
}

/** Same envelope, with `value` serialized as the assistant content. */
export function completionJson(value: unknown): FakeAiResponseSpec {
  return completionBody(JSON.stringify(value));
}

/** Parsed request body of one recorded call. */
export function readRequestBody(call: FakeAiCall): Record<string, unknown> {
  const parsed: unknown = JSON.parse(call.body ?? "{}");
  return parsed !== null && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
}
