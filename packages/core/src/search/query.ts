import type { SearchColumn } from "./columns";

export type SearchMode = "like" | "fts";

/** Which query path to take. Exactly one path per query, never both. */
export interface SearchTextRoute {
  readonly mode: SearchMode;
  readonly columns: readonly SearchColumn[];
}

/** Repository-level search request (ARCHITECTURE §9.2), extended with the route. */
export interface SearchQuery extends SearchTextRoute {
  readonly text: string;
  readonly limit: number;
}

/**
 * Route a free-text query to LIKE (1-2 chars) or FTS5 MATCH (>= 3 chars)
 * and pick the column set. Implementation is left to stage 6 (TASKS 6.1/6.7).
 *
 * @throws Error always, until stage 6 implements it.
 */
export function buildSearchQuery(_text: string): SearchTextRoute {
  throw new Error("not implemented");
}
