// Air-show liveries: one real display or special scheme per aircraft type, researched from airshow
// photos and operators' pages (sources in research/airshow-liveries.json). Each one is a layered paint
// job (paint.js): a base colour plus every band, stripe, panel, pinstripe and camouflage patch placed on
// the part of the airframe where the real jet carries it, drawn in order (later layers on top).
//   base / belly: overall colour and (optional) counter-shaded underside; trim: fin tip caps and spinner
//   accent: markings colour; radome: nose cone colour; marks: fin flash, emblem, numbers and their ink
// Coordinates (see paint.js): t 0 tail .. 1 nose; fuselage u 0 belly .. 1 spine, v -1 starboard .. 1 port;
// wing / stab u root .. tip, v leading .. trailing edge; fin u root .. tip, v leading .. trailing edge.

// ---- helpers ----
// ellipse (disc) on two coordinates a, b centred at (a0, b0) with radii ra, rb: one band
const ell = (a, b, a0, b0, ra, rb) => {
  const ka = 1 / (ra * ra), kb = 1 / (rb * rb), sq = { t: 'tt', u: 'uu', v: 'vv', s: 'ss' };
  return [`${ka}${sq[a]}${-2 * a0 * ka >= 0 ? '+' : ''}${-2 * a0 * ka}${a}+${kb}${sq[b]}${-2 * b0 * kb >= 0 ? '+' : ''}${-2 * b0 * kb}${b}`, -1e9, 1 - a0 * a0 * ka - b0 * b0 * kb];
};
// a band either side of a line: expr in [c - w/2, c + w/2]
const line = (expr, c, w) => [expr, c - w / 2, c + w / 2];
// stacked stripes along one band: cols listed from lo upward, each width w (the band starts at lo)
const stack = (base, cols, expr, lo, w) => cols.map((c, i) => ({ ...base, c, w: [...(base.w ?? []), [expr, lo + i * w, lo + (i + 1) * w]] }));
const TOP = .5; // fuselage height splitting upper from lower surfaces

// ---- colours ----
const C = {
  metal: 0xc6cacd, metalD: 0xaeb3b7, white: 0xf3f3f0, black: 0x141516, antiGlare: 0x1b1d1f,
  usRed: 0xc8102e, usBlue: 0x1f3a93, insYellow: 0xf2c200, rafRed: 0xc8102e, rafBlue: 0x1d3f9a,
  frBlue: 0x0055a4, frRed: 0xef4135, ruBlue: 0x1c3f94, ruRed: 0xd52b1e, cnRed: 0xde2910,
  baBlue: 0x0e2a63, baGold: 0xffb21a, tbRed: 0xc8102e, tbBlue: 0x1a2f8a,
  od: 0x4f5233, neutralGrey: 0x8a8e8c, darkGreen: 0x3d4a32, oceanGrey: 0x5f6668, medSeaGrey: 0x9aa1a3, sky: 0xc3ccad,
  darkSeaGrey: 0x4d5559, rlm74: 0x4a5056, rlm75: 0x6b7075, rlm76: 0xaabbc6, rlm81: 0x5a5638, rlm82: 0x46573a, rlm70: 0x2a3127,
  tigerOrange: 0xe8962a, tigerBlack: 0x15130f,
};
const L = (c, on, o = {}) => ({ c, on, ...o });

export const AIRSHOW = {
  // ---------------- piston fighters ----------------
  kestrel: { name: 'P-51D \'Quick Silver\' (airshow warbird)', base: 0xc9ccd0, belly: null, trim: C.usRed, accent: 0x1a1a1a,
    marks: { modex: '', code: '', ink: 0x1a1a1a },
    layers: [
      L(C.usRed, 'spinner'),
      L(C.usRed, 'fus', { t: [.885, 1] }),                                            // red nose bowl
      L(C.white, 'fus', { t: [.872, .885] }), L(C.usRed, 'fus', { t: [.862, .872] }),   // white and red rings behind it
      L(C.antiGlare, 'fus', { t: [.66, .872], u: [.78, 1.1], w: [['v', -.42, .42]] }), // anti-glare panel to the windscreen
      L(C.usRed, 'fin', { u: [.82, 1.2] }), L(C.usRed, 'fin', { v: [.62, 1.2], u: [.0, 1.2] }), // fin cap and rudder
      L(C.white, 'fin', { v: [.58, .62], u: [.0, .82] }),
      L(C.usRed, 'stab', { u: [.88, 1.2] }), L(C.usRed, 'wing', { u: [.96, 1.2] }),   // stab and wing tips
      L(0xf2c200, 'tip'),
    ] },
  gale: { name: 'Spitfire IX MH434 (222 Sqn ZD-B, OFMC airshow scheme)', base: C.darkGreen, belly: null, trim: C.sky, accent: C.sky,
    marks: { modex: '', code: 'ZD-B', serial: 'MH434', ink: C.sky },
    layers: [
      L(C.oceanGrey, 'fus wing stab fin', { side: 'top', k: 'blotch', p: [.32, .5] }),  // Dark Green / Ocean Grey disruptive scheme
      L(C.oceanGrey, 'fus fin', { k: 'blotch', p: [.32, .5] }),
      L(C.medSeaGrey, 'wing stab', { side: 'bottom' }), L(C.medSeaGrey, 'fus', { u: [-.1, .36] }),
      L(C.sky, 'fus', { t: [.165, .225] }),                                             // Sky band ahead of the tail
      L(C.sky, 'spinner'),
      L(0xf2c200, 'wing', { side: 'top', v: [-.2, .05], u: [.5, .93] }),                // yellow leading-edge ID strips
      L(0xf2c200, 'tip'),
    ] },
  p400: { name: 'P-39 Airacobra \'Brooklyn Bum\' (N139RL, Lewis Air Legends)', base: C.od, belly: null, trim: C.usRed, accent: 0xffffff,
    marks: { modex: '', code: '', ink: 0xf3f3f0 },
    layers: [
      L(C.neutralGrey, 'wing stab', { side: 'bottom' }), L(C.neutralGrey, 'fus', { w: [['u-.15t', -.2, .27]] }), // Neutral Grey belly, wavy-free demarcation
      L(0x3c3f28, 'fus wing stab fin', { side: 'top', k: 'blotch', p: [.6, .62], a: .35 }), // faded OD patches
      L(C.usRed, 'spinner'), L(C.usRed, 'fus', { t: [.93, .955] }),                    // red nose ring
      L(C.antiGlare, 'fus', { t: [.62, .93], u: [.8, 1.1], w: [['v', -.35, .35]] }),
      L(0xf2c200, 'tip'),
    ] },
  reisen: { name: 'CAF \'Tora! Tora! Tora!\' Pearl Harbor Zero', base: 0xb8b596, belly: null, trim: 0xb8b596, accent: C.usRed,
    marks: { modex: '', code: 'AI-101', ink: 0x1a1a1a },
    layers: [
      L(0x1a1b1c, 'fus', { t: [.84, 1] }),                                              // black-blue engine cowling
      L(0x9a9a7c, 'spinner'),
      L(0xc8102e, 'fin', { u: [.2, .34] }), L(0xffffff, 'fin', { u: [.34, .37] }),       // flight leader's tail band
      L(0x1d3f9a, 'fus', { t: [.27, .3] }),                                             // blue fuselage band (Akagi)
      L(0xe8c000, 'wing', { side: 'top', v: [-.2, .05], u: [.0, .3] }),                  // inner leading-edge ID strip
      L(0xc8102e, 'tip'),
    ] },
  bf109: { name: 'Bf 109G-4 \'Red 7\' (D-FWME, Messerschmitt Stiftung)', base: C.rlm76, belly: null, trim: C.rlm70, accent: C.usRed,
    marks: { modex: '', code: '7', ink: 0xc8102e },
    layers: [
      L(C.rlm74, 'wing stab', { side: 'top' }), L(C.rlm75, 'wing stab', { side: 'top', k: 'splinter', p: [.45, .5, 3] }), // 74/75 splinter on top
      L(C.rlm74, 'fus', { u: [.78, 1.1] }), L(C.rlm75, 'fus', { u: [.78, 1.1], k: 'splinter', p: [.5, .5, 7] }),      // spine
      L(C.rlm75, 'fus fin', { u: [.32, .78], k: 'mottle', p: [1.8, .6] }), L(C.rlm74, 'fus fin', { u: [.45, .78], k: 'mottle', p: [2.2, .66] }), // mottled sides
      L(0xf2c200, 'fus', { t: [.82, 1], u: [-.1, .4] }),                                // yellow under the cowl
      L(0xf2f2f2, 'fus', { t: [.2, .24] }),                                             // white theatre band
      L(C.rlm70, 'spinner'), L(0xf2f2f2, 'spinner', { w: [['t+2.2u', 2.1, 2.24, .5]] }), // black-green spinner, white spiral
      L(0xf2c200, 'wing', { side: 'bottom', u: [.8, 1.2] }),                            // yellow lower wing tips
    ] },
  fw190: { name: 'Flug Werk Fw 190A-8/N \'White 11\'', base: C.rlm76, belly: null, trim: C.rlm70, accent: 0xffffff,
    marks: { modex: '', code: '11', ink: 0xf2f2f2 },
    layers: [
      L(C.rlm74, 'wing stab', { side: 'top' }), L(C.rlm75, 'wing stab', { side: 'top', k: 'splinter', p: [.42, .5, 5] }),
      L(C.rlm74, 'fus', { u: [.8, 1.1] }), L(C.rlm75, 'fus', { u: [.8, 1.1], k: 'splinter', p: [.45, .5, 2] }),
      L(C.rlm75, 'fus fin', { u: [.35, .8], k: 'mottle', p: [1.6, .62] }), L(C.rlm74, 'fus fin', { u: [.5, .8], k: 'mottle', p: [2.4, .68] }),
      L(0xf2c200, 'fus', { t: [.8, .93], u: [-.1, .35] }),                             // yellow panel under the cowl
      L(C.rlm70, 'fus', { t: [.93, 1] }),                                               // dark cowl ring
      L(C.rlm70, 'spinner'), L(0xf2f2f2, 'spinner', { w: [['t+2.2u', 2.1, 2.26, .5]] }),
      L(0xc8102e, 'fus', { t: [.16, .21] }), L(0xf2f2f2, 'fus', { t: [.21, .225] }),     // red/white defence-of-the-Reich band
    ] },
  yak3: { name: 'Yak-3U Normandie-Niemen scheme (F-AZZK)', base: 0x7a858c, belly: null, trim: C.frBlue, accent: C.frRed,
    marks: { modex: '', ink: 0xffffff },
    layers: [
      L(0x4a555c, 'fus wing stab fin', { side: 'top', k: 'blotch', p: [.4, .52] }),     // AMT-11 / AMT-12 two-grey disruptive
      L(0x4a555c, 'fus fin', { u: [.45, 1.2], k: 'blotch', p: [.4, .52] }),
      L(0xa3b6c4, 'wing stab', { side: 'bottom' }), L(0xa3b6c4, 'fus', { u: [-.1, .36] }),
      L(C.frBlue, 'spinner'), L(0xffffff, 'spinner', { t: [.965, .985] }), L(C.frRed, 'spinner', { t: [.985, 1.1] }), // tricolour spinner
      L(C.frBlue, 'fus', { t: [.925, .935] }), L(0xffffff, 'fus', { t: [.915, .925] }), L(C.frRed, 'fus', { t: [.905, .915] }), // tricolour nose ring
      L(0xffffff, 'fus', { t: [.48, .7], u: [.44, .48] }),                              // white lightning flash along the side
    ] },
  f4u: { name: 'Red Bull Flying Bulls F4U-4 Corsair', base: 0x17284a, belly: null, trim: 0x17284a, accent: 0xffffff,
    marks: { modex: '', ink: 0xffffff },
    layers: [
      L(0xffffff, 'fus', { t: [.8, .815], u: [.0, 1.2] }),                              // white cowl-flap line
      L(0xf2c200, 'tip'),
    ] },
  // ---------------- early jets ----------------
  me262: { name: 'Me 262 Project replica \'White 1\'', base: C.rlm76, belly: null, trim: C.rlm76, accent: 0xffffff,
    marks: { modex: '1', ink: 0xffffff },
    layers: [
      L(C.rlm81, 'wing stab', { side: 'top' }), L(C.rlm82, 'wing stab', { side: 'top', k: 'splinter', p: [.4, .5, 4] }),
      L(C.rlm81, 'fus', { u: [.72, 1.1] }), L(C.rlm82, 'fus', { u: [.72, 1.1], k: 'blotch', p: [.5, .5] }),
      L(C.rlm82, 'fus fin eng', { u: [.25, .72], k: 'mottle', p: [1.6, .63] }), L(C.rlm81, 'fus fin eng', { u: [.4, .72], k: 'mottle', p: [2.2, .7] }),
      L(C.rlm81, 'eng', { side: 'top', k: 'mottle', p: [1.6, .55] }),
    ] },
  f86: { name: 'USAFE \'Skyblazers\' F-86F (53-1201 tribute)', base: C.metal, belly: null, trim: C.usBlue, accent: C.usRed,
    marks: { modex: 'FU-201', ink: 0x1a1a1a, fin: 'none' },
    layers: [
      L(C.usRed, 'fus', { t: [.975, 1] }), L(0xffffff, 'fus', { t: [.955, .975] }), L(C.usBlue, 'fus', { t: [.935, .955] }), // tricolour intake lip bands
      L(C.antiGlare, 'fus', { t: [.72, .93], u: [.75, 1.1], w: [['v', -.4, .4]] }),
      L(C.usBlue, 'fin', { u: [.45, .9] }), L(0xffffff, 'fin', { u: [.55, .8], k: 'spots', p: [2.2, .22] }), // blue band with white stars
      L(C.usRed, 'fin', { u: [.42, .45] }), L(C.usRed, 'fin', { u: [.9, .93] }),
      L(C.usBlue, 'fin', { u: [.93, 1.2] }),
      L(C.usRed, 'wing', { u: [.9, 1.2] }), L(0xffffff, 'wing', { u: [.86, .9] }), L(C.usBlue, 'wing', { u: [.82, .86] }), // tip bands
    ] },
  mig15: { name: 'Norwegian AF Historical Sqn MiG-15 in USAF \'TC-616\' evaluation scheme (LN-MIG)', base: C.metal, belly: null, trim: C.metal, accent: 0x1a1a1a,
    marks: { emblem: 'nat_us', fin: 'none', modex: 'TC-616', code: '', serial: '2057', ink: 0x1a1a1a },
    layers: [
      L(C.metalD, 'wing stab', { k: 'splinter', p: [.8, .35, 2], a: .5 }),              // panel-to-panel natural-metal tone
      L(C.metalD, 'fus', { k: 'splinter', p: [.9, .3, 6], a: .4 }),
      L(0x1a1a1a, 'fin', { u: [.35, .5], v: [.15, .75] }),                              // black tail number panel
    ] },
  mig17: { name: 'Randy Ball MiG-17F (FighterJets Inc) airshow jet', base: C.metal, belly: null, trim: C.usRed, accent: 0xffffff,
    marks: { modex: '', code: '', ink: 0xc8102e },
    layers: [
      L(C.usRed, 'fus', { t: [.965, 1] }), L(0xffffff, 'fus', { t: [.955, .965] }),     // red intake ring
      L(C.usRed, 'fin', { u: [.88, 1.2] }), L(C.usRed, 'wing', { u: [.95, 1.2] }),
      L(C.metalD, 'wing stab fus', { k: 'splinter', p: [.8, .3, 4], a: .45 }),
    ] },
  meteor: { name: 'RAAF Heritage Fleet Meteor F.8 A77-851 (77 Sqn Korea)', base: C.metal, belly: null, trim: C.metal, accent: 0x1d3f9a,
    marks: { modex: 'A77-851', ink: 0x1a1a1a },
    layers: [
      L(C.antiGlare, 'fus', { t: [.74, .96], u: [.72, 1.1], w: [['v', -.45, .45]] }),
      L(C.metalD, 'wing stab fus eng', { k: 'splinter', p: [.7, .3, 9], a: .45 }),
      L(0xd4d6d8, 'eng', { t: [.0, 1] }),
    ] },
  hunter: { name: 'Black Arrows (111 Sqn) Hunter F.6', base: 0x0b0b0b, belly: null, trim: 0x0b0b0b, accent: C.rafRed, radome: 0x0b0b0b,
    marks: { fin: 'none', modex: '', code: '', serial: 'XG194', ink: 0xf2f2f2 },
    layers: [
      L(0xf2f2f2, 'fus', { w: [ell('t', 'u', .93, .52, .022, .2)] }),                 // white nose disc for the 111 Sqn badge
      L(0xe8c000, 'fus', { w: [ell('t', 'u', .93, .52, .012, .11)] }),
      L(C.rafRed, 'fin', { u: [.35, .7], v: [.14, .26] }), L(0xffffff, 'fin', { u: [.35, .7], v: [.26, .38] }), L(C.rafBlue, 'fin', { u: [.35, .7], v: [.38, .5] }), // fin flash
    ] },
  mystere: { name: 'Patrouille de France Mystère IVA (1957-64)', base: C.metal, belly: null, trim: C.frBlue, accent: C.frRed,
    marks: { fin: 'flag', modex: '', ink: 0x1a1a1a },
    layers: [
      L(C.metalD, 'wing stab fus', { k: 'splinter', p: [.8, .3, 3], a: .45 }),
      ...stack({ on: 'wing', side: 'top' }, [C.frBlue, 0xffffff, C.frRed], 'v+.5u', .32, .09), // tricolour bands across the wing tops
      ...stack({ on: 'fus', u: [.6, 1.2] }, [C.frRed, 0xffffff, C.frBlue], 'v', -.2, .133), // tricolour spine
      L(C.frBlue, 'fus', { t: [.97, 1] }),
    ] },
  vampire: { name: 'Norwegian AF Historical Sqn Vampire FB6 LN-DHY (painted as RAF WA123)', base: C.darkGreen, belly: null, trim: C.darkSeaGrey, accent: C.rafRed,
    marks: { modex: 'WA123', ink: 0x1a1a1a },
    layers: [
      L(C.darkSeaGrey, 'fus wing stab fin', { side: 'top', k: 'blotch', p: [.4, .5] }),
      L(C.darkSeaGrey, 'fus fin', { k: 'blotch', p: [.4, .5] }),
      L(0xa7aeb0, 'wing stab', { side: 'bottom' }), L(0xa7aeb0, 'fus fin', { u: [-.1, .4] }),
      L(0xf2c200, 'wing', { side: 'top', v: [-.2, .04], u: [.45, .95] }),
    ] },
  j29: { name: 'Swedish AF Historic Flight J 29F Tunnan SE-DXB', base: C.metal, belly: null, trim: C.metal, accent: 0x0058a3,
    marks: { modex: 'B', code: 'B', ink: 0xc8102e },
    layers: [
      L(C.antiGlare, 'fus', { t: [.66, .93], u: [.72, 1.1], w: [['v', -.4, .4]] }),
      L(C.metalD, 'wing stab fus', { k: 'splinter', p: [.8, .3, 5], a: .45 }),
      L(0xc8102e, 'fus', { t: [.975, 1] }),                                            // red intake lip (F 10)
    ] },
  // ---------------- century series and cold war ----------------
  mig21: { name: 'Czech AF MiG-21MF \'7711\' Tiger Meet tiger scheme', base: C.tigerOrange, belly: null, trim: C.tigerOrange, accent: 0xffffff, radome: 0x3e4447,
    marks: { modex: '7711', ink: 0xffffff },
    layers: [
      L(0xe9dcb8, 'fus', { u: [-.1, .3] }), L(0xe9dcb8, 'wing stab', { side: 'bottom' }),
      L(C.tigerBlack, 'fus fin', { u: [.32, 1.2], k: 'tiger', p: [2.6, .2, 1.05] }),    // tiger stripes over the top and sides
      L(C.tigerBlack, 'wing stab', { side: 'top', k: 'tiger', p: [2.2, .2, 0] }),
      L(0xffffff, 'fin', { w: [ell('u', 'v', .55, .45, .14, .16)] }), L(C.tigerBlack, 'fin', { w: [ell('u', 'v', .55, .45, .1, .12)], k: 'tiger', p: [6, .3, 1.5] }), // tiger head roundel
    ] },
  mig21b: { name: 'IAF MiG-21 Bison retirement farewell, Chandigarh, 26 Sep 2025 (No. 23 Sqn \'Panthers\')', base: 0x8a96a3, belly: null, trim: 0x8a96a3, accent: 0x138808, radome: 0x3e454c,
    marks: { fin: 'none', modex: 'CU2777', ink: 0x1a1a1a },
    layers: [
      L(0x66727f, 'fus wing stab fin', { side: 'top', k: 'blotch', p: [.25, .52] }),     // Bison two-tone blue-grey disruptive
      L(0x66727f, 'fus fin', { k: 'blotch', p: [.25, .52] }),
      L(0xb5c3cf, 'wing stab', { side: 'bottom' }), L(0xb5c3cf, 'fus', { u: [-.1, .3] }),
      ...stack({ on: 'fin' }, [0x138808, 0xffffff, 0xff9933], 'u-.55v', .2, .1),         // farewell tricolour sweep on the fin
      L(0x111111, 'fin', { w: [ell('u', 'v', .58, .62, .12, .15)] }), L(0xe8c000, 'fin', { w: [ell('u', 'v', .58, .62, .05, .06)] }), // black panther disc
    ] },
  f104: { name: 'JaboG 31 \'Blue Boelcke\' 25th-anniversary Starfighter (TF-104G 28+31, 1983)', base: 0x6a7070, belly: null, trim: 0xffffff, accent: 0xffffff, radome: 0x1d4f9c,
    marks: { emblem: 'nat_de', fin: 'none', modex: '28+31', code: '', serial: '', ink: 0xffffff },
    layers: [
      L(0x4f5649, 'wing stab', { side: 'top', k: 'splinter', p: [.55, .5, 2] }),      // NATO grey-green splinter on the wings
      L(0xb0b4b6, 'wing stab', { side: 'bottom' }),
      L(0x1d4f9c, 'fus fin'),                                                          // blue fuselage and fin
      L(0xffffff, 'fus', { w: [line('u-.25t', .25, .07)] }),                           // white cheat line rising to the nose
      L(0xffffff, 'fin', { w: [line('u+.6v', 1.05, .08)] }), L(0xffffff, 'fin', { u: [.94, 1.2] }),
      L(0xb0b4b6, 'fus', { u: [-.1, .15] }),
    ] },
  mirage3: { name: 'Israeli AF Mirage IIIC \'Shahak\' with orange/black ID triangles', base: 0xc7ad7e, belly: null, trim: 0xc7ad7e, accent: 0x1a1a1a, radome: 0x6e6450,
    marks: { emblem: 'none', modex: '59', ink: 0x1a1a1a, fin: 'none' },
    layers: [
      L(0x8a6a45, 'fus wing fin', { side: 'top', k: 'blotch', p: [.35, .55] }),        // sand / brown / green desert scheme
      L(0x6e7350, 'fus wing fin', { side: 'top', k: 'blotch', p: [.45, .64] }),
      L(0x8a6a45, 'fus fin', { k: 'blotch', p: [.35, .55] }), L(0x6e7350, 'fus fin', { k: 'blotch', p: [.45, .64] }),
      L(0xa9c0d0, 'wing', { side: 'bottom' }), L(0xa9c0d0, 'fus', { u: [-.1, .28] }),
      L(0x111111, 'wing', { side: 'top', w: [['u', .1, .74], ['v-.85u', -.2, .62], ['v+.6u', .25, 1.3]] }), // black-edged orange ID triangle
      L(0xff7a00, 'wing', { side: 'top', w: [['u', .16, .68], ['v-.85u', -.14, .56], ['v+.6u', .32, 1.3]] }),
      L(0x111111, 'fin', { w: [['u', .2, .9], ['v-.6u', -.3, .55], ['v+.5u', .45, 1.5]] }),
      L(0xff7a00, 'fin', { w: [['u', .26, .84], ['v-.6u', -.24, .49], ['v+.5u', .51, 1.5]] }),
    ] },
  f100: { name: 'USAF Thunderbirds F-100D Super Sabre (1956-1968)', base: C.metal, belly: null, trim: C.tbRed, accent: C.tbBlue,
    marks: { emblem: 'nat_us', fin: 'none', modex: '', code: '', serial: '56-3275', ink: 0x1a1a1a },
    layers: [
      L(C.metalD, 'wing stab fus', { k: 'splinter', p: [.8, .3, 8], a: .4 }),
      ...stack({ on: 'fus' }, [C.tbBlue, 0xffffff, C.tbRed], 'z+1.1ax', 4.2, .32).reverse(), // red/white/blue nose chevrons, pointing forward
      L(C.tbRed, 'fus', { t: [.985, 1.1] }),                                             // red intake lip
      ...stack({ on: 'wing' }, [C.tbRed, 0xffffff, C.tbBlue], 'v', -.2, .08).map(l => ({ ...l, w: [...l.w, ['u', .05, .98]] })), // leading-edge stripes
      ...stack({ on: 'fin' }, [C.tbRed, 0xffffff, C.tbBlue], 'u-.35v', .5, .1),          // swept fin bands
      L(C.tbBlue, 'fin', { u: [.93, 1.2] }),
      ...stack({ on: 'stab' }, [C.tbRed, 0xffffff, C.tbBlue], 'v', -.2, .1),
    ] },
  su7: { name: 'Su-7BM in Soviet colours (\'21 red\', Vyškov museum)', base: 0xb9bdc0, belly: null, trim: 0xb9bdc0, accent: 0xffffff, radome: 0xb9bdc0,
    marks: { modex: '21', ink: 0xc8102e },
    layers: [
      L(0xa3a8ac, 'wing stab fus', { k: 'splinter', p: [.8, .3, 1], a: .5 }),
      L(0x2e3a2c, 'fus', { t: [.7, .9], u: [.78, 1.1], w: [['v', -.35, .35]] }),       // dark green anti-glare
    ] },
  lightning: { name: 'Lightning F.3 XR713 in 56 Sqn \'Firebirds\' scheme', base: 0xc5c8cc, belly: null, trim: C.rafRed, accent: 0xffffff, radome: 0xc5c8cc,
    marks: { modex: '', code: '', serial: 'XR713', ink: 0x1a1a1a, fin: 'none' },
    layers: [
      L(C.rafRed, 'fin'),                                                               // red fin
      L(0xffffff, 'fin', { u: [.35, .7], w: [ell('u', 'v', .52, .5, .17, .2)] }),        // white disc for the phoenix
      L(0xe8a000, 'fin', { w: [ell('u', 'v', .52, .5, .1, .12)] }),
      L(C.rafRed, 'fus', { u: [.86, 1.2], t: [.1, .62] }),                              // red spine
      L(0xffffff, 'fus', { t: [.58, .76], u: [.3, .52] }),                               // red/white check bars behind the cockpit
      L(C.rafRed, 'fus', { t: [.58, .76], u: [.3, .52], k: 'checker', p: [.28] }),
      L(C.rafRed, 'fus', { t: [.975, 1] }),                                              // red intake lip
    ] },
  draken: { name: 'Swedish AF Historic Flight J 35J Draken (SE-DXR)', base: 0x7d868c, belly: null, trim: 0x5c656b, accent: 0xffd200, radome: 0x2e3336,
    marks: { modex: '51', ink: 0xffd200 },
    layers: [
      L(0x9aa3a9, 'wing', { side: 'bottom' }), L(0x9aa3a9, 'fus', { u: [-.1, .35] }),
      L(0x2e3336, 'fus', { t: [.7, .92], u: [.82, 1.1], w: [['v', -.3, .3]] }),
      L(0x2e3336, 'fin', { u: [.9, 1.2] }),
    ] },
  f8: { name: 'VF-211 \'Checkmates\' F-8 Crusader red checkertail', base: 0xb9bec3, belly: null, trim: C.usRed, accent: 0xffffff, radome: 0x1a1a1a,
    marks: { fin: 'none', modex: '101', code: 'NP', ink: 0x1a1a1a },
    layers: [
      L(0xf3f3f0, 'wing stab', { side: 'bottom' }), L(0xf3f3f0, 'fus', { u: [-.1, .42] }), // gull grey over white
      L(0xffffff, 'fin', { u: [.12, 1.2] }), L(C.usRed, 'fin', { u: [.12, 1.2], k: 'checker', p: [.38] }), // checkerboard fin and rudder
      L(C.usRed, 'fus', { t: [.9, .93] }), L(0xffffff, 'fus', { t: [.887, .9] }),     // red nose band
      L(C.usRed, 'stab', { u: [.85, 1.2] }), L(C.usRed, 'wing', { u: [.94, 1.2] }),
    ] },
  mf1: { name: 'EC 1/12 \'Cambrésis\' Mirage F1C Tiger Meet 1994 (12-YA)', base: 0x7f8a95, belly: null, trim: 0x7f8a95, accent: 0x111111, radome: 0x5d6670,
    marks: { fin: 'none', modex: '12-YA', ink: 0x111111 },
    layers: [
      L(0xb8c2ca, 'wing stab', { side: 'bottom' }), L(0xb8c2ca, 'fus', { u: [-.1, .3] }),
      L(0xf0a020, 'fin'), L(C.tigerBlack, 'fin', { k: 'tiger', p: [7, .2, .9] }),          // tiger fin
      L(0xf0a020, 'fus', { u: [.76, 1.2], t: [.08, .92] }), L(C.tigerBlack, 'fus', { u: [.76, 1.2], t: [.08, .92], k: 'tiger', p: [6, .2, .3] }), // tiger spine
      L(0xf0a020, 'fus', { t: [.8, .95], u: [.45, 1.2] }), L(C.tigerBlack, 'fus', { t: [.8, .95], u: [.45, 1.2], k: 'tiger', p: [6, .2, .6] }), // and over the nose
    ] },
  f5e: { name: 'Patrouille Suisse F-5E Tiger II', base: 0xd52b1e, belly: null, trim: 0xffffff, accent: 0xd52b1e, radome: 0xd52b1e,
    marks: { emblem: 'none', fin: 'none', modex: '', code: '', serial: 'J-3086', ink: 0xffffff },
    layers: [
      L(0xffffff, 'wing stab', { side: 'bottom' }), L(0xffffff, 'fus nose', { w: [['u+.25t', -.2, .52]] }), // white underside, rising toward the nose
      L(0xffffff, 'wing', { side: 'top', u: [.34, .6] }),                               // Swiss cross across the top: arm on each wing
      L(0xffffff, 'fus', { u: [.7, 1.2], t: [.18, .62] }),                              // and along the spine
      L(0xffffff, 'fin', { w: [line('v', .5, .2)], u: [.2, .85] }), L(0xffffff, 'fin', { w: [line('u', .52, .18)], v: [.2, .8] }), // cross on the fin
      L(0xd52b1e, 'wing', { side: 'bottom', w: [line('u', .5, .2)], v: [.15, .85] }), L(0xd52b1e, 'wing', { side: 'bottom', w: [line('v', .5, .26)], u: [.25, .75] }),
    ] },
  ja37: { name: 'Swedish AF Historic Flight Viggen (AJS 37 SE-DXN) splinter camo', base: 0x5c6b46, belly: null, trim: 0x2f3b2a, accent: 0xffd200, radome: 0x5c6b46,
    marks: { modex: '37', ink: 0xffd200 },
    layers: [
      L(0x9aa3a9, 'wing canard', { side: 'bottom' }), L(0x9aa3a9, 'fus nose', { u: [-.1, .3] }),
      L(0x8b7b55, 'fus wing canard fin nose', { side: 'top', k: 'splinter', p: [.38, .45, 1] }), // four-colour splinter: tan
      L(0x2f3b2a, 'fus wing canard fin nose', { side: 'top', k: 'splinter', p: [.42, .4, 4] }), // dark green
      L(0x1e2220, 'fus wing canard fin nose', { side: 'top', k: 'splinter', p: [.5, .25, 8] }), // black
      L(0x8b7b55, 'fus fin', { u: [.3, 1.2], k: 'splinter', p: [.38, .45, 1] }), L(0x2f3b2a, 'fus fin', { u: [.3, 1.2], k: 'splinter', p: [.42, .4, 4] }),
    ] },
  tornado: { name: 'Luftwaffe/Airbus Tornado 50th-anniversary special (2024)', base: 0x7f8790, belly: null, trim: 0x7f8790, accent: 0xffffff, radome: 0xc8102e,
    marks: { modex: '43+92', ink: 0x1a1a1a, fin: 'none' },
    layers: [
      L(0x9aa1a8, 'wing stab', { side: 'bottom' }),
      L(0xf2f2f0, 'fus', { w: [['t+.08u', .7, 1.2]] }),                                // prototype red/white nose section
      L(0xc8102e, 'fus', { w: [['t+.08u', .7, 1.2], ['u', -.1, .5]] }),
      L(0xc8102e, 'fus', { w: [['t+.08u', .7, .73]] }),
      L(0x4c5a3e, 'fus wing stab fin', { w: [['t-.06u', -.1, .33]] }),                 // old green splinter on the rear and fin
      L(0x2c332a, 'fus wing stab fin', { w: [['t-.06u', -.1, .33]], k: 'splinter', p: [.45, .45, 2] }),
      L(0x6d7072, 'fus wing stab fin', { w: [['t-.06u', -.1, .33]], k: 'splinter', p: [.4, .35, 6] }),
      L(0x4c5a3e, 'fin'), L(0x2c332a, 'fin', { k: 'splinter', p: [.45, .45, 2] }), L(0x6d7072, 'fin', { k: 'splinter', p: [.4, .35, 6] }),
      L(0xf2f2f0, 'fin', { w: [ell('u', 'v', .6, .45, .16, .2)] }), L(0x1d3f9a, 'fin', { w: [ell('u', 'v', .6, .45, .1, .13)] }), // '50 years' logo disc
      L(0xf2c200, 'fus', { w: [['t-.06u', .33, .345]] }),                               // gold dividing line
    ] },
  jaguar: { name: 'RAF 6 Sqn Jaguar GR3A XX119 \'Spotty\' (2007 retirement)', base: 0x8a9096, belly: null, trim: 0x8a9096, accent: 0x1a1a1a, radome: 0x3e4246,
    marks: { modex: 'EB-Z', code: '', ink: 0x1a1a1a, fin: 'none' },
    layers: [
      L(0xa3a9ae, 'wing stab', { side: 'bottom' }),
      L(0xe0b040, 'fin'), L(0x1c1610, 'fin', { k: 'spots', p: [1.3, .32] }),               // big-cat spots on the fin
      L(0xe0b040, 'fus', { u: [.7, 1.2] }), L(0x1c1610, 'fus', { u: [.7, 1.2], k: 'spots', p: [1.3, .3] }), // and the whole spine
      L(0xe0b040, 'fus', { t: [.86, 1], u: [.3, 1.2] }), L(0x1c1610, 'fus', { t: [.86, 1], u: [.3, 1.2], k: 'spots', p: [1.3, .3] }),
      L(0xc8102e, 'fin', { u: [.92, 1.2] }),
    ] },
  j8: { name: 'J-8II standard PLAAF grey (no airshow livery found)', base: 0x8d969d, belly: null, trim: 0x6e777e, accent: C.cnRed, radome: 0x5c6369,
    marks: { modex: '81192', ink: C.cnRed },
    layers: [
      L(0xb0b8be, 'wing stab', { side: 'bottom' }), L(0xb0b8be, 'fus', { u: [-.1, .3] }),
      L(0x737d85, 'fus wing fin', { side: 'top', k: 'blotch', p: [.25, .6], a: .7 }),
    ] },
  f4e: { name: 'USAF Thunderbirds F-4E Phantom II (1969-1973)', base: 0xf4f4f2, belly: null, trim: C.tbRed, accent: C.tbBlue, radome: 0xf4f4f2,
    marks: { emblem: 'nat_us', fin: 'none', modex: '', code: '', serial: '66-0321', ink: 0x1a1a1a },
    layers: [
      L(C.tbBlue, 'wing stab', { side: 'bottom' }), L(C.tbBlue, 'fus', { u: [-.1, .2] }), // blue underside for the Thunderbird emblem
      ...stack({ on: 'fus' }, [C.tbBlue, 0xffffff, C.tbRed], 'z+1.3ax', 3.4, .34).reverse(), // nose chevrons
      ...stack({ on: 'fin' }, [C.tbRed, 0xffffff, C.tbBlue], 'u-.4v', .48, .11),
      L(C.tbBlue, 'fin', { u: [.92, 1.2] }),
      L(C.tbRed, 'stab', { u: [.55, .75] }), L(C.tbBlue, 'stab', { u: [.75, 1.2] }),
      L(C.tbRed, 'wing', { side: 'top', w: [line('v+.45u', .35, .07)] }), L(C.tbBlue, 'wing', { side: 'top', w: [line('v+.45u', .44, .07)] }),
    ] },
  mig23: { name: 'Czech AF MiG-23ML \'4644\' tiger camouflage (applied Oct 1994)', base: C.tigerOrange, belly: null, trim: C.tigerOrange, accent: 0xffffff, radome: 0x3e4447,
    marks: { modex: '4644', ink: 0xffffff },
    layers: [
      L(0xd8cfb4, 'fus', { u: [-.1, .3] }), L(0xd8cfb4, 'wing stab', { side: 'bottom' }),
      L(C.tigerBlack, 'fus fin ventral', { u: [.3, 1.2], k: 'tiger', p: [2.4, .2, 1.1] }),
      L(C.tigerBlack, 'wing stab', { side: 'top', k: 'tiger', p: [2.2, .2, 0] }),
    ] },
  mig25: { name: 'Russian AF MiG-25PU \'91 red\' at MAKS 1999', base: 0xc2c6ca, belly: null, trim: 0xc2c6ca, accent: C.ruRed, radome: 0x8a9094,
    marks: { modex: '91', ink: C.ruRed, bigNose: true },
    layers: [
      L(0xa9aeb2, 'wing stab fus', { k: 'splinter', p: [.6, .3, 4], a: .5 }),
      L(0x3b3f44, 'fin', { u: [.93, 1.2] }), L(0x3b3f44, 'fus', { t: [.6, .82], u: [.82, 1.1], w: [['v', -.25, .25]] }),
    ] },
  mirage5: { name: 'Belgian AF Mirage 5 \'Mirage Farewell\' (BD12, 1993)', base: 0x5e6b4f, belly: null, trim: 0x111111, accent: 0xfdda24, radome: 0x3a3f36,
    marks: { emblem: 'none', fin: 'none', modex: 'BD12', ink: 0xfdda24 },
    layers: [
      L(0x7a7a63, 'fus wing fin', { side: 'top', k: 'blotch', p: [.35, .55] }), L(0x7a7a63, 'fus fin', { k: 'blotch', p: [.35, .55] }),
      L(0xb0b6b9, 'wing', { side: 'bottom' }), L(0xb0b6b9, 'fus', { u: [-.1, .3] }),
      ...stack({ on: 'fin' }, [0x111111, 0xfdda24, 0xe2231a], 'v-.3u', .02, .3),        // black / yellow / red farewell tail
      ...stack({ on: 'fus', t: [.1, .7] }, [0x111111, 0xfdda24, 0xe2231a], 'v', -.22, .147).map(l => ({ ...l, w: [...l.w, ['u', .62, 1.2]] })), // tricolour spine
    ] },
  a10: { name: 'A-10C Demo Team Vietnam-era SEA camouflage (2021)', base: 0xb39b6d, belly: null, trim: 0x4f5b3a, accent: 0x1a1a1a, radome: 0x3c4632,
    marks: { modex: '', code: 'MT', serial: '81-0961', ink: 0x1a1a1a },
    layers: [
      L(0x5d6b45, 'fus wing stab fin eng', { k: 'blotch', p: [.22, .44] }),             // SEA tan / medium green / dark green
      L(0x3c4632, 'fus wing stab fin eng', { k: 'blotch', p: [.3, .62] }),
      L(0xc7ccc8, 'wing stab', { side: 'bottom' }), L(0xc7ccc8, 'fus eng', { u: [-.1, .25] }),
      L(0xf2c200, 'fin', { u: [.92, 1.2] }),
    ] },
  su25: { name: '\'Sky Hussars\' (Nebesnye Gusary) Su-25 display team', base: 0xe8ecef, belly: null, trim: 0x1f4fa0, accent: 0xc8102e, radome: 0x1f4fa0,
    marks: { modex: '25', ink: 0x1f4fa0 },
    layers: [
      L(0x1f4fa0, 'fus', { w: [['u+.55t', .95, 2]] }),                                  // blue upper body sweeping down to the nose
      L(0xc8102e, 'fus', { w: [line('u+.55t', .92, .035)] }),
      L(0x1f4fa0, 'wing', { side: 'top', w: [['v+.7u', .35, .68]] }), L(0xc8102e, 'wing', { side: 'top', w: [line('v+.7u', .72, .05)] }), // swept wing bands
      L(0x1f4fa0, 'fin', { w: [['u-.5v', .35, 1.5]] }), L(0xc8102e, 'fin', { w: [line('u-.5v', .3, .05)] }),
      L(0x1f4fa0, 'stab', { u: [.55, 1.2] }), L(0x1f4fa0, 'eng', { side: 'top' }),
    ] },
  harrier: { name: 'RAF Harrier GR9 retirement, Dec 2010 (special-tail farewell jets)', base: 0x4a5056, belly: null, trim: 0x4a5056, accent: C.rafRed, radome: 0x3a3f44,
    marks: { fin: 'none', modex: '', code: '', serial: 'ZG506', ink: 0x1a1a1a },
    layers: [
      L(0x1d3f9a, 'fin'),                                                                // Union-flag farewell tail
      L(0xffffff, 'fin', { w: [line('u+v', 1, .22)] }), L(0xffffff, 'fin', { w: [line('u-v', 0, .22)] }),
      L(C.rafRed, 'fin', { w: [line('u+v', 1, .08)] }), L(C.rafRed, 'fin', { w: [line('u-v', 0, .08)] }),
      L(0xffffff, 'fin', { w: [line('v', .5, .26)] }), L(0xffffff, 'fin', { w: [line('u', .5, .26)] }),
      L(C.rafRed, 'fin', { w: [line('v', .5, .14)] }), L(C.rafRed, 'fin', { w: [line('u', .5, .14)] }),
      L(0x1a1a1a, 'fus', { t: [.0, .14], u: [.5, 1.2] }),
    ] },
  // ---------------- modern fighters ----------------
  f18: { name: 'US Navy Blue Angels F/A-18 legacy Hornet (final season 2020)', base: C.baBlue, belly: null, trim: C.baBlue, accent: C.baGold, radome: C.baBlue,
    marks: { emblem: 'none', fin: 'none', modex: '', code: '1', serial: 'US NAVY', ink: C.baGold },
    layers: [
      L(C.baGold, 'wing', { v: [-.2, .09], u: [.04, 1.1] }),                             // wing leading edges
      L(C.baGold, 'wing', { u: [.97, 1.2] }),
      L(C.baGold, 'stab canard', { v: [-.2, .12] }),
      L(C.baGold, 'fin', { v: [-.2, .08] }), L(C.baGold, 'fin', { u: [.9, 1.2] }), L(C.baGold, 'fin', { v: [.9, 1.2], u: [.1, 1.2] }), // fin outline
      L(C.baGold, 'fus', { t: [.42, .82], u: [.66, .73] }),                               // canopy rail and LEX line
      L(C.baGold, 'fus', { t: [.72, .985], u: [.55, .6] }),                               // forward to the radome
    ] },
  lance: { name: 'F-16 Viper Demo Team 50th-anniversary YF-16 heritage scheme (2024)', base: 0xf4f4f2, belly: null, trim: 0xf4f4f2, accent: C.usBlue, radome: 0xf4f4f2,
    marks: { emblem: 'nat_us', fin: 'none', modex: '', code: '', serial: 'VIPER DEMO', ink: C.usBlue },
    layers: [
      L(C.usBlue, 'fus', { w: [['u+.5t', 1.12, 3]] }),                                  // blue upper body from the canopy back
      L(C.usRed, 'fus', { w: [line('u+.5t', 1.06, .07)] }),                             // red ribbon under it, curving down the nose
      L(C.usBlue, 'fus', { w: [line('u+.5t', 1.0, .035)] }),
      L(C.usBlue, 'wing', { side: 'top', w: [['v+.9u', .5, .78]] }),                    // blue and red sweeps across the wing tops
      L(C.usRed, 'wing', { side: 'top', w: [line('v+.9u', .84, .09)] }),
      L(C.usBlue, 'fin', { w: [['u+.5v', .9, 2]] }), L(C.usRed, 'fin', { w: [line('u+.5v', .82, .1)] }), // fin
      L(C.usBlue, 'stab', { side: 'top', u: [.5, 1.2] }),
    ] },
  borei: { name: 'Russian Knights (Russkiye Vityazi) Su-27', base: 0xf3f4f5, belly: null, trim: 0x1d3f8f, accent: C.ruRed, radome: 0x1d3f8f,
    marks: { fin: 'none', modex: '10', code: '', serial: '', ink: 0x1d3f8f, bigNose: true, emblem: 'nat_ru' },
    layers: [
      L(0x1d3f8f, 'fus', { w: [['u-.55tt+.3t', .62, 3]] }),                             // blue top with a wave down the sides
      L(C.ruRed, 'fus', { w: [line('u-.55tt+.3t', .58, .05)] }),                        // red line along the wave
      L(0x1d3f8f, 'wing', { side: 'top' }), L(0x1d3f8f, 'stab canard', { side: 'top' }),
      L(0xf3f4f5, 'wing', { side: 'top', w: [line('v+.75u', .62, .16)] }),              // white sweep across each wing
      L(C.ruRed, 'wing', { side: 'top', w: [line('v+.75u', .8, .09)] }),
      L(0x1d3f8f, 'fin'), L(0xf3f4f5, 'fin', { w: [line('u+.6v', .82, .16)] }), L(C.ruRed, 'fin', { w: [line('u+.6v', .98, .09)] }),
      L(0x1d3f8f, 'eng', { side: 'top' }),
    ] },
  su30: { name: 'Russian Knights Su-30SM (2016- ) team livery (no Su-30MKI airshow scheme found)', base: 0xf3f4f5, belly: null, trim: 0x1d3f8f, accent: C.ruRed, radome: 0x1d3f8f,
    marks: { fin: 'none', modex: '50', code: '', serial: '', ink: 0x1d3f8f, bigNose: true, emblem: 'nat_ru' },
    layers: [
      L(0x1d3f8f, 'fus', { w: [['u-.55tt+.3t', .62, 3]] }),
      L(C.ruRed, 'fus', { w: [line('u-.55tt+.3t', .57, .07)] }),
      L(0x1d3f8f, 'wing stab canard', { side: 'top' }),
      L(C.ruRed, 'wing', { side: 'top', w: [line('v+.75u', .66, .14)] }), L(0xf3f4f5, 'wing', { side: 'top', w: [line('v+.75u', .82, .1)] }),
      L(0x1d3f8f, 'fin'), L(C.ruRed, 'fin', { w: [line('u+.6v', .85, .14)] }), L(0xf3f4f5, 'fin', { w: [line('u+.6v', 1.0, .08)] }),
      L(0x1d3f8f, 'eng', { side: 'top' }),
    ] },
  mig29: { name: 'Russian \'Swifts\' (Strizhi) MiG-29 display team', base: 0xf3f4f5, belly: null, trim: C.ruRed, accent: 0x1c3f94, radome: 0xf3f4f5,
    marks: { fin: 'none', modex: '01', code: '', serial: '', ink: 0x1c3f94, bigNose: true, emblem: 'nat_ru' },
    layers: [
      L(C.ruRed, 'fus', { u: [.56, 1.2], t: [.08, .78] }),                              // red top
      L(C.ruRed, 'fus', { w: [['u-1.4t', -.85, 2], ['t', .78, .99]] }),               // tapering to the nose
      L(C.ruRed, 'wing stab', { side: 'top' }),
      L(0x1c3f94, 'wing', { side: 'top', w: [line('v+.8u', .55, .13)] }), L(0xf3f4f5, 'wing', { side: 'top', w: [line('v+.8u', .68, .1)] }), // blue and white swept stripes
      L(0x1c3f94, 'fus', { w: [line('u+.35t', .82, .06)] }),
      L(0x1c3f94, 'fin', { w: [['u-.7v', .25, 1.5]] }), L(0xf3f4f5, 'fin', { w: [line('u-.7v', .19, .1)] }),
      L(C.ruRed, 'eng', { side: 'top' }),
    ] },
  j10: { name: 'PLAAF \'August 1st\' (Ba Yi) aerobatic team J-10', base: 0xf5f5f3, belly: null, trim: 0x1d4fa0, accent: C.cnRed, radome: 0xf5f5f3,
    marks: { fin: 'flag', modex: '07', code: '', ink: C.cnRed },
    layers: [
      L(0x1d4fa0, 'fus', { w: [['u-.3t', -1, .2]] }), L(0x1d4fa0, 'wing canard', { side: 'bottom' }), // blue lower body and underside
      L(C.cnRed, 'fus', { w: [line('u-.3t', .26, .1)] }),                               // red sweep dividing white from blue
      L(C.cnRed, 'fus', { w: [line('u-.3t', .38, .03)] }),
      L(C.cnRed, 'wing', { side: 'top', w: [line('v+.7u', .7, .08)] }), L(0x1d4fa0, 'wing', { side: 'top', w: [line('v+.7u', .8, .1)] }),
      L(C.cnRed, 'fin', { w: [line('u+.7v', .7, .09)] }), L(0x1d4fa0, 'fin', { w: [['u+.7v', .76, 2]] }),
      L(C.cnRed, 'canard', { side: 'top', v: [-.2, .2] }),
    ] },
  su35: { name: 'Su-35 prototype \'901\' (MAKS 2009 flying debut)', base: 0x9fb0c0, belly: null, trim: 0x4e5d6c, accent: C.ruRed, radome: 0xd8dde2,
    marks: { modex: '901', ink: 0x1a1a1a, emblem: 'nat_ru' },
    layers: [
      L(0x6e8196, 'fus wing stab fin eng', { side: 'top', k: 'blotch', p: [.22, .52] }), // two-tone blue-grey disruptive
      L(0x6e8196, 'fin', { k: 'blotch', p: [.22, .52] }),
      L(0xc5d0da, 'wing stab', { side: 'bottom' }), L(0xc5d0da, 'fus eng', { u: [-.1, .3] }),
      L(0x2e3a44, 'fin', { u: [.93, 1.2] }),
    ] },
  su57: { name: 'Su-57 at Airshow China (Zhuhai) 2024, pixel camouflage', base: 0x9aa7b4, belly: null, trim: 0x5d6a77, accent: 0x2e3640, radome: 0x5d6a77,
    marks: { modex: '054', ink: 0x2e3640, bigNose: true, lowvis: false },
    layers: [
      L(0x5d6a77, 'fus wing stab fin eng nose', { side: 'top', k: 'digital', p: [.55, .42] }), // pixel blocks
      L(0x5d6a77, 'fin', { k: 'digital', p: [.55, .42] }),
      L(0xc6d0d9, 'fus wing stab fin eng', { side: 'top', k: 'digital', p: [.35, .18] }),
      L(0xc0cad3, 'wing stab', { side: 'bottom' }), L(0xc0cad3, 'fus eng', { u: [-.1, .22] }),
    ] },
  f35: { name: '187th FW \'Red Tails\' heritage F-35A tail (Tuskegee Airmen tribute)', base: 0x5f6468, belly: null, trim: 0xc8102e, accent: 0x1a1a1a, radome: 0x5a5f63,
    marks: { fin: 'none', modex: '', code: 'AL', serial: '20-5636', ink: 0x2c3034, lowvis: true },
    layers: [
      L(0xc8102e, 'fin'),                                                                // both fins solid red
      L(0x55595d, 'wing stab', { v: [-.2, .06] }),                                       // darker RAM leading edges
      L(0x6a6f73, 'fus wing', { side: 'top', k: 'blotch', p: [.18, .62], a: .5 }),
    ] },
  j35: { name: 'PLAAF J-35A Zhuhai 2024 debut (75th-anniversary tail logo)', base: 0x8f979e, belly: null, trim: 0x6f777e, accent: C.cnRed, radome: 0x7f878e,
    marks: { modex: '', ink: 0x4e565d },
    layers: [
      L(0x7a828a, 'wing stab fin', { v: [-.2, .06] }),
      L(0xf2f2f2, 'fin', { w: [ell('u', 'v', .55, .5, .15, .2)] }), L(C.cnRed, 'fin', { w: [ell('u', 'v', .55, .5, .11, .15)] }), // 75th-anniversary logo
      L(0xf2c200, 'fin', { w: [ell('u', 'v', .55, .5, .05, .07)] }),
    ] },
  wraith: { name: 'F-22 Raptor Demo Team (ACC, Langley)', base: 0x80878d, belly: null, trim: 0x60676d, accent: 0x1a1a1a, radome: 0x7a8187,
    marks: { fin: 'none', modex: '', code: 'FF', serial: '09-4180', ink: 0x40464b, lowvis: true },
    layers: [
      L(0x5f666c, 'fus wing stab fin', { side: 'top', k: 'blotch', p: [.14, .55] }),     // darker grey camouflage on top
      L(0x5f666c, 'fin', { k: 'blotch', p: [.14, .55] }),
      L(0x6c7379, 'wing stab fin', { v: [-.2, .05] }),
      L(0x2c3034, 'fin', { u: [.62, .82], v: [.15, .85], a: .55 }),                    // demo team fin band
    ] },
  j20: { name: 'J-20 public debut, Airshow China (Zhuhai) 2018', base: 0x3e444a, belly: null, trim: 0x2a2f34, accent: C.cnRed, radome: 0x343a40,
    marks: { modex: '78271', ink: 0x5f666c, lowvis: true },
    layers: [L(0x353b41, 'fus wing canard fin', { side: 'top', k: 'blotch', p: [.2, .58], a: .6 }), L(0x2a2f34, 'wing canard fin stab', { v: [-.2, .05] })] },
  kaan: { name: 'TAI KAAN prototype P0 first flight (21 Feb 2024)', base: 0x6e757b, belly: null, trim: 0x6e757b, accent: 0xffffff, radome: 0x62696f,
    marks: { fin: 'flag', modex: 'P0', ink: 0x2c3034 },
    layers: [L(0x60676d, 'wing stab fin', { v: [-.2, .05] }), L(0xe30a17, 'fus', { t: [.0, .06], u: [.5, 1.2] })] },
  su75: { name: 'Su-75 Checkmate MAKS 2021 unveiling', base: 0x2e3238, belly: null, trim: 0x5a6068, accent: 0x1f4fa0, radome: 0x2e3238,
    marks: { modex: '75', ink: 0x1f4fa0, bigNose: true },
    layers: [
      L(0x5a6068, 'wing', { side: 'bottom' }), L(0x5a6068, 'fus', { u: [-.1, .38] }),     // lighter grey lower surfaces
      L(0x5a6068, 'wing fus fin', { side: 'top', k: 'splinter', p: [.25, .28, 3] }),     // lighter angular panels over the charcoal top
    ] },
  amca: { name: 'HAL/ADA AMCA full-scale model, Aero India 2025', base: 0x7d858c, belly: null, trim: 0x5c646b, accent: 0xff9933, radome: 0x6f777e,
    marks: { fin: 'flag', modex: 'AMCA', ink: 0x3c4248 },
    layers: [L(0x6b737a, 'wing stab fin', { v: [-.2, .05] })] },
  pfx: { name: 'Pakistan PFX / Project AZM concept image', base: 0x7a8288, belly: null, trim: 0x01411c, accent: 0xffffff, radome: 0x6c7379,
    marks: { fin: 'flag', modex: 'AZM', ink: 0x3c4248 },
    layers: [L(0x6a7278, 'wing stab fin', { v: [-.2, .05] })] },
  tejas: { name: 'IAF Tejas at Bahrain International Airshow 2016 (first overseas display)', base: 0x8e99a4, belly: null, trim: 0x8e99a4, accent: 0xff9933, radome: 0x2b2f33,
    marks: { fin: 'flag', modex: 'LA-5019', ink: 0x1a1a1a },
    layers: [L(0xb6c0c9, 'wing', { side: 'bottom' }), L(0xb6c0c9, 'fus', { u: [-.1, .32] }), L(0x6f7a85, 'fus wing fin', { side: 'top', k: 'blotch', p: [.22, .6], a: .6 })] },
  thunder: { name: 'PAF JF-17C \'Team Thunder\' special scheme, RIAT 2025 (23-323)', base: 0x8a949c, belly: null, trim: 0x01411c, accent: 0xffffff, radome: 0x6c757c,
    marks: { fin: 'none', modex: '23-323', ink: 0x01411c },
    layers: [
      L(0xb0b8be, 'wing stab', { side: 'bottom' }), L(0xb0b8be, 'fus', { u: [-.1, .3] }),
      L(0x01411c, 'fin'), L(0xffffff, 'fin', { w: [ell('u', 'v', .6, .48, .2, .26)] }), L(0x01411c, 'fin', { w: [ell('u', 'v', .62, .56, .17, .22)] }), // white crescent
      L(0xffffff, 'fin', { w: [ell('u', 'v', .58, .3, .05, .06)] }),                    // and star
      L(0x01411c, 'fus', { u: [.78, 1.2], t: [.05, .7] }),                              // green spine sweeping forward
      L(0x01411c, 'fus', { w: [['u+.8t', 1.4, 3], ['t', .5, .9]] }),
      L(0xffffff, 'fus', { w: [line('u+.8t', 1.37, .04), ['t', .5, .9]] }),
      L(0x01411c, 'wing', { side: 'top', w: [line('v+.8u', .7, .1)] }), L(0xffffff, 'wing', { side: 'top', w: [line('v+.8u', .78, .04)] }),
    ] },
  rafale: { name: 'Rafale Solo Display (Rafale C \'146\') display livery', base: 0x5c646c, belly: null, trim: 0x5c646c, accent: C.frRed, radome: 0x4e565d,
    marks: { fin: 'flag', modex: '4-GO', ink: 0xffffff },
    layers: [
      L(C.frBlue, 'fus', { w: [line('u+.6t', 1.18, .14)] }), L(0xffffff, 'fus', { w: [line('u+.6t', 1.05, .12)] }), L(C.frRed, 'fus', { w: [line('u+.6t', .93, .12)] }), // tricolour sweep down the fuselage
      L(C.frBlue, 'wing', { side: 'top', w: [line('v+.6u', .45, .14)] }), L(0xffffff, 'wing', { side: 'top', w: [line('v+.6u', .59, .14)] }), L(C.frRed, 'wing', { side: 'top', w: [line('v+.6u', .73, .14)] }),
      L(C.frBlue, 'canard', { side: 'top' }),
      L(0x40474e, 'fus wing', { side: 'top', k: 'blotch', p: [.2, .62], a: .4 }),
    ] },
  typhoon: { name: 'RAF Typhoon Display Team \'Moggy\' (ZJ913) D-Day 80 scheme, 2024', base: C.darkGreen, belly: null, trim: C.oceanGrey, accent: 0xffffff, radome: C.medSeaGrey,
    marks: { modex: 'FM-G', code: 'FM', ink: C.sky },
    layers: [
      L(C.oceanGrey, 'fus wing canard fin', { side: 'top', k: 'blotch', p: [.2, .52] }), L(C.oceanGrey, 'fus fin', { k: 'blotch', p: [.2, .52] }),
      L(C.medSeaGrey, 'wing canard', { side: 'bottom' }), L(C.medSeaGrey, 'fus', { u: [-.1, .34] }),
      ...stack({ on: 'wing' }, [0x111111, 0xf2f2f2, 0x111111, 0xf2f2f2, 0x111111], 'u', .22, .09), // black and white invasion stripes round the wings
      ...stack({ on: 'fus' }, [0x111111, 0xf2f2f2, 0x111111, 0xf2f2f2, 0x111111], 't', .1, .04),  // and the rear fuselage
      L(C.sky, 'fus', { t: [.32, .345] }),
    ] },
  gripen: { name: 'Hungarian AF Gripen NATO Tiger Meet 2026 \'puma\' livery', base: 0x7f8891, belly: null, trim: 0x3a2a1a, accent: 0x8a929a, radome: 0x6f7880,
    marks: { emblem: 'none', fin: 'none', modex: '30', code: '', ink: 0x3a2a1a },
    layers: [
      L(0xc99a5a, 'fin'), L(0x3a2a1a, 'fin', { k: 'spots', p: [1.4, .26] }),                 // puma fin
      L(0xffffff, 'fin', { w: [ell('u', 'v', .5, .55, .14, .18)] }), L(0xc99a5a, 'fin', { w: [ell('u', 'v', .5, .55, .1, .13)] }), L(0x3a2a1a, 'fin', { w: [ell('u', 'v', .52, .52, .03, .04)] }), // puma head
      L(0xc99a5a, 'fus', { u: [.72, 1.2], t: [.05, .85] }), L(0x3a2a1a, 'fus', { u: [.72, 1.2], t: [.05, .85], k: 'spots', p: [1.4, .24] }),
      L(0xc99a5a, 'canard', { side: 'top' }),
    ] },
  m2k: { name: 'EC 1/12 \'Cambrésis\' Mirage 2000C Tiger Meet 2009', base: 0x7f8a95, belly: null, trim: 0x7f8a95, accent: 0x111111, radome: 0x6a747e,
    marks: { fin: 'none', modex: '12-YN', ink: 0x111111 },
    layers: [
      L(0xb8c2ca, 'wing', { side: 'bottom' }), L(0xb8c2ca, 'fus', { u: [-.1, .3] }),
      L(0xf0a020, 'fin'), L(C.tigerBlack, 'fin', { k: 'tiger', p: [7, .2, .9] }),
      L(0xf0a020, 'fus', { u: [.74, 1.2], t: [.05, .95] }), L(C.tigerBlack, 'fus', { u: [.74, 1.2], t: [.05, .95], k: 'tiger', p: [6, .2, .3] }),
      L(0xf0a020, 'wing', { side: 'top', u: [-.1, .25] }), L(C.tigerBlack, 'wing', { side: 'top', u: [-.1, .25], k: 'tiger', p: [6, .2, 0] }),
    ] },
  f111: { name: 'RAAF F-111C farewell, Williamtown 2010 (dump-and-burn)', base: 0x5c6650, belly: null, trim: 0x3c4436, accent: 0xff7a00, radome: 0x3c4436,
    marks: { modex: 'A8-125', ink: 0x1a1a1a },
    layers: [
      L(0x3c4436, 'fus wing stab fin', { k: 'blotch', p: [.2, .5] }),                    // two greens and grey all over
      L(0x7a7f74, 'fus wing stab fin', { k: 'blotch', p: [.25, .64] }),
    ] },
  kfir: { name: 'Colombian AF Kfir C.10, Esc. 111 \'Dardos\' 30th anniversary', base: 0x7f8a95, belly: null, trim: 0x7f8a95, accent: 0xce1126, radome: 0x5f6870,
    marks: { fin: 'none', modex: 'FAC3040', ink: 0x1a1a1a },
    layers: [
      L(0xa9b4be, 'wing', { side: 'bottom' }), L(0xa9b4be, 'fus', { u: [-.1, .3] }),
      ...stack({ on: 'fin' }, [0xffcd00, 0x003893, 0xce1126], 'u+.5v', .55, .16),         // Colombian tricolour sweep on the fin
      L(0xffcd00, 'fin', { w: [['u+.5v', 1.03, 3]] }),
    ] },
  f16xl: { name: 'NASA F-16XL Ship 1 (Dryden)', base: 0xf4f4f2, belly: null, trim: 0xf4f4f2, accent: 0x0b3d91, radome: 0x1a1a1a,
    marks: { emblem: 'none', fin: 'none', modex: '849', code: 'NASA', serial: '', ink: 0x0b3d91 },
    layers: [
      L(0x0b3d91, 'fus', { w: [line('u+.05t', .55, .06)] }),                             // NASA blue cheat line
      L(0x0b3d91, 'fin', { w: [line('u-.6v', .2, .14)] }), L(0x0b3d91, 'fin', { u: [.94, 1.2] }),
      L(0xc8102e, 'fus', { w: [ell('t', 'u', .7, .5, .02, .12)] }),                       // red NASA 'meatball' patch behind the cockpit
      L(0x0b3d91, 'fus', { w: [ell('t', 'u', .7, .5, .016, .1)] }),
    ] },
  f15: { name: '173rd FW F-15C \'Kingsley\' WWII heritage flagship (2019)', base: 0x4b5320, belly: null, trim: 0xffd200, accent: 0xffd200, radome: 0x4b5320,
    marks: { emblem: 'nat_usw', modex: '', code: 'LA', serial: '42-38076', ink: 0xffd200 },
    layers: [
      L(0x8c8f8c, 'wing stab', { side: 'bottom' }), L(0x8c8f8c, 'fus eng', { u: [-.1, .38] }), // olive drab over neutral grey
      L(0xffd200, 'fin', { u: [.86, 1.2] }),                                             // yellow fin tips
      L(0x3c4219, 'fus wing fin', { side: 'top', k: 'blotch', p: [.25, .62], a: .5 }),   // faded OD
    ] },
  f14: { name: 'VF-31 \'Tomcatters\' final F-14 cruise, 2006 (Felix 101 CAG jet)', base: 0x9aa3ab, belly: null, trim: 0x111111, accent: 0xf2c200, radome: 0x9aa3ab,
    marks: { fin: 'none', modex: '101', code: 'AJ', serial: '164603', ink: 0x111111 },
    layers: [
      L(0xc4cbd1, 'wing stab', { side: 'bottom' }), L(0xc4cbd1, 'fus', { u: [-.1, .3] }),
      L(0x111111, 'fin'),                                                                // black CAG fins
      L(0xf2c200, 'fin', { w: [line('u+.5v', 1.0, .07)] }), L(0xf2c200, 'fin', { w: [line('u+.5v', .55, .05)] }), // yellow lightning bands
      L(0xf2c200, 'fin', { w: [ell('u', 'v', .45, .55, .13, .16)] }), L(0x111111, 'fin', { w: [ell('u', 'v', .45, .55, .1, .12)] }), L(0xf2f2f2, 'fin', { w: [ell('u', 'v', .48, .53, .04, .05)] }), // Felix roundel
      L(0x111111, 'fus', { t: [.975, 1] }),                                              // black radome tip
      L(0x111111, 'fus', { t: [.0, .08], u: [.4, 1.2] }),
    ] },
};
