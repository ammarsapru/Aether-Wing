// Each aircraft's factory paint: the scheme its air force flies it in on operations, top to bottom.
// base: the main upper colour, c2: the camouflage second colour, belly: the underside (null when the
// scheme wraps round), pattern: a camouflage pattern from livery.js CAMO. Colours are approximations of
// the real paints (US FS 595 greys, RAF, Russian, Chinese and Luftwaffe paints) as they look in daylight.
// data.js merges these into each aircraft's paint; the paint shop still repaints any aircraft.

// US greys (FS 595)
const FS36118 = 0x4e5459, FS36170 = 0x5c6267, FS36176 = 0x5d646b, FS36251 = 0x8a9199, FS36270 = 0x8e979e,
  FS36320 = 0x838a91, FS36375 = 0xa3a9ae, FS36622 = 0xd2d2cb, FS30219 = 0xa2805a, FS34079 = 0x3d4935, FS34102 = 0x5b6a42;

export const COMBAT = {
  // ---- United States ----
  kestrel: { base: 0xc0c7cc, pattern: 'none' }, // natural metal
  p400: { base: 0x5a5d3a, belly: 0x9a9d99, pattern: 'none' }, // olive drab over neutral grey
  f86: { base: 0xc5cbd0, pattern: 'none' },
  f100: { base: 0xc2c8cd, pattern: 'none' },
  f104: { base: 0xbfc5ca, pattern: 'none' },
  f4e: { base: FS30219, c2: FS34079, belly: FS36622, pattern: 'blotch' }, // SEA tan / greens over light grey
  f5e: { base: 0x9aa2a8, c2: 0x737c84, belly: 0xb8bfc4, pattern: 'wave' }, // "Ghost" two-tone grey
  a10: { base: FS36270, c2: FS36118, pattern: 'blotch' }, // Compass Ghost two-tone
  lance: { base: FS36270, c2: FS36118, belly: FS36375, pattern: 'dorsal' }, // Hill grey II
  f15: { base: FS36251, c2: FS36176, pattern: 'blotch' }, // Mod Eagle
  f14: { base: FS36320, belly: FS36375, pattern: 'none' }, // TPS
  f18: { base: FS36320, belly: FS36375, pattern: 'none' }, // TPS
  wraith: { base: FS36170, c2: 0x4c5156, pattern: 'splinter' },
  f35: { base: FS36170, pattern: 'none' }, // Have Glass
  // ---- Turkey, Pakistan (US types in their colours) ----
  f16tr: { base: FS36270, c2: FS36118, belly: FS36375, pattern: 'dorsal' },
  f16pk: { base: FS36270, c2: FS36118, belly: FS36375, pattern: 'dorsal' },
  f4tr: { base: 0x7b858c, c2: 0x5a636a, belly: 0x9ba3a9, pattern: 'wave' }, // 2020 Terminator grey
  nf5: { base: 0x8a7a55, c2: 0x4b5638, belly: 0xb9bfc0, pattern: 'blotch' },
  f86pk: { base: 0xc8ccd0, pattern: 'none' },
  // ---- United Kingdom ----
  gale: { base: 0x6b7276, c2: 0x3f4a33, belly: 0xa3a8a6, pattern: 'wave' }, // ocean grey / dark green, sea grey belly
  meteor: { base: 0xbfc4c6, pattern: 'none' }, // high-speed silver
  hunter: { base: 0x5b6460, c2: 0x3e4733, belly: 0xc3c7c9, pattern: 'wave' }, // dark sea grey / dark green, silver belly
  lightning: { base: 0xc3c9cc, pattern: 'none' },
  harrier: { base: 0x5a625d, c2: 0x3e4733, pattern: 'wave' }, // wraparound green / grey
  jaguar: { base: 0x5a625d, c2: 0x3e4733, pattern: 'wave' },
  gr4: { base: 0x6a7174, pattern: 'none' }, // dark camouflage grey
  typhoon: { base: 0x9ca3a8, belly: 0xadb3b7, pattern: 'none' }, // light aircraft grey
  f35b: { base: FS36170, pattern: 'none' },
  // ---- France ----
  mystere: { base: 0xbfc5ca, pattern: 'none' },
  mirage3: { base: 0xb7bec3, pattern: 'none' },
  mirage5: { base: 0xa8946a, c2: 0x6b6a45, belly: 0xc8ccc6, pattern: 'blotch' },
  m5pa: { base: 0x8a7a55, c2: 0x5c6342, belly: 0xb9bfc0, pattern: 'blotch' },
  mf1: { base: 0x8a96a2, c2: 0x5f6c79, belly: 0xb9c0c5, pattern: 'wave' }, // air superiority blue-grey
  m2k: { base: 0x8a9cb0, c2: 0x6d7f93, pattern: 'blotch' }, // two-tone blue-grey
  rafale: { base: 0x6b737b, belly: 0x8b9399, pattern: 'none' }, // Rafale grey
  // ---- Germany ----
  bf109: { base: 0x6c7173, c2: 0x4f5558, belly: 0xa9b8c2, pattern: 'splinter' }, // RLM 74/75 over 76
  fw190: { base: 0x6c7173, c2: 0x4f5558, belly: 0xa9b8c2, pattern: 'splinter' },
  fw190d: { base: 0x5f6043, c2: 0x45503a, belly: 0xb6c0bf, pattern: 'splinter' }, // RLM 81/82 over 76
  me262: { base: 0x66674a, c2: 0x4a5a3e, belly: 0xb4bfc1, pattern: 'wave' },
  tornado: { base: 0x5b6150, c2: 0x3c4235, belly: 0x7d8584, pattern: 'splinter' }, // Norm 83
  // ---- Sweden ----
  draken: { base: 0x6e7a52, c2: 0x3c4430, belly: 0xa7aea9, pattern: 'splinter' },
  ja37: { base: 0x6e7a52, c2: 0x3c4430, belly: 0xa7aea9, pattern: 'splinter' }, // Fields-and-meadows splinter
  gripen: { base: 0x8d969d, belly: 0x9da5ab, pattern: 'none' },
  // ---- Japan ----
  reisen: { base: 0xc2bfa3, pattern: 'none' }, // ameiro grey
  zero52: { base: 0x3f4a2e, belly: 0xb5b19c, pattern: 'none' },
  // ---- Soviet Union / Russia ----
  yak3: { base: 0x7d8790, c2: 0x5d6670, belly: 0xa9bcc8, pattern: 'splinter' }, // AMT-11/12 over AMT-7
  mig15: { base: 0xbcc2c7, pattern: 'none' },
  mig17: { base: 0xb4bbc1, pattern: 'none' },
  mig21: { base: 0xb9c0c6, pattern: 'none' },
  su7: { base: 0xb9c0c6, pattern: 'none' },
  mig23: { base: 0x8d958c, c2: 0x5e6a52, belly: 0xa9bcc8, pattern: 'blotch' },
  mig27: { base: 0xa08b60, c2: 0x55603f, belly: 0xa9bcc8, pattern: 'blotch' },
  mig25: { base: 0xa9b0b5, pattern: 'none' },
  mig31: { base: 0x8b949b, c2: 0x6c767e, belly: 0xb2bac0, pattern: 'wave' },
  su25: { base: 0xa08b60, c2: 0x5f6b45, belly: 0x9fb6c9, pattern: 'blotch' }, // sand / green / brown, blue belly
  borei: { base: 0xa9bccb, c2: 0x7b93a8, belly: 0xc9d4dc, pattern: 'blotch' }, // Flanker blue three-tone
  mig29: { base: 0x9fa9ad, c2: 0x737f86, belly: 0xbac6cc, pattern: 'blotch' }, // Fulcrum grey-green
  mig35: { base: 0x8a95a3, c2: 0x5d6979, belly: 0xb2bdc7, pattern: 'splinter' },
  su35: { base: 0x7c8a98, c2: 0x5a6878, belly: 0xb6c3cd, pattern: 'wave' }, // Su-35S two-tone grey-blue
  su57: { base: 0x8392a1, c2: 0x5c6b7a, belly: 0xa8b5c0, pattern: 'digital' }, // pixel grey-blue
  su75: { base: 0x8d959c, c2: 0x6b737a, pattern: 'digital' },
  // ---- India ----
  mig21b: { base: 0x8a959d, c2: 0x5f6a73, pattern: 'blotch' },
  su30: { base: 0x868d91, c2: 0x5d6468, pattern: 'splinter' }, // IAF two-tone grey splinter
  tejas: { base: 0x949da4, belly: 0xaab2b8, pattern: 'none' },
  amca: { base: 0x6e767d, pattern: 'none' },
  // ---- China ----
  mig15cn: { base: 0xc3c6c9, pattern: 'none' },
  j7g: { base: 0xa4adb4, belly: 0xb7bfc5, pattern: 'none' },
  j8: { base: 0x8f9aa2, belly: 0xadb6bd, pattern: 'none' },
  j11b: { base: 0x9fb0c0, c2: 0x6f8399, belly: 0xc3ced8, pattern: 'blotch' },
  j10: { base: 0x8e9aa4, c2: 0x6f7b86, belly: 0xb0bac2, pattern: 'wave' },
  // ---- Iran (IRIAF): the "Asia Minor" desert scheme, sand and brown over light grey
  f14ir: { base: 0xb59b6e, c2: 0x6e5236, belly: 0xb9c0c4, pattern: 'blotch' },
  f5ir: { base: 0xb39a70, c2: 0x6a5538, belly: 0xbcc2c5, pattern: 'blotch' },
  f5fir: { base: 0xb39a70, c2: 0x6a5538, belly: 0xbcc2c5, pattern: 'blotch' },
  f15ex: { base: FS36251, c2: FS36176, pattern: 'blotch' }, // Mod Eagle greys
  j10pk: { base: 0x9aa4aa, c2: 0x737e86, belly: 0xb6bec4, pattern: 'wave' }, // PAF two-tone grey
  j20: { base: 0x5b6167, belly: 0x6b7178, pattern: 'none' },
  j20s: { base: 0x5b6167, belly: 0x6b7178, pattern: 'none' },
  j35: { base: 0x6f787f, pattern: 'none' },
  // ---- Pakistan ----
  thunder: { base: 0xadb5ba, c2: 0x6f777d, belly: 0xb4bbc0, pattern: 'wrap' }, // PAF light grey with the grey Thunder bolt along the nose
  jf17b: { base: 0x8f989d, c2: 0x5a6268, belly: 0x9ea6ab, pattern: 'wrap' },
  jf17b2: { base: 0x868f95, c2: 0x545c62, belly: 0x9aa2a7, pattern: 'wrap' }, // Block II: the darker all-over Thunder grey
  jf17b3: { base: 0x848d93, c2: 0x50585e, belly: 0x959da2, pattern: 'wrap' },
  f7pg: { base: 0x9aa3a9, belly: 0xb4bbc0, pattern: 'none' },
  pfx: { base: 0x6e767d, pattern: 'none' },
  // ---- Turkey ----
  kaan: { base: 0x7a838b, pattern: 'none' },
};
