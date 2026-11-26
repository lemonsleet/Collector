# -*- coding: utf-8 -*-
import json, sys, time, statistics
sys.path.insert(0, 'tools/m0')
from ds import chat, cost

SYS = 'Output JSON only: {"summary": string, "category": string, "tags": array}. Chinese.'
corpus = json.load(open('tools/m0/corpus.json', encoding='utf-8'))
item = corpus[1]
material = '标题: %s\n简介: %s' % (item.get('title'), (item.get('desc') or '')[:400])
N = 80
res, tin, tout = [], 0, 0
t0 = time.time()
for i in range(N):
    r = chat([{'role': 'system', 'content': SYS}, {'role': 'user', 'content': material}], max_tokens=220)
    ok = r['ok']; valid = False; err = None
    if ok:
        u = r['usage']; tin += u.get('prompt_tokens', 0); tout += u.get('completion_tokens', 0)
        try:
            j = json.loads(r['content']); valid = isinstance(j.get('summary'), str)
        except Exception as e:
            err = 'json:' + str(e)[:40]
    else:
        err = str(r.get('status') or r.get('error'))[:60]
    res.append({'i': i, 'ok': ok, 'valid_json': valid, 'ms': r.get('ms'), 'err': err})
    if i % 20 == 19: sys.stdout.write('%d/%d done\n' % (i+1, N)); sys.stdout.flush()

ok_n = sum(1 for x in res if x['ok']); valid_n = sum(1 for x in res if x['valid_json'])
lat = sorted(x['ms'] for x in res if x['ok'])
summary = {'n': N, 'ok': ok_n, 'valid_json': valid_n,
           'p50_ms': lat[len(lat)//2], 'p95_ms': lat[int(len(lat)*0.95)-1], 'max_ms': lat[-1],
           'wall_s': round(time.time()-t0, 1),
           'tokens_in': tin, 'tokens_out': tout, 'cost_cny': round(cost(tin, tout), 5),
           'errors': [x for x in res if not x['ok'] or not x['valid_json']][:10]}
json.dump({'summary': summary, 'rows': res}, open('tools/m0/stability.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(json.dumps(summary, ensure_ascii=False))