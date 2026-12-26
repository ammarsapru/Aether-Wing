// Weapon catalogue and loadouts (plain data: no rendering, safe to share with a match server).
//
// A loadout is one weapon TYPE per station PAIR (left + right pylon), plus a pick: the real store flown for
// each type (arsenal.js). Pair counts and the stores each aircraft may carry come from its real carriage.
// Pair 0 is the light outer station on jets: it only takes light stores (IR missiles, rockets).
import { ARSENAL, armsOf, armsTier, storesOf } from './arsenal.js?v=115';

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

// Station pairs at the aircraft's current missile-stack (props: ordnance) tier, from its real carriage (arsenal.js).
export const pairsFor = (ac, parts) => armsOf(ac).pairs[Math.min(2, armsTier(ac, parts))] ?? 1;

// Can this aircraft carry weapon type w on pair k at its tier? (ok flag + the reason when not)
// 'none' leaves a pair empty (no stores, a little less drag)
export const EMPTY = 'none';
export function canCarry(ac, w, k, parts) {
  if (w === EMPTY) return { ok: true };
  const W = WEAPONS[w]; if (!W) return { ok: false, why: 'Unknown' };
  if (!storesOf(ac, w).length) return { ok: false, why: `Not used by the ${ac.name}` };
  if (!storesOf(ac, w, armsTier(ac, parts)).length) return { ok: false, why: 'Upgrade missile stack' };
  if (k === 0 && !W.light && ac.era === 'jet') return { ok: false, why: 'Heavy store: inner pylons only' };
  return { ok: true };
}
export function defaultLoad(ac, parts) {
  const n = pairsFor(ac, parts), out = [];
  const pref = k => ac.era !== 'jet' ? (k === 0 ? ['rkt', 'bomb'] : ['bomb', 'rkt']) : k === 0 ? ['ir', 'rkt'] : ['radar', 'lr', 'ir', 'gbu', 'bomb', 'agm', 'rkt'];
  for (let k = 0; k < n; k++) out.push(pref(k).find(w => canCarry(ac, w, k, parts).ok) ?? pref(k)[0]);
  return out;
}
// A saved loadout made valid for the current parts (pairs added or removed, stores the jet can't carry).
export function fixLoad(ac, parts, load) {
  const def = defaultLoad(ac, parts);
  return def.map((d, k) => load?.[k] && canCarry(ac, load[k], k, parts).ok ? load[k] : d);
}
// Which real store flies for each type (saved per aircraft): the player's choice if it is unlocked,
// else the newest unlocked one.
export function pickFor(ac, parts, pick) {
  const tier = armsTier(ac, parts), out = {};
  for (const w of WEAPON_IDS) {
    const list = storesOf(ac, w, tier);
    if (list.length) out[w] = list.includes(pick?.[w]) ? pick[w] : list[0];
  }
  return out;
}
export const storePer = (w, pick) => ARSENAL[pick?.[w]]?.per ?? WEAPONS[w]?.per ?? 0;
// Ammunition per weapon type for a loadout, plus the station (slot) list each type fires from, in order.
// Slots follow models.js: pair k = slots 2k (right, +x) and 2k+1 (left).
export function ammoFor(load, pick) {
  const ammo = {}, slots = {};
  load.forEach((w, k) => {
    if (w === EMPTY) return;
    ammo[w] = (ammo[w] || 0) + storePer(w, pick);
    (slots[w] ??= []).push(2 * k, 2 * k + 1);
  });
  return { ammo, slots };
}
// Bots: a sensible random loadout. role 'strike' favours ground attack.
export function botLoad(ac, parts, role = 'fighter') {
  const n = pairsFor(ac, parts), out = [];
  for (let k = 0; k < n; k++) {
    let pref;
    if (role === 'strike') pref = k === 0 ? ['ir', 'rkt'] : ['agm', 'gbu', 'bomb', 'rkt', 'radar'];
    else pref = k === 0 ? ['ir', 'rkt'] : Math.random() < .3 ? ['lr', 'radar', 'ir'] : ['radar', 'ir', 'rkt'];
    if (ac.era !== 'jet') pref = role === 'strike' ? ['bomb', 'rkt'] : ['rkt', 'bomb'];
    out.push(pref.find(w => canCarry(ac, w, k, parts).ok) ?? defaultLoad(ac, parts)[k]);
  }
  return out;
}
// Bots: a random unlocked store per type.
export function botPick(ac, parts) {
  const tier = armsTier(ac, parts), out = {};
  for (const w of WEAPON_IDS) { const l = storesOf(ac, w, tier); if (l.length) out[w] = l[Math.floor(Math.random() * Math.min(2, l.length))]; }
  return out;
}
