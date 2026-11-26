# -*- coding: utf-8 -*-
import sqlite3, time, statistics, os
con = sqlite3.connect("tools/m0/bench.sqlite")
p_db = "tools/m0/bench.sqlite"
print("db size MB:", round(os.path.getsize(p_db)/1048576, 1))
print("items rows:", con.execute("select count(*) from items").fetchone()[0])

terms = ["索","索引","数据库","机器学习","向量数据库","AI","SQL","蒸馏","回滚","镜像","告警","分支","协议"]
def count_like(t):
    p = "%"+t+"%"
    return con.execute("select count(*) from items where title like ? or summary like ? or body_text like ? or notes like ? or danmaku_text like ?",(p,p,p,p,p)).fetchone()[0]

def time_like(t, reps=15):
    p = "%"+t+"%"
    sql = "select id from items where title like ? or summary like ? or body_text like ? or notes like ? or danmaku_text like ? limit 20"
    con.execute(sql,(p,p,p,p,p)).fetchall()
    xs=[]
    for _ in range(reps):
        s=time.perf_counter(); con.execute(sql,(p,p,p,p,p)).fetchall(); xs.append((time.perf_counter()-s)*1000)
    xs.sort(); return round(statistics.median(xs),2), round(xs[-1],2)

print(f"{'term':<10}{'total_hits':>10}{'p50ms':>8}{'maxms':>8}")
for t in terms:
    c = count_like(t)
    p50, mx = time_like(t)
    print(f"{t:<10}{c:>10}{p50:>8}{mx:>8}")

# FTS5 3-char rare term worst case
def time_fts(t, reps=15):
    sql = "select rowid from items_fts where items_fts match ? order by bm25(items_fts) limit 20"
    con.execute(sql, ('"'+t+'"',)).fetchall()
    xs=[]
    for _ in range(reps):
        s=time.perf_counter(); n=len(con.execute(sql, ('"'+t+'"',)).fetchall()); xs.append((time.perf_counter()-s)*1000)
    xs.sort(); return n, round(statistics.median(xs),2)
for t in ["数据库","机器学习","蒸馏水","不存在词"]:
    n, p50 = time_fts(t)
    print("fts", t, "hits", n, "p50", p50)
