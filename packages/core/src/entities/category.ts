/**
 * L1 system categories: fixed set of 7, users cannot add more
 * (PRD §14.7-5, ARCHITECTURE §3.1 / §5).
 *
 * Order is the UI order. "待定" is the fallback for undecided or out-of-vocabulary
 * AI output, so it must stay in the list.
 */
export const CATEGORY_L1_VALUES = ["技术", "学习", "娱乐", "生活", "灵感", "购物", "待定"] as const;

export type CategoryL1 = (typeof CATEGORY_L1_VALUES)[number];

/** Fallback category when nothing else applies. */
export const CATEGORY_L1_FALLBACK: CategoryL1 = "待定";

/**
 * L2 category: user-created, one level only. Only L2 rows live in the categories
 * table; L1 is a controlled enum, never a user-created row (ARCHITECTURE §3.2).
 */
export interface CategoryL2 {
  readonly id: string;
  readonly l1: CategoryL1;
  readonly name: string;
  readonly isSystem: boolean;
}
