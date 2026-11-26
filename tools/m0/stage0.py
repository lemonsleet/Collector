# -*- coding: utf-8 -*-
import json, sys
sys.path.insert(0, "tools/m0")
from ds import chat, cost

r = chat([
    {"role": "system", "content": "You are a connectivity probe. Reply with JSON only."},
    {"role": "user", "content": 'Return exactly {"ok": true, "pong": "m0"}'},
], max_tokens=50)

if r["ok"]:
    u = r["usage"]
    print(json.dumps({
        "ok": True, "ms": r["ms"], "model": r["payload"].get("model"),
        "content": r["content"][:120],
        "usage": u, "cost_cny": round(cost(u.get("prompt_tokens",0), u.get("completion_tokens",0)), 6),
    }, ensure_ascii=False))
else:
    print(json.dumps(r, ensure_ascii=False))
