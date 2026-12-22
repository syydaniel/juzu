// 量日子快进的曝光校正表用的导演表（film.html?shots=tlcal，tools/tl_expcal.py 调）：机位不动，1 秒到 50 秒匀速过两天，一秒差不多一小时。
// 不用改；改了 CLOCK0 或时间，tl_expcal.py 里的钟点算法要跟着改。
export default function ({ TX, TL }) {
  const KAKA_AT = { x: 1.93, z: .36, s: .072 };
  const CAMS = {
    wide:   { p: [2.95, 1.45, 2.85], l: [1.45, .98, .25], mm: 24, f: 4, focus: [1.45, 1.0, .25] },
    calcam: { p: [2.62, 1.20, 1.36], l: [1.88, 1.07, .16], mm: 30, f: 4, focus: [1.95, 1.05, .2] },   // 台历、小卡、落纸的那块桌面
  };
  const CAM = [
    { at: 0, cam: 'wide', d: 0, move: 0 },
  ];
  const SCREEN = [{ kind: 'bigwords', t0: 0, t1: 'DUR', kicker: '', big: '', calm: 1 }];
  const KAKA = [{ at: 0, pose: 'check', look: 'screen', face: 'focus' }];
  const LIGHT = [{ at: 0, p: 'lowsun' }];
  const BLINDS = [{ at: 0, a: -.5 }];
  const TIMELAPSE = [
    { t0: 1, t1: 50, days: 2, speed: [[0, 1], [1, 1]] },
  ];
  const CAL = { date: '2026-11-20' };
  const STACK = { h0: .012, h1: .085 };
  return { KAKA_AT, CAMS, DATA: {}, CAM, SCREEN, KAKA, KAKA_IN: [], BOARD: [], FX3D: [], GLASS: [], STICK: [], HERO: [], TITLES: [], CHAPTERS: [], CTA: [], FADES: [],
    NOSUB: [[0, 'DUR']], BADGE: '', NOBADGE: [[0, 'DUR']], VOICE_ENV: null, MAGIC: [], LIGHT, BLINDS, PHONE: [], HOLO: [], NOTEBOOK: [], VISIT: [],
    PAD: { hop: [], rumble: [], glow: [] }, TIMELAPSE, CAL, STACK };
}
