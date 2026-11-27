/**
 * Which of the four exclusive buckets one walked import row belongs to.
 *
 * Lives in its own platform-free module so the rule can be unit-tested without
 * a network, a database or a store -- bilibiliImport.ts pulls in expo-secure-store
 * and the ingest pipeline, which cannot load under a plain Node test runner.
 *
 *   item.invalid      -> "invalid"    (row is still written; marking is not cleanup)
 *   result.duplicated -> "duplicated"
 *   otherwise         -> "succeeded"
 *
 * A row that throws never reaches here; the caller files it as "failed". Since
 * every walked row takes exactly one branch, succeeded + duplicated + invalid +
 * failed.length always equals the number of rows actually read -- which is what
 * makes the result page's four numbers add up to "共读取 N 条".
 */
export type ImportRowBucket = "succeeded" | "duplicated" | "invalid";

export interface ImportRowClassification {
  /** attr != 0 on the platform row: the video is gone / private. */
  readonly invalid: boolean;
  /** The row already existed locally; only its "sync" origin was merged. */
  readonly duplicated: boolean;
}

export function classifyImportedRow(row: ImportRowClassification): ImportRowBucket {
  if (row.invalid) {
    return "invalid";
  }
  return row.duplicated ? "duplicated" : "succeeded";
}
