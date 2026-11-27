import { describe, expect, it } from "vitest";

import type { SearchColumn } from "./columns";
import { rankResults, type SearchHit } from "./rank";

function hit(
  itemId: string,
  matchedField: SearchColumn,
  savedAt: number,
  extra?: Record<string, unknown>,
): SearchHit & Record<string, unknown> {
  return { itemId, matchedField, savedAt, snippet: "", ...extra };
}

const ids = (hits: readonly SearchHit[]): string[] => hits.map((entry) => entry.itemId);

describe("rankResults", () => {
  it("puts summary/body hits above notes above title, regardless of time", () => {
    const ranked = rankResults([
      hit("title-new", "title", 900),
      hit("notes-mid", "notes", 500),
      hit("summary-old", "summary", 100),
      hit("body-old", "body_text", 60),
    ]);
    expect(ids(ranked)).toEqual(["summary-old", "body-old", "notes-mid", "title-new"]);
  });

  it("breaks equal weight by saved_at DESC", () => {
    const ranked = rankResults([
      hit("summary-1", "summary", 100),
      hit("summary-3", "summary", 300),
      hit("summary-2", "body_text", 200),
    ]);
    expect(ids(ranked)).toEqual(["summary-3", "summary-2", "summary-1"]);
  });

  it("is deterministic for equal weight and timestamp", () => {
    const ranked = rankResults([
      hit("0193-a", "notes", 1000),
      hit("0193-c", "notes", 1000),
      hit("0193-b", "notes", 1000),
    ]);
    expect(ids(ranked)).toEqual(["0193-c", "0193-b", "0193-a"]);
  });

  it("does not mutate the input array", () => {
    const input = [hit("a", "title", 1), hit("b", "summary", 2)];
    const before = [...input];
    rankResults(input);
    expect(input).toEqual(before);
  });

  it("keeps the caller's extra fields (generic over richer rows)", () => {
    const ranked = rankResults([
      hit("a", "title", 1, { item: { id: "a" } }),
      hit("b", "summary", 2, { item: { id: "b" } }),
    ]);
    expect(ranked[0]?.item).toEqual({ id: "b" });
    expect(ranked[1]?.item).toEqual({ id: "a" });
  });

  it("returns an empty array for no hits", () => {
    expect(rankResults([])).toEqual([]);
  });
});
