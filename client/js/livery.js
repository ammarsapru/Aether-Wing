// Liveries: paint schemes, camouflage, insignia, fin flashes and nose art. A livery is plain data
// ({ scheme, base, c2, belly, trim, accent, camo, emblem, fin, shark, modex }), saved per aircraft and
// carried in a player's seat so other clients can paint the jet the same way. materials.js turns the
// colours into the skin shader's uniforms; models.js stamps the markings. No rendering code here.

export const CAMO = [
  { id: 'none', name: 'Solid' },
  { id: 'splinter', name: 'Splinter' },
  { id: 'blotch', name: 'Woodland' },
  { id: 'digital', name: 'Digital' },
  { id: 'wave', name: 'Wave' },
  { id: 'tiger', name: 'Tiger stripes' },
];
export const CAMO_ID = Object.fromEntries(CAMO.map((c, i) => [c.id, i]));

// Original symbols, plus real national markings as an opt-in choice (drawn in their own colours).
export const EMBLEMS = [
  { id: 'emblem', name: 'Winged chevron' },
  { id: 'star4', name: 'Compass star' },
  { id: 'trident', name: 'Trident' },
  { id: 'skull', name: 'Winged skull' },
  { id: 'firebird', name: 'Firebird' },
  { id: 'nat_us', name: 'National: United States' },
  { id: 'nat_ru', name: 'National: Russia' },
  { id: 'nat_cn', name: 'National: China' },
  { id: 'nat_fr', name: 'National: France' },
  { id: 'nat_uk', name: 'National: United Kingdom' },
  { id: 'nat_se', name: 'National: Sweden' },
  { id: 'nat_in', name: 'National: India' },
  { id: 'nat_jp', name: 'National: Japan' },
  { id: 'nat_pk', name: 'National: Pakistan' },
  { id: 'nat_de', name: 'National: Germany' },
  { id: 'nat_tr', name: 'National: Turkey' },
  { id: 'none', name: 'None' },
];
// Each aircraft's country: its factory markings are that country's roundel and flag.
export const NATION_OF = {
  kestrel: 'us', f86: 'us', f104: 'us', f100: 'us', p400: 'us', a10: 'us', lance: 'us', f35: 'us', wraith: 'us', f15: 'us', f14: 'us', f18: 'us',
  me262: 'de', bf109: 'de', fw190: 'de', yak3: 'ru', gale: 'uk', lightning: 'uk', hunter: 'uk', meteor: 'uk', harrier: 'uk', typhoon: 'uk', reisen: 'jp',
  mirage5: 'fr', mirage3: 'fr', mystere: 'fr', rafale: 'fr', m2k: 'fr', gripen: 'se', draken: 'se', ja37: 'se', mf1: 'fr', jaguar: 'uk', tornado: 'de', f5e: 'us', j8: 'cn', f4e: 'us', mig23: 'ru', kaan: 'tr', su75: 'ru', tejas: 'in', amca: 'in', pfx: 'pk', su30: 'in', thunder: 'pk',
  su25: 'ru', mig21: 'ru', su7: 'ru', mig15: 'ru', mig17: 'ru', mig25: 'ru', mig21b: 'in', borei: 'ru', mig29: 'ru', su35: 'ru', su57: 'ru', j35: 'cn', j20: 'cn', j10: 'cn',
};
export const nationOf = id => NATION_OF[id] ?? 'us';
export const isNational = id => /^nat_/.test(id ?? '');
export const FINS = [
  { id: 'band', name: 'Chevron band' },
  { id: 'stripes', name: 'Stripes' },
  { id: 'bolt', name: 'Lightning bolt' },
  { id: 'checker', name: 'Checkers' },
  { id: 'bar', name: 'Thin bar' },
  { id: 'flag', name: 'National flag (matches the emblem)' },
  { id: 'none', name: 'None' },
];

// Preset schemes. 'factory' keeps each type's own paint and marks; the rest repaint any aircraft.
// c2: camouflage second colour, belly: underside (counter-shading).
export const SCHEMES = [
  { id: 'factory', name: 'Factory' },
  { id: 'ghost', name: 'Ghost grey', base: 0x8f99a3, camo: 'none', belly: 0xb4bcc4, trim: 0x6d7884, accent: 0x4fc3f7 },
  { id: 'compass', name: 'Compass splinter', base: 0x9aa4ad, camo: 'splinter', c2: 0x76828d, belly: 0xbac2c9, trim: 0x5d6873, accent: 0x4fc3f7 },
  { id: 'euro', name: 'Euro green', base: 0x8d9677, camo: 'splinter', c2: 0x5c6649, belly: 0xa9b0a3, trim: 0x4a5340, accent: 0xffca28 },
  { id: 'woodland', name: 'Woodland', base: 0x6f7a55, camo: 'blotch', c2: 0x3e4530, belly: 0x9aa08c, trim: 0x3e4530, accent: 0xffb74d },
  { id: 'desert', name: 'Desert', base: 0xc9b38a, camo: 'blotch', c2: 0x9a7650, belly: 0xd8d0bd, trim: 0x8a6a48, accent: 0xff7043 },
  { id: 'arctic', name: 'Arctic', base: 0xe9edf0, camo: 'digital', c2: 0x9aa6b0, belly: 0xf2f4f5, trim: 0x7d8a96, accent: 0xe53935 },
  { id: 'sky', name: 'Sky wave', base: 0xc5dbea, camo: 'wave', c2: 0x6f9cc6, belly: 0xdfeaf2, trim: 0x4f7aa8, accent: 0x4fc3f7 },
  { id: 'night', name: 'Night raider', base: 0x2b3038, camo: 'none', belly: 0x22262c, trim: 0x3b4148, accent: 0xe53935 },
  { id: 'tiger', name: 'Tiger meet', base: 0xe0a526, camo: 'tiger', c2: 0x1d1d1d, belly: 0xe9d9b0, trim: 0x1d1d1d, accent: 0xf5f5f5, fin: 'stripes' },
  { id: 'ace', name: 'Crimson ace', base: 0xe6e6e3, camo: 'wave', c2: 0xb71c1c, belly: 0xefefec, trim: 0xb71c1c, accent: 0xffd54f, fin: 'bolt', shark: true },
  { id: 'custom', name: 'Custom' },
];
export const schemeById = id => SCHEMES.find(s => s.id === id) ?? SCHEMES[0];

const COLOR_KEYS = ['base', 'c2', 'belly', 'trim', 'accent'];

// Concrete paint (colours as numbers) and marks for one aircraft type wearing livery L.
// marks only lists what the livery overrides; models.js falls back to the type's own MARKS.
export function resolveLivery(ac, L) {
  L = L ?? {};
  const S = schemeById(L.scheme ?? 'factory'), p = ac.paint;
  const pick = k => L.scheme === 'custom' ? (L[k] ?? S[k]) : S[k];
  const base = pick('base') ?? p.base;
  const camo = (L.scheme === 'custom' ? L.camo : S.camo) ?? 'none';
  const paint = {
    ...p, base,
    trim: pick('trim') ?? p.trim,
    accent: pick('accent') ?? p.accent,
    camo: CAMO_ID[camo] ?? 0,
    c2: pick('c2') ?? base,
    belly: pick('belly') ?? null,
  };
  const marks = {};
  const fin = L.fin ?? S.fin ?? 'flag', emblem = L.emblem ?? 'nat_' + (ac.nation ?? nationOf(ac.id)), shark = L.shark ?? S.shark;
  // a national roundel picked by hand sets the country, so the fin flag follows it
  marks.nation = isNational(emblem) ? emblem.slice(4) : ac.nation ?? nationOf(ac.id);
  if (fin) marks.fin = fin;
  if (emblem) marks.emblem = emblem;
  if (shark) marks.shark = true;
  if (L.modex) marks.modex = String(L.modex).toUpperCase().replace(/[^0-9A-Z-]/g, '').slice(0, 4);
  if (S.id !== 'factory') { marks.lowvis = false; marks.tint = null; } // repainted: full-colour marks in the livery's accent
  return { paint, marks };
}

// The colours a scheme shows in the editor (for 'custom' starting from the current look).
export function liveryColors(ac, L) {
  const { paint } = resolveLivery(ac, L);
  return { base: paint.base, c2: paint.c2, belly: paint.belly ?? paint.base, trim: paint.trim, accent: paint.accent };
}

// Switching to custom keeps what the jet looks like now.
export function toCustom(ac, L) {
  const S = schemeById(L?.scheme ?? 'factory'), cols = liveryColors(ac, L);
  return { ...L, scheme: 'custom', ...cols, camo: L?.scheme === 'custom' ? (L.camo ?? 'none') : (S.camo ?? 'none') };
}

// Stable cache key (battle model and LOD caches).
export const liveryKey = L => !L ? '' : JSON.stringify([L.scheme, ...COLOR_KEYS.map(k => L[k] ?? null), L.camo ?? null, L.emblem ?? null, L.fin ?? null, !!L.shark, L.modex ?? null]);

// Sanitise a livery received from the network or an old save.
export function cleanLivery(L) {
  if (!L || typeof L !== 'object') return null;
  const out = { scheme: SCHEMES.some(s => s.id === L.scheme) ? L.scheme : 'factory' };
  for (const k of COLOR_KEYS) if (Number.isFinite(L[k])) out[k] = Math.max(0, Math.min(0xffffff, L[k] | 0));
  if (CAMO_ID[L.camo] != null) out.camo = L.camo;
  if (EMBLEMS.some(e => e.id === L.emblem)) out.emblem = L.emblem;
  if (FINS.some(f => f.id === L.fin)) out.fin = L.fin;
  if (typeof L.shark === 'boolean') out.shark = L.shark;
  if (typeof L.modex === 'string' && L.modex) out.modex = L.modex.slice(0, 4);
  return out;
}
