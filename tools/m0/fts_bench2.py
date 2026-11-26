# -*- coding: utf-8 -*-
"""Re-measure with interleaved order, 50 reps, on the existing 1000-row DB."""
import sqlite3, time, statistics, json, random

con = sqlite3.connect("tools/m0/bench.sqlite")
QUERIES = [("索",1),("索引",2),("数据库",3),("机器学习",4),("向量数据库",5),("AI",2),("SQL",3)]

def fts(q):
    return len(con.execute(
        "select rowid from items_fts where items_fts match ? order by bm25(items_fts) limit 20",
        ('"'+q+'"',)).fetchall())

def like_full(q):
    p = "%"+q+"%"
    return len(con.execute(
        "select id from items where title like ? or summary like ? or body_text like ? "
        "or notes like ? or danmaku_text like ? limit 20", (p,p,p,p,p)).fetchall())

def like_light(q):
    p = "%"+q+"%"
    return len(con.execute(
        "select id from items where title like ? or summary like ? or notes like ? limit 20",
        (p,p,p)).fetchall())

fns = {"fts": fts, "like_full": like_full, "like_light": like_light}
for q,_ in QUERIES:
    for f in fns.values():
        f(q)

REPS = 40
samples = {k: {} for k in fns}
hits = {k: {} for k in fns}
order = [(q, name) for q,_ in QUERIES for name in fns]
for _ in range(REPS):
    random.shuffle(order)
    for q, name in order:
        f = fns[name]
        t = time.perf_counter()
        hits[name][q] = f(q)
        samples[name].setdefault(q, []).append((time.perf_counter()-t)*1000)

out = []
for q, ln in QUERIES:
    row = {"q": q, "len": ln}
    for name in fns:
        xs = sorted(samples[name][q])
        row[name] = {"hits": hits[name][q], "p50": round(statistics.median(xs),2),
                     "p95": round(xs[int(len(xs)*0.95)-1],2)}
    out.append(row)

print(json.dumps({"rows": 1000, "reps": REPS, "data": out}, ensure_ascii=False, indent=1))
