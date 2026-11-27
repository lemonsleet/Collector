import { describe, expect, it } from "vitest";

import { SUMMARY_HIGH_TRUST_MIN_CHARS, decideSummarySource } from "./source";

describe("decideSummarySource", () => {
  it("keeps the 80-character product threshold", () => {
    expect(SUMMARY_HIGH_TRUST_MIN_CHARS).toBe(80);
  });

  it("is high trust at exactly 80 characters", () => {
    expect(decideSummarySource("字".repeat(80))).toBe("web");
  });

  it("is low trust one character below the threshold", () => {
    expect(decideSummarySource("字".repeat(79))).toBe("meta");
  });

  it("is low trust without material (YouTube oEmbed)", () => {
    expect(decideSummarySource(null)).toBe("meta");
    expect(decideSummarySource(undefined)).toBe("meta");
    expect(decideSummarySource("")).toBe("meta");
    expect(decideSummarySource("   \n ")).toBe("meta");
  });

  it("counts code points, not UTF-16 units", () => {
    // 40 emoji = 80 UTF-16 units but only 40 characters.
    expect(decideSummarySource("🎬".repeat(40))).toBe("meta");
    expect(decideSummarySource("🎬".repeat(80))).toBe("web");
  });

  it("ignores surrounding whitespace when counting", () => {
    expect(decideSummarySource("  " + "字".repeat(80) + "  ")).toBe("web");
  });
});
