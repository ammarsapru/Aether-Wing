// Per-pilot battle statistics and the scoreboard.
// The counters are plain data on each plane (p.sc), filled in by the simulation (battle.js / arms.js) and
// safe for a match server; the drawing functions below only read them.

export const newSc = () => ({
  gunShots: 0, gunHitsAir: 0, gunHitsGnd: 0,     // gun rounds fired, rounds that hit aircraft / ground units
  aamShots: 0, aamHits: 0,                        // air-to-air missiles launched, missiles that hit an aircraft
  rktShots: 0, rktHits: 0,                        // rockets fired, rockets that hit anything
  agShots: 0, agHits: 0,                          // bombs / guided ground stores released, stores that hit a unit
  dmgDealt: 0, dmgTaken: 0,
  kGun: 0, kAam: 0, kRkt: 0, kAg: 0,              // air kills by weapon
  flares: 0, evaded: 0,                           // countermeasure presses, missiles aimed at you that missed
  time: 0, maxG: 0, topSpd: 0,                    // seconds airborne alive, peak load factor, top speed (m/s)
});

// Points for the ranking: air kills weigh most, then ground kills and assists.
export const PTS = { air: 100, ground: 50, assist: 40 };
export const points = p => (p.kills || 0) * PTS.air + (p.gKills || 0) * PTS.ground + (p.assists || 0) * PTS.assist;

const hits = (n, of, what) => `${n} ${n === 1 ? 'hit' : 'hits'} of ${of} ${what}`;
const pct = (a, b) => b > 0 ? Math.round(100 * a / b) + '%' : '—';
export function accuracy(sc) {
  const gunHits = sc.gunHitsAir + sc.gunHitsGnd, hits = gunHits + sc.aamHits + sc.rktHits + sc.agHits;
  const shots = sc.gunShots + sc.aamShots + sc.rktShots + sc.agShots;
  return { gun: pct(gunHits, sc.gunShots), aam: pct(sc.aamHits, sc.aamShots), rkt: pct(sc.rktHits, sc.rktShots), ag: pct(sc.agHits, sc.agShots), all: pct(hits, shots) };
}

// One row per pilot, best first (plain data: also what the results screen shows).
export function boardRows(planes) {
  return planes.filter(p => p.sc).map(p => ({
    name: p.name, team: p.team, me: !!p.isPlayer, ac: p.ac.name, air: p.kills || 0, gnd: p.gKills || 0, ast: p.assists || 0, dth: p.deaths || 0,
    acc: accuracy(p.sc).all, dmg: Math.round(p.sc.dmgDealt), pts: points(p),
  })).sort((a, b) => b.pts - a.pts || b.air - a.air || a.dth - b.dth);
}
// The player's own breakdown: [label, value] pairs.
export function detail(p) {
  const s = p.sc, A = accuracy(s), m = Math.floor(s.time / 60), sec = Math.floor(s.time % 60);
  return [
    ['Air-to-air kills', `${p.kills || 0}  (guns ${s.kGun} · missiles ${s.kAam} · rockets ${s.kRkt} · bombs ${s.kAg})`],
    ['Air-to-ground kills', `${p.gKills || 0}`],
    ['Assists', `${p.assists || 0}`], ['Times shot down', `${p.deaths || 0}`],
    ['Overall accuracy', A.all],
    ['Guns', `${A.gun}  (${hits(s.gunHitsAir + s.gunHitsGnd, s.gunShots, 'rounds')} · ${s.gunHitsAir} on aircraft, ${s.gunHitsGnd} on ground)`],
    ['Air-to-air missiles', `${A.aam}  (${hits(s.aamHits, s.aamShots, 'fired')})`],
    ['Rockets', `${A.rkt}  (${hits(s.rktHits, s.rktShots, 'fired')})`],
    ['Bombs and guided stores', `${A.ag}  (${hits(s.agHits, s.agShots, 'released')})`],
    ['Damage dealt / taken', `${Math.round(s.dmgDealt)} / ${Math.round(s.dmgTaken)}`],
    ['Missiles evaded', `${s.evaded}`], ['Countermeasure releases', `${s.flares}`],
    ['Time in the air', `${m}:${String(sec).padStart(2, '0')}`],
    ['Top speed · peak G', `${Math.round(s.topSpd * 3.6)} km/h · ${s.maxG.toFixed(1)} G`],
    ['Score', `${points(p)} pts`],
  ];
}
// Cache key: the board only redraws when a number on it changes.
export const boardKey = planes => planes.map(p => p.sc ? `${p.kills}.${p.gKills || 0}.${p.assists}.${p.deaths}.${p.sc.gunHitsAir + p.sc.gunHitsGnd + p.sc.aamHits + p.sc.rktHits + p.sc.agHits}.${p.sc.gunShots + p.sc.aamShots + p.sc.rktShots + p.sc.agShots}.${Math.round(p.sc.dmgDealt)}` : '').join('|');

// ---------- drawing (HUD canvas, held key) ----------
const TC = ['#5fb4ff', '#ff4d5e'];
export function drawBoard(c, W, H, planes, player) {
  const rows = boardRows(planes), cols = [['Pilot', 0], ['Aircraft', 150], ['Air', 320], ['Gnd', 360], ['Ast', 400], ['Dth', 440], ['Acc', 490], ['Dmg', 545], ['Pts', 600]];
  const bw = 640, mine = detail(player), lh = 19;
  // as many pilots per team as fit on the screen, best first; your own row always shows
  const fit = Math.max(3, Math.min(10, Math.floor((H - 40 - 64 - 2 * lh - mine.length * 17 - 40) / lh / 2)));
  const teams = [0, 1].map(t => { const all = rows.filter(r => r.team === t), top = all.slice(0, fit), me = all.find(r => r.me); if (me && !top.includes(me)) top[fit - 1] = me; return top; });
  const bh = 64 + (teams[0].length + teams[1].length + 2) * lh + mine.length * 17 + 40;
  const x = Math.round(W / 2 - bw / 2), y = Math.round(Math.max(20, H / 2 - bh / 2));
  c.save(); c.shadowBlur = 0;
  c.fillStyle = 'rgba(4,10,18,.86)'; c.fillRect(x - 16, y - 16, bw + 32, bh + 16);
  c.strokeStyle = 'rgba(159,212,255,.35)'; c.lineWidth = 1; c.strokeRect(x - 16, y - 16, bw + 32, bh + 16);
  c.textBaseline = 'middle'; c.textAlign = 'left';
  c.font = '700 16px "Chakra Petch",system-ui'; c.fillStyle = '#9fd4ff'; c.fillText('SCOREBOARD', x, y + 4);
  c.font = '500 11px "Chakra Petch",system-ui'; c.fillStyle = 'rgba(255,255,255,.55)';
  c.fillText('Air / Gnd: kills of aircraft / ground units · Ast: assists · Dth: shot down · Acc: hits per shot fired, all weapons · Dmg: damage dealt', x, y + 24);
  let yy = y + 48;
  c.font = '600 11px "Chakra Petch",system-ui'; c.fillStyle = 'rgba(255,255,255,.6)';
  for (const [t, cx] of cols) { c.textAlign = cx >= 320 ? 'right' : 'left'; c.fillText(t, x + cx + (cx >= 320 ? 30 : 0), yy); }
  for (const T of [0, 1]) {
    yy += lh * .6;
    for (const r of teams[T]) {
      yy += lh;
      if (r.me) { c.fillStyle = 'rgba(255,211,77,.14)'; c.fillRect(x - 6, yy - lh / 2, bw + 12, lh); }
      c.fillStyle = TC[T]; c.fillRect(x - 6, yy - 6, 3, 12);
      c.font = (r.me ? '700' : '500') + ' 12px "Chakra Petch",system-ui'; c.fillStyle = r.me ? '#ffd34d' : '#e6f2ff';
      const v = [r.name, r.ac, r.air, r.gnd, r.ast, r.dth, r.acc, r.dmg, r.pts];
      cols.forEach(([, cx], i) => { c.textAlign = cx >= 320 ? 'right' : 'left'; c.fillText(String(v[i]).slice(0, i < 2 ? 20 : 8), x + cx + (cx >= 320 ? 30 : 0), yy); });
    }
  }
  yy += lh * 1.4;
  c.textAlign = 'left'; c.font = '700 13px "Chakra Petch",system-ui'; c.fillStyle = '#9fd4ff'; c.fillText('YOUR SORTIE', x, yy);
  c.font = '500 12px "Chakra Petch",system-ui';
  for (const [k, v] of mine) { yy += 17; c.fillStyle = 'rgba(255,255,255,.6)'; c.fillText(k, x, yy); c.fillStyle = '#e6f2ff'; c.fillText(v, x + 190, yy); }
  c.restore();
}

// ---------- results screen (HTML) ----------
const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
export function boardHTML(board) {
  if (!board) return '';
  const head = '<tr><th>Pilot</th><th>Aircraft</th><th>Air</th><th>Gnd</th><th>Ast</th><th>Dth</th><th>Acc</th><th>Dmg</th><th>Pts</th></tr>';
  const row = r => `<tr class="${r.me ? 'me' : ''}"><td><i style="background:${TC[r.team]}"></i>${esc(r.name)}</td><td>${esc(r.ac)}</td><td>${r.air}</td><td>${r.gnd}</td><td>${r.ast}</td><td>${r.dth}</td><td>${r.acc}</td><td>${r.dmg}</td><td>${r.pts}</td></tr>`;
  return `<details class="board" open><summary>Your sortie</summary><div class="bdet">${board.mine.map(([k, v]) => `<span>${esc(k)}</span><b>${esc(v)}</b>`).join('')}</div></details>`
    + `<details class="board"><summary>Scoreboard</summary><table>${head}${board.rows.map(row).join('')}</table></details>`;
}
