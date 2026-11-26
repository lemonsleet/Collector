import type { Platform } from "../entities";

/** Output of canonicalization (ARCHITECTURE §4.1 rules 1-3). */
export interface CanonicalResult {
  /** Short link expanded, tracking params stripped, IDN decoded. */
  readonly canonical: string;
  readonly platform: Platform;
  /** bvid / videoId; null for plain web pages and images. */
  readonly sourceItemId: string | null;
}

/**
 * Single entry point for URL normalization.
 *
 * Implementation is intentionally left to stage 6 (TASKS 6.3 / 6.4).
 * Rule table: ./rules.ts. Network expansion of short links must happen before the
 * canonical string is derived.
 *
 * @throws Error always, until stage 6 implements it.
 */
export async function canonicalizeUrl(_url: string): Promise<CanonicalResult> {
  throw new Error("not implemented");
}
