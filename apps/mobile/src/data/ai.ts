import {
  AiError,
  DeepSeekProvider,
  decideSummarySource,
  toAiError,
  type CategoryL1,
  type DecidedSummarySource,
  type Item,
  type SummarizeInput,
  type TestResult,
} from "@collector/core";

import { aiHttpClient } from "../platform/aiHttp";
import {
  readApiKey,
  readModelName,
  readSendToProvider,
  SecureStorageError,
} from "../platform/secureStore";

/**
 * Bridge between the AI provider in core and this app's stored configuration.
 *
 * Nothing here writes to the database: enrich() owns persistence so the pipeline
 * stays in one place. `summarizeItem` answers "can we, did we, what came back".
 */
export type SummaryOutcome =
  | { readonly kind: "skipped"; readonly reason: "unsupported" | "not_configured" | "disabled" }
  | {
      readonly kind: "ok";
      readonly summary: string;
      readonly categoryL1: CategoryL1;
      readonly tags: readonly string[];
      /** Out-of-vocabulary tags: queued for confirmation, never shown as filters. */
      readonly rejectedTags: readonly string[];
      readonly source: DecidedSummarySource;
    }
  | { readonly kind: "failed"; readonly error: AiError };

/** Per-request budget for the user-initiated connection test (PRD §6.4 P7). */
export const TEST_CONNECTION_TIMEOUT_MS = 10_000;

export interface ProviderOverrides {
  readonly timeoutMs?: number;
  readonly retryDelayMs?: number;
}

/** Provider instance for a key the user just typed (P7 test connection). */
export function providerFor(
  apiKey: string,
  model?: string | null,
  overrides: ProviderOverrides = {},
): DeepSeekProvider {
  return new DeepSeekProvider({
    apiKey,
    http: aiHttpClient,
    model: model?.trim() || undefined,
    timeoutMs: overrides.timeoutMs,
    retryDelayMs: overrides.retryDelayMs,
  });
}

/**
 * The five outcomes P7 can show: the four product classes plus a timeout, which
 * the provider can only report through its message (the wire failure is the
 * same "network" class).
 */
export type TestFailureView =
  | "unauthorized"
  | "payment_required"
  | "rate_limited"
  | "timeout"
  | "network";

export function testFailureView(result: TestResult): TestFailureView | null {
  if (result.ok) {
    return null;
  }
  const message = result.message ?? "";
  if (result.failure === "network" && message.includes("timed out")) {
    return "timeout";
  }
  return result.failure ?? "network";
}

/** Material handed to the prompt (title / author / duration / description). */
export function promptInput(item: Item): SummarizeInput {
  return {
    platform: item.platform,
    title: item.title,
    authorName: item.authorName,
    durationSec: item.durationSec,
    bodyText: item.bodyText,
  };
}

/** Test the key already in secure storage, without exposing it to the UI. */
export async function testStoredConnection(
  timeoutMs: number = TEST_CONNECTION_TIMEOUT_MS,
): Promise<TestResult> {
  let apiKey: string | null;
  let model: string | null;
  try {
    apiKey = await readApiKey();
    model = await readModelName();
  } catch (cause) {
    return {
      ok: false,
      failure: "network",
      message: cause instanceof SecureStorageError ? cause.message : "secure storage read failed",
    };
  }
  if (apiKey === null) {
    return { ok: false, failure: "unauthorized", message: "no stored key" };
  }
  return providerFor(apiKey, model, { timeoutMs, retryDelayMs: 0 }).testConnection();
}

/**
 * Run one item through the provider when AI is configured and allowed.
 *
 * Images and notes are skipped (PRD §6.4 P4: no summary block for them), and so
 * is everything when the privacy switch is off. A configured-but-failing call
 * returns the AiError so enrich() can persist a retryable failure instead of a
 * half-written summary.
 */
export async function summarizeItem(item: Item): Promise<SummaryOutcome> {
  if (item.platform === "image" || item.platform === "note") {
    return { kind: "skipped", reason: "unsupported" };
  }

  let apiKey: string | null;
  let enabled: boolean;
  let model: string | null;
  try {
    apiKey = await readApiKey();
    enabled = await readSendToProvider();
    model = await readModelName();
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : "secure storage read failed";
    return { kind: "failed", error: new AiError("unavailable", detail) };
  }

  if (apiKey === null) {
    return { kind: "skipped", reason: "not_configured" };
  }
  if (!enabled) {
    return { kind: "skipped", reason: "disabled" };
  }

  const provider = providerFor(apiKey, model);
  try {
    const detailed = await provider.summarizeDetailed(promptInput(item));
    return {
      kind: "ok",
      summary: detailed.output.summary,
      categoryL1: detailed.output.categoryL1,
      tags: detailed.output.tags,
      rejectedTags: detailed.rejectedTags,
      // Trust tier comes from the material we sent, never from the model.
      source: decideSummarySource(item.bodyText),
    };
  } catch (cause) {
    return { kind: "failed", error: toAiError(cause) };
  }
}
