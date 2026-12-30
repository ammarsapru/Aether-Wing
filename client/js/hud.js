// Draws each aircraft's own HUD and cockpit instruments from its entry in hudstyle.js: the sight, flight path
// marker, pitch ladder, speed / altitude / heading, read-outs, the glass, the status panel and the radar case.
// Mixed into Battle (battle.js), which keeps the shared combat cues (warnings, target boxes, gun lead, hit marker).
import * as THREE from 'three';

const D2R = Math.PI / 180, TAU = Math.PI * 2, FONT = '"Chakra Petch",system-ui', R = '#ff4d5e', Y = '#ffd34d';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const UP = new THREE.Vector3(0, 1, 0), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), t3 = new THREE.Vector3(), t4 = new THREE.Vector3();
export const hexA = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;
const shade = (h, k) => '#' + [1, 3, 5].map(i => Math.round(clamp(parseInt(h.slice(i, i + 2), 16) * k, 0, 255)).toString(16).padStart(2, '0')).join('');

// Bright symbols need a dark edge to read against snow and cloud: draw the path wide and dark, then in colour.
// (Cheaper than a canvas shadow, which flightHUD switches off.)
const under = (c, f, k = .5) => { const s = c.strokeStyle, w = c.lineWidth, a = c.globalAlpha; c.strokeStyle = '#02120c'; c.lineWidth = f ? 2.6 : w + 2.4; c.globalAlpha = a * k; c.stroke(); c.strokeStyle = s; c.lineWidth = w; c.globalAlpha = a; };
const ink = c => { under(c); c.stroke(); }, blot = c => { under(c, 1); c.fill(); };

// ---------- stroke lettering ----------
// Real HUDs write their figures as single glowing strokes. Each glyph is polylines on a 4 x 6 grid ("xy" points).
const O = '10 30 41 45 36 16 05 01 10', Z3 = '01 10 30 41 42 33 13,33 44 45 36 16 05', LAT = {
  0: O, 1: '11 20 26,16 36', 2: '01 10 30 41 42 06 46', 3: Z3, 4: '36 30 04 44', 5: '40 00 03 33 44 45 36 16 05', 6: '30 10 01 05 16 36 45 44 33 03',
  7: '00 40 16', 8: '13 02 01 10 30 41 42 33 13 04 05 16 36 45 44 33', 9: '43 13 02 01 10 30 41 45 36 16',
  A: '06 02 20 42 46,04 44', B: '06 00 30 41 42 33 03,33 44 45 36 06', C: '41 30 10 01 05 16 36 45', D: '00 06 26 44 42 20 00', E: '40 00 06 46,03 33', F: '40 00 06,03 33',
  G: '41 30 10 01 05 16 36 45 43 23', H: '00 06,40 46,03 43', I: '10 30,20 26,16 36', J: '40 45 36 16 05', K: '00 06,40 03 46', L: '00 06 46', M: '06 00 23 40 46', N: '06 00 46 40', O,
  P: '06 00 30 41 42 33 03', Q: O + ',24 46', R: '06 00 30 41 42 33 03,23 46', S: '41 30 10 01 02 13 33 44 45 36 16 05', T: '00 40,20 26', U: '00 05 16 36 45 40', V: '00 26 40', W: '00 16 23 36 40', X: '00 46,40 06', Y: '00 23 40,23 26', Z: '00 40 06 46',
  '.': '25 26', ',': '25 16', '-': '13 33', '+': '03 43,21 25', '/': '06 40', ':': '21 22,24 25', '°': '10 20 21 11 10', 'α': '41 26 16 05 03 12 22 46', '>': '00 43 06', '<': '40 03 46', '×': '11 35,31 15',
};
const CYR = { А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', Х: 'X', З: '3' };
for (const k in CYR) LAT[k] = LAT[CYR[k]];
Object.assign(LAT, { Б: '40 00 06 36 45 44 33 03', Г: '40 00 06', Д: '06 05 45 46,15 10 30 35', Ж: '00 46,40 06,20 26', И: '00 06 40 46', Л: '06 10 40 46', П: '06 00 40 46', У: '00 23 40,23 06', Ф: '20 26,11 31 42 33 13 02 11', Ц: '00 05 45 46,30 35', Ч: '00 02 13 43,40 46', Ш: '00 06 46 40,20 26', Ы: '00 06 25 24 13 03,40 46', Ь: '00 06 36 45 44 33 03', Э: '01 10 30 41 45 36 16 05,13 43', Ю: '00 06,03 13,20 11 15 26 36 45 41 30 20', Я: '46 40 10 01 02 13 43,23 06' });
const GLYPH = Object.fromEntries(Object.entries(LAT).map(([k, s]) => [k, s.split(',').map(p => p.split(' ').map(q => [+q[0], +q[1]]))]));

// Write `s` centred vertically on y, `h` px tall, in the current strokeStyle. al: 'l' | 'c' | 'r'.
export function strokeText(c, s, x, y, h = 10, al = 'l') {
  s = String(s).toUpperCase().replace(/Α/g, 'α');
  const k = h / 6, adv = 5.7 * k, w = s.length * adv - 1.7 * k;
  let px = al === 'c' ? x - w / 2 : al === 'r' ? x - w : x; const y0 = y - h / 2;
  c.save(); c.lineWidth = clamp(h * .13, 1.15, 2.2); c.lineJoin = c.lineCap = 'round'; c.setLineDash([]); c.beginPath();
  for (const ch of s) {
    for (const p of GLYPH[ch] ?? []) p.forEach(([gx, gy], i) => (i ? c.lineTo : c.moveTo).call(c, px + gx * k, y0 + gy * k));
    px += adv;
  }
  under(c, 0, .85); c.stroke(); c.restore();
  return w;
}

// ---------- gunsights: small drawing ops around the point the nose is on ----------
const poly = (c, ...p) => { c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); };
const OPS = {
  ring(c, x, r, dash) { c.setLineDash(dash ? [4, 5] : []); c.beginPath(); c.arc(0, 0, r, 0, 7); ink(c); c.setLineDash([]); },
  dot(c, x, r) { c.beginPath(); c.arc(0, 0, r, 0, 7); blot(c); },
  dia(c, x, n, r, z, rot) { c.beginPath(); for (let i = 0; i < n; i++) { const a = rot * D2R + i * TAU / n, X = Math.sin(a) * r, Yy = -Math.cos(a) * r; poly(c, X, Yy - z, X + z * .8, Yy, X, Yy + z, X - z * .8, Yy, X, Yy - z); } blot(c); },
  ticks(c, x, n, a, b, rot = 0) { c.beginPath(); for (let i = 0; i < n; i++) { const t = rot * D2R + i * TAU / n, s = Math.sin(t), q = -Math.cos(t); poly(c, s * a, q * a, s * b, q * b); } ink(c); },
  seg(c, x, n, r, gap, rot) { for (let i = 0; i < n; i++) { const a = rot * D2R + i * TAU / n; c.beginPath(); c.arc(0, 0, r, a + gap / 2, a + TAU / n - gap / 2); ink(c); } },
  line(c, x, ...p) { c.beginPath(); poly(c, ...p); ink(c); },
  gun(c, x, z, g) { c.beginPath(); poly(c, -z, 0, -g, 0); poly(c, g, 0, z, 0); poly(c, 0, -z, 0, -g); poly(c, 0, g, 0, z); ink(c); },
  tabs(c, x, r, n, len) { c.save(); c.rotate(x.hang); c.lineWidth += .8; c.beginPath(); for (const a of n === 2 ? [0, 180] : n === 3 ? [0, 90, 180] : [0, 90, 180, 270]) { const s = Math.cos(a * D2R), q = -Math.sin(a * D2R); poly(c, s * r, q * r, s * (r + len), q * (r + len)); } ink(c); c.restore(); },
  // radar range to the locked target: the arc shortens as you close
  range(c, x, r, from) { const f = x.tgt ? clamp(x.tgt / 2000, .04, 1) : 0; if (!f) return; const a = from * D2R; c.save(); c.lineWidth = 3; c.beginPath(); c.arc(0, 0, r, a, a + f * TAU * .83); ink(c); c.restore(); },
  fixed(c, x, ...ops) { c.save(); c.globalAlpha *= .6; sight(c, x, ops); c.restore(); },
  side(c, x, ...ops) { c.save(); c.globalAlpha *= .5; sight(c, x, ops); c.restore(); },
};
const sight = (c, x, ops) => { for (const [k, ...a] of ops) OPS[k](c, x, ...a); };

// ---------- flight path markers ----------
const FPM = {
  std(c) { c.arc(0, 0, 6, 0, 7); poly(c, -6, 0, -16, 0); poly(c, 6, 0, 16, 0); poly(c, 0, -6, 0, -13); },
  nofin(c) { c.arc(0, 0, 5, 0, 7); poly(c, -5, 0, -17, 0); poly(c, 5, 0, 17, 0); },
  fr(c) { c.arc(0, 0, 7, 0, 7); poly(c, -7, 0, -20, 0); poly(c, 7, 0, 20, 0); poly(c, 0, -7, 0, -11); },
  se(c) { c.arc(0, 0, 8, 0, 7); poly(c, -8, 0, -24, 0); poly(c, 8, 0, 24, 0); },
  cdm(c) { c.arc(0, 0, 6, 0, 7); poly(c, -6, 0, -18, 0, -18, 4); poly(c, 6, 0, 18, 0, 18, 4); poly(c, 0, -6, 0, -13); },
  hmd(c) { c.arc(0, 0, 5, 0, 7); poly(c, -5, 0, -13, 0); poly(c, 5, 0, 13, 0); poly(c, 0, -5, 0, -10); },
};

// ---------- pitch ladders: drawn turned to the horizon, y down, one rung at `y` for `deg` ----------
const RUNG = {
  bars(c, x, L, deg, y) {
    const w = deg ? L.w : Math.min(L.w * 2.3, 205), g = L.gap, s = Math.sign(deg);
    c.setLineDash(deg < 0 ? [7, 5] : []); c.beginPath(); poly(c, -w, y, -g, y); poly(c, g, y, w, y); ink(c); c.setLineDash([]);
    if (deg && L.tick) { c.beginPath(); poly(c, -w, y, -w, y + s * L.tick); poly(c, w, y, w, y + s * L.tick); ink(c); }
    label(c, x, L, deg, w, y);
  },
  bent(c, x, L, deg, y) { // rungs lean toward the horizon, more the steeper they are
    const w = deg ? L.w : Math.min(L.w * 2.3, 205), g = L.gap, k = clamp(deg * .3, -16, 16);
    c.setLineDash(deg < 0 ? [7, 5] : []); c.beginPath(); poly(c, -w, y + k, -g, y); poly(c, g, y, w, y + k); ink(c); c.setLineDash([]);
    if (deg) { const s = Math.sign(deg); c.beginPath(); poly(c, -g, y, -g, y + s * 6); poly(c, g, y, g, y + s * 6); ink(c); }
    label(c, x, L, deg, w, y + k);
  },
  curve(c, x, L, deg, y) { // Gripen: circles of latitude, straight at the horizon and tighter toward the zenith
    const w = deg ? L.w : 195, g = L.gap, k = -deg * .55;
    c.setLineDash(deg < 0 ? [4, 6] : []);
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * g, y); c.quadraticCurveTo(s * (g + w) / 2, y, s * w, y - k * .5); ink(c); }
    c.setLineDash([]); label(c, x, { lab: 'right' }, deg, w, y - k * .5);
  },
  uk(c, x, L, deg, y) { // every 30 degrees: four dashes a side above the horizon, two below; the horizon is two plain bars
    c.beginPath();
    if (!deg) { poly(c, -150, y, -42, y); poly(c, 42, y, 150, y); } else { const n = deg > 0 ? 4 : 2, d = deg > 0 ? 14 : 30; for (let i = 0; i < n; i++) for (const s of [-1, 1]) poly(c, s * (42 + i * d * 1.45), y, s * (42 + i * d * 1.45 + d), y); }
    ink(c);
  },
  dotted(c, x, L, deg, y) { // Viggen: solid lines above the horizon, dashed below
    const w = deg ? 70 : 190; c.setLineDash(deg < 0 ? [5, 5] : []); c.beginPath(); poly(c, -w, y, -40, y); poly(c, 40, y, w, y); ink(c); c.setLineDash([]);
    if (deg) strokeText(c, Math.abs(deg), w + 8, y, 8);
  },
  east(c, x, L, deg, y) {
    const w = L.w ?? 70;
    c.beginPath(); if (!deg) { poly(c, -210, y, -30, y); poly(c, 30, y, 210, y); }
    else if (deg > 0) { poly(c, -w, y, -34, y); poly(c, 34, y, w, y); } else for (const s of [-1, 1]) { poly(c, s * w, y, s * (w - 12), y); poly(c, s * (w - 22), y, s * 34, y); }
    ink(c); if (deg) strokeText(c, Math.abs(deg), w + 8, y, 8);
  },
  hmd(c, x, L, deg, y) {
    const w = deg ? L.w ?? 58 : L.hw ?? 330; c.setLineDash(deg < 0 ? [4, 4] : []); c.beginPath(); poly(c, -w, y, -28, y); poly(c, 28, y, w, y); ink(c); c.setLineDash([]);
    if (deg) strokeText(c, deg, w + 7, y, 7);
  },
  horizon(c, x, L, deg, y) { if (deg) return; const w = L.w ?? 230; c.globalAlpha *= .55; c.beginPath(); poly(c, -w, y, -96, y); poly(c, 96, y, w, y); ink(c); c.globalAlpha /= .55; },
  side(c, x, L, deg, y) { if (deg) return; c.beginPath(); poly(c, -200, y, -70, y); poly(c, 70, y, 200, y); ink(c); }, // horizon only: the scale is at the right (ptape)
};
function label(c, x, L, deg, w, y) { if (!deg || !L.lab) return; if (L.lab !== 'right') strokeText(c, deg, -w - 7, y, 8, 'r'); if (L.lab !== 'left') strokeText(c, deg, w + 7, y, 8); }

const midY = x => x.B.touchUI ? Math.max(x.H * .25 - 64, 114 / x.B.hudK) : x.H * .25 - 64; // the scale under the score panel, just clear of the missile warning (and of the button row on touch screens)

// ---------- speed and altitude ----------
// Every instrument gets v (value), step / rev (scale), lab (unit label), s (-1 left, 1 right), vc (value colour).
const INST = {
  tape(c, x, o, q) {
    const X = q.x, y = x.cy + (o.y ?? 0), s = q.s, edge = X - s * 30; // the scale's spine faces the middle
    c.save(); c.strokeStyle = x.col; c.beginPath(); c.rect(X - 46, y - 106, 92, 212); c.clip();
    c.beginPath(); if (o.line) poly(c, edge, y - 106, edge, y + 106);
    for (let i = -6; i <= 6; i++) { const v = Math.round(q.v / q.step) * q.step + i * q.step, yy = y - (v - q.v) / q.step * 18, big = Math.round(v / q.step) % 2 === 0; if (v >= 0) poly(c, edge, yy, edge + s * (big ? 11 : 6), yy); }
    ink(c); c.globalAlpha = .7;
    for (let i = -6; i <= 6; i++) { const v = Math.round(q.v / q.step) * q.step + i * q.step, yy = y - (v - q.v) / q.step * 18; if (v >= 0 && Math.round(v / q.step) % 2 === 0 && Math.abs(yy - y) > 18) strokeText(c, q.short ? (v / 1000).toFixed(1) : v, edge + s * 15, yy, 8, s < 0 ? 'r' : 'l'); }
    c.restore();
    c.save(); c.fillStyle = 'rgba(0,10,5,.72)'; c.strokeStyle = q.vc; const w = 74, x0 = s < 0 ? edge - 8 - w : edge + 8;
    c.beginPath(); poly(c, edge, y, edge + s * 8, y - 7, edge + s * 8, y - 14, edge + s * (8 + w), y - 14, edge + s * (8 + w), y + 14, edge + s * 8, y + 14, edge + s * 8, y + 7); c.closePath(); c.fill(); ink(c);
    strokeText(c, q.v, x0 + w / 2, y, 14, 'c'); c.strokeStyle = x.col; strokeText(c, q.lab, X + s * 6, y - 118, 8, 'c');
    if (o.tag) strokeText(c, o.tag, edge - s * 12, y - 12, 10, 'c'); c.restore();
  },
  box(c, x, o, q) {
    const w = o.w ?? 78, y = x.cy + (o.y ?? -40), X = q.x;
    c.save(); c.strokeStyle = q.vc;
    if (!o.plain) { c.fillStyle = 'rgba(0,10,5,.6)'; c.fillRect(X - w / 2, y - 14, w, 28); c.strokeRect(X - w / 2, y - 14, w, 28); }
    else { c.beginPath(); poly(c, X - w / 2, y + 13, X + w / 2, y + 13); ink(c); }
    if (o.tail) { c.beginPath(); poly(c, X - q.s * w / 2, y - 5, X - q.s * (w / 2 + 8), y, X - q.s * w / 2, y + 5); ink(c); }
    strokeText(c, q.v, X, y, 14, 'c'); c.strokeStyle = x.col; strokeText(c, q.lab, X, y - 24, 8, 'c');
    if (o.vs) strokeText(c, Math.round(x.P.vel.y * (x.kt ? 196.85 : 60) / 10) * 10, X + w / 2, y - 38, 8, 'r');
    c.restore();
  },
  num(c, x, o, q) { // plain figures; `fr`: the hundreds and tens are written smaller, French style
    const y = x.cy + o.y; c.save(); c.strokeStyle = q.vc;
    if (o.fr && q.v >= 1000) { const a = Math.floor(q.v / 1000); strokeText(c, a, q.x - 6, y - 2, 20, 'r'); strokeText(c, String(q.v % 1000).padStart(3, '0'), q.x, y + 1, 14); }
    else strokeText(c, q.v, q.x, y, 18, 'c');
    c.strokeStyle = hexA(x.col, .8); strokeText(c, q.lab, q.x, y - 20, 7, 'c'); c.restore();
  },
  dots(c, x, o, q) { // ten dots, one turn per 100 (speed) or 1,000 (altitude)
    const y = x.cy + o.y, r = 36, a = (q.v % q.rev) / q.rev * TAU; c.save(); c.fillStyle = x.col;
    c.beginPath(); for (let i = 0; i < 10; i++) { const t = i * TAU / 10, X = q.x + Math.sin(t) * r, Yy = y - Math.cos(t) * r; c.moveTo(X + 1.8, Yy); c.arc(X, Yy, i ? 1.6 : 2.4, 0, 7); } blot(c);
    c.strokeStyle = q.vc; c.lineWidth = 2; c.beginPath(); const s = Math.sin(a), k = -Math.cos(a);
    if (o.needle) poly(c, q.x + s * 21, y + k * 21, q.x + s * 33, y + k * 33); else poly(c, q.x + s * 41 - k * 4, y + k * 41 + s * 4, q.x + s * 34, y + k * 34, q.x + s * 41 + k * 4, y + k * 41 - s * 4);
    ink(c); c.lineWidth = x.S.lw; strokeText(c, q.v, q.x, y, 12, 'c'); c.strokeStyle = x.col; strokeText(c, q.lab, q.x, y - 52, 8, 'c'); c.restore();
  },
  needle(c, x, o, q) { // Typhoon: a full circle with a pointer from the rim, figures inside
    const y = x.cy + o.y, r = 38, a = (q.v % q.rev) / q.rev * TAU; c.save(); c.strokeStyle = x.col; c.beginPath(); c.arc(q.x, y, r, 0, 7); ink(c); c.translate(q.x, y); OPS.ticks(c, x, 10, r, r - 5);
    c.strokeStyle = q.vc; c.lineWidth = 2.2; c.beginPath(); poly(c, Math.sin(a) * 20, -Math.cos(a) * 20, Math.sin(a) * r, -Math.cos(a) * r); ink(c); strokeText(c, q.v, 0, 0, 12, 'c'); c.strokeStyle = x.col; strokeText(c, q.lab, 0, -r - 14, 8, 'c'); c.restore();
  },
  flank(c, x, o, q) { // Russian ILS: large figures either side of the heading scale
    const y = midY(x) + 16; c.save(); c.strokeStyle = q.vc; strokeText(c, q.v, x.cx + q.s * 180, y, 17, q.s < 0 ? 'r' : 'l'); c.strokeStyle = hexA(x.col, .8); strokeText(c, q.lab, x.cx + q.s * (q.s < 0 ? 248 : 262), y, 7, q.s < 0 ? 'r' : 'l'); c.restore();
  },
  dial(c, x, o, q) { // a real cockpit gauge, for the jets whose sight shows no figures
    const y = x.cy + 150, r = 41; c.save(); c.translate(q.x, y); c.shadowBlur = 0;
    c.fillStyle = shade(o.paint, .8); c.strokeStyle = shade(o.paint, .45); c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, r + 6, 0, 7); c.fill(); c.stroke();
    c.fillStyle = o.face ?? '#0b0e10'; c.globalAlpha = .88; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.globalAlpha = 1;
    if (o.strip) { c.fillStyle = '#1d2226'; c.fillRect(-r + 4, -7, 2 * r - 8, 14); }
    const T = TICK[o.tick ?? 'us'], spd = q.s < 0, f = spd ? clamp(q.v / q.max, 0, 1) * .88 : (q.v % 1000) / 1000, a0 = spd ? T.a0 : 0;
    c.strokeStyle = T.ink; c.lineWidth = 1.2; c.save(); c.rotate(a0); if (spd) { c.beginPath(); for (let i = 0; i <= T.n; i++) { const t = i / T.n * .88 * TAU, len = i % T.m ? 4 : 8; poly(c, Math.sin(t) * r, -Math.cos(t) * r, Math.sin(t) * (r - len), -Math.cos(t) * (r - len)); } c.stroke(); } else { OPS.ticks(c, x, T.m === 5 ? 50 : 20, r, r - 3); OPS.ticks(c, x, 10, r, r - 8); } c.restore();
    if (T.arc && spd) { c.strokeStyle = T.arc; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, r - 2, a0 + .72 * TAU - Math.PI / 2, a0 + .88 * TAU - Math.PI / 2); c.stroke(); }
    c.rotate(a0 + f * TAU); c.fillStyle = q.vc === x.col ? T.needle : q.vc; c.beginPath(); T.shape === 'arrow' ? poly(c, -1.2, 10, -1.2, -r + 14, -4, -r + 14, 0, -r + 4, 4, -r + 14, 1.2, -r + 14, 1.2, 10) : poly(c, -2.4, 9, 0, -r + 4, 2.4, 9); c.closePath(); blot(c);
    c.rotate(-a0 - f * TAU); c.beginPath(); c.arc(0, 0, 3.5, 0, 7); c.fillStyle = '#2a2f33'; c.fill();
    c.fillStyle = 'rgba(5,8,10,.8)'; c.fillRect(-24, 11, 48, 17); c.textAlign = 'center'; c.fillStyle = q.vc === x.col ? '#fff' : q.vc; c.font = `700 15px ${FONT}`; c.fillText(q.v, 0, 20);
    c.strokeStyle = x.col; strokeText(c, q.lab, 0, -r - 16, 8, 'c'); c.restore();
  },
};
// gauge faces by maker: number of ticks, numerals' style, needle
const TICK = {
  us: { n: 20, m: 2, a0: 0, ink: '#e9eef0', needle: '#fff', shape: 'spear', arc: '#e0483e' }, uk: { n: 16, m: 4, a0: -.6, ink: '#f1ead2', needle: '#f1ead2', shape: 'arrow' },
  su: { n: 24, m: 4, a0: 3.4, ink: '#ffffff', needle: '#f4f7ff', shape: 'arrow', arc: '#f0b400' }, cn: { n: 20, m: 5, a0: 3.4, ink: '#fff', needle: '#ffe27a', shape: 'arrow' },
  fr: { n: 24, m: 3, a0: .4, ink: '#dfe9f0', needle: '#ffcf5a', shape: 'spear' }, de: { n: 18, m: 3, a0: .3, ink: '#d9f0c8', needle: '#d9f0c8', shape: 'arrow', arc: '#e0483e' },
  se: { n: 22, m: 2, a0: 3.1, ink: '#e6f5ee', needle: '#ff9a3d', shape: 'spear' }, jp: { n: 15, m: 5, a0: 0, ink: '#cfe9b8', needle: '#cfe9b8', shape: 'spear' },
};

// ---------- read-outs ----------
const F = {
  M: x => ['M ' + x.mach.toFixed(2)],
  G: x => ['G ' + x.gl.toFixed(1), x.gc], GL: x => ['G ' + x.gl.toFixed(1), x.gc],
  GG: x => [`G ${x.gl.toFixed(1)}/${x.fm.gmax.toFixed(1)}`, x.gc], // current over allowed
  GX: x => ['MAX ' + x.P._gmx.toFixed(1), x.P._gmx > x.fm.gmax * .95 ? Y : null],
  A: x => ['α ' + Math.round(x.aoa), x.ac], AL: x => ['α ' + x.aoa.toFixed(1), x.ac],
  VS: x => [`VS ${x.P.vel.y >= 0 ? '+' : ''}${Math.round(x.P.vel.y * (x.kt ? 196.85 : 1) / (x.kt ? 100 : 1)) * (x.kt ? 100 : 1)}`],
  RA: x => x.agl < 1500 ? ['R ' + Math.round(x.agl * (x.kt ? 3.281 : 1))] : null,
  TGT: x => x.tgt ? [x.kt ? `${(x.tgt / 1852).toFixed(1)} NM` : `${(x.tgt / 1000).toFixed(1)} ${x.S.cyr ? 'КМ' : 'KM'}`] : null,
  WPN: x => { const g = x.P.groups?.[x.P.sel]; if (g == null) return null; const n = x.B.groupAmmo(x.P, g); return [`${x.B.groupLabel(g)} ${n}`, n ? null : R]; },
  CLK: x => { const m = Math.max(0, x.B.clock ?? 0); return [`${Math.floor(m / 60)}:${String(Math.floor(m % 60)).padStart(2, '0')}`]; },
  MODE: x => { const g = x.P.groups?.[x.P.sel]; return [x.P.radarOn === false ? 'ТП' : !x.P.lockW && g ? 'ЗЕМЛЯ' : x.tgt ? 'АТК' : 'БВБ']; }, // infrared only / ground / attack / close combat
};

// ---------- extra symbols ----------
const roll = (c, x, y, r, dir) => { // bank scale: marks at 10, 20, 30, 45 degrees and a pointer
  c.save(); c.translate(x.cx, y); c.beginPath(); for (const d of [-45, -30, -20, -10, 0, 10, 20, 30, 45]) { const a = d * D2R, l = d % 30 ? 5 : 9, s = Math.sin(a), k = dir * Math.cos(a); poly(c, s * r, k * r, s * (r + l), k * (r + l)); } ink(c);
  const a = clamp(x.bank, -.95, .95) * -dir, s = Math.sin(a), k = dir * Math.cos(a); c.translate(s * (r - 2), k * (r - 2)); c.rotate(-dir * a); c.beginPath(); poly(c, 0, 0, -5, -dir * 8, 5, -dir * 8); c.closePath(); Math.abs(x.bank) > .95 ? ink(c) : c.fill(); c.restore();
};
const vbar = (c, X, y, marks, len, v, s) => { // small vertical scale with an arrow: marks [offset, long?]
  c.beginPath(); for (const [m, big] of marks) if (big) poly(c, X - 6, y - m * len, X + 6, y - m * len); ink(c);
  c.beginPath(); for (const [m, big] of marks) if (!big) { c.moveTo(X + 1.8, y - m * len); c.arc(X, y - m * len, 1.8, 0, 7); } c.fill();
  const yy = y - v * len; c.beginPath(); poly(c, X + s * 9, yy, X + s * 19, yy - 5, X + s * 19, yy + 5); c.closePath(); blot(c);
};
const EXTRA = {
  water(c, x) { const { bs } = x; c.beginPath(); const y = bs.y + (x.S.glass.k === 'wide' ? 0 : 16); poly(c, bs.x - 26, y, bs.x - 15, y, bs.x - 7, y + 8, bs.x, y, bs.x + 7, y + 8, bs.x + 15, y, bs.x + 26, y); ink(c); },
  cross(c, x) { c.beginPath(); poly(c, x.bs.x - 6, x.bs.y, x.bs.x + 6, x.bs.y); poly(c, x.bs.x, x.bs.y - 6, x.bs.x, x.bs.y + 6); ink(c); },
  datum(c, x) { // the little aircraft banks against a fixed horizon (Russian and early British practice)
    c.save(); c.translate(x.bs.x, x.bs.y); c.rotate(x.roll); c.lineWidth = 2; c.beginPath(); if (x.S.cyr) { poly(c, -46, 0, -14, 0, -14, 6); poly(c, 46, 0, 14, 0, 14, 6); poly(c, 0, -6, 0, -18); c.moveTo(4, 0); c.arc(0, 0, 4, 0, 7); } else { poly(c, -34, 0, -10, 0); poly(c, 34, 0, 10, 0); poly(c, 0, -10, 0, -22); c.moveTo(10, 0); c.arc(0, 0, 10, 0, 7); } ink(c); c.restore();
  },
  accel(c, x) { // under the speed: right of the mark speeding up, left slowing down
    const f = x.S.spd.t === 'flank', X = f ? x.cx - 212 : x.cx + (x.S.spd.x ?? -250), y = f ? midY(x) + 32 : x.cy + (x.S.spd.y ?? -40) + 22, d = clamp(x.acc / 12, -1, 1) * 30;
    c.beginPath(); poly(c, X - 32, y, X + 32, y); poly(c, X, y - 3, X, y + 3); ink(c); c.beginPath(); poly(c, X + d, y + 1, X + d - 5, y + 9, X + d + 5, y + 9); c.closePath(); blot(c);
  },
  chev(c, x) { if (!x.fp) return; const y = x.fp.y - clamp(x.acc / 9.81, -1, 1) * 24, X = x.fp.x; c.beginPath(); poly(c, X - 34, y - 6, X - 27, y, X - 34, y + 6); poly(c, X + 34, y - 6, X + 27, y, X + 34, y + 6); ink(c); },
  pfpm(c, x) { if (!x.fp) return; const y = x.fp.y - clamp(x.acc / 9.81, -1, 1) * 24; c.beginPath(); poly(c, x.fp.x - 32, y - 5, x.fp.x - 25, y, x.fp.x - 32, y + 5); c.closePath(); ink(c); },
  fin(c, x) { if (!x.fp) return; c.beginPath(); poly(c, x.fp.x, x.fp.y - 8, x.fp.x, x.fp.y - 8 - clamp(8 + x.acc * 1.2, 1, 24)); ink(c); }, // Swedish: the fin grows as you speed up
  poles(c, x) { // Viggen: a pole each side of the flight path marker, 1,000 m to the cross bar
    if (!x.fp) return; const h = clamp(x.P.pos.y / 1000, 0, 2.4) * 30; c.save(); c.lineWidth = 2.2; for (const s of [-1, 1]) { const X = x.fp.x + s * 48; c.beginPath(); poly(c, X, x.fp.y + 4, X, x.fp.y + 4 + h); poly(c, X - 5, x.fp.y + 34, X + 5, x.fp.y + 34); ink(c); } c.restore();
  },
  aoaScale(c, x) { vbar(c, x.cx - 150, x.cy + 10, [[0, 1], [8, 0], [12, 0], [16, 0], [-5, 0]], 4.2, clamp(x.aoa, -8, 20), 1); }, // 0 line; dots at 8, 12, 16 and -5 degrees
  vsScale(c, x) { vbar(c, x.cx + 150, x.cy + 10, [[0, 1], [1, 0], [2, 0], [-1, 0], [-2, 0], [-3, 0], [-4, 0]], 17, clamp(x.P.vel.y * 196.85 / 5000, -4.4, 2.4), -1); }, // one dot = 5,000 ft/min here (500 in the real landing scale)
  vsi(c, x) { const X = x.cx + (x.S.alt.x ?? 300) + 58, y = x.cy + (x.S.alt.y ?? 0), v = clamp(x.P.vel.y / 120, -1, 1) * 46; c.beginPath(); poly(c, X, y - 46, X, y + 46); for (const m of [-46, -23, 0, 23, 46]) poly(c, X, y + m, X + (m ? 4 : 8), y + m); ink(c); c.beginPath(); poly(c, X - 2, y - v, X - 11, y - v - 5, X - 11, y - v + 5); c.closePath(); blot(c); },
  slip(c, x) { const y = x.cy + 210, d = clamp((x.P.beta || 0) * 57.3 * 4, -34, 34); c.beginPath(); poly(c, x.cx, y - 8, x.cx, y + 8); ink(c); c.beginPath(); c.arc(x.cx + d, y, 5, 0, 7); ink(c); },
  rollTop(c, x) { roll(c, x, x.cy + 40, 200, -1); },
  rollLow(c, x) { roll(c, x, x.cy - 20, 172, 1); },
  rollTicks(c, x) { c.save(); c.translate(x.bs.x, x.bs.y); c.rotate(x.hang); c.beginPath(); poly(c, -86, 0, -74, 0); poly(c, 74, 0, 86, 0); poly(c, 0, -74, 0, -86); ink(c); c.restore(); },
  rangeL(c, x) { // target range on the left with the missile's minimum and maximum
    const w = x.P.lockW; if (!w || !x.tgt) return; const X = x.cx - (x.S.ladder.x ?? 190), y0 = x.cy + 80, h = 150, full = Math.max(w.rMax ?? w.range ?? 0, x.tgt, 2000) * 1.15, p = d => y0 - clamp(d / full, 0, 1) * h;
    c.beginPath(); poly(c, X, y0, X, y0 - h); poly(c, X - 6, p(w.rMin ?? 0), X, p(w.rMin ?? 0)); if (w.rMax ?? w.range) poly(c, X - 10, p(w.rMax ?? w.range), X, p(w.rMax ?? w.range)); ink(c); const y = p(x.tgt); c.beginPath(); poly(c, X + 1, y, X + 11, y - 5, X + 11, y + 5); c.closePath(); blot(c);
  },
};

const glass = (c, x) => {
  const g = x.S.glass, { cx, cy } = x; c.save(); c.shadowBlur = 0; c.fillStyle = hexA(x.col, .025); c.strokeStyle = hexA(x.col, .15); c.lineWidth = 1.2; c.beginPath();
  if (g.k === 'rect') c.roundRect(cx - g.w, cy - g.t, g.w * 2, g.t + g.b, g.r);
  else if (g.k === 'wide') { const l = cx - g.w, r = cx + g.w, t = cy - g.t, b = cy + g.b; c.moveTo(l + 40, t); c.lineTo(r - 40, t); c.quadraticCurveTo(r, t, r, t + 50); c.lineTo(r - 26, b); c.lineTo(l + 26, b); c.lineTo(l, t + 50); c.quadraticCurveTo(l, t, l + 40, t); }
  else if (g.k === 'trap') { poly(c, cx - g.w, cy - g.t, cx + g.w, cy - g.t, cx + g.w * .86, cy + g.b, cx - g.w * .86, cy + g.b); c.closePath(); }
  else if (g.k === 'round') c.arc(x.bs.x, x.bs.y, g.r, 0, 7);
  else if (g.k === 'visor') { c.fillStyle = 'rgba(0,0,0,0)'; c.moveTo(cx - 470, cy - 90); c.quadraticCurveTo(cx - 440, cy - 270, cx, cy - 285); c.quadraticCurveTo(cx + 440, cy - 270, cx + 470, cy - 90); }
  c.fill(); c.stroke(); c.restore();
};

// ---------- heading ----------
function heading(c, x) {
  const o = x.S.hdg, { cx, cy, hdg } = x; if (o.t === 'none') return;
  const name = v => o.lab === 2 ? String(Math.round(v / 10)).padStart(2, '0') : v % 90 ? String(v).padStart(3, '0') : 'NESW'[v / 90];
  if (o.t === 'two') { strokeText(c, String(Math.floor(hdg / 10)).padStart(2, '0'), cx, x.B.touchUI ? Math.max(cy + o.y, 114 / x.B.hudK + 14) : cy + o.y, 16, 'c'); return; }
  if (o.t === 'horizon') { // figures ride on the horizon line itself
    if (!x.ladder) { strokeText(c, String(Math.round(hdg) % 360).padStart(3, '0'), cx, 30, 14, 'c'); return; }
    c.save(); c.translate(x.bs.x, x.bs.y); c.rotate(x.hang); const y = clamp(x.pitch * x.ppr, -x.lim, x.lim);
    for (let h = -30; h <= 30; h += 10) { const v = Math.round(hdg / 10) * 10 + h, X = (v - hdg) * 6.2; if (Math.abs(X) > 180) continue; c.beginPath(); poly(c, X, y, X, y - 7); ink(c); if (v % 20 === 0) strokeText(c, String(((v + 360) % 360) / 10).padStart(2, '0'), X, y - 16, 9, 'c'); } c.restore();
    strokeText(c, String(Math.round(hdg) % 360).padStart(3, '0'), cx, 30, 14, 'c'); return;
  }
  if (o.t === 'compass') { // a magnetic compass strip on the canopy frame
    const y = 22; c.save(); c.shadowBlur = 0; c.fillStyle = 'rgba(8,10,12,.82)'; c.strokeStyle = shade(x.S.spd.paint, .9); c.lineWidth = 4; c.beginPath(); c.roundRect(cx - 78, y - 4, 156, 34, 14); c.fill(); c.stroke(); c.clip(); c.strokeStyle = c.fillStyle = '#f3efe0'; c.lineWidth = 1.2;
    for (let h = -50; h <= 50; h += 10) { const v = Math.round(hdg / 10) * 10 + h, X = cx + Math.sin((v - hdg) * D2R) * 104; c.beginPath(); poly(c, X, y + 20, X, y + (v % 30 ? 25 : 30)); c.stroke(); if (v % 30 === 0) { const w = (v + 360) % 360; c.textAlign = 'center'; c.font = `700 12px ${FONT}`; c.fillText(w % 90 ? w / 10 : (x.S.cyr ? 'СВЮЗ' : x.S.nation === 'dew' ? 'NOSW' : 'NESW')[w / 90], X, y + 11); } }
    c.strokeStyle = '#ff6a4d'; c.lineWidth = 1.6; c.beginPath(); poly(c, cx, y - 2, cx, y + 30); c.stroke(); c.restore(); return;
  }
  const low = o.at !== 'top', hw = o.w ?? (o.at === 'mid' ? 100 : 160), y0 = o.at === 'top' ? 20 : o.at === 'mid' ? midY(x) : cy + 196;
  c.save(); c.beginPath(); c.rect(cx - hw, y0, hw * 2, 30); c.clip(); c.beginPath(); if (o.line) poly(c, cx - hw, y0 + 28, cx + hw, y0 + 28);
  for (let h = -60; h <= 60; h += 5) { const v = Math.round(hdg / 5) * 5 + h, X = cx + (v - hdg) * 4; poly(c, X, y0 + 28, X, y0 + (v % 10 ? 24 : 19)); } ink(c);
  for (let h = -60; h <= 60; h += 10) { const v = Math.round(hdg / 10) * 10 + h, X = cx + (v - hdg) * 4; if (v % (o.lab === 2 ? 10 : 20) === 0) strokeText(c, name((v + 360) % 360), X, y0 + 8, 9, 'c'); } c.restore();
  c.beginPath(); poly(c, cx, y0 + 31, cx - 5, y0 + 39, cx + 5, y0 + 39); low && o.at === 'low' ? ink(c) : c.closePath(); blot(c);
}

// ---------- cockpit panels ----------
const screw = (c, x, y, col) => { c.fillStyle = shade(col, .55); c.beginPath(); c.arc(x, y, 2.4, 0, 7); c.fill(); c.strokeStyle = shade(col, 1.35); c.lineWidth = .8; c.beginPath(); poly(c, x - 1.6, y - 1.2, x + 1.6, y + 1.2); c.stroke(); };
function plate(c, x, y, w, h, p, r) { // painted metal or plastic behind an instrument
  const g = c.createLinearGradient(x, y, x, y + h); g.addColorStop(0, hexA(shade(p, 1.12), .95)); g.addColorStop(1, hexA(shade(p, .72), .95)); c.fillStyle = g; c.strokeStyle = shade(p, .4); c.lineWidth = 1.5; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); c.stroke();
}
function arcGauge(c, x, y, r, f, label, val, paint, col, ink) {
  c.fillStyle = shade(paint, .5); c.beginPath(); c.arc(x, y, r + 3, 0, 7); c.fill(); c.fillStyle = '#0b0e10'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,.16)'; c.beginPath(); c.arc(x, y, r - 4, 2.3, 7.1); c.stroke(); c.strokeStyle = col; if (f > .01) { c.beginPath(); c.arc(x, y, r - 4, 2.3, 2.3 + 4.8 * f); c.stroke(); }
  const a = 2.3 + 4.8 * f; c.strokeStyle = ink; c.lineWidth = 1.8; c.beginPath(); poly(c, x, y, x + Math.cos(a) * (r - 7), y + Math.sin(a) * (r - 7)); c.stroke();
  c.textAlign = 'center'; c.fillStyle = '#fff'; c.font = `700 11px ${FONT}`; c.fillText(val, x, y + r - 6); c.fillStyle = ink; c.font = `600 9px ${FONT}`; c.fillText(label, x, y + r + 10);
}

export const Hud = {
  // The flight symbology. Returns the boresight point on screen (the hit marker is drawn there).
  flightHUD(c, W, H, P, fwd, S) {
    const cx = W / 2, cy = H / 2, col = S.col, cq = this.camera.quaternion, fm = P.stats.fm;
    c.save(); c.shadowBlur = 0; c.strokeStyle = c.fillStyle = col; c.lineWidth = S.lw;
    const bs = this.project(t1.copy(P.pos).addScaledVector(fwd, this.gunD ?? 600)); // the gun's aiming distance, so the sight and the lead ring agree
    if (bs.behind) bs.x = bs.y = -1e4; // free look can put the nose behind the camera
    const cr = t2.set(1, 0, 0).applyQuaternion(cq).clone(), cu = t3.set(0, 1, 0).applyQuaternion(cq).clone(), hd = t4.set(0, 0, -1).applyQuaternion(cq).cross(UP);
    const look = Math.abs(this.lookYaw || 0) < .35 && Math.abs(this.lookPitch || 0) < .35, right = t1.set(-1, 0, 0).applyQuaternion(P.q);
    const dt = Math.max(this._hudDt || .016, .001), sp0 = this._hudSp ?? P.speed;
    this._hudAcc = (this._hudAcc ?? 0) * .9 + ((P.speed - sp0) / dt) * .1; this._hudSp = P.speed;
    const gl = P.gLoad ?? 1; P._gmx = P.alive ? Math.max(P._gmx || 1, gl) : 1;
    const T = Math.max(216.65, 288.15 - .0065 * P.pos.y), kt = !S.metric, aoa = (P.aoa || 0) / D2R, up = t2.set(0, 1, 0).applyQuaternion(P.q);
    const x = {
      B: this, P, S, W, H, cx, cy, col, bs, fm, kt, gl, aoa, fp: null, acc: this._hudAcc, mach: P.speed / (20.05 * Math.sqrt(T)), agl: P.pos.y - this.world.height(P.pos.x, P.pos.z),
      tgt: P.target?.alive ? P.target.pos.distanceTo(P.pos) : 0, hdg: ((-Math.atan2(fwd.x, fwd.z) / D2R) % 360 + 360) % 360,
      hang: hd.lengthSq() > 1e-4 ? Math.atan2(-hd.dot(cu), hd.dot(cr)) : 0, roll: Math.atan2(-right.dot(cu), right.dot(cr)), bank: Math.atan2(-right.y, up.y),
      gc: gl > fm.gmax * .92 || gl < -2 ? Y : null, ac: P.stalled ? R : aoa > fm.alphaS * 57.3 * .85 ? Y : null,
      pitch: Math.asin(clamp(fwd.y, -1, 1)), ppr: H / (this.camera.fov * D2R), lim: H * (S.ladder.t === 'hmd' ? .24 : S.hdg.at === 'mid' ? (this.touchUI ? .1 : .2) : .3), ladder: false,
    };
    glass(c, x);
    if (!bs.behind) { c.save(); c.translate(bs.x, bs.y); c.strokeStyle = c.fillStyle = S.sightCol; sight(c, x, S.sight); c.restore(); }
    // flight path marker: where the aircraft is going, which lags the nose by alpha and sideslip
    if (S.fpm !== 'none' && P.speed > 1) { const f = this.project(t1.copy(P.pos).addScaledVector(P.vel, 600 / P.speed)); if (!f.behind) { x.fp = f; c.save(); c.translate(f.x, f.y); c.beginPath(); FPM[S.fpm](c); ink(c); c.restore(); } }
    // pitch ladder: centred on the nose and turned to the horizon as the camera sees it; hidden in free look
    const L = S.ladder;
    if (L.t !== 'none' && !bs.behind && look && hd.lengthSq() > 1e-4) {
      x.ladder = true; c.save(); c.translate(bs.x, bs.y); c.rotate(x.hang); c.strokeStyle = hexA(col, .68); const step = L.step ?? 90;
      for (let deg = -Math.floor(85 / step) * step; deg <= 85; deg += step) { const y = (x.pitch - deg * D2R) * x.ppr; if (Math.abs(y) < x.lim) RUNG[L.t](c, x, L, deg, y); } c.restore();
      if (L.t === 'side') { // Flanker and Fulcrum: the pitch scale is a short vertical strip at the right
        const X = cx + (L.x ?? 185), p = x.pitch / D2R; c.save(); c.beginPath(); c.rect(X - 6, cy - 80, 60, 160); c.clip(); c.beginPath(); for (let d = -90; d <= 90; d += 5) { const y = cy - (d - p) * 4; poly(c, X, y, X + (d % 10 ? 6 : 12), y); } ink(c); for (let d = -90; d <= 90; d += 10) if (Math.abs(d - p) < 21) strokeText(c, d, X + 18, cy - (d - p) * 4, 8); c.restore();
        c.beginPath(); poly(c, X - 3, cy, X - 11, cy - 5, X - 11, cy + 5); c.closePath(); blot(c);
      }
    }
    // speed and altitude in the cockpit's own units
    const v = Math.round(P.speed * (kt ? 1.944 : 3.6)), h = Math.round(P.pos.y * (kt ? 3.281 : 1)), jet = P.ac.era === 'jet';
    INST[S.spd.t](c, x, S.spd, { x: cx + (S.spd.x ?? (S.spd.t === 'tape' ? -300 : -240)), s: -1, v, step: kt ? 20 : 50, rev: 100, max: jet ? (kt ? 1400 : 2600) : (kt ? 450 : 850), vc: P.boosting ? Y : S.col, lab: S.spd.t === 'dial' ? (S.cyr ? 'СКОРОСТЬ КМ/Ч' : S.nation === 'dew' ? 'FAHRT KM/H' : kt ? 'AIRSPEED KT' : 'KM/H') : S.cyr ? 'КМ/Ч' : kt ? 'KT' : 'KM/H' });
    INST[S.alt.t](c, x, S.alt, { x: cx + (S.alt.x ?? (S.alt.t === 'tape' ? 300 : 240)), s: 1, v: h, step: kt ? 500 : 100, rev: 1000, short: kt, vc: P.pos.y < 300 ? R : S.col, lab: S.alt.t === 'dial' ? (S.cyr ? 'ВЫСОТА М' : S.nation === 'dew' ? 'HOEHE M' : kt ? 'ALTITUDE FT' : 'ALTITUDE M') : S.cyr ? 'М' : kt ? 'FT' : 'M' });
    // read-out blocks
    for (const b of S.blk) {
      const lx = S.spd.t === 'flank' ? -230 : S.spd.x ?? (S.spd.t === 'tape' ? -300 : -240), rx = S.alt.t === 'flank' ? 170 : S.alt.x ?? (S.alt.t === 'tape' ? 300 : 240), below = o => o.t === 'tape' ? 126 : (o.y ?? (-40)) + (o.t === 'dots' || o.t === 'needle' ? 58 : 32);
      let [X, yy, al, row] = b.at === 'dial' ? [cx, cy + 216, 'c', 1] : b.at === 'low' ? [cx - 250, cy + 100, 'l', 0] : b.at === 'topleft' ? [cx - 330, cy - 140, 'l', 0] : b.at === 'right' ? [cx + rx - 34, cy + (S.alt.t === 'dial' ? 30 : Math.max(below(S.alt), 60)), 'l', 0] : b.at === 'underspd' ? [cx + lx - 34, cy + below(S.spd), 'l', 0] : [cx + lx - 34, cy + Math.max(below(S.spd), 60), 'l', 0];
      if (b.at === 'left' && S.blk.some(o => o.at === 'underspd')) yy = cy + Math.max(below(S.spd) + 40, 60);
      const items = b.f.map(k => F[k](x)).filter(Boolean);
      items.forEach(([t, cl], i) => { c.strokeStyle = cl ?? col; if (row) strokeText(c, t, cx + (i ? 240 : -240), yy, 12, 'c'); else strokeText(c, t, X, yy + i * 18, 10, al); });
      c.strokeStyle = col;
    }
    if (!bs.behind) for (const e of S.ex) EXTRA[e](c, x);
    heading(c, x);
    c.shadowBlur = 5; this.flightCues(c, cx, cy, P, S, gl);
    c.restore();
    return bs;
  },

  // Lower-left panel: aircraft, hull, burner, countermeasures and weapons, in the jet's own cockpit style.
  drawStatus(c, x, y) {
    const P = this.player, S = this.styleOf(P), p = S.panel, w = 250, h = 96, t = y - h, hp = clamp(P.hp / P.stats.hp, 0, 1), jet = P.ac.era === 'jet';
    const hc = hp > .5 ? '#7dffb0' : hp > .25 ? Y : R, name = P.ac.name.toUpperCase(), steam = p.k === 'steam', ink = steam ? '#f1ede0' : p.ink;
    c.save(); c.shadowBlur = 0; c.textBaseline = 'middle';
    let tx = x + 12, tw = w - 24, bars = true;
    if (steam) {
      plate(c, x, t, w, h, p.paint, 5); for (const [a, b] of [[6, 6], [w - 6, 6], [6, h - 6], [w - 6, h - 6]]) screw(c, x + a, t + b, p.paint);
      const T = TICK[p.tick ?? 'us']; arcGauge(c, x + 30, t + 38, 22, hp, S.cyr ? 'КОРПУС' : 'HULL', Math.max(0, Math.ceil(P.hp)), p.paint, hc, T.ink); arcGauge(c, x + 80, t + 38, 22, P.boost, S.cyr ? 'ФОРСАЖ' : jet ? 'BURNER' : 'BOOST', Math.round(P.boost * 100), p.paint, '#ffb347', T.ink);
      c.fillStyle = 'rgba(8,10,12,.82)'; c.beginPath(); c.roundRect(x + 110, t + 8, w - 120, h - 16, 3); c.fill(); tx = x + 117; tw = w - 132; bars = false;
    } else if (p.k === 'pane') {
      c.fillStyle = 'rgba(3,8,14,.8)'; c.strokeStyle = hexA(p.ink, .55); c.lineWidth = 1.2; c.beginPath(); c.roundRect(x, t, w, h, p.round ? 14 : 3); c.fill(); c.stroke();
      c.fillStyle = hexA(p.ink, .16); c.fillRect(x + 1, t + 1, w - 2, 24); if (p.split) { c.fillStyle = hexA(p.ink, .3); for (let i = 1; i <= p.split; i++) c.fillRect(x + 1, t + 25 + i * 71 / (p.split + 1), w - 2, 1); }
    } else {
      plate(c, x, t, w, h, p.paint, p.k === 'crt' ? 9 : 4); c.fillStyle = p.k === 'crt' ? shade(p.ink, .09) : '#05090c'; c.beginPath(); c.roundRect(x + 7, t + 6, w - 14, h - 12, p.k === 'crt' ? 10 : 2); c.fill(); tx = x + 14; tw = w - 28;
      if (p.k === 'mfd') { c.fillStyle = shade(p.paint, 1.5); for (let i = 0; i < p.btn; i++) { const X = x + 24 + i * (w - 48) / (p.btn - 1); c.fillRect(X - 5, t + 1.5, 10, 3); c.fillRect(X - 5, y - 4.5, 10, 3); } }
      else { c.fillStyle = 'rgba(0,0,0,.28)'; for (let i = 0; i < h - 12; i += 3) c.fillRect(x + 7, t + 6 + i, w - 14, 1); }
    }
    c.textAlign = 'left'; c.fillStyle = ink; c.font = `700 ${steam ? 11 : 13}px ${FONT}`; c.fillText(name, tx, t + 17, tw);
    if (bars) {
      const seg = p.k === 'crt' ? 20 : 0, bar = (yy, hh, f, col) => { c.fillStyle = hexA(p.ink, .15); c.fillRect(tx, yy, tw, hh); c.fillStyle = col; if (!seg) c.fillRect(tx, yy, tw * f, hh); else for (let i = 0; i < Math.round(seg * f); i++) c.fillRect(tx + i * tw / seg, yy, tw / seg - 2, hh); };
      bar(t + 29, 8, hp, hc); bar(t + 42, 4, P.boost, '#ffb347');
      c.fillStyle = ink; c.font = `600 12px ${FONT}`; c.fillText(`HULL ${Math.max(0, Math.ceil(P.hp))}   ${jet ? 'BURNER' : 'BOOST'} ${Math.round(P.boost * 100)}%   ${jet ? 'CM' : 'CHAFF'} ${P.flares}${P.stats.ecm ? ' ECM' : ''}${P.radarOn === false ? '   RADAR OFF' : ''}`, tx, t + 57, tw);
    } else { c.fillStyle = ink; c.font = `600 11px ${FONT}`; c.fillText(`${jet ? 'CM' : 'CHAFF'} ${P.flares}${P.stats.ecm ? ' ECM' : ''}${P.radarOn === false ? '  RADAR OFF' : ''}`, tx, t + 33, tw); }
    // weapon groups, two rows, the selected one marked (the switch key cycles them)
    c.font = `600 11px ${FONT}`; let gx = tx, gy = t + (bars ? 71 : 50); const last = bars ? t + 84 : t + 80;
    P.groups.forEach((g, i) => {
      const n = this.groupAmmo(P, g), txt = `${i === P.sel ? '▸' : ''}${i < 7 ? i + 1 + ' ' : ''}${this.groupLabel(g)} ${n}`, m = c.measureText(txt).width;
      if (gx > tx && gx + m > tx + tw && gy + 13 <= last) { gx = tx; gy += bars ? 13 : 15; }
      c.fillStyle = i === P.sel ? (n > 0 ? Y : R) : hexA(steam ? '#f1ede0' : p.ink, .72); c.fillText(txt, gx, gy); gx += m + 12;
    });
    c.restore();
  },

  // The case around the radar picture and the shape it is clipped to. Returns the scope's accent colour.
  scopeCase(c, x, y, r, s) {
    const box = s.k === 'mfd' || s.k === 'pane' || s.sq || s.k === 'map', path = k => { c.beginPath(); box ? c.roundRect(x - r - k, y - r - k, 2 * (r + k), 2 * (r + k), s.k === 'pane' ? 4 : s.k === 'crt' ? 16 : 5) : c.arc(x, y, r + k, 0, 7); };
    c.save(); c.shadowBlur = 0;
    if (s.k === 'pane') { path(0); c.fillStyle = 'rgba(3,8,14,.8)'; c.fill(); c.strokeStyle = hexA(s.ink, .6); c.lineWidth = 1.4; c.stroke(); }
    else {
      const g = c.createLinearGradient(x, y - r, x, y + r); g.addColorStop(0, shade(s.paint, 1.15)); g.addColorStop(1, shade(s.paint, .65)); path(s.hood ? 13 : 9); c.fillStyle = g; c.fill(); c.strokeStyle = shade(s.paint, .4); c.lineWidth = 1.5; c.stroke();
      if (s.k === 'mfd') { c.fillStyle = shade(s.paint, 1.55); for (let i = 0; i < s.btn; i++) { const o = -r + 22 + i * (2 * r - 44) / (s.btn - 1); c.fillRect(x + o - 5, y - r - 7, 10, 4); c.fillRect(x + o - 5, y + r + 3, 10, 4); c.fillRect(x - r - 7, y + o - 5, 4, 10); c.fillRect(x + r + 3, y + o - 5, 4, 10); } }
      else for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) screw(c, x + a * (box ? r + 4 : r * .78), y + b * (box ? r + 4 : r * .78), s.paint);
      if (s.hood) { path(4); c.strokeStyle = '#0a0c0d'; c.lineWidth = 7; c.stroke(); }
      path(0); c.fillStyle = s.k === 'map' ? '#cbbf9b' : s.k === 'crt' ? shade(s.ink, .1) : '#060b10'; c.fill();
    }
    c.restore(); path(0); c.clip();
  },
  // Over the terrain picture: tint, range rings, sweep, map grid.
  scopeFace(c, x, y, r, s) {
    const ink = s.ink ?? '#4a3d22'; c.save(); c.shadowBlur = 0; c.lineWidth = 1;
    if (s.k === 'crt') { c.globalCompositeOperation = 'color'; c.fillStyle = s.ink; c.fillRect(x - r, y - r, 2 * r, 2 * r); c.globalCompositeOperation = 'source-over'; c.fillStyle = 'rgba(0,10,5,.58)'; c.fillRect(x - r, y - r, 2 * r, 2 * r); }
    else if (s.k === 'map') { c.globalCompositeOperation = s.film ? 'source-over' : 'color'; c.fillStyle = s.film ? 'rgba(255,240,200,.12)' : '#b89a62'; c.fillRect(x - r, y - r, 2 * r, 2 * r); c.globalCompositeOperation = 'source-over'; c.fillStyle = 'rgba(20,14,4,.12)'; c.fillRect(x - r, y - r, 2 * r, 2 * r); }
    else { c.fillStyle = 'rgba(3,9,14,.3)'; c.fillRect(x - r, y - r, 2 * r, 2 * r); }
    c.strokeStyle = hexA(ink, .5);
    if (s.k === 'map') { c.beginPath(); for (let i = -1; i <= 1; i++) { poly(c, x + i * r / 1.5, y - r, x + i * r / 1.5, y + r); poly(c, x - r, y + i * r / 1.5, x + r, y + i * r / 1.5); } c.stroke(); }
    else {
      const n = s.big ? 4 : s.k === 'pane' ? 3 : 2; for (let i = 1; i <= n; i++) { c.beginPath(); c.arc(x, y, r * i / n, 0, 7); c.stroke(); }
      if (s.split) { c.beginPath(); for (let i = 1; i <= s.split; i++) poly(c, x - r + i * 2 * r / (s.split + 1), y - r, x - r + i * 2 * r / (s.split + 1), y - r + 10); c.stroke(); }
      const half = (s.wedge ?? (s.k === 'crt' ? 180 : 60)) * D2R, a = half > 3 ? this.time * 2.2 : Math.sin(this.time * 2.2) * half; // antenna sweep; a wedge shows the scan limits
      if (half < 3) { c.beginPath(); poly(c, x - Math.sin(half) * r * 1.4, y - Math.cos(half) * r * 1.4, x, y, x + Math.sin(half) * r * 1.4, y - Math.cos(half) * r * 1.4); c.stroke(); }
      if (this.player.radarOn !== false) { c.strokeStyle = hexA(ink, .55); c.beginPath(); poly(c, x, y, x + Math.sin(a) * r * 1.4, y - Math.cos(a) * r * 1.4); c.stroke(); }
    }
    c.restore();
  },
};
