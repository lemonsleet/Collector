import { describe, expect, it } from "vitest";

import { createFakeHttp } from "../testing/fakeHttp";
import { canonicalizeUrl, extractBilibiliBvid, extractYoutubeVideoId } from "./canonicalize";
import { B23_HOSTS, TRACKING_PARAMS } from "./rules";

const BVID = "BV1xx411c7mD";
const YOUTUBE_ID = "EQqJAc-qcCs";

describe("canonicalizeUrl: tracking params", () => {
  it("strips the documented list and the utm_* family", () => {
    expect(TRACKING_PARAMS).toContain("spm_id_from");
    expect(TRACKING_PARAMS).toContain("vd_source");
    expect(TRACKING_PARAMS).toContain("from_spmid");
    expect(TRACKING_PARAMS).toContain("is");
    expect(TRACKING_PARAMS).toContain("si");
    expect(TRACKING_PARAMS).toContain("feature");
    expect(TRACKING_PARAMS).toContain("t");
    expect(new Set(TRACKING_PARAMS).size).toBe(TRACKING_PARAMS.length);
  });

  it("strips them, sorts what remains, and keeps the fragment", async () => {
    const result = await canonicalizeUrl(
      "https://example.com/a/b?b=2&utm_source=news&a=1&si=x&is=y&feature=z&t=10&from_spmid=q&spm_id_from=1&vd_source=2&share_source=3&share_medium=4#frag",
    );
    expect(result).toEqual({
      canonical: "https://example.com/a/b?a=1&b=2#frag",
      platform: "web",
      sourceItemId: null,
    });
  });

  it("keeps duplicate keys in deterministic order", async () => {
    const result = await canonicalizeUrl("https://example.com/p?b=2&a=2&a=1");
    expect(result.canonical).toBe("https://example.com/p?a=1&a=2&b=2");
  });

  it("drops an empty query and normalizes the root path", async () => {
    expect((await canonicalizeUrl("https://example.com?utm_source=x")).canonical).toBe(
      "https://example.com/",
    );
  });
});

describe("canonicalizeUrl: Bilibili", () => {
  it("expands b23.tv via injected HttpClient redirect headers and strips share params", async () => {
    const http = createFakeHttp((url) => {
      if (url === "https://b23.tv/ToLLZTE") {
        return {
          status: 302,
          headers: {
            location:
              "https://www.bilibili.com/video/BV1xx411c7mD?share_source=copy_web&vd_source=abc&spm_id_from=333.999",
          },
        };
      }
      return { status: 404 };
    });

    const result = await canonicalizeUrl("  https://b23.tv/ToLLZTE  ", { http });

    expect(result).toEqual({
      canonical: `https://www.bilibili.com/video/${BVID}`,
      platform: "bilibili",
      sourceItemId: BVID,
    });
    expect(http.calls).toEqual(["https://b23.tv/ToLLZTE"]);
  });

  it("follows a redirect chain manually when the transport does not", async () => {
    const http = createFakeHttp((url) => {
      if (url === "https://b23.tv/start") {
        return { status: 302, headers: { location: "https://b23.tv/middle" } };
      }
      if (url === "https://b23.tv/middle") {
        return { status: 301, headers: { location: `https://m.bilibili.com/video/${BVID}` } };
      }
      return { status: 404 };
    });

    const result = await canonicalizeUrl("https://b23.tv/start", { http });
    expect(result.canonical).toBe(`https://www.bilibili.com/video/${BVID}`);
    expect(http.calls).toEqual(["https://b23.tv/start", "https://b23.tv/middle"]);
  });

  it("trusts response.url when the transport already followed redirects", async () => {
    const http = createFakeHttp(() => ({
      status: 200,
      url: `https://www.bilibili.com/video/${BVID}?vd_source=abc`,
    }));
    const result = await canonicalizeUrl("https://b23.tv/abc", { http });
    expect(result.canonical).toBe(`https://www.bilibili.com/video/${BVID}`);
  });

  it("returns the short link unchanged without an HttpClient, and survives transport failure", async () => {
    const noClient = await canonicalizeUrl("https://b23.tv/ToLLZTE");
    expect(noClient).toEqual({
      canonical: "https://b23.tv/ToLLZTE",
      platform: "bilibili",
      sourceItemId: null,
    });

    const failing = createFakeHttp(() => {
      throw new Error("offline");
    });
    const failed = await canonicalizeUrl("https://b23.tv/ToLLZTE", { http: failing });
    expect(failed.canonical).toBe("https://b23.tv/ToLLZTE");
  });

  it("also accepts the HttpClient as a direct second argument", async () => {
    const http = createFakeHttp(() => ({
      status: 302,
      headers: { location: "https://www.bilibili.com/video/" + BVID },
    }));
    const result = await canonicalizeUrl("https://b23.tv/ToLLZTE", http);
    expect(result.canonical).toBe("https://www.bilibili.com/video/" + BVID);
  });

  it("accepts scheme-less short links", async () => {
    const http = createFakeHttp(() => ({
      status: 302,
      headers: { location: `https://www.bilibili.com/video/${BVID}` },
    }));
    const result = await canonicalizeUrl("b23.tv/ToLLZTE", { http });
    expect(http.calls).toEqual(["https://b23.tv/ToLLZTE"]);
    expect(result.canonical).toBe(`https://www.bilibili.com/video/${BVID}`);
  });

  it("keeps multipart page p (>=2) and normalizes m.bilibili.com to www", async () => {
    const result = await canonicalizeUrl(
      `https://m.bilibili.com/video/${BVID}?p=2&share_source=copy_web`,
    );
    expect(result.canonical).toBe(`https://www.bilibili.com/video/${BVID}?p=2`);
  });

  it("drops p=1 because it is the default page", async () => {
    const result = await canonicalizeUrl(`https://www.bilibili.com/video/${BVID}?p=1`);
    expect(result.canonical).toBe(`https://www.bilibili.com/video/${BVID}`);
  });

  it("keeps non-video Bilibili pages as generic URLs with no source id", async () => {
    const result = await canonicalizeUrl("https://www.bilibili.com/read/cv123?share_source=x");
    expect(result).toEqual({
      canonical: "https://www.bilibili.com/read/cv123",
      platform: "bilibili",
      sourceItemId: null,
    });
  });

  it("lists b23.tv among the hosts that require expansion", () => {
    expect(B23_HOSTS).toContain("b23.tv");
  });
});

describe("canonicalizeUrl: YouTube", () => {
  const cases: ReadonlyArray<readonly [string, string]> = [
    [
      `https://youtube.com/watch?v=${YOUTUBE_ID}&is=M3ZszOVNsMdPC3h-&t=42`,
      `https://www.youtube.com/watch?v=${YOUTUBE_ID}`,
    ],
    [
      `https://youtu.be/${YOUTUBE_ID}?si=M3ZszOVNsMdPC3h-`,
      `https://www.youtube.com/watch?v=${YOUTUBE_ID}`,
    ],
    [
      `https://www.youtube.com/shorts/${YOUTUBE_ID}?feature=share`,
      `https://www.youtube.com/watch?v=${YOUTUBE_ID}`,
    ],
    [
      `https://m.youtube.com/watch?v=${YOUTUBE_ID}&feature=share`,
      `https://www.youtube.com/watch?v=${YOUTUBE_ID}`,
    ],
  ];

  for (const [input, expected] of cases) {
    it(`normalizes ${input}`, async () => {
      const result = await canonicalizeUrl(input);
      expect(result).toEqual({
        canonical: expected,
        platform: "youtube",
        sourceItemId: YOUTUBE_ID,
      });
    });
  }

  it("keeps channel pages generic", async () => {
    const result = await canonicalizeUrl("https://www.youtube.com/@somechannel?si=abc");
    expect(result).toEqual({
      canonical: "https://www.youtube.com/@somechannel",
      platform: "youtube",
      sourceItemId: null,
    });
  });
});

describe("canonicalizeUrl: platforms and IDN", () => {
  it("lower-cases the host, drops the default port, sorts params", async () => {
    const result = await canonicalizeUrl(
      "https://Example.COM:443/a/b?utm_source=newsletter&b=2&a=1#frag",
    );
    expect(result.canonical).toBe("https://example.com/a/b?a=1&b=2#frag");
  });

  it("decodes a punycode hostname before storing it", async () => {
    const result = await canonicalizeUrl("https://xn--fiqs8s.cn/路径?utm_source=x");
    // Paths stay percent-encoded (URL's own normalization); only the host is decoded.
    expect(result.canonical).toBe("https://中国.cn/%E8%B7%AF%E5%BE%84");
  });

  it("decodes the real Chrome share host (M0-VERIFICATION §6.4)", async () => {
    const result = await canonicalizeUrl("https://xn--9kqz23b19z.com/#/dashboard");
    expect(result).toEqual({
      canonical: "https://良心云.com/#/dashboard",
      platform: "web",
      sourceItemId: null,
    });
  });

  it("treats Chinese domains and their punycode form as the same canonical URL", async () => {
    const unicode = await canonicalizeUrl("https://中国.cn/a");
    expect(unicode.canonical).toBe("https://中国.cn/a");
  });

  it("recognizes bilibili / youtube subdomains and rejects lookalike hosts", async () => {
    expect((await canonicalizeUrl("https://m.bilibili.com/video/" + BVID)).platform).toBe(
      "bilibili",
    );
    expect((await canonicalizeUrl(`https://youtu.be/${YOUTUBE_ID}`)).platform).toBe("youtube");
    expect((await canonicalizeUrl("https://notbilibili.com/video")).platform).toBe("web");
    expect((await canonicalizeUrl("https://youtube.com.evil.test/watch")).platform).toBe("web");
  });
});

describe("canonicalizeUrl: idempotency", () => {
  const inputs = [
    `https://www.bilibili.com/video/${BVID}?p=2&share_source=x`,
    `https://youtu.be/${YOUTUBE_ID}?si=x`,
    "https://Example.com/a/b?utm_source=x&b=2&a=1#frag",
    "https://xn--fiqs8s.cn/路径",
    "https://b23.tv/ToLLZTE",
  ];

  for (const input of inputs) {
    it(`stabilizes ${input}`, async () => {
      const http = createFakeHttp(() => ({
        status: 302,
        headers: { location: `https://www.bilibili.com/video/${BVID}` },
      }));
      const once = await canonicalizeUrl(input, { http });
      const twice = await canonicalizeUrl(once.canonical, { http });
      expect(twice).toEqual(once);
    });
  }
});

describe("source id extraction", () => {
  it("extracts a BV id from the video path or the bvid query", () => {
    expect(extractBilibiliBvid(new URL("https://www.bilibili.com/video/" + BVID + "/?p=2"))).toBe(
      BVID,
    );
    expect(extractBilibiliBvid(new URL("https://www.bilibili.com/x?bvid=" + BVID))).toBe(BVID);
    expect(extractBilibiliBvid(new URL("https://www.bilibili.com/video/av123"))).toBeNull();
  });

  it("extracts a YouTube id from watch, youtu.be and shorts forms", () => {
    expect(extractYoutubeVideoId(new URL("https://youtu.be/" + YOUTUBE_ID))).toBe(YOUTUBE_ID);
    expect(extractYoutubeVideoId(new URL("https://www.youtube.com/watch?v=" + YOUTUBE_ID))).toBe(
      YOUTUBE_ID,
    );
    expect(extractYoutubeVideoId(new URL("https://www.youtube.com/shorts/" + YOUTUBE_ID))).toBe(
      YOUTUBE_ID,
    );
    expect(
      extractYoutubeVideoId(new URL("https://www.youtube.com/playlist?list=PL123")),
    ).toBeNull();
  });
});

describe("canonicalizeUrl: invalid input", () => {
  it("rejects non-URL text instead of inventing a canonical URL", async () => {
    await expect(canonicalizeUrl("not a url")).rejects.toBeInstanceOf(TypeError);
    await expect(canonicalizeUrl("")).rejects.toBeInstanceOf(TypeError);
    await expect(canonicalizeUrl("ftp://example.com/a")).rejects.toBeInstanceOf(TypeError);
  });
});
