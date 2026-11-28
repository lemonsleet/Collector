#!/usr/bin/env node
/**
 * Verify the v3 migration on the SQL that actually ships (TASKS / REQUIREMENTS-V2 §6.1).
 *
 * Reads the exported SQL constants straight out of apps/mobile/src/data/schema.ts
 * -- the same text db.migrate() executes -- builds a v2 database with rows in it,
 * runs the v3 block, and asserts the upgrade was purely additive. No TypeScript
 * toolchain and no test runner: this is the "did the real DDL do what we said"
 * check, independent of vitest.
 *
 * Usage:
 *   node tools/db/verify_migration_v3.mjs
 *   node tools/db/verify_migration_v3.mjs --emit-sql build/migration-v3.sql
 *
 * Exit code 0 = all assertions held; 1 = a printed FAIL.
 */
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SCHEMA_TS = join(ROOT, "apps", "mobile", "src", "data", "schema.ts");

/** Pull one `export const NAME = `...`;` template literal out of schema.ts. */
function readSqlConst(source, name) {
  const pattern = new RegExp("export const " + name + " = `([\\s\\S]*?)`;");
  const match = source.match(pattern);
  if (match === null) {
    throw new Error("cannot find exported SQL constant " + name + " in " + SCHEMA_TS);
  }
  return match[1];
}

const failures = [];
function check(condition, message) {
  if (condition) {
    console.log("  ok    " + message);
  } else {
    console.log("  FAIL  " + message);
    failures.push(message);
  }
}

const source = readFileSync(SCHEMA_TS, "utf8");
const v1 = readSqlConst(source, "SCHEMA_V1_SQL") + "\n" + readSqlConst(source, "FTS_V1_SQL");
const v2 = readSqlConst(source, "SCHEMA_V2_SQL");
const v3 = readSqlConst(source, "SCHEMA_V3_SQL");

const emitIndex = process.argv.indexOf("--emit-sql");
if (emitIndex > 0) {
  const target = process.argv[emitIndex + 1];
  if (target === undefined) {
    throw new Error("--emit-sql needs a path");
  }
  const absolute = resolve(ROOT, target);
  mkdirSync(dirname(absolute), { recursive: true });
  writeFileSync(absolute, v3, "utf8");
  console.log("wrote " + v3.length + " chars of v3 SQL to " + absolute);
}

const NOW = 1_700_000_000_000;

/** A v2 install: v1 + v2 applied, user_version 2, with real rows. */
const db = new DatabaseSync(":memory:");
db.exec(v1);
db.exec(v2);
db.exec("PRAGMA user_version = 2;");

const insertItem = db.prepare(
  "INSERT INTO items (id, platform, url_canonical, url_raw, content_type, origin, status, " +
    "saved_at, updated_at, deleted_at, notes) " +
    "VALUES (?, ?, ?, ?, 'video', '[\"sync\"]', 'ready', ?, ?, ?, ?);",
);
for (let index = 0; index < 5; index += 1) {
  insertItem.run(
    "item-" + index,
    "bilibili",
    "https://example.com/" + index,
    "https://example.com/" + index,
    NOW + index,
    NOW + index,
    null,
    "备注 " + index,
  );
}
insertItem.run(
  "item-deleted",
  "web",
  "https://example.com/deleted",
  "https://example.com/deleted",
  NOW,
  NOW,
  NOW,
  null,
);
for (let index = 0; index < 3; index += 1) {
  db.prepare("INSERT INTO folders (id, name, sort_order, created_at) VALUES (?, ?, ?, ?);").run(
    "folder-" + index,
    "分类" + index,
    index,
    NOW,
  );
}
db.prepare("INSERT INTO folder_items VALUES ('folder-0', 'item-0', ?);").run(NOW);
db.prepare("INSERT INTO folder_items VALUES ('folder-1', 'item-1', ?);").run(NOW);

const count = (sql) => Number(db.prepare(sql).get().n);
const columnsOf = (table) =>
  db
    .prepare("SELECT name FROM pragma_table_info(?)")
    .all(table)
    .map((row) => String(row.name));
/** Index names, read fresh: must run AFTER the v3 block for the new ones to appear. */
const indexNames = () =>
  db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%'")
    .all()
    .map((row) => String(row.name));

const itemsBefore = count("SELECT COUNT(*) AS n FROM items;");
const foldersBefore = count("SELECT COUNT(*) AS n FROM folders;");
const linksBefore = count("SELECT COUNT(*) AS n FROM folder_items;");
const rowsBefore = JSON.stringify(
  db.prepare("SELECT id, url_canonical, notes, deleted_at FROM items ORDER BY id;").all(),
);

console.log("v2 database: " + itemsBefore + " items, " + foldersBefore + " folders, " + linksBefore + " links");
console.log("applying v3:\n" + v3.split("\n").map((line) => "  | " + line).join("\n"));

db.exec("BEGIN");
db.exec(v3);
db.exec("PRAGMA user_version = 3;");
db.exec("COMMIT");

console.log("assertions:");

// 1. No row was lost, added or rewritten.
check(count("SELECT COUNT(*) AS n FROM items;") === itemsBefore, "items count unchanged (" + itemsBefore + ")");
check(count("SELECT COUNT(*) AS n FROM folders;") === foldersBefore, "folders count unchanged (" + foldersBefore + ")");
check(count("SELECT COUNT(*) AS n FROM folder_items;") === linksBefore, "folder_items count unchanged (" + linksBefore + ")");
check(
  JSON.stringify(db.prepare("SELECT id, url_canonical, notes, deleted_at FROM items ORDER BY id;").all()) ===
    rowsBefore,
  "every item row is byte-identical (id, url, notes, deleted_at)",
);

// 2. The new columns exist and old ones were not dropped.
check(columnsOf("folders").includes("parent_id"), "folders.parent_id exists");
check(columnsOf("items").includes("archived_at"), "items.archived_at exists");
check(
  ["id", "platform", "deleted_at", "dedupe_hash", "notes"].every((column) =>
    columnsOf("items").includes(column),
  ),
  "no items column was dropped",
);

// 3. The new indexes exist.
const indexesAfter = indexNames();
check(indexesAfter.includes("ix_folders_parent"), "ix_folders_parent exists");
check(indexesAfter.includes("ix_items_archived"), "ix_items_archived exists");

// 4. Existing rows read as "top level" and "not archived" (no backfill needed).
check(count("SELECT COUNT(*) AS n FROM folders WHERE parent_id IS NULL;") === foldersBefore, "all existing folders are top level");
check(count("SELECT COUNT(*) AS n FROM items WHERE archived_at IS NULL;") === itemsBefore, "all existing items are unarchived");
check(count("SELECT COUNT(*) AS n FROM items WHERE deleted_at IS NOT NULL;") === 1, "the soft-deleted row stays soft-deleted");

// 5. The columns are usable and the indexes are what the queries read.
db.prepare("UPDATE folders SET parent_id = 'folder-0' WHERE id = 'folder-1';").run();
db.prepare("UPDATE items SET archived_at = ? WHERE id = 'item-1';").run(NOW + 10);
check(count("SELECT COUNT(*) AS n FROM folders WHERE parent_id = 'folder-0';") === 1, "a folder can be nested");
check(count("SELECT COUNT(*) AS n FROM items WHERE archived_at IS NOT NULL;") === 1, "an item can be archived");

const planOf = (sql) =>
  db
    .prepare("EXPLAIN QUERY PLAN " + sql)
    .all()
    .map((row) => String(row.detail))
    .join(" | ");
check(planOf("SELECT id FROM items WHERE archived_at IS NULL;").includes("ix_items_archived"), "the archive view uses ix_items_archived");
check(planOf("SELECT id FROM folders WHERE parent_id = 'folder-0';").includes("ix_folders_parent"), "the child lookup uses ix_folders_parent");
check(Number(db.prepare("PRAGMA user_version;").get().user_version) === 3, "pragma user_version is 3");

db.close();

if (failures.length > 0) {
  console.error("\nFAILED: " + failures.length + " assertion(s)");
  process.exit(1);
}
console.log("\nOK: v2 -> v3 is additive; no row lost, new columns and indexes present");
