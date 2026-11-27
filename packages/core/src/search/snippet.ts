/** Radius (in code points) kept on each side of a hit by default. */
export const SNIPPET_RADIUS = 15;

/**
 * A match split into the three pieces the UI needs, so styling stays a UI
 * decision: render `before`, style `match`, render `after`.
 *
 * The flags say whether text was cut off at that edge; the UI may append "…"
 * there. They are flags rather than baked-in ellipses so the snippet carries
 * content only.
 */
export interface Snippet {
  readonly before: string;
  readonly match: string;
  readonly after: string;
  readonly clippedStart: boolean;
  readonly clippedEnd: boolean;
}

const EMPTY_SNIPPET: Snippet = {
  before: "",
  match: "",
  after: "",
  clippedStart: false,
  clippedEnd: false,
};

function collapseWhitespace(text: string): string {
  return text.replace(/\s+/gu, " ");
}

/**
 * Locate the first case-insensitive occurrence of `needle`.
 *
 * Case folding must not move the index, so the folded copy is only used when
 * folding preserved the length (it does for every script we can meet in a
 * title); otherwise the search falls back to an exact match.
 */
function findMatch(text: string, needle: string): { index: number; length: number } | null {
  if (needle.length === 0 || text.length === 0) {
    return null;
  }
  const foldedText = text.toLowerCase();
  const foldedNeedle = needle.toLowerCase();
  if (foldedText.length === text.length && foldedNeedle.length === needle.length) {
    const index = foldedText.indexOf(foldedNeedle);
    return index < 0 ? null : { index, length: needle.length };
  }
  const index = text.indexOf(needle);
  return index < 0 ? null : { index, length: needle.length };
}

/**
 * Cut a snippet around the first hit of `query` in `text` (PRD §7.4).
 *
 * Lengths are counted in code points, so an emoji or any surrogate pair is
 * never split. To re-split text that is already a window (the repository's
 * snippet, which the UI highlights) pass a radius at least as long as that
 * text: re-clipping it would shift the window a second time.
 *
 * No hit (or an empty query) is not an error: `match` is empty and `before`
 * holds the head of the text, which is exactly what a card with no highlighted
 * hit needs to render.
 */
export function buildSnippet(
  text: string,
  query: string,
  radius: number = SNIPPET_RADIUS,
): Snippet {
  if (text.length === 0) {
    return EMPTY_SNIPPET;
  }

  const safeRadius = Number.isFinite(radius) ? Math.max(0, Math.trunc(radius)) : Infinity;
  const collapse = collapseWhitespace;

  const found = findMatch(text, query);

  if (found === null) {
    const codePoints = Array.from(text);
    const windowLength = Number.isFinite(safeRadius)
      ? Math.max(1, safeRadius * 2)
      : codePoints.length;
    const head = codePoints.slice(0, windowLength).join("");
    return {
      before: collapse(head).trim(),
      match: "",
      after: "",
      clippedStart: false,
      clippedEnd: windowLength < codePoints.length,
    };
  }

  const beforeChars = Array.from(text.slice(0, found.index));
  const matchChars = text.slice(found.index, found.index + found.length);
  const afterChars = Array.from(text.slice(found.index + found.length));

  const clippedStart = beforeChars.length > safeRadius;
  const clippedEnd = afterChars.length > safeRadius;

  const before = beforeChars.slice(clippedStart ? beforeChars.length - safeRadius : 0).join("");
  const after = afterChars.slice(0, clippedEnd ? safeRadius : afterChars.length).join("");

  let displayBefore = collapse(before);
  if (clippedStart) {
    displayBefore = displayBefore.trimStart();
  }
  let displayAfter = collapse(after);
  if (clippedEnd) {
    displayAfter = displayAfter.trimEnd();
  }

  return {
    before: displayBefore,
    match: collapse(matchChars),
    after: displayAfter,
    clippedStart,
    clippedEnd,
  };
}
