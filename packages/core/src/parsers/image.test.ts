import { describe, expect, it } from "vitest";

import { createFakeHttp, fakeContext } from "../testing/fakeHttp";
import { ImageParser } from "./image";

const FILE_URL = "file:///data/user/0/com.collector/files/photo.JPG";

describe("ImageParser", () => {
  it("never claims URLs automatically (images are caller-designated)", () => {
    const parser = new ImageParser();
    expect(parser.canHandle(new URL("https://example.com/photo.jpg"))).toBe(false);
    expect(parser.canHandle(new URL(FILE_URL))).toBe(false);
  });

  it("reads a local file without any network call", async () => {
    const http = createFakeHttp(() => {
      throw new Error("image parser must not call the network");
    });
    const parser = new ImageParser();

    const meta = await parser.fetchMeta(new URL(FILE_URL), fakeContext(http));

    expect(http.calls).toEqual([]);
    expect(meta).toEqual({
      platform: "image",
      sourceItemId: null,
      title: null,
      authorName: null,
      coverUrl: null,
      durationSec: null,
      bodyText: null,
      publishedAt: null,
      extra: { mimeType: "image/jpeg" },
    });
  });

  it("uses caller-supplied mime type and dimensions when known", async () => {
    const http = createFakeHttp(() => ({ status: 500 }));
    const parser = new ImageParser({ mimeType: "image/png", width: 1080, height: 1920 });

    const meta = await parser.fetchMeta(new URL(FILE_URL), fakeContext(http));

    expect(meta.extra).toEqual({ mimeType: "image/png", width: "1080", height: "1920" });
    expect(http.calls).toEqual([]);
  });

  it("omits unknown mime type and dimensions instead of guessing", async () => {
    const http = createFakeHttp(() => ({ status: 500 }));
    const parser = new ImageParser();

    const meta = await parser.fetchMeta(new URL("file:///tmp/scan.xyz"), fakeContext(http));

    expect(meta.extra).toEqual({});
    expect(meta.coverUrl).toBeNull();
  });

  it("keeps canonicalize a no-op", async () => {
    const parser = new ImageParser();
    const url = new URL(FILE_URL);
    expect(await parser.canonicalize(url)).toBe(url);
  });
});
