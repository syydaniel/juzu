// 日子快进——整间屋子的延时摄影（75 期加的）。一段真实的几秒里，屋里过去好多天：太阳从窗外扫过、百叶的光条爬过墙和地板，
// 天色一遍遍变，台灯天黑自己亮、天亮自己灭，床头闹钟狂转，墙上的撕页台历一天撕一页，纸片飘到桌上越积越多，桌上那摞纸一天天变厚，小卡在几个姿势之间跳。
// 全部只依赖 t（分块渲染时每块算出来一样）。快进时每个运动模糊的采样都按自己的快门时刻推进（tickFast），所以光条有拖影、小卡有残影。
//
// 导演表：
//   TIMELAPSE：[{ t0, t1, days, speed, kaka, blend }]
//     t0 t1   真实时间（时间写法）
//     days    这一段里屋里过去几天（可以是小数；写 24 的整数倍小时就停在同一个钟点，光接得上）
//     speed   相对速度的关键点 [[u, v], …]，u 是这一段的进度 0–1。默认 [[0,0],[.18,1],[.86,1],[1,0]]：起步加速、匀速、刹住
//     kaka    小卡这几天怎么过：'grind'（默认：白天趴桌，夜里也在桌前，困了就趴着睡）、'life'（按时吃饭、晒太阳、夜里不在桌前）或者自己写 [[几点, 姿势, 表情, 看哪], …]
//     blend   开头结尾和导演表 LIGHT 的光交叉淡化几秒（默认 .6）
//     from    这一段开始那一刻把钟往前拨到几点（换光的硬切处用：导演表是夜里就写 21，快进从夜里接上）
//             days 写 'back' 是倒带：一路倒回片子开头那天的同一个钟点（台历一页页飞回去、纸堆变薄），写负数是倒回几天
//   CAL：墙上的撕页台历 { date: '2026-11-20', x, y, tearAt: 7, yi: [宜…], ji: [忌…], today: { yi, ji }（今天那一页写定的宜忌） }；不写就不挂
//   STACK：桌上那摞纸 { x, z, h0, h1 }：一开始 h0 米高，所有快进走完以后 h1 米高，按过去的天数长
//   CLOCK0：片子开头屋里几点（默认跟 SET.clock，再没有就是 16.8，和床头闹钟一致）
// 曝光校正表在 data/tl_expcal.js（tools/tl_expcal.py 量出来写的）。改了 desk.js 里的光，要重量一遍，见 skill 里 reference/导演表.md「TIMELAPSE 日子快进」
import * as THREE from 'three';
import { clamp, ease, easeOut, hash } from './kit.js';
import EXPCAL from './data/tl_expcal.js';

const SUNRISE = 5.8, SUNSET = 18.6;
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const GZ = (y) => '甲乙丙丁戊己庚辛壬癸'[((y - 4) % 10 + 10) % 10] + '子丑寅卯辰巳午未申酉戌亥'[((y - 4) % 12 + 12) % 12];
const SANS = '"PingFang SC", "Hiragino Sans GB", sans-serif', SERIF = '"Songti SC", "STSong", serif';

// 小卡一天怎么过：[几点, 姿势, 表情, 看哪]（看哪：'screen' 屏幕、'cam' 镜头、'window' 窗外，或者角度）
const SCHED = {
  grind: [[0, 'slump', 'blink', 'screen'], [7, 'cheer', 'standby', 'cam'], [7.6, 'check', 'focus', 'screen'], [12.3, 'stand', 'neutral', 'screen'], [12.8, 'think', 'focus', 'screen'],
    [16, 'check', 'focus', 'screen'], [19, 'check', 'code', 'screen'], [22, 'think', 'doubt', 'screen'], [23.6, 'slump', 'dizzy', 'screen']],
  life: [[0, 'slump', 'blink', 'cam'], [7.5, 'cheer', 'happy', 'window'], [8.5, 'check', 'focus', 'screen'], [12, 'happy', 'happy', 'cam'], [13.5, 'check', 'focus', 'screen'],
    [17.5, 'stand', 'happy', 'window'], [19, 'listen', 'happy', 'cam'], [21, 'stand', 'neutral', 'window'], [22.5, 'slump', 'blink', 'cam']],
};

export function makeTimelapse(stage, set, bed, S, TX) {
  const fps = stage.fps || 24, TOP = set.TOP;
  const H0 = S.CLOCK0 ?? S.SET?.clock ?? 16.8;
  // ---------- 屋里的「几点」：每一段按速度曲线积出来 ----------
  const spans = (S.TIMELAPSE || []).map((k) => ({ ...k, t0: TX(k.t0), t1: TX(k.t1) })).sort((a, b) => a.t0 - b.t0);
  let off = 0;
  for (const k of spans) {
    // from：这一段开始那一刻把屋里的钟往前拨到几点（只往前拨，不到一天）。用在换光的硬切上：导演表的光是夜里，就从夜里的钟点开始快进，接得上
    if (k.from != null) { const nat = H0 + k.t0 / 3600 + off; off += (((k.from - nat) % 24) + 24) % 24; }
    // days: 'back' 倒带：一路倒回片子开头那一天的同一个钟点（台历一页页飞回去，那摞纸变薄）；写负数就是倒回几天
    k.total = k.days === 'back' ? -off : (k.days ?? 1) * 24; k.dur = Math.max(1e-3, k.t1 - k.t0);
    const keys = k.speed || [[0, 0], [.18, 1], [.86, 1], [1, 0]], N = 4000, cum = new Float64Array(N + 1);
    const v = (u) => { let i = 0; while (i + 2 < keys.length && u > keys[i + 1][0]) i++; const a = keys[i], b = keys[i + 1] || a; return b[0] > a[0] ? a[1] + (b[1] - a[1]) * ease((u - a[0]) / (b[0] - a[0])) : a[1]; };
    for (let i = 1; i <= N; i++) cum[i] = cum[i - 1] + Math.max(0, v((i - .5) / N)) / N;
    k.F = (u) => { u = clamp(u); const x = u * N, i = Math.floor(x); return (i >= N ? cum[N] : cum[i] + (cum[i + 1] - cum[i]) * (x - i)) / cum[N]; };
    k.off = off; off += k.total;
    k.sched = Array.isArray(k.kaka) ? k.kaka : SCHED[k.kaka || 'grind'];
  }
  const ALL = Math.max(0, ...spans.map((k) => k.off + Math.max(0, k.total)));   // 屋里最远走到过以后多少小时（那摞纸按这个长满）
  const hourAt = (t) => { let o = 0; for (const k of spans) { if (t < k.t0) break; if (t < k.t1) return H0 + t / 3600 + k.off + k.total * k.F((t - k.t0) / k.dur); o = k.off + k.total; } return H0 + t / 3600 + o; };
  const spanAt = (t) => spans.find((k) => t >= k.t0 && t < k.t1);
  const daysGone = (t) => (hourAt(t) - H0 - t / 3600) / 24;

  // ---------- 一天里的光：在导演表的几种光之间按钟点插值，太阳按一条弧线走 ----------
  const P = set.PRESET, mix = set.mixLight;
  const dawn = { ...P.dusk, col: 0xff9d6e, I: 2.6, hor: [2.4, 1.75, 1.55], top: [.45, .55, .95], exp: .6, lamp: .4, scr: 2.6, glow: .05, bounce: .35, out: [.75, .58, .52] };
  const morning = { ...P.day, col: 0xffdcb6, I: 8.5, hor: [4.7, 4.7, 4.9], exp: .5, bounce: .5, out: [1.35, 1.3, 1.35] };
  const DAYK = [[0, P.night], [5.3, P.night], [SUNRISE, { ...dawn, I: .15, lamp: 1.6, exp: .85 }], [6.7, dawn], [8, morning], [11.5, P.day], [14.5, P.afternoon], [16.8, P.lowsun],
    [18, P.dusk], [SUNSET, { ...P.dusk, I: .2, lamp: 1.8, exp: .8, glow: 0 }], [19.4, P.night], [24, P.night]];
  const TGT = [1.6, 1.0, 1.6], R = 6.2;
  const sunPos = (hd) => { if (hd <= SUNRISE || hd >= SUNSET) return P.night.sun;
    const s = (hd - SUNRISE) / (SUNSET - SUNRISE), az = (-55 + 80 * s) * Math.PI / 180, el = (1.5 + 47 * Math.sin(Math.PI * s)) * Math.PI / 180;
    return [TGT[0] - R * Math.cos(el) * Math.cos(az), TGT[1] + R * Math.sin(el), TGT[2] + R * Math.cos(el) * Math.sin(az)]; };
  const lightAtHour = (h) => { const hd = ((h % 24) + 24) % 24; let i = 0; while (i + 1 < DAYK.length - 1 && hd >= DAYK[i + 1][0]) i++;
    const a = DAYK[i], b = DAYK[i + 1], p = mix(a[1], b[1], ease((hd - a[0]) / (b[0] - a[0]))); p.sun = sunPos(hd); p.bed = 0; return p; };
  // base(x)：导演表 LIGHT 在 x 时刻的光；快进开头结尾和它交叉淡化
  // 一帧快门里：半帧走了 0.75 小时以上，就开始把这一帧的采样往一整天上铺，到 2 小时铺满一天（再快就铺整数天）。
  // 这样一帧四五个小时那一段（11-20 小样里一帧白天一帧夜里来回跳）也是平均光，像长曝光；慢的时候还是一天一天看得清。
  const SH = .5 / fps; let F = { t: -1, strat: false, Hc: 0, Se: 0 };
  const beginFrame = (t) => { if (F.t === t) return; const sp = hourAt(t + SH / 2) - hourAt(t - SH / 2), span = Math.abs(sp);   // 倒带时 sp 是负的
    F = { t, Hc: hourAt(t), dir: sp < 0 ? -1 : 1, strat: span >= .75, Se: span < .75 ? span : span < 2 ? span + (24 - span) * ease((span - .75) / 1.25) : 24 * Math.max(1, Math.round(span / 24)) }; };
  // 光只看一天里的钟点：一帧跨一天以上时，取样只在一天里铺开（Se 是几天的时候，12 个取样隔 12 个钟头，只落在一天里的两个钟点上，倒带那段每 4 帧一亮一暗；11-20 倒带试片量出来的）
  const Sd = () => Math.min(F.Se, 24);
  const hourSample = (ti) => F.strat ? F.Hc + ((ti - F.t) / SH) * Sd() * F.dir : hourAt(ti);
  const light = (t, base, h = hourAt(t)) => { const k = spanAt(t); if (!k) return null; const b = k.blend ?? .6, w = Math.min(clamp((t - k.t0) / b), clamp((k.t1 - t) / b)), p = lightAtHour(h);
    return base && w < 1 ? mix(base(t), p, ease(w)) : p; };
  // 曝光校正表（data/tl_expcal.js）：按钟点量过画面亮度，清早、黄昏那几个钟点光的组合（台灯还亮着天已经亮了这种）曝光对不上，用这张表补平。?tlcal=0 关掉（量表的时候用）
  const CALON = EXPCAL.length && !(globalThis.location?.search || '').includes('tlcal=0');
  const calAt = (h) => { if (!CALON) return 0; const n = EXPCAL.length, x = ((((h % 24) + 24) % 24) / 24) * n, i = Math.floor(x) % n, f = x - Math.floor(x); return EXPCAL[i] * (1 - f) + EXPCAL[(i + 1) % n] * f; };
  // 一帧快门里的平均光：曝光和环境贴图用它，快到一帧好几天时画面不会一亮一黑地闪。
  // 曝光像相机的自动曝光一样慢半拍：在当前钟点前后至少 3 小时里取调和平均（每种光的曝光本来就是按它的亮度定的，混在一帧里时调和平均才对得上），
  // 黄昏、清早那一两帧就不会一下过曝一下发黑（11-20 小样里七天那段每天闪两下）。
  const avgLight = (t, base, n = 12) => { beginFrame(t); let acc = null;
    for (let i = 0; i < n; i++) { const x = t + ((i + .5) / n - .5) * SH, p = light(x, base, hourSample(x)) || base(x); acc = acc ? mix(acc, p, 1 / (i + 1)) : { ...p }; }
    const k = spanAt(t);
    if (k) { const We = Math.max(Sd() || 0, 3), m = 16; const Wc = Math.max(Sd() || 0, .25); let inv = 0, lc = 0; for (let i = 0; i < m; i++) { const u = (i + .5) / m - .5, p = light(t, base, F.Hc + u * We); inv += 1 / Math.max(.05, p.exp); lc += calAt(F.Hc + u * Wc); }
      const b = k.blend ?? .6, w = ease(Math.min(clamp((t - k.t0) / b), clamp((k.t1 - t) / b))); acc.exp = (m / inv) * 2 ** (lc / m * w); }
    return acc; };

  // ---------- 小卡：按钟点挑姿势 ----------
  const kakaAt = (t, h = hourAt(t)) => { const k = spanAt(t); if (!k) return null; const hd = ((h % 24) + 24) % 24, day = Math.floor(h / 24), L = k.sched;
    let i = 0; while (i + 1 < L.length && hd >= L[i + 1][0]) i++; let [, pose, face, look] = L[i];
    if (k.sched === SCHED.grind && hd >= 19 && hd < 23.6 && hash(day * 3.7) < .3) { pose = 'sad'; face = 'sad'; }   // 有几天晚上特别丧
    if (k.sched === SCHED.grind && hd >= 12.8 && hd < 16 && hash(day * 5.1) < .25) { pose = 'dizzy'; face = 'dizzy'; }
    return { pose, face, look: look === 'window' ? -75 : look }; };

  const hide = [];
  // ---------- 墙上的撕页台历 ----------
  const C = S.CAL ? { x: 1.97, y: 1.30, tearAt: 7, yi: ['读书', '写稿', '整理桌面', '出门走走', '早睡'], ji: ['熬夜', '拖延', '刷手机', '想太多', '空腹喝咖啡'], ...S.CAL } : null;   // 宜忌按这一期的话题换
  if (C && !/^\d{4}-\d\d-\d\d$/.test(C.date || '')) throw new Error("CAL 要写 date：台历第一页是哪天，比如 '2026-11-20'（不默认今天，免得分块渲染跨过半夜两边不一样）");
  let cal = null;
  if (C) {
    const g = new THREE.Group(); stage.scene.add(g);
    const BW = .17, BH = .25, PW = .15, PH = .16, bz = .002, front = bz + .004, padTop = C.y + BH / 2 - .072, padCy = padTop - PH / 2;
    const tex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.draw = (...a) => { draw(c.getContext('2d'), w, h, ...a); t.needsUpdate = true; }; return t; };
    const mat = (map, o = {}) => new THREE.MeshStandardMaterial({ map, roughness: .85, ...o });
    // 背板：深红纸板，上面印年份和干支
    const board = new THREE.Mesh(new THREE.BoxGeometry(BW, BH, .004), mat(null, { color: 0x7d2a22, roughness: .7 })); board.position.set(C.x, C.y, bz + .002); board.castShadow = board.receiveShadow = true; g.add(board);
    const headT = tex(340, 140, (q, w, h, y) => { q.fillStyle = '#7d2a22'; q.fillRect(0, 0, w, h); q.fillStyle = '#e8c172'; q.textAlign = 'center'; q.textBaseline = 'middle';
      q.font = `700 64px ${SERIF}`; q.fillText(String(y), w / 2, 56); q.font = `500 30px ${SERIF}`; q.fillText(GZ(y) + '年', w / 2, 112); });
    const head = new THREE.Mesh(new THREE.PlaneGeometry(BW - .01, .062), mat(headT, { roughness: .6 })); head.position.set(C.x, C.y + BH / 2 - .036, front + .0003); head.receiveShadow = true; g.add(head);
    const nail = new THREE.Mesh(new THREE.SphereGeometry(.004, 12, 8), mat(null, { color: 0x8a8f96, metalness: .8, roughness: .35 })); nail.position.set(C.x, C.y + BH / 2 - .006, front + .002); g.add(nail);
    // 纸垫：厚度按这一年还剩几天
    const padM = mat(null, { color: 0xf3eee3, roughness: .95 }), pad = new THREE.Mesh(new THREE.BoxGeometry(PW, PH, 1), padM); pad.castShadow = pad.receiveShadow = true; g.add(pad);
    const clip = new THREE.Mesh(new THREE.BoxGeometry(PW + .004, .009, .006), mat(null, { color: 0x30333a, metalness: .6, roughness: .4 })); clip.castShadow = true; g.add(clip);
    // 最上面一页：月份、大号日期、星期几、宜和忌
    const pageDraw = (q, w, h, d, big = true) => {
      const wk = d.getDay(), red = wk === 0 || wk === 6, n = d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate();
      q.fillStyle = '#f6f1e6'; q.fillRect(0, 0, w, h); const s = w / 360;
      q.fillStyle = '#b8322a'; q.fillRect(0, 0, w, 62 * s); q.fillStyle = '#fff6ea'; q.textBaseline = 'middle'; q.textAlign = 'left'; q.font = `600 ${30 * s}px ${SANS}`; q.fillText(`${d.getFullYear()}年${d.getMonth() + 1}月`, 18 * s, 32 * s);
      q.textAlign = 'right'; q.font = `500 ${26 * s}px ${SERIF}`; q.fillText(GZ(d.getFullYear()) + '年', w - 18 * s, 32 * s);
      q.textAlign = 'center'; q.fillStyle = red ? '#b8322a' : '#232323'; q.font = `800 ${200 * s}px ${SANS}`; q.fillText(String(d.getDate()), w / 2, 192 * s);
      q.font = `600 ${38 * s}px ${SANS}`; q.fillText('星期' + WEEK[wk], w / 2, 300 * s);
      const td = C.today && d.toDateString() === new Date(C.date + 'T12:00:00').toDateString();   // 今天那一页的宜和忌是写定的（CAL.today）
      if (big) { q.fillStyle = td ? '#b8322a' : '#6b665c'; q.font = `${td ? 600 : 500} ${23 * s}px ${SANS}`; q.fillText(`宜 ${td ? C.today.yi : C.yi[Math.floor(hash(n) * C.yi.length)]}　忌 ${td ? C.today.ji : C.ji[Math.floor(hash(n * 1.7 + 3) * C.ji.length)]}`, w / 2, 352 * s); }
      q.strokeStyle = 'rgba(0,0,0,.08)'; q.lineWidth = 2 * s; q.strokeRect(1, 1, w - 2, h - 2); };
    const topT = tex(360, 384, (q, w, h, d) => pageDraw(q, w, h, d));
    const top = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), mat(topT, { roughness: .9 })); top.receiveShadow = true; g.add(top);
    // 撕下来的页：飘着的、落在桌上的。贴图按日期缓存（同一天只画一次），最多留 400 张
    const cache = new Map(), pageTex = (d) => { const key = d.toDateString(); let t = cache.get(key);
      if (!t) { if (cache.size > 400) cache.delete(cache.keys().next().value); t = tex(180, 192, (q, w, h) => pageDraw(q, w, h, d, false)); t.draw(); cache.set(key, t); } return t; };
    const geo = new THREE.PlaneGeometry(PW, PH), backM = mat(null, { color: 0xeee8dc, roughness: .95, side: THREE.BackSide });   // 纸的背面是白的（原来用双面材质，翻过来看到的是反着的字）
    const mk = (n) => Array.from({ length: n }, () => { const m = new THREE.Group(), f = m.front = new THREE.Mesh(geo, mat(null, { roughness: .9 })), b = new THREE.Mesh(geo, backM);
      for (const x of [f, b]) { x.castShadow = x.receiveShadow = true; m.add(x); } m.visible = false; g.add(m); return m; });
    const fly = mk(40), land = mk(160);
    const heap = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(null, { color: 0xeee8da, roughness: .95 })); heap.castShadow = heap.receiveShadow = true; heap.visible = false; g.add(heap);
    const HX = 1.985, HZ = .13, HR = [.15, .05];
    // 日期：最上面一页是哪天
    const base = new Date(C.date + 'T12:00:00'), dayNo = (h) => Math.floor((h - C.tearAt) / 24), d0 = dayNo(hourAt(0));
    const dateOf = (n) => { const d = new Date(base); d.setDate(d.getDate() + n - d0); return d; };
    // 撕页的时刻：每段快进里，屋里的钟走过早上 tearAt 点的那一刻
    // 倒带时钟往回走过早上 tearAt 点：最后撕下来的那页先飞回去（e.u 是飞回去的时刻）
    const tears = [], open = [];
    for (const k of spans) { const st = 1 / (fps * 6); let ta = k.t0, na = (hourAt(k.t0 - 1e-6) - C.tearAt) / 24;   // 从拨钟之前算起
      for (let tb = k.t0 + st; ; tb += st) { tb = Math.min(tb, k.t1); const nb = (hourAt(tb) - C.tearAt) / 24, at_ = (m) => ta + (m - na) / (nb - na) * (tb - ta);
        for (let m = Math.floor(na) + 1; m <= Math.floor(nb); m++) { const e = { t: at_(m), d: dateOf(m - 1), i: tears.length, u: null }; tears.push(e); open.push(e); }
        for (let m = Math.floor(na); m > Math.floor(nb) && open.length; m--) open.pop().u = at_(m);
        ta = tb; na = nb; if (tb >= k.t1) break; } }
    const HING = .15, G = 2.2;
    const flyAt = (e, a) => {   // 撕下来 a 秒的那一页在哪、怎么转；落地了返回 null
      const r1 = hash(e.i * 1.31 + .2), r2 = hash(e.i * 2.17 + .7), r3 = hash(e.i * 3.07 + .1);
      const lx = 1.845 + r1 * .285, lz = .09 + r2 * .08, ly = TOP + .0015;
      const hingeY = padTop, z0 = front + .02;
      if (a < HING) { const al = -1.25 * easeOut(a / HING); return { p: [C.x, hingeY - PH / 2 * Math.cos(al), z0 - PH / 2 * Math.sin(al)], r: [al, 0, 0] }; }
      const al = -1.25, sx = C.x, sy = hingeY - PH / 2 * Math.cos(al), sz = z0 - PH / 2 * Math.sin(al), D = sy - ly, T = Math.sqrt(2 * D / G), b = a - HING;
      if (b >= T) return null;
      const u = b / T, y = sy - .5 * G * b * b, w = ease(u), fl = (1 - w) * Math.sin(b * (5 + r3 * 3) + r1 * 6);
      const p = [sx + (lx - sx) * w + .03 * fl, y, sz + (lz - sz) * w + .02 * Math.sin(b * 4 + r2 * 5)];
      const tumb = new THREE.Quaternion().setFromEuler(new THREE.Euler(al - b * (3 + r3 * 3), .4 * Math.sin(b * 3 + r1 * 4), .5 * Math.sin(b * 4.5 + r2 * 3)));
      const flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, (r3 - .5) * 2.4));
      const q = tumb.slerp(flat, clamp((u - .55) / .45)); return { p, q }; };
    const restAt = (e, j, hh) => { const r1 = hash(e.i * 1.31 + .2), r2 = hash(e.i * 2.17 + .7), r3 = hash(e.i * 3.07 + .1), lx = 1.845 + r1 * .285, lz = .09 + r2 * .08;
      const dx = (lx - HX) / HR[0], dz = (lz - HZ) / HR[1], mound = hh * Math.sqrt(Math.max(0, 1 - dx * dx - dz * dz));
      return { p: [lx, TOP + .0015 + mound + .00012 * j, lz], r: [-Math.PI / 2, 0, (r3 - .5) * 2.4] }; };
    let lastKey = null, lastHead = null;
    const TF = HING + Math.sqrt(2 * (padTop - PH / 2 * Math.cos(-1.25) - TOP - .0015) / G) + 1e-4;
    cal = { g, update(t) {
      const h = hourAt(t), d = dateOf(dayNo(h)), key = d.toDateString();
      if (key !== lastKey) { topT.draw(d); lastKey = key; }
      if (d.getFullYear() !== lastHead) { headT.draw(d.getFullYear()); lastHead = d.getFullYear(); }
      const doy = (d - new Date(d.getFullYear(), 0, 1)) / 864e5, th = .003 + .016 * (1 - doy / 366);
      pad.scale.z = th; pad.position.set(C.x, padCy, front + th / 2); top.position.set(C.x, padCy, front + th + .0004); clip.position.set(C.x, padTop - .003, front + th + .003);
      // 哪些在飞、哪些落了：已经撕了 n 页，其中前 L 页已经落地
      // 每一页：还没撕 / 在飞 / 落在桌上 / 倒带时飞回去（按飞下来的路倒着走）
      const flying = [], landed = [];
      for (const e of tears) { if (t < e.t) break;
        if (e.u != null && t >= e.u) { const a = Math.min(e.u - e.t, TF - 1e-3) - (t - e.u); if (a > 0) flying.push([e, a]); continue; }
        const a = t - e.t; if (a < TF) flying.push([e, a]); else landed.push(e); }
      let nf = 0;
      for (let j = flying.length - 1; j >= 0 && nf < fly.length; j--) { const [e, a] = flying[j], s = flyAt(e, a); if (!s) continue; const m = fly[nf++]; m.visible = true; m.position.set(...s.p);
        if (s.q) m.quaternion.copy(s.q); else m.rotation.set(...s.r); const tx = pageTex(e.d); if (m.front.material.map !== tx) { m.front.material.map = tx; m.front.material.needsUpdate = true; } }
      for (let i = nf; i < fly.length; i++) fly[i].visible = false;
      // 落地的：最近 160 张一张张摆着，更早的并成底下一个纸堆
      const L = landed.length, old = Math.max(0, L - land.length), hh = .03 * (1 - Math.exp(-old / 400));
      heap.visible = hh > .0008; heap.position.set(HX, TOP, HZ); heap.scale.set(HR[0] * 1.05, Math.max(hh, .0001), HR[1] * 1.05);
      let k = 0; for (let i = old; i < L; i++) { const e = landed[i], m = land[k], s = restAt(e, k, hh); k++; m.visible = true; m.position.set(...s.p); m.rotation.set(...s.r);
        const tx = pageTex(e.d); if (m.front.material.map !== tx) { m.front.material.map = tx; m.front.material.needsUpdate = true; } }
      for (; k < land.length; k++) land[k].visible = false;
    } };
  }

  // ---------- 桌上那摞纸 ----------
  let stack = null;
  if (S.STACK) {
    const K = { x: 1.03, z: .335, w: .105, l: .15, h0: .015, h1: .09, ...S.STACK }, g = new THREE.Group(); g.position.set(K.x, TOP, K.z); g.rotation.y = -.08; stage.scene.add(g);
    const pm = new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: .95 }), slabs = [];
    for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(K.w, 1, K.l), pm); m.castShadow = m.receiveShadow = true; m.rotation.y = (hash(i * 2.3) - .5) * .12;
      m.position.x = (hash(i * 4.1) - .5) * .008; m.position.z = (hash(i * 5.3) - .5) * .008; g.add(m); slabs.push(m); }
    stack = { update(t) { const hgt = K.h0 + (K.h1 - K.h0) * clamp(ALL ? daysGone(t) * 24 / ALL : 0), sh = K.h1 / slabs.length;
      slabs.forEach((m, i) => { const y0 = i * sh, th = clamp(hgt - y0, 0, sh); m.visible = th > .0004; m.scale.y = Math.max(th - .0002, .0002); m.position.y = y0 + th / 2; }); } };
  }

  return {
    spans, hourAt, hourSample, beginFrame, light, avgLight, kakaAt, hide,
    on: (t) => !!spanAt(t),
    update(t) { cal?.update(t); stack?.update(t); if (bed?.clock && spanAt(t)) bed.clock.set(0, hourAt(t)); },
  };
}
