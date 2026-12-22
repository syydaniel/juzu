#!/usr/bin/env python3
# 量「日子快进」一天里每个钟点的画面亮度，写曝光校正表 data/tl_expcal.js。
# 用法（在 set/ 里）：python3 tools/tl_expcal.py [--iter]。用的是 shots_tlcal.js（机位不动、匀速慢放两天）；那张表里的 CLOCK0 要保持 16.8
# 第一次量：先不带 --iter 量一遍，再带 --iter 补一两遍，直到「最大偏差」个位数。每遍是一张 640x360 的 96 格抽帧图（几十秒）。
#   不带 --iter：关掉校正（?tlcal=0）量原始亮度，从头写表；带 --iter：开着现在的表再量一遍，在现有的表上接着补。
# 目标亮度：量出来的曲线，清早（4:00–8:15）和黄昏（17:15–20:15）两段换成两头之间的平滑过渡（台灯和天光交接那一两个钟点不再一高一低）。
import subprocess, sys, math, re
N, G = 96, 0.5                       # 一天 96 格（15 分钟一格）；亮度大约和曝光的 0.5 次方成正比
it = '--iter' in sys.argv
ts = ','.join(f'{1 + i * .25 * 49 / 48:.4f}' for i in range(N))
q = 'ns=2&shots=tlcal' + ('' if it else '&tlcal=0')
subprocess.run(['node', 'render.mjs', '--page', 'film.html', '--size', '640x360', '--sheet', ts, '--cols', '12', '--w', '64', '--q', q, '--out', 'check/tlcal.png'], check=True, capture_output=True)
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', 'check/tlcal.png', '-vf', 'scale=12:8:flags=area,format=gray', '-f', 'rawvideo', '-'], check=True, capture_output=True).stdout
hours = [(16.8 + i * .25) % 24 for i in range(N)]
Y = dict(zip([round(h * 4) % N for h in hours], raw))          # 第几格（0 点起）→ 亮度
y = [Y[i] for i in range(N)]
def smooth_over(y, a, b):            # 把 [a, b) 这几格换成 a-1 到 b 两头之间的余弦过渡
    ya, yb, n = y[(a - 1) % N], y[b % N], (b - a + 1)
    for k in range(a, b): u = (k - a + 1) / n; y[k % N] = ya + (yb - ya) * (1 - math.cos(math.pi * u)) / 2
tgt = y[:]
smooth_over(tgt, 16, 33)             # 4:00–8:15
smooth_over(tgt, 69, 81)             # 17:15–20:15
old = [0.0] * N
if it:
    m = re.search(r'\[([^\]]*)\]', open('data/tl_expcal.js', encoding='utf-8').read().split('export default', 1)[1])
    if m and m.group(1).strip(): old = [float(x) for x in m.group(1).split(',')]
new = [round(old[i] + math.log2(max(1, tgt[i]) / max(1, y[i])) / G, 3) for i in range(N)]
mean = sum(new) / N; new = [round(v - mean, 3) for v in new]   # 一整天平均不变（快到一帧一整天的长曝光不受影响）
open('data/tl_expcal.js', 'w', encoding='utf-8').write(
    '// 日子快进的曝光校正表（tools/tl_expcal.py 量出来写的）。一天按 15 分钟分 96 格（0 点起），每格是曝光要乘的 2 的几次方。全 0 或空就是不校正。\n'
    'export default [' + ', '.join(str(v) for v in new) + '];\n')
print('量到的亮度（0 点起每小时）：', [y[i] for i in range(0, N, 4)])
print('最大偏差（量到 − 目标）：', max(abs(y[i] - tgt[i]) for i in range(N)))
print('清早 4–8 点：', y[16:33]); print('黄昏 17–20 点：', y[68:82])
