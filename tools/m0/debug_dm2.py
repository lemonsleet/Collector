# -*- coding: utf-8 -*-
import json, urllib.request, urllib.error
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
meta = json.load(open("tools/m0/metadata.json", encoding="utf-8"))
cid = meta["items"][1]["cid"]
url = "https://api.bilibili.com/x/v1/dm/list.so?oid=%s" % cid
req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": "https://www.bilibili.com/"})
try:
    with urllib.request.urlopen(req, timeout=20) as r:
        print("OK", r.status, len(r.read()))
except urllib.error.HTTPError as e:
    print("HTTP", e.code, e.reason)
    print("body:", e.read()[:200])
except Exception as e:
    print("ERR", type(e).__name__, str(e)[:200])
