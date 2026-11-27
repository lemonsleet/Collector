import type { SummarySource } from "../entities";

/**
 * Trust tier from material type + length (PRD §7.7.2). 80 is a product parameter
 * (PRD AC-17), not a prompt rule: the model never rates its own reliability.
 *
 * - body/description of at least 80 characters -> "web" (high trust, no badge)
 * - title only, or a shorter description -> "meta" (低可信, ⚠️「AI 推测」)
 *
 * YouTube oEmbed reports no description, so YouTube items always land in "meta".
 * Callers persist the result into items.summary_source (ARCHITECTURE §3.2).
 */
export const SUMMARY_HIGH_TRUST_MIN_CHARS = 80;

/** The two tiers an AI-generated summary can carry (ARCHITECTURE §9.3). */
export type DecidedSummarySource = Extract<SummarySource, "web" | "meta">;

export function decideSummarySource(bodyText: string | null | undefined): DecidedSummarySource {
  const chars = Array.from(bodyText?.trim() ?? "").length;
  return chars >= SUMMARY_HIGH_TRUST_MIN_CHARS ? "web" : "meta";
}
