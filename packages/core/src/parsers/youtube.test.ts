import { describe, expect, it } from "vitest";

import { captureParseError, createFakeHttp, fakeContext } from "../testing/fakeHttp";
import type { ParseErrorKind } from "./types";
import { YoutubeParser } from "./youtube";

const YOUTUBE_ID = "EQqJAc-qcCs";
const WATCH_URL = "https://www.youtube.com/watch?v=" + YOUTUBE_ID;

const OEMBED_BODY = JSON.stringify({
  title: "Video title",
  author_name: "Channel name",
  thumbnail_url: "http://i.ytimg.com/vi/" + YOUTUBE_ID + "/hqdefault.jpg",
  width: 480,
  height: 360,
});

describe("YoutubeParser.canHandle", () => {
  const parser = new YoutubeParser();

  it("accepts watch, youtu.be and shorts URLs", () => {
    expect(parser.canHandle(new URL(WATCH_URL))).toBe(true);
    expect(parser.canHandle(new URL("https://youtu.be/" + YOUTUBE_ID))).toBe(true);
    expect(parser.canHandle(new URL("https://www.youtube.com/shorts/" + YOUTUBE_ID))).toBe(true);
    expect(parser.canHandle(new URL("https://m.youtube.com/watch?v=" + YOUTUBE_ID))).toBe(true);
  });

  it("rejects Bilibili and lookalike hosts", () => {
    expect(parser.canHandle(new URL("https://www.bilibili.com/video/BV1xx411c7mD"))).toBe(false);
    expect(parser.canHandle(new URL("https://youtube.com.evil.test/watch?v=" + YOUTUBE_ID))).toBe(
      false,
    );
  });
});

describe("YoutubeParser.fetchMeta", () => {
  it("calls oEmbed with the canonical watch URL and maps title/author/cover", async () => {
    const http = createFakeHttp(() => ({
      status: 200,
      headers: { "content-type": "application/json" },
      body: OEMBED_BODY,
    }));
    const parser = new YoutubeParser();

    const meta = await parser.fetchMeta(
      new URL("https://youtu.be/" + YOUTUBE_ID + "?si=abc"),
      fakeContext(http),
    );

    expect(meta).toEqual({
      platform: "youtube",
      sourceItemId: YOUTUBE_ID,
      title: "Video title",
      authorName: "Channel name",
      coverUrl: "https://i.ytimg.com/vi/" + YOUTUBE_ID + "/hqdefault.jpg",
      durationSec: null,
      bodyText: null,
      publishedAt: null,
      extra: { videoId: YOUTUBE_ID, provider: "youtube-oembed" },
    });

    expect(http.calls).toHaveLength(1);
    const requestUrl = new URL(http.calls[0] ?? "");
    expect(requestUrl.origin + requestUrl.pathname).toBe("https://www.youtube.com/oembed");
    expect(requestUrl.searchParams.get("url")).toBe(WATCH_URL);
    expect(requestUrl.searchParams.get("format")).toBe("json");
  });

  it("never invents duration/description/date from oEmbed width/height", async () => {
    const http = createFakeHttp(() => ({ status: 200, body: OEMBED_BODY }));
    const parser = new YoutubeParser();

    const meta = await parser.fetchMeta(new URL(WATCH_URL), fakeContext(http));

    expect(meta.durationSec).toBeNull();
    expect(meta.bodyText).toBeNull();
    expect(meta.publishedAt).toBeNull();
  });

  it("keeps a missing title as null", async () => {
    const http = createFakeHttp(() => ({
      status: 200,
      body: JSON.stringify({ author_name: "Channel" }),
    }));
    const parser = new YoutubeParser();

    const meta = await parser.fetchMeta(new URL(WATCH_URL), fakeContext(http));

    expect(meta.title).toBeNull();
    expect(meta.coverUrl).toBeNull();
  });

  it("throws NotFound on 404 (removed or private video)", async () => {
    const http = createFakeHttp(() => ({ status: 404, body: "Not Found" }));
    const parser = new YoutubeParser();

    const error = await captureParseError(parser.fetchMeta(new URL(WATCH_URL), fakeContext(http)));

    expect(error.kind).toBe("not_found");
    expect(error.httpStatus).toBe(404);
  });

  it("maps the rest of the HTTP taxonomy", async () => {
    const cases: ReadonlyArray<readonly [number, ParseErrorKind]> = [
      [401, "not_found"],
      [403, "not_found"],
      [410, "not_found"],
      [429, "rate_limited"],
      [400, "unsupported"],
      [500, "network"],
    ];

    for (const [status, kind] of cases) {
      const http = createFakeHttp(() => ({ status, body: "oops" }));
      const parser = new YoutubeParser();

      const error = await captureParseError(
        parser.fetchMeta(new URL(WATCH_URL), fakeContext(http)),
      );

      expect(error.kind).toBe(kind);
      expect(error.httpStatus).toBe(status);
    }
  });

  it("throws Unsupported without a request when the URL is not a video", async () => {
    const http = createFakeHttp(() => ({ status: 200, body: OEMBED_BODY }));
    const parser = new YoutubeParser();

    const error = await captureParseError(
      parser.fetchMeta(new URL("https://www.youtube.com/@somechannel"), fakeContext(http)),
    );

    expect(error.kind).toBe("unsupported");
    expect(error.httpStatus).toBeNull();
    expect(http.calls).toEqual([]);
  });

  it("wraps transport failures as Network", async () => {
    const http = createFakeHttp(() => {
      throw new Error("DNS failure");
    });
    const parser = new YoutubeParser();

    const error = await captureParseError(parser.fetchMeta(new URL(WATCH_URL), fakeContext(http)));

    expect(error.kind).toBe("network");
    expect(error.httpStatus).toBeNull();
  });

  it("treats an unparseable 2xx payload as Unsupported", async () => {
    const http = createFakeHttp(() => ({ status: 200, body: "not json" }));
    const parser = new YoutubeParser();

    const error = await captureParseError(parser.fetchMeta(new URL(WATCH_URL), fakeContext(http)));

    expect(error.kind).toBe("unsupported");
    expect(error.httpStatus).toBeNull();
  });
});
