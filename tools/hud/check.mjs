// Every aircraft must have its own HUD entry, and no two may match, even with colour ignored.
//   node tools/hud/check.mjs
import { AIRCRAFT } from '../../client/js/data.js';
import { HUDS, hudStyle } from '../../client/js/hudstyle.js';
const bad = [], seen = new Map(), COLOUR = new Set(['col', 'sightCol', 'ink', 'paint', 'face', 'note', 'ref', 'nation', 'panel', 'scope']);
const strip = v => Array.isArray(v) ? v.map(strip) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => !COLOUR.has(k)).map(([k, w]) => [k, strip(w)])) : v;
for (const a of AIRCRAFT) {
  if (!HUDS[a.id]) { bad.push(`${a.id}: no entry`); continue; }
  const S = hudStyle(a), k = JSON.stringify(strip(S));
  for (const f of ['sight', 'ladder', 'spd', 'alt', 'hdg', 'blk', 'ex', 'glass', 'panel', 'scope', 'ref']) if (S[f] == null) bad.push(`${a.id}: missing ${f}`);
  if (seen.has(k)) bad.push(`${a.id}: same symbols as ${seen.get(k)}`); else seen.set(k, a.id);
}
for (const id in HUDS) if (!AIRCRAFT.some(a => a.id === id)) bad.push(`${id}: not an aircraft`);
const refs = {}; for (const id in HUDS) (refs[HUDS[id].ref] ??= []).push(id);
for (const r in refs) console.log(r.padEnd(5), refs[r].length, refs[r].join(' '));
console.log(bad.length ? bad.join('\n') : `${seen.size} aircraft, all different`); process.exit(bad.length ? 1 : 0);
