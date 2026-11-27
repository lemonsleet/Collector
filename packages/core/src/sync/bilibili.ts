import type { HttpClient } from "../parsers/types";
import { isRecord, readNumber, readString } from "../parsers/json";
import { normalizeBodyText } from "../parsers/text";
import { normalizeRemoteImageUrl } from "../parsers/errors";
import {
  BILIBILI_API_BASE,
  BILIBILI_REFERER,
  BilibiliError,
  buildBilibiliCookie,
  getBilibiliJson,
  isBilibiliRateLimited,
  readEnvelope,
  requireData,
  requireRecord,
} from "../bilibili";
import type { BilibiliCredentials } from "../bilibili";

/**
 * Read-only Bilibili favorite import (IMPORT-BILIBILI §1-§3, M0-VERIFICATION §10).
 *
 * The fav endpoints need a plain SESSDATA cookie and no WBI signature. The only
 * write the chain performs is local; nothing here can modify the platform.
 *
 * Rate control is part of the contract, not the caller's job: pages are fetched
 * serially with a 1.5 s gap, and HTTP 412/429 (or the risk-control API codes) get
 * two exponential backoffs before the caller is told to pause.
 */

/** Page size fixed by the plan; the API's own default is 20. */
export const FAV_PAGE_SIZE = 20;

/** 1.5 s between pages (IMPORT-BILIBILI §1: 20 req / 20 min triggers 412). */
export const FAV_PAGE_DELAY_MS = 1_500;

/** First backoff step after 412/429; doubles per retry (2 s, then 4 s). */
export const FAV_RATE_LIMIT_BASE_DELAY_MS = 2_000;

/** Two backoff retries, then the import pauses and offers "稍后继续". */
export const FAV_RATE_LIMIT_RETRIES = 2;

/** Fallback title for a media row whose title is blank. */
export const IMPORTED_UNTITLED = "无标题视频";

export interface BilibiliFavoriteFolder {
  readonly mediaId: string;
  readonly title: string;
  readonly mediaCount: number;
}

/**
 * One favorite as the importer needs it (IMPORT-BILIBILI §2). Field names follow
 * the local item column they map to, except `invalid` which stays a flag: an
 * attr != 0 entry is still imported, it is just reported as 已失效.
 */
export interface ImportedItem {
  readonly platform: "bilibili";
  readonly bvid: string;
  /** Canonical URL rebuilt from the id (never the short link). */
  readonly url: string;
  /** Original `link` field; kept for url_raw provenance. */
  readonly rawUrl: string;
  readonly title: string;
  readonly coverUrl: string | null;
  readonly intro: string | null;
  readonly durationSec: number | null;
  readonly authorName: string | null;
  /** fav_time in epoch milliseconds (the API sends seconds). */
  readonly favTimeMs: number | null;
  readonly contentType: "video";
  /** attr != 0: the video is gone / private. Never blocks the batch. */
  readonly invalid: boolean;
}

export interface BilibiliFavoritePage {
  readonly pageNumber: number;
  readonly items: readonly ImportedItem[];
  readonly hasMore: boolean;
}

/** Transport pacing knobs; tests inject `sleep` so no test waits for real. */
export interface BilibiliRequestOptions {
  readonly sleep?: (ms: number) => Promise<void>;
  readonly rateLimitRetries?: number;
  readonly rateLimitBaseDelayMs?: number;
}

export interface ImportFavoritesOptions extends BilibiliRequestOptions {
  readonly pageDelayMs?: number;
  /** First page to fetch; 1 unless resuming from a persisted cursor. */
  readonly startPage?: number;
  /** Checked between pages; returning true stops before the next request. */
  readonly isCancelled?: () => boolean;
  /** Awaited before the next page, so the caller can persist before the gap. */
  readonly onPage?: (page: BilibiliFavoritePage) => void | Promise<void>;
}

export interface ImportFavoritesSummary {
  readonly pagesFetched: number;
  readonly itemsFetched: number;
  /** True when the last fetched page said there is more (paused/cancelled). */
  readonly hasMore: boolean;
  readonly cancelled: boolean;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function readBoolean(source: Record<string, unknown>, key: string): boolean | null {
  const value = source[key];
  return typeof value === "boolean" ? value : null;
}

/** One request, retried twice on 412/429 with 2 s / 4 s backoff. */
async function withRateLimitRetry<T>(
  task: () => Promise<T>,
  options: BilibiliRequestOptions,
): Promise<T> {
  const retries = options.rateLimitRetries ?? FAV_RATE_LIMIT_RETRIES;
  const baseDelay = options.rateLimitBaseDelayMs ?? FAV_RATE_LIMIT_BASE_DELAY_MS;
  const sleep = options.sleep ?? defaultSleep;
  let attempt = 0;
  for (;;) {
    try {
      return await task();
    } catch (error) {
      if (!isBilibiliRateLimited(error) || attempt >= retries) {
        throw error;
      }
      attempt += 1;
      await sleep(baseDelay * 2 ** (attempt - 1));
    }
  }
}

function apiHeaders(credentials: BilibiliCredentials): Readonly<Record<string, string>> {
  return {
    Accept: "application/json",
    Referer: BILIBILI_REFERER,
    Cookie: buildBilibiliCookie(credentials),
  };
}

/**
 * Favorite folders of the signed-in account (title + media_count).
 *
 * data:null means the session is gone and raises `unauthorized`; it is never
 * turned into an empty list (ARCHITECTURE §4.2 实现坑).
 */
export async function listFavoriteFolders(
  http: HttpClient,
  credentials: BilibiliCredentials,
  options: BilibiliRequestOptions = {},
): Promise<BilibiliFavoriteFolder[]> {
  return withRateLimitRetry(async () => {
    const response = await getBilibiliJson(
      http,
      BILIBILI_API_BASE +
        "/x/v3/fav/folder/created/list-all?up_mid=" +
        encodeURIComponent(credentials.dedeUserId) +
        "&platform=web",
      "Bilibili favorite folders",
      { headers: apiHeaders(credentials) },
    );
    const envelope = readEnvelope(response.body, "Bilibili favorite folders");
    const data = requireRecord(
      requireData(envelope.data, "Bilibili favorite folders"),
      "Bilibili favorite folders",
    );
    const rawList = data.list;
    if (rawList === null || rawList === undefined) {
      return [];
    }
    if (!Array.isArray(rawList)) {
      throw new BilibiliError("payload", "Bilibili favorite folders: list is not an array");
    }
    const folders: BilibiliFavoriteFolder[] = [];
    for (const entry of rawList) {
      const folder = mapFavoriteFolder(entry);
      if (folder !== null) {
        folders.push(folder);
      }
    }
    return folders;
  }, options);
}

/** One folder row; exported so the app's "recently imported" label can reuse it. */
export function mapFavoriteFolder(raw: unknown): BilibiliFavoriteFolder | null {
  if (!isRecord(raw)) {
    return null;
  }
  const id = readNumber(raw, "id");
  if (id === null || id <= 0) {
    return null;
  }
  const title = readString(raw, "title") ?? "未命名收藏夹";
  const count = readNumber(raw, "media_count");
  return {
    mediaId: String(id),
    title,
    mediaCount: count !== null && count > 0 ? count : 0,
  };
}

/**
 * One page of favorites, `has_more` included. HTTP errors are retried on 412/429;
 * a page-level `data:null` raises `unauthorized` immediately.
 */
export async function fetchFavoritePage(
  http: HttpClient,
  credentials: BilibiliCredentials,
  mediaId: string,
  pageNumber: number,
  options: BilibiliRequestOptions = {},
): Promise<BilibiliFavoritePage> {
  const page = Math.max(1, Math.trunc(pageNumber));
  return withRateLimitRetry(async () => {
    const response = await getBilibiliJson(
      http,
      BILIBILI_API_BASE +
        "/x/v3/fav/resource/list?media_id=" +
        encodeURIComponent(mediaId) +
        "&pn=" +
        String(page) +
        "&ps=" +
        String(FAV_PAGE_SIZE) +
        "&platform=web",
      "Bilibili favorite page " + page,
      { headers: apiHeaders(credentials) },
    );
    const envelope = readEnvelope(response.body, "Bilibili favorite page " + page);
    const data = requireRecord(
      requireData(envelope.data, "Bilibili favorite page " + page),
      "Bilibili favorite page " + page,
    );

    const rawMedias = data.medias;
    if (rawMedias !== null && rawMedias !== undefined && !Array.isArray(rawMedias)) {
      throw new BilibiliError(
        "payload",
        "Bilibili favorite page " + page + ": medias is not an array",
      );
    }
    const medias = Array.isArray(rawMedias) ? rawMedias : [];

    // has_more is the only end condition in the plan; a missing flag is a
    // contract break, not "stop here", because guessing could silently truncate.
    const hasMore = readBoolean(data, "has_more");
    if (hasMore === null) {
      throw new BilibiliError(
        "payload",
        "Bilibili favorite page " + page + ": payload has no boolean has_more",
      );
    }

    const items: ImportedItem[] = [];
    for (const raw of medias) {
      const item = mapFavoriteMedia(raw);
      if (item !== null) {
        items.push(item);
      }
    }
    return { pageNumber: page, items, hasMore };
  }, options);
}

/**
 * Pagination loop shared by the app runner: pn increases from `startPage`, stops
 * on has_more=false, and sleeps between pages (never after the last one).
 */
export async function importFavoriteFolder(
  http: HttpClient,
  credentials: BilibiliCredentials,
  mediaId: string,
  options: ImportFavoritesOptions = {},
): Promise<ImportFavoritesSummary> {
  const sleep = options.sleep ?? defaultSleep;
  const pageDelayMs = options.pageDelayMs ?? FAV_PAGE_DELAY_MS;
  const isCancelled = options.isCancelled ?? (() => false);
  const startPage = Math.max(1, Math.trunc(options.startPage ?? 1));

  let pagesFetched = 0;
  let itemsFetched = 0;
  let hasMore = false;

  for (let page = startPage; ; page += 1) {
    if (isCancelled()) {
      return { pagesFetched, itemsFetched, hasMore, cancelled: true };
    }
    const result = await fetchFavoritePage(http, credentials, mediaId, page, options);
    pagesFetched += 1;
    itemsFetched += result.items.length;
    hasMore = result.hasMore;
    if (options.onPage !== undefined) {
      await options.onPage(result);
    }
    if (!result.hasMore) {
      return { pagesFetched, itemsFetched, hasMore: false, cancelled: false };
    }
    if (isCancelled()) {
      return { pagesFetched, itemsFetched, hasMore: true, cancelled: true };
    }
    await sleep(pageDelayMs);
  }
}

const BV_ID_RE = /^BV[0-9A-Za-z]{10}$/;
const LINK_ID_RE = /\/video\/(BV[0-9A-Za-z]{10}|av[0-9]+)/i;

/** Pull a BV id out of the `link` field when the dedicated fields are empty. */
export function bilibiliIdFromLink(link: string | null): string | null {
  if (link === null) {
    return null;
  }
  const match = LINK_ID_RE.exec(link);
  if (match === null) {
    return null;
  }
  const id = match[1] ?? "";
  return id.toLowerCase().startsWith("av") ? id.toLowerCase() : id;
}

/** True when the numeric `attr` marks the media as gone/private (attr != 0). */
export function isInvalidFavoriteAttr(attr: number | null): boolean {
  return attr !== null && attr !== 0;
}

/**
 * Map one fav media row (IMPORT-BILIBILI §2). Returns null only when the row has
 * no usable id at all.
 *
 * bvid/bv_id are the dedupe key; attr != 0 marks 已失效 but the row is kept so the
 * user still sees what used to be there.
 */
export function mapFavoriteMedia(raw: unknown): ImportedItem | null {
  if (!isRecord(raw)) {
    return null;
  }
  const aid = readNumber(raw, "id");
  const attr = readNumber(raw, "attr");
  const directBvid = readString(raw, "bvid") ?? readString(raw, "bv_id");
  const linkId = bilibiliIdFromLink(readString(raw, "link"));

  let sourceItemId: string | null = null;
  if (directBvid !== null && BV_ID_RE.test(directBvid)) {
    sourceItemId = directBvid;
  } else if (linkId !== null) {
    sourceItemId = linkId;
  } else if (aid !== null && aid > 0) {
    // Deleted/invalid rows sometimes lose the BV id but keep the aid; av<id> is
    // still a resolvable Bilibili URL, so the entry is not thrown away.
    sourceItemId = "av" + String(aid);
  }
  if (sourceItemId === null) {
    return null;
  }

  const upper = isRecord(raw.upper) ? raw.upper : null;
  const favTime = readNumber(raw, "fav_time");
  const duration = readNumber(raw, "duration");
  const canonicalUrl = "https://www.bilibili.com/video/" + sourceItemId;
  const rawLink = readString(raw, "link");

  return {
    platform: "bilibili",
    bvid: sourceItemId,
    url: canonicalUrl,
    rawUrl: rawLink ?? canonicalUrl,
    title: readString(raw, "title") ?? IMPORTED_UNTITLED,
    coverUrl: normalizeRemoteImageUrl(readString(raw, "cover")),
    intro: normalizeBodyText(readString(raw, "intro")),
    durationSec: duration !== null && duration >= 0 ? duration : null,
    authorName: upper === null ? null : readString(upper, "name"),
    favTimeMs: favTime !== null && favTime > 0 ? favTime * 1000 : null,
    contentType: "video",
    invalid: isInvalidFavoriteAttr(attr),
  };
}
