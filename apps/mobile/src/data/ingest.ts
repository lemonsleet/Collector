import {
  CANONICAL_PLATFORM_FALLBACK,
  ImageParser,
  ParseError,
  canonicalizeUrl,
  createParserRegistry,
  decodeHostname,
  deriveTitleFromShareText,
  extractUrlFromShareText,
  resolvePlatform,
  type ContentType,
  type Item,
  type ItemOrigin,
  type Platform,
  type ParsedMeta,
  type ParserRegistry,
  type PlatformDef,
} from "@collector/core";

import { copyImageToPrivate } from "./files";
import { appHttpClient, shortLinkHttpClient } from "./http";
import { summarizeItem } from "./ai";
import {
  appendOrigin,
  finishEnrichJob,
  getById,
  insertNew,
  listRecoverableEnrichItemIds,
  listUnsummarizedItemIds,
  saveProposedTags,
  saveSourceMeta,
  setItemStatus,
  startEnrichJob,
  updateMeta,
} from "./itemRepo";
import { readApiKey } from "../platform/secureStore";
import { uuidv7 } from "./id";
import { getPlatformDefs } from "./platformRepo";

/**
 * Collection pipeline (ARCHITECTURE 4): every entry point (share, paste,
 * future sync) funnels through ingest().
 *
 * Local save never waits for the network: insertNew commits the row with
 * status=pending_enrich, the caller closes the sheet, and enrich() runs after
 * that. A failed enrich keeps the item and only flips status=failed, which the
 * card renders as "无法获取 · 重试".
 */

/**
 * Parser registry rebuilt whenever the platform registry changes: a platform row
 * added at runtime (with a parser implementation) starts routing immediately
 * instead of waiting for the next launch. getPlatformDefs() returns a stable array
 * (BUILTIN_PLATFORMS or the cached table), so identity is a cheap cache key.
 */
let registry: ParserRegistry | null = null;
let registryDefs: readonly PlatformDef[] | null = null;

function parserRegistry(): ParserRegistry {
  const defs = getPlatformDefs();
  if (registry === null || registryDefs !== defs) {
    registry = createParserRegistry(appHttpClient, defs);
    registryDefs = defs;
  }
  return registry;
}

export type IngestKind = "text" | "image" | "note";

export interface IngestFile {
  /** content:// on Android, file:// elsewhere; copied before insert. */
  readonly path: string;
  readonly fileName?: string | null;
  readonly mimeType?: string | null;
}

export interface IngestInput {
  readonly kind: IngestKind;
  readonly url?: string | null;
  readonly text?: string | null;
  readonly file?: IngestFile | null;
  /** Chrome shares meta.title; using it avoids a blank card while enrich runs. */
  readonly metaTitle?: string | null;
  readonly origin?: ItemOrigin;
}

export interface IngestResult {
  readonly item: Item;
  readonly duplicated: boolean;
  /** True when a text share had no URL and was stored as a note. */
  readonly savedAsNote: boolean;
}

export type IngestErrorCode = "invalid_url" | "image_missing" | "image_copy_failed";

export class IngestError extends Error {
  readonly code: IngestErrorCode;

  constructor(code: IngestErrorCode, message: string) {
    super(message);
    this.name = "IngestError";
    this.code = code;
  }
}

/**
 * Enrichment is serial (ARCHITECTURE 9.4): one metadata + AI request at a time
 * keeps a burst of shares from hitting Bilibili/YouTube/DeepSeek concurrently.
 * Failures are already recorded by enrichItem, so the chain never rejects.
 *
 * `inFlight` de-duplicates: a cold-start recovery sweep and a fresh share can
 * name the same item, and one item must never be organized (and paid for) twice.
 */
let enrichQueue: Promise<void> = Promise.resolve();
const inFlight = new Set<string>();

function enqueueEnrich(task: () => Promise<void>): void {
  enrichQueue = enrichQueue.then(task).catch(() => undefined);
}

function enqueueItemTask(id: string, task: (id: string) => Promise<void>): void {
  if (inFlight.has(id)) {
    return;
  }
  inFlight.add(id);
  enqueueEnrich(async () => {
    try {
      await task(id);
    } finally {
      inFlight.delete(id);
    }
  });
}

function scheduleEnrich(id: string): void {
  enqueueItemTask(id, enrichItem);
}

/**
 * Cold start recovery (A-slice debt, ARCHITECTURE 9.4): every pending/running
 * job is re-queued, and a `running` row is treated as an interrupted app rather
 * than a live task. Safe to call once per launch; a broken database is reported
 * by the Feed's error state, not here.
 */
export function resumeEnrichOnLaunch(): void {
  void (async () => {
    try {
      const ids = await listRecoverableEnrichItemIds();
      for (const id of ids) {
        scheduleEnrich(id);
      }
      // Imported items are inserted ready with their metadata and deliberately
      // get no meta job, so they never appear above. Re-queue only the summary
      // step: fetching the view again would double the requests the import avoided.
      if ((await readApiKey()) !== null) {
        const summaryIds = await listUnsummarizedItemIds(20);
        for (const id of summaryIds) {
          enqueueItemTask(id, summarizeOnly);
        }
      }
    } catch {
      // Nothing to recover when the database itself cannot be opened.
    }
  })();
}

/**
 * Called after AI is configured or switched back on: items saved in the
 * meantime have metadata but no summary, and the user just asked for summaries.
 */
export function enqueuePendingSummaries(): void {
  void (async () => {
    try {
      const ids = await listUnsummarizedItemIds();
      for (const id of ids) {
        enqueueItemTask(id, summarizeOnly);
      }
    } catch {
      // Same as above: the Feed already surfaces an unreadable database.
    }
  })();
}

/**
 * Resolve one input into an item, then start enrichment in the background.
 *
 * Duplicate canonical URLs return the existing row (AC-12): no second item and
 * no second metadata request.
 */
export async function ingest(input: IngestInput): Promise<IngestResult> {
  if (input.kind === "image") {
    return ingestImage(input);
  }
  if (input.kind === "note") {
    return ingestNote(input);
  }

  const text = (input.text ?? "").trim();
  const explicitUrl = (input.url ?? "").trim();
  const candidate: string | null =
    explicitUrl.length > 0 ? explicitUrl : extractUrlFromShareText(text);
  if (candidate === null) {
    if (text.length === 0) {
      throw new IngestError("invalid_url", "ingest: nothing to save");
    }
    return ingestNote({ ...input, kind: "note", text });
  }

  let canonical;
  try {
    canonical = await canonicalizeUrl(candidate, { http: shortLinkHttpClient });
  } catch {
    if (text.length > 0) {
      return ingestNote({ ...input, kind: "note", text });
    }
    throw new IngestError("invalid_url", "ingest: not an http(s) URL: " + candidate);
  }

  const shareTitle = input.metaTitle?.trim() || deriveTitleFromShareText(text);
  // The registry outranks canonicalization only for platforms it claims
  // specifically: adding a registry row + a URL regex is enough for shares of a
  // new platform to land under the right id, with no change to core's canonical
  // rules. The `web` catch-all keeps canonicalizeUrl's answer, which also routes
  // Bilibili article pages that the video-only registry pattern does not claim.
  const registryPlatform = resolvePlatform(canonical.canonical, getPlatformDefs());
  const platform =
    registryPlatform === null || registryPlatform === CANONICAL_PLATFORM_FALLBACK
      ? canonical.platform
      : registryPlatform;
  const contentType = platform === "bilibili" || platform === "youtube" ? "video" : "link";

  const result = await insertNew({
    platform,
    sourceItemId: canonical.sourceItemId,
    urlCanonical: canonical.canonical,
    urlRaw: candidate,
    contentType,
    title: shareTitle,
    origin: [input.origin ?? "share"],
    status: "pending_enrich",
  });

  if (!result.duplicated) {
    scheduleEnrich(result.item.id);
  }
  return { item: result.item, duplicated: result.duplicated, savedAsNote: false };
}

async function ingestNote(input: IngestInput): Promise<IngestResult> {
  const text = (input.text ?? "").trim();
  if (text.length === 0) {
    throw new IngestError("invalid_url", "ingest: empty note");
  }
  const id = uuidv7();
  const result = await insertNew({
    id,
    platform: "note",
    sourceItemId: null,
    urlCanonical: "collector://note/" + id,
    urlRaw: "collector://note/" + id,
    contentType: "note",
    title: noteTitle(text),
    bodyText: text,
    origin: [input.origin ?? "share"],
    status: "ready",
    needsEnrich: false,
  });
  return { item: result.item, duplicated: result.duplicated, savedAsNote: true };
}

async function ingestImage(input: IngestInput): Promise<IngestResult> {
  const file = input.file;
  if (file === null || file === undefined || file.path.length === 0) {
    throw new IngestError("image_missing", "ingest: image share without a file");
  }

  const id = uuidv7();
  let coverPath: string;
  try {
    coverPath = await copyImageToPrivate(file.path, id, {
      fileName: file.fileName,
      mimeType: file.mimeType,
    });
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    throw new IngestError("image_copy_failed", "ingest: image copy failed: " + detail);
  }

  const result = await insertNew({
    id,
    platform: "image",
    sourceItemId: null,
    urlCanonical: "collector://image/" + id,
    urlRaw: file.path,
    contentType: "image",
    title: imageTitle(file.fileName),
    coverPath,
    origin: [input.origin ?? "share"],
    status: "pending_enrich",
  });

  if (!result.duplicated) {
    scheduleEnrich(result.item.id);
  }
  return { item: result.item, duplicated: result.duplicated, savedAsNote: false };
}

function noteTitle(text: string): string {
  const firstLine = text.split(/\r?\n/).find((line) => line.trim().length > 0);
  const title = firstLine === undefined ? "" : firstLine.trim();
  return title.length > 0 ? title.slice(0, 60) : "笔记";
}

function imageTitle(fileName: string | null | undefined): string {
  if (fileName === null || fileName === undefined) {
    return "图片";
  }
  const dot = fileName.lastIndexOf(".");
  const base = dot > 0 ? fileName.slice(0, dot) : fileName;
  return base.trim().length > 0 ? base.trim().slice(0, 60) : "图片";
}

/**
 * Parse one item's metadata, then summarize it; safe to call again on retry.
 *
 * The two stages are deliberately separate: metadata is persisted first, so an
 * AI failure (bad key, no balance, rate limit) can never cost the title, cover
 * or description. With AI unconfigured the item simply stays 未整理.
 */
export async function enrichItem(id: string): Promise<void> {
  const item = await getById(id);
  if (item === null || item.platform === "note") {
    return;
  }

  await startEnrichJob(id);

  let enriched: Item = item;
  try {
    const meta = await fetchMeta(item);
    enriched =
      (await updateMeta(id, {
        sourceItemId: meta.sourceItemId ?? item.sourceItemId,
        title: meta.title ?? item.title ?? domainTitle(item),
        authorName: meta.authorName ?? item.authorName,
        coverUrl: meta.coverUrl ?? item.coverUrl,
        publishedAt: meta.publishedAt ?? item.publishedAt,
        durationSec: meta.durationSec ?? item.durationSec,
        bodyText: meta.bodyText ?? item.bodyText,
        status: "ready",
      })) ?? item;
    try {
      // Extras are nice-to-have; a failed side-table write must not fail the item.
      await saveSourceMeta(id, meta.extra);
    } catch {
      // Keep status=ready: the title/author/cover are already persisted.
    }
  } catch (cause) {
    const error = toParseError(cause);
    await updateMeta(id, { title: item.title ?? domainTitle(item), status: "failed" });
    await finishEnrichJob(id, "failed", error.kind + ":" + String(error.httpStatus ?? ""));
    return;
  }

  const aiFailure = await summarizeStored(enriched);
  await finishEnrichJob(id, aiFailure === null ? "done" : "failed", aiFailure);
}

export interface IngestImportedInput {
  readonly platform: Platform;
  readonly sourceItemId: string;
  readonly urlCanonical: string;
  /** Original platform link (url_raw); defaults to the canonical URL. */
  readonly urlRaw?: string;
  readonly contentType: ContentType;
  readonly title: string;
  readonly authorName?: string | null;
  readonly coverUrl?: string | null;
  readonly bodyText?: string | null;
  readonly durationSec?: number | null;
  /** Written to item_source_meta (fav_time, folder id, invalid flag...). */
  readonly sourceMeta?: Readonly<Record<string, string>>;
}

export interface IngestImportedResult {
  readonly item: Item;
  readonly duplicated: boolean;
}

/**
 * Import path for a platform sync (IMPORT-BILIBILI §3): the metadata is already
 * in hand, so the row is committed as status=ready with origin ['sync'] and only
 * the AI summary is queued. It never calls fetchMeta, i.e. no second view request.
 *
 * A duplicate (canonical URL or platform+source id) only gains the "sync" origin;
 * it is neither re-inserted nor re-summarized.
 */
export async function ingestImported(input: IngestImportedInput): Promise<IngestImportedResult> {
  const result = await insertNew({
    platform: input.platform,
    sourceItemId: input.sourceItemId,
    urlCanonical: input.urlCanonical,
    urlRaw: input.urlRaw ?? input.urlCanonical,
    contentType: input.contentType,
    title: input.title,
    authorName: input.authorName ?? null,
    coverUrl: input.coverUrl ?? null,
    bodyText: input.bodyText ?? null,
    durationSec: input.durationSec ?? null,
    origin: ["sync"],
    status: "ready",
    needsEnrich: false,
  });

  if (result.duplicated) {
    await appendOrigin(result.item.id, "sync");
    // A row that already existed still gets its source metadata refreshed: the
    // invalid mark is a property of the platform row, not of this insert, and a
    // re-import is exactly how an older item learns that it is now 已失效.
    if (input.sourceMeta !== undefined) {
      try {
        await saveSourceMeta(result.item.id, input.sourceMeta);
      } catch {
        // Same contract as the insert path: the side table is nice-to-have.
      }
    }
    return { item: result.item, duplicated: true };
  }

  if (input.sourceMeta !== undefined) {
    try {
      await saveSourceMeta(result.item.id, input.sourceMeta);
    } catch {
      // The side table is nice-to-have; the item itself is already complete.
    }
  }
  enqueueItemTask(result.item.id, summarizeOnly);
  return { item: result.item, duplicated: false };
}

/**
 * Summarize an item whose metadata is already on disk (no refetch). Used by the
 * recovery sweep after AI is configured.
 */
async function summarizeOnly(id: string): Promise<void> {
  const item = await getById(id);
  if (item === null) {
    return;
  }
  await startEnrichJob(id);
  const aiFailure = await summarizeStored(item);
  await finishEnrichJob(id, aiFailure === null ? "done" : "failed", aiFailure);
}

/**
 * Run the AI step and persist its result. Returns the job's last_error value
 * (null when the item is done, including the "AI not configured" case).
 *
 * Summary provenance is decided from the material (ARCHITECTURE §9.3): the model
 * never rates itself. Out-of-vocabulary tags are queued, never shown.
 */
async function summarizeStored(item: Item): Promise<string | null> {
  const outcome = await summarizeItem(item);

  if (outcome.kind === "skipped") {
    return null;
  }
  if (outcome.kind === "failed") {
    // No dirty summary: the field stays empty so the card says 未整理 / 无法获取.
    await updateMeta(item.id, { status: "failed" });
    return "ai:" + outcome.error.kind;
  }

  await updateMeta(item.id, {
    summary: outcome.summary,
    summarySource: outcome.source,
    categoryL1: outcome.categoryL1,
    status: "ready",
  });
  if (outcome.rejectedTags.length > 0) {
    try {
      await saveProposedTags(item.id, outcome.rejectedTags);
    } catch {
      // The pending-tag queue is not load-bearing for M1: lose it, keep the summary.
    }
  }
  return null;
}

/** Detail page retry: failed -> pending -> enrich again. */
export async function retryEnrich(id: string): Promise<void> {
  await setItemStatus(id, "pending_enrich");
  await enrichItem(id);
}

async function fetchMeta(item: Item): Promise<ParsedMeta> {
  const context = { http: appHttpClient, now: () => Date.now() };
  if (item.platform === "image") {
    const parser = new ImageParser();
    const path = item.coverPath === null ? item.id + ".jpg" : item.coverPath;
    return parser.fetchMeta(new URL("collector://image/" + path), context);
  }

  const url = new URL(item.urlCanonical);
  const parser = parserRegistry().resolve(url);
  return parser.fetchMeta(url, context);
}

function toParseError(cause: unknown): ParseError {
  if (cause instanceof ParseError) {
    return cause;
  }
  const message = cause instanceof Error ? cause.message : String(cause);
  return new ParseError("network", message, null);
}

function domainTitle(item: Item): string | null {
  try {
    const url = new URL(item.urlCanonical);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    const host = decodeHostname(url.hostname);
    return host.length > 0 ? host : null;
  } catch {
    return null;
  }
}
