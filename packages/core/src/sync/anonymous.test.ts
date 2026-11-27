import { describe, expect, it } from "vitest";

import { createFakeHttp } from "../testing/fakeHttp";
import { BilibiliError } from "../bilibili/errors";
import type { BilibiliCredentials } from "../bilibili/cookies";
import {
  BilibiliFolderPrivateError,
  FAV_PAGE_DELAY_MS,
  FAV_PAGE_SIZE,
  fetchAnonymousFavoritePage,
  fetchFavoritePageWithFolder,
  fetchFolderAnonymously,
  isBilibiliFolderPrivate,
} from "./bilibili";

const CREDENTIALS: BilibiliCredentials = {
  sessData: "sess%2Cvalue",
  biliJct: "jctvalue",
  dedeUserId: "12345",
};

const FOLDER = { id: 288, title: "我的收藏夹", media_count: 288 };

const MEDIA = {
  id: 987654,
  bvid: "BV1xx411c7mD",
  title: "测试标题",
  cover: "//i0.hdslb.com/bfs/archive/cover.jpg",
  intro: "简介",
  duration: 123,
  attr: 0,
  fav_time: 1700000000,
  upper: { mid: 1, name: "UP主" },
  link: "https://www.bilibili.com/video/BV1xx411c7mD",
};

function pageBody(medias: unknown, hasMore: boolean, info: unknown = FOLDER): string {
  return JSON.stringify({
    code: 0,
    message: "0",
    data: { info, medias, has_more: hasMore },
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

describe("fetchAnonymousFavoritePage (no Cookie)", () => {
  it("requests pn/ps=20 with only Accept + Referer and maps the folder info", async () => {
    let sentHeaders: Readonly<Record<string, string>> | undefined;
    const http = createFakeHttp((_url, init) => {
      sentHeaders = init?.headers;
      return { status: 200, body: pageBody([MEDIA], true) };
    });

    const page = await fetchAnonymousFavoritePage("288", http, 2);

    expect(page.pageNumber).toBe(2);
    expect(page.hasMore).toBe(true);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.bvid).toBe(MEDIA.bvid);
    expect(page.folder).toEqual({ mediaId: "288", title: "我的收藏夹", mediaCount: 288 });
    expect(sentHeaders?.Cookie).toBeUndefined();
    expect(sentHeaders?.Referer).toContain("bilibili.com");
    expect(http.calls[0]).toContain("media_id=288");
    expect(http.calls[0]).toContain("pn=2");
    expect(http.calls[0]).toContain("ps=" + String(FAV_PAGE_SIZE));
    expect(http.calls[0]).not.toContain("w_rid");
  });

  it("turns a non-zero API code into 'folder is not public', not 'session expired'", async () => {
    const http = createFakeHttp(() => ({
      status: 200,
      body: JSON.stringify({ code: -403, message: "访问权限不足", data: null }),
    }));

    const error = await captureBilibiliError(fetchAnonymousFavoritePage("288", http, 1));

    expect(error).toBeInstanceOf(BilibiliFolderPrivateError);
    expect(isBilibiliFolderPrivate(error)).toBe(true);
    expect(error.kind).toBe("api");
    expect(error.apiCode).toBe(-403);
    expect(http.calls).toHaveLength(1);
  });

  it("treats code 0 with data:null as 'not public'", async () => {
    const http = createFakeHttp(() => ({
      status: 200,
      body: JSON.stringify({ code: 0, message: "0", data: null }),
    }));

    const error = await captureBilibiliError(fetchAnonymousFavoritePage("288", http, 1));
    expect(isBilibiliFolderPrivate(error)).toBe(true);
  });

  it("also detects code 0 with a private state flag or a count it cannot page", async () => {
    const stateHttp = createFakeHttp(() => ({
      status: 200,
      body: pageBody([MEDIA], false, { ...FOLDER, state: 1 }),
    }));
    const stateError = await captureBilibiliError(fetchAnonymousFavoritePage("288", stateHttp, 1));
    expect(isBilibiliFolderPrivate(stateError)).toBe(true);

    const hiddenHttp = createFakeHttp(() => ({
      status: 200,
      body: pageBody([], false, { id: 288, title: "隐藏", media_count: 12 }),
    }));
    const hiddenError = await captureBilibiliError(
      fetchAnonymousFavoritePage("288", hiddenHttp, 1),
    );
    expect(isBilibiliFolderPrivate(hiddenError)).toBe(true);
  });

  it("keeps an empty public folder as an empty page with media_count 0", async () => {
    const http = createFakeHttp(() => ({
      status: 200,
      body: pageBody([], false, { id: 288, title: "空收藏夹", media_count: 0 }),
    }));

    const page = await fetchAnonymousFavoritePage("288", http, 1);
    expect(page.items).toEqual([]);
    expect(page.hasMore).toBe(false);
    expect(page.folder).toEqual({ mediaId: "288", title: "空收藏夹", mediaCount: 0 });
  });

  it("retries 412 twice with 2 s / 4 s before succeeding", async () => {
    const slept = recorderSleep();
    let calls = 0;
    const http = createFakeHttp(() => {
      calls += 1;
      if (calls <= 2) {
        return { status: calls === 1 ? 412 : 429 };
      }
      return { status: 200, body: pageBody([MEDIA], false) };
    });

    const page = await fetchAnonymousFavoritePage("288", http, 1, { sleep: slept.sleep });

    expect(page.items).toHaveLength(1);
    expect(http.calls).toHaveLength(3);
    expect(slept.calls).toEqual([2000, 4000]);
  });
});

describe("fetchFavoritePageWithFolder (signed preview)", () => {
  it("sends the cookie and returns the folder info", async () => {
    let sentCookie = "";
    const http = createFakeHttp((_url, init) => {
      sentCookie = init?.headers?.Cookie ?? "";
      return { status: 200, body: pageBody([MEDIA], false) };
    });

    const page = await fetchFavoritePageWithFolder(http, CREDENTIALS, "288", 1);

    expect(sentCookie).toContain("SESSDATA=sess%2Cvalue");
    expect(page.folder?.title).toBe("我的收藏夹");
    expect(page.folder?.mediaCount).toBe(288);
  });
});

describe("fetchFolderAnonymously (has_more drives pagination)", () => {
  it("walks a 288-item folder in 15 pages without ever sending a Cookie", async () => {
    const slept = recorderSleep();
    const cookies: Array<string | undefined> = [];
    const http = createFakeHttp((url, init) => {
      cookies.push(init?.headers?.Cookie);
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

    const summary = await fetchFolderAnonymously("288", http, { sleep: slept.sleep });

    expect(summary).toEqual({
      pagesFetched: 15,
      itemsFetched: 288,
      hasMore: false,
      cancelled: false,
    });
    expect(http.calls).toHaveLength(15);
    expect(http.calls[14]).toContain("pn=15");
    expect(slept.calls).toEqual(new Array(14).fill(FAV_PAGE_DELAY_MS));
    expect(cookies.every((cookie) => cookie === undefined)).toBe(true);
  });

  it("stops on has_more=false and does not sleep after the last page", async () => {
    const slept = recorderSleep();
    const http = createFakeHttp(() => ({ status: 200, body: pageBody([MEDIA], false) }));

    const summary = await fetchFolderAnonymously("288", http, { sleep: slept.sleep });

    expect(summary.pagesFetched).toBe(1);
    expect(summary.itemsFetched).toBe(1);
    expect(slept.calls).toEqual([]);
  });

  it("propagates the 'not public' error so the runner can offer the public-folder guidance", async () => {
    const http = createFakeHttp(() => ({
      status: 200,
      body: JSON.stringify({ code: -403, message: "访问权限不足", data: null }),
    }));

    const error = await captureBilibiliError(fetchFolderAnonymously("288", http));
    expect(isBilibiliFolderPrivate(error)).toBe(true);
  });

  it("honours cancellation between pages", async () => {
    const slept = recorderSleep();
    const http = createFakeHttp(() => ({ status: 200, body: pageBody([MEDIA], true) }));
    let pages = 0;

    const summary = await fetchFolderAnonymously("288", http, {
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
});
