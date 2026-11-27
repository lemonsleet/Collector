import { describe, expect, it } from "vitest";

import { SNIPPET_RADIUS, buildSnippet } from "./snippet";

describe("buildSnippet", () => {
  it("splits a short text into before / match / after without clipping", () => {
    const snippet = buildSnippet("今天看了一个字幕君的视频", "字幕君", 15);
    expect(snippet).toEqual({
      before: "今天看了一个",
      match: "字幕君",
      after: "的视频",
      clippedStart: false,
      clippedEnd: false,
    });
  });

  it("honours the radius on both sides and reports clipping", () => {
    const text = "0123456789" + "字幕君" + "abcdefghij";
    const snippet = buildSnippet(text, "字幕君", 3);
    expect(snippet.before).toBe("789");
    expect(snippet.match).toBe("字幕君");
    expect(snippet.after).toBe("abc");
    expect(snippet.clippedStart).toBe(true);
    expect(snippet.clippedEnd).toBe(true);
  });

  it("keeps a hit at the very start or end without a phantom ellipsis", () => {
    const atStart = buildSnippet("字幕君的视频", "字幕君", 15);
    expect(atStart.before).toBe("");
    expect(atStart.clippedStart).toBe(false);
    expect(atStart.after).toBe("的视频");

    const atEnd = buildSnippet("今天看了字幕君", "字幕君", 15);
    expect(atEnd.after).toBe("");
    expect(atEnd.clippedEnd).toBe(false);
  });

  it("counts code points, so emoji are never split", () => {
    const text = "\u{1F600}".repeat(5) + "字幕君" + "\u{1F601}".repeat(5);
    const snippet = buildSnippet(text, "字幕君", 2);
    expect(Array.from(snippet.before).length).toBe(2);
    expect(Array.from(snippet.after).length).toBe(2);
    expect(snippet.before).toBe("\u{1F600}\u{1F600}");
    expect(snippet.after).toBe("\u{1F601}\u{1F601}");
  });

  it("matches case-insensitively but returns the original casing", () => {
    const snippet = buildSnippet("Watch This AI Video", "ai", 15);
    expect(snippet.match).toBe("AI");
    expect(snippet.before).toBe("Watch This ");
    expect(snippet.after).toBe(" Video");
  });

  it("collapses whitespace runs and trims the clipped edges", () => {
    const snippet = buildSnippet("a  b\n\nc 字幕君  d\n\ne", "字幕君", 5);
    expect(snippet.before).toBe("b c ");
    expect(snippet.after).toBe(" d");
    expect(snippet.match).toBe("字幕君");
  });

  it("returns the head of the text and an empty match when the query is absent", () => {
    const snippet = buildSnippet("没有这一段文字", "字幕", 3);
    expect(snippet.match).toBe("");
    expect(snippet.before).toBe("没有这一段文");
    expect(snippet.after).toBe("");
    expect(snippet.clippedEnd).toBe(true);
  });

  it("returns an empty snippet for an empty query or empty text", () => {
    expect(buildSnippet("", "字", 15)).toEqual({
      before: "",
      match: "",
      after: "",
      clippedStart: false,
      clippedEnd: false,
    });
    expect(buildSnippet("字幕", "", 15).match).toBe("");
    expect(buildSnippet("字幕", "", 15).before).toBe("字幕");
  });

  it("accepts Infinity to re-split an already windowed snippet", () => {
    const windowed = "一个字幕君的视频";
    const snippet = buildSnippet(windowed, "字幕君", Infinity);
    expect(snippet.before).toBe("一个");
    expect(snippet.after).toBe("的视频");
    expect(snippet.clippedStart).toBe(false);
    expect(snippet.clippedEnd).toBe(false);
  });

  it("defaults the radius", () => {
    expect(SNIPPET_RADIUS).toBe(15);
    const text = "x".repeat(40) + "字幕君";
    expect(buildSnippet(text, "字幕君").before.length).toBe(SNIPPET_RADIUS);
  });
});
