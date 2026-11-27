import { CATEGORY_L1_FALLBACK, type CategoryL1 } from "../entities";

import { canonicalKey, normalizeCategoryL1, splitTags } from "./normalize";
import type { SummarizeOutput } from "./provider";
import { SUMMARY_MAX_LENGTH } from "./vocabulary";

/** Validation outcome; `value` is null when `ok` is false. */
export interface ValidationResult<T> {
  readonly ok: boolean;
  readonly value: T | null;
  readonly errors: readonly string[];
}

/**
 * Validation outcome for a full model reply. `rejectedTags` are the
 * out-of-vocabulary tags: the caller queues them for confirmation
 * (ARCHITECTURE §9.3-3) and never shows them as filters.
 */
export interface SummaryValidationResult {
  readonly ok: boolean;
  readonly value: SummarizeOutput | null;
  readonly rejectedTags: readonly string[];
  readonly errors: readonly string[];
}

/**
 * Validate a summary string: empty is a failure, over-long is truncated to
 * SUMMARY_MAX_LENGTH (code points, so an emoji counts once).
 *
 * Runs of whitespace collapse to a single space: the model occasionally emits a
 * line break, and cards render the summary on a fixed number of lines.
 */
export function validateSummaryText(summary: string): ValidationResult<string> {
  const collapsed = summary.replace(/\s+/g, " ").trim();
  if (collapsed.length === 0) {
    return { ok: false, value: null, errors: ["summary is empty"] };
  }
  const chars = Array.from(collapsed);
  const value =
    chars.length <= SUMMARY_MAX_LENGTH ? collapsed : chars.slice(0, SUMMARY_MAX_LENGTH).join("");
  return { ok: true, value, errors: [] };
}

/**
 * Parse and validate the model JSON (ARCHITECTURE §9.3-1..4):
 * JSON failure -> one retry -> fail without writing a dirty summary;
 * category normalized to the controlled vocabulary, unknown -> fallback;
 * tags filtered to the vocabulary; summary truncated / empty rejected.
 *
 * `raw` is the already-parsed JSON value, never a string: parsing belongs to
 * the provider, which is the only place that knows the wire format.
 */
export function validateModelOutput(raw: unknown): SummaryValidationResult {
  const errors: string[] = [];
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      value: null,
      rejectedTags: [],
      errors: ["model output is not a JSON object"],
    };
  }

  const record = raw as Record<string, unknown>;
  const summaryRaw = typeof record.summary === "string" ? record.summary : null;
  const summary =
    summaryRaw === null
      ? { ok: false, value: null, errors: ["summary is missing or not a string"] }
      : validateSummaryText(summaryRaw);
  errors.push(...summary.errors);

  // "category" is the documented key; accept "categoryL1" as a harmless alias
  // because the model has seen both shapes in the M0 samples.
  const categoryRaw =
    typeof record.category === "string"
      ? record.category
      : typeof record.categoryL1 === "string"
        ? record.categoryL1
        : null;
  const categoryL1: CategoryL1 = normalizeCategoryL1(categoryRaw);
  if (
    categoryRaw !== null &&
    categoryL1 === CATEGORY_L1_FALLBACK &&
    canonicalKey(categoryRaw) !== canonicalKey(CATEGORY_L1_FALLBACK)
  ) {
    errors.push('category "' + categoryRaw + '" is out of vocabulary, fell back to 待定');
  }

  const tagsRaw = record.tags;
  if (tagsRaw !== undefined && !Array.isArray(tagsRaw)) {
    errors.push("tags is not an array");
  }
  const { accepted, rejected } = splitTags(tagsRaw === undefined ? [] : tagsRaw);

  if (!summary.ok || summary.value === null) {
    return { ok: false, value: null, rejectedTags: rejected, errors };
  }
  return {
    ok: true,
    value: { summary: summary.value, categoryL1, tags: [...accepted] },
    rejectedTags: rejected,
    errors,
  };
}

/** Interface-level view of validateModelOutput (ARCHITECTURE §9.3 shape). */
export function validateSummarizeOutput(raw: unknown): ValidationResult<SummarizeOutput> {
  const result = validateModelOutput(raw);
  return { ok: result.ok, value: result.value, errors: result.errors };
}
