# -*- coding: utf-8 -*-
import json, urllib.request, urllib.error, time
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": "https://www.bilibili.com/"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, {}

st, pop = get("https://api.bilibili.com/x/web-interface/popular?ps=10&pn=1")
for v in pop["data"]["list"]:
    mid = v["owner"]["mid"]
    st, j = get("https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid=%s" % mid)
    lst = (j.get("data") or {}).get("list") or []
    if not lst:
        time.sleep(0.8); continue
    f = lst[0]
    st2, j2 = get("https://api.bilibili.com/x/v3/fav/resource/list?media_id=%s&pn=1&ps=20&platform=web" % f["id"])
    d = j2.get("data") or {}
    n = len(d.get("medias") or [])
    print("mid=%s folders=%d first_folder_count=%s state=%s -> anon items=%d code=%s has_more=%s" % (
        mid, len(lst), f.get("media_count"), f.get("state"), n, j2.get("code"), d.get("has_more")))
    if n > 0:
        print("CROSS_USER_ANON_OK")
        break
    time.sleep(0.8)
