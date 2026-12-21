// Medals: earned in the air for feats beyond a plain kill, each with its own XP. The battle reports events
// to a MedalTracker, which awards medals, queues their pop-ups and totals their XP for the results screen.
// main.js keeps the career count of each medal in the save and shows them in the medal case.

// tier sets the metal of the disc; rib is the ribbon, left to right; g is the emblem on the disc
export const MEDALS = [
  { id: 'firstBlood', name: 'First Blood', desc: 'Score the first kill of the match.', xp: 50, tier: 'bronze', rib: ['#7a0f1c', '#e33b4b', '#7a0f1c'], g: 'drop' },
  { id: 'double', name: 'Double Kill', desc: 'Down two enemies within 10 seconds.', xp: 50, tier: 'silver', rib: ['#1d3a7a', '#ffffff', '#1d3a7a'], g: 'two' },
  { id: 'triple', name: 'Triple Kill', desc: 'Down three enemies within 10 seconds.', xp: 100, tier: 'gold', rib: ['#1d3a7a', '#ffd23d', '#1d3a7a'], g: 'three' },
  { id: 'spree', name: 'Killing Spree', desc: 'Three kills without being shot down.', xp: 75, tier: 'silver', rib: ['#5a1a7a', '#c48cff', '#5a1a7a'], g: 'star' },
  { id: 'ace', name: 'Ace in a Day', desc: 'Five kills without being shot down.', xp: 150, tier: 'gold', rib: ['#0d4a2a', '#ffd23d', '#c8102e', '#ffd23d', '#0d4a2a'], g: 'ace' },
  { id: 'legend', name: 'Legend', desc: 'Ten kills without being shot down.', xp: 300, tier: 'gold', rib: ['#111', '#ffd23d', '#111', '#ffd23d', '#111'], g: 'crown' },
  { id: 'guns', name: 'Guns Guns Guns', desc: 'Shoot an enemy jet down with the cannon.', xp: 30, tier: 'bronze', rib: ['#4a3a1a', '#d9a441', '#4a3a1a'], g: 'gun' },
  { id: 'longShot', name: 'Long Shot', desc: 'Missile kill from more than 5 km away.', xp: 50, tier: 'silver', rib: ['#0b4f6c', '#6fd3ff', '#0b4f6c'], g: 'scope' },
  { id: 'closeCall', name: 'Close Call', desc: 'Defeat a missile fired at you.', xp: 25, tier: 'bronze', rib: ['#6c4a0b', '#ffb03d', '#6c4a0b'], g: 'flare' },
  { id: 'payback', name: 'Payback', desc: 'Down the pilot who last shot you down.', xp: 50, tier: 'bronze', rib: ['#3a0b0b', '#ff5a3d', '#3a0b0b'], g: 'arrows' },
  { id: 'ironWill', name: 'Iron Will', desc: 'Score a kill with your hull below 25%.', xp: 60, tier: 'silver', rib: ['#2b2b2b', '#c8102e', '#2b2b2b'], g: 'heart' },
  { id: 'guardian', name: 'Guardian Angel', desc: 'Down an enemy that just hit a wingman.', xp: 40, tier: 'bronze', rib: ['#0b3a6c', '#ffffff', '#0b3a6c'], g: 'wings' },
  { id: 'striker', name: 'Strike Package', desc: 'Destroy five ground targets in one match.', xp: 100, tier: 'silver', rib: ['#3d4a1a', '#a8c34a', '#3d4a1a'], g: 'bomb' },
  { id: 'conqueror', name: 'Conqueror', desc: 'Capture three zones in one match.', xp: 75, tier: 'silver', rib: ['#1a4a4a', '#4ad6c3', '#1a4a4a'], g: 'flag' },
  { id: 'topGun', name: 'Top Gun', desc: 'Most kills in the match (at least three).', xp: 150, tier: 'gold', rib: ['#7a5a0b', '#ffd23d', '#ffffff', '#ffd23d', '#7a5a0b'], g: 'star' },
  { id: 'flawless', name: 'Flawless', desc: 'Win with a kill and without being shot down.', xp: 100, tier: 'gold', rib: ['#ffffff', '#6fd3ff', '#ffffff'], g: 'shield' },
];
export const medalById = id => MEDALS.find(m => m.id === id);

const METAL = { bronze: ['#f0b27a', '#b06a2c', '#6e3e14'], silver: ['#ffffff', '#b9c3cc', '#6b7680'], gold: ['#fff3b0', '#f2b81c', '#8a5a00'] };

// Draw a medal (ribbon + disc + emblem) with its top-left at x, y in a box s wide and 1.35 s tall.
export function drawMedal(c, m, x, y, s) {
  c.save(); c.translate(x, y);
  const rw = s * .56, rh = s * .5, rx = (s - rw) / 2;
  // ribbon: vertical stripes, a V cut at the bottom
  c.save(); c.beginPath(); c.moveTo(rx, 0); c.lineTo(rx + rw, 0); c.lineTo(rx + rw, rh); c.lineTo(s / 2, rh + s * .12); c.lineTo(rx, rh); c.closePath(); c.clip();
  const n = m.rib.length; m.rib.forEach((col, i) => { c.fillStyle = col; c.fillRect(rx + rw * i / n, 0, rw / n + .5, rh + s * .2); });
  c.restore();
  // disc
  const cx = s / 2, cy = rh + s * .36, r = s * .36, M = METAL[m.tier];
  const gr = c.createRadialGradient(cx - r * .35, cy - r * .4, r * .1, cx, cy, r);
  gr.addColorStop(0, M[0]); gr.addColorStop(.6, M[1]); gr.addColorStop(1, M[2]);
  c.fillStyle = gr; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
  c.lineWidth = Math.max(1, s * .035); c.strokeStyle = M[2]; c.stroke();
  c.beginPath(); c.arc(cx, cy, r * .8, 0, Math.PI * 2); c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = Math.max(1, s * .02); c.stroke();
  // emblem
  c.translate(cx, cy); const e = r * .55; c.fillStyle = M[2]; c.strokeStyle = M[2]; c.lineWidth = Math.max(1.2, s * .05); c.lineCap = 'round'; c.lineJoin = 'round';
  const star = (R, k = .45) => { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? R * k : R; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } c.closePath(); c.fill(); };
  const txt = (t, h) => { c.font = `800 ${h}px "Chakra Petch",system-ui,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, 0, h * .06); };
  switch (m.g) {
    case 'star': star(e); break;
    case 'two': txt('2', e * 1.7); break;
    case 'three': txt('3', e * 1.7); break;
    case 'ace': txt('A', e * 1.6); break;
    case 'drop': c.beginPath(); c.moveTo(0, -e); c.quadraticCurveTo(e * .9, e * .1, 0, e * .8); c.quadraticCurveTo(-e * .9, e * .1, 0, -e); c.fill(); break;
    case 'crown': c.beginPath(); c.moveTo(-e, e * .6); c.lineTo(-e, -e * .3); c.lineTo(-e * .5, e * .1); c.lineTo(0, -e * .7); c.lineTo(e * .5, e * .1); c.lineTo(e, -e * .3); c.lineTo(e, e * .6); c.closePath(); c.fill(); break;
    case 'gun': for (const dx of [-.35, 0, .35]) { c.beginPath(); c.moveTo(dx * e, e * .8); c.lineTo(dx * e, -e * .8); c.stroke(); } break;
    case 'scope': c.beginPath(); c.arc(0, 0, e * .7, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.moveTo(-e, 0); c.lineTo(e, 0); c.moveTo(0, -e); c.lineTo(0, e); c.stroke(); break;
    case 'flare': for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i - 1) * .6; c.beginPath(); c.moveTo(0, e * .7); c.quadraticCurveTo(Math.cos(a) * e * .2, 0, Math.cos(a) * e, Math.sin(a) * e); c.stroke(); } break;
    case 'arrows': c.beginPath(); c.moveTo(-e * .8, e * .5); c.lineTo(e * .6, -e * .5); c.stroke(); c.beginPath(); c.moveTo(e * .8, -e * .7); c.lineTo(e * .1, -e * .6); c.lineTo(e * .6, -e * .05); c.closePath(); c.fill(); break;
    case 'heart': c.beginPath(); c.moveTo(0, e * .8); c.bezierCurveTo(-e * 1.3, -e * .1, -e * .5, -e * 1.1, 0, -e * .35); c.bezierCurveTo(e * .5, -e * 1.1, e * 1.3, -e * .1, 0, e * .8); c.fill(); break;
    case 'wings': for (const d of [-1, 1]) { c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(d * e * .6, -e * .9, d * e * 1.05, -e * .4); c.quadraticCurveTo(d * e * .6, e * .1, 0, e * .35); c.fill(); } c.beginPath(); c.arc(0, -e * .05, e * .22, 0, Math.PI * 2); c.fill(); break;
    case 'bomb': c.beginPath(); c.ellipse(0, e * .1, e * .38, e * .7, 0, 0, Math.PI * 2); c.fill(); c.fillRect(-e * .45, -e * .85, e * .9, e * .18); break;
    case 'flag': c.beginPath(); c.moveTo(-e * .6, e * .9); c.lineTo(-e * .6, -e * .9); c.stroke(); c.beginPath(); c.moveTo(-e * .55, -e * .85); c.lineTo(e * .8, -e * .45); c.lineTo(-e * .55, -e * .05); c.closePath(); c.fill(); break;
    case 'shield': c.beginPath(); c.moveTo(0, -e); c.lineTo(e * .85, -e * .6); c.quadraticCurveTo(e * .8, e * .5, 0, e); c.quadraticCurveTo(-e * .8, e * .5, -e * .85, -e * .6); c.closePath(); c.fill(); break;
  }
  c.restore();
}

// a cached data URL of a medal for HTML lists
const _img = {};
export function medalImg(m, s = 64) {
  const k = m.id + s; if (_img[k]) return _img[k];
  const cv = document.createElement('canvas'); cv.width = s * 2; cv.height = Math.ceil(s * 1.35) * 2;
  const c = cv.getContext('2d'); c.scale(2, 2); drawMedal(c, m, 0, 0, s);
  return (_img[k] = cv.toDataURL());
}

// Per-match tracking for the local player.
export class MedalTracker {
  constructor(onAward) {
    this.onAward = onAward; this.earned = []; this.kills = []; this.life = 0; this.anyKill = false;
    this.nemesis = null; this.ground = 0; this.caps = 0; this.once = new Set();
  }
  award(id) {
    const m = medalById(id); if (!m) return;
    this.earned.push(id); this.onAward(m);
  }
  // any kill in the match (anyone's), so First Blood goes to whoever is first
  anyKillHappened() { const first = !this.anyKill; this.anyKill = true; return first; }
  // the player downed v; info: { t, wpn, dist, hpFrac, guardian }
  playerKill(v, info) {
    if (info.first) this.award('firstBlood');
    this.kills = this.kills.filter(t => info.t - t < 10); this.kills.push(info.t);
    if (this.kills.length === 2) this.award('double'); else if (this.kills.length === 3) this.award('triple');
    this.life++;
    if (this.life === 3) this.award('spree'); else if (this.life === 5) this.award('ace'); else if (this.life === 10) this.award('legend');
    if (info.wpn === 'gun') this.award('guns');
    if (info.wpn === 'aam' && info.dist > 5000) this.award('longShot');
    if (this.nemesis && v === this.nemesis) { this.award('payback'); this.nemesis = null; }
    if (info.hpFrac > 0 && info.hpFrac < .25) this.award('ironWill');
    if (info.guardian) this.award('guardian');
  }
  playerDown(by) { this.life = 0; this.kills = []; if (by) this.nemesis = by; }
  missileDefeated() { if (this.earned.filter(i => i === 'closeCall').length < 5) this.award('closeCall'); } // at most five a match
  groundKill() { if (++this.ground === 5) this.award('striker'); }
  zoneTaken() { if (++this.caps === 3) this.award('conqueror'); }
  // at the end of the match
  final({ win, kills, deaths, topKills }) {
    if (kills >= 3 && kills >= topKills) this.award('topGun');
    if (win && kills > 0 && deaths === 0) this.award('flawless');
  }
  summary() {
    const by = {}; for (const id of this.earned) by[id] = (by[id] || 0) + 1;
    const list = Object.entries(by).map(([id, n]) => ({ id, n, xp: medalById(id).xp * n }));
    return { list, xp: list.reduce((s, m) => s + m.xp, 0) };
  }
}
