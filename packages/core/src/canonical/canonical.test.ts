import { describe, expect, it } from "vitest";

import { canonicalizeUrl } from "./canonicalize";
import { B23_HOSTS, TRACKING_PARAMS } from "./rules";

describe("canonicalizeUrl skeleton", () => {
  it("lists the Bilibili short-link hosts that must be expanded first", () => {
    expect(B23_HOSTS).toContain("b23.tv");
  });

  it("strips known tracking params", () => {
    expect(TRACKING_PARAMS).toContain("spm_id_from");
    expect(TRACKING_PARAMS).toContain("vd_source");
    expect(TRACKING_PARAMS).toContain("utm_source");
    expect(new Set(TRACKING_PARAMS).size).toBe(TRACKING_PARAMS.length);
  });

  it("is still a placeholder (stage 6 implements it)", async () => {
    await expect(canonicalizeUrl("https://b23.tv/abc123")).rejects.toThrow("not implemented");
  });
});
