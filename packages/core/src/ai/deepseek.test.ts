import { describe, expect, it } from "vitest";

import {
  completionBody,
  completionJson,
  createFakeAiHttp,
  readRequestBody,
  type FakeAiHttpClient,
} from "../testing/fakeAiHttp";
import {
  AI_MAX_ATTEMPTS,
  AI_REQUEST_TIMEOUT_MS,
  DEEPSEEK_DEFAULT_MODEL,
  DeepSeekProvider,
} from "./deepseek";
import { AiError } from "./errors";
import type { SummarizeInput } from "./provider";
import { SUMMARY_MAX_LENGTH } from "./vocabulary";

const KEY = "sk-unit-test-key";

const INPUT: SummarizeInput = {
  platform: "bilibili",
  title: "用 SQLite 做全文搜索",
  authorName: "某个 UP 主",
  durationSec: 95,
  bodyText: "这条视频讲 FTS5 的 trigram 分词，以及为什么两字词要走 LIKE。".repeat(3),
};

function provider(http: FakeAiHttpClient, overrides: { apiKey?: string } = {}): DeepSeekProvider {
  return new DeepSeekProvider({
    apiKey: overrides.apiKey ?? KEY,
    http,
    retryDelayMs: 0,
  });
}

const GOOD_REPLY = {
  summary: "讲了 FTS5 trigram 分词与两字词走 LIKE 的原因。",
  category: "技术",
  tags: ["sqlite", "教程"],
};

/** Normalize a thrown value into an AiError; fails loudly on anything else. */
async function captureAiError(promise: Promise<unknown>): Promise<AiError> {
  try {
    await promise;
  } catch (cause) {
    if (cause instanceof AiError) {
      return cause;
    }
    throw cause;
  }
  throw new Error("expected AiError, but the call resolved");
}

describe("DeepSeekProvider.summarize", () => {
  it("returns the validated summary, category and tags", async () => {
    const http = createFakeAiHttp(() => completionJson(GOOD_REPLY));
    const result = await provider(http).summarize(INPUT);
    expect(result).toEqual({
      summary: GOOD_REPLY.summary,
      categoryL1: "技术",
      tags: ["sqlite", "教程"],
    });
    expect(http.calls).toHaveLength(1);
  });

  it("posts to chat/completions with json_object and the key as a bearer token", async () => {
    const http = createFakeAiHttp(() => completionJson(GOOD_REPLY));
    await provider(http).summarize(INPUT);
    const call = http.calls[0];
    expect(call?.url).toBe("https://api.deepseek.com/chat/completions");
    expect(call?.headers.Authorization).toBe("Bearer " + KEY);
    const body = readRequestBody(call!);
    expect(body.model).toBe(DEEPSEEK_DEFAULT_MODEL);
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.stream).toBe(false);
    expect(call?.headers["Content-Type"]).toBe("application/json");
  });

  it("sends a 30 s request budget", async () => {
    let timeoutMs: number | undefined;
    const http = createFakeAiHttp((_url, init) => {
      timeoutMs = init?.timeoutMs;
      return completionJson(GOOD_REPLY);
    });
    await provider(http).summarize(INPUT);
    expect(timeoutMs).toBe(AI_REQUEST_TIMEOUT_MS);
    expect(AI_REQUEST_TIMEOUT_MS).toBe(30_000);
  });

  it("accepts a model reply wrapped in a code fence", async () => {
    const http = createFakeAiHttp(() =>
      completionBody("```json\n" + JSON.stringify(GOOD_REPLY) + "\n```"),
    );
    const result = await provider(http).summarize(INPUT);
    expect(result.summary).toBe(GOOD_REPLY.summary);
  });

  it("accepts prose around the JSON object", async () => {
    const http = createFakeAiHttp(() =>
      completionBody("这是结果：\n" + JSON.stringify(GOOD_REPLY) + "\n希望有用"),
    );
    const result = await provider(http).summarize(INPUT);
    expect(result.tags).toEqual(["sqlite", "教程"]);
  });

  it("maps an out-of-vocabulary category to 待定", async () => {
    const http = createFakeAiHttp(() => completionJson({ ...GOOD_REPLY, category: "玄学" }));
    const result = await provider(http).summarize(INPUT);
    expect(result.categoryL1).toBe("待定");
  });

  it("keeps in-vocabulary tags and returns the rest as rejected", async () => {
    const http = createFakeAiHttp(() =>
      completionJson({ ...GOOD_REPLY, tags: ["sqlite", "数码", "影视"] }),
    );
    const detailed = await provider(http).summarizeDetailed(INPUT);
    expect(detailed.output.tags).toEqual(["sqlite", "电影"]);
    expect(detailed.rejectedTags).toEqual(["数码"]);
  });

  it("fails on 401 without retrying", async () => {
    const http = createFakeAiHttp(() => ({ status: 401, body: "{}" }));
    const error = await captureAiError(provider(http).summarize(INPUT));
    expect(error.kind).toBe("unauthorized");
    expect(error.httpStatus).toBe(401);
    expect(http.calls).toHaveLength(1);
    expect(error.message).not.toContain(KEY);
  });

  it("fails on 402 without retrying", async () => {
    const http = createFakeAiHttp(() => ({ status: 402, body: "{}" }));
    const error = await captureAiError(provider(http).summarize(INPUT));
    expect(error.kind).toBe("payment_required");
    expect(http.calls).toHaveLength(1);
    expect(error.message).not.toContain(KEY);
  });

  it("retries a 429 exactly once, then reports rate_limited", async () => {
    const http = createFakeAiHttp(() => ({ status: 429, body: "{}" }));
    const error = await captureAiError(provider(http).summarize(INPUT));
    expect(error.kind).toBe("rate_limited");
    expect(http.calls).toHaveLength(AI_MAX_ATTEMPTS);
  });

  it("retries a 5xx once and surfaces the server failure", async () => {
    const http = createFakeAiHttp(() => ({ status: 503, body: "" }));
    const error = await captureAiError(provider(http).summarize(INPUT));
    expect(error.kind).toBe("server");
    expect(http.calls).toHaveLength(AI_MAX_ATTEMPTS);
  });

  it("retries bad JSON once, then throws invalid_output", async () => {
    const http = createFakeAiHttp(() => completionBody("这不是 JSON"));
    const error = await captureAiError(provider(http).summarize(INPUT));
    expect(error.kind).toBe("invalid_output");
    expect(http.calls).toHaveLength(AI_MAX_ATTEMPTS);
  });

  it("recovers when the retry returns a valid reply", async () => {
    let calls = 0;
    const http = createFakeAiHttp(() => {
      calls += 1;
      return calls === 1 ? completionBody("{ broken") : completionJson(GOOD_REPLY);
    });
    const result = await provider(http).summarize(INPUT);
    expect(result.summary).toBe(GOOD_REPLY.summary);
    expect(http.calls).toHaveLength(2);
  });

  it("rejects a 2xx whose body is not JSON at all", async () => {
    const http = createFakeAiHttp(() => ({ status: 200, body: "<html>oops</html>" }));
    const error = await captureAiError(provider(http).summarize(INPUT));
    expect(error.kind).toBe("invalid_output");
  });

  it("rejects a completion envelope without choices", async () => {
    const http = createFakeAiHttp(() => ({ status: 200, body: JSON.stringify({ choices: [] }) }));
    const error = await captureAiError(provider(http).summarize(INPUT));
    expect(error.kind).toBe("invalid_output");
  });

  it("fails an empty summary instead of writing it", async () => {
    const http = createFakeAiHttp(() => completionJson({ ...GOOD_REPLY, summary: "   " }));
    const error = await captureAiError(provider(http).summarize(INPUT));
    expect(error.kind).toBe("invalid_output");
    expect(http.calls).toHaveLength(AI_MAX_ATTEMPTS);
  });

  it("truncates an over-long summary to 120 characters", async () => {
    const long = "字".repeat(300);
    const http = createFakeAiHttp(() => completionJson({ ...GOOD_REPLY, summary: long }));
    const result = await provider(http).summarize(INPUT);
    expect(Array.from(result.summary).length).toBe(SUMMARY_MAX_LENGTH);
  });

  it("reports a transport timeout as network after one retry", async () => {
    const http = createFakeAiHttp(() => ({ transportFailure: "timeout" }));
    const error = await captureAiError(provider(http).summarize(INPUT));
    expect(error.kind).toBe("network");
    expect(http.calls).toHaveLength(AI_MAX_ATTEMPTS);
    expect(error.message).not.toContain(KEY);
  });

  it("does not retry once the caller aborted", async () => {
    const controller = new AbortController();
    const http = createFakeAiHttp(() => {
      controller.abort();
      return { transportFailure: "aborted" };
    });
    const error = await captureAiError(provider(http).summarize(INPUT, controller.signal));
    expect(error.kind).toBe("network");
    expect(error.retryable).toBe(false);
    expect(http.calls).toHaveLength(1);
  });

  it("refuses an empty key at construction time", () => {
    const http = createFakeAiHttp(() => completionJson(GOOD_REPLY));
    expect(() => new DeepSeekProvider({ apiKey: "  ", http })).toThrowError(AiError);
  });
});

describe("DeepSeekProvider.testConnection", () => {
  it("reports success on a 2xx", async () => {
    const http = createFakeAiHttp(() => completionJson({ ok: true }));
    const result = await provider(http).testConnection();
    expect(result).toEqual({ ok: true, failure: null, message: null });
    expect(http.calls).toHaveLength(1);
  });

  it("reports an invalid key (401)", async () => {
    const http = createFakeAiHttp(() => ({ status: 401, body: "{}" }));
    const result = await provider(http).testConnection();
    expect(result.ok).toBe(false);
    expect(result.failure).toBe("unauthorized");
    expect(http.calls).toHaveLength(1);
  });

  it("reports a missing balance (402)", async () => {
    const http = createFakeAiHttp(() => ({ status: 402, body: "{}" }));
    const result = await provider(http).testConnection();
    expect(result.failure).toBe("payment_required");
  });

  it("reports rate limiting (429) without retrying", async () => {
    const http = createFakeAiHttp(() => ({ status: 429, body: "{}" }));
    const result = await provider(http).testConnection();
    expect(result.failure).toBe("rate_limited");
    expect(http.calls).toHaveLength(1);
  });

  it("reports an unreachable network after one retry", async () => {
    const http = createFakeAiHttp(() => ({ transportFailure: "transport" }));
    const result = await provider(http).testConnection();
    expect(result.ok).toBe(false);
    expect(result.failure).toBe("network");
    expect(http.calls).toHaveLength(AI_MAX_ATTEMPTS);
    expect(result.message ?? "").not.toContain(KEY);
  });

  it("keeps its message free of the key on a server error", async () => {
    const http = createFakeAiHttp(() => ({ status: 500, body: "" }));
    const result = await provider(http).testConnection();
    expect(result.failure).toBe("network");
    expect(result.message ?? "").not.toContain(KEY);
  });
});
