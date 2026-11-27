import { describe, expect, it } from "vitest";

import { decodeHostname, decodePunycodeLabel } from "./punycode";

describe("decodeHostname", () => {
  it("decodes the public xn--fiqs8s.cn example", () => {
    expect(decodeHostname("xn--fiqs8s.cn")).toBe("中国.cn");
  });

  it("decodes the real M0 payload host", () => {
    expect(decodeHostname("xn--9kqz23b19z.com")).toBe("良心云.com");
  });

  it("decodes mixed ASCII/punycode labels", () => {
    expect(decodeHostname("xn--bcher-kva.example")).toBe("bücher.example");
    expect(decodeHostname("xn--fiqs8s.xn--fiqz9s")).toBe("中国.中國");
  });

  it("is case-insensitive and drops the root dot", () => {
    expect(decodeHostname("XN--FIQS8S.CN.")).toBe("中国.cn");
  });

  it("leaves plain hosts and invalid labels untouched", () => {
    expect(decodeHostname("example.com")).toBe("example.com");
    expect(decodeHostname("xn--.com")).toBe("xn--.com");
    expect(decodeHostname("xn--!!!.com")).toBe("xn--!!!.com");
  });

  it("is idempotent on decoded output", () => {
    expect(decodeHostname(decodeHostname("xn--fiqs8s.cn"))).toBe("中国.cn");
  });

  it("decodes non-BMP code points (emoji domains)", () => {
    expect(decodeHostname("xn--ls8h.la")).toBe("💩.la");
  });

  it("decodes a single punycode label without the prefix", () => {
    expect(decodePunycodeLabel("fiqs8s")).toBe("中国");
    expect(decodePunycodeLabel("!!!")).toBeNull();
  });
});
