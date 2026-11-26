# -*- coding: utf-8 -*-
import sqlite3, time
con = sqlite3.connect("tools/m0/bench.sqlite")
q = "向量数据库"; p = "%"+q+"%"
for sql in [
  "select id from items where title like ? or summary like ? or body_text like ? or notes like ? or danmaku_text like ? limit 20",
  "select id from items where title like ? or summary like ? or notes like ? limit 20",
  "select count(*) from items where title like ? or summary like ? or notes like ?",
]:
    print("\nSQL:", sql[:70])
    for r in con.execute("explain query plan " + sql, tuple([p]*(sql.count("?")))):
        print("  plan:", r)
print("\ninterleaved 5-char, full vs light:")
con.execute("select id from items where title like ?", (p,)).fetchall()
for i in range(8):
    t=time.perf_counter(); n1=len(con.execute("select id from items where title like ? or summary like ? or body_text like ? or notes like ? or danmaku_text like ? limit 20",(p,p,p,p,p)).fetchall()); a=(time.perf_counter()-t)*1000
    t=time.perf_counter(); n2=len(con.execute("select id from items where title like ? or summary like ? or notes like ? limit 20",(p,p,p)).fetchall()); b=(time.perf_counter()-t)*1000
    print(f"  full {a:6.2f}ms ({n1})   light {b:6.2f}ms ({n2})")
