import sqlite3, sys
print("sqlite version:", sqlite3.sqlite_version)
con = sqlite3.connect(":memory:")
opts = [r[0] for r in con.execute("pragma compile_options")]
print("fts5:", any("FTS5" in o for o in opts))
print("fts5 options:", [o for o in opts if "FTS" in o])
try:
    con.execute("create virtual table t using fts5(a, tokenize='trigram')")
    print("trigram tokenizer: OK")
except Exception as e:
    print("trigram tokenizer: FAIL", e)
