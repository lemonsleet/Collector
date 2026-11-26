import type { SearchColumn } from "./columns";

/** One repository hit, transport-agnostic (ARCHITECTURE §3.3 / §9.2). */
export interface SearchHit {
  readonly itemId: string;
  readonly matchedField: SearchColumn;
  readonly snippet: string;
}

/**
 * Rank hits in the application layer by matched-column weight, then saved_at DESC.
 * bm25 / LIKE raw scores are deliberately never compared.
 *
 * @throws Error always, until stage 6 implements it.
 */
export function rankResults(_hits: readonly SearchHit[]): SearchHit[] {
  throw new Error("not implemented");
}
