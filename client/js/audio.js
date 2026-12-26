// Game audio: plays the rendered effects (soundgen.js), the engine and the guns, plus short cockpit and menu tones.
import { SOUNDS, render, gunLoop, gunTail, gunFar } from './soundgen.js?v=111';

let ctx, master, engBus, engine;
export let muted = false;
const VOL = .6, bufs = new Map();

export function initAudio() {
  if (ctx) { ctx.resume?.(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = muted ? 0 : VOL;
    // limiter: several loud sounds at once are held back instead of clipping (clipping is heard as crackle)
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 14; lim.attack.value = .002; lim.release.value = .16;
    master.connect(lim).connect(ctx.destination);
    engBus = ctx.createGain(); engBus.connect(master);
    // render the effects one at a time in the background, so nothing hitches the first time it is heard
    const todo = [...SOUNDS], step = () => { const n = todo.shift(); if (!n) return; sound(n); setTimeout(step, 30); };
    setTimeout(step, 200);
  } catch { ctx = null; }
}
export function setMuted(m) { muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : VOL, ctx.currentTime, .02); }

function buffer(key, make) {
  let b = bufs.get(key);
  if (!b) { const x = make(ctx.sampleRate); b = ctx.createBuffer(1, x.length, ctx.sampleRate); b.copyToChannel(x, 0); bufs.set(key, b); }
  return b;
}
const sound = name => buffer(name, sr => render(name, sr));

let live = 0, seatT = -9, seatN = 0;
// play a rendered buffer once; vary = random pitch spread, so repeats don't sound stamped out
function play(b, vol = 1, { rate = 1, vary = .04, at = 0 } = {}) {
  if (!ctx || muted || vol < .01 || live > 28) return;
  const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; s.playbackRate.value = rate * (1 + (Math.random() - .5) * 2 * vary); g.gain.value = vol;
  s.connect(g).connect(master); s.start(ctx.currentTime + at); live++;
  s.onended = () => { live--; g.disconnect(); };
}
// dip the engine for a moment so a big one-shot reads clearly over it
function duck(to, hold) { if (!ctx) return; const t = ctx.currentTime, g = engBus.gain; g.cancelScheduledValues(t); g.setTargetAtTime(to, t, .015); g.setTargetAtTime(1, t + hold, .3); }

function tone(freq, dur, { type = 'sine', vol = .2, slide = 0, attack = .005 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + .05);
}

export function sfx(name, vol = 1) {
  if (!ctx || muted) return;
  const fx = (n, v, o) => play(sound(n), v * vol, o);
  switch (name) {
    // ---- menus ----
    case 'click': tone(1400, .05, { type: 'square', vol: .05 * vol }); break;
    case 'seat': { // a part seated in the hangar: a different one of four each time, and only every other part or so of a whole jet
      if (ctx.currentTime - seatT < .35) break;
      seatT = ctx.currentTime; seatN = (seatN + 1 + Math.floor(Math.random() * 3)) % 4; fx('seat' + (seatN + 1), .3, { vary: .05 }); break;
    }
    case 'buy': tone(880, .12, { type: 'triangle', vol: .15 }); setTimeout(() => tone(1320, .2, { type: 'triangle', vol: .15 }), 90); break;
    case 'deny': tone(200, .2, { type: 'square', vol: .08 }); break;
    case 'xp': tone(1200 + Math.random() * 400, .08, { type: 'triangle', vol: .06 }); break;
    case 'medal': [784, 988, 1175, 1568].forEach((f, i) => setTimeout(() => tone(f, i === 3 ? .45 : .12, { type: 'triangle', vol: .08 }), i * 90)); break; // rising arpeggio and a held top note
    // ---- weapons ----
    case 'missile': fx('missile', 1); if (vol > .6) duck(.45, .7); break;
    case 'rocket': fx('rocket', .75, { vary: .08 }); break;
    case 'bombRelease': fx('bombRelease', .7); break;
    case 'boom': fx('boom', .95, { vary: .1 }); break;
    case 'airburst': fx('airburst', .75, { vary: .1 }); break;
    case 'impact': fx('impact', 1); break; // ground shock: crack + long rumble
    case 'nukeFlash': fx('nuke', 1.2); break;
    case 'hit': fx('hit', .6, { vary: .12 }); break;
    case 'flareOut': fx('flare', .5); break;
    case 'chaff': fx('chaff', .4); break;
    // ---- the aircraft ----
    case 'mach1': fx('mach1', 1, { vary: 0 }); duck(.3, 1); break;
    case 'mach2': fx('mach2', 1.1, { vary: 0 }); duck(.25, 1.6); break;
    case 'flyby': fx('flyby', .9, { vary: .08 }); break;
    case 'gear': fx('gear', .5, { vary: 0 }); break;
    // ---- cockpit cues ----
    case 'locked': tone(1568, .25, { type: 'square', vol: .09 }); break;
    // seeker growl: vol carries lock progress 0..1 and raises the pitch
    case 'growl': tone(330 + 520 * vol, .1, { type: 'triangle', vol: .06, slide: 40 }); break;
    case 'lockSolid': tone(1568, .2, { type: 'triangle', vol: .07 }); break;
    case 'lockLost': tone(900, .14, { type: 'triangle', vol: .05, slide: -400 }); break;
    case 'rwr': tone(1180, .06, { type: 'square', vol: .06 }); setTimeout(() => tone(880, .06, { type: 'square', vol: .06 }), 80); break;
    case 'rwrSpike': for (let i = 0; i < 3; i++) setTimeout(() => tone(1950, .07, { type: 'square', vol: .08 }), i * 95); break; // new radar lock on you
    case 'launchWarn': for (let i = 0; i < 6; i++) setTimeout(() => tone(i % 2 ? 1250 : 1650, .06, { type: 'square', vol: .1 }), i * 70); break; // missile launch at you
    case 'warn': tone(740, .12, { type: 'triangle', vol: .13 }); break;
    case 'hitConfirm': tone(2200, .05, { type: 'square', vol: .05 }); break;
    case 'kill': tone(880, .1, { type: 'triangle', vol: .12 }); setTimeout(() => tone(1320, .12, { type: 'triangle', vol: .12 }), 90); setTimeout(() => tone(1760, .25, { type: 'triangle', vol: .1 }), 180); break;
  }
}

// ---------- the player's engine ----------
// jet: a deep roar and a quiet turbine tone that follow the throttle, and a separate afterburner layer that
// lights with a thump. prop: the firing of the cylinders, faster with speed and power.
// opts: { era, burner: has an afterburner, thrust: dry kN (bigger engines sound deeper), gun: gun voice id }
export function engineSound(on, { era = 'jet', burner = true, thrust = 80, gun } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime;
  if (!on) {
    if (!engine) return;
    engine.g.gain.setTargetAtTime(0, t, .15); for (const s of engine.src) s.stop(t + 1); engine = null; return;
  }
  if (engine) return;
  const g = ctx.createGain(); g.gain.value = 0; g.connect(engBus);
  const src = [], layer = (name, stereo) => { // one looping layer; stereo = two different stretches of it, left and right
    const lg = ctx.createGain(); lg.gain.value = 0;
    const b = sound(name), m = stereo ? ctx.createChannelMerger(2) : lg, rates = [];
    for (let c = 0; c < (stereo ? 2 : 1); c++) { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; stereo ? s.connect(m, 0, c) : s.connect(m); s.start(t, c * b.duration * .47); src.push(s); rates.push(s.playbackRate); }
    return { in: m, g: lg, rates };
  };
  engine = { g, src, era, burner, pitch: Math.min(1.25, Math.max(.82, (80 / thrust) ** .22)), lit: false, litT: -9, thr: 0 };
  if (era === 'jet') {
    engine.dry = layer('jet', true); engine.tone = ctx.createBiquadFilter(); engine.tone.type = 'lowpass'; engine.tone.frequency.value = 300; engine.tone.Q.value = .5;
    engine.dry.in.connect(engine.tone).connect(engine.dry.g).connect(g);
    engine.whine = layer('turbine'); engine.whine.g.connect(g);
    if (burner) { engine.ab = layer('burner', true); engine.ab.in.connect(engine.ab.g).connect(g); }
  } else { engine.dry = layer('piston'); engine.dry.g.connect(g); }
  if (gun) gunBufs(gun);
}
// every frame: throttle 0..1 (0 = silent: dead or paused), speed as a fraction of top speed, burner lit, Mach number
export function engineUpdate(throttle, speedFrac, boost, mach = 0) {
  if (!engine || !ctx) return;
  const t = ctx.currentTime, E = engine, to = (p, v, k) => p.setTargetAtTime(v, t, k);
  to(E.g.gain, throttle > 0 ? 1 : 0, throttle > 0 ? .25 : .08);
  if (E.era !== 'jet') {
    to(E.dry.rates[0], .62 + throttle * .32 + speedFrac * .16 + (boost ? .08 : 0), .25); to(E.dry.g.gain, .3 + throttle * .22 + (boost ? .1 : 0), .15);
    return;
  }
  const lit = boost && E.burner && throttle > 0, sup = mach > 1 ? 1 : 0; // supersonic: the jet outruns its own noise, so the cockpit goes quieter and duller
  E.dry.rates.forEach((r, i) => to(r, E.pitch * (.8 + throttle * .3) * (i ? .97 : 1), .35));
  to(E.tone.frequency, (220 + throttle * 620) * (sup ? .7 : 1), .3);
  to(E.dry.g.gain, (.2 + throttle * .34 + (boost && !E.burner ? .12 : 0)) * (sup ? .8 : 1), .25);
  to(E.whine.rates[0], E.pitch * (.55 + throttle * .5), .5); to(E.whine.g.gain, .012 + throttle * .02, .3);
  if (E.ab) {
    E.ab.rates.forEach((r, i) => to(r, E.pitch * (i ? .96 : 1), .2));
    if (lit !== E.lit) {
      if (lit && t - E.litT > .45) { play(sound('abLight'), .9, { rate: E.pitch, vary: .03 }); E.litT = t; } // quick taps don't stack thumps
      else if (!lit && throttle > 0 && t - E.litT > .45) play(sound('abOff'), .45, { rate: E.pitch });
      E.lit = lit;
    }
    to(E.ab.g.gain, lit ? .62 * (sup ? .8 : 1) : 0, lit ? .22 : .1);
  }
}

// ---------- guns: each type's own voice ----------
// shot: single-barrel and revolver cannon, where you can pick out the rounds. rotary: Gatling and very fast
// twin-barrel guns, where they run together into one tearing buzz (spin = seconds to reach full rate).
// soundgen.js builds each from whole rounds: crack/band = brightness (Hz), body = thump pitch (Hz), dec = ring (s).
export const GUN_VOICES = {
  mg303:   { name: '.303 / 7.7 mm machine guns', kind: 'shot', rps: 30, crack: 3400, q: 1.1, cv: .16, body: 260, bv: .05, dec: .045 },
  mg50:    { name: '12.7 mm Browning battery', kind: 'shot', rps: 24, crack: 2600, q: .9, cv: .2, body: 190, bv: .09, dec: .06 },
  cannon20:{ name: '20 mm cannon (Hispano, MG 151, ShVAK)', kind: 'shot', rps: 12, crack: 1700, q: .8, cv: .26, body: 130, bv: .18, dec: .1 },
  type99:  { name: '20 mm Type 99 and 7.7 mm guns', kind: 'shot', rps: 16, crack: 2300, q: .9, cv: .22, body: 150, bv: .12, dec: .08 },
  heavy37: { name: '37 mm cannon', kind: 'shot', rps: 6, crack: 900, q: .6, cv: .3, body: 75, bv: .4, dec: .2 },
  mk108:   { name: '30 mm MK 108', kind: 'shot', rps: 9, crack: 1000, q: .6, cv: .3, body: 85, bv: .34, dec: .16 },
  ns37:    { name: '37 mm N-37 and 23 mm NR-23', kind: 'shot', rps: 10, crack: 1100, q: .7, cv: .3, body: 80, bv: .32, dec: .15 },
  nr30:    { name: '30 mm NR-30', kind: 'shot', rps: 14, crack: 1300, q: .7, cv: .3, body: 100, bv: .28, dec: .12 },
  aden:    { name: '30 mm ADEN / DEFA revolver', kind: 'shot', rps: 22, crack: 1250, q: .7, cv: .28, body: 105, bv: .26, dec: .085 },
  m39:     { name: '20 mm M39 revolver', kind: 'shot', rps: 25, crack: 2000, q: .8, cv: .24, body: 150, bv: .16, dec: .07 },
  kca:     { name: '30 mm Oerlikon KCA', kind: 'shot', rps: 22, crack: 1050, q: .6, cv: .3, body: 90, bv: .32, dec: .1 },
  bk27:    { name: '27 mm Mauser BK-27', kind: 'shot', rps: 28, crack: 1600, q: .8, cv: .27, body: 120, bv: .22, dec: .07 },
  gsh301:  { name: '30 mm GSh-30-1', kind: 'shot', rps: 27, crack: 2200, q: 1.2, cv: .3, body: 115, bv: .24, dec: .065 },
  m791:    { name: '30 mm 30M791 revolver', kind: 'rotary', rps: 41, band: 1500, q: .9, nv: .34, growl: .16, lp: 700, spin: .12 },
  gsh23:   { name: '23 mm GSh-23 twin-barrel', kind: 'rotary', rps: 57, band: 1900, q: 1.1, nv: .3, growl: .12, lp: 900, spin: .05 },
  gsh302:  { name: '30 mm GSh-30-2 twin-barrel', kind: 'rotary', rps: 50, band: 1200, q: .8, nv: .34, growl: .2, lp: 600, spin: .05 },
  gau22:   { name: '25 mm GAU-22 four-barrel rotary', kind: 'rotary', rps: 55, band: 1700, q: 1, nv: .3, growl: .16, lp: 800, spin: .3 },
  vulcan:  { name: '20 mm M61 Vulcan rotary', kind: 'rotary', rps: 100, band: 2300, q: 1.1, nv: .3, growl: .12, lp: 1200, spin: .35 },
  gsh630:  { name: '30 mm GSh-6-30 six-barrel', kind: 'rotary', rps: 75, band: 900, q: .7, nv: .4, growl: .3, lp: 450, spin: .25 },
  gsh623:  { name: '23 mm GSh-6-23 six-barrel', kind: 'rotary', rps: 150, band: 2000, q: 1, nv: .3, growl: .12, lp: 1300, spin: .25 },
  gau8:    { name: '30 mm GAU-8 Avenger', kind: 'rotary', rps: 65, band: 700, q: .6, nv: .42, growl: .34, lp: 380, spin: .45 },
};
export const GUN_OF = {
  kestrel: 'mg50', gale: 'cannon20', p400: 'heavy37', reisen: 'type99', bf109: 'cannon20', fw190: 'cannon20', yak3: 'cannon20',
  f86: 'mg50', mig15: 'ns37', mig17: 'ns37', me262: 'mk108', meteor: 'cannon20', hunter: 'aden', mystere: 'aden', f100: 'm39',
  mig21: 'nr30', su7: 'nr30', lightning: 'aden', draken: 'aden', f104: 'vulcan', mirage3: 'aden', mirage5: 'aden', mig25: 'gsh23',
  f4e: 'vulcan', mig23: 'gsh23', j8: 'gsh23', mf1: 'aden', f5e: 'm39', ja37: 'kca', tornado: 'bk27', jaguar: 'aden', mig21b: 'gsh23',
  a10: 'gau8', su25: 'gsh302', harrier: 'aden', lance: 'vulcan', tejas: 'gsh23', thunder: 'gsh23', borei: 'gsh301',
  rafale: 'm791', f35: 'gau22', j35: 'gsh301', wraith: 'vulcan', f15: 'vulcan', mig29: 'gsh301', typhoon: 'bk27', f14: 'vulcan', j20: 'gsh301',
  m2k: 'aden', f18: 'vulcan', gripen: 'bk27', su30: 'gsh301', j10: 'gsh23', su35: 'gsh301', kaan: 'vulcan', su75: 'gsh301', amca: 'gsh23', pfx: 'gsh23', su57: 'gsh301',
  mig27: 'gsh630', mig31: 'gsh623', mig35: 'gsh301', fw190d: 'cannon20', zero52: 'type99', f86pk: 'mg50', mig15cn: 'ns37', f7pg: 'nr30', j7g: 'nr30', f4tr: 'vulcan', m5pa: 'aden', nf5: 'm39', gr4: 'bk27',
  f16tr: 'vulcan', f16pk: 'vulcan', j11b: 'gsh301', jf17b2: 'gsh23', jf17b3: 'gsh23', jf17b: 'gsh23', j10pk: 'gsh23', f15ex: 'vulcan', f14ir: 'vulcan', f5ir: 'm39', f5fir: 'm39', f35b: 'gau22', j20s: 'gsh301',
};
export const gunVoiceOf = (id, era) => GUN_OF[id] ?? (era === 'jet' ? 'aden' : 'mg50');

const roundOf = id => { const V = GUN_VOICES[id] ?? GUN_VOICES.aden; return V.kind === 'rotary' ? { ...V, crack: V.band, body: Math.max(70, V.lp * .16), bv: V.growl, dec: .08 } : V; };
const gunBufs = id => { const V = roundOf(id); return { V, loop: buffer('loop:' + id, sr => gunLoop(V, sr)), tail: buffer('tail:' + id, sr => gunTail(V, sr)) }; };

// Another aircraft's gun, called for its rounds (volume scaled by distance by the caller): overlapping bursts, not
// one sound per round.
const farT = {};
export function gunShot(id, vol = 1) {
  if (!ctx || muted || ctx.currentTime - (farT[id] ?? -9) < .11) return;
  farT[id] = ctx.currentTime;
  play(buffer('far:' + id, sr => gunFar(roundOf(id), sr)), vol, { vary: .05 });
}
// The player's gun, called every frame with the trigger state: a loop of whole rounds at the gun's real rate.
let gunLive = null, gunWatch = null;
export function gunUpdate(id, firing) {
  if (!ctx) return;
  const t = ctx.currentTime;
  if (gunLive) gunLive.seen = performance.now();
  if (gunLive && (gunLive.id !== id || !firing || muted)) { // release: the round being fired finishes, then the echo
    const { V, t0, g, s, tail } = gunLive; gunLive = null;
    const end = V.kind === 'rotary' ? t + .02 : Math.max(t + .01, t0 + Math.ceil((t - t0) * V.rps) / V.rps);
    g.gain.setValueAtTime(.55, end - .008); g.gain.linearRampToValueAtTime(0, end + .012); s.stop(end + .03);
    play(tail, .4, { at: end - t });
  }
  if (!firing || muted || gunLive) return;
  const { V, loop, tail } = gunBufs(id), s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = loop; s.loop = true; g.gain.value = .55; s.connect(g).connect(master);
  if (V.spin) { s.playbackRate.setValueAtTime(.6, t); s.playbackRate.linearRampToValueAtTime(1, t + V.spin); } // barrels spinning up
  s.start(t);
  gunLive = { id, V, t0: t, g, s, tail, seen: performance.now() };
  gunWatch ??= setInterval(() => { if (gunLive && performance.now() - gunLive.seen > 200) gunUpdate(gunLive.id, false); }, 100); // no frames (paused, died, left): fall silent
}
