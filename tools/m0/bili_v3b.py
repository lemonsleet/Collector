# -*- coding: utf-8 -*-
"""V3 continued: use the stored session, fix up_mid from nav, then probe fav."""
import json, time, urllib.request, urllib.error

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")
SECRET = r"E:\deepseek-harness\_secrets\bili_session.json"
cookie = json.load(open(SECRET, encoding="utf-8"))["cookie"]

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": "https://www.bilibili.com/", "Cookie": cookie})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()

def call(url, label):
    st, body = get(url)
    try:
        j = json.loads(body)
    except Exception:
        print("%-16s http=%s non-json %d bytes" % (label, st, len(body))); return None
    code = j.get("code")
    data = j.get("data")
    extra = ""
    if isinstance(data, dict):
        if "list" in data and isinstance(data["list"], list):
            extra = "folders=%d" % len(data["list"])
        if "medias" in data:
            extra = "items=%d has_more=%s" % (len(data["medias"] or []), data.get("has_more"))
    print("%-16s http=%s code=%s %s" % (label, st, code, extra))
    return j

nav = call("https://api.bilibili.com/x/web-interface/nav", "nav")
mid = (nav or {}).get("data", {}).get("mid")
print("mid =", mid)

if mid:
    folders = call("https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid=%s" % mid, "fav_folders")
    lst = ((folders or {}).get("data") or {}).get("list") or []
    if lst:
        f = lst[0]
        print("folder:", f.get("id"), f.get("title"), "count=", f.get("media_count"))
        for pn in (1, 2, 3):
            call("https://api.bilibili.com/x/v3/fav/resource/list?media_id=%s&pn=%d&ps=20&platform=web" % (f.get("id"), pn), "fav_page_%d" % pn)
            time.sleep(1.5)
print("DONE")
