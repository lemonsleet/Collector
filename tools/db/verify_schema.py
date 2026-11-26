#!/usr/bin/env python
"""Verify the v1 migration DDL without a TypeScript toolchain (TASKS 5.4 acceptance).

Reads the pure SQL strings exported by apps/mobile/src/data/schema.ts, concatenates them
exactly like migrations.ts does (SCHEMA_V1_SQL + "\n" + FTS_V1_SQL) and executes the
result in an in-memory SQLite database. Then asserts FTS5/trigram availability, the full
table/index set and the items column list from ARCHITECTURE §3.2.

Usage:
    python tools/db/verify_schema.py
    python tools/db/verify_schema.py --emit-sql build/schema-v1.sql   # dump for sqlite3 CLI
"""
from __future__ import annotations

import argparse
import re
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCHEMA_TS = ROOT / "apps" / "mobile" / "src" / "data" / "schema.ts"
MIGRATIONS_TS = ROOT / "apps" / "mobile" / "src" / "data" / "migrations.ts"

# migrations.ts must compose v1 from exactly these two constants, in this order.
MIGRATION_COMPOSITION = 'export const MIGRATION_V1_SQL = SCHEMA_V1_SQL + "\\n" + FTS_V1_SQL;'

REQUIRED_TABLES = (
    "schema_meta",
    "items",
    "categories",
    "folders",
    "folder_items",
    "tags",
    "item_tags",
    "enrich_jobs",
    "item_source_meta",
    "sources",
    "sync_state",
    "items_fts",
)

REQUIRED_INDEXES = (
    "ux_items_canonical",
    "ux_items_source",
    "ix_items_saved",
    "ix_items_deleted",
    "ix_items_category",
)

ITEMS_COLUMNS = (
    "id",
    "platform",
    "source_item_id",
    "url_canonical",
    "url_raw",
    "content_type",
    "title",
    "author_name",
    "cover_url",
    "cover_path",
    "published_at",
    "duration_sec",
    "body_text",
    "summary",
    "summary_source",
    "notes",
    "category_l1",
    "category_l2_id",
    "origin",
    "status",
    "saved_at",
    "updated_at",
    "deleted_at",
    "dedupe_hash",
)


def read_sql_const(name: str) -> str:
    source = SCHEMA_TS.read_text(encoding="utf-8")
    match = re.search(rf"export const {name} = `(.*?)`;", source, re.DOTALL)
    if match is None:
        raise SystemExit(f"cannot find exported SQL constant {name} in {SCHEMA_TS}")
    return match.group(1)


def fail(message: str) -> None:
    print(f"FAIL: {message}", file=sys.stderr)
    raise SystemExit(1)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--emit-sql", metavar="PATH", help="write the v1 SQL to PATH")
    args = parser.parse_args()

    migrations_source = MIGRATIONS_TS.read_text(encoding="utf-8")
    if MIGRATION_COMPOSITION not in migrations_source:
        fail(f"migrations.ts no longer composes MIGRATION_V1_SQL as expected: {MIGRATION_COMPOSITION}")

    migration_v1_sql = read_sql_const("SCHEMA_V1_SQL") + "\n" + read_sql_const("FTS_V1_SQL")

    if args.emit_sql:
        target = Path(args.emit_sql)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(migration_v1_sql, encoding="utf-8", newline="\n")
        print(f"wrote {len(migration_v1_sql)} chars to {target}")

    conn = sqlite3.connect(":memory:")
    try:
        conn.executescript(migration_v1_sql)

        version = conn.execute("select sqlite_version()").fetchone()[0]
        fts5 = conn.execute("select sqlite_compileoption_used('ENABLE_FTS5')").fetchone()[0]
        user_version = conn.execute("pragma user_version").fetchone()[0]

        objects = dict(
            conn.execute("select name, type from sqlite_master where name not like 'sqlite_%'")
        )
        missing_tables = [t for t in REQUIRED_TABLES if objects.get(t) not in ("table", "view")]
        missing_indexes = [i for i in REQUIRED_INDEXES if objects.get(i) != "index"]
        if missing_tables:
            fail(f"missing tables: {missing_tables}")
        if missing_indexes:
            fail(f"missing indexes: {missing_indexes}")
        if fts5 != 1:
            fail("SQLite build has no FTS5")

        columns = tuple(row[1] for row in conn.execute("pragma table_info(items)"))
        if columns != ITEMS_COLUMNS:
            fail(f"items columns differ from ARCHITECTURE 3.2: {columns}")

        partial = conn.execute(
            "select sql from sqlite_master where name = 'ux_items_source'"
        ).fetchone()[0]
        if "WHERE source_item_id IS NOT NULL" not in partial:
            fail("ux_items_source is not the documented partial unique index")

        if len(conn.execute("pragma foreign_key_list(folder_items)").fetchall()) != 2:
            fail("folder_items is missing its two foreign keys")
        if len(conn.execute("pragma foreign_key_list(item_tags)").fetchall()) != 2:
            fail("item_tags is missing its two foreign keys")

        # Prove the trigram tokenizer is usable, not merely declared.
        conn.execute(
            "insert into items_fts(rowid, title, summary, notes, body_text) "
            "values (1, '机器学习入门', '', '', '')"
        )
        hits = conn.execute(
            "select rowid from items_fts where items_fts match '机器学习'"
        ).fetchall()
        if hits != [(1,)]:
            fail(f"FTS5 trigram match failed: {hits}")

        print(f"sqlite              {version}")
        print(f"fts5 enabled        {'yes' if fts5 == 1 else 'no'}")
        print(f"trigram match       ok (rowid=1)")
        print(f"pragma user_version {user_version} (migrations set it at runtime)")
        print(f"tables              {len(REQUIRED_TABLES)}/{len(REQUIRED_TABLES)} present")
        print(f"indexes             {len(REQUIRED_INDEXES)}/{len(REQUIRED_INDEXES)} present")
        print(f"items columns       {len(columns)}/{len(ITEMS_COLUMNS)} match ARCHITECTURE 3.2")
        print(f"ddl characters      {len(migration_v1_sql)}")
        print("OK: v1 DDL executes cleanly in memory")
        return 0
    finally:
        conn.close()


if __name__ == "__main__":
    raise SystemExit(main())
