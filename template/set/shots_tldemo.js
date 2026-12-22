// 日子快进的示范导演表（film.html?shots=tldemo，75 期的倒带试片）。只用秒数，不依赖配音，13.5 秒。
//   1.0–4.0 秒：先快进两年（台历撕掉七百多页、那摞纸变厚）→ 5.0 切到台历机位，从下午起倒带，一路倒回今天（越来越慢，最后一夜倒着过去再亮回今天下午）→ 11.2 切近景看今天那一页
// 试一段：node render.mjs --page film.html --size 960x540 --sheet 0.5,2,3.5,6,8,10.5,12,13 --cols 4 --w 480 --q 'shots=tldemo&ns=4' --out check/tldemo.png
export default function ({ TX, TL }) {
  const KAKA_AT = { x: 1.93, z: .36, s: .072 };
  const CAMS = {
    wide:   { p: [2.95, 1.45, 2.85], l: [1.45, .98, .25], mm: 24, f: 4, focus: [1.45, 1.0, .25] },
    calcam: { p: [2.62, 1.20, 1.36], l: [1.88, 1.07, .16], mm: 30, f: 4, focus: [1.95, 1.05, .2] },   // 台历、小卡、落纸的那块桌面
    calnear: { p: [2.30, 1.24, .78], l: [1.97, 1.22, .01], mm: 40, f: 4, focus: [1.97, 1.27, .01] },
  };
  const CAM = [
    { at: 0, cam: 'wide', drift: [-.03, -.008, -.045], move: 0 },
    { at: 5.0, cam: 'calcam', d: 0, move: { push: .05 } },
    { at: 11.2, cam: 'calnear', d: 0, move: { push: .04 } },
  ];
  const SCREEN = [{ kind: 'bigwords', t0: 0, t1: 'DUR', kicker: '', big: '', calm: 1 }];
  const KAKA = [{ at: 0, pose: 'check', look: 'screen', face: 'focus' }];
  const LIGHT = [{ at: 0, p: 'lowsun' }];
  const BLINDS = [{ at: 0, a: -.5 }];
  const TIMELAPSE = [
    { t0: 1.0, t1: 4.0, days: 730, speed: [[0, 0], [.15, 1], [.85, 1], [1, 0]] },
    { t0: 5.4, t1: 11.0, from: 16.8, days: 'back', speed: [[0, 0], [.08, 1], [.6, 1], [.68, .1], [.74, .012], [.8, .003], [.9, .0008], [1, 0]] },
  ];
  const CAL = { date: '2026-11-20', today: { yi: '下楼走走', ji: '等以后' } };
  const STACK = { h0: .012, h1: .085 };
  return { KAKA_AT, CAMS, DATA: {}, CAM, SCREEN, KAKA, KAKA_IN: [], BOARD: [], FX3D: [], GLASS: [], STICK: [], HERO: [], TITLES: [], CHAPTERS: [], CTA: [], FADES: [],
    NOSUB: [[0, 'DUR']], BADGE: '', NOBADGE: [[0, 'DUR']], VOICE_ENV: null, MAGIC: [], LIGHT, BLINDS, PHONE: [], HOLO: [], NOTEBOOK: [], VISIT: [],
    PAD: { hop: [], rumble: [], glow: [] }, TIMELAPSE, CAL, STACK };
}
