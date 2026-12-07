// Weapon catalogue and loadouts (plain data: no rendering, safe to share with a match server).
//
// A loadout is one weapon id per station PAIR (left + right pylon). Jets have 1 + missiles-part-tier pairs
// (up to 3, matching JET_CFG.pylonsAt), props 1 + ordnance-part-tier pairs. Pair 0 is the light outer
// station: it only takes light stores (IR missiles, rockets). Heavy pairs take anything the tier allows.
import { genIdx } from './data.js?v=35';

// per: stores carried per PAIR. gen: earliest tier (index into GENS) that can carry it.
// cls: AA missile family for battle.js (SR = IR, MR = radar, LR = long-range radar). ag: air-to-ground.
export const WEAPONS = {
  ir:    { id: 'ir', name: 'IR missile', short: 'IR', cls: 'SR', per: 2, gen: 2, light: true, jet: true,
           blurb: 'Heat-seeking, short range. Quick lock, very agile, decoyed by flares.' },
  radar: { id: 'radar', name: 'Radar missile', short: 'RDR', cls: 'MR', per: 2, gen: 3, jet: true,
           blurb: 'Medium range, radar guided. Long lock range, decoyed by chaff.' },
  lr:    { id: 'lr', name: 'Long-range missile', short: 'LRM', cls: 'LR', per: 2, gen: 3, jet: true,
           blurb: 'Very long range and heavy. Lofts high to reach far targets, lazy at close range.' },
  rkt:   { id: 'rkt', name: 'Rocket pods', short: 'RKT', ag: true, per: 6, gen: 0, light: true,
           blurb: 'Unguided rockets fired in pairs. Strafe ground units, or snap-shoot aircraft.' },
  bomb:  { id: 'bomb', name: 'Bombs', short: 'BOMB', ag: true, per: 2, gen: 0,
           blurb: 'Free-fall bombs. Aim with the impact marker (CCIP). Big blast, no lock needed.' },
  gbu:   { id: 'gbu', name: 'Guided bombs', short: 'GBU', ag: true, per: 2, gen: 4, jet: true, glock: true,
           blurb: 'Laser-guided glide bombs. Lock a ground target, release high and they steer in.' },
  agm:   { id: 'agm', name: 'Air-to-ground missiles', short: 'AGM', ag: true, per: 2, gen: 3, jet: true, glock: true,
           blurb: 'Fire-and-forget strike missiles. Lock a ground target from up to 7 km.' },
};
export const WEAPON_IDS = Object.keys(WEAPONS);

// Ground-attack weapon figures used by battle.js (AA missiles use battle.js MSL_BASE + missile parts).
export const AG = {
  rkt:  { dmg: 70, blast: 14, speed: 600, salvo: 2, life: 5 },
  bomb: { dmg: 260, blast: 55, life: 40 },
  gbu:  { dmg: 300, blast: 40, life: 45, glide: 34, range: 6000, cone: 30 },
  agm:  { dmg: 220, blast: 22, life: 22, thrust: 120, burn: 3, range: 7000, cone: 25, gLim: 120 },
};

export const pairsFor = (ac, parts) => 1 + (ac.era === 'jet' ? parts?.missiles ?? 0 : parts?.ordnance ?? 0);

// Can this aircraft carry weapon w on pair k? (ok flag + the reason when not)
export function canCarry(ac, w, k) {
  const W = WEAPONS[w]; if (!W) return { ok: false, why: 'Unknown' };
  if (W.jet && ac.era !== 'jet') return { ok: false, why: 'Jets only' };
  if (ac.era !== 'jet' && !W.ag) return { ok: false, why: 'Jets only' };
  if (genIdx(ac.gen) < W.gen) return { ok: false, why: 'Later tier' };
  if (k === 0 && !W.light) return { ok: false, why: 'Heavy store: inner pylons only' };
  return { ok: true };
}
export function defaultLoad(ac, parts) {
  const n = pairsFor(ac, parts), out = [];
  for (let k = 0; k < n; k++) out.push(ac.era !== 'jet' ? 'rkt' : k === 0 ? 'ir' : 'radar');
  return out.map((w, k) => canCarry(ac, w, k).ok ? w : 'rkt');
}
// A saved loadout made valid for the current parts (pairs added or removed, stores the jet can't carry).
export function fixLoad(ac, parts, load) {
  const def = defaultLoad(ac, parts);
  return def.map((d, k) => load?.[k] && canCarry(ac, load[k], k).ok ? load[k] : d);
}
// Ammunition per weapon id for a loadout, plus the station (slot) list each weapon fires from, in order.
// Slots follow models.js: pair k = slots 2k (right, +x) and 2k+1 (left).
export function ammoFor(load) {
  const ammo = {}, slots = {};
  load.forEach((w, k) => {
    ammo[w] = (ammo[w] || 0) + WEAPONS[w].per;
    (slots[w] ??= []).push(2 * k, 2 * k + 1);
  });
  return { ammo, slots };
}
// Bots: a sensible random loadout. role 'strike' favours ground attack.
export function botLoad(ac, parts, role = 'fighter') {
  const n = pairsFor(ac, parts), out = [];
  for (let k = 0; k < n; k++) {
    let pref;
    if (role === 'strike') pref = k === 0 ? ['ir', 'rkt'] : ['agm', 'gbu', 'bomb', 'rkt'];
    else pref = k === 0 ? ['ir'] : Math.random() < .3 ? ['lr', 'radar'] : ['radar', 'ir'];
    if (ac.era !== 'jet') pref = role === 'strike' ? ['bomb', 'rkt'] : ['rkt'];
    out.push(pref.find(w => canCarry(ac, w, k).ok) ?? 'rkt');
  }
  return out;
}
