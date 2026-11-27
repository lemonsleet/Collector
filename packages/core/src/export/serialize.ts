import type { ExportV1 } from "./schema";

/** Items per flush; PRD §7.6 requires a flush every 200 items. */
export const EXPORT_PAGE_SIZE = 200;

/** Receives one piece of the document; the app appends it to the file. */
export type ExportChunkSink = (chunk: string) => void | Promise<void>;

export interface SerializeExportOptions {
  /** Items per emitted chunk; defaults to EXPORT_PAGE_SIZE. */
  readonly pageSize?: number;
  /** Called after every chunk with the item count written so far. */
  readonly onProgress?: (written: number, total: number) => void;
}

/**
 * Serialize the v1 document into `sink` page by page (ARCHITECTURE §3.5).
 *
 * Never builds the whole file as one string: each chunk holds at most
 * `pageSize` items, so a 1000-item library peaks at one 200-item page plus the
 * folder/category metadata instead of the full document. The concatenation of
 * every chunk is the exact JSON document, in contract field order.
 */
export async function serializeExport(
  payload: ExportV1,
  sink: ExportChunkSink,
  options: SerializeExportOptions = {},
): Promise<void> {
  if (!Number.isSafeInteger(payload.exportedAt)) {
    // JSON.stringify would emit null and silently break the contract.
    throw new Error("serializeExport: exportedAt must be a safe integer");
  }

  const pageSize = Math.max(1, Math.trunc(options.pageSize ?? EXPORT_PAGE_SIZE));
  const total = payload.items.length;

  await sink(
    '{"schemaVersion":' +
      String(payload.schemaVersion) +
      ',"exportedAt":' +
      String(payload.exportedAt) +
      ',"appVersion":' +
      JSON.stringify(payload.appVersion) +
      ',"items":[',
  );

  let prefix = "";
  for (let start = 0; start < total; start += pageSize) {
    const pageItems = payload.items.slice(start, start + pageSize);
    if (pageItems.length === 0) {
      continue;
    }
    await sink(prefix + pageItems.map((item) => JSON.stringify(item)).join(","));
    prefix = ",";
    options.onProgress?.(Math.min(start + pageItems.length, total), total);
  }

  await sink(
    '],"folders":' +
      JSON.stringify(payload.folders) +
      ',"categories":' +
      JSON.stringify(payload.categories) +
      "}",
  );
}
