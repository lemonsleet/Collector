import type { AiHttpClient, AiHttpResponse } from "./http";
import { AiError, aiErrorFromStatus, toAiError, toAiFailureKind } from "./errors";
import { buildSummarizePrompt, type PromptMessages } from "./prompt";
import type { AiProvider, SummarizeInput, SummarizeOutput, TestResult } from "./provider";
import { validateModelOutput } from "./validate";

/**
 * DeepSeek chat-completions provider (ARCHITECTURE §2.3 / §9.3).
 *
 * - transport is injected: core never calls fetch (ARCHITECTURE §10)
 * - request_format json_object + a JSON-only system prompt (M0: 12/12 valid JSON)
 * - 30 s budget, exactly one retry for retryable failures (M0 §8.3)
 * - validation happens here but the rules live in validate.ts; a dirty summary
 *   throws instead of being returned for persisting
 */

export const DEEPSEEK_DEFAULT_BASE_URL = "https://api.deepseek.com";
export const DEEPSEEK_DEFAULT_MODEL = "deepseek-chat";
/** ARCHITECTURE §9.3: one request may take 30 s. */
export const AI_REQUEST_TIMEOUT_MS = 30_000;
/** One retry after the first failure, for retryable kinds only. */
export const AI_MAX_ATTEMPTS = 2;
/** M0 §8.1 samples stay well under this; the cap only stops a runaway reply. */
const SUMMARY_MAX_TOKENS = 400;
/** Connection test needs one token of agreement, not an answer. */
const TEST_MAX_TOKENS = 16;
const DEFAULT_RETRY_DELAY_MS = 800;

const TEST_PROMPT: PromptMessages = {
  system: "你是连接测试助手，只输出 JSON。",
  user: '输出 {"ok": true}',
};

export interface DeepSeekProviderOptions {
  readonly apiKey: string;
  readonly http: AiHttpClient;
  /** Defaults to https://api.deepseek.com; a "/v1" suffix is allowed. */
  readonly baseUrl?: string;
  /** Defaults to deepseek-chat. */
  readonly model?: string;
  /** Per-request budget; defaults to AI_REQUEST_TIMEOUT_MS. */
  readonly timeoutMs?: number;
  /** Pause before the single retry; 0 in tests. */
  readonly retryDelayMs?: number;
}

/** summarize() plus the out-of-vocabulary tags the caller must queue. */
export interface DetailedSummarizeResult {
  readonly output: SummarizeOutput;
  readonly rejectedTags: readonly string[];
}

export class DeepSeekProvider implements AiProvider {
  readonly id = "deepseek" as const;

  private readonly apiKey: string;
  private readonly http: AiHttpClient;
  private readonly endpoint: string;
  private readonly modelName: string;
  private readonly timeoutMs: number;
  private readonly retryDelayMs: number;

  constructor(options: DeepSeekProviderOptions) {
    const apiKey = options.apiKey.trim();
    if (apiKey.length === 0) {
      throw new AiError("unavailable", "DeepSeekProvider: api key is empty");
    }
    this.apiKey = apiKey;
    this.http = options.http;
    const baseUrl = (options.baseUrl ?? DEEPSEEK_DEFAULT_BASE_URL).trim().replace(/\/+$/, "");
    this.endpoint = baseUrl + "/chat/completions";
    this.modelName = options.model?.trim() || DEEPSEEK_DEFAULT_MODEL;
    this.timeoutMs = options.timeoutMs ?? AI_REQUEST_TIMEOUT_MS;
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  }

  /**
   * Four public outcomes (ARCHITECTURE §9.3): unauthorized / payment_required /
   * rate_limited / network. A 5xx or a malformed reply is reported as "network"
   * with its own message, because the four classes are the product contract.
   *
   * Retries once on a transport failure only: a 401/402/429 answer is a result,
   * not a blip, and the caller must see it immediately.
   */
  async testConnection(): Promise<TestResult> {
    for (let attempt = 0; attempt < AI_MAX_ATTEMPTS; attempt += 1) {
      try {
        await this.postChat(TEST_PROMPT, TEST_MAX_TOKENS, undefined);
        return { ok: true, failure: null, message: null };
      } catch (cause) {
        const error = toAiError(cause);
        if (attempt === 0 && error.kind === "network" && error.retryable) {
          await this.waitBeforeRetry();
          continue;
        }
        return { ok: false, failure: toAiFailureKind(error.kind), message: error.message };
      }
    }
    return { ok: false, failure: "network", message: "AI request failed" };
  }

  async summarize(input: SummarizeInput, signal?: AbortSignal): Promise<SummarizeOutput> {
    const detailed = await this.summarizeDetailed(input, signal);
    return detailed.output;
  }

  /**
   * Same call as summarize(), but returns the tags that fell outside the
   * controlled vocabulary so the caller can queue them (ARCHITECTURE §9.3-3).
   */
  async summarizeDetailed(
    input: SummarizeInput,
    signal?: AbortSignal,
  ): Promise<DetailedSummarizeResult> {
    const messages = buildSummarizePrompt(input);
    let lastError: AiError | null = null;

    for (let attempt = 0; attempt < AI_MAX_ATTEMPTS; attempt += 1) {
      if (attempt > 0) {
        await this.waitBeforeRetry();
      }
      if (isAborted(signal)) {
        throw new AiError("network", "AI request aborted", { retryable: false });
      }
      try {
        const content = await this.postChat(messages, SUMMARY_MAX_TOKENS, signal);
        const validation = validateModelOutput(parseJsonContent(content));
        if (!validation.ok || validation.value === null) {
          lastError = new AiError(
            "invalid_output",
            "AI output failed validation: " + validation.errors.join("; "),
          );
          continue;
        }
        return { output: validation.value, rejectedTags: validation.rejectedTags };
      } catch (cause) {
        const error = toAiError(cause);
        lastError = error;
        if (!error.retryable || isAborted(signal)) {
          throw error;
        }
      }
    }

    throw lastError ?? new AiError("invalid_output", "AI output failed validation");
  }

  /** One chat completion; throws AiError for every non-2xx status. */
  private async postChat(
    messages: PromptMessages,
    maxTokens: number,
    signal: AbortSignal | undefined,
  ): Promise<string> {
    const payload = {
      model: this.modelName,
      messages: [
        { role: "system", content: messages.system },
        { role: "user", content: messages.user },
      ],
      temperature: 0.3,
      max_tokens: maxTokens,
      response_format: { type: "json_object" },
      stream: false,
    };

    const response: AiHttpResponse = await this.http.post(this.endpoint, {
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: "Bearer " + this.apiKey,
      },
      body: JSON.stringify(payload),
      timeoutMs: this.timeoutMs,
      signal,
    });

    if (response.status < 200 || response.status >= 300) {
      throw aiErrorFromStatus(response.status);
    }
    return response.text();
  }

  private async waitBeforeRetry(): Promise<void> {
    if (this.retryDelayMs <= 0) {
      return;
    }
    await new Promise<void>((resolve) => {
      setTimeout(resolve, this.retryDelayMs);
    });
  }
}

/** Read through a function so control-flow narrowing cannot leak across await. */
function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

/** Pull choices[0].message.content out of a chat-completions envelope. */
function readAssistantContent(body: unknown): string {
  if (body === null || typeof body !== "object") {
    throw new AiError("invalid_output", "AI response is not a JSON object");
  }
  const choices = (body as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    throw new AiError("invalid_output", "AI response has no choices");
  }
  const first: unknown = choices[0];
  if (first === null || typeof first !== "object") {
    throw new AiError("invalid_output", "AI response choice is malformed");
  }
  const message = (first as { message?: unknown }).message;
  if (message === null || typeof message !== "object") {
    throw new AiError("invalid_output", "AI response message is malformed");
  }
  const content = (message as { content?: unknown }).content;
  if (typeof content !== "string" || content.trim().length === 0) {
    throw new AiError("invalid_output", "AI response content is empty");
  }
  return content;
}

/** Envelope -> JSON object; one fence/prose-tolerant attempt, never silently ok. */
function parseJsonContent(rawBody: string): unknown {
  let envelope: unknown;
  try {
    envelope = JSON.parse(rawBody);
  } catch {
    throw new AiError("invalid_output", "AI response body is not JSON");
  }
  const content = readAssistantContent(envelope);
  const text = stripCodeFence(content);
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        // fall through to the shared error below
      }
    }
    throw new AiError("invalid_output", "AI response content is not valid JSON");
  }
}

function stripCodeFence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith("```")) {
    return trimmed;
  }
  return trimmed
    .replace(/^```[a-zA-Z]*\s*/, "")
    .replace(/\s*```$/, "")
    .trim();
}
