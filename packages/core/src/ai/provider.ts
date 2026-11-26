import type { CategoryL1 } from "../entities";

/** Input handed to a provider (ARCHITECTURE §9.3). */
export interface SummarizeInput {
  readonly platform: string;
  readonly title: string | null;
  readonly authorName: string | null;
  readonly durationSec: number | null;
  readonly bodyText: string | null;
}

/** Provider output, already normalized by local validation before persisting. */
export interface SummarizeOutput {
  readonly summary: string;
  readonly categoryL1: CategoryL1;
  readonly tags: string[];
}

/** Failure taxonomy for testConnection (401 / 402 / 429 / network). */
export type AiFailureKind = "unauthorized" | "payment_required" | "rate_limited" | "network";

export interface TestResult {
  readonly ok: boolean;
  readonly failure: AiFailureKind | null;
  readonly message: string | null;
}

/**
 * Pluggable AI provider (ARCHITECTURE §9.3). Validation happens after the provider
 * and before persisting, never inside the provider.
 */
export interface AiProvider {
  readonly id: "deepseek" | "openai-compatible";
  testConnection(): Promise<TestResult>;
  summarize(input: SummarizeInput, signal?: AbortSignal): Promise<SummarizeOutput>;
}
