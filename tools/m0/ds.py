# -*- coding: utf-8 -*-
"""Shared DeepSeek client for M0 probes. Key is read from disk and never printed."""
import json, time, urllib.request, urllib.error, os

KEY_PATH = r"E:\deepseek-harness\_secrets\deepseek.key"
URL = "https://api.deepseek.com/chat/completions"

def _key():
    with open(KEY_PATH, "r", encoding="utf-8") as f:
        return f.read().strip()

def chat(messages, json_mode=True, max_tokens=700, temperature=0.3, timeout=120, retries=2):
    body = {"model": "deepseek-chat", "messages": messages,
            "temperature": temperature, "max_tokens": max_tokens, "stream": False}
    if json_mode:
        body["response_format"] = {"type": "json_object"}
    data = json.dumps(body).encode("utf-8")
    last = None
    for attempt in range(retries + 1):
        req = urllib.request.Request(URL, data=data, headers={
            "Content-Type": "application/json",
            "Authorization": "Bearer " + _key(),
        })
        t = time.perf_counter()
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                payload = json.loads(r.read())
            ms = (time.perf_counter() - t) * 1000
            return {"ok": True, "ms": round(ms), "payload": payload,
                    "content": payload["choices"][0]["message"]["content"],
                    "usage": payload.get("usage", {})}
        except urllib.error.HTTPError as e:
            ms = (time.perf_counter() - t) * 1000
            last = {"ok": False, "ms": round(ms), "status": e.code, "error": e.read()[:300].decode("utf-8", "replace")}
            if e.code in (429, 500, 502, 503):
                time.sleep(2 ** attempt)
                continue
            return last
        except Exception as e:
            ms = (time.perf_counter() - t) * 1000
            last = {"ok": False, "ms": round(ms), "error": str(e)[:200]}
            time.sleep(1 + attempt)
    return last

def cost(usage_in, usage_out, price_in=2.0, price_out=8.0):
    """CNY, assumes 2 CNY/M input, 8 CNY/M output (cache-miss pricing)."""
    return (usage_in / 1_000_000) * price_in + (usage_out / 1_000_000) * price_out
