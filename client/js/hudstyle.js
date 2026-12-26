// Every aircraft's HUD and cockpit look, as plain data (hud.js draws it). One entry per aircraft: the
// gunsight or head-up symbols, the pitch ladder, how speed, altitude and heading are shown, the read-outs,
// the glass, the status panel and the radar screen. tools/hud/check.mjs fails if two aircraft match.
//
// `ref` says what each one rests on:
//   doc   a published description of that aircraft's symbology was followed (simplified for play)
//   type  the real sight or HUD model is known; its layout here is drawn from general knowledge of the type
//   kin   same real display as its parent type; the small differences here are ours
//   none  no public reference for the symbology: our design, in the style of the maker's other jets
// Speed, altitude, G and angle of attack are on screen for every aircraft. Where the real sight showed none of
// them (all the gunsight jets), they are on cockpit dials, as in the real aircraft.
import { nationOf } from './livery.js?v=114';

// Gunsight drawings, in pixels: see OPS in hud.js.
const dia = (n, r, z = 5, rot = 0) => ['dia', n, r, z, rot], ring = (r, dash) => ['ring', r, dash], dot = (r = 2.2) => ['dot', r],
  ticks = (n, a, b, rot = 0) => ['ticks', n, a, b, rot], seg = (n, r, gap = .3, rot = 0) => ['seg', n, r, gap, rot], line = (...p) => ['line', ...p],
  tabs = (r, n = 4, len = 9) => ['tabs', r, n, len], range = (r, from = 90) => ['range', r, from], gun = (z = 9, gap = 3) => ['gun', z, gap], W = (z = 9) => ['w', z];

// ---------- families: what jets of one school share ----------
const dials = (paint, o = {}) => ({ t: 'dial', paint, ...o });
const SIGHT = { // gunsight only: no flight symbols on the glass, everything else on cockpit dials
  col: '#ffe3b8', sightCol: '#ffb85c', glass: { k: 'round', r: 92 }, fpm: 'none', ladder: { t: 'horizon' }, hdg: { t: 'compass' },
  blk: [{ at: 'dial', f: ['G', 'A'] }], ex: [], lw: 1.6,
};
const PROP = { ...SIGHT, ladder: { t: 'none' }, blk: [{ at: 'dial', f: ['G'] }], scope: { k: 'map', paint: '#6b5a3c' } };
const HUDW = { // western head-up display
  col: '#7dffb0', glass: { k: 'rect', w: 360, t: 230, b: 200, r: 14 }, sight: [gun()], fpm: 'std', ladder: { t: 'bars', step: 5, w: 90, gap: 40, tick: 7, lab: 'both' },
  spd: { t: 'tape' }, alt: { t: 'tape' }, hdg: { t: 'tape', at: 'top', lab: 3 }, blk: [{ at: 'left', f: ['M', 'G', 'A'] }], ex: [], lw: 1.6,
};
const HUDE = { // Soviet and Russian ILS: heading in the middle, speed left of it, height right of it; the aircraft symbol banks
  ...HUDW, col: '#8dff7a', cyr: true, km: true, glass: { k: 'trap', w: 300, t: 200, b: 190 }, sight: [], fpm: 'none', ladder: { t: 'side' },
  spd: { t: 'flank' }, alt: { t: 'flank' }, hdg: { t: 'tape', at: 'mid', lab: 2 }, blk: [{ at: 'low', f: ['MODE', 'G', 'A'] }], ex: ['datum', 'accel'],
};
const box = (o = {}) => ({ t: 'box', ...o }), num = (o = {}) => ({ t: 'num', ...o }), dots = (o = {}) => ({ t: 'dots', ...o }), tape = (o = {}) => ({ t: 'tape', ...o });
const SOV = '#3d8f8a', SUK = '#6a93a6', GREY = '#5b6268', BLK = '#23272b', RAF = '#33383c', USGRN = '#55613f', RLM = '#34383a', PALE = '#8b949a';
const steam = (paint, o = {}) => ({ panel: { k: 'steam', paint, ...o } });
const crt = (paint, ink, o = {}) => ({ k: 'crt', paint, ink, ...o }), mfd = (paint, ink, o = {}) => ({ k: 'mfd', paint, ink, ...o }), pane = (ink, o = {}) => ({ k: 'pane', ink, ...o });
const gauges = (paint, o) => ({ spd: dials(paint, o), alt: dials(paint, o), ...steam(paint, o) });

const AMBER = '#ffb14a', RED = '#ff5b45', YEL = '#ffd964', GRN = '#7dffb0';
const VIPER = { ...HUDW, ref: 'doc', glass: { k: 'wide', w: 420, t: 215, b: 185 }, sight: [gun(8, 2)], hdg: { t: 'tape', at: 'low', lab: 3 }, spd: tape({ tag: 'C', side: 1 }), alt: tape({ side: 1 }),
  blk: [{ at: 'topleft', f: ['G'] }, { at: 'left', f: ['M', 'GX', 'A'] }, { at: 'right', f: ['WPN', 'TGT'] }], ex: ['rollLow'], panel: mfd(GREY, '#9fe8ff', { btn: 5 }), scope: mfd(GREY, '#7dffb0', { btn: 5 }) };
const EAGLE = { ...HUDW, ref: 'doc', sight: [gun(9, 4)], ladder: { t: 'bars', step: 5, w: 100, gap: 44, tick: 8, lab: 'both' }, hdg: { t: 'tape', at: 'top', lab: 2 }, spd: tape({ line: 1 }), alt: tape({ line: 1 }),
  blk: [{ at: 'left', f: ['GG', 'M', 'A'] }, { at: 'right', f: ['WPN', 'TGT'] }], ex: ['water'], panel: mfd('#4a5358', '#8dffb4', { btn: 4 }), scope: crt('#4a5358', '#8dffb4', { sq: 1 }) };
const HAR = { ...HUDW, ref: 'doc', col: '#a4ff9a', glass: { k: 'round', r: 215 }, sight: [], fpm: 'none', ladder: { t: 'uk', step: 30 }, spd: num({ x: -215, y: -120 }), alt: num({ x: 215, y: -120 }), hdg: { t: 'two', y: -170 },
  blk: [{ at: 'low', f: ['G', 'M'] }], ex: ['datum', 'aoaScale', 'vsScale', 'slip'], ...steam(RAF, { tick: 'uk' }), scope: { k: 'map', paint: '#3b4146', film: 1 } };
const M2K = { ...HUDW, ref: 'doc', col: '#8bffb4', sight: [gun(12, 5)], fpm: 'fr', ladder: { t: 'bars', step: 5, w: 130, gap: 60, tick: 0, lab: 'left' }, spd: num({ x: -235, y: -110 }), alt: num({ x: 235, y: -110, fr: 1 }), hdg: { t: 'tape', at: 'top', lab: 2, line: 1 },
  blk: [{ at: 'underspd', f: ['M'] }, { at: 'low', f: ['AL', 'GL'] }], ex: ['chev'], panel: crt('#50606a', '#8bffb4'), scope: crt('#50606a', '#ffd27a', { sq: 1, wedge: 60 }) };
const THUNDER = { ...HUDW, ref: 'type', sight: [gun(10, 4), dot(1.4)], ladder: { t: 'bars', step: 5, w: 84, gap: 36, tick: 6, lab: 'right' }, spd: box(), alt: box(), blk: [{ at: 'left', f: ['M', 'A', 'G', 'GX'] }, { at: 'right', f: ['WPN', 'TGT', 'RA', 'CLK'] }],
  ex: ['rollTop'], panel: mfd('#4c5559', '#8dffb4', { btn: 6 }), scope: mfd('#4c5559', '#8dffb4', { btn: 6 }) };
const FLANKER = { ...HUDE, ref: 'doc', panel: { k: 'steam', paint: SUK, tick: 'su' }, scope: crt(SUK, '#8dff7a', { sq: 1 }) };
const DRAGON = { ...HUDW, km: true, ref: 'none', col: '#7dffd8', glass: { k: 'wide', w: 430, t: 220, b: 190 }, sight: [gun(8, 3)], ladder: { t: 'bars', step: 5, w: 80, gap: 40, tick: 7, lab: 'right' }, spd: box({ w: 84 }), alt: box({ w: 84 }),
  blk: [{ at: 'left', f: ['M', 'A', 'G'] }, { at: 'right', f: ['WPN', 'TGT'] }], ex: ['rollTop'], panel: pane('#7dffd8'), scope: pane('#7dffd8') };
const F35 = { ...HUDW, ref: 'doc', col: '#5dffc4', lw: 1.1, glass: { k: 'visor' }, sight: [], fpm: 'hmd', ladder: { t: 'hmd', step: 10 }, spd: box({ x: -210, w: 70 }), alt: box({ x: 210, w: 76 }), hdg: { t: 'tape', at: 'top', lab: 3, w: 130 },
  blk: [{ at: 'left', f: ['M', 'G', 'A'] }], ex: ['cross'], panel: pane('#7fd8ff', { split: 2 }), scope: pane('#7fd8ff', { split: 2 }) };
const FISH = { ...SIGHT, ref: 'type', cyr: true, km: true, ...gauges(SOV, { tick: 'su' }), scope: crt(SOV, '#7dff8a', { hood: 1 }) };
const TIGER = { ...SIGHT, ref: 'type', col: '#ffdcc0', sightCol: RED, sight: [ring(40), tabs(40, 4, 8), dot(), range(33)], ...gauges('#565d61', { tick: 'us' }), scope: crt('#565d61', '#ffb14a', { sq: 1 }) };

export const HUDS = {
  // ---------- piston fighters: reflector sights ----------
  kestrel: { ...PROP, ref: 'type', sight: [dia(6, 42), dot(), ['side', ring(58), line(-8, 0, 8, 0), line(0, -8, 0, 8)]], ...gauges(BLK, { tick: 'us' }), note: 'K-14 gyro sight: six diamonds and a dot' },
  gale: { ...PROP, ref: 'type', sight: [ring(56), line(-78, 0, -16, 0), line(16, 0, 78, 0), dot(2.6)], ...gauges('#4d5a48', { tick: 'uk' }), note: 'Mk II reflector sight: ring, dot and range bars' },
  p400: { ...PROP, ref: 'type', sight: [ring(62), ring(31), ticks(4, 62, 74), dot()], ...gauges(USGRN, { tick: 'us' }), note: 'US ring-and-dot reflector sight' },
  reisen: { ...PROP, ref: 'type', sightCol: '#ffc46a', km: true, sight: [ring(60), ring(30), ticks(4, 10, 72, 0)], ...gauges('#56684c', { tick: 'jp' }), scope: { k: 'map', paint: '#56684c' }, note: 'Type 98 sight: two rings and a full cross' },
  zero52: { ...PROP, ref: 'kin', sightCol: '#ffc46a', km: true, sight: [ring(60), ring(30), ticks(4, 10, 72, 0), ticks(4, 26, 34, 45)], ...gauges('#46563e', { tick: 'jp' }), scope: { k: 'map', paint: '#46563e' } },
  bf109: { ...PROP, ref: 'type', km: true, sightCol: '#ffc24d', sight: [ring(54), ticks(4, 14, 54), ticks(2, 54, 70), dot(1.6)], ...gauges(RLM, { tick: 'de' }), scope: { k: 'map', paint: RLM }, note: 'Revi 16B: ring and cross' },
  fw190: { ...PROP, ref: 'type', km: true, sightCol: '#ffc24d', sight: [ring(54), line(0, 14, 0, 70), line(-54, 0, -14, 0), line(14, 0, 54, 0), dot(1.6)], ...gauges('#3d4246', { tick: 'de' }), scope: { k: 'map', paint: '#3d4246' } },
  fw190d: { ...PROP, ref: 'type', km: true, sightCol: '#ffd05a', sight: [ring(46), dot(2.4), ['fixed', line(-70, 0, -56, 0), line(56, 0, 70, 0), line(0, 56, 0, 70)]], ...gauges('#3d4246', { tick: 'de', face: '#1a2226' }), scope: { k: 'map', paint: '#2c3f36' }, note: 'EZ 42 gyro sight: one solid ring' },
  yak3: { ...PROP, ref: 'type', km: true, cyr: true, sight: [ring(50), ring(25), line(-66, 0, 66, 0), line(0, -66, 0, 66)], ...gauges('#7b8a94', { tick: 'su' }), scope: { k: 'map', paint: '#7b8a94' }, note: 'PBP-1 sight: two rings and a full cross' },
  // ---------- early jets: gyro sights ----------
  me262: { ...SIGHT, ref: 'type', km: true, sightCol: '#ffc24d', sight: [ring(58), ticks(4, 18, 58), ticks(4, 58, 66, 45), dot(1.6)], ...gauges(RLM, { tick: 'de' }), scope: { k: 'map', paint: '#4a5a4a' }, note: 'Revi 16B reflector sight' },
  meteor: { ...SIGHT, ref: 'type', sight: [dia(6, 42, 5, 30), dot(), ['fixed', line(-64, 0, -52, 0), line(52, 0, 64, 0)]], ...gauges('#2a2d2f', { tick: 'uk' }), scope: { k: 'map', paint: '#2a2d2f' }, note: 'Mk 4E gyro sight' },
  hunter: { ...SIGHT, ref: 'type', sight: [dia(6, 38, 6), dot(1.8), ['fixed', line(-7, 0, 7, 0), line(0, -7, 0, 7)], range(50, 0)], ...gauges(RAF, { tick: 'uk' }), scope: { k: 'map', paint: RAF, film: 1 }, note: 'Mk 8 gyro sight with radar ranging' },
  mystere: { ...SIGHT, ref: 'none', sight: [dia(8, 40, 4), line(-12, 0, 12, 0), line(0, -12, 0, 12)], ...gauges('#454b52', { tick: 'fr' }), scope: { k: 'map', paint: '#454b52' } },
  f86: { ...SIGHT, ref: 'type', sight: [dia(10, 40, 4.5), dot()], ...gauges('#3e4346', { tick: 'us' }), scope: { k: 'map', paint: '#3e4346' }, note: 'A-1CM/A-4 radar-ranging sight: ring of ten diamonds' },
  f86pk: { ...SIGHT, ref: 'kin', sight: [dia(10, 40, 4.5), dot(), ring(66, 1)], ...gauges('#3e4346', { tick: 'us', face: '#0d1f17' }), scope: { k: 'map', paint: '#2f4a3b' } },
  f100: { ...SIGHT, ref: 'type', sight: [dia(10, 44, 4.5, 18), dot(2.6), ticks(4, 52, 60, 45)], ...gauges('#4a5054', { tick: 'us' }), scope: crt('#4a5054', '#8dff9a', { hood: 1 }), note: 'A-4 sight' },
  mig15: { ...SIGHT, ref: 'type', cyr: true, km: true, sight: [dia(8, 38, 4.5), dot(), ['fixed', seg(2, 60, .9, 90), line(-60, 0, -48, 0)]], ...gauges('#4c5a5e', { tick: 'su' }), scope: { k: 'map', paint: '#4c5a5e' }, note: 'ASP-3N gyro sight: eight diamonds beside a fixed ring' },
  mig15cn: { ...SIGHT, ref: 'kin', km: true, sight: [dia(8, 38, 4.5), dot(), ['fixed', seg(2, 60, .9, 90)]], ...gauges('#4c5a5e', { tick: 'cn' }), scope: { k: 'map', paint: '#7a4038' } },
  mig17: { ...SIGHT, ref: 'type', cyr: true, km: true, sight: [dia(8, 42, 4.5, 22.5), dot(), ['fixed', ring(62), ticks(4, 62, 70)]], ...gauges('#66757a', { tick: 'su' }), scope: { k: 'map', paint: '#66757a' }, note: 'ASP-4N gyro sight' },
  // ---------- second generation ----------
  mig21: { ...FISH, sight: [dia(8, 36, 4), dot(1.8), ['fixed', ticks(12, 60, 66)], range(50, 180)], note: 'ASP-5ND gyro sight, no HUD' },
  f7pg: { ...HUDW, ref: 'type', col: '#8dffa0', glass: { k: 'rect', w: 270, t: 190, b: 180, r: 40 }, sight: [ring(22), dot(1.6)], ladder: { t: 'bars', step: 10, w: 80, gap: 34, tick: 6, lab: 'both' }, spd: box({ x: -205, plain: 1 }), alt: box({ x: 205, plain: 1 }), hdg: { t: 'tape', at: 'top', lab: 3, w: 130 },
    blk: [{ at: 'left', f: ['M', 'G', 'A'] }], ...steam('#5f8f8a', { tick: 'cn' }), scope: crt('#5f8f8a', '#8dffa0', { hood: 1 }) },
  j7g: { ...HUDW, ref: 'type', km: true, col: '#9dff8a', glass: { k: 'rect', w: 260, t: 185, b: 175, r: 40 }, sight: [ring(22), ticks(4, 22, 30), dot(1.6)], ladder: { t: 'bars', step: 10, w: 76, gap: 34, tick: 6, lab: 'right' }, spd: box({ x: -200, plain: 1 }), alt: box({ x: 200, plain: 1 }), hdg: { t: 'tape', at: 'mid', lab: 3, w: 110 },
    blk: [{ at: 'left', f: ['G', 'M', 'A'] }], ...steam('#4f9088', { tick: 'cn' }), scope: crt('#4f9088', '#9dff8a', { hood: 1, wedge: 60 }) },
  f104: { ...SIGHT, ref: 'type', sightCol: AMBER, sight: [ring(38), dot(), ticks(4, 38, 46), range(30, 0)], ...gauges('#50575b', { tick: 'us' }), scope: crt('#50575b', '#ffb14a', { hood: 1 }), note: 'ASG-14 sight: ring, dot and range arc' },
  mirage3: { ...SIGHT, ref: 'type', col: '#ffe9c0', sightCol: '#ffcf5a', sight: [seg(4, 42, .5, 45), line(-60, 0, -16, 0), line(16, 0, 60, 0), line(0, 16, 0, 48), dot()], ...gauges('#4b5a66', { tick: 'fr' }), scope: crt('#4b5a66', '#ffc46a', { sq: 1, wedge: 60 }), note: 'CSF 97 sight' },
  su7: { ...FISH, sight: [dia(8, 40, 4.5, 22.5), dot(1.8), ['fixed', line(-68, 0, -54, 0), line(54, 0, 68, 0), line(0, 54, 0, 68)]], ...gauges('#4a9a90', { tick: 'su' }), scope: { k: 'map', paint: '#4a9a90' }, note: 'ASP-5 gyro sight, no radar scope' },
  lightning: { ...SIGHT, ref: 'type', col: '#ffe0b0', sightCol: '#ffc36a', sight: [ring(30), dot(3), line(-90, 0, -44, 0), line(44, 0, 90, 0)], glass: { k: 'round', r: 105 }, ladder: { t: 'horizon', w: 150 }, ex: ['rollTicks'], ...gauges('#3a3f44', { tick: 'uk', strip: 1 }), scope: crt('#3a3f44', '#ffb14a', { hood: 1, wedge: 45 }), note: 'AIRPASS attack sight: steering dot, circle and wing bars' },
  draken: { ...SIGHT, ref: 'type', km: true, sightCol: '#ffd05a', sight: [ring(34), ticks(3, 34, 50, 0), dot(1.6), line(-14, 52, 14, 52)], ...gauges('#6f8f86', { tick: 'se' }), scope: crt('#6f8f86', '#ffd05a', { sq: 1 }), note: 'S7 sight' },
  // ---------- third generation ----------
  mirage5: { ...SIGHT, ref: 'type', col: '#ffe9c0', sightCol: '#ffcf5a', sight: [seg(4, 46, .7, 45), dot(2.6), line(0, 20, 0, 62), ticks(3, 20, 26, 0)], ...gauges('#5a6670', { tick: 'fr' }), scope: { k: 'map', paint: '#5a6670', film: 1 } },
  m5pa: { ...HUDW, ref: 'none', col: '#8affc0', glass: { k: 'rect', w: 280, t: 195, b: 180, r: 8 }, sight: [gun(8, 3), ring(20)], fpm: 'fr', ladder: { t: 'bars', step: 10, w: 100, gap: 46, tick: 0, lab: 'both' }, spd: box({ x: -215 }), alt: box({ x: 215 }), hdg: { t: 'tape', at: 'top', lab: 2, w: 130 }, blk: [{ at: 'left', f: ['M', 'A', 'G'] }],
    ...steam('#5a6670', { tick: 'fr' }), scope: mfd('#4c5a55', '#8affc0', { btn: 4 }) },
  f4e: { ...SIGHT, ref: 'doc', col: '#ffdcc0', sightCol: RED, sight: [ring(46), seg(8, 23, .35), dot(), tabs(46, 3, 11), range(39)], ...gauges('#4b4f50', { tick: 'us' }), scope: crt('#4b4f50', '#8dff7a', { sq: 1, wedge: 60 }), note: 'ASG-26 lead-computing sight: red 25 and 50 mil rings, roll tabs, range bar' },
  f4tr: { ...HUDW, ref: 'none', sight: [gun(9, 4)], glass: { k: 'wide', w: 380, t: 205, b: 180 }, ladder: { t: 'bars', step: 5, w: 86, gap: 40, tick: 7, lab: 'left' }, spd: box({ x: -240 }), alt: box({ x: 240 }), hdg: { t: 'tape', at: 'top', lab: 3, w: 150 }, blk: [{ at: 'left', f: ['A', 'M', 'G', 'GX'] }, { at: 'right', f: ['WPN', 'TGT'] }],
    panel: mfd('#4b4f50', '#8dffb4', { btn: 4 }), scope: mfd('#4b4f50', '#8dff7a', { btn: 4 }) },
  mig23: { ...FISH, sightCol: '#ffd24d', glass: { k: 'trap', w: 130, t: 110, b: 110 }, sight: [ring(44), ticks(12, 44, 51), dot(), line(-10, 0, 10, 0), line(0, -10, 0, 10), range(36, 0)], ...gauges('#46958f', { tick: 'su' }), scope: crt('#46958f', '#7dff8a', { sq: 1 }), note: 'ASP-17ML sight; radar picture on the glass' },
  mig27: { ...FISH, sightCol: '#ffd24d', glass: { k: 'trap', w: 130, t: 110, b: 130 }, sight: [ring(44), ticks(4, 44, 56), dot(), line(0, 14, 0, 90), line(-8, 60, 8, 60), line(-6, 75, 6, 75)], ...gauges('#5a9c95', { tick: 'su' }), scope: { k: 'map', paint: '#5a9c95', film: 1 }, note: 'Strike sight with a laser rangefinder, no radar' },
  mig25: { ...FISH, col: '#ffe0a0', sightCol: '#ffcf5a', glass: { k: 'trap', w: 150, t: 105, b: 105 }, sight: [ring(26), dot(3), line(-70, 0, -34, 0), line(34, 0, 70, 0), line(-88, -50, -88, 50), line(-94, -50, -82, -50), line(-94, 50, -82, 50)], ...gauges('#57a19a', { tick: 'su', big: 1 }), scope: crt('#57a19a', '#7dff8a', { hood: 1, wedge: 56 }), note: 'Interceptor sight: steering dot, circle and range scale' },
  a10: { ...HUDW, ref: 'doc', col: '#a6ff6a', glass: { k: 'rect', w: 330, t: 215, b: 215, r: 6 }, sight: [ring(34), dot(1.6), ticks(12, 28, 34), range(28)], fpm: 'std', ladder: { t: 'bars', step: 5, w: 110, gap: 55, tick: 8, lab: 'left' }, spd: num({ x: -225, y: -20 }), alt: num({ x: 225, y: -20 }), hdg: { t: 'tape', at: 'low', lab: 3, w: 150 },
    blk: [{ at: 'left', f: ['G', 'GX', 'A'] }, { at: 'right', f: ['RA', 'WPN', 'TGT', 'CLK'] }], ex: [], panel: mfd('#59635a', '#a6ff6a', { btn: 5 }), scope: mfd('#59635a', '#a6ff6a', { btn: 5 }) },
  su25: { ...FISH, ref: 'doc', sight: [ring(40), ticks(4, 40, 52), dot(2.6), ticks(8, 34, 40, 22.5), range(30, 180)], sightCol: '#ffb84d', ...gauges('#5c97a0', { tick: 'su' }), scope: { k: 'map', paint: '#5c97a0', film: 1 }, note: 'No HUD: ASP-17 gunsight and dials' },
  harrier: { ...HAR, note: 'Early British HUD: 30-degree bars, alpha and climb scales, two-digit heading' },
  // ---------- upgraded third generation ----------
  mig21b: { ...HUDW, km: true, ref: 'none', col: '#8dffc0', glass: { k: 'trap', w: 270, t: 185, b: 180 }, sight: [gun(8, 3)], fpm: 'fr', ladder: { t: 'bars', step: 10, w: 90, gap: 40, tick: 0, lab: 'both' }, spd: box({ x: -205 }), alt: box({ x: 205 }), hdg: { t: 'tape', at: 'mid', lab: 2, w: 110 }, blk: [{ at: 'left', f: ['M', 'A', 'G'] }, { at: 'right', f: ['WPN', 'TGT'] }],
    ...steam('#4a9992', { tick: 'su' }), scope: mfd('#4a9992', '#8dffc0', { btn: 4 }) },
  mf1: { ...SIGHT, ref: 'type', col: '#ffe9c0', sightCol: '#ffd45a', glass: { k: 'round', r: 100 }, sight: [ring(36), dot(), line(-56, 0, -36, 0), line(36, 0, 56, 0), line(0, 36, 0, 56), seg(2, 70, 1.1, 0)], ex: ['rollTicks'], ...gauges('#4d6272', { tick: 'fr' }), scope: crt('#4d6272', '#ffc46a', { sq: 1, wedge: 60 }), note: 'CSF 196 sight' },
  f5e: { ...TIGER, note: 'ASG-31 sight: red ring, roll tabs, range arc' },
  nf5: { ...SIGHT, ref: 'type', col: '#ffe0d8', sightCol: '#ff6a5a', sight: [ring(40), ticks(4, 32, 40), dot()], ...gauges('#7a2f33', { tick: 'us' }), scope: { k: 'map', paint: '#7a2f33' }, note: 'Plain optical sight, no radar' },
  f5ir: { ...TIGER, ref: 'kin', sight: [ring(40), tabs(40, 4, 8), dot(), range(33), ticks(4, 46, 54, 45)], ...gauges('#7d6f55', { tick: 'us' }), scope: crt('#7d6f55', '#ffb14a', { sq: 1 }) },
  f5fir: { ...TIGER, ref: 'kin', sight: [ring(40), tabs(40, 2, 14), dot(), range(33)], ...gauges('#6c654f', { tick: 'us' }), scope: crt('#6c654f', '#ffb14a', { sq: 1, wedge: 45 }) },
  ja37: { ...HUDW, km: true, ref: 'type', col: '#a0ff8c', glass: { k: 'rect', w: 310, t: 205, b: 195, r: 60 }, sight: [], fpm: 'se', ladder: { t: 'dotted', step: 10 }, spd: num({ x: -200, y: 45 }), alt: num({ x: 200, y: 45 }), hdg: { t: 'horizon' }, blk: [{ at: 'low', f: ['M', 'G', 'A'] }], ex: ['poles', 'fin'],
    panel: crt('#6f8f86', '#a0ff8c'), scope: crt('#6f8f86', '#a0ff8c', { sq: 1 }), note: 'Swedish symbols: altitude poles beside the flight path marker, heading on the horizon' },
  tornado: { ...HUDW, ref: 'type', col: '#8cff96', glass: { k: 'round', r: 220 }, sight: [ring(5), line(-24, 0, -5, 0), line(5, 0, 24, 0)], fpm: 'nofin', ladder: { t: 'bars', step: 10, w: 95, gap: 45, tick: 0, lab: 'right' }, spd: num({ x: -210, y: 60 }), alt: num({ x: 210, y: 60 }), hdg: { t: 'tape', at: 'low', lab: 2, w: 120 }, blk: [{ at: 'low', f: ['A', 'G', 'M'] }], ex: ['aoaScale'],
    ...steam('#474d52', { tick: 'de' }), scope: { k: 'map', paint: '#474d52', film: 1 } },
  gr4: { ...HUDW, ref: 'type', col: '#8cffb0', glass: { k: 'wide', w: 370, t: 210, b: 185 }, sight: [ring(5), line(-24, 0, -5, 0), line(5, 0, 24, 0), line(0, -14, 0, -5)], fpm: 'nofin', ladder: { t: 'bars', step: 5, w: 95, gap: 45, tick: 0, lab: 'right' }, spd: num({ x: -230, y: 60 }), alt: num({ x: 230, y: 60 }), hdg: { t: 'tape', at: 'low', lab: 3, w: 130 },
    blk: [{ at: 'low', f: ['A', 'G', 'M'] }, { at: 'right', f: ['RA', 'WPN'] }], ex: ['aoaScale', 'vsScale'], panel: mfd(RAF, '#8cffb0', { btn: 5 }), scope: mfd(RAF, '#8cffb0', { btn: 5 }) },
  jaguar: { ...HAR, col: '#9dff86', glass: { k: 'rect', w: 250, t: 190, b: 200, r: 90 }, spd: num({ x: -190, y: 150 }), alt: num({ x: 190, y: -130 }), hdg: { t: 'two', y: -138 }, blk: [{ at: 'left', f: ['M', 'G'] }], ex: ['datum', 'aoaScale', 'vsScale'], ...steam('#3f4a4c', { tick: 'uk' }), scope: { k: 'map', paint: '#3f4a4c', film: 1 }, note: 'Same HUD family as the Harrier; moving map' },
  j8: { ...HUDW, km: true, ref: 'type', col: '#a6ff90', glass: { k: 'rect', w: 290, t: 195, b: 185, r: 30 }, sight: [ring(20), dot(1.6)], ladder: { t: 'bars', step: 10, w: 95, gap: 34, tick: 8, lab: 'right' }, spd: tape({ x: -240 }), alt: tape({ x: 240 }), hdg: { t: 'tape', at: 'top', lab: 3, w: 140 }, blk: [{ at: 'left', f: ['M', 'G', 'A'] }], ...steam('#6d9a98', { tick: 'cn' }), scope: crt('#6d9a98', '#a6ff90', { sq: 1, wedge: 60 }) },
  // ---------- fourth generation ----------
  lance: { ...VIPER, note: 'F-16 layout: CAS and altitude tapes, G top left, heading scale low, roll scale below' },
  f16tr: { ...VIPER, ref: 'kin', blk: [{ at: 'topleft', f: ['G'] }, { at: 'left', f: ['M', 'GX', 'A'] }, { at: 'right', f: ['WPN', 'TGT', 'CLK'] }], panel: mfd('#484d52', '#ffb0a0', { btn: 5 }), scope: mfd('#484d52', '#ffb0a0', { btn: 5 }) },
  f16pk: { ...VIPER, ref: 'kin', blk: [{ at: 'topleft', f: ['G'] }, { at: 'left', f: ['M', 'GX', 'A'] }, { at: 'right', f: ['WPN', 'TGT', 'RA'] }], panel: mfd('#434b4c', '#a8ffc0', { btn: 5 }), scope: mfd('#434b4c', '#a8ffc0', { btn: 5 }) },
  borei: { ...FLANKER, note: 'ILS-31: speed and height either side of the heading scale, no flight path marker, the aircraft symbol banks' },
  j11b: { ...HUDW, km: true, ref: 'type', col: '#8dffa8', glass: { k: 'trap', w: 330, t: 210, b: 190 }, sight: [gun(9, 3)], ladder: { t: 'bars', step: 5, w: 80, gap: 40, tick: 7, lab: 'right' }, spd: box({ x: -240 }), alt: box({ x: 240 }), hdg: { t: 'tape', at: 'top', lab: 3, w: 140 }, blk: [{ at: 'left', f: ['A', 'M', 'G'] }, { at: 'right', f: ['WPN', 'TGT'] }], panel: mfd('#5f6e74', '#8dffa8', { btn: 6 }), scope: mfd('#5f6e74', '#8dffa8', { btn: 6 }) },
  f15: { ...EAGLE, note: 'Eagle layout: W waterline, gun cross above it, G over allowed G' },
  f15ex: { ...EAGLE, ref: 'none', col: '#74ffbe', glass: { k: 'wide', w: 430, t: 210, b: 180 }, hdg: { t: 'tape', at: 'top', lab: 3 }, spd: box({ x: -285 }), alt: box({ x: 285 }), blk: [{ at: 'left', f: ['M', 'GG', 'A'] }, { at: 'right', f: ['WPN', 'TGT', 'RA'] }], ex: ['water', 'rollLow'], panel: pane('#8fd8ff'), scope: pane('#8fd8ff') },
  mig29: { ...FLANKER, glass: { k: 'trap', w: 270, t: 190, b: 180 }, ladder: { t: 'side', x: 150 }, blk: [{ at: 'low', f: ['MODE', 'A', 'G'] }], ex: ['datum', 'accel', 'rangeL'], panel: { k: 'steam', paint: '#5d8f98', tick: 'su' }, scope: crt('#5d8f98', '#8dff7a', { sq: 1 }), note: 'ILS-31 family, with the target range scale on the left' },
  mig31: { ...FLANKER, ref: 'type', col: '#a2ff70', glass: { k: 'rect', w: 260, t: 240, b: 215, r: 10 }, ladder: { t: 'side', x: 165 }, sight: [ring(26), dot(2.6)], blk: [{ at: 'low', f: ['MODE', 'M', 'G', 'A'] }], ex: ['accel', 'rangeL'], panel: { k: 'steam', paint: '#4f9f97', tick: 'su' }, scope: crt('#4f9f97', '#a2ff70', { sq: 1, wedge: 70 }), note: 'PPI-70V interceptor HUD: steering dot and range scale' },
  f14: { ...HUDW, ref: 'doc', col: '#86ffb2', glass: { k: 'rect', w: 330, t: 250, b: 210, r: 10 }, sight: [gun(10, 4)], fpm: 'cdm', ladder: { t: 'bars', step: 5, w: 100, gap: 46, tick: 7, lab: 'both' }, spd: dots({ x: -240, y: -60 }), alt: dots({ x: 240, y: -60 }), hdg: { t: 'tape', at: 'top', lab: 2, w: 150 }, blk: [{ at: 'left', f: ['A', 'M', 'G'] }, { at: 'right', f: ['WPN', 'TGT'] }], ex: ['pfpm', 'water'],
    panel: crt('#50565a', '#86ffb2'), scope: crt('#50565a', '#86ffb2', { big: 1 }), note: 'Upgraded Tomcat HUD: ten-dot dials around speed and height' },
  f14ir: { ...HUDW, ref: 'type', col: '#a8ff8c', glass: { k: 'rect', w: 250, t: 250, b: 210, r: 4 }, sight: [gun(10, 4), ring(34, 1)], fpm: 'std', ladder: { t: 'bars', step: 30, w: 150, gap: 50, tick: 0, lab: 'both' }, spd: dials('#7a6f58', { tick: 'us' }), alt: dials('#7a6f58', { tick: 'us' }), hdg: { t: 'tape', at: 'top', lab: 2, w: 150 }, blk: [{ at: 'dial', f: ['G', 'A'] }, { at: 'right', f: ['WPN', 'TGT'] }], ex: ['rangeL'],
    ...steam('#7a6f58', { tick: 'us' }), scope: crt('#7a6f58', '#a8ff8c', { big: 1, wedge: 65 }), note: 'Original Tomcat HUD: no speed or height in combat, so they are on the dials' },
  m2k: { ...M2K, note: 'French symbols: acceleration chevrons beside the flight path marker, alpha and G at the lower left' },
  f18: { ...HUDW, ref: 'type', col: '#7dffa0', glass: { k: 'rect', w: 330, t: 215, b: 205, r: 22 }, sight: [gun(9, 5)], ladder: { t: 'bent', step: 5, w: 78, gap: 40, tick: 7, lab: 'both' }, spd: box({ x: -215, y: -70 }), alt: box({ x: 215, y: -70, vs: 1 }), hdg: { t: 'tape', at: 'top', lab: 3, w: 140 }, blk: [{ at: 'underspd', f: ['A', 'M', 'G', 'GX'] }, { at: 'right', f: ['WPN', 'TGT'] }], ex: ['water', 'rollLow'],
    panel: mfd('#4d555b', '#7dffa0', { btn: 5 }), scope: mfd('#4d555b', '#7dffa0', { btn: 5 }), note: 'Hornet layout: boxed speed and altitude, alpha, Mach, G and peak G stacked under the speed, bent ladder' },
  // ---------- generation 4.5 ----------
  tejas: { ...HUDW, ref: 'none', col: '#84ffc4', glass: { k: 'wide', w: 370, t: 205, b: 185 }, sight: [gun(8, 3), dot(1.4)], fpm: 'fr', ladder: { t: 'bars', step: 5, w: 90, gap: 44, tick: 6, lab: 'left' }, spd: box({ x: -235, tail: 1 }), alt: box({ x: 235, tail: 1 }), hdg: { t: 'tape', at: 'top', lab: 3, w: 150, line: 1 }, blk: [{ at: 'left', f: ['M', 'A', 'G'] }, { at: 'right', f: ['WPN', 'TGT'] }], ex: ['chev', 'rollLow'],
    panel: mfd('#4a5a5c', '#84ffc4', { btn: 5 }), scope: mfd('#4a5a5c', '#84ffc4', { btn: 5 }) },
  thunder: { ...THUNDER },
  jf17b2: { ...THUNDER, ref: 'kin', ladder: { t: 'bars', step: 5, w: 84, gap: 36, tick: 6, lab: 'both' }, blk: [{ at: 'left', f: ['M', 'A', 'G', 'GX'] }, { at: 'right', f: ['WPN', 'TGT', 'CLK'] }], panel: mfd('#545d57', '#a0ffb4', { btn: 6 }), scope: mfd('#545d57', '#a0ffb4', { btn: 6 }) },
  jf17b: { ...THUNDER, ref: 'kin', sight: [gun(10, 4)], hdg: { t: 'tape', at: 'top', lab: 2 }, blk: [{ at: 'left', f: ['M', 'A', 'G'] }, { at: 'right', f: ['WPN', 'TGT', 'RA'] }], panel: mfd('#5a6266', '#8dffd0', { btn: 6 }), scope: mfd('#5a6266', '#8dffd0', { btn: 6 }) },
  jf17b3: { ...THUNDER, col: '#6dffd4', glass: { k: 'wide', w: 440, t: 220, b: 190 }, spd: box({ x: -290 }), alt: box({ x: 290 }), blk: [{ at: 'left', f: ['M', 'A', 'G', 'GX'] }, { at: 'right', f: ['WPN', 'TGT', 'RA', 'CLK'] }], ex: ['rollTop', 'vsi'], panel: pane('#6dffd4'), scope: pane('#6dffd4'), note: 'Holographic wide-angle HUD' },
  rafale: { ...M2K, ref: 'type', col: '#6dffcf', glass: { k: 'wide', w: 430, t: 225, b: 190 }, sight: [gun(7, 3)], ladder: { t: 'bars', step: 10, w: 150, gap: 70, tick: 0, lab: 'left' }, spd: num({ x: -270, y: -20 }), alt: num({ x: 270, y: -20, fr: 1 }), hdg: { t: 'horizon' }, blk: [{ at: 'underspd', f: ['M'] }, { at: 'low', f: ['AL', 'GL'] }, { at: 'right', f: ['WPN', 'TGT'] }], ex: ['chev', 'rollTop'],
    panel: pane('#9be8ff', { round: 1 }), scope: pane('#9be8ff', { round: 1 }), note: 'Holographic HUD: heading on the horizon, energy chevrons' },
  typhoon: { ...HUDW, ref: 'type', col: '#6effb8', glass: { k: 'wide', w: 430, t: 220, b: 195 }, sight: [gun(6, 2)], fpm: 'nofin', ladder: { t: 'bars', step: 10, w: 105, gap: 48, tick: 9, lab: 'right' }, spd: num({ x: -260, y: -70 }), alt: { t: 'needle', x: 260, y: -60 }, hdg: { t: 'tape', at: 'top', lab: 2, w: 150 }, blk: [{ at: 'underspd', f: ['M'] }, { at: 'left', f: ['A', 'G', 'GX'] }, { at: 'right', f: ['WPN', 'TGT'] }], ex: ['vsi'],
    panel: mfd('#3d4448', '#6effb8', { btn: 7 }), scope: mfd('#3d4448', '#6effb8', { btn: 7 }), note: 'Digital speed and Mach, altitude on a needle dial' },
  gripen: { ...HUDW, km: true, ref: 'doc', col: '#7dffd0', glass: { k: 'wide', w: 400, t: 220, b: 190 }, sight: [], fpm: 'se', ladder: { t: 'curve', step: 10, w: 130, gap: 50 }, spd: num({ x: -235, y: -40 }), alt: num({ x: 235, y: -40 }), hdg: { t: 'tape', at: 'mid', lab: 2, w: 150 }, blk: [{ at: 'left', f: ['M', 'A', 'G'] }, { at: 'right', f: ['WPN', 'TGT'] }], ex: ['fin', 'cross'],
    panel: mfd('#59656a', '#7dffd0', { btn: 4 }), scope: mfd('#59656a', '#7dffd0', { btn: 4 }), note: 'Pitch lines that curve more the further they are from the horizon' },
  su30: { ...HUDW, km: true, ref: 'type', col: '#8dffb0', glass: { k: 'wide', w: 390, t: 215, b: 190 }, sight: [gun(9, 4)], ladder: { t: 'bars', step: 10, w: 100, gap: 44, tick: 7, lab: 'both' }, spd: box({ x: -260 }), alt: box({ x: 260 }), hdg: { t: 'tape', at: 'mid', lab: 3, w: 140 }, blk: [{ at: 'left', f: ['G', 'M', 'A'] }, { at: 'right', f: ['WPN', 'TGT'] }], ex: ['accel', 'rollLow'],
    panel: mfd(SUK, '#8dffb0', { btn: 5 }), scope: mfd(SUK, '#8dffb0', { btn: 5 }), note: 'Israeli-supplied HUD with western symbols, in kilometres' },
  j10: { ...HUDW, km: true, ref: 'type', col: '#86ff9e', glass: { k: 'wide', w: 380, t: 210, b: 185 }, sight: [gun(8, 3)], ladder: { t: 'bars', step: 5, w: 92, gap: 42, tick: 7, lab: 'right' }, spd: box({ x: -250 }), alt: box({ x: 250 }), blk: [{ at: 'left', f: ['A', 'M', 'G', 'GX'] }, { at: 'right', f: ['WPN', 'TGT'] }], ex: ['rollLow'], panel: mfd('#4b5357', '#86ff9e', { btn: 6 }), scope: mfd('#4b5357', '#86ff9e', { btn: 6 }) },
  j10pk: { ...HUDW, ref: 'kin', col: '#86ff9e', glass: { k: 'wide', w: 380, t: 210, b: 185 }, sight: [gun(8, 3)], ladder: { t: 'bars', step: 5, w: 92, gap: 42, tick: 7, lab: 'both' }, spd: box({ x: -250 }), alt: box({ x: 250 }), blk: [{ at: 'left', f: ['A', 'M', 'G', 'GX'] }, { at: 'right', f: ['WPN', 'TGT', 'CLK'] }], ex: ['rollLow'], panel: mfd('#435049', '#a0ffb8', { btn: 6 }), scope: mfd('#435049', '#a0ffb8', { btn: 6 }) },
  mig35: { ...HUDE, ref: 'none', col: '#84ffa0', glass: { k: 'wide', w: 370, t: 210, b: 190 }, fpm: 'nofin', ladder: { t: 'bars', step: 10, w: 80, gap: 40, tick: 0, lab: 'right' }, spd: box({ x: -240 }), alt: box({ x: 240 }), blk: [{ at: 'left', f: ['M', 'G', 'A'] }, { at: 'right', f: ['WPN', 'TGT'] }], ex: ['accel', 'rangeL'], panel: mfd('#5b7880', '#84ffa0', { btn: 6 }), scope: mfd('#5b7880', '#84ffa0', { btn: 6 }) },
  su35: { ...HUDE, ref: 'type', col: '#82ff9a', glass: { k: 'wide', w: 410, t: 215, b: 190 }, fpm: 'nofin', ladder: { t: 'east', step: 10 }, blk: [{ at: 'left', f: ['MODE', 'M', 'G', 'A'] }, { at: 'right', f: ['WPN', 'TGT'] }], ex: ['accel', 'datum'], panel: pane('#8fe0ff', { split: 1 }), scope: pane('#8fe0ff', { split: 1 }), note: 'Wide-angle IKSh-1M: Flanker layout with a flight path marker added' },
  // ---------- fifth generation ----------
  su57: { ...HUDE, ref: 'type', col: '#7dffc8', glass: { k: 'wide', w: 440, t: 225, b: 195 }, fpm: 'nofin', ladder: { t: 'east', step: 10, w: 90 }, spd: box({ x: -270 }), alt: box({ x: 270 }), hdg: { t: 'tape', at: 'mid', lab: 2, w: 170 }, blk: [{ at: 'left', f: ['M', 'G', 'A'] }, { at: 'right', f: ['WPN', 'TGT'] }], ex: ['accel', 'rollTop'], panel: pane('#a0d8ff', { split: 1 }), scope: pane('#a0d8ff', { split: 1 }), note: 'Wide-angle 30 by 22 degree HUD' },
  su75: { ...HUDE, ref: 'none', col: '#9dffe0', glass: { k: 'wide', w: 400, t: 210, b: 185 }, fpm: 'hmd', ladder: { t: 'east', step: 10, w: 60 }, spd: box({ x: -245, tail: 1 }), alt: box({ x: 245, tail: 1 }), hdg: { t: 'tape', at: 'top', lab: 2, w: 140 }, blk: [{ at: 'left', f: ['M', 'G', 'A'] }, { at: 'right', f: ['WPN', 'TGT'] }], ex: ['cross', 'accel'], panel: pane('#c0b0ff'), scope: pane('#c0b0ff') },
  f35: { ...F35, note: 'No HUD: everything is shown inside the helmet' },
  f35b: { ...F35, ref: 'kin', blk: [{ at: 'left', f: ['M', 'G', 'A'] }, { at: 'right', f: ['VS', 'RA'] }], ex: ['cross', 'vsi'], panel: pane('#8fc8ff', { split: 2 }), scope: pane('#8fc8ff', { split: 2 }) },
  j35: { ...DRAGON, col: '#86ffe8', glass: { k: 'wide', w: 360, t: 205, b: 185 }, sight: [gun(6, 2)], ladder: { t: 'bars', step: 10, w: 90, gap: 44, tick: 7, lab: 'both' }, spd: box({ x: -235 }), alt: box({ x: 235 }), hdg: { t: 'tape', at: 'top', lab: 3, w: 140 }, ex: ['rollLow'], panel: pane('#86ffe8', { split: 1 }), scope: pane('#86ffe8', { split: 1 }) },
  wraith: { ...HUDW, ref: 'doc', col: '#74ffb0', glass: { k: 'wide', w: 410, t: 220, b: 190 }, sight: [gun(8, 3)], fpm: 'cdm', ladder: { t: 'bars', step: 5, w: 96, gap: 46, tick: 7, lab: 'both' }, spd: dots({ x: -260, y: -30, needle: 1 }), alt: dots({ x: 260, y: -30, needle: 1 }), hdg: { t: 'tape', at: 'low', lab: 3, w: 150 }, blk: [{ at: 'left', f: ['M', 'G', 'GX', 'A'] }, { at: 'right', f: ['WPN', 'TGT', 'VS'] }], ex: ['rollLow'],
    panel: mfd('#3c4246', '#9fd8ff', { btn: 5, color: 1 }), scope: mfd('#3c4246', '#9fd8ff', { btn: 5, color: 1 }), note: 'Round dot gauges with needles for speed and altitude' },
  j20: { ...DRAGON },
  j20s: { ...DRAGON, ref: 'kin', blk: [{ at: 'left', f: ['M', 'A', 'G'] }, { at: 'right', f: ['WPN', 'TGT', 'CLK'] }], panel: pane('#7dffd8', { split: 2 }), scope: pane('#7dffd8', { split: 2 }) },
  kaan: { ...F35, ref: 'none', col: '#8affea', ladder: { t: 'hmd', step: 10, w: 80, hw: 190 }, spd: tape({ x: -235, line: 1 }), alt: tape({ x: 235, line: 1 }), hdg: { t: 'tape', at: 'top', lab: 2, w: 150 }, blk: [{ at: 'left', f: ['M', 'A', 'G'] }, { at: 'right', f: ['WPN', 'TGT'] }], ex: ['cross', 'rollTop'], panel: pane('#ff9d9d'), scope: pane('#ff9d9d') },
  amca: { ...F35, ref: 'none', col: '#9affc0', lw: 1.3, glass: { k: 'wide', w: 400, t: 210, b: 185 }, sight: [gun(7, 3)], fpm: 'fr', ladder: { t: 'bars', step: 10, w: 90, gap: 44, tick: 6, lab: 'left' }, spd: box({ x: -250, tail: 1 }), alt: box({ x: 250, tail: 1 }), blk: [{ at: 'left', f: ['M', 'A', 'G'] }, { at: 'right', f: ['WPN', 'TGT', 'VS'] }], ex: ['chev', 'rollTop'], panel: pane('#ffc48a'), scope: pane('#ffc48a') },
  pfx: { ...DRAGON, km: false, col: '#6dffb4', sight: [gun(8, 3), dot(1.4)], ladder: { t: 'bars', step: 5, w: 84, gap: 36, tick: 6, lab: 'right' }, spd: box({ x: -285 }), alt: box({ x: 285 }), blk: [{ at: 'left', f: ['M', 'A', 'G', 'GX'] }, { at: 'right', f: ['WPN', 'TGT', 'CLK'] }], ex: ['rollTop', 'vsi'], panel: pane('#7dffa0'), scope: pane('#7dffa0') },
};

// The style of an aircraft. A custom jet uses the HUD of the jet its cockpit came from; a variant with no entry uses its parent's.
export function hudStyle(ac) {
  const S = HUDS[ac.id] ?? HUDS[ac.variantOf] ?? HUDS[ac.design?.cockpit] ?? HUDS[ac.body] ?? (ac.era === 'jet' ? { ...HUDW, ref: 'none', panel: mfd(GREY, GRN, { btn: 5 }), scope: mfd(GREY, GRN, { btn: 5 }) } : HUDS.gale);
  return { metric: !!S.km, cyr: !!S.cyr, nation: ac.nation ?? nationOf(ac.id), ...S, sightCol: S.sightCol ?? S.col };
}
