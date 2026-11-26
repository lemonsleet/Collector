import type { CategoryL1 } from "../entities";

/**
 * L1 synonym table used before verifying the controlled vocabulary
 * (ARCHITECTURE §9.3-2). Empty seed: M0 measured out-of-vocabulary labels such as
 * "游戏" / "影视" and the mapping is filled from real samples in stage 6.
 *
 * Keys are lower-cased, trimmed model output.
 */
export const CATEGORY_L1_SYNONYMS: Readonly<Record<string, CategoryL1>> = {};

/** Tag synonym table (normalized -> canonical vocabulary entry). Default empty. */
export const TAG_SYNONYMS: Readonly<Record<string, string>> = {};
