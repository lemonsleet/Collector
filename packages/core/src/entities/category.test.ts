import { describe, expect, it } from "vitest";

import { CATEGORY_L1_FALLBACK, CATEGORY_L1_VALUES } from "./category";

describe("CategoryL1 controlled vocabulary", () => {
  it("has exactly 7 L1 categories", () => {
    expect(CATEGORY_L1_VALUES).toHaveLength(7);
  });

  it("keeps the 7 names unique", () => {
    expect(new Set(CATEGORY_L1_VALUES).size).toBe(CATEGORY_L1_VALUES.length);
  });

  it("contains the fallback category", () => {
    expect(CATEGORY_L1_VALUES).toContain(CATEGORY_L1_FALLBACK);
  });
});
