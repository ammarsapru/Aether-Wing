// Sound design for the game: every effect is rendered once into a buffer from layered physical parts (pressure
// pulse, body, crackle, echo) and then played back like a recording. Pure maths, no Web Audio and no files, so it
// also runs in Node for tests.
//
// House rule: no bare white noise. Broadband sound is always shaped to fall away with frequency, because flat
// noise held for more than a moment is heard as radio static rather than as a jet.
const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// deterministic noise (each effect sounds the same on every launch)
function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const buf = (sr, dur) => new Float32Array(Math.ceil(sr * dur));
function white(sr, dur, R) { const b = buf(sr, dur); for (let i = 0; i < b.length; i++) b[i] = R() * 2 - 1; return b; }
// state-variable filter, 12 dB/oct; f may be a number or a function of time in seconds (for sweeps). Returns a new buffer.
function filt(x, sr, mode, f, q = .7) {
  const y = new Float32Array(x.length), k = 1 / q, moving = typeof f === 'function';
  let a = 0, b = 0, g = 0, h = 0;
  for (let i = 0; i < x.length; i++) {
    if (i === 0 || (moving && i % 32 === 0)) { g = Math.tan(Math.PI * clamp(moving ? f(i / sr) : f, 10, sr * .45) / sr); h = 1 / (1 + g * (g + k)); }
    const v3 = x[i] - b, v1 = h * (a + g * v3), v2 = b + g * v1;
    a = 2 * v1 - a; b = 2 * v2 - b;
    y[i] = mode === 'lp' ? v2 : mode === 'bp' ? v1 * k : x[i] - k * v1 - v2;
  }
  return y;
}
const lp = (x, sr, f, q) => filt(x, sr, 'lp', f, q), bp = (x, sr, f, q) => filt(x, sr, 'bp', f, q), hp = (x, sr, f, q) => filt(x, sr, 'hp', f, q);
const lp4 = (x, sr, f) => lp(lp(x, sr, f, .54), sr, f, 1.3); // 24 dB/oct
// mix y into x at time t, with a gain or an envelope function of the time since t
function add(x, y, sr, gain = 1, t = 0) {
  const o = Math.round(t * sr), n = Math.min(y.length, x.length - o), fn = typeof gain === 'function';
  for (let i = 0; i < n; i++) x[o + i] += y[i] * (fn ? gain(i / sr) : gain);
  return x;
}
const pluck = (a, d) => t => t < a ? t / a : Math.exp(-(t - a) / d);       // attack a, then decay with time constant d
const swell = (a, h, d) => t => t < a ? Math.sin(t / a * Math.PI / 2) ** 2 : t < a + h ? 1 : Math.exp(-(t - a - h) / d);
function sine(sr, dur, f, phase = 0) { const b = buf(sr, dur), fn = typeof f === 'function'; let p = phase; for (let i = 0; i < b.length; i++) { b[i] = Math.sin(p); p += TAU * (fn ? f(i / sr) : f) / sr; } return b; }
const drive = (x, k) => { const n = Math.tanh(k); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * k) / n; return x; };
function peakTo(x, p) { let m = 1e-9; for (const v of x) m = Math.max(m, Math.abs(v)); for (let i = 0; i < x.length; i++) x[i] *= p / m; return x; }
function rmsTo(x, r) { let s = 0; for (const v of x) s += v * v; const k = r / (Math.sqrt(s / x.length) || 1); for (let i = 0; i < x.length; i++) x[i] *= k; return x; }
function fadeOut(x, sr, t) { const n = Math.min(x.length, Math.round(t * sr)); for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n; return x; }
// seamless loop: the last `t` seconds are blended (equal power) into the start and cut off
function loop(x, sr, t) {
  const n = Math.round(t * sr), L = x.length - n, y = x.slice(0, L);
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI / 2; y[i] = x[i] * Math.sin(a) + x[L + i] * Math.cos(a); }
  return y;
}
// a blast's pressure pulse: near-instant rise, fall through zero, slow recovery (Friedlander wave)
function blast(sr, len) { const b = buf(sr, len * 6), a = Math.max(2, sr * .0002); for (let i = 0; i < b.length; i++) { const t = i / sr / len; b[i] = (1 - t) * Math.exp(-t * 1.3) * Math.min(1, i / a); } return b; }
// outdoor echo: a few late, progressively duller copies
function echo(x, sr, taps) { const y = x.slice(); for (const [t, g, f] of taps) add(y, lp(x, sr, f), sr, g, t); return y; }
// crackle: random sharp pressure spikes, the tearing edge of a hot, fast exhaust
function crackle(sr, dur, rate, len, R) {
  const b = buf(sr, dur), n = rate * dur, w = Math.max(4, Math.round(len * sr));
  for (let k = 0; k < n; k++) { const o = Math.floor(R() * (b.length - w)), a = .25 + R() ** 3; for (let i = 0; i < w; i++) b[o + i] += a * (1 - 2 * i / w) * Math.min(1, i / 3); }
  return b;
}
// slow random level wander around 1, so held sounds breathe instead of sitting still
function wander(sr, dur, f, depth, R) { const b = lp(lp(white(sr, dur, R), sr, f), sr, f); rmsTo(b, depth); for (let i = 0; i < b.length; i++) b[i] = Math.max(.2, 1 + b[i]); return b; }
const mul = (x, y) => { for (let i = 0; i < x.length; i++) x[i] *= y[i]; return x; };

// ---------- engines (loops) ----------
// jet at dry power: a deep, soft-edged roar
function jet(sr) {
  const R = rng(11), D = 6.5, x = buf(sr, D);
  add(x, rmsTo(lp4(white(sr, D, R), sr, 95), 1), sr, .85);
  add(x, rmsTo(bp(lp4(white(sr, D, R), sr, 420), sr, 170, .8), 1), sr, .75);
  add(x, rmsTo(lp4(white(sr, D, R), sr, 650), 1), sr, .28);
  mul(x, wander(sr, D, 5, .12, R));
  return rmsTo(loop(hp(x, sr, 28), sr, .5), .2);
}
// afterburner: heavier low end, rolling rumble and crackle
function burner(sr) {
  const R = rng(23), D = 6.5, x = buf(sr, D);
  add(x, mul(rmsTo(lp4(white(sr, D, R), sr, 80), 1), wander(sr, D, 9, .3, R)), sr, 1.1);
  add(x, mul(rmsTo(bp(white(sr, D, R), sr, 230, .9), 1), wander(sr, D, 14, .3, R)), sr, .75);
  add(x, rmsTo(lp4(crackle(sr, D, 85, .004, R), sr, 1100), 1), sr, .75);
  drive(x, .55);
  return rmsTo(loop(hp(x, sr, 28), sr, .5), .24);
}
// turbine: fan and compressor tones only, no noise
function turbine(sr) {
  const D = 4, x = buf(sr, D); // whole cycles over the loop, so it closes by itself
  for (const [f, g] of [[620, 1], [623.25, .7], [932, .4], [1240, .3], [1865, .12]]) add(x, sine(sr, D, Math.round(f * D) / D), sr, g);
  return rmsTo(x, .2);
}
// piston engine: 12 cylinders firing in turn, each a little different, through short exhaust stacks
function piston(sr) {
  const R = rng(31), D = 3.2, x = buf(sr, D), hzF = 90, n = Math.round(D * hzF), cyl = Array.from({ length: 12 }, () => .65 + R() * .5);
  const pop = add(buf(sr, .06), lp(blast(sr, .0045), sr, 900), sr, 1);
  for (let k = 0; k < n; k++) { const o = Math.round((k / hzF + (k % 2 ? .0011 : 0)) * sr), g = cyl[k % 12] * (.93 + R() * .14); for (let i = 0; i < pop.length; i++) x[(o + i) % x.length] += pop[i] * g; }
  const two = new Float32Array(x.length * 2); two.set(x); two.set(x, x.length); // filter the second lap, so the loop closes
  return rmsTo(lp(two, sr, 700).slice(x.length), .22);
}

// a small piece of steel tapped lightly: the overtones of a struck bar, high ones dying first, behind a tiny soft
// contact. again = further taps [time, level, pitch ratio].
function clink(sr, f, ring, again = []) {
  const x = buf(sr, .6);
  for (const [t0, lev, p] of [[0, 1, 1], ...again]) {
    for (const [m, g, d] of [[1, .5, 1], [1.007, .25, .9], [2.756, .3, .5], [5.404, .1, .22]]) add(x, sine(sr, .45, f * p * m), sr, t => lev * g * pluck(.0015, ring * d)(t), t0);
    add(x, sine(sr, .06, f * p * .24), sr, t => lev * .3 * pluck(.002, .012)(t), t0);
  }
  return peakTo(fadeOut(lp(x, sr, 5200), sr, .1), .5);
}

// ---------- one-shots ----------
const GEN = {
  jet, burner, turbine, piston,
  // afterburner lighting: a beat of suction, the hard thump of fuel catching, then the roar opening up
  abLight(sr) {
    const R = rng(41), D = 2.2, x = buf(sr, D);
    add(x, bp(white(sr, .12, R), sr, 260, 1), sr, t => .5 * (t / .12) ** 2);
    add(x, sine(sr, 1, t => 34 + 62 * Math.exp(-t * 11)), sr, pluck(.004, .26), .11);
    add(x, lp(blast(sr, .012), sr, 1500), sr, .9, .11);
    const w = rmsTo(lp4(white(sr, 2, R), sr, t => 170 + 950 * Math.exp(-(((t - .1) / .16) ** 2)) + 160 * Math.exp(-t * 1.6)), .3);
    add(x, w, sr, swell(.07, .22, .5), .11);
    add(x, rmsTo(lp4(crackle(sr, 1.9, 130, .005, R), sr, 1300), .22), sr, swell(.05, .3, .45), .13);
    return peakTo(fadeOut(drive(x, 1.3), sr, .3), .95);
  },
  // burner cutting out: a soft low pop and the pressure falling away
  abOff(sr) {
    const R = rng(43), x = buf(sr, .9);
    add(x, sine(sr, .5, t => 40 + 40 * Math.exp(-t * 14)), sr, pluck(.006, .12));
    add(x, rmsTo(lp4(white(sr, .9, R), sr, t => 90 + 480 * Math.exp(-t * 6)), .3), sr, pluck(.02, .18));
    return peakTo(fadeOut(x, sr, .2), .8);
  },
  // Mach 1: the double crack of the bow and tail shocks, rolling away across the ground
  mach1(sr) {
    const R = rng(51), D = 3.6, x = buf(sr, D);
    for (const [t, g] of [[.02, 1], [.135, .85]]) {
      add(x, lp(blast(sr, .009), sr, 3800), sr, g, t);
      add(x, sine(sr, .6, u => 38 + 50 * Math.exp(-u * 16)), sr, u => .75 * g * pluck(.002, .13)(u), t);
      add(x, rmsTo(lp4(white(sr, .4, R), sr, 3400), .3), sr, u => 2.6 * g * pluck(.0006, .02)(u), t);
      add(x, rmsTo(lp4(white(sr, .4, R), sr, 1100), .3), sr, u => 1.2 * g * pluck(.001, .05)(u), t);
    }
    add(x, mul(rmsTo(lp4(white(sr, 3.4, R), sr, t => 80 + 300 * Math.exp(-t * 2.2)), .3), wander(sr, 3.4, 6, .35, R)), sr, swell(.05, .15, .8), .15);
    return peakTo(fadeOut(drive(echo(x, sr, [[.31, .22, 700], [.62, .13, 420]]), 1.4), sr, .6), .98);
  },
  // Mach 2: one deeper, heavier shock, with a rising surge as the air piles up behind it
  mach2(sr) {
    const R = rng(53), D = 4.4, x = buf(sr, D), t0 = .5;
    add(x, sine(sr, .55, t => 70 + 240 * (t / .55) ** 2), sr, t => .3 * (t / .5) ** 2 * (t > .5 ? Math.max(0, 1 - (t - .5) / .05) : 1));
    add(x, rmsTo(bp(white(sr, .55, R), sr, t => 150 + 900 * (t / .5) ** 2, 1.4), .25), sr, t => (t / .5) ** 3 * (t > .5 ? Math.max(0, 1 - (t - .5) / .05) : 1));
    for (const [t, g] of [[t0, 1], [t0 + .07, .9], [t0 + .23, .7]]) {
      add(x, lp(blast(sr, .014), sr, 3000), sr, g, t);
      add(x, rmsTo(lp4(white(sr, .5, R), sr, 1900), .3), sr, u => 1.7 * g * pluck(.0008, .045)(u), t);
      add(x, sine(sr, 1.4, u => 27 + 48 * Math.exp(-u * 9)), sr, u => .8 * g * pluck(.003, .3)(u), t);
    }
    add(x, mul(rmsTo(lp4(white(sr, 3.7, R), sr, t => 70 + 420 * Math.exp(-t * 1.8)), .34), wander(sr, 3.7, 5, .35, R)), sr, swell(.04, .3, .95), t0);
    return peakTo(fadeOut(drive(echo(x, sr, [[.42, .2, 600]]), 1.6), sr, .7), .98);
  },
  // missile: rail latch, motor lighting with a crack, then the burn tearing away and dropping in pitch
  missile(sr) {
    const R = rng(61), D = 2.9, x = buf(sr, D), t0 = .07;
    for (const [f, g] of [[410, .5], [1130, .25], [1790, .12]]) add(x, sine(sr, .08, f), sr, t => g * pluck(.001, .014)(t));
    add(x, lp(blast(sr, .005), sr, 5000), sr, 1, t0);
    add(x, sine(sr, .5, t => 48 + 90 * Math.exp(-t * 18)), sr, t => .8 * pluck(.002, .11)(t), t0);
    const away = t => 230 + 2300 * Math.exp(-t * 2.1); // closest and brightest at ignition
    add(x, rmsTo(lp4(white(sr, 2.8, R), sr, away), .3), sr, swell(.02, .18, .52), t0);
    add(x, rmsTo(bp(white(sr, 2.8, R), sr, t => 130 + 330 * Math.exp(-t * 1.7), 1.1), .3), sr, swell(.02, .25, .6), t0);
    add(x, rmsTo(lp4(crackle(sr, 2.8, 190, .0028, R), sr, away), .22), sr, swell(.01, .25, .5), t0);
    return peakTo(fadeOut(drive(x, 1.5), sr, .5), .95);
  },
  // unguided rocket: the same motor, smaller and gone sooner
  rocket(sr) {
    const R = rng(67), D = 1.3, x = buf(sr, D), away = t => 260 + 2600 * Math.exp(-t * 5);
    add(x, lp(blast(sr, .0035), sr, 5000), sr, 1);
    add(x, sine(sr, .3, t => 70 + 110 * Math.exp(-t * 22)), sr, t => .6 * pluck(.002, .06)(t));
    add(x, rmsTo(lp4(white(sr, 1.3, R), sr, away), .3), sr, swell(.008, .07, .2));
    add(x, rmsTo(lp4(crackle(sr, 1.3, 220, .0025, R), sr, away), .25), sr, swell(.006, .08, .2));
    return peakTo(fadeOut(drive(x, 1.4), sr, .3), .9);
  },
  boom(sr) {
    const R = rng(71), D = 3, x = buf(sr, D);
    add(x, lp(blast(sr, .016), sr, 3200), sr, 1);
    add(x, sine(sr, 1.4, t => 30 + 55 * Math.exp(-t * 7)), sr, pluck(.003, .3));
    add(x, rmsTo(lp4(white(sr, D, R), sr, t => 110 + 1700 * Math.exp(-t * 6)), .34), sr, pluck(.004, .42));
    add(x, rmsTo(lp4(crackle(sr, 2.4, 45, .007, R), sr, 800), .16), sr, swell(.2, .3, .5), .1); // wreckage
    return peakTo(fadeOut(drive(x, 1.8), sr, .6), .98);
  },
  airburst(sr) {
    const R = rng(73), x = buf(sr, 1.5);
    add(x, lp(blast(sr, .007), sr, 4500), sr, 1);
    add(x, sine(sr, .5, t => 55 + 80 * Math.exp(-t * 12)), sr, t => .7 * pluck(.002, .12)(t));
    add(x, rmsTo(lp4(white(sr, 1.5, R), sr, t => 160 + 1700 * Math.exp(-t * 10)), .3), sr, pluck(.003, .2));
    return peakTo(fadeOut(drive(x, 1.5), sr, .4), .95);
  },
  // a bomb or heavy missile on the ground: crack, then a long roll
  impact(sr) {
    const R = rng(79), D = 4, x = buf(sr, D);
    add(x, lp(blast(sr, .022), sr, 2600), sr, 1);
    add(x, sine(sr, 2, t => 24 + 46 * Math.exp(-t * 6)), sr, pluck(.003, .5));
    add(x, mul(rmsTo(lp4(white(sr, D, R), sr, t => 80 + 1100 * Math.exp(-t * 4)), .36), wander(sr, D, 6, .3, R)), sr, pluck(.006, .75));
    add(x, rmsTo(lp4(crackle(sr, 3, 40, .009, R), sr, 600), .16), sr, swell(.3, .4, .6), .15);
    return peakTo(fadeOut(drive(echo(x, sr, [[.45, .2, 500]]), 1.8), sr, .8), .98);
  },
  nuke(sr) {
    const R = rng(83), D = 7, x = buf(sr, D);
    add(x, sine(sr, 5, t => 22 + 24 * Math.exp(-t * 1.5)), sr, swell(.3, .8, 1.2));
    add(x, mul(rmsTo(lp4(white(sr, D, R), sr, t => 60 + 420 * Math.exp(-t * .9)), .4), wander(sr, D, 4, .35, R)), sr, swell(.35, 1, 1.4));
    return peakTo(fadeOut(drive(x, 1.8), sr, 1.5), .98);
  },
  // a jet passing close: the roar rushes up and falls in pitch as it goes by
  flyby(sr) {
    const R = rng(89), D = 2.6, x = buf(sr, D), c = .8, near = t => 1 / (1 + ((t - c) / (t < c ? .2 : .36)) ** 2), dop = t => 1 - .32 * Math.tanh((t - c) * 6);
    add(x, rmsTo(lp4(white(sr, D, R), sr, t => 160 + 1100 * near(t) * dop(t)), .3), sr, near);
    add(x, rmsTo(bp(white(sr, D, R), sr, t => 210 * dop(t), 1.4), .3), sr, t => .9 * near(t));
    add(x, sine(sr, D, t => 980 * dop(t)), sr, t => .05 * near(t));
    add(x, rmsTo(lp4(crackle(sr, D, 120, .004, R), sr, 1100), .2), sr, t => t > c - .1 ? near(t) : 0);
    return peakTo(fadeOut(x, sr, .4), .9);
  },
  // rounds striking metal
  hit(sr) {
    const R = rng(97), x = buf(sr, .28);
    for (const [f, g, d] of [[523, .5, .05], [1187, .4, .035], [2210, .2, .02], [3140, .1, .012]]) add(x, sine(sr, .28, f), sr, t => g * pluck(.0008, d)(t));
    add(x, lp(blast(sr, .003), sr, 3500), sr, .9);
    add(x, rmsTo(lp4(white(sr, .1, R), sr, 1400), .3), sr, pluck(.001, .015));
    return peakTo(fadeOut(x, sr, .05), .85);
  },
  // flare dispenser: cartridge thumps and a short soft burn
  flare(sr) {
    const R = rng(101), x = buf(sr, .8);
    for (const [t, g] of [[0, 1], [.075, .7]]) { add(x, lp(blast(sr, .005), sr, 1700), sr, g, t); add(x, sine(sr, .14, u => 90 + 90 * Math.exp(-u * 30)), sr, u => .8 * g * pluck(.002, .035)(u), t); }
    add(x, rmsTo(lp4(white(sr, .7, R), sr, t => 260 + 1200 * Math.exp(-t * 6)), .22), sr, swell(.03, .06, .14), .03);
    return peakTo(fadeOut(x, sr, .15), .85);
  },
  chaff(sr) {
    const x = buf(sr, .4);
    for (let i = 0; i < 4; i++) { add(x, lp(blast(sr, .0025), sr, 2600), sr, .8, i * .055); add(x, sine(sr, .08, 175 - i * 8), sr, t => .6 * pluck(.001, .016)(t), i * .055); }
    return peakTo(fadeOut(x, sr, .05), .75);
  },
  bombRelease(sr) {
    const x = buf(sr, .5);
    for (const [t, g] of [[0, 1], [.06, .55]]) { add(x, sine(sr, .2, u => 62 + 90 * Math.exp(-u * 28)), sr, u => g * pluck(.002, .05)(u), t); add(x, sine(sr, .06, 890), sr, u => .22 * g * pluck(.001, .01)(u), t); add(x, lp(blast(sr, .003), sr, 2200), sr, .5 * g, t); }
    return peakTo(fadeOut(x, sr, .1), .85);
  },
  // landing gear: hydraulics, then the leg locking
  gear(sr) {
    const x = buf(sr, 1.5);
    add(x, lp(sine(sr, 1.1, t => 104 + 14 * Math.min(1, t * 3)).map(v => Math.sign(v) * Math.abs(v) ** .5), sr, 420), sr, t => .22 * Math.min(1, t * 8) * (t > .95 ? Math.max(0, (1.1 - t) / .15) : 1));
    for (const [t, g] of [[0, .5], [1.05, 1]]) { add(x, sine(sr, .3, u => 58 + 70 * Math.exp(-u * 25)), sr, u => g * pluck(.002, .06)(u), t); add(x, sine(sr, .1, 640), sr, u => .2 * g * pluck(.001, .02)(u), t); add(x, lp(blast(sr, .004), sr, 1800), sr, .5 * g, t); }
    return peakTo(fadeOut(x, sr, .1), .8);
  },
  // a part being seated in the hangar: four small, soft workshop sounds
  seat1: sr => clink(sr, 1240, .075),                         // a pin dropped home
  seat2: sr => clink(sr, 930, .1, [[.085, .45, 1.19]]),       // a clamp closing, then settling
  seat3: sr => clink(sr, 1560, .06, [[.06, .6, .94], [.115, .4, 1.06]]), // three light ratchet clicks
  seat4: sr => clink(sr, 690, .12, [[.11, .35, 1.9]]),        // a heavier panel latch
};
export const SOUNDS = Object.keys(GEN);
export const render = (name, sr) => GEN[name](sr);

// ---------- guns ----------
// One round: muzzle blast, chest thump, bolt clatter and a short outdoor tail. crack = brightness (Hz),
// body = thump pitch (Hz), dec = how long it rings (s), bv = weight of the thump.
function round(V, sr, R, tail = 1) {
  const len = V.dec * 2.4 + .05, x = buf(sr, len), j = .96 + R() * .08;
  add(x, lp(blast(sr, .34 / V.crack * 4), sr, V.crack * 2.2 * j), sr, 1);
  add(x, rmsTo(lp4(white(sr, len, R), sr, t => V.body * 2 + V.crack * 1.3 * j * Math.exp(-t / V.dec * 3)), .3), sr, t => tail * pluck(.0008, V.dec * .4)(t));
  add(x, sine(sr, len, t => V.body * j * (.55 + .9 * Math.exp(-t / V.dec * 5))), sr, t => (.45 + V.bv * 1.4) * pluck(.0015, V.dec * .55)(t));
  add(x, sine(sr, .02, 1350 * j), sr, t => .1 * pluck(.0005, .004)(t));
  return fadeOut(x, sr, len * .3);
}
// A held burst: whole rounds laid end to end at the gun's true rate and wrapped, so it loops without a seam.
// Fast rotary guns merge into their tearing buzz by themselves because the rounds overlap.
export function gunLoop(V, sr) {
  const R = rng(200 + V.rps), n = Math.max(6, Math.round(V.rps * 1.2)), L = Math.round(n / V.rps * sr), x = new Float32Array(L), fast = V.kind === 'rotary';
  const takes = Array.from({ length: 5 }, () => round(V, sr, R, fast ? .6 : 1));
  for (let k = 0; k < n; k++) {
    const r = takes[Math.floor(R() * 5)], g = .9 + R() * .2, o = Math.round((k + (fast && k ? (R() - .5) * .05 : 0)) / V.rps * sr);
    for (let i = 0; i < r.length; i++) x[(o + i) % L] += r[i] * g;
  }
  return peakTo(drive(peakTo(x, 1), 1.6), .95);
}
// After a burst: its echo coming back off the ground (the last round itself rings out of the loop)
export function gunTail(V, sr) {
  const R = rng(300 + V.rps), x = buf(sr, .8);
  add(x, rmsTo(lp4(white(sr, .8, R), sr, t => V.body * 1.5 + 700 * Math.exp(-t * 7)), .3), sr, swell(.03, .03, .13));
  return peakTo(fadeOut(x, sr, .3), .5);
}
// Someone else's gun, heard from a distance: a short burst with the edge taken off
export function gunFar(V, sr) {
  const R = rng(400 + V.rps), n = Math.max(1, Math.round(V.rps * .12)), x = buf(sr, n / V.rps + .5);
  for (let k = 0; k < n; k++) add(x, round(V, sr, R), sr, .8 + R() * .2, k / V.rps);
  return peakTo(fadeOut(lp(x, sr, 1500), sr, .15), .8);
}
