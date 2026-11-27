import { getDatabase } from "./database";

/**
 * Import cursor for the Bilibili favorite chain (IMPORT-BILIBILI §1: "记录
 * sync_state.cursor (media_id + pn + last_fav_time)"). The schema's sync_state
 * table (v1) is reused as-is, so this needs no migration.
 *
 * `processed` is per folder: it is what the folder row shows as "上次导入到第 N 页"
 * and what the progress screen seeds its counter with. `last_error` only ever
 * holds a short taxonomy kind, never a platform message or a credential.
 */

export const BILIBILI_SOURCE_ID = "bilibili";

export type BilibiliSyncStatus = "running" | "paused" | "done" | "failed";

export interface BilibiliSyncCursor {
  /** Last fully processed page; 0 when nothing completed yet. */
  readonly page: number;
  /** Items handled in this folder by the run that wrote the cursor. */
  readonly processed: number;
  readonly status: BilibiliSyncStatus;
  readonly updatedAt: number;
}

interface SyncRow {
  cursor: string | null;
  status: string | null;
}

function parseStatus(value: string | null): BilibiliSyncStatus | null {
  switch (value) {
    case "running":
    case "paused":
    case "done":
    case "failed":
      return value;
    default:
      return null;
  }
}

export async function readBilibiliSyncCursor(mediaId: string): Promise<BilibiliSyncCursor | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<SyncRow>(
    "SELECT cursor, status FROM sync_state WHERE source_id = ? AND remote_collection_id = ?;",
    BILIBILI_SOURCE_ID,
    mediaId,
  );
  if (row === null || row.cursor === null) {
    return null;
  }
  const status = parseStatus(row.status);
  if (status === null) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(row.cursor);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    const page = typeof record.page === "number" ? Math.max(0, Math.trunc(record.page)) : 0;
    const processed =
      typeof record.processed === "number" ? Math.max(0, Math.trunc(record.processed)) : 0;
    const updatedAt =
      typeof record.updatedAt === "number" ? Math.max(0, Math.trunc(record.updatedAt)) : 0;
    return { page, processed, status, updatedAt };
  } catch {
    return null;
  }
}

export async function writeBilibiliSyncCursor(
  mediaId: string,
  cursor: BilibiliSyncCursor,
  lastError: string | null = null,
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    "INSERT INTO sync_state (source_id, remote_collection_id, cursor, status, last_error) " +
      "VALUES (?, ?, ?, ?, ?) " +
      "ON CONFLICT(source_id, remote_collection_id) DO UPDATE SET " +
      "cursor = excluded.cursor, status = excluded.status, last_error = excluded.last_error;",
    BILIBILI_SOURCE_ID,
    mediaId,
    JSON.stringify({
      page: cursor.page,
      processed: cursor.processed,
      updatedAt: cursor.updatedAt,
    }),
    cursor.status,
    lastError,
  );
}

/** "重新开始": forget the resume point for one folder. */
export async function clearBilibiliSyncCursor(mediaId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    "DELETE FROM sync_state WHERE source_id = ? AND remote_collection_id = ?;",
    BILIBILI_SOURCE_ID,
    mediaId,
  );
}
