# -*- coding: utf-8 -*-
import json, statistics, io
d = json.load(open("tools/m0/metadata.json", encoding="utf-8"))
items = d["items"]
lines = []
lines.append("| bvid | view ms | 时长 s | 标题长度 | 简介长度 | 弹幕数 | 弹幕 KB | 弹幕 ms |")
lines.append("|---|---|---|---|---|---|---|---|")
for it in items:
    lines.append("| %s | %s | %s | %s | %s | %s | %s | %s |" % (
        it["bvid"], it.get("view_ms"), it.get("duration"), len(it.get("title") or ""),
        it.get("desc_len"), it.get("dm_count"),
        round((it.get("dm_bytes") or 0)/1024,1), it.get("dm_ms")))
vms = [i["view_ms"] for i in items if "view_ms" in i]
dms = [i["dm_ms"] for i in items if "dm_ms" in i]
lines.append("")
lines.append("view p50=%sms max=%sms; danmaku p50=%sms max=%sms; total danmaku bytes=%.0fKB" % (
    statistics.median(vms), max(vms), statistics.median(dms), max(dms),
    sum(i.get("dm_bytes",0) for i in items)/1024))
lines.append("")
lines.append("popular status: %s" % d["popular"]["status"])
lines.append("youtube: %s" % json.dumps(d["youtube"], ensure_ascii=False))
open("tools/m0/metadata_summary.md","w",encoding="utf-8").write("\n".join(lines))
print("ok")
