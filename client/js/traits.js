// Per-type character (plain data, shared by the flight model and the effects): the engine an aircraft
// flies on, which sets the look of its exhaust, and the handling traits real pilots talk about.
// Variants inherit from their parent (variantOf) unless they have their own entry.
//
//  engine:  tint / core colour of the plume, len (plume length x), knots (shock-diamond strength x),
//           smoke (dry-thrust smoke trail 0..1: the J79, RD-33 and early turbojets were famously smoky),
//           noAB (no afterburner: the "boost" is a war-emergency rating, a short, hot, unlit plume)
//  handling: tvc (thrust vectoring: post-stall nose pointing, roll authority when slow),
//            delta (tailless delta: high instantaneous turn, bleeds energy faster),
//            fbw (relaxed-stability fly-by-wire: quicker pitch and roll onset), heavy (big jet: slower onset),
//            swing (variable sweep: more lift slow, less drag fast), vtol (lift fan / swivelling nozzles: hover mode)
//            cobra (can fly Pugachev's cobra with assist off; every tvc jet can too)
export const ENGINES = {
  turbojet: { tint: [1, .5, .22], core: [.9, .85, .7], len: .8, knots: .5, smoke: .55, noAB: true },   // Nene, Avon, Jumo: no burner
  early: { tint: [1, .46, .2], core: [.95, .85, .7], len: 1.1, knots: .9, smoke: .45 },                 // early afterburning turbojets
  j79: { tint: [1, .45, .18], core: [.95, .85, .7], len: 1.15, knots: .9, smoke: .85 },                 // F-4, F-104: black smoke at mil power
  r25: { tint: [1, .4, .2], core: [.9, .8, .75], len: 1.3, knots: 1.2, smoke: .35 },                     // MiG-21 family: long red-orange burner
  r29: { tint: [1, .48, .2], core: [.9, .85, .8], len: 1.2, knots: 1.1, smoke: .5 },                     // MiG-23/27
  r15: { tint: [1, .52, .22], core: [.9, .88, .85], len: 1.4, knots: 1.3, smoke: .2 },                   // MiG-25/31: huge burners
  atar: { tint: [1, .58, .22], core: [.85, .85, .8], len: 1.05, knots: 1, smoke: .3 },                   // Mirage III/5/F1
  m53: { tint: [1, .6, .25], core: [.8, .85, .95], len: 1, knots: 1.1, smoke: .1 },                      // Mirage 2000
  m88: { tint: [1, .62, .28], core: [.8, .88, 1], len: .95, knots: 1.2, smoke: 0 },                      // Rafale
  f100: { tint: [1, .5, .34], core: [.7, .8, 1], len: 1, knots: 1.1, smoke: .05 },                       // F-15, F-16: orange-pink
  f110: { tint: [1, .52, .36], core: [.72, .8, 1], len: 1.05, knots: 1.15, smoke: .05 },                 // F-14B, F-16 Block 50, KAAN
  f404: { tint: [1, .55, .3], core: [.75, .82, 1], len: .95, knots: 1.05, smoke: .05 },                  // F/A-18, Gripen, Tejas
  f119: { tint: [.85, .5, .72], core: [.75, .8, 1.15], len: .85, knots: 1.6, smoke: 0 },                 // F-22, F-35: violet-blue, crisp diamonds
  ej200: { tint: [.95, .6, .45], core: [.8, .9, 1.2], len: .95, knots: 1.3, smoke: 0 },                  // Typhoon
  rb199: { tint: [1, .5, .26], core: [.85, .85, .9], len: .9, knots: .9, smoke: .15 },                   // Tornado
  rm8: { tint: [1, .55, .24], core: [.85, .85, .85], len: 1.1, knots: 1, smoke: .2 },                    // Viggen
  adour: { tint: [1, .48, .22], core: [.9, .85, .8], len: .75, knots: .7, smoke: .3 },                   // Jaguar
  al31: { tint: [1.05, .62, .22], core: [.9, .9, .85], len: 1.25, knots: 1.4, smoke: .05 },             // Su-27/30, J-11, J-10: long yellow-orange
  al41: { tint: [1, .6, .26], core: [.85, .9, 1], len: 1.2, knots: 1.5, smoke: 0 },                      // Su-35, Su-57, Su-75
  ws10: { tint: [1.05, .64, .26], core: [.88, .9, .95], len: 1.2, knots: 1.4, smoke: .05 },             // J-20, J-35
  rd33: { tint: [1, .5, .2], core: [.9, .88, .85], len: 1.05, knots: 1, smoke: .7 },                     // MiG-29/35: the smoke trail
  tf30: { tint: [1, .5, .24], core: [.9, .85, .8], len: 1.2, knots: 1.1, smoke: .5 },                    // F-14A: the TF30's long burner and smoky trail
  rd93: { tint: [1, .5, .2], core: [.9, .88, .85], len: 1.05, knots: 1, smoke: 1, heavySmoke: true },   // JF-17 (RD-93): the Thunder's long dark smoke trail
  wp: { tint: [1, .5, .22], core: [.9, .85, .8], len: 1.15, knots: 1, smoke: .4 },                      // Chinese WP-series (J-8)
  dry: { tint: [1, .5, .25], core: [.85, .85, .8], len: .6, knots: .3, smoke: .15, noAB: true },        // A-10, Su-25, Harrier
  future: { tint: [.9, .55, .6], core: [.78, .85, 1.15], len: .9, knots: 1.5, smoke: 0 },               // AMCA, PFX
};
export const TRAITS = {
  f86: { eng: 'turbojet' }, mig15: { eng: 'turbojet' }, meteor: { eng: 'turbojet' }, me262: { eng: 'turbojet' }, hunter: { eng: 'turbojet' }, mystere: { eng: 'turbojet' },
  mig17: { eng: 'early' }, f100: { eng: 'early' }, su7: { eng: 'early', heavy: true }, lightning: { eng: 'early' }, draken: { eng: 'early', delta: true },
  mig21: { eng: 'r25', delta: true }, mig21b: { eng: 'r25', delta: true }, j8: { eng: 'wp', delta: true, heavy: true },
  f104: { eng: 'j79' }, f4e: { eng: 'j79', heavy: true }, f4tr: { eng: 'j79', heavy: true, fbw: true },
  mirage3: { eng: 'atar', delta: true }, mirage5: { eng: 'atar', delta: true }, mf1: { eng: 'atar' }, f5e: { eng: 'early' }, ja37: { eng: 'rm8', delta: true },
  mig23: { eng: 'r29', swing: true }, mig25: { eng: 'r15', heavy: true }, tornado: { eng: 'rb199', swing: true }, jaguar: { eng: 'adour' },
  a10: { eng: 'dry', heavy: true }, su25: { eng: 'dry', heavy: true }, harrier: { eng: 'dry', vtol: true },
  lance: { eng: 'f100', fbw: true }, f16tr: { eng: 'f110', fbw: true }, f16pk: { eng: 'f100', fbw: true },
  tejas: { eng: 'f404', delta: true, fbw: true }, thunder: { eng: 'rd93', fbw: true },
  borei: { eng: 'al31', fbw: true, cobra: true }, su30: { eng: 'al31', tvc: true, heavy: true }, j11b: { eng: 'ws10', fbw: true, cobra: true },
  rafale: { eng: 'm88', delta: true, fbw: true }, m2k: { eng: 'm53', delta: true, fbw: true }, typhoon: { eng: 'ej200', delta: true, fbw: true }, gripen: { eng: 'f404', delta: true, fbw: true },
  j10: { eng: 'al31', delta: true, fbw: true }, j10pk: { eng: 'al31', delta: true, fbw: true }, f15ex: { eng: 'f110', heavy: true, fbw: true }, f14ir: { eng: 'tf30', swing: true, heavy: true }, f5ir: { eng: 'early' }, f5fir: { eng: 'early' }, f15: { eng: 'f100', heavy: true }, f14: { eng: 'f110', swing: true, heavy: true }, f18: { eng: 'f404', fbw: true },
  mig29: { eng: 'rd33', cobra: true }, mig35: { eng: 'rd33', tvc: true, fbw: true },
  f35: { eng: 'f119', fbw: true }, f35b: { eng: 'f119', fbw: true, vtol: true }, wraith: { eng: 'f119', tvc: true, fbw: true }, j20: { eng: 'ws10', fbw: true }, j35: { eng: 'ws10', fbw: true },
  su35: { eng: 'al41', tvc: true, fbw: true }, su57: { eng: 'al41', tvc: true, fbw: true }, su75: { eng: 'al41', fbw: true },
  kaan: { eng: 'f110', fbw: true }, amca: { eng: 'future', fbw: true }, pfx: { eng: 'future', fbw: true },
};
export const traitsOf = ac => (ac && (TRAITS[ac.id] ?? TRAITS[ac.variantOf])) ?? (ac?.era === 'jet' ? { eng: 'f100' } : {});
export const engineOf = ac => ENGINES[traitsOf(ac).eng] ?? null;
