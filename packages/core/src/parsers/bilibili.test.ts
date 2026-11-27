import { describe, expect, it } from "vitest";

import { captureParseError, createFakeHttp, fakeContext } from "../testing/fakeHttp";
import { BilibiliParser } from "./bilibili";
import type { ParseErrorKind } from "./types";

const BVID = "BV1xx411c7mD";
const VIDEO_URL = "https://www.bilibili.com/video/" + BVID;
const API_URL = "https://api.bilibili.com/x/web-interface/view?bvid=" + BVID;

function successBody(data: Record<string, unknown>): string {
  return JSON.stringify({ code: 0, message: "0", data: { bvid: BVID, ...data } });
}

describe("BilibiliParser.canHandle", () => {
  const parser = new BilibiliParser(createFakeHttp(() => ({ status: 404 })));

  it("accepts bilibili video hosts and b23 short links", () => {
    expect(parser.canHandle(new URL(VIDEO_URL))).toBe(true);
    expect(parser.canHandle(new URL("https://m.bilibili.com/video/" + BVID))).toBe(true);
    expect(parser.canHandle(new URL("https://b23.tv/ToLLZTE"))).toBe(true);
  });

  it("rejects other platforms and lookalike hosts", () => {
    expect(parser.canHandle(new URL("https://youtu.be/EQqJAc-qcCs"))).toBe(false);
    expect(parser.canHandle(new URL("https://example.com/video/" + BVID))).toBe(false);
    expect(parser.canHandle(new URL("https://notbilibili.com/video"))).toBe(false);
  });
});

describe("BilibiliParser.fetchMeta", () => {
  it("maps the view payload fields (M0-VERIFICATION §7.1)", async () => {
    const http = createFakeHttp((url) => {
      if (url === API_URL) {
        return {
          status: 200,
          headers: { "content-type": "application/json" },
          body: successBody({
            aid: 123,
            cid: 456,
            title: "  标题  ",
            pic: "//i0.hdslb.com/bfs/archive/cover.jpg",
            desc: "简介",
            duration: 123,
            pubdate: 1700000000,
            owner: { mid: 789, name: "UP主" },
            tname: "科技",
          }),
        };
      }
      return { status: 404 };
    });
    const parser = new BilibiliParser(http);

    const meta = await parser.fetchMeta(new URL(VIDEO_URL), fakeContext(http));

    expect(meta).toEqual({
      platform: "bilibili",
      sourceItemId: BVID,
      title: "标题",
      authorName: "UP主",
      coverUrl: "https://i0.hdslb.com/bfs/archive/cover.jpg",
      durationSec: 123,
      bodyText: "简介",
      publishedAt: 1700000000000,
      extra: { bvid: BVID, aid: "123", cid: "456", upMid: "789", tname: "科技" },
    });
    expect(http.calls).toEqual([API_URL]);
  });

  it("turns blank title/description into null instead of empty strings", async () => {
    const http = createFakeHttp(() => ({
      status: 200,
      body: successBody({ title: "   ", desc: "\n\t " }),
    }));
    const parser = new BilibiliParser(http);

    const meta = await parser.fetchMeta(new URL(VIDEO_URL), fakeContext(http));

    expect(meta.title).toBeNull();
    expect(meta.bodyText).toBeNull();
    expect(meta.authorName).toBeNull();
    expect(meta.coverUrl).toBeNull();
    expect(meta.durationSec).toBeNull();
    expect(meta.publishedAt).toBeNull();
  });

  it("truncates the description to 20 KB of UTF-8", async () => {
    const longDesc = "中".repeat(10000);
    const http = createFakeHttp(() => ({
      status: 200,
      body: successBody({ desc: longDesc }),
    }));
    const parser = new BilibiliParser(http);

    const meta = await parser.fetchMeta(new URL(VIDEO_URL), fakeContext(http));
    const bodyText = meta.bodyText ?? "";

    expect(bodyText.length).toBeLessThan(10000);
    expect(bodyText.length).toBeGreaterThan(0);
    expect(new TextEncoder().encode(bodyText).length).toBeLessThanOrEqual(20 * 1024);
  });

  it("expands a b23 short link before calling the view API", async () => {
    const http = createFakeHttp((url) => {
      if (url === "https://b23.tv/ToLLZTE") {
        return { status: 302, headers: { location: VIDEO_URL } };
      }
      if (url === API_URL) {
        return { status: 200, body: successBody({ title: "短链标题" }) };
      }
      return { status: 404 };
    });
    const parser = new BilibiliParser(http);

    const meta = await parser.fetchMeta(new URL("https://b23.tv/ToLLZTE"), fakeContext(http));

    expect(meta.title).toBe("短链标题");
    expect(meta.sourceItemId).toBe(BVID);
    expect(http.calls).toEqual(["https://b23.tv/ToLLZTE", API_URL]);
  });

  it("throws Unsupported when the URL carries no BV id and makes no request", async () => {
    const http = createFakeHttp(() => ({ status: 200, body: successBody({}) }));
    const parser = new BilibiliParser(http);

    const error = await captureParseError(
      parser.fetchMeta(new URL("https://www.bilibili.com/"), fakeContext(http)),
    );

    expect(error.kind).toBe("unsupported");
    expect(error.httpStatus).toBeNull();
    expect(http.calls).toEqual([]);
  });
});

describe("BilibiliParser error taxonomy", () => {
  it("maps API code != 0 to ParseError", async () => {
    const cases: ReadonlyArray<readonly [number, ParseErrorKind]> = [
      [-404, "not_found"],
      [62002, "not_found"],
      [-412, "rate_limited"],
      [-509, "rate_limited"],
      [12345, "unsupported"],
    ];

    for (const [code, kind] of cases) {
      const http = createFakeHttp(() => ({
        status: 200,
        body: JSON.stringify({ code, message: "boom", data: null }),
      }));
      const parser = new BilibiliParser(http);

      const error = await captureParseError(
        parser.fetchMeta(new URL(VIDEO_URL), fakeContext(http)),
      );

      expect(error.kind).toBe(kind);
      expect(error.httpStatus).toBe(200);
      expect(error.message).toContain("boom");
      expect(error.message).toContain(String(code));
    }
  });

  it("maps HTTP failures to the documented taxonomy", async () => {
    const cases: ReadonlyArray<readonly [number, ParseErrorKind]> = [
      [404, "not_found"],
      [410, "not_found"],
      [412, "rate_limited"],
      [429, "rate_limited"],
      [401, "unsupported"],
      [403, "unsupported"],
      [500, "network"],
      [503, "network"],
    ];

    for (const [status, kind] of cases) {
      const http = createFakeHttp(() => ({ status, body: successBody({ title: "x" }) }));
      const parser = new BilibiliParser(http);

      const error = await captureParseError(
        parser.fetchMeta(new URL(VIDEO_URL), fakeContext(http)),
      );

      expect(error.kind).toBe(kind);
      expect(error.httpStatus).toBe(status);
    }
  });

  it("wraps transport failures as Network", async () => {
    const http = createFakeHttp(() => {
      throw new Error("socket hang up");
    });
    const parser = new BilibiliParser(http);

    const error = await captureParseError(parser.fetchMeta(new URL(VIDEO_URL), fakeContext(http)));

    expect(error.kind).toBe("network");
    expect(error.httpStatus).toBeNull();
    expect(error.message).toContain("socket hang up");
  });

  it("treats an unparseable 2xx payload as Unsupported, not Network", async () => {
    const http = createFakeHttp(() => ({ status: 200, body: "<html>proxy</html>" }));
    const parser = new BilibiliParser(http);

    const error = await captureParseError(parser.fetchMeta(new URL(VIDEO_URL), fakeContext(http)));

    expect(error.kind).toBe("unsupported");
    expect(error.httpStatus).toBeNull();
  });
});
