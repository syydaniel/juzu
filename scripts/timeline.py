"""把配音排成时间线：  juzu.py timeline
输出 app/src/timeline.json（画面、混音、字幕都只认这一个时钟）和 out/vo.wav（整条配音）。
  juzu.py timeline --draft   还没配音时，按字数估每句的时长，先把画面做起来（不出 vo.wav）。配完音必须再跑一遍正式的。"""
import json, re, sys
from pathlib import Path
import numpy as np, soundfile as sf

sys.path.insert(0, str(Path(__file__).parent))
from common import cfg, ep, load_lines, wlen, log
from pauses import params, widen as _widen

E = ep()
LINES, CHAPTERS = load_lines(E)
DRAFT = '--draft' in sys.argv
if not DRAFT:
    choice = json.load(open(E / 'vo/me/choice.json'))
    miss = [k for k in LINES if k not in choice or choice[k].get('text') != LINES[k][1]]
    assert not miss, f'这些句子还没配音或者文本改过了，先跑 tts：{miss}'
FPS, LEAD, TAIL, SR = 24, 0.35, 7.0, 24000   # 成片帧率（只用来算 facts 里的「多少帧」）、片头留白、片尾卡时长
PZ = params(E); P_SCALE, P_MIN, P_SEC, P_IN, P_CM = PZ   # 停顿的设置和算法在 pauses.py（keep_slot 也用）


def widen(a, tts):
    return (a, []) if DRAFT else _widen(a, tts, P_IN, P_CM)


def shift(x, ins):
    return x + sum(d for at, d in ins if at < x)
SUB_MAX = 20                                 # 字幕一页最多多少字
# 一个分句本身就超过 SUB_MAX、中间又没有标点时，原来整句放一页（81 期最长 39 字，4K 画面里出框）。
# 这种分句按字数均分成 ceil(字数/18) 段：18 比 20 留一点余量，均分后每段 13–18 字，读着不会一页长一页短。
# 没有分词库，切点挑在虚词后、介词副词前或空格处；不切断英文单词，不切在引号书名号里头，不切开数字（「三千三百六十二」「第五年」）。
_AFTER = set('的了是在和就都也把给到们个着吗呢吧啊么')     # 不放「上下前后里时过说地得」：上班、下面、后来、时间、过去、说法里切开就断了词
_GLUE = set('的了们着过吗呢吧啊么')                       # 这些字粘在前一个字上，不放在一页开头（「Suits｜的哲学家」）
_BEFORE = set('按把在跟和但而就都也再又还才要会能让被从对给比像去')
_NUM = set('零〇一二三四五六七八九十百千万亿两第0123456789')


def split_long(p):
    total = wlen(p); n = -(-total // 18)
    if total <= SUB_MAX or n < 2:
        return [p]
    out, start = [], 0
    for j in range(1, n):
        target = total * j / n; best, bd = None, 1e9
        for i in range(start + 2, len(p) - 1):
            a, b = p[i - 1], p[i]
            if a.isascii() and b.isascii() and a.isalnum() and b.isalnum():
                continue
            if a in '「“《(（' or b in '」”》)），。？！、：；,.?!:;' or p[i:].lstrip()[:1] in _GLUE or (a in _NUM and (b in _NUM or b in '年月日号岁个人块元')):
                continue
            d = abs(wlen(p[:i]) - target) - (3 if ' ' in (a, b) else 2.5 if a in _AFTER else 2 if b in _BEFORE else 0)
            if d < bd:
                best, bd = i, d
        if best is None:
            break
        out.append(p[start:best]); start = best
    out.append(p[start:])
    return out


t = LEAD
lines, subs, audio = {}, [], []
for k, (sec, tts, pause, sub) in LINES.items():
    if DRAFT:
        a = np.zeros(int(wlen(tts) / float(cfg()['voice_rate']) * SR), np.float32)
    else:
        a, sr = sf.read(E / choice[k]['file']); assert sr == SR, sr
        if a.ndim > 1: a = a.mean(1)
    dur0 = len(a) / SR; a, ins = widen(a, tts); dur = len(a) / SR
    # 分句：按标点切，时间按字数比例分（按原来的音频分，再把加进去的停顿算上）。画面用它把动作对到关键词上
    parts = [p for p in re.split(r'(?<=[，。？！、：；,.?!:;])', tts) if p.strip()]
    total = sum(wlen(p) for p in parts); c0 = t; clauses = []
    for p in parts:
        d = dur0 * wlen(p) / total
        clauses.append({'text': p.strip(), 'start': round(t + shift(c0 - t, ins), 3), 'end': round(t + shift(c0 - t + d - 1e-6, ins), 3)}); c0 += d
    lines[k] = {'sec': sec, 'start': round(t, 3), 'end': round(t + dur, 3), 'tts': tts, 'sub': sub or tts, 'clauses': clauses}
    stext = sub or tts
    pages, cur = [], ''
    # 英文标点后面紧跟字母或数字的不断，不然「5.48」「1,000」「Node.js」会从中间断开
    for p in [q for p in re.split(r'(?<=[，。？！：；、])|(?<=[,.?!:;])(?![A-Za-z0-9])', stext) if p.strip() for q in split_long(p)]:
        if cur and wlen(cur) + wlen(p) > SUB_MAX:
            pages.append(cur); cur = p
        else:
            cur += p
    if cur: pages.append(cur)
    tot = sum(wlen(p) for p in pages); s0 = t
    for p in pages:
        d = dur0 * wlen(p) / tot
        subs.append({'text': re.sub(r'[，。：；、,.:;]$', '', p.strip()), 'start': round(t + shift(s0 - t, ins), 3), 'end': round(t + shift(s0 - t + d - 1e-6, ins) + (0.12 if p is pages[-1] else 0), 3)}); s0 += d
    audio.append((t, a))
    keys = list(LINES); nxt = keys[keys.index(k) + 1] if keys.index(k) + 1 < len(keys) else None
    t += dur + max(P_MIN, pause * P_SCALE, P_SEC if nxt and LINES[nxt][0] != sec else 0)
duration = round(t + TAIL, 2)
chapters = [{'sec': sec, 'num': num, 'name': name, 'en': en, 'start': min(l['start'] for l in lines.values() if l['sec'] == sec)} for sec, num, name, en in CHAPTERS if any(l['sec'] == sec for l in lines.values())]
# 这一集自己的账单：画面里要报"多少句、念了多少遍、多少帧"时从这里读，不用写进旁白
facts = {'lines': len(lines), 'chars': sum(wlen(v[1]) for v in LINES.values()), 'takes': 0 if DRAFT else sum(c.get('tries', 1) for k, c in choice.items() if k in LINES),
         'frames': int(duration * FPS), 'seconds': round(duration, 1), 'vo_seconds': round(sum(len(a) for _, a in audio) / SR, 1)}
json.dump({'fps': FPS, 'draft': DRAFT, 'facts': facts, 'duration': duration, 'end_card': round(t, 3), 'lines': lines, 'subs': subs, 'chapters': chapters},
          open(E / 'app/src/timeline.json', 'w'), ensure_ascii=False, indent=1)
mix = np.zeros(int(duration * SR) + SR, dtype=np.float32)
for start, a in audio:
    i = int(start * SR); mix[i:i + len(a)] += a.astype(np.float32)
(E / 'out').mkdir(exist_ok=True)
if not DRAFT: sf.write(E / 'out/vo.wav', mix, SR)
msg = ('（草稿，按字数估的）' if DRAFT else '') + f"全片 {duration} 秒，{int(duration * FPS)} 帧；配音 {round(sum(len(a) for _, a in audio) / SR, 1)} 秒；片尾卡从 {round(t, 2)} 秒开始；字幕 {len(subs)} 页"
print(msg); log(E, '2-配音', '时间线：' + msg)
