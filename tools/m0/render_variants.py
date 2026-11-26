# -*- coding: utf-8 -*-
import json, random
items = json.load(open('tools/m0/variants.json', encoding='utf-8'))
rng = random.Random(99)
lines = ['# 盲评表：三种摘要，哪条真的有用？', '',
         '每组三条 X/Y/Z，素材分别是「仅标题+简介」「+原始弹幕」「+清洗后弹幕」，顺序已打乱。',
         '请给每条打分：有用 / 凑合 / 废话，并挑出该组最好的一条。', '']
key = {}
for it in items:
    vs = list(it['variants'].items()); rng.shuffle(vs)
    letters = ['X', 'Y', 'Z']
    lines.append('## ' + (it['title'] or it['bvid'])[:50])
    lines.append('- 时长 %s 秒；弹幕 %d 条' % (it['duration'], it['danmaku_total']))
    lines.append('- 简介：' + (it['desc'][:110] or '(空)'))
    lines.append('')
    m = {}
    for i, (lab, text) in enumerate(vs):
        lines.append('**' + letters[i] + '**：' + text)
        lines.append('')
        m[letters[i]] = lab
    lines.append('→ 你的判断：最好 ____；理由 ____')
    lines.append('')
    key[it['bvid']] = m
lines.append('---'); lines.append('（交卷后我给对应关系）')
open('tools/m0/blind_sheet.md', 'w', encoding='utf-8').write('\n'.join(lines))
json.dump(key, open('tools/m0/blind_key.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('ok')