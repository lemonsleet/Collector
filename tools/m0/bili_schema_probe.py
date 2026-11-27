# -*- coding: utf-8 -*-
"""Dump the fav resource item schema we need for import (keys only, no personal values)."""
import json, urllib.request
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
cookie = json.load(open(r"E:\deepseek-harness\_secrets\bili_session.json", encoding="utf-8"))["cookie"]

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": "https://www.bilibili.com/", "Cookie": cookie})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read())

nav = get("https://api.bilibili.com/x/web-interface/nav")
mid = nav["data"]["mid"]
folders = get("https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid=%s" % mid)
f = folders["data"]["list"][0]
page = get("https://api.bilibili.com/x/v3/fav/resource/list?media_id=%s&pn=1&ps=20&platform=web" % f["id"])
d = page["data"]
print("folder keys:", sorted(f.keys()))
print("page keys:", sorted(d.keys()))
m = d["medias"][0]
print("media keys:", sorted(m.keys()))
print("attr sample:", m.get("attr"), "| type:", m.get("type"), "| has cnt_info:", "cnt_info" in m)
print("upper keys:", sorted((m.get("upper") or {}).keys()))
print("cnt_info keys:", sorted((m.get("cnt_info") or {}).keys()))
