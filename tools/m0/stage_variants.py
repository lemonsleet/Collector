# -*- coding: utf-8 -*-
import json, sys, re, random
sys.path.insert(0, 'tools/m0')
from ds import chat, cost

SYS = ('You are a collection summarizer. Output JSON only with key summary. '
       'Chinese, <=110 chars, say what the video covers and who it helps. '
       'Never restate the title. If material is thin, be conservative.')

def sample(lines, cap=60):
    if not lines: return []
    if len(lines) <= cap: return lines
    step = len(lines) / cap
    return [lines[int(i * step)] for i in range(cap)]

def block(lines):
    out = []
    for d in sample(lines):
        m, s = divmod(int(d['t']), 60)
        out.append('[%02d:%02d] %s' % (m, s, d['x'][:40]))
    return '\n'.join(out)

JUNK = re.compile('^(哈+|6+|啊+|！+|!+|\\?+)$')
def clean(lines):
    seen, out = set(), []
    for d in lines:
        x = d['x'].strip()
        if len(x) < 3 or JUNK.match(x): continue
        k = x.replace(' ', '')
        if k in seen: continue
        seen.add(k)
        out.append(d)
    return sample(out, 60)

corpus = json.load(open('tools/m0/corpus.json', encoding='utf-8'))
picked = [c for c in corpus if len(c.get('danmaku') or []) >= 300][:8]
rng = random.Random(7)
out, tin, tout = [], 0, 0
for c in picked:
    base = '标题: %s\n时长: %s 秒\n简介: %s' % (c.get('title'), c.get('duration'), (c.get('desc') or '')[:600])
    variants = {'A_meta': base,
                'B_raw': base + '\n弹幕原文样本:\n' + block(c['danmaku']),
                'C_clean': base + '\n弹幕样本(去重粗筛):\n' + block(clean(c['danmaku']))}
    labels = list(variants.keys()); rng.shuffle(labels)
    blind = {}
    for lab in labels:
        r = chat([{'role': 'system', 'content': SYS}, {'role': 'user', 'content': variants[lab]}], max_tokens=220)
        if r['ok']:
            u = r['usage']; tin += u.get('prompt_tokens', 0); tout += u.get('completion_tokens', 0)
            try: blind[lab] = json.loads(r['content']).get('summary', '')
            except Exception: blind[lab] = '(parse fail) ' + r['content'][:100]
        else:
            blind[lab] = '(call fail) ' + str(r.get('status') or r.get('error'))[:60]
    out.append({'bvid': c['bvid'], 'title': c.get('title'), 'duration': c.get('duration'),
                'desc': (c.get('desc') or '')[:300], 'danmaku_total': len(c['danmaku']), 'variants': blind})
    sys.stdout.write(c['bvid'] + ' done\n'); sys.stdout.flush()

json.dump(out, open('tools/m0/variants.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('picked=%d calls=%d tokens_in=%d tokens_out=%d cost=%.5f' % (len(out), len(out)*3, tin, tout, cost(tin, tout)))