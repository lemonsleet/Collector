import { describe, expect, it } from "vitest";

import { createFakeHttp } from "../testing/fakeHttp";
import { createParserRegistry } from "./registry";

const BVID = "BV1xx411c7mD";
const YOUTUBE_ID = "EQqJAc-qcCs";

function registryWithShortLink() {
  const http = createFakeHttp((url) => {
    if (url === "https://b23.tv/ToLLZTE") {
      return { status: 302, headers: { location: "https://www.bilibili.com/video/" + BVID } };
    }
    return { status: 404 };
  });
  return { http, registry: createParserRegistry(http) };
}

describe("createParserRegistry", () => {
  it("orders URL-routed parsers bilibili, youtube, web", () => {
    const { registry } = registryWithShortLink();
    expect(registry.parsers.map((parser) => parser.platform)).toEqual([
      "bilibili",
      "youtube",
      "web",
    ]);
  });

  it("resolves the platform-specific parser first", () => {
    const { registry } = registryWithShortLink();
    expect(registry.resolve(new URL("https://www.bilibili.com/video/" + BVID)).platform).toBe(
      "bilibili",
    );
    expect(registry.resolve(new URL("https://youtu.be/" + YOUTUBE_ID)).platform).toBe("youtube");
  });

  it("falls back to the web parser for unknown hosts", () => {
    const { registry } = registryWithShortLink();
    expect(registry.resolve(new URL("https://example.com/a")).platform).toBe("web");
  });

  it("still resolves a parser for non-http URLs without throwing", () => {
    const { registry } = registryWithShortLink();
    expect(registry.resolve(new URL("file:///tmp/a.html")).platform).toBe("web");
  });

  it("expands b23 links through the resolved parser", async () => {
    const { http, registry } = registryWithShortLink();
    const parser = registry.resolve(new URL("https://b23.tv/ToLLZTE"));

    const canonical = await parser.canonicalize(new URL("https://b23.tv/ToLLZTE"));

    expect(canonical.href).toBe("https://www.bilibili.com/video/" + BVID);
    expect(http.calls).toEqual(["https://b23.tv/ToLLZTE"]);
  });
});
