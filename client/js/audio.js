// Small synthesized sound kit (no external files).
let ctx, master, noiseBuf, engine;
export let muted = false;

export function initAudio() {
  if (ctx) { ctx.resume?.(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch { ctx = null; }
}
export function setSuspended(on) { if (!ctx) return; on ? ctx.suspend() : ctx.resume(); }
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.5; }

function noise(dur, { f = 1000, q = 1, type = 'lowpass', vol = .5, attack = .005, decay, rate = 1 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = rate;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + (decay ?? dur));
  s.connect(fl).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + dur + .05);
  return { fl, g };
}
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
  switch (name) {
    case 'click': tone(1400, .05, { type: 'square', vol: .05 * vol }); break;
    case 'hover': tone(2200, .03, { vol: .03 * vol }); break;
    case 'whoosh': noise(.5, { f: 900, q: 2, type: 'bandpass', vol: .35 * vol, attack: .25, decay: .5 }); break;
    case 'clank': noise(.3, { f: 2500, q: 6, type: 'bandpass', vol: .5 * vol, decay: .25 }); tone(180, .3, { type: 'triangle', vol: .3 * vol, slide: -80 }); tone(1200, .15, { vol: .08 * vol }); break;
    case 'buy': tone(880, .12, { type: 'triangle', vol: .15 }); setTimeout(() => tone(1320, .2, { type: 'triangle', vol: .15 }), 90); break;
    case 'deny': tone(200, .2, { type: 'square', vol: .08 }); break;
    case 'gun': noise(.09, { f: 1800, q: .7, vol: .22 * vol, decay: .08, rate: 1.4 }); break;
    case 'mg': noise(.06, { f: 2600, q: .9, vol: .16 * vol, decay: .05, rate: 1.8 }); break;
    case 'missile': noise(1.2, { f: 1400, q: 1.2, type: 'bandpass', vol: .35 * vol, attack: .05, decay: 1.2 }); break;
    case 'boom': noise(1.6, { f: 400, q: .5, vol: .9 * vol, decay: 1.5, rate: .5 }); tone(60, 1, { type: 'sine', vol: .5 * vol, slide: -30 }); break;
    case 'hit': noise(.08, { f: 3500, q: 3, type: 'bandpass', vol: .25 * vol, decay: .07 }); break;
    case 'lockTone': tone(1046, .07, { type: 'square', vol: .05 }); break;
    case 'locked': tone(1568, .25, { type: 'square', vol: .06 }); break;
    // seeker growl: vol carries lock progress 0..1 and raises the pitch
    case 'growl': tone(330 + 520 * vol, .1, { type: 'sawtooth', vol: .028, slide: 40 }); break;
    case 'lockSolid': tone(1568, .2, { type: 'triangle', vol: .04 }); break;
    case 'rwr': tone(1180, .06, { type: 'square', vol: .035 }); setTimeout(() => tone(880, .06, { type: 'square', vol: .035 }), 80); break;
    case 'warn': tone(740, .12, { type: 'sawtooth', vol: .06 }); break;
    case 'flare': noise(.4, { f: 3000, q: 1, type: 'highpass', vol: .2, decay: .35 }); break;
    case 'xp': tone(1200 + Math.random() * 400, .08, { type: 'triangle', vol: .06 }); break;
    // ---- combat cues ----
    case 'flareOut': noise(.12, { f: 600, q: .8, vol: .35 * vol, decay: .1 }); noise(.6, { f: 4200, q: .7, type: 'highpass', vol: .18 * vol, attack: .02, decay: .55 }); break; // dispenser pop + burning hiss
    case 'chaff': for (let i = 0; i < 4; i++) setTimeout(() => noise(.09, { f: 6500 + Math.random() * 2500, q: 4, type: 'bandpass', vol: .16 * vol, decay: .08 }), i * 35); tone(95, .12, { type: 'square', vol: .06 * vol, slide: -30 }); break; // cartridge thump + foil crackle
    case 'kill': tone(880, .1, { type: 'triangle', vol: .12 }); setTimeout(() => tone(1320, .12, { type: 'triangle', vol: .12 }), 90); setTimeout(() => tone(1760, .25, { type: 'triangle', vol: .1 }), 180); noise(1.2, { f: 220, q: .6, vol: .5, decay: 1.1, rate: .5 }); break;
    case 'hitConfirm': tone(2200, .05, { type: 'square', vol: .05 }); break;
    case 'airburst': noise(.5, { f: 1400, q: .5, vol: .55 * vol, decay: .45, rate: .8 }); tone(120, .35, { type: 'sine', vol: .3 * vol, slide: -60 }); break;
    case 'impact': noise(2.2, { f: 160, q: .4, vol: .95 * vol, attack: .01, decay: 2.0, rate: .45 }); tone(42, 1.4, { type: 'sine', vol: .55 * vol, slide: -18 }); noise(.25, { f: 2400, q: .8, vol: .25 * vol, decay: .2 }); break; // ground shock: crack + long rumble
    case 'bombRelease': tone(140, .12, { type: 'square', vol: .1 * vol, slide: -50 }); noise(.15, { f: 1800, q: 3, type: 'bandpass', vol: .2 * vol, decay: .12 }); break;
    case 'rwrSpike': for (let i = 0; i < 3; i++) setTimeout(() => tone(1950, .07, { type: 'square', vol: .05 }), i * 95); break; // new radar lock on you
    case 'launchWarn': for (let i = 0; i < 6; i++) setTimeout(() => tone(i % 2 ? 1250 : 1650, .06, { type: 'square', vol: .065 }), i * 70); break; // missile launch at you
    case 'lockLost': tone(900, .14, { type: 'triangle', vol: .05, slide: -400 }); break;
    case 'nukeFlash': noise(4, { f: 90, q: .3, vol: 1.2, attack: .3, decay: 3.8, rate: .35 }); tone(30, 3.5, { type: 'sine', vol: .7, slide: -10, attack: .4 }); break;
  }
}

// Continuous engine drone for the player
export function engineSound(on, era) {
  if (!ctx) return;
  if (!on) { if (engine) { engine.g.gain.setTargetAtTime(0, ctx.currentTime, .2); const e = engine; setTimeout(() => { try { e.o.stop(); e.n.stop(); } catch { } }, 800); engine = null; } return; }
  if (engine) return;
  const g = ctx.createGain(); g.gain.value = 0; g.connect(master);
  const o = ctx.createOscillator(); o.type = era === 'jet' ? 'sawtooth' : 'sawtooth'; o.frequency.value = era === 'jet' ? 90 : 55;
  const of = ctx.createBiquadFilter(); of.type = 'lowpass'; of.frequency.value = era === 'jet' ? 500 : 300;
  const og = ctx.createGain(); og.gain.value = era === 'jet' ? .12 : .35;
  o.connect(of).connect(og).connect(g);
  const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
  const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = era === 'jet' ? 1200 : 400; nf.Q.value = .6;
  const ng = ctx.createGain(); ng.gain.value = era === 'jet' ? .5 : .25;
  n.connect(nf).connect(ng).connect(g);
  o.start(); n.start();
  g.gain.setTargetAtTime(.35, ctx.currentTime, .5);
  engine = { g, o, of, n, nf, era };
}
export function engineUpdate(throttle, speedFrac, boost) {
  if (!engine || !ctx) return;
  const t = ctx.currentTime;
  if (engine.era === 'jet') {
    engine.o.frequency.setTargetAtTime(70 + throttle * 60, t, .1);
    engine.nf.frequency.setTargetAtTime(700 + throttle * 1600 + (boost ? 1200 : 0), t, .1);
  } else {
    engine.o.frequency.setTargetAtTime(40 + throttle * 50, t, .1);
    engine.of.frequency.setTargetAtTime(220 + throttle * 300, t, .1);
    engine.nf.frequency.setTargetAtTime(300 + speedFrac * 600, t, .1);
  }
  engine.g.gain.setTargetAtTime(muted ? 0 : (.25 + throttle * .2 + (boost ? .15 : 0)), t, .1);
}
