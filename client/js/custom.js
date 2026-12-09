// Custom jets: an airframe mixed from parts of real jets you own. A design is plain data
// ({ id, name, body, wings, tail, canard, wingScale, wingShift, tailScale }), saved in the profile and
// carried in a player's seat so other clients can build the same jet. This module turns a design into an
// aircraft entry (stats, price, tier, weapons, countermeasures); models.js useCustomModel builds its shape.
import { AIRCRAFT, byId, genIdx, GENS } from './data.js?v=59';
import { ARMS } from './arsenal.js?v=59';
import { CM_PROGRAMS } from './cm.js?v=59';
import { nationOf } from './livery.js?v=59';

export const CUSTOM_MAX = 3;
export const isCustomId = id => /^cx_/.test(id ?? '');
// Real jets that can lend parts (props and other custom jets cannot).
export const donorJets = () => AIRCRAFT.filter(a => a.era === 'jet' && !a.custom);
export const newCustomId = () => 'cx_' + Math.random().toString(36).slice(2, 8);

// How much each donor shapes each stat: the body carries engines, structure and sensors; the wing
// sets turn and roll; the tail adds stability and pitch authority.
const MIX = {
  speed: [.6, .25, .15], accel: [.7, .2, .1], turn: [.2, .55, .25], roll: [.2, .6, .2], hp: [.7, .2, .1],
  gun: [1, 0, 0], lock: [1, 0, 0], radar: [1, 0, 0],
};

export function customAircraft(def) {
  const b = byId(def.body), w = byId(def.wings) ?? b, t = byId(def.tail) ?? b, k = def.canard && def.canard !== 'none' ? byId(def.canard) : null;
  const ws = def.wingScale ?? 1, ts = def.tailScale ?? 1;
  const stats = { ...b.stats };
  for (const [key, [pb, pw, pt]] of Object.entries(MIX)) stats[key] = b.stats[key] * pb + w.stats[key] * pw + t.stats[key] * pt;
  stats.turn *= Math.sqrt(ws) * (1 + .04 * (ts - 1)); // bigger wing turns harder, bigger tail adds pitch authority
  if (k || (def.canard == null && hasCanard(b))) stats.turn *= 1.03;
  stats.roll /= Math.sqrt(ws); stats.speed /= Math.pow(ws, .15);
  const donors = [b, w, t, ...(k ? [k] : [])];
  const gen = GENS[Math.max(...donors.map(a => genIdx(a.gen)))].id;
  const price = Math.round(donors.reduce((s, a) => s + a.price, 0) / donors.length * 1.15 / 100) * 100;
  return {
    id: def.id, custom: true, design: def, gen, era: 'jet', price, nation: nationOf(b.id), body: b.id,
    name: (def.name || 'Custom jet').slice(0, 24),
    inspired: `Custom build: ${b.name} body, ${w.name} wings, ${t.name} tail${k ? `, ${k.name} canards` : ''}.`,
    real: b.real, stats, paint: b.paint,
  };
}
// Canards come with the body unless the design picks other ones or 'none'.
const CANARD_JETS = new Set(['rafale', 'typhoon', 'gripen', 'su30', 'j20', 'j10']);
export const hasCanard = ac => CANARD_JETS.has(ac?.id);
export const canardDonors = () => donorJets().filter(hasCanard);

// Add or update the design's aircraft entry (and its weapons and countermeasure tables).
export function registerCustom(def) {
  const e = customAircraft(def), i = AIRCRAFT.findIndex(a => a.id === def.id);
  if (i >= 0) AIRCRAFT[i] = e; else AIRCRAFT.push(e);
  ARMS[def.id] = ARMS[def.body];
  if (CM_PROGRAMS[def.body]) CM_PROGRAMS[def.id] = CM_PROGRAMS[def.body];
  return e;
}

// Sanitise a design from the network or an old save.
export function cleanCustom(d) {
  if (!d || typeof d !== 'object' || !isCustomId(d.id)) return null;
  const ok = id => donorJets().some(a => a.id === id);
  if (!ok(d.body)) return null;
  const num = (v, lo, hi, dflt) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : dflt;
  return {
    id: String(d.id).slice(0, 12), name: String(d.name ?? 'Custom jet').slice(0, 24), body: d.body,
    wings: ok(d.wings) ? d.wings : d.body, tail: ok(d.tail) ? d.tail : d.body,
    canard: d.canard === 'none' ? 'none' : ok(d.canard) && hasCanard(byId(d.canard)) ? d.canard : null,
    wingScale: num(d.wingScale, .8, 1.25, 1), wingShift: num(d.wingShift, -1.5, 1.5, 0), tailScale: num(d.tailScale, .8, 1.25, 1),
  };
}
