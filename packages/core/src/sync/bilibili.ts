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
 * The public folder chain is cookie-free; the signed fallback (private folders)
 * still uses a plain SESSDATA cookie and no WBI signature. The only write the
 * chain performs is local; nothing here can modify the platform.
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

/**
 * A folder that answered a cookie-free request with a non-zero code or a null
 * data block. It is not an expired session: the public import path must show
 * "这个收藏夹不是公开的" and never push the user into the QR login (IMPORT-BILIBILI §7.3).
 */
export class BilibiliFolderPrivateError extends BilibiliError {
  constructor(label: string, apiCode: number | null = null) {
    super("api", label + ": folder is not public", { apiCode });
    this.name = "BilibiliFolderPrivateError";
  }
}

export function isBilibiliFolderPrivate(error: unknown): error is BilibiliFolderPrivateError {
  return error instanceof BilibiliFolderPrivateError;
}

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

/**
 * A page plus the folder identity from its `info` block (title + media_count).
 * The preview step needs those two facts without importing anything.
 */
export interface BilibiliFolderPage extends BilibiliFavoritePage {
  readonly folder: BilibiliFavoriteFolder | null;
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

/** Public folder read: no Cookie, no login, no credential of any kind. */
function anonymousHeaders(): Readonly<Record<string, string>> {
  return {
    Accept: "application/json",
    Referer: BILIBILI_REFERER,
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
 * a page-level `data:null` raises `unauthorized` immediately for the signed chain.
 */
export async function fetchFavoritePage(
  http: HttpClient,
  credentials: BilibiliCredentials,
  mediaId: string,
  pageNumber: number,
  options: BilibiliRequestOptions = {},
): Promise<BilibiliFavoritePage> {
  const page = await fetchFavoritePageInternal(http, mediaId, pageNumber, credentials, options);
  return { pageNumber: page.pageNumber, items: page.items, hasMore: page.hasMore };
}

/**
 * Signed page plus the folder's `info` block. Used only by the preview when a
 * private folder is read through an already-signed-in account.
 */
export async function fetchFavoritePageWithFolder(
  http: HttpClient,
  credentials: BilibiliCredentials,
  mediaId: string,
  pageNumber: number,
  options: BilibiliRequestOptions = {},
): Promise<BilibiliFolderPage> {
  return fetchFavoritePageInternal(http, mediaId, pageNumber, credentials, options);
}

/**
 * One cookie-free page. Non-zero API codes and `data:null` are reported as
 * "not public", never as an expired account: there is no account here to expire.
 */
export async function fetchAnonymousFavoritePage(
  mediaId: string,
  http: HttpClient,
  pageNumber: number,
  options: BilibiliRequestOptions = {},
): Promise<BilibiliFolderPage> {
  return fetchFavoritePageInternal(http, mediaId, pageNumber, null, options);
}

async function fetchFavoritePageInternal(
  http: HttpClient,
  mediaId: string,
  pageNumber: number,
  credentials: BilibiliCredentials | null,
  options: BilibiliRequestOptions,
): Promise<BilibiliFolderPage> {
  const page = Math.max(1, Math.trunc(pageNumber));
  const label = "Bilibili favorite page " + page;
  const anonymous = credentials === null;
  return withRateLimitRetry(async () => {
    let response;
    try {
      response = await getBilibiliJson(
        http,
        BILIBILI_API_BASE +
          "/x/v3/fav/resource/list?media_id=" +
          encodeURIComponent(mediaId) +
          "&pn=" +
          String(page) +
          "&ps=" +
          String(FAV_PAGE_SIZE) +
          "&platform=web",
        label,
        { headers: credentials === null ? anonymousHeaders() : apiHeaders(credentials) },
      );
    } catch (cause) {
      throw asFolderAccessError(cause, anonymous, label);
    }

    let envelope;
    try {
      envelope = readEnvelope(response.body, label);
    } catch (cause) {
      throw asFolderAccessError(cause, anonymous, label);
    }
    if (envelope.data === null || envelope.data === undefined) {
      if (anonymous) {
        throw new BilibiliFolderPrivateError(label, envelope.code);
      }
      throw new BilibiliError(
        "unauthorized",
        label + ": data is null, the session is missing or expired",
      );
    }
    const data = requireRecord(envelope.data, label);

    const rawMedias = data.medias;
    if (rawMedias !== null && rawMedias !== undefined && !Array.isArray(rawMedias)) {
      throw new BilibiliError("payload", label + ": medias is not an array");
    }
    const medias = Array.isArray(rawMedias) ? rawMedias : [];

    // has_more is the only end condition in the plan; a missing flag is a
    // contract break, not "stop here", because guessing could silently truncate.
    const hasMore = readBoolean(data, "has_more");
    if (hasMore === null) {
      throw new BilibiliError("payload", label + ": payload has no boolean has_more");
    }

    const items: ImportedItem[] = [];
    for (const raw of medias) {
      const item = mapFavoriteMedia(raw);
      if (item !== null) {
        items.push(item);
      }
    }

    const rawInfo = data.info;
    const folder = isRecord(rawInfo) ? mapFavoriteFolder(rawInfo) : null;

    // Defensive variant of "not public": some deployments answer code 0 with a
    // state flag / a count that the anonymous caller cannot actually page.
    if (anonymous && isRecord(rawInfo)) {
      const state = readNumber(rawInfo, "state");
      if (state !== null && state !== 0) {
        throw new BilibiliFolderPrivateError(label, envelope.code);
      }
      const declaredCount = readNumber(rawInfo, "media_count");
      if (page === 1 && medias.length === 0 && declaredCount !== null && declaredCount > 0) {
        throw new BilibiliFolderPrivateError(label, envelope.code);
      }
    }

    return { pageNumber: page, items, hasMore, folder };
  }, options);
}

/**
 * A cookie-free request has no session to expire: any API-level refusal or
 * missing data means "not public". Rate limits and transport failures keep
 * their own class so the caller can still back off / retry.
 */
function asFolderAccessError(cause: unknown, anonymous: boolean, label: string): unknown {
  if (!anonymous || !(cause instanceof BilibiliError)) {
    return cause;
  }
  if (cause.kind === "api" || cause.kind === "unauthorized") {
    return new BilibiliFolderPrivateError(label, cause.apiCode);
  }
  return cause;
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
  return importFavoritePages(
    (page) => fetchFavoritePage(http, credentials, mediaId, page, options),
    options,
  );
}

/**
 * Cookie-free import loop for a public folder (IMPORT-BILIBILI §7.3). Same
 * pacing and cancellation contract as the signed chain, but no credential.
 */
export async function fetchFolderAnonymously(
  mediaId: string,
  http: HttpClient,
  options: ImportFavoritesOptions = {},
): Promise<ImportFavoritesSummary> {
  return importFavoritePages(
    (page) => fetchAnonymousFavoritePage(mediaId, http, page, options),
    options,
  );
}

async function importFavoritePages(
  fetchPage: (pageNumber: number) => Promise<BilibiliFavoritePage>,
  options: ImportFavoritesOptions,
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
    const result = await fetchPage(page);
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
