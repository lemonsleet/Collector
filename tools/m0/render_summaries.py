# -*- coding: utf-8 -*-
import json
s = json.load(open("tools/m0/summaries.json", encoding="utf-8"))
c = {x["bvid"]: x for x in json.load(open("tools/m0/corpus.json", encoding="utf-8"))}
lines = ["# 摘要样张（③）", ""]
for r in s:
    j = r.get("json") or {}
    lines.append("## %s（弹幕:%s）" % (r["bvid"], "有" if r["use_danmaku"] else "无"))
    lines.append("标题：" + (c[r["bvid"]].get("title") or "")[:60])
    lines.append("简介长度：" + str(len(c[r["bvid"]].get("desc") or "")) + " 字；弹幕：" + str(len(c[r["bvid"]].get("danmaku") or [])) + " 条")
    lines.append("")
    lines.append("**摘要**：" + (j.get("summary") or "(解析失败)"))
    lines.append("**分类**：" + str(j.get("category")) + "　**标签**：" + "、".join(j.get("tags") or []))
    lines.append("")
open("tools/m0/summaries.md", "w", encoding="utf-8").write("\n".join(lines))
print("ok")
