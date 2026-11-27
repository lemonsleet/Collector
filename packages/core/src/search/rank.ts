import type { SearchColumn } from "./columns";
import { SEARCH_COLUMN_WEIGHT } from "./columns";

/** One repository hit, transport-agnostic (ARCHITECTURE §3.3 / §9.2). */
export interface SearchHit {
  readonly itemId: string;
  readonly matchedField: SearchColumn;
  readonly snippet: string;
  /** saved_at of the owning item: the only tie-break inside a weight band. */
  readonly savedAt: number;
}

/**
 * Rank hits in the application layer by matched-column weight, then saved_at
 * DESC (ARCHITECTURE §3.3).
 *
 * bm25 and LIKE raw scores are deliberately never compared: they come from two
 * different engines and their magnitudes mean different things. Both repository
 * paths therefore hand over the same hit shape and the order is decided here.
 * itemId DESC is a final, deterministic tie-break for equal weight + timestamp.
 *
 * Generic so the repository can rank its richer rows without copying them.
 */
export function rankResults<T extends SearchHit>(hits: readonly T[]): T[] {
  return [...hits].sort((left, right) => {
    const byWeight =
      SEARCH_COLUMN_WEIGHT[right.matchedField] - SEARCH_COLUMN_WEIGHT[left.matchedField];
    if (byWeight !== 0) {
      return byWeight;
    }
    if (right.savedAt !== left.savedAt) {
      return right.savedAt - left.savedAt;
    }
    if (left.itemId === right.itemId) {
      return 0;
    }
    return left.itemId < right.itemId ? 1 : -1;
  });
}
