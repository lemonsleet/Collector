import { DatabaseSync } from "node:sqlite";
import type { SQLiteDatabase } from "expo-sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  MIGRATION_V1_SQL,
  MIGRATION_V2_SQL,
  MIGRATION_V3_SQL,
  MIGRATION_V4_SQL,
  MIGRATION_V5_SQL,
} from "./migrations";

/**
 * Feed paging against a real SQLite engine (node:sqlite), same boundary trick as
 * folderRepo.test.ts: expo-sqlite is replaced through `./database`, so the SQL
 * under test is the production SQL.
 *
 * What matters here is the contract the Feed screen depends on:
 *  - a page is `limit` rows, never more;
 *  - nextCursor is null exactly when the collection ends inside that page;
 *  - walking page by page visits every row once (no gaps, no repeats), even
 *    when every row shares one saved_at.
 */

const holder = vi.hoisted(() => ({ db: null as SQLiteDatabase | null }));

vi.mock("./database", () => ({
  getDatabase: async (): Promise<SQLiteDatabase> => {
    if (holder.db === null) {
      throw new Error("test database is not open");
    }
    return holder.db;
  },
}));

import {
  archiveItem,
  favoriteItem,
  listFeedPage,
  listInvalidItemIds,
  listRecent,
  readSourceMeta,
  saveSourceMeta,
  SOURCE_META_INVALID,
  unfavoriteItem,
} from "./itemRepo";

type Bind = string | number | bigint | null | Uint8Array;

class TestDatabase {
  private readonly engine: DatabaseSync;

  constructor() {
    this.engine = new DatabaseSync(":memory:");
    // Every migration, in order: the repositories are written against the latest
    // schema, and a test that stopped at v1 would pass while the real database
    // (folders.parent_id, items.archived_at) rejects the same SQL.
    for (const sql of [
      MIGRATION_V1_SQL,
      MIGRATION_V2_SQL,
      MIGRATION_V3_SQL,
      MIGRATION_V4_SQL,
      MIGRATION_V5_SQL,
    ]) {
      this.engine.exec(sql);
    }
  }

  private static binds(params: readonly unknown[]): Bind[] {
    const flat =
      params.length === 1 && Array.isArray(params[0]) ? (params[0] as unknown[]) : [...params];
    return flat as Bind[];
  }

  exec(sql: string, ...params: readonly unknown[]): void {
    this.engine.prepare(sql).run(...TestDatabase.binds(params));
  }

  async runAsync(
    sql: string,
    ...params: readonly unknown[]
  ): Promise<{ changes: number; lastInsertRowId: number }> {
    const info = this.engine.prepare(sql).run(...TestDatabase.binds(params));
    return { changes: Number(info.changes), lastInsertRowId: Number(info.lastInsertRowid) };
  }

  async getFirstAsync<T>(sql: string, ...params: readonly unknown[]): Promise<T | null> {
    const row = this.engine.prepare(sql).get(...TestDatabase.binds(params));
    return row === undefined ? null : (row as T);
  }

  async getAllAsync<T>(sql: string, ...params: readonly unknown[]): Promise<T[]> {
    return this.engine.prepare(sql).all(...TestDatabase.binds(params)) as T[];
  }

  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    this.engine.exec("BEGIN");
    try {
      await task();
      this.engine.exec("COMMIT");
    } catch (cause) {
      this.engine.exec("ROLLBACK");
      throw cause;
    }
  }

  close(): void {
    this.engine.close();
  }
}

let db: TestDatabase;

/**
 * Insert one row with an explicit saved_at so ordering is deterministic.
 * `savedAt` repeats on purpose in the tie-break test.
 */
function insertItem(id: string, savedAt: number): void {
  db.exec(
    "INSERT INTO items (id, platform, url_canonical, url_raw, content_type, origin, status, " +
      "saved_at, updated_at) VALUES (?, 'bilibili', ?, ?, 'video', '[\"sync\"]', 'ready', ?, ?);",
    id,
    "https://example.com/" + id,
    "https://example.com/" + id,
    savedAt,
    savedAt,
  );
}

beforeEach(() => {
  db = new TestDatabase();
  holder.db = db as unknown as SQLiteDatabase;
});

afterEach(() => {
  holder.db = null;
  db.close();
});

describe("listFeedPage", () => {
  it("returns the first page and a cursor while more rows remain", async () => {
    for (let index = 0; index < 120; index += 1) {
      insertItem("item-" + String(index).padStart(3, "0"), 1_000 + index);
    }

    const first = await listFeedPage({ limit: 50 });
    expect(first.items).toHaveLength(50);
    expect(first.nextCursor).not.toBeNull();
    // Newest first.
    expect(first.items[0]?.id).toBe("item-119");
  });

  it("ends with a null cursor when the collection fits in one page", async () => {
    insertItem("only-one", 1_000);
    const page = await listFeedPage({ limit: 50 });
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBeNull();
  });

  it("reports the exact boundary: 50 rows means no more pages", async () => {
    for (let index = 0; index < 50; index += 1) {
      insertItem("item-" + String(index), 1_000 + index);
    }
    const page = await listFeedPage({ limit: 50 });
    expect(page.items).toHaveLength(50);
    // The +1 probe read nothing extra, so there is genuinely nothing left.
    expect(page.nextCursor).toBeNull();
  });

  it("pages through every row once, ties on saved_at included", async () => {
    // Same saved_at everywhere: the id tie-break is the only thing separating
    // rows, and a broken cursor would repeat or skip here.
    for (let index = 0; index < 123; index += 1) {
      insertItem("item-" + String(index).padStart(3, "0"), 5_000);
    }

    const seen: string[] = [];
    let cursor: string | null = null;
    for (let pageNumber = 0; pageNumber < 10; pageNumber += 1) {
      const page = await listFeedPage({ limit: 50, cursor });
      seen.push(...page.items.map((item) => item.id));
      cursor = page.nextCursor;
      if (cursor === null) {
        break;
      }
    }

    expect(seen).toHaveLength(123);
    expect(new Set(seen).size).toBe(123);
  });

  it("narrows by platform so the cursor belongs to the filtered set", async () => {
    insertItem("bili-1", 3_000);
    insertItem("bili-2", 2_000);
    db.exec(
      "INSERT INTO items (id, platform, url_canonical, url_raw, content_type, origin, status, " +
        "saved_at, updated_at) VALUES ('web-1', 'web', 'https://example.com/w', " +
        "'https://example.com/w', 'link', '[\"share\"]', 'ready', 4000, 4000);",
    );

    const page = await listFeedPage({ limit: 1, filter: { platform: "bilibili" } });
    expect(page.items.map((item) => item.id)).toEqual(["bili-1"]);
    const next = await listFeedPage({
      limit: 1,
      cursor: page.nextCursor,
      filter: { platform: "bilibili" },
    });
    expect(next.items.map((item) => item.id)).toEqual(["bili-2"]);
    expect(next.nextCursor).toBeNull();
  });
});

describe("favorite", () => {
  it("stars and unstars without touching the archive state", async () => {
    insertItem("item-a", 1_700_000_000_000);
    expect((await listRecent(10))[0]?.favoritedAt).toBeNull();

    await favoriteItem("item-a");
    const starred = (await listRecent(10))[0];
    expect(starred?.favoritedAt).not.toBeNull();
    // The star is a separate axis: the item is still in the collection.
    expect(starred?.archivedAt).toBeNull();

    await unfavoriteItem("item-a");
    expect((await listRecent(10))[0]?.favoritedAt).toBeNull();
  });

  it("is idempotent: starring twice keeps the first timestamp", async () => {
    insertItem("item-a", 1_700_000_000_000);
    await favoriteItem("item-a");
    const first = (await listRecent(10))[0]?.favoritedAt;

    await new Promise((resolve) => setTimeout(resolve, 5));
    await favoriteItem("item-a");
    expect((await listRecent(10))[0]?.favoritedAt).toBe(first);
  });

  it("keeps archive and star independent in both directions", async () => {
    insertItem("item-a", 1_700_000_000_000);

    // Archive does not star.
    await archiveItem("item-a");
    const archived = (await listRecent(10, null, { archived: true }))[0];
    expect(archived?.favoritedAt).toBeNull();

    // Star does not unarchive.
    await favoriteItem("item-a");
    const stillArchived = (await listRecent(10, null, { archived: true }))[0];
    expect(stillArchived?.favoritedAt).not.toBeNull();
    expect(stillArchived?.archivedAt).not.toBeNull();
    // ...and it did not reappear in the feed.
    expect(await listRecent(10, null, { archived: false })).toHaveLength(0);
  });
});

describe("invalid marker", () => {
  it("round-trips through item_source_meta", async () => {
    insertItem("item-a", 1_000);
    await saveSourceMeta("item-a", { [SOURCE_META_INVALID]: "1" });
    expect(await readSourceMeta("item-a", SOURCE_META_INVALID)).toBe("1");
  });

  it("is reported per item and only for the ones actually marked", async () => {
    insertItem("gone", 3_000);
    insertItem("fine", 2_000);
    insertItem("unmarked", 1_000);
    await saveSourceMeta("gone", { [SOURCE_META_INVALID]: "1" });
    await saveSourceMeta("fine", { [SOURCE_META_INVALID]: "0" });

    const invalid = await listInvalidItemIds(["gone", "fine", "unmarked", "missing"]);
    expect([...invalid]).toEqual(["gone"]);
  });

  it("is empty for an empty page instead of querying", async () => {
    expect((await listInvalidItemIds([])).size).toBe(0);
  });
});
