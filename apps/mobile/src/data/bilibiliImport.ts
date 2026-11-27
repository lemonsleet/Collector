import {
  BilibiliError,
  fetchFolderAnonymously,
  importFavoriteFolder,
  isBilibiliFolderPrivate,
  type ImportFavoritesOptions,
  type ImportFavoritesSummary,
  type ImportedItem,
} from "@collector/core";

import {
  markBilibiliAccountExpired,
  readBilibiliAccount,
  type BilibiliStoredAccount,
} from "../platform/secureStore";
import { appHttpClient } from "./http";
import { classifyImportedRow } from "./importCounts";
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
 * batch continues. Only a transport/rate-limit/auth/visibility failure pauses
 * the run.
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
  /**
   * First transport to try. "anonymous" is the public-folder default; the
   * preview marks a private folder "authenticated" after reading it through an
   * already stored QR session.
   */
  readonly access?: "anonymous" | "authenticated";
}

export type BilibiliImportPhase = "running" | "paused" | "done" | "cancelled";

export type BilibiliImportPauseReason =
  "rate_limited" | "private" | "unauthorized" | "network" | "failed";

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
  /**
   * Rows actually walked in this run: the denominator every count below is
   * measured against. It is counted from the rows the API returned, never from
   * the folder's declared media_count, so the four buckets always add up to it.
   */
  readonly processed: number;
  /**
   * Rows an EARLIER run already walked before this one resumed (read from the
   * persisted page cursor). Display-only: it is what makes the progress bar
   * continue from where the last run stopped instead of restarting at 0.
   *
   * Deliberately not folded into `processed`: the four counts describe the rows
   * this run read, so adding rows it never saw would break their sum again.
   */
  readonly walkedBefore: number;
  /** Newly inserted rows (excluding invalid ones). */
  readonly succeeded: number;
  /** Already present; only the "sync" origin was merged (excluding invalid). */
  readonly duplicated: number;
  /**
   * attr != 0 rows. Mutually exclusive with the other three: an invalid row is
   * counted here and NOT also as succeeded or duplicated, even though its row is
   * still written to the collection (marking is not cleanup).
   */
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
  /**
   * Item ids this batch ingested (new rows and already-present ones), in ingest
   * order. The result page turns "add this batch to my categories" into one
   * folder_items write, so the ids must survive even after the run is done.
   */
  readonly itemIds: readonly string[];
}

interface RunState {
  folders: readonly ImportFolderTarget[];
  currentIndex: number;
  totalItems: number;
  processed: number;
  walkedBefore: number;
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
  itemIds: string[];
}

/** Progress updates are throttled; page boundaries force one through. */
const PUBLISH_INTERVAL_MS = 200;

export function createBilibiliImportRun(targets: readonly ImportFolderTarget[]): BilibiliImportRun {
  let totalItems = 0;
  let walkedBefore = 0;
  for (const target of targets) {
    totalItems += Math.max(0, target.total);
    // A fresh batch normally starts at page 1, but "换一个收藏夹" can name a
    // folder with a resumable cursor, and the bar must not restart at 0 then.
    walkedBefore += Math.min(Math.max(0, target.processedBefore), Math.max(0, target.total));
  }
  return {
    folders: targets,
    currentIndex: 0,
    totalItems,
    // Rows this run walks. Only importOne() increments it, so the four counts
    // always add up to it.
    processed: 0,
    walkedBefore,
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
    itemIds: [],
  };
}

/** Resume a paused/cancelled run without resetting the counters already shown. */
export interface BilibiliImportSeed {
  readonly folders: readonly ImportFolderTarget[];
  readonly folderOffset: number;
  readonly totalItems: number;
  readonly processed: number;
  /** Rows walked before this batch began; display-only (progress bar). */
  readonly walkedBefore: number;
  readonly succeeded: number;
  readonly duplicated: number;
  readonly invalid: number;
  readonly failed: readonly ImportFailure[];
  readonly pagesFetched: number;
  readonly startedAt: number;
  /**
   * Batch membership collected by an earlier run; kept so the result page still
   * offers the whole batch after a resume.
   */
  readonly itemIds: readonly string[];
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
          walkedBefore: seed.walkedBefore,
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
          itemIds: [...seed.itemIds],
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

  // Public folders never need a session. The stored account is read lazily and
  // only when a folder is private (or was previewed through the signed chain),
  // so a disconnected phone can run a public import end to end.
  let cachedAccount: BilibiliStoredAccount | null | undefined;
  const readUsableAccount = async (): Promise<BilibiliStoredAccount | null> => {
    if (cachedAccount !== undefined) {
      return cachedAccount;
    }
    try {
      const account = await readBilibiliAccount();
      cachedAccount = account !== null && account.authState === "connected" ? account : null;
    } catch {
      cachedAccount = null;
    }
    return cachedAccount;
  };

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

    /**
     * Ingest one row and file it into exactly one bucket.
     *
     * The four buckets are exclusive by construction -- this is the only place
     * that increments them, and each row takes exactly one branch:
     *
     *   throw            -> failed
     *   item.invalid     -> invalid   (row still written; the mark is not cleanup)
     *   result.duplicated-> duplicated
     *   otherwise        -> succeeded
     *
     * `processed` is incremented once per row at the end, unconditionally, so
     * succeeded + duplicated + invalid + failed.length === processed holds after
     * every single row rather than only at the end of the run. That is what makes
     * the result page's four numbers add up to the rows actually read.
     *
     * Before this, invalid was a separate flag ANDed onto succeeded/duplicated,
     * so 276 rows read from a 288-item folder could display as 276 + 36 = 312.
     */
    const importOne = async (item: ImportedItem): Promise<void> => {
      try {
        const result = await ingestImported(importInputFor(item, target.mediaId));
        // A deduped row is still part of this batch: the user asked to import it,
        // so it must be selectable for batch categorization too.
        if (!state.itemIds.includes(result.item.id)) {
          state.itemIds.push(result.item.id);
        }
        switch (classifyImportedRow({ invalid: item.invalid, duplicated: result.duplicated })) {
          case "invalid":
            state.invalid += 1;
            break;
          case "duplicated":
            state.duplicated += 1;
            break;
          case "succeeded":
            state.succeeded += 1;
            break;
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

    const importOptions: ImportFavoritesOptions = {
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
        await writeCursor(target.mediaId, page.pageNumber, state.folderProcessed, "running", null);
        publish(true);
      },
    };

    try {
      let summary: ImportFavoritesSummary;
      if (target.access === "authenticated") {
        // Previewed through the signed chain: skip the doomed anonymous probe.
        const account = await readUsableAccount();
        if (account === null) {
          throw new BilibiliError(
            "unauthorized",
            "Bilibili import: this folder needs a stored session",
          );
        }
        summary = await importFavoriteFolder(
          appHttpClient,
          account.credentials,
          target.mediaId,
          importOptions,
        );
      } else {
        try {
          summary = await fetchFolderAnonymously(target.mediaId, appHttpClient, importOptions);
        } catch (cause) {
          if (!isBilibiliFolderPrivate(cause)) {
            throw cause;
          }
          const account = await readUsableAccount();
          if (account === null) {
            throw cause;
          }
          // A folder can turn private between pages, so continue from the last
          // page that was fully ingested rather than from page 1.
          const resumePage = Math.max(1, state.completedPage + 1);
          state.currentPage = resumePage;
          summary = await importFavoriteFolder(appHttpClient, account.credentials, target.mediaId, {
            ...importOptions,
            startPage: resumePage,
          });
        }
      }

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
      const reason = classify(cause);
      state.phase = "paused";
      state.pauseReason = reason;
      // "private" has no useful developer detail to show; the UI renders its
      // copy from pauseReason, just like the other non-failure pause reasons.
      state.message = reason === "private" ? null : describe(cause);
      state.finishedAt = Date.now();
      await writeCursor(
        target.mediaId,
        state.completedPage,
        state.folderProcessed,
        "paused",
        reason,
      );
      if (reason === "unauthorized") {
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

/** Counts for the retried rows; the four buckets are mutually exclusive. */
export interface RetryFailuresResult {
  readonly succeeded: number;
  readonly duplicated: number;
  readonly invalid: number;
  readonly failed: readonly ImportFailure[];
  /** Ids recovered by this retry, so the batch stays complete for categorization. */
  readonly itemIds: readonly string[];
}

/** Retry only the failed rows; successful imports are never touched. */
export async function retryFailedImports(
  failures: readonly ImportFailure[],
): Promise<RetryFailuresResult> {
  let succeeded = 0;
  let duplicated = 0;
  let invalid = 0;
  const failed: ImportFailure[] = [];
  const itemIds: string[] = [];

  for (const failure of failures) {
    try {
      const result = await ingestImported(importInputFor(failure.item, failure.mediaId));
      if (!itemIds.includes(result.item.id)) {
        itemIds.push(result.item.id);
      }
      // Same rule as the main loop (classifyImportedRow): a retried row lands in
      // exactly one bucket, so the four counts keep adding up to the rows walked.
      switch (
        classifyImportedRow({
          invalid: failure.item.invalid,
          duplicated: result.duplicated,
        })
      ) {
        case "invalid":
          invalid += 1;
          break;
        case "duplicated":
          duplicated += 1;
          break;
        case "succeeded":
          succeeded += 1;
          break;
      }
    } catch (cause) {
      failed.push({ ...failure, reason: describe(cause) });
    }
  }
  return { succeeded, duplicated, invalid, failed, itemIds };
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
    walkedBefore: run.walkedBefore,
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
    itemIds: [...run.itemIds],
  };
}

function snapshot(state: RunState): BilibiliImportRun {
  return {
    folders: state.folders,
    currentIndex: state.currentIndex,
    totalItems: state.totalItems,
    processed: state.processed,
    walkedBefore: state.walkedBefore,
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
    itemIds: [...state.itemIds],
  };
}

function classify(cause: unknown): BilibiliImportPauseReason {
  if (isBilibiliFolderPrivate(cause)) {
    return "private";
  }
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
