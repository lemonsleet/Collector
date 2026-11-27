import { describe, expect, it } from "vitest";

import { classifyImportedRow, type ImportRowBucket } from "./importCounts";

/**
 * The import result page shows 成功 / 已存在 / 失效 / 失败 and, underneath,
 * "共读取 N 条". The user checks those numbers against the folder size, so the
 * four buckets must partition the rows walked -- no row in two buckets, no row
 * in none.
 *
 * The regression these tests lock: 失效 used to be a flag ANDed on top of
 * 成功/已存在, so a 288-item folder could report 276 + 36 = 312. The fix is that
 * "invalid" is a bucket, not an adjective.
 */

/** Stand-in for the counters the import loop mutates, minus the ingest plumbing. */
function tally(rows: readonly { invalid: boolean; duplicated: boolean }[]): {
  succeeded: number;
  duplicated: number;
  invalid: number;
  processed: number;
} {
  const counts = { succeeded: 0, duplicated: 0, invalid: 0, processed: 0 };
  for (const row of rows) {
    const bucket: ImportRowBucket = classifyImportedRow(row);
    counts[bucket] += 1;
    counts.processed += 1;
  }
  return counts;
}

describe("classifyImportedRow", () => {
  it("files a new valid row as succeeded", () => {
    expect(classifyImportedRow({ invalid: false, duplicated: false })).toBe("succeeded");
  });

  it("files an existing valid row as duplicated", () => {
    expect(classifyImportedRow({ invalid: false, duplicated: true })).toBe("duplicated");
  });

  it("files an invalid row as invalid even when its row was just inserted", () => {
    // The row IS written to the collection (marking is not cleanup); it simply
    // must not also be reported as 成功, or the four counts would double-count.
    expect(classifyImportedRow({ invalid: true, duplicated: false })).toBe("invalid");
  });

  it("files an invalid row as invalid even when it already existed", () => {
    expect(classifyImportedRow({ invalid: true, duplicated: true })).toBe("invalid");
  });
});

describe("import counters", () => {
  it("sums to the rows read instead of rows read plus invalid rows", () => {
    // 20 walked rows: 12 new, 4 existing, 3 invalid, 1 that threw.
    const rows = [
      ...Array.from({ length: 12 }, () => ({ invalid: false, duplicated: false })),
      ...Array.from({ length: 4 }, () => ({ invalid: false, duplicated: true })),
      ...Array.from({ length: 3 }, () => ({ invalid: true, duplicated: false })),
    ];
    const counts = tally(rows);
    const failed = 1;

    expect(counts.succeeded).toBe(12);
    expect(counts.duplicated).toBe(4);
    expect(counts.invalid).toBe(3);
    // The invariant the result page relies on.
    expect(counts.succeeded + counts.duplicated + counts.invalid + failed).toBe(20);
    // The old bug: 15 + 3 = 18 would have been reported against 20 rows read.
    expect(counts.processed).toBe(19);
  });

  it("never reports more invalid rows than rows walked", () => {
    const rows = [
      ...Array.from({ length: 24 }, () => ({ invalid: true, duplicated: false })),
      ...Array.from({ length: 24 }, () => ({ invalid: true, duplicated: true })),
    ];
    const counts = tally(rows);
    expect(counts.invalid).toBe(48);
    expect(counts.succeeded).toBe(0);
    expect(counts.duplicated).toBe(0);
    expect(counts.invalid).toBe(counts.processed);
  });
});
