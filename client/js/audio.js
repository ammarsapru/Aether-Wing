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
// the shared context and output, for the built-in score (score.js); null until the first user gesture
export function audioOut() { return ctx ? { ctx, master } : null; }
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
    case 'locked': tone(1568, .25, { type: 'square', vol: .09 }); break;
    // seeker growl: vol carries lock progress 0..1 and raises the pitch
    case 'growl': tone(330 + 520 * vol, .1, { type: 'sawtooth', vol: .045, slide: 40 }); break;
    case 'lockSolid': tone(1568, .2, { type: 'triangle', vol: .07 }); break;
    case 'rwr': tone(1180, .06, { type: 'square', vol: .06 }); setTimeout(() => tone(880, .06, { type: 'square', vol: .06 }), 80); break;
    case 'warn': tone(740, .12, { type: 'sawtooth', vol: .09 }); break;
    case 'flare': noise(.4, { f: 3000, q: 1, type: 'highpass', vol: .2, decay: .35 }); break;
    case 'xp': tone(1200 + Math.random() * 400, .08, { type: 'triangle', vol: .06 }); break;
    case 'medal': [784, 988, 1175, 1568].forEach((f, i) => setTimeout(() => tone(f, i === 3 ? .45 : .12, { type: 'triangle', vol: .08 }), i * 90)); break; // rising arpeggio and a held top note
    // ---- combat cues ----
    case 'flareOut': noise(.12, { f: 600, q: .8, vol: .35 * vol, decay: .1 }); noise(.6, { f: 4200, q: .7, type: 'highpass', vol: .18 * vol, attack: .02, decay: .55 }); break; // dispenser pop + burning hiss
    case 'chaff': for (let i = 0; i < 4; i++) setTimeout(() => noise(.09, { f: 6500 + Math.random() * 2500, q: 4, type: 'bandpass', vol: .16 * vol, decay: .08 }), i * 35); tone(95, .12, { type: 'square', vol: .06 * vol, slide: -30 }); break; // cartridge thump + foil crackle
    case 'kill': tone(880, .1, { type: 'triangle', vol: .12 }); setTimeout(() => tone(1320, .12, { type: 'triangle', vol: .12 }), 90); setTimeout(() => tone(1760, .25, { type: 'triangle', vol: .1 }), 180); noise(1.2, { f: 220, q: .6, vol: .5, decay: 1.1, rate: .5 }); break;
    case 'hitConfirm': tone(2200, .05, { type: 'square', vol: .05 }); break;
    case 'airburst': noise(.5, { f: 1400, q: .5, vol: .55 * vol, decay: .45, rate: .8 }); tone(120, .35, { type: 'sine', vol: .3 * vol, slide: -60 }); break;
    case 'impact': noise(2.2, { f: 160, q: .4, vol: .95 * vol, attack: .01, decay: 2.0, rate: .45 }); tone(42, 1.4, { type: 'sine', vol: .55 * vol, slide: -18 }); noise(.25, { f: 2400, q: .8, vol: .25 * vol, decay: .2 }); break; // ground shock: crack + long rumble
    case 'bombRelease': tone(140, .12, { type: 'square', vol: .1 * vol, slide: -50 }); noise(.15, { f: 1800, q: 3, type: 'bandpass', vol: .2 * vol, decay: .12 }); break;
    case 'rwrSpike': for (let i = 0; i < 3; i++) setTimeout(() => tone(1950, .07, { type: 'square', vol: .08 }), i * 95); break; // new radar lock on you
    case 'launchWarn': for (let i = 0; i < 6; i++) setTimeout(() => tone(i % 2 ? 1250 : 1650, .06, { type: 'square', vol: .1 }), i * 70); break; // missile launch at you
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

// ---------- guns: each type's own voice ----------
// shot: a single-round report repeated at the gun's real cadence (rps): crack (noise band) + body (thump).
// rotary: Gatling and very fast twin-barrel guns, where rounds blur into one tearing tone: a looping noise
// band chopped at the firing rate, plus a growl at that rate, spinning up when the trigger is pulled.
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

function shot(V, vol) {
  const j = .9 + Math.random() * .2;
  noise(V.dec * 1.3, { f: V.crack * j, q: V.q, type: 'bandpass', vol: V.cv * vol, attack: .002, decay: V.dec, rate: 1.2 });
  if (V.bv) tone(V.body * j, V.dec * 1.6, { type: 'triangle', vol: V.bv * vol, slide: -V.body * .45, attack: .002 });
}
// One round heard from another aircraft (distance-scaled by the caller); rotary guns give a short tear.
export function gunShot(id, vol = 1) {
  if (!ctx || muted) return;
  const V = GUN_VOICES[id] ?? GUN_VOICES.aden;
  if (V.kind === 'shot') shot(V, vol);
  else noise(.12, { f: V.band, q: V.q, type: 'bandpass', vol: V.nv * vol * .8, attack: .01, decay: .11, rate: 1.2 });
}
// The player's gun, called every frame with the trigger state.
let gunLive = null, gunWatch = null;
export function gunUpdate(id, firing, dt) {
  if (!ctx) return;
  let V = GUN_VOICES[gunLive?.id ?? id] ?? GUN_VOICES.aden; const t = ctx.currentTime;
  if (gunLive) gunLive.seen = performance.now();
  if (gunLive && (gunLive.id !== id || !firing)) { // release: rotary guns spin down, shots just stop
    const L = gunLive; gunLive = null;
    if (L.rot) { L.g.gain.setTargetAtTime(0, t, .05); L.osc.frequency.setTargetAtTime(V.rps * .3, t, .12); L.chop.frequency.setTargetAtTime(V.rps * .3, t, .12); setTimeout(() => { try { L.n.stop(); L.osc.stop(); L.chop.stop(); } catch { } }, 600); }
  }
  if (!firing || muted) return;
  V = GUN_VOICES[id] ?? GUN_VOICES.aden;
  if (!gunLive) {
    gunLive = { id, acc: 1 / V.rps, rot: V.kind === 'rotary', seen: performance.now() };
    gunWatch ??= setInterval(() => { if (gunLive && performance.now() - gunLive.seen > 200) gunUpdate(gunLive.id, false, 0); }, 100); // no frames (paused, died, left): fall silent
    if (gunLive.rot) { // noise band x (0.5 + 0.5 square at the firing rate) plus a sawtooth growl at the firing rate
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + .03); g.connect(master);
      const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; n.playbackRate.value = 1.3;
      const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = V.band; bf.Q.value = V.q;
      const am = ctx.createGain(); am.gain.value = V.nv * .55;
      const chop = ctx.createOscillator(); chop.type = 'square'; const cg = ctx.createGain(); cg.gain.value = V.nv * .45; chop.connect(cg).connect(am.gain);
      n.connect(bf).connect(am).connect(g);
      const osc = ctx.createOscillator(); osc.type = 'sawtooth'; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = V.lp; const og = ctx.createGain(); og.gain.value = V.growl;
      osc.connect(lp).connect(og).connect(g);
      for (const o of [chop, osc]) { o.frequency.setValueAtTime(V.rps * (V.spin ? .35 : 1), t); o.frequency.linearRampToValueAtTime(V.rps, t + V.spin + .01); }
      n.start(t, Math.random()); chop.start(t); osc.start(t);
      Object.assign(gunLive, { g, n, chop, osc });
      shot({ crack: V.band, q: V.q, cv: V.nv, body: V.lp * .2, bv: V.growl, dec: .08 }, 1); // the first round's bark
    }
  }
  if (!gunLive.rot) { gunLive.acc += dt; const step = 1 / V.rps; let k = 0; while (gunLive.acc >= step && k++ < 4) { gunLive.acc -= step; shot(V, .9); } }
}
