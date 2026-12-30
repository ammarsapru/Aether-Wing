// Liveries: paint schemes, camouflage, insignia, fin flashes and nose art. A livery is plain data
// ({ scheme, base, c2, belly, trim, accent, camo, emblem, fin, shark, modex }), saved per aircraft and
// carried in a player's seat so other clients can paint the jet the same way. materials.js turns the
// colours into the skin shader's uniforms; models.js stamps the markings. No rendering code here.

import { AIRSHOW } from './airshow.js?v=134';

export const CAMO = [
  { id: 'none', name: 'Solid' },
  { id: 'splinter', name: 'Splinter' },
  { id: 'blotch', name: 'Woodland' },
  { id: 'digital', name: 'Digital' },
  { id: 'wave', name: 'Wave' },
  { id: 'tiger', name: 'Tiger stripes' },
  { id: 'stripes', name: 'Diagonal display stripes' },
  { id: 'finband', name: 'Tail band' },
  { id: 'noseband', name: 'Nose band' },
  { id: 'wingstripes', name: 'Wing stripes' },
  { id: 'split', name: 'Two-tone split' },
  { id: 'chevron', name: 'Chevrons' },
  { id: 'checker', name: 'Checkered tail' },
  { id: 'dorsal', name: 'Dark spine' },
  { id: 'wrap', name: 'Thunder bolt (JF-17)' },
  { id: 'pkflag', name: 'Pakistan flag crescent and star (JF-17)' },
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
  { id: 'nat_ir', name: 'National: Iran' },
  { id: 'nat_de', name: 'National: Germany' },
  { id: 'nat_tr', name: 'National: Turkey' },
  { id: 'nat_su', name: 'National: Soviet Union' },
  { id: 'nat_dew', name: 'National: Germany (1940s)' },
  { id: 'nat_usw', name: 'National: United States (1940s)' },
  { id: 'nat_ukw', name: 'National: United Kingdom (1940s)' },
  { id: 'none', name: 'None' },
];
// Each aircraft's country: its factory markings are that country's roundel and flag.
export const NATION_OF = {
  kestrel: 'usw', f86: 'us', f104: 'us', f100: 'us', p400: 'usw', a10: 'us', lance: 'us', f35: 'us', wraith: 'us', f15: 'us', f14: 'us', f18: 'us',
  me262: 'dew', bf109: 'dew', fw190: 'dew', yak3: 'su', gale: 'ukw', lightning: 'uk', hunter: 'uk', meteor: 'uk', harrier: 'uk', typhoon: 'uk', reisen: 'jp',
  mirage5: 'fr', mirage3: 'fr', mystere: 'fr', rafale: 'fr', m2k: 'fr', gripen: 'se', draken: 'se', ja37: 'se', mf1: 'fr', jaguar: 'uk', tornado: 'de', f5e: 'us', j8: 'cn', f4e: 'us', mig23: 'su', kaan: 'tr', su75: 'ru', tejas: 'in', amca: 'in', pfx: 'pk', su30: 'in', thunder: 'pk',
  mig27: 'su', mig31: 'ru', mig35: 'ru', fw190d: 'dew', zero52: 'jp', f86pk: 'pk', mig15cn: 'cn', f7pg: 'pk', j7g: 'cn', f4tr: 'tr', m5pa: 'pk', nf5: 'tr', gr4: 'uk', f16tr: 'tr', f16pk: 'pk', j11b: 'cn', jf17b2: 'pk', jf17b3: 'pk', jf17b: 'pk', j10pk: 'pk', f15ex: 'us', f14ir: 'ir', f5ir: 'ir', f5fir: 'ir', f35b: 'uk', j20s: 'cn',
  su25: 'ru', mig21: 'su', su7: 'su', mig15: 'su', mig17: 'su', mig25: 'su', mig21b: 'in', borei: 'ru', mig29: 'ru', su35: 'ru', su57: 'ru', j35: 'cn', j20: 'cn', j10: 'cn',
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
  { id: 'navy', name: 'Navy blue', base: 0x2c3f63, camo: 'none', belly: 0x8794a6, trim: 0x1c2a44, accent: 0xffd54f },
  { id: 'flanker', name: 'Flanker blue', base: 0xa9bfd4, camo: 'blotch', c2: 0x6f8fb0, belly: 0xd5e1ea, trim: 0x46668a, accent: 0xe53935 },
  { id: 'pixel', name: 'Pixel blue-grey', base: 0x8796a6, camo: 'digital', c2: 0x5a6878, belly: 0xb6c2cd, trim: 0x46525e, accent: 0xff7043 },
  { id: 'sea', name: 'Sea splinter', base: 0x5d7488, camo: 'splinter', c2: 0x3d5266, belly: 0xa9b8c4, trim: 0x2e3d4c, accent: 0xffffff },
  { id: 'sand', name: 'Sand and spinach', base: 0xb8a37a, camo: 'blotch', c2: 0x6b7350, belly: 0xc9cfcf, trim: 0x5a5040, accent: 0xffca28 },
  { id: 'aggressor', name: 'Aggressor lizard', base: 0xb9b59a, camo: 'splinter', c2: 0x5d7a8e, belly: 0xd9d7c9, trim: 0x3f4f5c, accent: 0xff5722 },
  { id: 'display', name: 'Display red and white', base: 0xf2f2f0, camo: 'stripes', c2: 0xc8102e, belly: 0xc8102e, trim: 0xc8102e, accent: 0x1f3a93, fin: 'band' },
  { id: 'royal', name: 'Royal blue and gold', base: 0x1d3f8f, camo: 'chevron', c2: 0xf2c200, belly: 0xf2c200, trim: 0xf2c200, accent: 0xffffff },
  { id: 'gold', name: 'Black and gold', base: 0x17181b, camo: 'wingstripes', c2: 0xc9a227, belly: 0x17181b, trim: 0xc9a227, accent: 0xc9a227 },
  { id: 'sakura', name: 'Sakura', base: 0xf6dbe6, camo: 'wave', c2: 0xe58bb0, belly: 0xfbeff4, trim: 0xb8457a, accent: 0xffffff },
  { id: 'violet', name: 'Midnight violet', base: 0x2d2142, camo: 'wave', c2: 0x55357c, belly: 0x1d1629, trim: 0x8e5cd9, accent: 0x7ff3ff },
  { id: 'racing', name: 'Racing green', base: 0x1f4b33, camo: 'noseband', c2: 0xf2c200, belly: 0xd8d4c4, trim: 0xf2c200, accent: 0xffffff },
  { id: 'checkmate', name: 'Checkmate tail', base: 0xb9bec3, camo: 'checker', c2: 0xc8102e, belly: 0xffffff, trim: 0xc8102e, accent: 0xffffff },
  { id: 'airshow', name: 'Air show (this jet\'s display scheme)' },
  { id: 'custom', name: 'Custom' },
];
export const schemeById = id => SCHEMES.find(s => s.id === id) ?? SCHEMES[0];
// A scheme as it applies to one type: 'airshow' is that type's own display livery (airshow.js).
export const schemeFor = (ac, id) => id === 'airshow' ? (AIRSHOW[ac.id] ? { id: 'airshow', ...AIRSHOW[ac.id], name: 'Air show: ' + AIRSHOW[ac.id].name } : SCHEMES[0]) : schemeById(id);

const COLOR_KEYS = ['base', 'c2', 'belly', 'trim', 'accent'];

// Concrete paint (colours as numbers) and marks for one aircraft type wearing livery L.
// marks only lists what the livery overrides; models.js falls back to the type's own MARKS.
export function resolveLivery(ac, L) {
  L = L ?? {};
  const S = schemeFor(ac, L.scheme ?? 'factory'), p = ac.paint;
  const pick = k => L.scheme === 'custom' ? (L[k] ?? S[k]) : S[k];
  const base = pick('base') ?? p.base;
  const fac = S.id === 'factory'; // factory: the type's own combat scheme (combat.js, merged into ac.paint)
  const camo = (L.scheme === 'custom' ? L.camo : S.camo) ?? (fac ? p.pattern : null) ?? 'none';
  const paint = {
    ...p, base,
    trim: pick('trim') ?? p.trim,
    accent: pick('accent') ?? p.accent,
    camo: CAMO_ID[camo] ?? 0,
    c2: pick('c2') ?? (fac ? p.c2 : null) ?? base,
    belly: pick('belly') ?? (fac ? p.belly : null) ?? null,
    radome: S.radome ?? null, // a scheme may paint the radome its own colour (the JF-17 flag scheme's grey nose)
  };
  // layered paint (paint.js): an air-show scheme's bands and panels; a custom livery started from an
  // air-show scheme keeps them over its own colours
  const show = S.id === 'airshow' ? S : L.scheme === 'custom' && L.fromShow ? AIRSHOW[ac.id] : null;
  if (show?.layers) paint.layers = show.layers;
  if (show?.radome != null) paint.radome = show.radome;
  const marks = {};
  const SM = S.id === 'airshow' ? S.marks ?? {} : {};
  const fin = L.fin ?? SM.fin ?? S.fin ?? 'auto', emblem = L.emblem ?? SM.emblem ?? 'nat_' + (ac.nation ?? nationOf(ac.id)), shark = L.shark ?? SM.shark ?? S.shark;
  // a national roundel picked by hand sets the country, so the fin flag follows it
  marks.nation = isNational(emblem) ? emblem.slice(4) : ac.nation ?? nationOf(ac.id);
  if (fin) marks.fin = fin;
  if (emblem) marks.emblem = emblem;
  if (shark) marks.shark = true;
  if (S.wingBolts) marks.wingBolts = true; // yellow lightning bolts on the upper wings (JF-17 flag scheme)
  for (const k of ['modex', 'code', 'serial', 'ink', 'bigNose']) if (SM[k] != null) marks[k] = SM[k]; // the display jet's own numbers
  if (L.modex) marks.modex = String(L.modex).toUpperCase().replace(/[^0-9A-Z-]/g, '').slice(0, 4);
  if (S.id !== 'factory') { marks.lowvis = SM.lowvis ?? false; marks.tint = SM.tint ?? null; } // repainted: full-colour marks in the livery's accent
  return { paint, marks };
}

// The colours a scheme shows in the editor (for 'custom' starting from the current look).
export function liveryColors(ac, L) {
  const { paint } = resolveLivery(ac, L);
  return { base: paint.base, c2: paint.c2, belly: paint.belly ?? paint.base, trim: paint.trim, accent: paint.accent };
}

// Switching to custom keeps what the jet looks like now.
export function toCustom(ac, L) {
  const S = schemeFor(ac, L?.scheme ?? 'factory'), cols = liveryColors(ac, L);
  const fromShow = L?.scheme === 'airshow' || (L?.scheme === 'custom' && !!L.fromShow);
  return { ...L, scheme: 'custom', ...cols, camo: L?.scheme === 'custom' ? (L.camo ?? 'none') : (S.camo ?? 'none'), ...(fromShow ? { fromShow: true } : {}) };
}

// Stable cache key (battle model and LOD caches).
export const liveryKey = L => !L ? '' : JSON.stringify([L.scheme, ...COLOR_KEYS.map(k => L[k] ?? null), L.camo ?? null, L.emblem ?? null, L.fin ?? null, !!L.shark, L.modex ?? null, !!L.fromShow]);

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
  if (L.fromShow === true && out.scheme === 'custom') out.fromShow = true;
  return out;
}
