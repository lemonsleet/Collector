import {
  BilibiliError,
  importFavoriteFolder,
  type BilibiliCredentials,
  type ImportedItem,
} from "@collector/core";

import { markBilibiliAccountExpired, readBilibiliAccount } from "../platform/secureStore";
import { appHttpClient } from "./http";
import { ingestImported, type IngestImportedInput } from "./ingest";
import { writeBilibiliSyncCursor } from "./syncState";

/**
 * Bilibili favorite import runner (IMPORT-BILIBILI §1-§3).
 *
 * It is deliberately a module-level promise owned by the store, not by a screen:
 * leaving the progress page must not stop the import, and a killed process leaves
 * a per-folder cursor in sync_state so the next visit can continue from the last
 * fully processed page.
 *
 * Per-item failures are isolated: one bad row is recorded in \`failed\` and the
 * batch continues. Only a transport/rate-limit/auth failure pauses the run.
 */

export interface ImportFolderTarget {
  readonly mediaId: string;
  /** Display name (folder title). */
  readonly title: string;
  /** media_count from the platform; the denominator of "N / M". */
  readonly total: number;
  /** First page to fetch (1, or cursor.page + 1 when resuming). */
  readonly startPage: number;
  /** Items already handled in this folder by an earlier run (progress seed). */
  readonly processedBefore: number;
}

export type BilibiliImportPhase = "running" | "paused" | "done" | "cancelled";

export type BilibiliImportPauseReason = "rate_limited" | "unauthorized" | "network" | "failed";

export interface ImportFailure {
  readonly item: ImportedItem;
  readonly mediaId: string;
  /** Short, log-safe reason; never a cookie and never a full request URL. */
  readonly reason: string;
}

export interface BilibiliImportRun {
  /** Full target list for this batch (kept across a resume for display). */
  readonly folders: readonly ImportFolderTarget[];
  /** Index into \`folders\` of the folder being imported. */
  readonly currentIndex: number;
  readonly totalItems: number;
  readonly processed: number;
  /** Newly inserted rows. */
  readonly succeeded: number;
  /** Already present; only the "sync" origin was merged. */
  readonly duplicated: number;
  /** attr != 0 rows (a subset of succeeded + duplicated). */
  readonly invalid: number;
  readonly failed: readonly ImportFailure[];
  readonly pagesFetched: number;
  /** Page currently being fetched / processed. */
  readonly currentPage: number;
  /** Last fully processed page: the resume point. */
  readonly completedPage: number;
  /** Items handled in the current folder (seed for a resume). */
  readonly folderProcessed: number;
  readonly phase: BilibiliImportPhase;
  readonly pauseReason: BilibiliImportPauseReason | null;
  /** Safe, user-facing detail for a paused/failed run. */
  readonly message: string | null;
  readonly startedAt: number;
  readonly finishedAt: number | null;
}

interface RunState {
  folders: readonly ImportFolderTarget[];
  currentIndex: number;
  totalItems: number;
  processed: number;
  succeeded: number;
  duplicated: number;
  invalid: number;
  failed: ImportFailure[];
  pagesFetched: number;
  currentPage: number;
  completedPage: number;
  folderProcessed: number;
  phase: BilibiliImportPhase;
  pauseReason: BilibiliImportPauseReason | null;
  message: string | null;
  startedAt: number;
  finishedAt: number | null;
}

/** Progress updates are throttled; page boundaries force one through. */
const PUBLISH_INTERVAL_MS = 200;

export function createBilibiliImportRun(targets: readonly ImportFolderTarget[]): BilibiliImportRun {
  let totalItems = 0;
  let processed = 0;
  for (const target of targets) {
    totalItems += Math.max(0, target.total);
    processed += Math.min(Math.max(0, target.processedBefore), Math.max(0, target.total));
  }
  return {
    folders: targets,
    currentIndex: 0,
    totalItems,
    processed,
    succeeded: 0,
    duplicated: 0,
    invalid: 0,
    failed: [],
    pagesFetched: 0,
    currentPage: 0,
    completedPage: targets[0] === undefined ? 0 : Math.max(0, targets[0].startPage - 1),
    folderProcessed:
      targets[0] === undefined ? 0 : Math.min(targets[0].processedBefore, targets[0].total),
    phase: "running",
    pauseReason: null,
    message: null,
    startedAt: Date.now(),
    finishedAt: null,
  };
}

/** Resume a paused/cancelled run without resetting the counters already shown. */
export interface BilibiliImportSeed {
  readonly folders: readonly ImportFolderTarget[];
  readonly folderOffset: number;
  readonly totalItems: number;
  readonly processed: number;
  readonly succeeded: number;
  readonly duplicated: number;
  readonly invalid: number;
  readonly failed: readonly ImportFailure[];
  readonly pagesFetched: number;
  readonly startedAt: number;
}

/** Targets for "继续导入": the current folder from its resume page, then the rest. */
export function buildResumeTargets(run: BilibiliImportRun): ImportFolderTarget[] {
  const targets: ImportFolderTarget[] = [];
  const current = run.folders[run.currentIndex];
  if (current !== undefined) {
    targets.push({
      ...current,
      startPage: run.completedPage + 1,
      processedBefore: run.folderProcessed,
    });
  }
  for (let index = run.currentIndex + 1; index < run.folders.length; index += 1) {
    const next = run.folders[index];
    if (next !== undefined) {
      targets.push(next);
    }
  }
  return targets;
}

export interface StartBilibiliImportParams {
  readonly targets: readonly ImportFolderTarget[];
  readonly seed?: BilibiliImportSeed;
  readonly onUpdate: (run: BilibiliImportRun) => void;
  readonly isCancelled: () => boolean;
}

/**
 * Run one batch serially. Resolves with the final snapshot; never rejects for a
 * platform failure (the run is paused and returned).
 */
export async function runBilibiliImport(
  params: StartBilibiliImportParams,
): Promise<BilibiliImportRun> {
  const seed = params.seed;
  const state: RunState =
    seed === undefined
      ? toState(createBilibiliImportRun(params.targets))
      : {
          folders: seed.folders,
          currentIndex: seed.folderOffset,
          totalItems: seed.totalItems,
          processed: seed.processed,
          succeeded: seed.succeeded,
          duplicated: seed.duplicated,
          invalid: seed.invalid,
          failed: [...seed.failed],
          pagesFetched: seed.pagesFetched,
          currentPage: 0,
          completedPage: 0,
          folderProcessed: 0,
          phase: "running",
          pauseReason: null,
          message: null,
          startedAt: seed.startedAt,
          finishedAt: null,
        };

  let lastPublish = 0;
  const publish = (force: boolean): void => {
    const now = Date.now();
    if (!force && now - lastPublish < PUBLISH_INTERVAL_MS) {
      return;
    }
    lastPublish = now;
    params.onUpdate(snapshot(state));
  };

  const writeCursor = async (
    mediaId: string,
    page: number,
    processed: number,
    status: "running" | "paused" | "done",
    lastError: string | null,
  ): Promise<void> => {
    try {
      await writeBilibiliSyncCursor(
        mediaId,
        { page, processed, status, updatedAt: Date.now() },
        lastError,
      );
    } catch {
      // A cursor write must never abort an otherwise healthy import; the worst
      // case is that a resume starts one page earlier and dedupe skips it.
    }
  };

  let credentials: BilibiliCredentials;
  try {
    const account = await readBilibiliAccount();
    if (account === null) {
      state.phase = "paused";
      state.pauseReason = "unauthorized";
      state.message = "未登录或登录已过期";
      state.finishedAt = Date.now();
      publish(true);
      return snapshot(state);
    }
    credentials = account.credentials;
    if (account.authState === "expired") {
      state.phase = "paused";
      state.pauseReason = "unauthorized";
      state.message = "登录已过期，请重新扫码";
      state.finishedAt = Date.now();
      publish(true);
      return snapshot(state);
    }
  } catch {
    state.phase = "paused";
    state.pauseReason = "failed";
    state.message = "读取本机登录状态失败";
    state.finishedAt = Date.now();
    publish(true);
    return snapshot(state);
  }

  const folderOffset = seed?.folderOffset ?? 0;

  for (let localIndex = 0; localIndex < params.targets.length; localIndex += 1) {
    const target = params.targets[localIndex];
    if (target === undefined) {
      continue;
    }
    if (params.isCancelled()) {
      state.phase = "cancelled";
      state.finishedAt = Date.now();
      publish(true);
      return snapshot(state);
    }

    state.currentIndex = Math.min(folderOffset + localIndex, state.folders.length - 1);
    state.currentPage = Math.max(0, target.startPage - 1);
    state.completedPage = state.currentPage;
    state.folderProcessed = Math.min(target.processedBefore, target.total);
    publish(true);

    const importOne = async (item: ImportedItem): Promise<void> => {
      try {
        const result = await ingestImported(importInputFor(item, target.mediaId));
        if (result.duplicated) {
          state.duplicated += 1;
        } else {
          state.succeeded += 1;
        }
        if (item.invalid) {
          state.invalid += 1;
        }
      } catch (cause) {
        state.failed.push({
          item,
          mediaId: target.mediaId,
          reason: describe(cause),
        });
      }
      state.processed += 1;
      state.folderProcessed += 1;
    };

    try {
      const summary = await importFavoriteFolder(appHttpClient, credentials, target.mediaId, {
        startPage: target.startPage,
        isCancelled: params.isCancelled,
        onPage: async (page) => {
          // A page is the unit of work: cancellation is checked by the core
          // loop between pages, so a stop never leaves a half-imported page and
          // a resume point that would double-count its items.
          state.currentPage = page.pageNumber;
          for (const item of page.items) {
            await importOne(item);
            publish(false);
          }
          state.pagesFetched += 1;
          state.completedPage = page.pageNumber;
          await writeCursor(
            target.mediaId,
            page.pageNumber,
            state.folderProcessed,
            "running",
            null,
          );
          publish(true);
        },
      });

      if (summary.cancelled) {
        await writeCursor(
          target.mediaId,
          state.completedPage,
          state.folderProcessed,
          "paused",
          "cancelled",
        );
        state.phase = "cancelled";
        state.finishedAt = Date.now();
        publish(true);
        return snapshot(state);
      }

      await writeCursor(target.mediaId, state.currentPage, state.folderProcessed, "done", null);
    } catch (cause) {
      state.phase = "paused";
      state.pauseReason = classify(cause);
      state.message = describe(cause);
      state.finishedAt = Date.now();
      await writeCursor(
        target.mediaId,
        state.completedPage,
        state.folderProcessed,
        "paused",
        state.pauseReason,
      );
      if (state.pauseReason === "unauthorized") {
        try {
          await markBilibiliAccountExpired();
        } catch {
          // The in-memory pause is still correct; the next refresh re-reads.
        }
      }
      publish(true);
      return snapshot(state);
    }
  }

  state.phase = "done";
  state.finishedAt = Date.now();
  publish(true);
  return snapshot(state);
}

export interface RetryFailuresResult {
  readonly succeeded: number;
  readonly duplicated: number;
  readonly invalid: number;
  readonly failed: readonly ImportFailure[];
}

/** Retry only the failed rows; successful imports are never touched. */
export async function retryFailedImports(
  failures: readonly ImportFailure[],
): Promise<RetryFailuresResult> {
  let succeeded = 0;
  let duplicated = 0;
  let invalid = 0;
  const failed: ImportFailure[] = [];

  for (const failure of failures) {
    try {
      const result = await ingestImported(importInputFor(failure.item, failure.mediaId));
      if (result.duplicated) {
        duplicated += 1;
      } else {
        succeeded += 1;
      }
      if (failure.item.invalid) {
        invalid += 1;
      }
    } catch (cause) {
      failed.push({ ...failure, reason: describe(cause) });
    }
  }
  return { succeeded, duplicated, invalid, failed };
}

function importInputFor(item: ImportedItem, mediaId: string): IngestImportedInput {
  const sourceMeta: Record<string, string> = {
    bvid: item.bvid,
    mediaId,
    invalid: item.invalid ? "1" : "0",
  };
  if (item.favTimeMs !== null) {
    sourceMeta.favTime = String(item.favTimeMs);
  }
  return {
    platform: item.platform,
    sourceItemId: item.bvid,
    urlCanonical: item.url,
    urlRaw: item.rawUrl,
    contentType: item.contentType,
    title: item.title,
    authorName: item.authorName,
    coverUrl: item.coverUrl,
    bodyText: item.intro,
    durationSec: item.durationSec,
    sourceMeta,
  };
}

function toState(run: BilibiliImportRun): RunState {
  return {
    folders: run.folders,
    currentIndex: run.currentIndex,
    totalItems: run.totalItems,
    processed: run.processed,
    succeeded: run.succeeded,
    duplicated: run.duplicated,
    invalid: run.invalid,
    failed: [...run.failed],
    pagesFetched: run.pagesFetched,
    currentPage: run.currentPage,
    completedPage: run.completedPage,
    folderProcessed: run.folderProcessed,
    phase: run.phase,
    pauseReason: run.pauseReason,
    message: run.message,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
  };
}

function snapshot(state: RunState): BilibiliImportRun {
  return {
    folders: state.folders,
    currentIndex: state.currentIndex,
    totalItems: state.totalItems,
    processed: state.processed,
    succeeded: state.succeeded,
    duplicated: state.duplicated,
    invalid: state.invalid,
    failed: [...state.failed],
    pagesFetched: state.pagesFetched,
    currentPage: state.currentPage,
    completedPage: state.completedPage,
    folderProcessed: state.folderProcessed,
    phase: state.phase,
    pauseReason: state.pauseReason,
    message: state.message,
    startedAt: state.startedAt,
    finishedAt: state.finishedAt,
  };
}

function classify(cause: unknown): BilibiliImportPauseReason {
  if (cause instanceof BilibiliError) {
    switch (cause.kind) {
      case "rate_limited":
        return "rate_limited";
      case "unauthorized":
        return "unauthorized";
      case "network":
        return "network";
      default:
        return "failed";
    }
  }
  return "failed";
}

/** Log-safe: no request URL, cookie or QR session key is ever in these messages. */
function describe(cause: unknown): string {
  const raw = cause instanceof Error ? cause.message : String(cause);
  const text = raw.trim().length > 0 ? raw.trim() : "导入失败";
  return text.length > 200 ? text.slice(0, 200) : text;
}
