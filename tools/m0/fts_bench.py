# -*- coding: utf-8 -*-
"""M0 check #4: does SQLite FTS5 (trigram + LIKE fallback) hold up at 1000 rows of Chinese text?

No network. Deterministic dataset. Reports latency for FTS5 MATCH+bm25 vs LIKE fallback.
"""
import sqlite3, random, time, statistics, json, os

random.seed(42)

VOCAB = ["机器学习","向量","索引","数据库","神经网络","训练","推理","模型","蒸馏","提示词",
         "上下文","缓存","并发","渲染","组件","状态","迁移","事务","查询","优化","性能",
         "线程","内存","垃圾回收","编译","解释器","接口","协议","网络","请求","响应",
         "浏览器","播放器","弹幕","字幕","音频","编码","解码","分辨率","显卡","显存",
         "算子","矩阵","张量","梯度","损失","正则","采样","排序","分页","游标",
         "连接池","主键","外键","视图","触发器","日志","监控","告警","部署","容器",
         "镜像","版本","分支","合并","回滚","机器学习","索引","数据库"]

EN = ["AI","RN","Go","SQL","API","SDK","JSON","HTTP","GPU","CPU","Rust","Expo"]

def zh(n):
    out = []
    while len("".join(out)) < n:
        out.append(random.choice(VOCAB))
    return "".join(out)[:n]

def en(n):
    return " ".join(random.choice(EN) for _ in range(n))

def body(nchars):
    parts = []
    size = 0
    while size < nchars:
        if random.random() < 0.15:
            s = en(random.randint(1, 3))
        else:
            s = zh(random.randint(8, 24))
        parts.append(s)
        size += len(s) + 1
    return "，".join(parts)

rows = []
for i in range(1000):
    title = zh(random.randint(8, 22))
    summary = body(random.randint(60, 140))
    b = body(random.randint(2000, 10000))
    d = body(random.randint(0, 3000)) if random.random() < 0.6 else ""
    notes = body(random.randint(0, 80)) if random.random() < 0.3 else ""
    rows.append((i, title, b, d, summary, notes))

db = "tools/m0/bench.sqlite"
if os.path.exists(db):
    os.remove(db)

con = sqlite3.connect(db)
t0 = time.perf_counter()
con.executescript("""
create table items(
  id integer primary key, title text, body_text text, danmaku_text text,
  summary text, notes text, saved_at integer);
create virtual table items_fts using fts5(
  title, body_text, danmaku_text, summary, notes, tokenize='trigram');
""")
con.executemany("insert into items values (?,?,?,?,?,?,?)",
                [(r[0], r[1], r[2], r[3], r[4], r[5], 1700000000 - r[0]) for r in rows])
con.executemany(
    "insert into items_fts(rowid,title,body_text,danmaku_text,summary,notes) values (?,?,?,?,?,?)",
    [(r[0], r[1], r[2], r[3], r[4], r[5]) for r in rows])
con.commit()
build_s = time.perf_counter() - t0

QUERIES = [("索", 1), ("索引", 2), ("数据库", 3), ("机器学习", 4), ("向量数据库", 5),
           ("AI", 2), ("RN", 2), ("Go", 2), ("SQL", 3)]

def timed(fn, reps=20):
    fn()  # warm
    xs = []
    hits = 0
    for _ in range(reps):
        t = time.perf_counter()
        hits = fn()
        xs.append((time.perf_counter() - t) * 1000)
    xs.sort()
    return {"n": hits, "p50": round(statistics.median(xs), 2),
            "p95": round(xs[int(len(xs) * 0.95) - 1], 2), "max": round(xs[-1], 2)}

def fts(q):
    cur = con.execute(
        "select rowid from items_fts where items_fts match ? order by bm25(items_fts) limit 20",
        ('"' + q + '"',))
    return len(cur.fetchall())

def like_full(q):
    p = "%" + q + "%"
    cur = con.execute(
        "select id from items where title like ? or summary like ? or body_text like ? "
        "or notes like ? or danmaku_text like ? limit 20", (p, p, p, p, p))
    return len(cur.fetchall())

def like_light(q):
    p = "%" + q + "%"
    cur = con.execute(
        "select id from items where title like ? or summary like ? or notes like ? limit 20",
        (p, p, p))
    return len(cur.fetchall())

out = {"sqlite": sqlite3.sqlite_version, "build_s": round(build_s, 2),
       "db_mb": round(os.path.getsize(db) / 1048576, 1),
       "rows": len(rows), "results": []}

for q, ln in QUERIES:
    r = {"q": q, "len": ln, "fts": timed(lambda q=q: fts(q)),
         "like_full": timed(lambda q=q: like_full(q)),
         "like_light": timed(lambda q=q: like_light(q))}
    out["results"].append(r)
    print(json.dumps(r, ensure_ascii=False))

print("META " + json.dumps(out, ensure_ascii=False))
con.close()
