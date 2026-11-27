# -*- coding: utf-8 -*-
"""Can a public favourite folder be read WITHOUT login? If yes, import needs no auth at all."""
import json, urllib.request, urllib.error
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
sess = json.load(open(r"E:\deepseek-harness\_secrets\bili_session.json", encoding="utf-8"))["cookie"]

def get(url, cookie=""):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": "https://www.bilibili.com/", "Cookie": cookie})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read())
        except Exception: return e.code, {}

# discover own folder id with cookie
st, j = get("https://api.bilibili.com/x/web-interface/nav", sess)
mid = j.get("data", {}).get("mid")
st, j = get("https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid=%s" % mid, sess)
folders = j.get("data", {}).get("list") or []
print("folders seen with cookie:", len(folders))
for f in folders:
    print("id=%s title_len=%d count=%s attr=%s state=%s" % (f["id"], len(f.get("title") or ""), f.get("media_count"), f.get("attr"), f.get("fav_state")))

fid = folders[0]["id"] if folders else None
if fid:
    print("--- anonymous, same folder ---")
    st, j = get("https://api.bilibili.com/x/v3/fav/resource/list?media_id=%s&pn=1&ps=20&platform=web" % fid)
    print("anon resource http=%s code=%s" % (st, j.get("code")))
    d = j.get("data") or {}
    print("anon items:", len(d.get("medias") or []), "has_more:", d.get("has_more"))
    info = d.get("info") or {}
    print("anon folder title_len:", len(info.get("title") or ""), "state:", info.get("state"))
