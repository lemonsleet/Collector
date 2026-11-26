# -*- coding: utf-8 -*-
import json, zlib, urllib.request, re
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
meta = json.load(open("tools/m0/metadata.json", encoding="utf-8"))
cid = meta["items"][1]["cid"]
url = "https://api.bilibili.com/x/v1/dm/list.so?oid=%s" % cid
req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": "https://www.bilibili.com/"})
with urllib.request.urlopen(req, timeout=20) as r:
    raw = r.read()
    print("content-type:", r.headers.get("Content-Type"), "len:", len(raw))
print("head bytes:", raw[:20])
try:
    xml = zlib.decompressobj(-zlib.MAX_WBITS).decompress(raw).decode("utf-8", "replace")
    print("decompressed len:", len(xml))
    print("sample:", xml[:400].replace("\n", " "))
    print("count <d p=:", xml.count("<d p="))
    print("regex hits:", len(re.findall(r"<d p=\"([^\"]+)\">([^<]*)</d>", xml)))
except Exception as e:
    print("ERR", e)
