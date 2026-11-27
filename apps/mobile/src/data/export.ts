import {
  buildExportPayload,
  CATEGORY_L1_VALUES,
  serializeExport,
  type CategoryL1,
  type ExportCategoryV1,
  type ExportFolderInput,
  type ExportItemInput,
  type Item,
} from "@collector/core";
import * as FileSystem from "expo-file-system/legacy";

import { deliverExportFile, ExportDeliveryError } from "../platform/exportDelivery";
import { getDatabase } from "./database";
import { listRecent } from "./itemRepo";

/**
 * Backup export (PRD §7.6, ARCHITECTURE §3.5).
 *
 * The file is written in three phases so a failure never leaves a half backup:
 *   1. read the library page by page (200 rows at a time, cancelled between pages);
 *   2. serialize into `<name>.json.tmp`, flushing each page to disk;
 *   3. only after the whole document is on disk, rename the temp file to
 *      `<name>.json` and hand it to the OS picker / share sheet.
 * Every exit path (success, cancel, error) removes the app-private copies; the
 * only file that survives is the one the user chose to keep.
 *
 * Nothing here reads secure storage: keys and login state are not part of the
 * export contract and are never touched.
 */

/** Rows per query and per file flush (PRD §7.6: 200 per flush). */
export const EXPORT_PAGE_SIZE = 200;

export interface ExportProgress {
  readonly written: number;
  readonly total: number;
}

export interface ExportOptions {
  readonly appVersion: string;
  /** Injectable clock for tests; defaults to Date.now(). */
  readonly now?: number;
  /** Polled between pages and before each flush. */
  readonly isCancelled?: () => boolean;
  readonly onProgress?: (progress: ExportProgress) => void;
}

export type ExportFailureReason = "write" | "delivery" | "unsupported";

export type ExportOutcome =
  | {
      readonly status: "exported";
      readonly itemCount: number;
      readonly fileName: string;
      readonly displayPath: string;
    }
  | { readonly status: "cancelled" }
  | { readonly status: "failed"; readonly reason: ExportFailureReason };

/** Thrown internally when the user cancels; never escapes exportBackup(). */
class ExportCancelledError extends Error {
  constructor() {
    super("export cancelled");
    this.name = "ExportCancelledError";
  }
}

/**
 * Build, write and deliver one backup.
 *
 * An empty library exports a valid document with empty `items`/`folders`/
 * `categories` arrays (AC-28); there is no "nothing to export" error.
 */
export async function exportBackup(options: ExportOptions): Promise<ExportOutcome> {
  const now = options.now ?? Date.now();
  const cancelled = options.isCancelled ?? (() => false);
  const fileName = exportFileName(now);

  const cacheDirectory = FileSystem.cacheDirectory;
  if (cacheDirectory === null) {
    return { status: "failed", reason: "write" };
  }
  const directoryUri = cacheDirectory + "exports/";
  const tempUri = directoryUri + fileName + ".tmp";
  const finalUri = directoryUri + fileName;

  try {
    await FileSystem.makeDirectoryAsync(directoryUri, { intermediates: true });
    await FileSystem.deleteAsync(tempUri, { idempotent: true });
    await FileSystem.deleteAsync(finalUri, { idempotent: true });

    if (cancelled()) {
      throw new ExportCancelledError();
    }

    const items = await readAllItems(cancelled);
    const folders = await readFolders(new Set(items.map((item) => item.id)));
    const categories = await readCategories();
    const payload = buildExportPayload(items, folders, {
      exportedAt: now,
      appVersion: options.appVersion,
      categories,
    });

    let appended = false;
    await serializeExport(
      payload,
      async (chunk) => {
        if (cancelled()) {
          throw new ExportCancelledError();
        }
        // Legacy writeAsStringAsync opens and closes the file per call, so every
        // page is flushed to disk before the next query runs.
        await FileSystem.writeAsStringAsync(tempUri, chunk, {
          encoding: FileSystem.EncodingType.UTF8,
          append: appended,
        });
        appended = true;
      },
      {
        pageSize: EXPORT_PAGE_SIZE,
        onProgress: (written, total) => options.onProgress?.({ written, total }),
      },
    );

    const tempInfo = await FileSystem.getInfoAsync(tempUri);
    if (!tempInfo.exists || tempInfo.size === 0) {
      throw new Error("export: nothing was written");
    }

    // Success only now: the temp file becomes the backup under its real name.
    await FileSystem.deleteAsync(finalUri, { idempotent: true });
    await FileSystem.moveAsync({ from: tempUri, to: finalUri });

    if (cancelled()) {
      throw new ExportCancelledError();
    }

    const delivery = await deliverExportFile(finalUri, fileName);
    if (delivery.kind === "cancelled") {
      return { status: "cancelled" };
    }
    return {
      status: "exported",
      itemCount: payload.items.length,
      fileName,
      displayPath: delivery.displayPath,
    };
  } catch (cause) {
    if (cause instanceof ExportCancelledError) {
      return { status: "cancelled" };
    }
    if (cause instanceof ExportDeliveryError) {
      return {
        status: "failed",
        reason: cause.kind === "unsupported" ? "unsupported" : "delivery",
      };
    }
    return { status: "failed", reason: "write" };
  } finally {
    // Neither the temp file nor the app-private copy outlives a run, including
    // the path where the user cancelled the picker or the share sheet.
    await removeFile(tempUri);
    await removeFile(finalUri);
  }
}

/** `Collector-YYYY-MM-DD.json` in the device's local timezone. */
export function exportFileName(now: number): string {
  const date = new Date(now);
  const pad = (value: number): string => String(value).padStart(2, "0");
  return (
    "Collector-" +
    date.getFullYear() +
    "-" +
    pad(date.getMonth() + 1) +
    "-" +
    pad(date.getDate()) +
    ".json"
  );
}

/**
 * Newest first, 200 rows per page, using the same savedAt:id cursor as the feed
 * so equal timestamps never repeat or skip a row.
 */
async function readAllItems(cancelled: () => boolean): Promise<ExportItemInput[]> {
  const items: Item[] = [];
  let cursor: string | null = null;

  for (;;) {
    if (cancelled()) {
      throw new ExportCancelledError();
    }
    const page = await listRecent(EXPORT_PAGE_SIZE, cursor);
    if (page.length === 0) {
      break;
    }
    items.push(...page);
    if (page.length < EXPORT_PAGE_SIZE) {
      break;
    }
    const last = page[page.length - 1];
    if (last === undefined) {
      break;
    }
    const next = last.savedAt + ":" + last.id;
    if (next === cursor) {
      break;
    }
    cursor = next;
  }

  if (items.length === 0) {
    return items;
  }
  const tags = await readConfirmedTags();
  return items.map((item) => {
    const names = tags.get(item.id);
    return names === undefined ? item : { ...item, tags: names };
  });
}

interface TagRow {
  item_id: string;
  name: string;
}

/** Confirmed tags only: AI proposals are a review queue, not user data yet. */
async function readConfirmedTags(): Promise<Map<string, string[]>> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<TagRow>(
    "SELECT it.item_id AS item_id, t.name AS name FROM item_tags it " +
      "JOIN tags t ON t.id = it.tag_id WHERE it.confirmed = 1 ORDER BY t.name ASC;",
  );
  const byItem = new Map<string, string[]>();
  for (const row of rows) {
    const names = byItem.get(row.item_id);
    if (names === undefined) {
      byItem.set(row.item_id, [row.name]);
    } else {
      names.push(row.name);
    }
  }
  return byItem;
}

interface FolderRow {
  id: string;
  name: string;
}

interface FolderItemRow {
  folder_id: string;
  item_id: string;
}

/** "我的分类" (folders) plus membership in the folder's display order. */
async function readFolders(exportedIds: ReadonlySet<string>): Promise<ExportFolderInput[]> {
  const db = await getDatabase();
  const folders = await db.getAllAsync<FolderRow>(
    "SELECT id, name FROM folders ORDER BY sort_order ASC, created_at ASC;",
  );
  if (folders.length === 0) {
    return [];
  }

  const members = await db.getAllAsync<FolderItemRow>(
    "SELECT folder_id, item_id FROM folder_items ORDER BY folder_id ASC, added_at ASC;",
  );
  const byFolder = new Map<string, string[]>();
  for (const folder of folders) {
    byFolder.set(folder.id, []);
  }
  for (const member of members) {
    if (!exportedIds.has(member.item_id)) {
      continue;
    }
    const ids = byFolder.get(member.folder_id);
    if (ids !== undefined) {
      ids.push(member.item_id);
    }
  }

  return folders.map((folder) => ({
    id: folder.id,
    name: folder.name,
    itemIds: byFolder.get(folder.id) ?? [],
  }));
}

interface CategoryRow {
  id: string;
  l1: string;
  name: string;
}

/** L2 rows; a row with an unknown L1 is skipped so the v1 contract stays valid. */
async function readCategories(): Promise<ExportCategoryV1[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<CategoryRow>(
    "SELECT id, l1, name FROM categories ORDER BY l1 ASC, name ASC;",
  );
  const categories: ExportCategoryV1[] = [];
  for (const row of rows) {
    if (!isCategoryL1(row.l1)) {
      continue;
    }
    categories.push({ id: row.id, l1: row.l1, name: row.name });
  }
  return categories;
}

function isCategoryL1(value: string): value is CategoryL1 {
  return (CATEGORY_L1_VALUES as readonly string[]).includes(value);
}

async function removeFile(uri: string): Promise<void> {
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    // Cleanup of the app-private copy must never mask the export result.
  }
}
