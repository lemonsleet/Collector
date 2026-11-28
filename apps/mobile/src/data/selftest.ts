import { openDatabase } from "./db";

/**
 * On-device verification for M0 item 4 on the shipped SQLite build (3.50.3):
 *  - does FTS5 expose the trigram tokenizer,
 *  - does the 1-2 character limitation we measured on desktop reproduce here,
 *  - is the LIKE fallback fast enough at a few hundred rows.
 *
 * Throwaway harness for the stage 5 gate; not part of the product surface.
 */
export type DbSelfTest = {
  sqliteVersion: string;
  tables: number;
  seeded: number;
  seedMs: number;
  ftsLong: number;
  ftsLongMs: number;
  ftsShort: number;
  ftsShortMs: number;
  likeShort: number;
  likeShortMs: number;
  error?: string;
};

const WORDS = ["机器学习", "向量", "索引", "数据库", "神经网络", "推理", "缓存", "并发"];

export async function runDbSelfTest(): Promise<DbSelfTest> {
  const base: DbSelfTest = {
    sqliteVersion: "?",
    tables: 0,
    seeded: 0,
    seedMs: 0,
    ftsLong: -1,
    ftsLongMs: 0,
    ftsShort: -1,
    ftsShortMs: 0,
    likeShort: -1,
    likeShortMs: 0,
  };
  try {
    const db = await openDatabase();
    const v = await db.getFirstAsync<{ v: string }>("select sqlite_version() as v");
    base.sqliteVersion = v?.v ?? "?";
    const t = await db.getFirstAsync<{ n: number }>(
      "select count(*) as n from sqlite_master where type='table' and name not like 'sqlite_%'",
    );
    base.tables = t?.n ?? 0;

    await db.runAsync("delete from items where id like 'selftest-%'");
    await db.runAsync("delete from items_fts where rowid not in (select rowid from items)");

    // Seed 300 rows so latency numbers mean something on-device.
    const seedStart = Date.now();
    for (let i = 0; i < 300; i++) {
      const title = "自检条目 " + WORDS[i % WORDS.length] + " " + i;
      const body = WORDS.join("，") + "。" + "这一段用来测试中文全文检索在真机上的表现。".repeat(3);
      const summary = i % 7 === 0 ? "这条讲机器学习与索引优化" : "常规摘要 " + i;
      await db.runAsync(
        "insert into items (id, platform, url_canonical, url_raw, content_type, title, body_text, summary, notes, origin, status, saved_at, updated_at) values (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        "selftest-" + i,
        "web",
        "https://example.com/st/" + i,
        "https://example.com/st/" + i,
        "link",
        title,
        body,
        summary,
        "",
        JSON.stringify(["manual"]),
        "ready",
        Date.now(),
        Date.now(),
      );
      const row = await db.getFirstAsync<{ rowid: number }>(
        "select rowid as rowid from items where id = ?",
        "selftest-" + i,
      );
      await db.runAsync(
        "insert into items_fts (rowid, title, summary, notes, body_text) values (?,?,?,?,?)",
        row?.rowid ?? 0,
        title,
        summary,
        "",
        body,
      );
    }
    base.seeded = 300;
    base.seedMs = Date.now() - seedStart;

    const q1 = Date.now();
    const long = await db.getAllAsync<{ n: number }>(
      "select count(*) as n from items_fts where items_fts match ?",
      '"机器学习"',
    );
    base.ftsLong = long[0]?.n ?? -1;
    base.ftsLongMs = Date.now() - q1;

    const q2 = Date.now();
    const short = await db.getAllAsync<{ n: number }>(
      "select count(*) as n from items_fts where items_fts match ?",
      '"索引"',
    );
    base.ftsShort = short[0]?.n ?? -1;
    base.ftsShortMs = Date.now() - q2;

    const q3 = Date.now();
    const like = await db.getAllAsync<{ n: number }>(
      "select count(*) as n from items where (title like ? or summary like ? or notes like ?) and deleted_at is null",
      "%索引%",
      "%索引%",
      "%索引%",
    );
    base.likeShort = like[0]?.n ?? -1;
    base.likeShortMs = Date.now() - q3;

    await db.runAsync("delete from items where id like 'selftest-%'");
    await db.runAsync("delete from items_fts where rowid not in (select rowid from items)");
    return base;
  } catch (e) {
    return { ...base, error: String(e) };
  }
}
