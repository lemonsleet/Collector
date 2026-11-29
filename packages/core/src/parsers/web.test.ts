import { describe, expect, it } from "vitest";

import { captureParseError, createFakeHttp, fakeContext } from "../testing/fakeHttp";
import { WebParser } from "./web";

const PAGE_URL = "https://example.com/articles/one";

function htmlResponse(body: string, contentType = "text/html; charset=utf-8") {
  return {
    status: 200,
    headers: { "content-type": contentType },
    body,
  };
}

describe("WebParser.canHandle", () => {
  const parser = new WebParser();

  it("accepts every http(s) URL (it is the registry fallback)", () => {
    expect(parser.canHandle(new URL("https://example.com/a"))).toBe(true);
    expect(parser.canHandle(new URL("http://example.com/a"))).toBe(true);
  });

  it("rejects non-http schemes", () => {
    expect(parser.canHandle(new URL("file:///tmp/a.html"))).toBe(false);
  });
});

describe("WebParser.fetchMeta", () => {
  it("parses title, og:title, og:description and og:image with reversed attribute order", async () => {
    const html = [
      "<!doctype html><html><head>",
      "<title>Doc &amp; Title</title>",
      "<meta content='OG &#x6807;&#x9898;' property='og:title'>",
      '<meta property="og:description" content="OG description">',
      '<meta property="og:image" content="/cover.png">',
      "</head><body></body></html>",
    ].join("");
    const http = createFakeHttp(() => htmlResponse(html));
    const parser = new WebParser();

    const meta = await parser.fetchMeta(new URL(PAGE_URL), fakeContext(http));

    expect(meta).toEqual({
      platform: "web",
      sourceItemId: null,
      title: "OG 标题",
      authorName: null,
      coverUrl: "https://example.com/cover.png",
      durationSec: null,
      bodyText: "OG description",
      publishedAt: null,
      extra: {},
    });
    expect(http.calls).toEqual([PAGE_URL]);
  });

  it("falls back to the <title> tag and decodes entities", async () => {
    const http = createFakeHttp(() =>
      htmlResponse("<html><head><title> A &amp; B </title></head></html>"),
    );
    const parser = new WebParser();

    const meta = await parser.fetchMeta(new URL(PAGE_URL), fakeContext(http));

    expect(meta.title).toBe("A & B");
    expect(meta.bodyText).toBeNull();
  });

  it("falls back to meta[name=description] when og:description is absent", async () => {
    const html = '<html><head><meta name="description" content="plain description"></head></html>';
    const http = createFakeHttp(() => htmlResponse(html));
    const parser = new WebParser();

    const meta = await parser.fetchMeta(new URL(PAGE_URL), fakeContext(http));

    expect(meta.bodyText).toBe("plain description");
    expect(meta.title).toBeNull();
  });

  it("handles a > inside a quoted meta value", async () => {
    const html = '<meta property="og:title" content="A > B"><title>fallback</title>';
    const http = createFakeHttp(() => htmlResponse(html));
    const parser = new WebParser();

    const meta = await parser.fetchMeta(new URL(PAGE_URL), fakeContext(http));

    expect(meta.title).toBe("A > B");
  });

  it("tolerates unquoted attributes", async () => {
    const html = "<html><head><meta property=og:title content=Hello></head></html>";
    const http = createFakeHttp(() => htmlResponse(html));
    const parser = new WebParser();

    const meta = await parser.fetchMeta(new URL(PAGE_URL), fakeContext(http));

    expect(meta.title).toBe("Hello");
  });

  it("resolves protocol-relative og:image against the page URL", async () => {
    const html = '<meta property="og:image" content="//cdn.example.com/a.png">';
    const http = createFakeHttp(() => htmlResponse(html));
    const parser = new WebParser();

    const meta = await parser.fetchMeta(new URL(PAGE_URL), fakeContext(http));

    expect(meta.coverUrl).toBe("https://cdn.example.com/a.png");
  });

  it("rejects non-http og:image values", async () => {
    const html = '<meta property="og:image" content="data:image/png;base64,AAAA">';
    const http = createFakeHttp(() => htmlResponse(html));
    const parser = new WebParser();

    const meta = await parser.fetchMeta(new URL(PAGE_URL), fakeContext(http));

    expect(meta.coverUrl).toBeNull();
  });

  it("falls back to the first content image when the page declares no cover", async () => {
    // Owner, 2026-11-29: "网页分享的内容没有显示图片". Most pages with no
    // og:image still have a real picture in the body; a card with no cover at all
    // looked broken next to ones that had it.
    const html =
      '<meta property="og:title" content="Hello">' +
      '<img src="/assets/logo.svg" alt="logo">' +
      '<img data-src="/uploads/photo-of-the-thing.jpg" alt="">';
    const http = createFakeHttp(() => htmlResponse(html));
    const parser = new WebParser();

    const meta = await parser.fetchMeta(new URL(PAGE_URL), fakeContext(http));

    // The logo is chrome, not a picture of the page.
    expect(meta.coverUrl).toBe("https://example.com/uploads/photo-of-the-thing.jpg");
  });

  it("prefers a declared og:image over any body image", async () => {
    const html =
      '<meta property="og:image" content="/cover.png">' +
      '<img src="/uploads/photo.jpg">';
    const http = createFakeHttp(() => htmlResponse(html));
    const parser = new WebParser();

    const meta = await parser.fetchMeta(new URL(PAGE_URL), fakeContext(http));

    expect(meta.coverUrl).toBe("https://example.com/cover.png");
  });

  it("leaves the cover null when the only images are chrome or data URIs", async () => {
    const html =
      '<img src="/static/favicon.png">' +
      '<img src="data:image/gif;base64,R0lGOD">' +
      '<img src="/img/spacer.gif">';
    const http = createFakeHttp(() => htmlResponse(html));
    const parser = new WebParser();

    const meta = await parser.fetchMeta(new URL(PAGE_URL), fakeContext(http));

    expect(meta.coverUrl).toBeNull();
  });

  it("degrades on an empty body instead of throwing", async () => {
    const http = createFakeHttp(() => htmlResponse("   "));
    const parser = new WebParser();

    const meta = await parser.fetchMeta(new URL(PAGE_URL), fakeContext(http));

    expect(meta).toEqual({
      platform: "web",
      sourceItemId: null,
      title: null,
      authorName: null,
      coverUrl: null,
      durationSec: null,
      bodyText: null,
      publishedAt: null,
      extra: {},
    });
  });

  it("degrades on a non-HTML content type instead of parsing binary data", async () => {
    const http = createFakeHttp(() => htmlResponse("<title>not html</title>", "application/json"));
    const parser = new WebParser();

    const meta = await parser.fetchMeta(new URL(PAGE_URL), fakeContext(http));

    expect(meta.title).toBeNull();
    expect(meta.bodyText).toBeNull();
  });

  it("is case-insensitive about the content type", async () => {
    const http = createFakeHttp(() => htmlResponse("<title>Hello</title>", "TEXT/HTML"));
    const parser = new WebParser();

    const meta = await parser.fetchMeta(new URL(PAGE_URL), fakeContext(http));

    expect(meta.title).toBe("Hello");
  });

  it("truncates a huge og:description to 20 KB", async () => {
    const longDescription = "字".repeat(12000);
    const html =
      '<meta property="og:description" content="' + longDescription + '"><title>x</title>';
    const http = createFakeHttp(() => htmlResponse(html));
    const parser = new WebParser();

    const meta = await parser.fetchMeta(new URL(PAGE_URL), fakeContext(http));
    const bodyText = meta.bodyText ?? "";

    expect(bodyText.length).toBeGreaterThan(0);
    expect(bodyText.length).toBeLessThan(12000);
    expect(new TextEncoder().encode(bodyText).length).toBeLessThanOrEqual(20 * 1024);
  });

  it("maps HTTP errors to ParseError instead of returning empty metadata", async () => {
    const cases = [
      [404, "not_found"],
      [412, "rate_limited"],
      [429, "rate_limited"],
      [500, "network"],
    ] as const;

    for (const [status, kind] of cases) {
      const http = createFakeHttp(() => ({ status, body: "" }));
      const parser = new WebParser();

      const error = await captureParseError(parser.fetchMeta(new URL(PAGE_URL), fakeContext(http)));

      expect(error.kind).toBe(kind);
      expect(error.httpStatus).toBe(status);
    }
  });

  it("wraps transport failures as Network", async () => {
    const http = createFakeHttp(() => {
      throw new Error("timeout");
    });
    const parser = new WebParser();

    const error = await captureParseError(parser.fetchMeta(new URL(PAGE_URL), fakeContext(http)));

    expect(error.kind).toBe("network");
    expect(error.httpStatus).toBeNull();
  });
});

describe("WebParser.canonicalize", () => {
  it("normalizes tracking params without any network call", async () => {
    const parser = new WebParser();
    const canonical = await parser.canonicalize(
      new URL("https://example.com/a?utm_source=x&b=2&a=1"),
    );
    expect(canonical.href).toBe("https://example.com/a?a=1&b=2");
  });
});
