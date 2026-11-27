# -*- coding: utf-8 -*-
"""Prove cross-user anonymous reading: take a popular video's uploader, list their
public folders anonymously, then read one folder anonymously."""
import json, urllib.request, urllib.error
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": "https://www.bilibili.com/"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, {}

st, pop = get("https://api.bilibili.com/x/web-interface/popular?ps=5&pn=1")
v = pop["data"]["list"][0]
mid = v["owner"]["mid"]
print("sample uploader mid:", mid, "name_len:", len(v["owner"]["name"]))

st, j = get("https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid=%s" % mid)
print("anon folders http=%s code=%s" % (st, j.get("code")))
lst = (j.get("data") or {}).get("list") or []
print("public folders:", len(lst))
for f in lst[:3]:
    print("  folder id=%s title_len=%d count=%s state=%s" % (f["id"], len(f.get("title") or ""), f.get("media_count"), f.get("state")))
if lst:
    fid = lst[0]["id"]
    st, j = get("https://api.bilibili.com/x/v3/fav/resource/list?media_id=%s&pn=1&ps=20&platform=web" % fid)
    d = j.get("data") or {}
    print("anon items in that folder:", len(d.get("medias") or []), "code=", j.get("code"), "has_more=", d.get("has_more"))
