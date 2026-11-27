import { describe, expect, it } from "vitest";

import {
  FTS_COLUMNS,
  LIKE_COLUMNS,
  MAX_SEARCH_CHARS,
  buildFtsExpression,
  buildLikePattern,
  buildSearchQuery,
  normalizeSearchText,
} from "./index";

const QUOTE = '"';
const BACKSLASH = "\\";
const EMOJI = "\u{1F600}";

describe("buildSearchQuery / length routing (PRD §7.4)", () => {
  it("routes a single character to LIKE over title/summary/notes", () => {
    const route = buildSearchQuery("字");
    expect(route).not.toBeNull();
    expect(route?.mode).toBe("like");
    expect(route?.columns).toEqual(LIKE_COLUMNS);
    expect(route?.columns).not.toContain("body_text");
    expect(route?.text).toBe("字");
    expect(route?.likePattern).toBe("%字%");
    expect(route?.matchExpression).toBeNull();
  });

  it("routes two Chinese characters to LIKE", () => {
    const route = buildSearchQuery("字幕");
    expect(route?.mode).toBe("like");
    expect(route?.likePattern).toBe("%字幕%");
  });

  it("routes a two-letter English word to LIKE (measured trigram failure)", () => {
    const route = buildSearchQuery("AI");
    expect(route?.mode).toBe("like");
    expect(route?.likePattern).toBe("%AI%");
  });

  it("routes three characters to FTS over all four columns", () => {
    const route = buildSearchQuery("字幕君");
    expect(route?.mode).toBe("fts");
    expect(route?.columns).toEqual(FTS_COLUMNS);
    expect(route?.matchExpression).toBe('"字幕君"');
    expect(route?.likePattern).toBeNull();
  });

  it("counts an emoji as one code point", () => {
    expect(buildSearchQuery(EMOJI)?.mode).toBe("like");
    expect(buildSearchQuery(EMOJI + EMOJI)?.mode).toBe("like");
    expect(buildSearchQuery(EMOJI + EMOJI + EMOJI)?.mode).toBe("fts");
  });

  it("returns null for empty and whitespace-only queries", () => {
    expect(buildSearchQuery("")).toBeNull();
    expect(buildSearchQuery("   ")).toBeNull();
    expect(buildSearchQuery("\n\t \u3000")).toBeNull();
  });

  it("strips whitespace before counting, so '字 幕' is still 2 characters", () => {
    const route = buildSearchQuery(" 字 幕 ");
    expect(route?.mode).toBe("like");
    expect(route?.text).toBe("字幕");
    expect(route?.likePattern).toBe("%字幕%");
  });

  it("truncates a 100+ character query to MAX_SEARCH_CHARS code points", () => {
    const long = "字".repeat(MAX_SEARCH_CHARS + 20);
    const route = buildSearchQuery(long);
    expect(route?.mode).toBe("fts");
    expect(Array.from(route?.text ?? "").length).toBe(MAX_SEARCH_CHARS);
    expect(route?.matchExpression).toBe('"' + "字".repeat(MAX_SEARCH_CHARS) + '"');
  });

  it("never splits a surrogate pair while truncating", () => {
    const text = normalizeSearchText(EMOJI.repeat(MAX_SEARCH_CHARS + 10));
    expect(Array.from(text).length).toBe(MAX_SEARCH_CHARS);
    expect(text.endsWith(EMOJI)).toBe(true);
    expect(text.length).toBe(MAX_SEARCH_CHARS * 2);
  });
});

describe("buildSearchQuery / escaping", () => {
  it("doubles embedded double quotes in the FTS phrase", () => {
    expect(buildFtsExpression("字" + QUOTE + "幕")).toBe('"字' + QUOTE + QUOTE + '幕"');
    expect(buildFtsExpression(QUOTE.repeat(3))).toBe(QUOTE.repeat(8));
    expect(buildSearchQuery("字" + QUOTE + "幕")?.matchExpression).toBe(
      '"字' + QUOTE + QUOTE + '幕"',
    );
  });

  it("keeps FTS5 operators literal by quoting the whole phrase", () => {
    expect(buildFtsExpression("NEAR(a b)")).toBe('"NEAR(a b)"');
    expect(buildFtsExpression("a* OR b")).toBe('"a* OR b"');
  });

  it("escapes LIKE wildcards", () => {
    expect(buildLikePattern("50%")).toBe("%50" + BACKSLASH + "%%");
    expect(buildLikePattern("a_b")).toBe("%a" + BACKSLASH + "_b%");
  });

  it("escapes the LIKE escape character itself", () => {
    expect(buildLikePattern("a" + BACKSLASH + "b")).toBe("%a" + BACKSLASH + BACKSLASH + "b%");
  });

  it("routes a query containing a quote through the LIKE path unchanged when short", () => {
    const route = buildSearchQuery(QUOTE);
    expect(route?.mode).toBe("like");
    expect(route?.likePattern).toBe("%" + QUOTE + "%");
  });
});
