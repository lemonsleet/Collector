# -*- coding: utf-8 -*-
"""M0 check #2/#6 (data side): can we get Bilibili metadata + danmaku and YouTube oEmbed?

Network: yes, but only public read-only endpoints. No credentials, no AI, no cost.
"""
import json, time, zlib, urllib.request, urllib.error, sys

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")

def get(url, headers=None, timeout=15):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": "https://www.bilibili.com/", **(headers or {})})
    t = time.perf_counter()
    with urllib.request.urlopen(req, timeout=timeout) as r:
        body = r.read()
        return r.status, body, (time.perf_counter() - t) * 1000

out = {"popular": None, "items": [], "youtube": []}

# 1) one request to get real bvids
try:
    st, body, ms = get("https://api.bilibili.com/x/web-interface/popular?ps=10&pn=1")
    j = json.loads(body)
    bvids = [v["bvid"] for v in j["data"]["list"]]
    out["popular"] = {"status": st, "ms": round(ms), "count": len(bvids), "bvids": bvids}
except Exception as e:
    out["popular"] = {"error": str(e)}
    print(json.dumps(out, ensure_ascii=False)); sys.exit(0)

# 2) metadata per bvid + danmaku per cid
for bvid in bvids:
    rec = {"bvid": bvid}
    try:
        st, body, ms = get("https://api.bilibili.com/x/web-interface/view?bvid=" + bvid)
        j = json.loads(body)
        d = j.get("data") or {}
        rec.update({
            "view_status": st, "view_ms": round(ms), "code": j.get("code"),
            "title": (d.get("title") or "")[:40],
            "duration": d.get("duration"),
            "cid": d.get("cid"),
            "owner": (d.get("owner") or {}).get("name"),
            "cover": bool(d.get("pic")),
            "desc_len": len(d.get("desc") or ""),
            "stat_danmaku": (d.get("stat") or {}).get("danmaku"),
        })
        cid = d.get("cid")
    except Exception as e:
        rec["view_error"] = str(e); cid = None

    time.sleep(0.5)

    if cid:
        try:
            st, raw, ms = get("https://api.bilibili.com/x/v1/dm/list.so?oid=%s" % cid)
            dec = zlib.decompressobj(-zlib.MAX_WBITS)
            xml = dec.decompress(raw)
            rec.update({
                "dm_status": st, "dm_ms": round(ms),
                "dm_bytes": len(raw), "dm_xml_bytes": len(xml),
                "dm_count": xml.count(b"<d p="),
            })
        except Exception as e:
            rec["dm_error"] = str(e)[:120]
        time.sleep(0.5)

    out["items"].append(rec)
    print(json.dumps(rec, ensure_ascii=False))

# 3) YouTube oEmbed (no key, public)
for vid in ["EQqJAc-qcCs", "dQw4w9WgXcQ"]:
    url = "https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=%s&format=json" % vid
    rec = {"vid": vid}
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        t = time.perf_counter()
        with urllib.request.urlopen(req, timeout=15) as r:
            body = r.read(); ms = (time.perf_counter() - t) * 1000
        j = json.loads(body)
        rec.update({"status": r.status, "ms": round(ms), "title": j.get("title"),
                    "author": j.get("author_name"), "has_thumb": bool(j.get("thumbnail_url")),
                    "fields": sorted(j.keys())})
    except Exception as e:
        rec["error"] = str(e)[:160]
    out["youtube"].append(rec)
    print(json.dumps(rec, ensure_ascii=False))
    time.sleep(0.5)

with open("tools/m0/metadata.json", "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, indent=1)
print("SAVED")
