import type { SummarizeOutput } from "./provider";

/** Validation outcome; `value` is null when `ok` is false. */
export interface ValidationResult<T> {
  readonly ok: boolean;
  readonly value: T | null;
  readonly errors: readonly string[];
}

/**
 * Parse and validate the model JSON (ARCHITECTURE §9.3-1..4):
 * JSON failure -> one retry -> fail without writing a dirty summary;
 * category normalized to the controlled vocabulary, unknown -> fallback;
 * tags filtered to the vocabulary; summary truncated / empty rejected.
 *
 * @throws Error always, until stage 6 implements it.
 */
export function validateSummarizeOutput(_raw: unknown): ValidationResult<SummarizeOutput> {
  throw new Error("not implemented");
}

/**
 * Validate a summary string: empty is a failure, over-long is truncated to
 * SUMMARY_MAX_LENGTH.
 *
 * @throws Error always, until stage 6 implements it.
 */
export function validateSummaryText(_summary: string): ValidationResult<string> {
  throw new Error("not implemented");
}
