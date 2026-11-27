# -*- coding: utf-8 -*-
"""V3 harness: Bilibili QR login + fav chain probe (read-only).

Step 1: generate a QR, save it as PNG so the owner can scan it.
Step 2: poll until scanned, store cookies in a local secrets file (never printed).
Step 3: call nav + fav folder list + 3 pages of fav/resource/list WITHOUT w_rid,
        and record the response codes to prove whether WBI signing is required.
"""
import json, time, urllib.request, urllib.error, os, sys
import segno

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")
SECRET = r"E:\deepseek-harness\_secrets\bili_session.json"
OUT = r"E:\deepseek-harness\_artifacts\collector-m0"
os.makedirs(OUT, exist_ok=True)

def get(url, cookie="", allow_redirect=True):
    req = urllib.request.Request(url, headers={
        "User-Agent": UA, "Referer": "https://www.bilibili.com/", "Cookie": cookie})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            body = r.read()
            return r.status, dict(r.headers), body
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()

# 1) QR generate
st, hdr, body = get("https://passport.bilibili.com/x/passport-login/web/qrcode/generate")
j = json.loads(body)
qrcode_key = j["data"]["qrcode_key"]
url = j["data"]["url"]
png = os.path.join(OUT, "bili-login-qr.png")
segno.make(url, error="m").save(png, scale=6, border=3)
print("QR_READY", png)

# 2) poll
deadline = time.time() + 300
cookie_line = ""
while time.time() < deadline:
    st, hdr, body = get("https://passport.bilibili.com/x/passport-login/web/qrcode/poll?qrcode_key=" + qrcode_key)
    j = json.loads(body)
    code = j["data"].get("code")
    if code == 0:
        cookies = []
        for c in hdr.get("Set-Cookie", "").split(","):
            pass
        raw = hdr.get("Set-Cookie")
        if raw:
            cookie_line = raw
        if not cookie_line and j["data"].get("url"):
            from urllib.parse import urlparse, parse_qs
            q = parse_qs(urlparse(j["data"]["url"]).query)
            pairs = []
            for k in ("SESSDATA", "bili_jct", "DedeUserID", "DedeUserID__ckMd5", "sid"):
                if k in q:
                    pairs.append(k + "=" + q[k][0])
            cookie_line = "; ".join(pairs)
        break
    if code == 86038:
        print("QR_EXPIRED"); sys.exit(2)
    time.sleep(2)

if not cookie_line:
    print("NO_LOGIN"); sys.exit(3)

cookie = "; ".join([p.strip().split(";")[0] for p in cookie_line.split(",") if "=" in p])
with open(SECRET, "w", encoding="utf-8") as f:
    json.dump({"cookie": cookie, "saved_at": int(time.time())}, f)
print("LOGGED_IN stored to secrets (not printed)")

# 3) V3 probe: no w_rid anywhere
def call(url, label):
    st, hdr, body = get(url, cookie)
    try:
        j = json.loads(body)
        code = j.get("code")
        data = j.get("data")
        n = None
        if isinstance(data, dict) and "medias" in data:
            n = len(data["medias"] or [])
        print("%s http=%s code=%s items=%s" % (label, st, code, n))
        return j
    except Exception:
        print("%s http=%s non-json (%d bytes)" % (label, st, len(body)))
        return None

nav = call("https://api.bilibili.com/x/web-interface/nav", "nav")
print("isLogin=", (nav or {}).get("data", {}).get("isLogin"))
folders = call("https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid=0", "fav_folders")
media_id = None
if isinstance(folders, dict) and folders.get("data"):
    lst = folders["data"].get("list") or []
    if lst:
        media_id = lst[0]["id"]
        print("first folder:", lst[0].get("title"), "count=", lst[0].get("media_count"))
if media_id:
    for pn in (1, 2, 3):
        call("https://api.bilibili.com/x/v3/fav/resource/list?media_id=%s&pn=%d&ps=20&platform=web" % (media_id, pn), "fav_page_%d" % pn)
        time.sleep(1.2)
print("DONE")
