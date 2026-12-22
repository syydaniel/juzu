"""把 ../app/src/timeline.json 变成 set/tl.js（window.TL），页面用 <script> 直接加载。每次重排时间线之后跑一遍：python3 set/mk_tl.py
字幕的分页和时间直接用 timeline.py 排好的：没标点的长句在那边已经拆开，句子中间加的停顿也算进去了，这里不再重分。同时写出 ../out/字幕.srt。"""
import json, pathlib, re
here = pathlib.Path(__file__).resolve().parent
t = json.load(open(here.parent / 'app/src/timeline.json'))
wlen = lambda s: len(re.sub(r'[\s，。？！、：；]', '', s))
subs = t['subs']
open(here / 'tl.js', 'w').write('window.TL = ' + json.dumps(t, ensure_ascii=False) + ';\n')
ts = lambda x: '%02d:%02d:%02d,%03d' % (x // 3600, x % 3600 // 60, x % 60, round(x % 1 * 1000) % 1000)
(here.parent / 'out').mkdir(exist_ok=True)
open(here.parent / 'out/字幕.srt', 'w').write('\n'.join(f"{i + 1}\n{ts(s['start'])} --> {ts(s['end'])}\n{s['text']}\n" for i, s in enumerate(subs)))
print('tl.js：', len(t['lines']), '句，', len(subs), '页字幕，全片', t['duration'], '秒', '（草稿）' if t.get('draft') else '', '最长一页', max(wlen(s['text']) for s in subs), '字')
