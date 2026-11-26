# -*- coding: utf-8 -*-
"""M0 check #3: summary quality. 10 bilibili items + 2 desc-only controls."""
import json, sys, statistics
sys.path.insert(0, "tools/m0")
from ds import chat, cost

CATS = "技术/学习/娱乐/生活/灵感/购物/待定"
TAGS = ("llm,agent,rag,prompt,react-native,sqlite,性能优化,架构设计,踩坑,面试,算法,"
        "论文,教程,工具测评,数码,游戏,音乐,影视,生活记录,理财")

SYS = ("You are a collection summarizer. Output JSON only, keys: summary, category, tags.\n"
       "summary: Chinese, <=110 chars, say what the content actually covers and who it helps. "
       "Never just restate the title. If the material is thin, say so conservatively.\n"
       "category: exactly one of " + CATS + "\n"
       "tags: 3-5 items chosen ONLY from this controlled list: " + TAGS)

def sample_danmaku(lines, cap=60):
    if not lines: return ""
    if len(lines) <= cap: picked = lines
    else:
        step = len(lines) / cap
        picked = [lines[int(i * step)] for i in range(cap)]
    out = []
    for d in picked:
        m, s = divmod(int(d["t"]), 60)
        out.append("[%02d:%02d] %s" % (m, s, d["x"][:40]))
    return "\n".join(out)

corpus = json.load(open("tools/m0/corpus.json", encoding="utf-8"))
results, tin, tout = [], 0, 0

# 10 bilibili items with danmaku, 2 controls with title+desc only
jobs = [(c, True) for c in corpus] + [(c, False) for c in corpus[:2]]
for idx, (c, use_dm) in enumerate(jobs):
    material = "标题: %s\n时长: %s 秒\n简介: %s" % (c.get("title"), c.get("duration"), (c.get("desc") or "")[:600])
    if use_dm:
        material += "\n弹幕样本:\n" + (sample_danmaku(c.get("danmaku")) or "(无弹幕)")
    r = chat([{"role": "system", "content": SYS}, {"role": "user", "content": material}], max_tokens=400)
    row = {"bvid": c["bvid"], "use_danmaku": use_dm, "ok": r["ok"], "ms": r.get("ms")}
    if r["ok"]:
        u = r["usage"]; tin += u.get("prompt_tokens", 0); tout += u.get("completion_tokens", 0)
        try:
            row["json"] = json.loads(r["content"])
        except Exception as e:
            row["parse_error"] = str(e)[:80]; row["raw"] = r["content"][:200]
        row["tokens"] = u
    else:
        row["error"] = r.get("error") or r.get("status")
    results.append(row)
    sys.stdout.write("%s dm=%s ok=%s ms=%s\n" % (c["bvid"], use_dm, r["ok"], r.get("ms"))); sys.stdout.flush()

json.dump(results, open("tools/m0/summaries.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
parsed = [x for x in results if "json" in x]
print("parsed=%d/%d  p50_ms=%s  tokens_in=%d tokens_out=%d cost=%.5f CNY" % (
    len(parsed), len(results),
    statistics.median([x["ms"] for x in results if x["ok"]]),
    tin, tout, cost(tin, tout)))
