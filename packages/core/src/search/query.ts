import type { SearchColumn } from "./columns";
import { FTS_COLUMNS, LIKE_COLUMNS, MIN_CHARS_FOR_FTS } from "./columns";

export type SearchMode = "like" | "fts";

/**
 * Longest query kept, in code points. A pasted paragraph is not a search: it
 * would turn into a pathological LIKE pattern / FTS phrase, so the repository
 * (which builds the query) truncates instead of rejecting. The UI never sees
 * more than the user typed in practice.
 */
export const MAX_SEARCH_CHARS = 100;

/** Escape character paired with "LIKE ? ESCAPE '\\'" in the repository. */
export const LIKE_ESCAPE_CHAR = "\\";

/** Which query path to take. Exactly one path per query, never both. */
export interface SearchTextRoute {
  readonly mode: SearchMode;
  readonly columns: readonly SearchColumn[];
  /** Whitespace-stripped, truncated query actually searched for. */
  readonly text: string;
  /** Pattern for LIKE mode (already escaped), null on the FTS path. */
  readonly likePattern: string | null;
  /** Escaped FTS5 phrase for MATCH, null on the LIKE path. */
  readonly matchExpression: string | null;
}

/** Repository-level search request (ARCHITECTURE §9.2), extended with the route. */
export interface SearchQuery extends SearchTextRoute {
  readonly limit: number;
}

/**
 * Query text as the index sees it: every whitespace run removed (a query is a
 * substring, not a sentence) and capped at MAX_SEARCH_CHARS code points.
 * Counting and matching both use this form, so "字 幕" and "字幕" are the same
 * 2-character query and the highlight needle always exists in the text.
 */
export function normalizeSearchText(text: string): string {
  const stripped = text.replace(/\s+/gu, "").replace(/\u0000/gu, "");
  if (stripped.length === 0) {
    return "";
  }
  const codePoints = Array.from(stripped);
  return codePoints.length <= MAX_SEARCH_CHARS
    ? stripped
    : codePoints.slice(0, MAX_SEARCH_CHARS).join("");
}

/**
 * Escape a user query for a LIKE pattern used with ESCAPE '\\'.
 * % and _ are wildcards; the escape character itself must survive first.
 */
export function buildLikePattern(text: string): string {
  const escaped = text.replace(/[\\%_]/gu, (char) => LIKE_ESCAPE_CHAR + char);
  return "%" + escaped + "%";
}

/**
 * Escape a user query as one FTS5 string literal: wrap in double quotes and
 * double every embedded quote. Inside a quoted string FTS5 treats operators
 * (NEAR, OR, *, -, :, parentheses) as literal text, so this is the only escape
 * needed and phrase semantics are preserved.
 */
export function buildFtsExpression(text: string): string {
  return '"' + text.replace(/"/gu, '""') + '"';
}

/**
 * Route a free-text query to LIKE (1-2 code points) or FTS5 MATCH (>= 3) and
 * pick the column set (ARCHITECTURE §3.3, PRD §7.4).
 *
 * Length is counted in code points, so an emoji is one character and the
 * English 2-letter case ("AI") takes the LIKE path like every other 1-2 char
 * query. Whitespace-only input has nothing to search for and returns null.
 */
export function buildSearchQuery(text: string): SearchTextRoute | null {
  const normalized = normalizeSearchText(text);
  if (normalized.length === 0) {
    return null;
  }

  const codePointLength = Array.from(normalized).length;
  if (codePointLength < MIN_CHARS_FOR_FTS) {
    return {
      mode: "like",
      columns: LIKE_COLUMNS,
      text: normalized,
      likePattern: buildLikePattern(normalized),
      matchExpression: null,
    };
  }

  return {
    mode: "fts",
    columns: FTS_COLUMNS,
    text: normalized,
    likePattern: null,
    matchExpression: buildFtsExpression(normalized),
  };
}
