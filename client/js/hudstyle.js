// Per-aircraft HUD styles (plain data). Every HUD shows the same essentials (boresight, flight path, speed,
// altitude, heading, G); the style decides how, the way the real cockpits differ:
//   reflector: WWII reflector gunsight (Revi, Mk II): an orange ring-and-bead on the glass, figures as gauges
//   gyro:      early-jet gyro gunsight (K-14, ASP-3): a ring of diamonds, horizon bar only, gauges
//   western:   NATO head-up display: tapes, dashed negative pitch bars, heading tape on top, knots and feet
//   eastern:   Soviet/Russian ILS: digital boxes instead of tapes, short pitch bars, heading at the bottom,
//              km/h and metres, Cyrillic labels
//   hmd:       helmet-mounted display (F-35): no combiner, sparse thin symbology floating in the view
// Unique attributes per type: a waterline symbol, Mach, a G-max memory, energy caret, combiner frame shape.
import { nationOf } from './livery.js?v=103';

const EAST = new Set(['ru', 'su', 'cn']), METRIC = new Set(['ru', 'su', 'cn', 'se', 'dew']);
const BASE = {
  reflector: { col: '#ff9a4d', ladder: 'none', speed: 'gauge', heading: 'none', reticle: 'reflector', frame: 'none' },
  gyro:      { col: '#ffb85c', ladder: 'horizon', speed: 'gauge', heading: 'top', reticle: 'gyro', frame: 'glass' },
  western:   { col: '#7dffb0', ladder: 'western', speed: 'tape', heading: 'top', reticle: 'fpm', frame: 'glass' },
  eastern:   { col: '#8dff7a', ladder: 'eastern', speed: 'box', heading: 'bottom', reticle: 'fpm', frame: 'glass' },
  hmd:       { col: '#5dffc4', ladder: 'hmd', speed: 'tape', heading: 'top', reticle: 'fpm', frame: 'none', thin: true },
};
// per-type touches on top of the family
const TYPE = {
  lance: { waterline: true, mach: true, frame: 'wide', note: 'F-16 wide-angle HUD' }, f16tr: { waterline: true, mach: true, frame: 'wide' }, f16pk: { waterline: true, mach: true, frame: 'wide' },
  f15: { mach: true, gmax: true }, f14: { mach: true, gmax: true, frame: 'tall' }, f18: { mach: true, gmax: true, col: '#7dffb0' }, f4e: { mach: true }, f4tr: { mach: true, frame: 'wide' },
  a10: { gmax: true, col: '#9dff6a' }, harrier: { col: '#9dffa0' }, tornado: { mach: true }, gr4: { mach: true, frame: 'wide' },
  rafale: { energy: true, mach: true, col: '#6dffcf', frame: 'wide' }, m2k: { energy: true, mach: true }, mf1: { mach: true }, mirage3: { mach: true }, mirage5: { mach: true }, m5pa: { mach: true },
  typhoon: { mach: true, gmax: true, frame: 'wide', col: '#6effb8' }, gripen: { mach: true, frame: 'wide', col: '#7dffd0' }, ja37: { mach: true, col: '#9dff9a' },
  su35: { mach: true, frame: 'wide' }, su57: { mach: true, frame: 'wide', col: '#7dffc8' }, su75: { mach: true, frame: 'wide' }, mig35: { mach: true, frame: 'wide' },
  mig31: { mach: true, frame: 'tall' }, mig25: { mach: true }, mig29: { mach: true }, borei: { mach: true }, su30: { mach: true, col: '#8dffb0' },
  j20: { mach: true, frame: 'wide', col: '#7dffd8' }, j20s: { mach: true, frame: 'wide', col: '#7dffd8' }, j35: { mach: true, frame: 'wide' }, j10: { mach: true }, j10pk: { mach: true }, f15ex: { mach: true, gmax: true, frame: 'wide', note: 'F-15EX wide-angle HUD' }, f14ir: { mach: true, gmax: true, frame: 'tall' }, f5ir: { mach: true }, f5fir: { mach: true }, j11b: { mach: true },
  thunder: { mach: true }, jf17b2: { mach: true }, jf17b3: { mach: true, frame: 'wide', col: '#6dffd4', note: 'holographic wide-angle HUD' }, jf17b: { mach: true },
  tejas: { mach: true, frame: 'wide' }, kaan: { mach: true, frame: 'wide' }, amca: { mach: true, frame: 'wide' }, pfx: { mach: true, frame: 'wide' }, wraith: { mach: true, gmax: true, frame: 'wide' },
};
const HMD = new Set(['f35', 'f35b']);
export function hudStyle(ac) {
  const n = ac.nation ?? nationOf(ac.id), gen = ac.gen;
  const fam = ac.era !== 'jet' ? 'reflector' : HMD.has(ac.id) ? 'hmd' : gen === 'g1' || gen === 'g2' ? 'gyro' : EAST.has(n) && n !== 'cn' ? 'eastern' : 'western';
  const S = { fam, ...BASE[fam], ...(TYPE[ac.id] ?? TYPE[ac.variantOf] ?? {}) };
  S.metric = METRIC.has(n) || (fam === 'eastern') || (n === 'cn');
  S.cyr = fam === 'eastern' || ((n === 'ru' || n === 'su') && fam !== 'western');
  return S;
}
