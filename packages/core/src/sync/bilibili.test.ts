import { describe, expect, it } from "vitest";

import { createFakeHttp } from "../testing/fakeHttp";
import { BilibiliError } from "../bilibili/errors";
import type { BilibiliCredentials } from "../bilibili/cookies";
import {
  FAV_PAGE_DELAY_MS,
  FAV_PAGE_SIZE,
  IMPORTED_UNTITLED,
  bilibiliIdFromLink,
  fetchFavoritePage,
  importFavoriteFolder,
  isInvalidFavoriteAttr,
  listFavoriteFolders,
  mapFavoriteMedia,
} from "./bilibili";

const CREDENTIALS: BilibiliCredentials = {
  sessData: "sess%2Cvalue",
  biliJct: "jctvalue",
  dedeUserId: "12345",
};

const FOLDER = { id: 987, title: "默认收藏夹", media_count: 288 };

const MEDIA = {
  id: 987654,
  bvid: "BV1xx411c7mD",
  title: "  测试标题  ",
  cover: "//i0.hdslb.com/bfs/archive/cover.jpg",
  intro: "简介\n第二行",
  duration: 123,
  attr: 0,
  fav_time: 1700000000,
  upper: { mid: 1, name: "UP主" },
  link: "https://www.bilibili.com/video/BV1xx411c7mD",
};

function folderBody(list: unknown, data: unknown = undefined): string {
  return JSON.stringify({
    code: 0,
    message: "0",
    data: data === undefined ? { count: 1, list } : data,
  });
}

function pageBody(
  medias: unknown,
  hasMore: boolean | undefined,
  data: unknown = undefined,
): string {
  return JSON.stringify({
    code: 0,
    message: "0",
    data:
      data === undefined
        ? {
            info: { id: FOLDER.id, title: FOLDER.title, media_count: FOLDER.media_count },
            medias,
            has_more: hasMore,
          }
        : data,
  });
}

function recorderSleep(): { sleep: (ms: number) => Promise<void>; calls: number[] } {
  const calls: number[] = [];
  return {
    calls,
    sleep: async (ms: number): Promise<void> => {
      calls.push(ms);
    },
  };
}

async function captureBilibiliError(promise: Promise<unknown>): Promise<BilibiliError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof BilibiliError) {
      return error;
    }
    throw error;
  }
  throw new Error("expected BilibiliError");
}

describe("listFavoriteFolders", () => {
  it("maps id/title/media_count and uses a plain cookie (no WBI params)", async () => {
    let sentCookie = "";
    const http = createFakeHttp((_url, init) => {
      sentCookie = init?.headers?.Cookie ?? "";
      return { status: 200, body: folderBody([FOLDER]) };
    });

    const folders = await listFavoriteFolders(http, CREDENTIALS);

    expect(folders).toEqual([{ mediaId: "987", title: "默认收藏夹", mediaCount: 288 }]);
    expect(sentCookie).toContain("SESSDATA=sess%2Cvalue");
    expect(http.calls[0]).toContain("up_mid=12345");
    expect(http.calls[0]).toContain("platform=web");
    expect(http.calls[0]).not.toContain("w_rid");
    expect(http.calls[0]).not.toContain("wts=");
  });

  it("turns data:null into unauthorized, never into an empty folder list", async () => {
    const http = createFakeHttp(() => ({ status: 200, body: folderBody(null, null) }));

    const error = await captureBilibiliError(listFavoriteFolders(http, CREDENTIALS));

    expect(error.kind).toBe("unauthorized");
    expect(error.message).toContain("data is null");
  });

  it("turns a null list into an empty array (logged-in account without folders)", async () => {
    const http = createFakeHttp(() => ({
      status: 200,
      body: folderBody(null, { count: 0, list: null }),
    }));

    await expect(listFavoriteFolders(http, CREDENTIALS)).resolves.toEqual([]);
  });

  it("classifies an API risk-control code as rate limited after the backoff", async () => {
    const slept = recorderSleep();
    const http = createFakeHttp(() => ({
      status: 200,
      body: JSON.stringify({ code: -352, message: "风控校验失败", data: null }),
    }));

    const error = await captureBilibiliError(
      listFavoriteFolders(http, CREDENTIALS, { sleep: slept.sleep }),
    );
    expect(error.kind).toBe("rate_limited");
    expect(http.calls).toHaveLength(3);
    expect(slept.calls).toEqual([2000, 4000]);
  });
});

describe("mapFavoriteMedia (IMPORT-BILIBILI §2 field mapping)", () => {
  it("maps every field and drops the fav_time seconds/ms mismatch", () => {
    expect(mapFavoriteMedia(MEDIA)).toEqual({
      platform: "bilibili",
      bvid: "BV1xx411c7mD",
      url: "https://www.bilibili.com/video/BV1xx411c7mD",
      rawUrl: "https://www.bilibili.com/video/BV1xx411c7mD",
      title: "测试标题",
      coverUrl: "https://i0.hdslb.com/bfs/archive/cover.jpg",
      intro: "简介\n第二行",
      durationSec: 123,
      authorName: "UP主",
      favTimeMs: 1700000000000,
      contentType: "video",
      invalid: false,
    });
  });

  it("marks attr != 0 as invalid without dropping the item", () => {
    const item = mapFavoriteMedia({ ...MEDIA, attr: 2 });
    expect(item?.invalid).toBe(true);
    expect(isInvalidFavoriteAttr(0)).toBe(false);
    expect(isInvalidFavoriteAttr(null)).toBe(false);
    expect(isInvalidFavoriteAttr(9)).toBe(true);
  });

  it("falls back to link then to av<aid> when bvid is missing", () => {
    const withoutBvid = mapFavoriteMedia({
      ...MEDIA,
      bvid: "",
      bv_id: "",
      link: "https://www.bilibili.com/video/BV1yy411c7mE",
    });
    expect(withoutBvid?.bvid).toBe("BV1yy411c7mE");

    const fromAvLink = mapFavoriteMedia({
      ...MEDIA,
      bvid: "",
      link: "https://www.bilibili.com/video/av123456",
    });
    expect(fromAvLink?.bvid).toBe("av123456");
    expect(fromAvLink?.url).toBe("https://www.bilibili.com/video/av123456");
    expect(fromAvLink?.rawUrl).toBe("https://www.bilibili.com/video/av123456");

    const fromAid = mapFavoriteMedia({ ...MEDIA, bvid: "", link: "" });
    expect(fromAid?.bvid).toBe("av987654");

    expect(bilibiliIdFromLink("https://b23.tv/abc")).toBeNull();
    expect(mapFavoriteMedia({ ...MEDIA, id: 0, bvid: "", link: "" })).toBeNull();
  });

  it("uses the fallback title and nulls blank optional fields", () => {
    const item = mapFavoriteMedia({
      ...MEDIA,
      title: "   ",
      intro: "   ",
      cover: null,
      duration: -1,
      fav_time: 0,
      upper: null,
    });
    expect(item?.title).toBe(IMPORTED_UNTITLED);
    expect(item?.intro).toBeNull();
    expect(item?.coverUrl).toBeNull();
    expect(item?.durationSec).toBeNull();
    expect(item?.favTimeMs).toBeNull();
    expect(item?.authorName).toBeNull();
  });

  it("truncates a huge intro to the 20 KB body budget", () => {
    const item = mapFavoriteMedia({ ...MEDIA, intro: "中".repeat(10000) });
    expect(item?.intro).not.toBeNull();
    const bytes = new TextEncoder().encode(item?.intro ?? "").length;
    expect(bytes).toBeLessThanOrEqual(20 * 1024);
  });
});

describe("fetchFavoritePage", () => {
  it("requests pn/ps=20 and reads has_more", async () => {
    const http = createFakeHttp(() => ({ status: 200, body: pageBody([MEDIA], true) }));

    const page = await fetchFavoritePage(http, CREDENTIALS, "987", 2);

    expect(page.pageNumber).toBe(2);
    expect(page.hasMore).toBe(true);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.bvid).toBe(MEDIA.bvid);
    expect(http.calls[0]).toContain("media_id=987");
    expect(http.calls[0]).toContain("pn=2");
    expect(http.calls[0]).toContain("ps=" + String(FAV_PAGE_SIZE));
    expect(http.calls[0]).not.toContain("w_rid");
  });

  it("treats data:null as expired login", async () => {
    const http = createFakeHttp(() => ({ status: 200, body: pageBody(null, false, null) }));

    const error = await captureBilibiliError(fetchFavoritePage(http, CREDENTIALS, "987", 1));
    expect(error.kind).toBe("unauthorized");
  });

  it("treats a null medias array as an empty page", async () => {
    const http = createFakeHttp(() => ({ status: 200, body: pageBody(null, false) }));

    const page = await fetchFavoritePage(http, CREDENTIALS, "987", 1);
    expect(page.items).toEqual([]);
    expect(page.hasMore).toBe(false);
  });

  it("rejects a payload without a boolean has_more instead of guessing the end", async () => {
    const http = createFakeHttp(() => ({ status: 200, body: pageBody([MEDIA], undefined) }));

    const error = await captureBilibiliError(fetchFavoritePage(http, CREDENTIALS, "987", 1));
    expect(error.kind).toBe("payload");
    expect(error.message).toContain("has_more");
  });
});

describe("rate-limit backoff", () => {
  it("retries HTTP 412 twice with 2 s then 4 s, then succeeds", async () => {
    const slept = recorderSleep();
    let calls = 0;
    const http = createFakeHttp(() => {
      calls += 1;
      if (calls <= 2) {
        return { status: calls === 1 ? 412 : 429, body: "" };
      }
      return { status: 200, body: pageBody([MEDIA], false) };
    });

    const page = await fetchFavoritePage(http, CREDENTIALS, "987", 1, {
      sleep: slept.sleep,
    });

    expect(page.items).toHaveLength(1);
    expect(http.calls).toHaveLength(3);
    expect(slept.calls).toEqual([2000, 4000]);
  });

  it("surfaces rate_limited after the two retries are exhausted", async () => {
    const slept = recorderSleep();
    const http = createFakeHttp(() => ({ status: 412, body: "" }));

    const error = await captureBilibiliError(
      fetchFavoritePage(http, CREDENTIALS, "987", 1, { sleep: slept.sleep }),
    );

    expect(error.kind).toBe("rate_limited");
    expect(http.calls).toHaveLength(3);
    expect(slept.calls).toEqual([2000, 4000]);
  });

  it("can disable the retry for a caller that wants to pause immediately", async () => {
    const slept = recorderSleep();
    const http = createFakeHttp(() => ({ status: 429, body: "" }));

    await expect(
      fetchFavoritePage(http, CREDENTIALS, "987", 1, {
        sleep: slept.sleep,
        rateLimitRetries: 0,
      }),
    ).rejects.toBeInstanceOf(BilibiliError);
    expect(http.calls).toHaveLength(1);
    expect(slept.calls).toEqual([]);
  });

  it("classifies a transport failure as network", async () => {
    const http = createFakeHttp(() => {
      throw new Error("offline");
    });

    const error = await captureBilibiliError(fetchFavoritePage(http, CREDENTIALS, "987", 1));
    expect(error.kind).toBe("network");
  });
});

describe("importFavoriteFolder (has_more drives pagination)", () => {
  it("fetches page 1 and 2, sleeps only between pages, and stops on has_more=false", async () => {
    const slept = recorderSleep();
    const order: number[] = [];
    const http = createFakeHttp((url) => {
      const page = url.includes("pn=2") ? 2 : 1;
      order.push(page);
      return {
        status: 200,
        body: pageBody(page === 1 ? [MEDIA] : [{ ...MEDIA, bvid: "BV1yy411c7mE" }], page === 1),
      };
    });

    const pages: number[] = [];
    const summary = await importFavoriteFolder(http, CREDENTIALS, "987", {
      sleep: slept.sleep,
      onPage: (page) => {
        pages.push(page.items.length);
      },
    });

    expect(summary).toEqual({
      pagesFetched: 2,
      itemsFetched: 2,
      hasMore: false,
      cancelled: false,
    });
    expect(order).toEqual([1, 2]);
    expect(pages).toEqual([1, 1]);
    expect(slept.calls).toEqual([FAV_PAGE_DELAY_MS]);
  });

  it("walks a 288-item folder in 15 pages and stops at the last has_more=false", async () => {
    const slept = recorderSleep();
    const http = createFakeHttp((url) => {
      const match = /[?&]pn=(\d+)/.exec(url);
      const page = match === null ? 0 : Number(match[1]);
      const start = (page - 1) * FAV_PAGE_SIZE;
      const count = Math.max(0, Math.min(FAV_PAGE_SIZE, 288 - start));
      const medias = Array.from({ length: count }, (_, index) => ({
        ...MEDIA,
        bvid: "BV1xx411c7" + (start + index).toString(36).padStart(2, "0"),
      }));
      return {
        status: 200,
        body: pageBody(medias, start + count < 288),
      };
    });

    const summary = await importFavoriteFolder(http, CREDENTIALS, "987", {
      sleep: slept.sleep,
    });

    expect(summary).toEqual({
      pagesFetched: 15,
      itemsFetched: 288,
      hasMore: false,
      cancelled: false,
    });
    expect(http.calls).toHaveLength(15);
    expect(http.calls[14]).toContain("pn=15");
    expect(slept.calls).toEqual(new Array(14).fill(FAV_PAGE_DELAY_MS));
  });

  it("starts at a resume page", async () => {
    const http = createFakeHttp(() => ({ status: 200, body: pageBody([MEDIA], false) }));

    await importFavoriteFolder(http, CREDENTIALS, "987", { startPage: 4, sleep: async () => {} });

    expect(http.calls[0]).toContain("pn=4");
  });

  it("honours cancellation between pages without another request", async () => {
    const slept = recorderSleep();
    const http = createFakeHttp(() => ({
      status: 200,
      body: pageBody([MEDIA], true),
    }));
    let pages = 0;

    const summary = await importFavoriteFolder(http, CREDENTIALS, "987", {
      sleep: slept.sleep,
      isCancelled: () => pages >= 1,
      onPage: () => {
        pages += 1;
      },
    });

    expect(summary).toEqual({
      pagesFetched: 1,
      itemsFetched: 1,
      hasMore: true,
      cancelled: true,
    });
    expect(http.calls).toHaveLength(1);
  });

  it("propagates a rate limit pause so the caller can offer 稍后继续", async () => {
    const slept = recorderSleep();
    const http = createFakeHttp(() => ({ status: 412, body: "" }));

    const error = await captureBilibiliError(
      importFavoriteFolder(http, CREDENTIALS, "987", { sleep: slept.sleep }),
    );
    expect(error.kind).toBe("rate_limited");
  });
});
