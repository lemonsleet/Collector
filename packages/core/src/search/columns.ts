/** Columns covered by the FTS5 trigram index (ARCHITECTURE §3.3). */
export const SEARCH_COLUMNS = ["title", "summary", "notes", "body_text"] as const;

export type SearchColumn = (typeof SEARCH_COLUMNS)[number];

/**
 * LIKE fallback only scans three columns: FTS5 trigram silently returns nothing for
 * 1-2 character queries (ARCHITECTURE §3.3, measured).
 */
export const LIKE_COLUMNS = [
  "title",
  "summary",
  "notes",
] as const satisfies readonly SearchColumn[];

/** Full-text path covers all four columns. */
export const FTS_COLUMNS: readonly SearchColumn[] = SEARCH_COLUMNS;

/** 1-2 chars -> LIKE, >= 3 chars -> MATCH. Decided in the repository, not the UI. */
export const MIN_CHARS_FOR_FTS = 3;

/**
 * Matched-column weight: summary/body > notes > title; equal weight falls back to
 * saved_at DESC. bm25 and LIKE scores are never mixed (ARCHITECTURE §3.3).
 */
export const SEARCH_COLUMN_WEIGHT: Readonly<Record<SearchColumn, number>> = {
  summary: 3,
  body_text: 3,
  notes: 2,
  title: 1,
};
