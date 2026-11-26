# -*- coding: utf-8 -*-
import json, urllib.request, urllib.error, zlib
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
meta = json.load(open("tools/m0/metadata.json", encoding="utf-8"))
cid = meta["items"][1]["cid"]

def probe(name, url, headers=None):
    h = {"User-Agent": UA, "Referer": "https://www.bilibili.com/", **(headers or {})}
    try:
        req = urllib.request.Request(url, headers=h)
        with urllib.request.urlopen(req, timeout=20) as r:
            body = r.read()
            print(name, "->", r.status, "bytes", len(body), "ctype", r.headers.get("Content-Type"))
            return body
    except urllib.error.HTTPError as e:
        print(name, "-> HTTP", e.code)
    except Exception as e:
        print(name, "-> ERR", type(e).__name__, str(e)[:80])
    return None

b1 = probe("comment.bilibili", "https://comment.bilibili.com/%s.xml" % cid)
if b1:
    head = b1[:300].decode("utf-8", "replace")
    print("head:", head.replace("\n", " ")[:200])
    print("has <d p=:", "<d p=" in b1.decode("utf-8", "replace"))
b2 = probe("seg.so", "https://api.bilibili.com/x/v2/dm/web/seg.so?type=1&oid=%s&segment_index=1" % cid)
if b2:
    print("seg bytes:", len(b2))
