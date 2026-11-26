# -*- coding: utf-8 -*-
import json, time, re, zlib, urllib.request, sys

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")

def get(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": "https://www.bilibili.com/"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()

def decode(body):
    for wbits in (-zlib.MAX_WBITS, zlib.MAX_WBITS, 31):
        try:
            return zlib.decompressobj(wbits).decompress(body).decode("utf-8", "replace")
        except Exception:
            continue
    return body.decode("utf-8", "replace")

meta = json.load(open("tools/m0/metadata.json", encoding="utf-8"))
corpus, ok = [], 0
for it in meta["items"]:
    cid = it.get("cid")
    rec = {"bvid": it["bvid"], "cid": cid, "danmaku": [], "dm_error": None}
    try:
        d = json.loads(get("https://api.bilibili.com/x/web-interface/view?bvid=" + it["bvid"]))
        rec["title"] = d["data"].get("title")
        rec["desc"] = d["data"].get("desc") or ""
        rec["duration"] = d["data"].get("duration")
    except Exception as e:
        rec["title"] = it.get("title"); rec["desc"] = ""; rec["duration"] = it.get("duration")
        rec["meta_error"] = str(e)[:80]
    time.sleep(1.0)
    if cid:
        try:
            xml = decode(get("https://comment.bilibili.com/%s.xml" % cid))
            pairs = re.findall(r'<d p="([^"]+)">([^<]*)</d>', xml)
            rec["danmaku"] = [{"t": float(p.split(",")[0]), "x": x} for p, x in pairs]
            ok += 1 if pairs else 0
        except Exception as e:
            rec["dm_error"] = str(e)[:100]
        time.sleep(2.0)
    corpus.append(rec)
    sys.stdout.write("%s dm=%d\n" % (it["bvid"], len(rec["danmaku"]))); sys.stdout.flush()

json.dump(corpus, open("tools/m0/corpus.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("saved; with_danmaku=%d/%d" % (ok, len(corpus)))
