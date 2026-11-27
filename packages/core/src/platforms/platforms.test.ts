import { describe, expect, it } from "vitest";

import { BUILTIN_PLATFORMS } from "./builtin";
import { findPlatformDef, resolvePlatform, sortPlatformDefs } from "./resolve";
import { parseUrlPatterns, type PlatformDef } from "./types";

const BVID = "BV1xx411c7mD";
const YOUTUBE_ID = "EQqJAc-qcCs";

function platform(overrides: Partial<PlatformDef> & Pick<PlatformDef, "id">): PlatformDef {
  return {
    name: overrides.id,
    icon: null,
    color: null,
    urlPatterns: [],
    parserKey: overrides.id,
    deepLinkScheme: null,
    enabled: true,
    sortOrder: 0,
    ...overrides,
  };
}

describe("resolvePlatform", () => {
  it("matches Bilibili long video URLs, including mobile hosts and query strings", () => {
    expect(resolvePlatform("https://www.bilibili.com/video/" + BVID)).toBe("bilibili");
    expect(resolvePlatform("https://bilibili.com/video/" + BVID)).toBe("bilibili");
    expect(resolvePlatform("https://m.bilibili.com/video/" + BVID + "?p=2&vd_source=x")).toBe(
      "bilibili",
    );
    expect(resolvePlatform(new URL("https://www.bilibili.com/video/" + BVID))).toBe("bilibili");
  });

  it("matches Bilibili short links before canonicalization expands them", () => {
    expect(resolvePlatform("https://b23.tv/ToLLZTE")).toBe("bilibili");
    expect(resolvePlatform("https://b23.cn/ToLLZTE")).toBe("bilibili");
    expect(resolvePlatform("https://bili2233.cn/ToLLZTE")).toBe("bilibili");
  });

  it("matches the three YouTube URL shapes (watch, youtu.be, shorts)", () => {
    expect(resolvePlatform("https://www.youtube.com/watch?v=" + YOUTUBE_ID)).toBe("youtube");
    expect(resolvePlatform("https://youtu.be/" + YOUTUBE_ID)).toBe("youtube");
    expect(resolvePlatform("https://www.youtube.com/shorts/" + YOUTUBE_ID)).toBe("youtube");
    expect(resolvePlatform("https://m.youtube.com/watch?v=" + YOUTUBE_ID)).toBe("youtube");
  });

  it("returns null for an unknown domain when no catch-all is registered", () => {
    const specific = BUILTIN_PLATFORMS.filter((def) => def.id !== "web");
    expect(resolvePlatform("https://example.com/a", specific)).toBeNull();
    expect(resolvePlatform("https://example.com/a")).toBe("web");
  });

  it("does not let look-alike hosts borrow a platform", () => {
    expect(resolvePlatform("https://youtube.com.evil.test/watch?v=" + YOUTUBE_ID)).toBe("web");
    expect(resolvePlatform("https://notbilibili.com/video/" + BVID)).toBe("web");
  });

  it("matches the local pseudo-URLs of image and note records", () => {
    expect(resolvePlatform("collector://image/0190ab.jpg")).toBe("image");
    expect(resolvePlatform("collector://note/0190ab")).toBe("note");
  });

  it("returns null for empty or scheme-less input", () => {
    expect(resolvePlatform("")).toBeNull();
    expect(resolvePlatform("bilibili.com/video/" + BVID)).toBeNull();
  });

  it("skips disabled platforms so they never collect new items", () => {
    const defs = [
      platform({
        id: "bilibili",
        urlPatterns: ["^https?://bilibili\\.com/"],
        enabled: false,
        sortOrder: 0,
      }),
      platform({ id: "web", urlPatterns: ["^https?://"], sortOrder: 10 }),
    ];
    expect(resolvePlatform("https://bilibili.com/video/" + BVID, defs)).toBe("web");
  });

  it("skips a malformed pattern instead of throwing and keeps resolving", () => {
    const defs = [
      platform({ id: "broken", urlPatterns: ["([unclosed"], sortOrder: 0 }),
      platform({ id: "web", urlPatterns: ["^https?://"], sortOrder: 10 }),
    ];
    expect(resolvePlatform("https://example.com/a", defs)).toBe("web");
  });

  it("honours list order: the first matching def wins", () => {
    const defs = [
      platform({ id: "web", urlPatterns: ["^https?://"], sortOrder: 0 }),
      platform({ id: "bilibili", urlPatterns: ["^https?://bilibili"], sortOrder: 10 }),
    ];
    expect(resolvePlatform("https://bilibili.com/video/" + BVID, defs)).toBe("web");
  });
});

describe("findPlatformDef", () => {
  it("finds a def regardless of its enabled flag (history must keep rendering)", () => {
    const defs = [
      platform({ id: "bilibili", urlPatterns: ["^https?://bilibili"], enabled: false }),
    ];
    expect(findPlatformDef("bilibili", defs)?.id).toBe("bilibili");
    expect(findPlatformDef("douyin", defs)).toBeNull();
    expect(findPlatformDef("bilibili")).not.toBeNull();
  });
});

describe("sortPlatformDefs", () => {
  it("sorts by sortOrder ascending and leaves the input untouched", () => {
    const defs = [platform({ id: "b", sortOrder: 20 }), platform({ id: "a", sortOrder: 10 })];
    expect(sortPlatformDefs(defs).map((def) => def.id)).toEqual(["a", "b"]);
    expect(defs.map((def) => def.id)).toEqual(["b", "a"]);
  });
});

describe("BUILTIN_PLATFORMS seed data", () => {
  it("ships exactly the five built-in platforms in chip order", () => {
    expect(BUILTIN_PLATFORMS.map((def) => def.id)).toEqual([
      "bilibili",
      "youtube",
      "web",
      "image",
      "note",
    ]);
  });

  it("has unique ids, non-empty names and valid hex colors", () => {
    expect(new Set(BUILTIN_PLATFORMS.map((def) => def.id)).size).toBe(BUILTIN_PLATFORMS.length);
    for (const def of BUILTIN_PLATFORMS) {
      expect(def.name.trim().length).toBeGreaterThan(0);
      expect(def.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it("is enabled and strictly ordered by sortOrder", () => {
    for (let index = 0; index < BUILTIN_PLATFORMS.length; index += 1) {
      const def = BUILTIN_PLATFORMS[index];
      expect(def?.enabled).toBe(true);
      if (index > 0) {
        const previous = BUILTIN_PLATFORMS[index - 1];
        expect((previous?.sortOrder ?? 0) < (def?.sortOrder ?? 0)).toBe(true);
      }
    }
  });

  it("ships only compilable, non-empty url patterns", () => {
    for (const def of BUILTIN_PLATFORMS) {
      expect(def.urlPatterns.length).toBeGreaterThan(0);
      for (const pattern of def.urlPatterns) {
        expect(() => new RegExp(pattern, "i")).not.toThrow();
      }
    }
  });

  it("declares a parser key for URL-driven platforms and none for notes", () => {
    const parserKeys = BUILTIN_PLATFORMS.map((def) => [def.id, def.parserKey]);
    expect(parserKeys).toEqual([
      ["bilibili", "bilibili"],
      ["youtube", "youtube"],
      ["web", "web"],
      ["image", "image"],
      ["note", null],
    ]);
  });

  it("declares the app deep links the review asked for", () => {
    expect(findPlatformDef("bilibili")?.deepLinkScheme).toBe("bilibili://");
    expect(findPlatformDef("youtube")?.deepLinkScheme).toBe("youtube://");
    expect(findPlatformDef("web")?.deepLinkScheme).toBeNull();
  });

  it("keeps web as the catch-all for unclaimed http(s) pages", () => {
    expect(resolvePlatform("https://example.com/anything")).toBe("web");
  });

  it("survives a JSON round-trip through the platforms.url_patterns column", () => {
    for (const def of BUILTIN_PLATFORMS) {
      expect(parseUrlPatterns(JSON.stringify(def.urlPatterns))).toEqual([...def.urlPatterns]);
    }
  });
});

describe("parseUrlPatterns", () => {
  it("reads a JSON array of strings and drops everything else", () => {
    expect(parseUrlPatterns('["^https?://a", 42, "", null, "^https?://b"]')).toEqual([
      "^https?://a",
      "^https?://b",
    ]);
  });

  it("returns [] for a malformed, missing or non-array value", () => {
    expect(parseUrlPatterns("not json")).toEqual([]);
    expect(parseUrlPatterns('{"pattern":"x"}')).toEqual([]);
    expect(parseUrlPatterns("")).toEqual([]);
    expect(parseUrlPatterns(null)).toEqual([]);
    expect(parseUrlPatterns(undefined)).toEqual([]);
  });
});
