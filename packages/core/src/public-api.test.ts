import { describe, expect, it } from "vitest";

import * as core from "./index";
import { createFakeHttp } from "./testing/fakeHttp";

describe("public API surface (stage 6 A slice)", () => {
  it("exports canonicalization, IDN decoding and parser registry", () => {
    expect(typeof core.canonicalizeUrl).toBe("function");
    expect(typeof core.decodeHostname).toBe("function");
    expect(typeof core.extractBilibiliBvid).toBe("function");
    expect(typeof core.extractYoutubeVideoId).toBe("function");
    expect(typeof core.createParserRegistry).toBe("function");
    expect(typeof core.BilibiliParser).toBe("function");
    expect(typeof core.YoutubeParser).toBe("function");
    expect(typeof core.WebParser).toBe("function");
    expect(typeof core.ImageParser).toBe("function");
  });

  it("exports the platform registry", () => {
    expect(Array.isArray(core.BUILTIN_PLATFORMS)).toBe(true);
    expect(typeof core.resolvePlatform).toBe("function");
    expect(typeof core.findPlatformDef).toBe("function");
    expect(typeof core.parseUrlPatterns).toBe("function");
    expect(core.resolvePlatform("https://b23.tv/ToLLZTE")).toBe("bilibili");
  });

  it("exports the share-text helpers", () => {
    expect(typeof core.extractUrlFromShareText).toBe("function");
    expect(typeof core.deriveTitleFromShareText).toBe("function");
    expect(core.MAX_SHARE_TITLE_CHARS).toBe(120);
  });

  /**
   * The favorite-folder import surface (QR login, account sync, folder links,
   * QR encoding) was removed with the v2 requirement change: REQUIREMENTS-V2
   * §6.1 deletes auth / sync / qr / bilibili. This asserts the removal instead
   * of the exports, so re-adding one of them without a product decision fails
   * here rather than shipping silently.
   */
  it("no longer exports the removed import surface", () => {
    const surface = core as unknown as Record<string, unknown>;
    for (const name of [
      "generateBilibiliQrLogin",
      "pollBilibiliQrLogin",
      "verifyBilibiliLogin",
      "listFavoriteFolders",
      "fetchFavoritePage",
      "importFavoriteFolder",
      "mapFavoriteMedia",
      "fetchFolderAnonymously",
      "fetchAnonymousFavoritePage",
      "resolveBilibiliFolderLink",
      "parseBilibiliFolderLink",
      "BilibiliFolderPrivateError",
      "BilibiliFolderLinkError",
      "BilibiliError",
      "encodeQr",
      "BILIBILI_QR_POLL_INTERVAL_MS",
      "FAV_PAGE_SIZE",
    ]) {
      expect(surface[name], name + " must stay removed").toBeUndefined();
    }
  });

  it("works end to end through the barrel: share text -> canonical", async () => {
    const http = createFakeHttp(() => ({
      status: 302,
      headers: { location: "https://www.bilibili.com/video/BV1xx411c7mD?vd_source=abc" },
    }));

    const url = core.extractUrlFromShareText("字节拿大结果，你拿大红果 https://b23.tv/ToLLZTE");
    expect(url).toBe("https://b23.tv/ToLLZTE");

    const canonical = await core.canonicalizeUrl(url ?? "", { http });
    expect(canonical).toEqual({
      canonical: "https://www.bilibili.com/video/BV1xx411c7mD",
      platform: "bilibili",
      sourceItemId: "BV1xx411c7mD",
    });
    expect(core.deriveTitleFromShareText("字节拿大结果，你拿大红果 https://b23.tv/ToLLZTE")).toBe(
      "字节拿大结果，你拿大红果",
    );
  });
});
