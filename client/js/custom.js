// Custom jets: an airframe mixed from parts of real jets you own. A design is plain data
// ({ id, name, body, wings, tail, canard, wingScale, wingShift, tailScale }), saved in the profile and
// carried in a player's seat so other clients can build the same jet. This module turns a design into an
// aircraft entry (stats, price, tier, weapons, countermeasures); models.js useCustomModel builds its shape.
import { AIRCRAFT, byId, genIdx, GENS } from './data.js?v=115';
import { ARMS } from './arsenal.js?v=115';
import { CM_PROGRAMS } from './cm.js?v=115';
import { nationOf } from './livery.js?v=115';

export const CUSTOM_MAX = 3;
export const isCustomId = id => /^cx_/.test(id ?? '');
// Real jets that can lend parts (props and other custom jets cannot).
export const donorJets = () => AIRCRAFT.filter(a => a.era === 'jet' && !a.custom);
export const newCustomId = () => 'cx_' + Math.random().toString(36).slice(2, 8);

// The parts a design is made of, in the order the designer lists them. 'fuselage' (the old 'body') carries
// structure, gear, bays and the gun; every other part defaults to the fuselage's own.
export const PARTS = [
  { id: 'fuselage', name: 'Fuselage', note: 'Centre and rear body, gear, weapon bays, gun' },
  { id: 'nose', name: 'Nose and radar', note: 'Radome and forebody: radar range and lock time' },
  { id: 'cockpit', name: 'Cockpit', note: 'Canopy shape' },
  { id: 'intakes', name: 'Intakes', note: 'Air intakes and their trunks' },
  { id: 'engines', name: 'Engines', note: 'Number and size of engines, thrust vectoring: speed and acceleration' },
  { id: 'wings', name: 'Wings', note: 'Planform: turn and roll' },
  { id: 'tail', name: 'Tail', note: 'Fins and stabilisers: stability and pitch' },
];
// How much each donor part shapes each stat.
const MIX = {
  speed: { engines: .55, fuselage: .15, wings: .2, tail: .1 }, accel: { engines: .7, fuselage: .1, wings: .1, tail: .1 },
  turn: { wings: .5, tail: .25, fuselage: .15, engines: .1 }, roll: { wings: .6, tail: .2, fuselage: .2 },
  hp: { fuselage: .7, engines: .2, wings: .1 }, gun: { fuselage: 1 }, lock: { nose: 1 }, radar: { nose: 1 },
};
const partOf = (def, k) => byId(def[k]) ?? byId(def.fuselage);

export function customAircraft(def) {
  const b = byId(def.fuselage), k = def.canard && def.canard !== 'none' ? byId(def.canard) : null;
  const ws = def.wingScale ?? 1, ts = def.tailScale ?? 1;
  const stats = { ...b.stats };
  for (const [key, mix] of Object.entries(MIX)) stats[key] = Object.entries(mix).reduce((s, [part, f]) => s + partOf(def, part).stats[key] * f, 0);
  stats.turn *= Math.sqrt(ws) * (1 + .04 * (ts - 1)); // bigger wing turns harder, bigger tail adds pitch authority
  if (k || (def.canard == null && hasCanard(b))) stats.turn *= 1.03;
  stats.roll /= Math.sqrt(ws); stats.speed /= Math.pow(ws, .15);
  const donors = [...new Set(PARTS.map(p => partOf(def, p.id)).concat(k ? [k] : []))];
  const gen = GENS[Math.max(...donors.map(a => genIdx(a.gen)))].id;
  const price = Math.round(donors.reduce((s, a) => s + a.price, 0) / donors.length * 1.15 / 100) * 100;
  const used = PARTS.filter(p => def[p.id] && def[p.id] !== def.fuselage).map(p => `${byId(def[p.id]).name} ${p.name.toLowerCase()}`);
  return {
    id: def.id, custom: true, design: def, gen, era: 'jet', price, nation: nationOf(b.id), body: b.id,
    name: (def.name || 'Custom jet').slice(0, 24),
    inspired: `Custom build on a ${b.name} fuselage${used.length ? ' with ' + used.join(', ') : ''}${k ? `, ${k.name} canards` : ''}.`,
    real: b.real, stats, paint: b.paint,
  };
}
// Every store any jet can carry (lowest tier it opens at), for the custom jets' open hardpoints.
function allStores() {
  const w = {};
  for (const [id, a] of Object.entries(ARMS)) if (!isCustomId(id) && byId(id)?.era === 'jet') for (const [s, t] of Object.entries(a.w)) w[s] = Math.min(w[s] ?? 9, t);
  return w;
}
// Canards come with the body unless the design picks other ones or 'none'.
const CANARD_JETS = new Set(['rafale', 'typhoon', 'gripen', 'su30', 'j20', 'j10']);
export const hasCanard = ac => CANARD_JETS.has(ac?.id);
export const canardDonors = () => donorJets().filter(hasCanard);

// Add or update the design's aircraft entry (and its weapons and countermeasure tables).
export function registerCustom(def) {
  const e = customAircraft(def), i = AIRCRAFT.findIndex(a => a.id === def.id);
  if (i >= 0) AIRCRAFT[i] = e; else AIRCRAFT.push(e);
  ARMS[def.id] = { pairs: ARMS[def.fuselage]?.pairs ?? [3, 3, 3], w: allStores() }; // every missile and bomb
  if (CM_PROGRAMS[def.fuselage]) CM_PROGRAMS[def.id] = CM_PROGRAMS[def.fuselage];
  return e;
}

// Sanitise a design from the network or an old save (old designs named the fuselage 'body').
export function cleanCustom(d) {
  if (!d || typeof d !== 'object' || !isCustomId(d.id)) return null;
  const ok = id => donorJets().some(a => a.id === id);
  const fuselage = ok(d.fuselage) ? d.fuselage : ok(d.body) ? d.body : null;
  if (!fuselage) return null;
  const num = (v, lo, hi, dflt) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : dflt;
  const out = { id: String(d.id).slice(0, 12), name: String(d.name ?? 'Custom jet').slice(0, 24), fuselage };
  for (const p of PARTS) if (p.id !== 'fuselage') out[p.id] = ok(d[p.id]) ? d[p.id] : (p.id === 'nose' || p.id === 'cockpit' || p.id === 'intakes' || p.id === 'engines') && ok(d.body) ? d.body : fuselage;
  out.canard = d.canard === 'none' ? 'none' : ok(d.canard) && hasCanard(byId(d.canard)) ? d.canard : null;
  out.wingScale = num(d.wingScale, .8, 1.25, 1); out.wingShift = num(d.wingShift, -1.5, 1.5, 0); out.tailScale = num(d.tailScale, .8, 1.25, 1);
  out.body = fuselage; // (kept for older clients)
  return out;
}
