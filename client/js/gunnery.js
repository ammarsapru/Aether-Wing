// Gunnery: what counts as a gun hit, tracer rounds, the lead sight's maths and the on-screen hit marker.
import { nationOf } from './livery.js?v=115';

// ---------- tracers ----------
// Tracer setting: 'off' (rounds are barely visible), 'mix' (every 4th round glows, like a real belt), 'all'.
export const TRACERS = ['off', 'mix', 'all'];
export const TRACER_LABEL = { off: 'Tracers off', mix: 'Tracers: every 4th round', all: 'Tracers: every round' };
const TRACER_COL = { red: [1.6, .05, .03], green: [.02, 1.1, .12], amber: [1.7, .5, .02], white: [1.6, 1.6, 1.7] };
const GREEN = new Set(['ru', 'su', 'cn']); // Soviet, Russian and Chinese ammunition burns green, most others red
const tracerColour = (id, ac) => TRACER_COL[id] ?? TRACER_COL[GREEN.has(ac.nation ?? nationOf(ac.id)) ? 'green' : 'red'];
// How the player's nth round looks: { w, len, col, glow } for the bullet
// (glow: drawn as a solid coloured streak with a bright core, so the colour holds against bright sky and cloud).
export function roundLook(n, { tracers, tracerCol }, ac) {
  const col = tracerColour(tracerCol, ac);
  if (tracers === 'all' || (tracers !== 'off' && n % 4 === 0)) return { w: 2, len: 38, col, glow: true };
  return { w: .3, len: 12, col: [.16, .16, .16] };
}

// ---------- hits ----------
// How close to an aircraft's centre a round has to pass. A person's rounds get a generous hit area that also
// grows with the distance flown (small, far targets are the hard ones); bots keep the tighter one, so the
// player is no easier to shoot down. Only guns use this: collisions and missile fuses have their own sizes.
export const hitRadius = (len, human, flown = 0) => human ? len * .6 + 3 + Math.min(6, flown * .006) : len * .42 + 1.5;

// ---------- lead sight ----------
// Where to point the nose so rounds meet the target. rel, rv: target position and velocity relative to the
// shooter (rounds inherit the shooter's velocity); acc: the target's acceleration; vb: muzzle speed.
// Writes the unit direction to out and returns the time of flight.
export function leadSolve(rel, rv, acc, vb, out) {
  let t = rel.length() / vb;
  for (let i = 0; i < 5; i++) {
    out.copy(rel).addScaledVector(rv, t).addScaledVector(acc, t * t / 2); out.y += 4.9 * t * t; // (aim above: rounds drop)
    t = out.length() / vb;
  }
  out.normalize();
  return t;
}

// ---------- hit marker ----------
const MARK = { hit: { t: .32, r: 15, l: 21, w: 4, col: '#fff' }, heavy: { t: .5, r: 18, l: 26, w: 5, col: '#ffd34d' }, kill: { t: .9, r: 21, l: 32, w: 6, col: '#ff3b4d' } };
// Four diagonal strokes that snap in on each hit: white for gun hits, amber for missiles and rockets, red with
// a ring for a kill. m: { kind, age }
export function drawHitMark(c, x, y, m, dt) {
  const K = MARK[m.kind]; m.age += dt;
  if (m.age >= K.t) return false;
  const pop = 1 + .4 * Math.exp(-m.age * 16);
  c.save(); c.translate(x, y); c.scale(pop, pop); c.shadowBlur = 0; c.lineCap = 'round'; c.globalAlpha = Math.min(1, (K.t - m.age) / (K.t * .4));
  c.beginPath();
  for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2, cs = Math.cos(a), sn = Math.sin(a); c.moveTo(cs * K.r, sn * K.r); c.lineTo(cs * (K.r + K.l), sn * (K.r + K.l)); }
  c.strokeStyle = 'rgba(0,0,0,.65)'; c.lineWidth = K.w + 3; c.stroke(); // dark edge: readable against bright sky and cloud
  c.strokeStyle = K.col; c.lineWidth = K.w; c.stroke();
  if (m.kind === 'kill') { c.lineWidth = 2; c.beginPath(); c.arc(0, 0, K.r + K.l + 10 + m.age * 45, 0, Math.PI * 2); c.stroke(); } // a thin ring spreading out
  c.restore();
  return true;
}
export const newMark = (cur, kind) => cur && cur.kind === 'kill' && kind !== 'kill' && cur.age < .5 ? cur : { kind, age: 0 };
