import {
  ImageParser,
  ParseError,
  canonicalizeUrl,
  createParserRegistry,
  decodeHostname,
  deriveTitleFromShareText,
  extractUrlFromShareText,
  type Item,
  type ItemOrigin,
  type ParsedMeta,
} from "@collector/core";

import { copyImageToPrivate } from "./files";
import { appHttpClient, shortLinkHttpClient } from "./http";
import {
  finishEnrichJob,
  getById,
  insertNew,
  saveSourceMeta,
  setItemStatus,
  startEnrichJob,
  updateMeta,
} from "./itemRepo";
import { uuidv7 } from "./id";

/**
 * Collection pipeline (ARCHITECTURE 4): every entry point (share, paste,
 * future sync) funnels through ingest().
 *
 * Local save never waits for the network: insertNew commits the row with
 * status=pending_enrich, the caller closes the sheet, and enrich() runs after
 * that. A failed enrich keeps the item and only flips status=failed, which the
 * card renders as "无法获取 · 重试".
 */

const registry = createParserRegistry(appHttpClient);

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
 * Enrichment is serial (ARCHITECTURE 9.4): one metadata request at a time keeps
 * a burst of shares from hitting Bilibili/YouTube concurrently. Failures are
 * already recorded by enrichItem, so the chain never rejects.
 */
let enrichQueue: Promise<void> = Promise.resolve();

function scheduleEnrich(id: string): void {
  enrichQueue = enrichQueue.then(() => enrichItem(id)).catch(() => undefined);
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
  const contentType = canonical.platform === "bilibili" || canonical.platform === "youtube"
    ? "video"
    : "link";

  const result = await insertNew({
    platform: canonical.platform,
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

/** Parse one item's metadata and persist it; safe to call again on retry. */
export async function enrichItem(id: string): Promise<void> {
  const item = await getById(id);
  if (item === null || item.platform === "note") {
    return;
  }

  await startEnrichJob(id);
  try {
    const meta = await fetchMeta(item);
    await updateMeta(id, {
      sourceItemId: meta.sourceItemId ?? item.sourceItemId,
      title: meta.title ?? item.title ?? domainTitle(item),
      authorName: meta.authorName ?? item.authorName,
      coverUrl: meta.coverUrl ?? item.coverUrl,
      publishedAt: meta.publishedAt ?? item.publishedAt,
      durationSec: meta.durationSec ?? item.durationSec,
      bodyText: meta.bodyText ?? item.bodyText,
      status: "ready",
    });
    try {
      // Extras are nice-to-have; a failed side-table write must not fail the item.
      await saveSourceMeta(id, meta.extra);
    } catch {
      // Keep status=ready: the title/author/cover are already persisted.
    }
    await finishEnrichJob(id, "done", null);
  } catch (cause) {
    const error = toParseError(cause);
    await updateMeta(id, { title: item.title ?? domainTitle(item), status: "failed" });
    await finishEnrichJob(id, "failed", error.kind + ":" + String(error.httpStatus ?? ""));
  }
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
  const parser = registry.resolve(url);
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
