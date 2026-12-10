// Countermeasure programs per aircraft (plain data). One press of the countermeasures key runs the
// aircraft's program: `bursts` bursts, `interval` seconds apart, `salvo` flares per burst, fired from the
// dispensers in the direction `dir` ('down' belly, 'up' dorsal, 'side' fuselage sides), `eject` m/s out of
// the cartridge, fanned over `spread` degrees. `chaff`: chaff bundles mixed into the program (radar
// decoys). `burn`: flare burn time in seconds. Real programs differ by type: US teen-series fighters ripple
// pairs from the belly, Flanker/Fulcrum-style jets pop big dorsal fans, stealth jets eject sideways from
// small doors, European canard deltas fire short quick salvos.
const P = (dir, bursts, salvo, interval, eject = 30, spread = 35, chaff = 1, burn = 4) => ({ dir, bursts, salvo, interval, eject, spread, chaff, burn });

export const CM_PROGRAMS = {
  lance:   P('down', 4, 2, .30, 28, 30, 2),       // F-16: belly-mounted buckets beside the tail
  f15:     P('down', 6, 2, .15, 30, 25, 2),       // F-15: fast ripple of pairs
  f14:     P('down', 3, 2, .35, 30, 30, 2),
  f18:     P('down', 4, 2, .25, 30, 30, 2),
  thunder: P('down', 3, 2, .30, 26, 30, 1),
  m2k:     P('down', 3, 2, .30, 26, 30, 1),
  a10:     P('side', 4, 4, .25, 30, 60, 2),       // ALE-40 pods on the wingtips and gear pods
  su25:    P('up', 3, 4, .35, 32, 70, 2),         // dispensers on the tail-cone top
  harrier: P('down', 3, 2, .30, 26, 30, 1),
  mirage5: P('down', 2, 2, .35, 24, 25, 1),
  gripen:  P('down', 3, 2, .20, 26, 28, 1),
  rafale:  P('down', 3, 3, .20, 26, 40, 1),
  typhoon: P('side', 4, 2, .18, 28, 35, 1),       // dispensers in the wing-root fairings
  borei:   P('up', 2, 8, .60, 36, 110, 2, 4.5),   // Flanker style: big dorsal fans from the tail boom
  su30:    P('up', 2, 8, .55, 36, 110, 2, 4.5),
  mig29:   P('up', 3, 4, .40, 34, 80, 1),         // dorsal spine dispensers
  su35:    P('up', 2, 8, .50, 36, 110, 2, 4.5),
  j10:     P('down', 3, 2, .25, 28, 30, 1),
  su57:    P('side', 3, 6, .35, 32, 70, 2),
  j20:     P('side', 4, 3, .30, 30, 50, 2),
  wraith:  P('side', 6, 2, .12, 32, 30, 2),       // F-22: small side doors, quick ripple
  f35:     P('down', 4, 2, .20, 28, 25, 1),
  j35:     P('down', 4, 2, .20, 28, 25, 1),
};
const JET_DEFAULT = P('down', 4, 2, .25, 30, 30, 1);
export const cmProgram = ac => CM_PROGRAMS[ac.id] ?? CM_PROGRAMS[ac.variantOf] ?? (ac.era === 'jet' ? JET_DEFAULT : null);
// how long a program runs (the cooldown before the next one can start is at least this)
export const cmLength = pr => pr ? (pr.bursts - 1) * pr.interval : 0;
