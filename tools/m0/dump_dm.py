# -*- coding: utf-8 -*-
import json, urllib.request
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
meta = json.load(open("tools/m0/metadata.json", encoding="utf-8"))
cid = meta["items"][1]["cid"]
req = urllib.request.Request("https://comment.bilibili.com/%s.xml" % cid,
                             headers={"User-Agent": UA, "Referer": "https://www.bilibili.com/"})
with urllib.request.urlopen(req, timeout=20) as r:
    raw = r.read()
open("tools/m0/dm_sample.txt", "w", encoding="utf-8").write(raw.decode("utf-8", "replace")[:1200])
print("bytes", len(raw))
