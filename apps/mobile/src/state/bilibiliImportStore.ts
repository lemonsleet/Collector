import { create } from "zustand";

import {
  buildResumeTargets,
  createBilibiliImportRun,
  retryFailedImports,
  runBilibiliImport,
  type BilibiliImportRun,
  type BilibiliImportSeed,
  type ImportFolderTarget,
} from "../data/bilibiliImport";
import { useBilibiliStore } from "./bilibiliStore";

/**
 * Owns the single in-flight import (IMPORT-BILIBILI §3: "可返回后台继续").
 *
 * The runner promise lives here rather than in a screen, so navigating away from
 * the progress page (or opening the feed) does not cancel it. \`generation\` is the
 * hard stop: clearing/replacing a run makes the old runner's next cancellation
 * check fail and its late updates are dropped.
 */

interface BilibiliImportState {
  readonly run: BilibiliImportRun | null;
  readonly cancelling: boolean;
  readonly retrying: boolean;
  start: (targets: readonly ImportFolderTarget[]) => Promise<void>;
  resume: () => Promise<void>;
  cancel: () => void;
  retryFailed: () => Promise<void>;
  clear: () => void;
}

let generation = 0;
let cancelRequested = false;

export const useBilibiliImportStore = create<BilibiliImportState>((set, get) => {
  const launch = async (
    targets: readonly ImportFolderTarget[],
    seed: BilibiliImportSeed | undefined,
    provisional: BilibiliImportRun | null,
  ): Promise<void> => {
    const token = generation + 1;
    generation = token;
    cancelRequested = false;
    set({ cancelling: false, retrying: false });
    if (provisional !== null) {
      set({ run: provisional });
    }

    let final: BilibiliImportRun;
    try {
      final = await runBilibiliImport({
        targets,
        seed,
        onUpdate: (next) => {
          if (token === generation) {
            set({ run: next });
          }
        },
        isCancelled: () => cancelRequested || token !== generation,
      });
    } catch {
      // Defensive: the runner is written not to reject, but a store left in
      // "running" would never offer 继续 again.
      const current = get().run;
      if (token === generation && current !== null) {
        set({
          run: {
            ...current,
            phase: "paused",
            pauseReason: "failed",
            message: "导入意外中断，可以继续或重新选择",
            finishedAt: Date.now(),
          },
          cancelling: false,
        });
      }
      return;
    }

    if (token !== generation) {
      return;
    }
    set({ run: final, cancelling: false });
    if (final.pauseReason === "unauthorized") {
      await useBilibiliStore.getState().refresh();
    }
  };

  return {
    run: null,
    cancelling: false,
    retrying: false,

    async start(targets) {
      if (targets.length === 0) {
        return;
      }
      const current = get().run;
      if (current !== null && current.phase === "running") {
        return;
      }
      await launch(targets, undefined, createBilibiliImportRun(targets));
    },

    async resume() {
      const run = get().run;
      if (run === null || run.phase === "running") {
        return;
      }
      const targets = buildResumeTargets(run);
      if (targets.length === 0) {
        return;
      }
      const seed: BilibiliImportSeed = {
        folders: run.folders,
        folderOffset: run.currentIndex,
        totalItems: run.totalItems,
        // The counters carry over: 继续导入 continues the same batch, so the
        // four buckets keep describing every row this batch has walked.
        processed: run.processed,
        walkedBefore: run.walkedBefore,
        succeeded: run.succeeded,
        duplicated: run.duplicated,
        invalid: run.invalid,
        failed: run.failed,
        pagesFetched: run.pagesFetched,
        startedAt: run.startedAt,
        itemIds: run.itemIds,
      };
      await launch(targets, seed, {
        ...run,
        phase: "running",
        pauseReason: null,
        message: null,
        finishedAt: null,
      });
    },

    cancel() {
      const run = get().run;
      if (run === null || run.phase !== "running") {
        return;
      }
      cancelRequested = true;
      set({ cancelling: true });
    },

    async retryFailed() {
      const run = get().run;
      if (run === null || run.failed.length === 0 || get().retrying) {
        return;
      }
      const token = generation;
      set({ retrying: true });
      try {
        const outcome = await retryFailedImports(run.failed);
        const current = get().run;
        if (token !== generation || current === null) {
          set({ retrying: false });
          return;
        }
        set({
          run: {
            ...current,
            succeeded: current.succeeded + outcome.succeeded,
            duplicated: current.duplicated + outcome.duplicated,
            invalid: current.invalid + outcome.invalid,
            failed: outcome.failed,
            itemIds: [
              ...current.itemIds,
              ...outcome.itemIds.filter((id) => !current.itemIds.includes(id)),
            ],
          },
          retrying: false,
        });
      } catch {
        set({ retrying: false });
      }
    },

    clear() {
      generation += 1;
      cancelRequested = true;
      set({ run: null, cancelling: false, retrying: false });
    },
  };
});
