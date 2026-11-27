import { describe, expect, it } from "vitest";

import { createFakeHttp } from "../testing/fakeHttp";
import {
  BilibiliFolderLinkError,
  parseBilibiliFolderLink,
  resolveBilibiliFolderLink,
} from "./folderLink";

const FOLDER_URL = "https://space.bilibili.com/123/favlist?fid=288&ftype=create";
const MEDIA_URL = "https://www.bilibili.com/medialist/detail/ml288";

async function captureLinkError(promise: Promise<unknown>): Promise<BilibiliFolderLinkError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof BilibiliFolderLinkError) {
      return error;
    }
    throw error;
  }
  throw new Error("expected BilibiliFolderLinkError");
}

describe("parseBilibiliFolderLink", () => {
  it("reads fid from a space favlist URL", () => {
    expect(parseBilibiliFolderLink(FOLDER_URL)).toEqual({
      kind: "folder",
      mediaId: "288",
      url: FOLDER_URL,
    });
  });

  it("reads the id from medialist and list URLs", () => {
    expect(parseBilibiliFolderLink(MEDIA_URL)).toEqual({
      kind: "folder",
      mediaId: "288",
      url: MEDIA_URL,
    });
    expect(parseBilibiliFolderLink("https://www.bilibili.com/list/ml123456?sid=1")).toMatchObject({
      kind: "folder",
      mediaId: "123456",
    });
  });

  it("accepts the old hash favlist layout and a bare numeric media_id", () => {
    expect(
      parseBilibiliFolderLink("https://space.bilibili.com/123#/favlist?fid=987"),
    ).toMatchObject({ kind: "folder", mediaId: "987" });
    expect(parseBilibiliFolderLink("  288  ")).toEqual({
      kind: "folder",
      mediaId: "288",
      url: null,
    });
  });

  it("extracts a b23.tv link out of Bilibili share text", () => {
    expect(parseBilibiliFolderLink("我的收藏夹 https://b23.tv/AbCdEf 分享")).toMatchObject({
      kind: "short_link",
    });
    expect(parseBilibiliFolderLink("b23.tv/AbCdEf")).toMatchObject({ kind: "short_link" });
  });

  it("reports video links distinctly from other non-folder links", () => {
    expect(parseBilibiliFolderLink("https://www.bilibili.com/video/BV1xx411c7mD")).toMatchObject({
      kind: "video",
    });
    expect(parseBilibiliFolderLink("https://example.com/favlist?fid=1")).toEqual({
      kind: "invalid",
    });
    expect(parseBilibiliFolderLink("这不是链接")).toEqual({ kind: "invalid" });
  });

  it("does not accept a favlist path without a usable fid", () => {
    expect(parseBilibiliFolderLink("https://space.bilibili.com/123/favlist")).toEqual({
      kind: "invalid",
    });
    expect(parseBilibiliFolderLink("https://space.bilibili.com/123/favlist?fid=abc")).toEqual({
      kind: "invalid",
    });
    expect(parseBilibiliFolderLink("https://www.bilibili.com/medialist/detail/ml0")).toEqual({
      kind: "invalid",
    });
  });
});

describe("resolveBilibiliFolderLink", () => {
  it("resolves a direct folder link without any HTTP request", async () => {
    const http = createFakeHttp(() => ({ status: 500 }));

    await expect(resolveBilibiliFolderLink(FOLDER_URL, http)).resolves.toEqual({
      mediaId: "288",
      url: FOLDER_URL,
    });
    expect(http.calls).toEqual([]);
  });

  it("resolves a bare media id without any HTTP request", async () => {
    const http = createFakeHttp(() => ({ status: 500 }));

    await expect(resolveBilibiliFolderLink("288", http)).resolves.toEqual({
      mediaId: "288",
      url: null,
    });
    expect(http.calls).toEqual([]);
  });

  it("expands a b23.tv redirect to a folder page", async () => {
    const http = createFakeHttp(() => ({ status: 200, url: FOLDER_URL }));

    await expect(resolveBilibiliFolderLink("https://b23.tv/AbCdEf", http)).resolves.toEqual({
      mediaId: "288",
      url: FOLDER_URL,
    });
    expect(http.calls).toEqual(["https://b23.tv/AbCdEf"]);
  });

  it("follows a Location header when the transport does not follow redirects", async () => {
    const http = createFakeHttp(() => ({
      status: 302,
      headers: { location: MEDIA_URL },
    }));

    await expect(resolveBilibiliFolderLink("https://b23.tv/AbCdEf", http)).resolves.toEqual({
      mediaId: "288",
      url: MEDIA_URL,
    });
  });

  it("says 'video, not folder' when the short link lands on a video", async () => {
    const videoUrl = "https://www.bilibili.com/video/BV1xx411c7mD?share_source=copy";
    const http = createFakeHttp(() => ({ status: 200, url: videoUrl }));

    const error = await captureLinkError(resolveBilibiliFolderLink("https://b23.tv/AbCdEf", http));
    expect(error.kind).toBe("video");
  });

  it("rejects a short link that lands on a non-folder Bilibili page", async () => {
    const http = createFakeHttp(() => ({
      status: 200,
      url: "https://space.bilibili.com/123",
    }));

    const error = await captureLinkError(resolveBilibiliFolderLink("https://b23.tv/AbCdEf", http));
    expect(error.kind).toBe("not_folder");
  });

  it("classifies a transport failure and a 412 short-link response", async () => {
    const offline = createFakeHttp(() => {
      throw new Error("offline");
    });
    const offlineError = await captureLinkError(
      resolveBilibiliFolderLink("https://b23.tv/AbCdEf", offline),
    );
    expect(offlineError.kind).toBe("network");

    const limited = createFakeHttp(() => ({ status: 412 }));
    const limitedError = await captureLinkError(
      resolveBilibiliFolderLink("https://b23.tv/AbCdEf", limited),
    );
    expect(limitedError.kind).toBe("rate_limited");
  });

  it("rejects a direct video link without a request", async () => {
    const http = createFakeHttp(() => ({ status: 500 }));

    const error = await captureLinkError(
      resolveBilibiliFolderLink("https://www.bilibili.com/video/BV1xx411c7mD", http),
    );
    expect(error.kind).toBe("video");
    expect(http.calls).toEqual([]);
  });
});
