export type { SearchColumn } from "./columns";
export {
  FTS_COLUMNS,
  LIKE_COLUMNS,
  MIN_CHARS_FOR_FTS,
  SEARCH_COLUMNS,
  SEARCH_COLUMN_WEIGHT,
} from "./columns";

export type { SearchMode, SearchQuery, SearchTextRoute } from "./query";
export {
  LIKE_ESCAPE_CHAR,
  MAX_SEARCH_CHARS,
  buildFtsExpression,
  buildLikePattern,
  buildSearchQuery,
  normalizeSearchText,
} from "./query";

export type { SearchHit } from "./rank";
export { rankResults } from "./rank";

export type { Snippet } from "./snippet";
export { SNIPPET_RADIUS, buildSnippet } from "./snippet";
