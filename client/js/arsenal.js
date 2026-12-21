// Real weapons, and which aircraft carries which (plain data: no rendering, safe for a match server).
//
// Each store belongs to a weapon TYPE (weapons.js: ir, radar, lr, rkt, bomb, gbu, agm) that the game logic
// flies. Air-to-air missiles override their family's base figures (battle.js MSL_BASE) with multipliers and
// flags; ground stores override weapons.js AG. Sizes (len, r) are real, in metres.
//
// AAM fields: range (× rMax/rEff), thrust, burn, gLim, gimbal, cone, lock (× lock time), dmg, fuse (×),
//   flareK / chaffK (how easily decoyed: 1 = baseline, lower = harder), notchK (radar: chance to lose a
//   beaming target low against the ground), seek 'ir' | 'radar' (an IR seeker on a medium-range body, R-27ET),
//   sarh (launcher must keep the lock), pulse, ramjet, loft, low (low smoke), aspect (rear-aspect only, deg).
// AG fields: dmg / blast (×), range (m, guided), guide: 'none' | 'laser' (keep the target marked) |
//   'gps' (fire and forget at the target's position at release: moving targets drive out of it) |
//   'iir' / 'tv' (fire and forget, tracks a moving target).
// look: render hints for the store model (geo-side, see storegeo.js).

const A = (o) => ({ cat: 'aam', ...o });
const G = (o) => ({ cat: 'ag', ...o });

export const ARSENAL = {
  // ---------- short-range IR (type ir) ----------
  aim9b:  A({ type: 'ir', name: 'AIM-9B Sidewinder', nat: 'US', len: 2.83, r: .064, look: { tail: 'roll', can: 1 }, range: .55, cone: .6, gimbal: .6, gLim: .5, lock: 1.35, flareK: 1.5, aspect: 40,
    note: 'The first Sidewinder: rear-aspect only, gentle turns, easily fooled.', counter: 'Turn hard toward it or pop flares: it cannot follow a tight break.' }),
  firestreak: A({ type: 'ir', name: 'Firestreak', nat: 'UK', len: 3.19, r: .112, look: { tail: 'big', can: 2 }, range: .6, cone: .6, gimbal: .6, gLim: .5, lock: 1.3, flareK: 1.4, aspect: 40,
    note: 'Britain\'s first heat-seeker: rear-aspect only.', counter: 'Break hard or flare.' }),
  redtop: A({ type: 'ir', name: 'Red Top', nat: 'UK', len: 3.32, r: .114, look: { tail: 'big', can: 2 }, range: .75, cone: .9, gimbal: .8, gLim: .7, lock: 1.15, flareK: 1.2,
    note: 'Faster, wider-looking successor to Firestreak; it can be fired from the side.', counter: 'Flares plus a break turn.' }),
  r3s:    A({ type: 'ir', name: 'R-3S (AA-2 Atoll)', nat: 'RU', len: 2.84, r: .064, look: { tail: 'roll', can: 1 }, range: .55, cone: .6, gimbal: .6, gLim: .5, lock: 1.35, flareK: 1.5, aspect: 40,
    note: 'Soviet copy of the early Sidewinder: rear-aspect only.', counter: 'Break hard or flare; it loses a turning target.' }),
  r60m:   A({ type: 'ir', name: 'R-60M (AA-8 Aphid)', nat: 'RU', len: 2.09, r: .06, look: { tail: 'small', can: 2 }, range: .75, cone: 1.3, gimbal: 1.1, gLim: 1.1, lock: .8, flareK: 1.0,
    note: 'Tiny, very agile dogfight missile with a small warhead.', counter: 'Flares plus a break turn; it runs out of energy fast.' }),
  aim9m:  A({ type: 'ir', name: 'AIM-9M Sidewinder', nat: 'US', len: 2.87, r: .064, look: { tail: 'roll', can: 1 },
    note: 'All-aspect IR. Reliable, decoyed by well-timed flares.', counter: 'Flares inside 3 s of impact plus a hard break turn.' }),
  aim9x:  A({ type: 'ir', name: 'AIM-9X Sidewinder', nat: 'US', len: 3.02, r: .064, look: { tail: 'small', can: 0 }, range: 1.15, cone: 1.8, gimbal: 1.4, gLim: 1.15, lock: 1.05, flareK: .32,
    note: 'Imaging IR, thrust vectoring, 90° off-boresight. Sees through most flares.', counter: 'Out-turn it early or drag it to the edge of its range; flares rarely work.' }),
  r73:    A({ type: 'ir', name: 'R-73 (AA-11 Archer)', nat: 'RU', len: 2.9, r: .085, look: { tail: 'big', can: 2 }, cone: 1.6, gimbal: 1.25, flareK: .75,
    note: 'High off-boresight IR with thrust vectoring.', counter: 'Flares plus a hard break turn.' }),
  r74m:   A({ type: 'ir', name: 'R-74M2', nat: 'RU', len: 2.9, r: .085, look: { tail: 'big', can: 2 }, range: 1.15, cone: 1.75, gimbal: 1.35, gLim: 1.1, flareK: .42, low: true,
    note: 'R-73 successor for the Su-57: better seeker, low-smoke motor.', counter: 'Out-turn it; flares only work at close range.' }),
  pl5e:   A({ type: 'ir', name: 'PL-5E II', nat: 'CN', len: 2.9, r: .064, look: { tail: 'roll', can: 1 }, range: .9, flareK: .85,
    note: 'All-aspect IR, older generation.', counter: 'Flares plus a break turn.' }),
  pl10:   A({ type: 'ir', name: 'PL-10', nat: 'CN', len: 3.0, r: .08, look: { tail: 'small', can: 0, strake: 1 }, range: 1.25, cone: 1.8, gimbal: 1.4, gLim: 1.15, flareK: .3, lock: 1.05,
    note: 'Imaging IR, 90° off-boresight, very agile.', counter: 'Energy and distance; flares rarely work.' }),
  magic2: A({ type: 'ir', name: 'Magic 2', nat: 'FR', len: 2.75, r: .079, look: { tail: 'big', can: 2 }, range: .85, lock: .85, flareK: .85,
    note: 'Quick-locking all-aspect IR dogfight missile.', counter: 'Flares plus a break turn.' }),
  mica_ir: A({ type: 'ir', name: 'MICA IR', nat: 'FR', len: 3.1, r: .08, look: { tail: 'small', can: 0, strake: 1 }, range: 1.6, cone: 1.4, gimbal: 1.3, flareK: .4, burn: 1.3,
    note: 'Imaging IR with the range of a radar missile, thrust vectoring.', counter: 'Beyond 2 km turn cold and run; flares rarely work.' }),
  iris_t: A({ type: 'ir', name: 'IRIS-T', nat: 'EU', len: 2.94, r: .064, look: { tail: 'small', can: 2 }, range: 1.2, cone: 1.8, gimbal: 1.45, gLim: 1.2, flareK: .28,
    note: 'Imaging IR, thrust vectoring, can even shoot down missiles.', counter: 'Distance and energy; flares rarely work.' }),
  asraam: A({ type: 'ir', name: 'ASRAAM', nat: 'UK', len: 2.9, r: .083, look: { tail: 'small', can: 0 }, range: 1.45, thrust: 1.25, cone: 1.5, gimbal: 1.3, flareK: .35, low: true,
    note: 'Fast imaging IR with a large motor: the longest-reaching dogfight missile.', counter: 'Turn cold early and run; flares rarely work.' }),

  // ---------- medium-range radar (type radar) ----------
  r530:   A({ type: 'radar', name: 'Matra R.530', nat: 'FR', len: 3.28, r: .13, look: { mid: 'big', tail: 'big' }, range: .7, gLim: .6, cone: .7, lock: 1.3, chaffK: 1.4, sarh: true,
    note: 'Early French radar missile: the launcher must keep the target locked.', counter: 'Beam it and drop chaff; break the launcher\'s lock.' }),
  skyflash: A({ type: 'radar', name: 'Skyflash', nat: 'UK', len: 3.68, r: .1, look: { mid: 'big', tail: 'big' }, sarh: true, range: 1.0, chaffK: .85, notchK: 1.1,
    note: 'British Sparrow development with a better seeker; the launcher must keep its lock.', counter: 'Break the shooter\'s lock, chaff, or notch it low.' }),
  astra:  A({ type: 'radar', name: 'Astra Mk1', nat: 'IN', len: 3.57, r: .089, look: { mid: 'clip', tail: 'clip' }, range: 1.1, chaffK: .75, notchK: .95,
    note: 'Indian active-radar missile, fire and forget.', counter: 'Chaff and a notch when it goes active; or outrun it.' }),
  aim7m:  A({ type: 'radar', name: 'AIM-7M Sparrow', nat: 'US', len: 3.66, r: .1, look: { mid: 'big', tail: 'big' }, sarh: true, range: 1.05, chaffK: .8, notchK: 1.2,
    note: 'Semi-active: your radar must keep the lock until impact.', counter: 'Break the shooter\'s lock, chaff, or turn 90° to its path (notch) low over the ground.' }),
  aim120c: A({ type: 'radar', name: 'AIM-120C AMRAAM', nat: 'US', len: 3.66, r: .089, look: { mid: 'clip', tail: 'clip' }, range: 1.15, chaffK: .75, notchK: .9,
    note: 'Active radar, fire and forget.', counter: 'Chaff and a notch (beam it) when it goes active; or outrun it.' }),
  aim120d: A({ type: 'radar', name: 'AIM-120D AMRAAM', nat: 'US', len: 3.66, r: .089, look: { mid: 'clip', tail: 'clip' }, range: 1.5, burn: 1.25, loft: true, chaffK: .5, notchK: .6, gLim: 1.05,
    note: 'Longer-range AMRAAM with a lofted path and a better seeker.', counter: 'Turn cold and run at range; up close a late notch and chaff.' }),
  r27r:   A({ type: 'radar', name: 'R-27R (AA-10 Alamo)', nat: 'RU', len: 4.08, r: .115, look: { mid: 'butterfly', tail: 'big', can: 2 }, sarh: true, range: 1.0, chaffK: .85, notchK: 1.25,
    note: 'Semi-active radar: the launcher must keep its lock.', counter: 'Break the lock, chaff, or notch low.' }),
  r27er:  A({ type: 'radar', name: 'R-27ER', nat: 'RU', len: 4.78, r: .13, look: { mid: 'butterfly', tail: 'big', can: 2 }, sarh: true, range: 1.45, burn: 1.5, chaffK: .8, notchK: 1.15, dmg: 1.1,
    note: 'Extended-range semi-active: big motor, long reach.', counter: 'Break the lock or notch; chaff helps.' }),
  r27et:  A({ type: 'radar', name: 'R-27ET', nat: 'RU', len: 4.5, r: .13, look: { mid: 'butterfly', tail: 'big', can: 2, nose: 'dome' }, seek: 'ir', range: 1.3, burn: 1.5, flareK: .7, lock: .9,
    note: 'Long-range IR: no radar warning, chaff does nothing.', counter: 'Flares and a hard turn; watch for its smoke.' }),
  r77:    A({ type: 'radar', name: 'R-77 (AA-12 Adder)', nat: 'RU', len: 3.6, r: .1, look: { mid: 'clip', tail: 'grid' }, range: 1.05, gLim: 1.1, chaffK: .8, notchK: .95,
    note: 'Active radar with lattice tail fins: agile at the end game.', counter: 'Chaff and a notch when it goes active.' }),
  r77m:   A({ type: 'radar', name: 'R-77M', nat: 'RU', len: 3.7, r: .1, look: { mid: 'clip', tail: 'grid' }, range: 1.6, pulse: true, loft: true, chaffK: .5, notchK: .6, gLim: 1.1,
    note: 'Dual-pulse R-77 for the Su-57: long reach, fast at the end.', counter: 'Turn cold at range; up close a late notch and chaff.' }),
  sd10:   A({ type: 'radar', name: 'SD-10A', nat: 'CN', len: 3.85, r: .1, look: { mid: 'clip', tail: 'clip' }, range: 1.0, chaffK: .85, notchK: 1.0,
    note: 'Export PL-12: active radar.', counter: 'Chaff and a notch.' }),
  pl12:   A({ type: 'radar', name: 'PL-12', nat: 'CN', len: 3.85, r: .1, look: { mid: 'clip', tail: 'clip' }, range: 1.1, chaffK: .8, notchK: .9,
    note: 'Active radar, fire and forget.', counter: 'Chaff and a notch.' }),
  pl15:   A({ type: 'radar', name: 'PL-15', nat: 'CN', len: 4.0, r: .105, look: { mid: 'none', tail: 'clip' }, range: 1.8, pulse: true, loft: true, chaffK: .45, notchK: .55, dmg: 1.1,
    note: 'Dual-pulse, AESA seeker, very long reach.', counter: 'Turn cold and run early; late notch and chaff up close.' }),
  pl15e:  A({ type: 'radar', name: 'PL-15E', nat: 'CN', len: 4.0, r: .105, look: { mid: 'none', tail: 'clip' }, range: 1.4, pulse: true, loft: true, chaffK: .55, notchK: .65,
    note: 'Export PL-15 with a shorter motor.', counter: 'Turn cold early; notch and chaff up close.' }),
  mica_em: A({ type: 'radar', name: 'MICA EM', nat: 'FR', len: 3.1, r: .08, look: { mid: 'none', tail: 'small', strake: 1 }, range: .95, gLim: 1.2, lock: .85, chaffK: .75, notchK: .9,
    note: 'Light active-radar missile, very agile, quick to lock.', counter: 'Chaff and a notch.' }),
  super530d: A({ type: 'radar', name: 'Super 530D', nat: 'FR', len: 3.8, r: .13, look: { mid: 'big', tail: 'big' }, sarh: true, range: 1.15, thrust: 1.15, chaffK: .8, notchK: 1.1,
    note: 'Fast semi-active missile, good against high climbing targets.', counter: 'Break the lock, chaff, notch low.' }),
  meteor: A({ type: 'radar', name: 'Meteor', nat: 'EU', len: 3.65, r: .089, look: { mid: 'none', tail: 'clip', intake: 1 }, ramjet: true, range: 2.0, chaffK: .45, notchK: .55, dmg: 1.05,
    note: 'Ramjet: keeps its speed the whole way, the largest no-escape zone of any missile.', counter: 'Very hard: notch late and chaff, or never let it launch.' }),

  // ---------- long-range radar (type lr) ----------
  r40:    A({ type: 'lr', name: 'R-40RD (AA-6 Acrid)', nat: 'RU', len: 6.22, r: .155, look: { mid: 'big', tail: 'big' }, range: .85, gLim: .55, cone: .7, lock: 1.2, chaffK: 1.3, sarh: true,
    note: 'Huge radar missile built to kill bombers: long reach, but the Foxbat must keep the lock and it cannot turn hard.', counter: 'Turn hard across its path and drop chaff; it bleeds speed in a turn.' }),
  r40t:   A({ type: 'lr', name: 'R-40TD', nat: 'RU', len: 6.22, r: .155, look: { mid: 'big', tail: 'big' }, seek: 'ir', range: .75, gLim: .55, cone: .7, lock: 1.1, flareK: 1.2,
    note: 'Heat-seeking R-40: fire and forget, but only from behind a hot engine.', counter: 'Flares and a break turn.' }),
  aim54c: A({ type: 'lr', name: 'AIM-54C Phoenix', nat: 'US', len: 3.96, r: .19, look: { mid: 'none', tail: 'big', big: 1 }, range: 1.0, chaffK: .8, notchK: 1.0, dmg: 1.15,
    note: 'Huge long-range missile; lofts high, sluggish against fighters up close.', counter: 'Turn hard when it dives in; chaff and notch.' }),
  r37m:   A({ type: 'lr', name: 'R-37M (AA-13 Axehead)', nat: 'RU', len: 4.2, r: .19, look: { mid: 'none', tail: 'grid', big: 1 }, range: 1.25, chaffK: .6, notchK: .75, dmg: 1.1,
    note: 'Very long-range hypersonic missile for big targets.', counter: 'Hard turn as it dives in, chaff and notch.' }),

  // ---------- rockets (type rkt) ----------
  hydra:  G({ type: 'rkt', name: 'Hydra 70 (LAU-61)', nat: 'US', len: 2.0, r: .21, note: '70 mm rockets fired in pairs.' }),
  zuni:   G({ type: 'rkt', name: 'Zuni 127 mm (LAU-10)', nat: 'US', len: 2.5, r: .23, per: 4, dmg: 1.5, blast: 1.3, note: 'Heavy 127 mm rockets: fewer, bigger hits.' }),
  s8:     G({ type: 'rkt', name: 'S-8 (B-8M1 pod)', nat: 'RU', len: 2.75, r: .26, per: 8, dmg: .9, note: '80 mm rockets, large pods.' }),
  sneb:   G({ type: 'rkt', name: 'SNEB 68 mm', nat: 'FR', len: 2.0, r: .2, note: '68 mm rockets.' }),
  m70:    G({ type: 'rkt', name: 'M70 135 mm', nat: 'SE', len: 2.4, r: .22, per: 4, dmg: 1.4, blast: 1.2, note: 'Bofors 135 mm rockets.' }),
  r4m:    G({ type: 'rkt', name: 'R4M Orkan', nat: 'DE', len: .81, r: .055, rail: 1, per: 12, dmg: .7, note: 'Racks of 55 mm folding-fin rockets fired in a salvo: built to break up bomber formations.' }),
  wgr21:  G({ type: 'rkt', name: 'WGr. 21 mortar', nat: 'DE', len: 1.3, r: .11, rail: 1, dmg: 1.3, blast: 1.3, note: 'Under-wing tube-launched 21 cm rocket mortar: slow, but a huge blast.' }),
  s5:     G({ type: 'rkt', name: 'S-5 (UB-16 pod)', nat: 'RU', len: 1.9, r: .2, per: 8, dmg: .7, note: '57 mm rockets from a 16-tube pod.' }),
  rs82:   G({ type: 'rkt', name: 'RS-82', nat: 'RU', len: .86, r: .041, rail: 1, dmg: .7, note: 'WWII 82 mm rail rockets.' }),
  hvar:   G({ type: 'rkt', name: 'HVAR 5-inch', nat: 'US', len: 1.73, r: .065, rail: 1, note: 'WWII 5-inch rockets on zero-length rails.' }),
  rp3:    G({ type: 'rkt', name: 'RP-3 60 lb', nat: 'UK', len: 1.8, r: .075, rail: 1, dmg: 1.2, note: 'WWII rockets with 60 lb warheads.' }),
  type3:  G({ type: 'rkt', name: 'Type 3 No.6 rockets', nat: 'JP', len: 1.4, r: .065, rail: 1, dmg: .8, note: 'Japanese air-to-ground rockets.' }),

  // ---------- free-fall bombs (type bomb) ----------
  mk82:   G({ type: 'bomb', name: 'Mk 82 (500 lb)', nat: 'US', len: 2.2, r: .137, note: 'General-purpose 500 lb bomb. Aim with CCIP.' }),
  mk84:   G({ type: 'bomb', name: 'Mk 84 (2000 lb)', nat: 'US', len: 3.28, r: .229, dmg: 1.6, blast: 1.55, note: 'Heavy 2000 lb bomb: huge blast.' }),
  fab500: G({ type: 'bomb', name: 'FAB-500 M-62', nat: 'RU', len: 2.47, r: .2, look: { fab: 1 }, dmg: 1.35, blast: 1.3, note: '500 kg general-purpose bomb.' }),
  ofab250: G({ type: 'bomb', name: 'OFAB-250-270', nat: 'RU', len: 1.96, r: .16, look: { fab: 1 }, dmg: .85, per: 4, note: '250 kg fragmentation bombs, four per pair.' }),
  gb250:  G({ type: 'bomb', name: 'Type 250-3', nat: 'CN', len: 2.1, r: .15, dmg: .9, note: '250 kg low-drag bomb.' }),
  sc250:  G({ type: 'bomb', name: 'SC 250', nat: 'DE', len: 1.64, r: .18, look: { ww2: 1 }, note: 'WWII 250 kg general-purpose bomb.' }),
  fab100: G({ type: 'bomb', name: 'FAB-100', nat: 'RU', len: 1.0, r: .14, look: { ww2: 1 }, dmg: .7, note: 'WWII 100 kg bomb.' }),
  anm64:  G({ type: 'bomb', name: 'AN-M64 (500 lb)', nat: 'US', len: 1.5, r: .18, look: { ww2: 1 }, note: 'WWII 500 lb general-purpose bomb.' }),
  gp500:  G({ type: 'bomb', name: '500 lb MC bomb', nat: 'UK', len: 1.5, r: .17, look: { ww2: 1 }, note: 'WWII medium-capacity 500 lb bomb.' }),
  type98: G({ type: 'bomb', name: 'Type 98 No.25', nat: 'JP', len: 1.8, r: .15, look: { ww2: 1 }, dmg: .9, note: 'Japanese 250 kg bomb.' }),

  // ---------- guided bombs (type gbu) ----------
  gbu12:  G({ type: 'gbu', name: 'GBU-12 Paveway II', nat: 'US', guide: 'laser', len: 3.27, r: .137, look: { kit: 'laser' }, note: 'Laser-guided 500 lb bomb: keep the target locked until it hits.' }),
  gbu31:  G({ type: 'gbu', name: 'GBU-31 JDAM', nat: 'US', guide: 'gps', len: 3.88, r: .229, look: { kit: 'jdam' }, dmg: 1.6, blast: 1.5, range: 7000, note: 'GPS 2000 lb bomb: fire and forget on a fixed target.' }),
  gbu32:  G({ type: 'gbu', name: 'GBU-32 JDAM', nat: 'US', guide: 'gps', len: 3.0, r: .178, look: { kit: 'jdam' }, dmg: 1.2, blast: 1.2, range: 7000, note: 'GPS 1000 lb bomb for internal bays: fire and forget.' }),
  gbu39:  G({ type: 'gbu', name: 'GBU-39 SDB', nat: 'US', guide: 'gps', len: 1.8, r: .095, look: { kit: 'sdb' }, per: 4, dmg: .7, blast: .6, range: 9000, note: 'Small Diameter Bomb: four per station, glides far, fire and forget.' }),
  kab500l: G({ type: 'gbu', name: 'KAB-500L', nat: 'RU', guide: 'laser', len: 3.05, r: .175, look: { kit: 'laser', fab: 1 }, dmg: 1.2, note: 'Laser-guided 500 kg bomb: keep the target locked.' }),
  kab500s: G({ type: 'gbu', name: 'KAB-500S', nat: 'RU', guide: 'gps', len: 3.0, r: .175, look: { kit: 'jdam', fab: 1 }, dmg: 1.2, blast: 1.2, range: 7000, note: 'GLONASS-guided 500 kg bomb: fire and forget.' }),
  lt2:    G({ type: 'gbu', name: 'LT-2', nat: 'CN', guide: 'laser', len: 3.4, r: .16, look: { kit: 'laser' }, dmg: 1.1, note: 'Laser-guided 500 kg bomb: keep the target locked.' }),
  ls6:    G({ type: 'gbu', name: 'LS-6', nat: 'CN', guide: 'gps', len: 3.2, r: .16, look: { kit: 'sdb' }, range: 9000, note: 'Satellite-guided glide bomb with pop-out wings: fire and forget.' }),
  paveway4: G({ type: 'gbu', name: 'Paveway IV', nat: 'UK', guide: 'laser', len: 3.1, r: .14, look: { kit: 'laser' }, dmg: 1.05, note: 'Dual-mode 500 lb bomb: keep the target lasered for moving targets.' }),
  aasm:   G({ type: 'gbu', name: 'AASM Hammer', nat: 'FR', guide: 'iir', len: 3.1, r: .137, look: { kit: 'jdam' }, range: 9000, note: 'Rocket-boosted guided bomb with an IR seeker: fire and forget, hits movers.' }),

  // ---------- air-to-ground missiles (type agm) ----------
  agm65:  G({ type: 'agm', name: 'AGM-65D Maverick', nat: 'US', guide: 'iir', len: 2.49, r: .15, look: { tail: 'big', nose: 'dome' }, note: 'IR-imaging missile: fire and forget, then lock the next target.' }),
  rb75:   G({ type: 'agm', name: 'Rb 75 (Maverick)', nat: 'SE', guide: 'tv', len: 2.49, r: .15, look: { tail: 'big', nose: 'dome' }, note: 'TV-guided Maverick: fire and forget.' }),
  brimstone: G({ type: 'agm', name: 'Brimstone', nat: 'UK', guide: 'iir', len: 1.8, r: .089, look: { tail: 'small', nose: 'dome' }, per: 3, dmg: .8, range: 8000, note: 'Small radar/laser missile, three per launcher: fire and forget.' }),
  kh38mt: G({ type: 'agm', name: 'Kh-38MT', nat: 'RU', guide: 'iir', len: 4.2, r: .155, look: { tail: 'big', mid: 'clip', nose: 'dome' }, dmg: 1.3, range: 9000, note: 'IR-guided missile for the Su-57 bay: fire and forget.' }),
  kh29t:  G({ type: 'agm', name: 'Kh-29T', nat: 'RU', guide: 'tv', len: 3.9, r: .2, look: { tail: 'big', can: 2, nose: 'dome' }, dmg: 1.5, blast: 1.3, note: 'Heavy TV-guided missile: fire and forget.' }),
  cm400:  G({ type: 'agm', name: 'CM-400AKG', nat: 'CN', guide: 'iir', len: 4.9, r: .2, look: { tail: 'big' }, dmg: 1.4, range: 9500, note: 'Very fast strike missile: fire and forget.' }),
};

// Which stores each aircraft really carries, and the missile-stack tier (0 Mk I … 2 Mk III) that unlocks each.
// pairs: station pairs per tier (a pair = left + right). Every jet carries its real number of stations from
// the start (the F-15C its 8 missiles); the missile-stack upgrades unlock better stores, not more pylons.
export const ARMS = {
  // props: ordnance-part tier
  kestrel: { pairs: [2, 2, 2], w: { hvar: 0, anm64: 0 } },
  gale:    { pairs: [2, 2, 2], w: { rp3: 0, gp500: 0 } },
  p400:    { pairs: [2, 2, 2], w: { hvar: 0, anm64: 0 } },
  bf109:   { pairs: [1, 2, 2], w: { sc250: 0, wgr21: 1 } },
  fw190:   { pairs: [1, 2, 2], w: { wgr21: 0, sc250: 0 } },
  yak3:    { pairs: [1, 1, 1], w: { rs82: 0, fab100: 0 } },
  reisen:  { pairs: [2, 2, 2], w: { type3: 0, type98: 0 } },
  // jets: missile-stack tier
  mig21:   { pairs: [1, 2, 2], w: { r3s: 0, r60m: 2, s8: 0, ofab250: 0, fab500: 1 } },
  mig21b:  { pairs: [2, 3, 3], w: { r60m: 0, r73: 1, r77: 2, s8: 0, ofab250: 0, fab500: 0, kab500l: 2 } },
  f104:    { pairs: [2, 3, 3], w: { aim9b: 0, aim9m: 2, aim7m: 1, hydra: 0, mk82: 0, mk84: 1 } },
  mirage3: { pairs: [2, 3, 3], w: { aim9b: 0, magic2: 1, r530: 0, super530d: 2, sneb: 0, mk82: 0 } },
  mf1:     { pairs: [2, 3, 3], w: { magic2: 0, r530: 0, super530d: 1, sneb: 0, mk82: 0, gbu12: 2 } },
  f5e:     { pairs: [2, 3, 3], w: { aim9b: 0, aim9m: 1, hydra: 0, mk82: 0, agm65: 2 } },
  ja37:    { pairs: [2, 3, 3], w: { aim9m: 0, skyflash: 1, m70: 0, mk82: 0, rb75: 2 } },
  tornado: { pairs: [3, 4, 4], w: { aim9m: 0, skyflash: 2, gp500: 0, mk82: 0, gbu12: 1, paveway4: 2, brimstone: 2 } },
  jaguar:  { pairs: [2, 3, 3], w: { aim9m: 0, sneb: 0, gp500: 0, mk82: 0, gbu12: 1, paveway4: 2 } },
  j8:      { pairs: [2, 3, 3], w: { pl5e: 0, sd10: 1, pl12: 2, gb250: 0, lt2: 2 } },
  f4e:     { pairs: [3, 4, 4], w: { aim9b: 0, aim7m: 0, aim9m: 1, mk82: 0, mk84: 1, gbu12: 2, agm65: 2 } },
  mig23:   { pairs: [2, 3, 3], w: { r60m: 0, r27r: 1, r73: 2, s8: 0, ofab250: 0, fab500: 1 } },
  mig25:   { pairs: [2, 2, 2], w: { r40: 0, r60m: 1, r40t: 1, fab500: 2 } },
  me262:   { pairs: [2, 2, 2], w: { r4m: 0, sc250: 0 } },
  mig15:   { pairs: [1, 2, 2], w: { s5: 0, ofab250: 0 } },
  mig17:   { pairs: [2, 2, 2], w: { s5: 0, ofab250: 0, fab500: 1 } },
  meteor:  { pairs: [2, 2, 2], w: { rp3: 0, gp500: 0 } },
  hunter:  { pairs: [2, 2, 2], w: { rp3: 0, sneb: 1, gp500: 0 } },
  mystere: { pairs: [2, 2, 2], w: { sneb: 0, mk82: 1 } },
  f100:    { pairs: [2, 3, 3], w: { aim9b: 0, hydra: 0, mk82: 0, mk84: 1, agm65: 2 } },
  su7:     { pairs: [2, 3, 3], w: { r3s: 0, s5: 0, ofab250: 0, fab500: 1, s8: 2 } },
  lightning: { pairs: [1, 1, 1], w: { firestreak: 0, redtop: 1, sneb: 0 } },
  draken:  { pairs: [2, 3, 3], w: { aim9b: 0, r530: 1, m70: 0, mk82: 0 } },
  f86:     { pairs: [2, 2, 2], w: { hvar: 0, anm64: 0, mk82: 1 } },
  lance:   { pairs: [3, 3, 3], w: { aim9m: 0, aim9x: 1, aim120c: 0, aim120d: 2, hydra: 0, mk82: 0, mk84: 1, gbu12: 0, gbu31: 1, gbu39: 2, agm65: 1 } },
  thunder: { pairs: [3, 3, 3], w: { pl5e: 0, pl10: 2, sd10: 1, pl15e: 2, mk82: 0, gb250: 0, lt2: 1, cm400: 2 } },
  borei:   { pairs: [4, 5, 5], w: { r73: 0, r27r: 0, r27er: 1, r27et: 1, r77: 2, s8: 0, fab500: 0, ofab250: 0 } },
  rafale:  { pairs: [4, 4, 4], w: { magic2: 0, mica_ir: 1, mica_em: 0, meteor: 2, mk82: 0, gbu12: 0, aasm: 1 } },
  f35:     { pairs: [3, 3, 3], w: { aim9x: 0, aim120c: 0, aim120d: 1, gbu12: 0, gbu31: 0, gbu39: 1 } },
  j35:     { pairs: [3, 3, 3], w: { pl10: 0, pl12: 0, pl15: 1, ls6: 1 } },
  wraith:  { pairs: [4, 4, 4], w: { aim9m: 0, aim9x: 1, aim120c: 0, aim120d: 2, gbu32: 1, gbu39: 2 } },
  f15:     { pairs: [4, 4, 4], w: { aim9m: 0, aim9x: 1, aim7m: 0, aim120c: 1, aim120d: 2, mk82: 0, mk84: 1, gbu12: 0, gbu31: 1, gbu39: 2, agm65: 2 } }, // bomb racks as on the Strike Eagle line
  mig29:   { pairs: [3, 3, 3], w: { r73: 0, r27r: 0, r77: 2, s8: 0, fab500: 0, ofab250: 0, kh29t: 2 } },
  typhoon: { pairs: [4, 5, 5], w: { asraam: 0, iris_t: 1, aim120c: 0, meteor: 2, paveway4: 0, brimstone: 1 } },
  f14:     { pairs: [4, 4, 4], w: { aim9m: 0, aim7m: 0, aim54c: 1, mk82: 1, mk84: 2, gbu12: 2 } },
  j20:     { pairs: [3, 4, 4], w: { pl10: 0, pl12: 0, pl15: 1, ls6: 2 } },
  a10:     { pairs: [5, 5, 5], w: { aim9m: 0, hydra: 0, mk82: 0, mk84: 1, gbu12: 0, gbu31: 2, agm65: 1 } },
  su25:    { pairs: [5, 5, 5], w: { r73: 0, s8: 0, ofab250: 0, fab500: 0, kab500l: 1, kh29t: 1, kh38mt: 2 } },
  harrier: { pairs: [3, 3, 3], w: { aim9m: 0, sneb: 0, mk82: 0, gbu12: 1, agm65: 2 } },
  mirage5: { pairs: [3, 3, 3], w: { magic2: 0, aim9m: 1, sneb: 0, mk82: 0, gbu12: 2 } },
  m2k:     { pairs: [3, 3, 3], w: { magic2: 0, mica_ir: 2, super530d: 0, mica_em: 1, sneb: 0, mk82: 0, gbu12: 1 } },
  f18:     { pairs: [4, 5, 5], w: { aim9m: 0, aim9x: 2, aim7m: 0, aim120c: 1, zuni: 0, mk82: 0, mk84: 1, gbu12: 0, gbu31: 1, agm65: 1 } },
  gripen:  { pairs: [3, 3, 3], w: { iris_t: 0, aim120c: 0, meteor: 2, m70: 0, mk82: 0, gbu12: 0, rb75: 1 } },
  su30:    { pairs: [4, 5, 5], w: { r73: 0, r27r: 0, r27er: 0, r77: 1, r77m: 2, s8: 0, fab500: 0, kab500l: 1, kh29t: 1, kh38mt: 2 } },
  j10:     { pairs: [3, 4, 4], w: { pl5e: 0, pl10: 1, pl12: 0, pl15: 2, mk82: 0, lt2: 1, ls6: 2 } },
  f15ex:   { pairs: [5, 5, 5], w: { aim9x: 0, aim120c: 1, aim120d: 1, mk84: 1, gbu31: 1, gbu39: 2, agm65: 2 } }, // twelve AAMs on the new wing stations
  f14ir:   { pairs: [4, 4, 4], w: { aim9b: 0, aim9m: 1, aim7m: 0, aim54c: 1, mk82: 1, mk84: 2 } }, // Phoenix, Sparrow and Sidewinder (US-era stock and local copies)
  f5ir:    { pairs: [2, 3, 3], w: { aim9b: 0, aim9m: 1, hydra: 0, mk82: 0, mk84: 2 } },
  f5fir:   { pairs: [2, 3, 3], w: { aim9b: 0, aim9m: 1, hydra: 0, mk82: 0 } },
  j10pk:   { pairs: [3, 4, 4], w: { pl10: 1, pl15e: 2, sd10: 0, mk82: 0, lt2: 1, gb250: 0 } }, // PAF: export PL-15E
  su35:    { pairs: [5, 6, 6], w: { r73: 0, r74m: 1, r27er: 0, r77: 1, r77m: 2, fab500: 0, kab500l: 1, kh29t: 1, kh38mt: 2 } },
  kaan:    { pairs: [3, 3, 3], w: { iris_t: 0, aim120c: 0, meteor: 1, mk82: 0, gbu12: 1, gbu31: 2 } },
  su75:    { pairs: [3, 3, 3], w: { r73: 0, r77: 0, r74m: 1, r77m: 2, kab500s: 1, kh38mt: 2 } },
  tejas:   { pairs: [3, 4, 4], w: { r73: 0, astra: 1, s8: 0, fab500: 0, kab500l: 1 } },
  amca:    { pairs: [3, 3, 3], w: { r73: 0, astra: 0, meteor: 1, kab500l: 1 } },
  pfx:     { pairs: [3, 3, 3], w: { pl10: 0, sd10: 0, pl15e: 1, lt2: 1, cm400: 2 } },
  su57:    { pairs: [3, 4, 4], w: { r74m: 0, r77: 0, r77m: 1, r37m: 2, kab500s: 1, kh38mt: 1 } },
  // variants
  mig27:   { pairs: [2, 3, 3], w: { r60m: 0, s8: 0, ofab250: 0, fab500: 0, kh29t: 1, kab500l: 2 } },
  mig31:   { pairs: [3, 4, 4], w: { r40: 0, r60m: 0, r73: 1, r77: 1, r37m: 2 } },
  mig35:   { pairs: [4, 4, 4], w: { r73: 0, r27r: 0, r77: 1, r77m: 2, s8: 0, fab500: 0, kab500s: 1, kh29t: 1, kh38mt: 2 } },
  fw190d:  { pairs: [1, 2, 2], w: { wgr21: 0, sc250: 0 } },
  zero52:  { pairs: [2, 2, 2], w: { type3: 0, type98: 0 } },
  f86pk:   { pairs: [2, 2, 2], w: { aim9b: 0, hvar: 0, anm64: 0, mk82: 1 } },
  mig15cn: { pairs: [1, 2, 2], w: { s5: 0, ofab250: 0 } },
  f7pg:    { pairs: [2, 2, 2], w: { pl5e: 0, magic2: 1, s8: 0, mk82: 0, gb250: 0 } },
  j7g:     { pairs: [2, 2, 2], w: { pl5e: 0, pl10: 2, s8: 0, gb250: 0, lt2: 2 } },
  f4tr:    { pairs: [3, 4, 4], w: { aim9m: 0, aim7m: 0, aim120c: 1, mk82: 0, mk84: 0, gbu12: 1, gbu31: 2, agm65: 1 } },
  m5pa:    { pairs: [3, 3, 3], w: { magic2: 0, aim9m: 1, sneb: 0, mk82: 0, gbu12: 1, aasm: 2 } },
  nf5:     { pairs: [2, 2, 2], w: { aim9b: 0, aim9m: 1, hydra: 0, mk82: 0 } },
  gr4:     { pairs: [3, 4, 4], w: { asraam: 0, aim9m: 0, gp500: 0, paveway4: 1, brimstone: 1, gbu12: 0 } },
  f16tr:   { pairs: [3, 3, 3], w: { aim9m: 0, aim9x: 1, aim120c: 0, hydra: 0, mk82: 0, mk84: 1, gbu12: 0, gbu31: 1, agm65: 1 } },
  f16pk:   { pairs: [3, 3, 3], w: { aim9m: 0, aim120c: 0, mk82: 0, mk84: 1, gbu12: 0, gbu31: 1, agm65: 1 } },
  j11b:    { pairs: [4, 5, 5], w: { pl10: 0, pl12: 0, pl15: 2, r73: 0, s8: 0, gb250: 0, lt2: 1 } },
  jf17b2:  { pairs: [3, 3, 3], w: { pl5e: 0, pl10: 1, sd10: 0, pl15e: 2, mk82: 0, gb250: 0, lt2: 0, cm400: 1 } },
  jf17b3:  { pairs: [3, 3, 3], w: { pl10: 0, pl15e: 0, sd10: 0, mk82: 0, gb250: 0, lt2: 0, cm400: 1 } },
  jf17b:   { pairs: [3, 3, 3], w: { pl5e: 0, pl10: 1, sd10: 0, pl15e: 2, mk82: 0, gb250: 0, lt2: 1, cm400: 2 } },
  f35b:    { pairs: [2, 3, 3], w: { asraam: 0, aim120c: 0, aim120d: 1, paveway4: 0, gbu12: 0, gbu39: 1 } },
  j20s:    { pairs: [3, 4, 4], w: { pl10: 0, pl12: 0, pl15: 0, ls6: 1 } },
};

export const NATIONS = { DE: 'Germany', TR: 'Turkey', IN: 'India', US: 'United States', RU: 'Russia', CN: 'China', FR: 'France', UK: 'United Kingdom', EU: 'European', SE: 'Sweden', JP: 'Japan' };

// The weapons an aircraft can fit at its current tier, by type (newest unlock first).
export function armsTier(ac, parts) { return parts?.[ac.era === 'jet' ? 'missiles' : 'ordnance'] ?? 0; }
export function armsOf(ac) { return ARMS[ac.id] ?? ARMS[ac.variantOf] ?? { pairs: [1, 2, 3], w: {} }; }
export function storesOf(ac, type, tier = 9) {
  return Object.entries(armsOf(ac).w).filter(([id, t]) => ARSENAL[id]?.type === type && t <= tier).sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
