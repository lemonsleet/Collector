# -*- coding: utf-8 -*-
import sqlite3, time, statistics, os
con = sqlite3.connect("tools/m0/bench.sqlite")
sql = "select id from items where title like ? or summary like ? or body_text like ? or notes like ? or danmaku_text like ? limit 20"

def run(t, reps=15):
    p = "%"+t+"%"
    con.execute(sql,(p,p,p,p,p)).fetchall()
    xs=[]
    for _ in range(reps):
        s=time.perf_counter(); n=len(con.execute(sql,(p,p,p,p,p)).fetchall()); xs.append((time.perf_counter()-s)*1000)
    xs.sort(); return n, round(statistics.median(xs),2), round(xs[-1],2)

for t in ["向量数据库","量子纠缠","冷启动","渐进式渲染","不存在的词条"]:
    n,p50,mx = run(t)
    print(f"term={t} hits={n} p50={p50}ms max={mx}ms")

tb = con.execute("select sum(length(title)+length(body_text)+length(danmaku_text)+length(summary)+length(notes)) from items").fetchone()[0]
print("total text chars:", tb, "~MB(utf8 zh):", round(tb*3/1048576,1))
print("db bytes:", os.path.getsize("tools/m0/bench.sqlite"))
print("page_count:", con.execute("pragma page_count").fetchone()[0], "page_size:", con.execute("pragma page_size").fetchone()[0])
