// Built-in adaptive soundtrack, synthesized live with Web Audio (no files, no network).
// The game hands it a plain mood every frame and the score answers by adding and dropping layers of one
// piece, never by cutting between tracks, so it follows the fight the way a film score would:
//   mood = { scene: 'home' | 'battle', I: intensity 0..1, D: danger 0..1, alive, kills, over, win, era }
//   home       slow Dm9 / Bbmaj7 / Fmaj7 / C pads, a soft bass and a slow arpeggio
//   cruise     the battle tempo with pads, a pulsing bass, kick and hats
//   dogfight   snare backbeat, 16th hats, a fast arpeggio through a dotted-eighth delay
//   climax     a lead line over the top
//   danger     (locked up / missile inbound / low hull) the harmony turns Phrygian with a two-note ostinato
// Stingers mark a kill, the player's death and the end of the match. Reads nothing but the mood it's given.
import { audioOut } from './audio.js?v=103';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ramp = (x, a, b) => clamp((x - a) / (b - a), 0, 1);
const hz = m => 440 * 2 ** ((m - 69) / 12);

// chords as MIDI notes (key of D minor)
const C = {
  Dm9: [50, 53, 57, 60, 64], Bb7: [46, 50, 53, 57], F7: [41, 53, 57, 60, 64], Cad9: [48, 52, 55, 62],
  Dm: [50, 53, 57, 62], Bb: [46, 50, 53, 58], Gm: [43, 55, 58, 62], A: [45, 52, 57, 61], F: [41, 53, 57, 60],
  Eb: [51, 55, 58, 63], Dmx: [50, 53, 57, 60],
};
const PROG = {
  home: [C.Dm9, C.Bb7, C.F7, C.Cad9],      // two bars each
  battle: [C.Dm, C.Bb, C.Gm, C.A],          // one bar each
  prop: [C.Dm, C.F, C.Bb, C.A],             // the WWII planes: a brassier turn of the same key
  danger: [C.Dmx, C.Eb, C.Dmx, C.Eb],
};
// lead motif over a 2-bar phrase: [step, chord-tone index, length in steps]
const MOTIF = [[0, 3, 3], [3, 2, 3], [6, 1, 2], [8, 2, 4], [12, 3, 2], [14, 2, 2], [16, 1, 6], [22, 0, 2], [24, 1, 4], [28, 2, 4]];

export class Score {
  constructor() { this.on = true; this.yield = false; this.vol = .55; this.lv = {}; this.mood = { scene: 'home', I: 0, D: 0 }; this.step = 0; }

  // lazily wire the graph on the shared audio context (it only exists after the first user gesture)
  wire() {
    if (this.ctx) return true;
    const o = audioOut(); if (!o) return false;
    const ctx = this.ctx = o.ctx;
    this.out = ctx.createGain(); this.out.gain.value = 0;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = .01; comp.release.value = .2;
    this.bus = ctx.createGain(); this.bus.connect(comp).connect(this.out).connect(o.master);
    // room: a generated impulse (decaying stereo noise) for the pads and lead
    const len = ctx.sampleRate * 2.4, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; }
    this.verb = ctx.createConvolver(); this.verb.buffer = ir;
    const vg = ctx.createGain(); vg.gain.value = .35; this.verb.connect(vg).connect(this.bus);
    // dotted-eighth echo for the arpeggio
    this.dly = ctx.createDelay(1.5); const fb = ctx.createGain(); fb.gain.value = .32; const dl = ctx.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 2600;
    this.dly.connect(dl).connect(fb).connect(this.dly); const dg = ctx.createGain(); dg.gain.value = .45; dl.connect(dg).connect(this.bus);
    this.nz = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const nd = this.nz.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.next = ctx.currentTime + .1; this.bpm = 88; this.prog = PROG.home; this.barsPer = 2;
    return true;
  }

  setOn(on) { this.on = on; }
  setYield(y) { this.yield = y; } // another source (the player's own files) is playing
  setVolume(v) { this.vol = v; }

  // called every frame with the game's mood
  update(dt, mood) {
    if (!this.wire()) return;
    const ctx = this.ctx, m = this.mood = mood, prev = this.prev ?? m;
    const audible = this.on && !this.yield && ctx.state === 'running';
    this.out.gain.setTargetAtTime(audible ? this.vol : 0, ctx.currentTime, .4);
    // layer levels drift toward their targets (no hard cuts)
    const B = m.scene === 'battle', I = B ? (m.alive === false ? .1 : m.I) : 0, D = B && m.alive !== false ? m.D : 0;
    const T = {
      pad: B ? .75 - .25 * I : 1, bass: B ? .55 + .45 * ramp(I, .1, .4) : .45, kick: B ? ramp(I, .15, .35) : 0,
      hat: B ? ramp(I, .25, .6) : 0, snare: B ? ramp(I, .45, .65) : 0, arp: B ? ramp(I, .35, .75) : .35,
      lead: B ? ramp(I, .72, .9) * (1 - D * .6) : 0, danger: D, dead: B && m.alive === false ? 1 : 0,
    };
    const k = Math.min(1, dt * 1.2);
    for (const n in T) this.lv[n] = (this.lv[n] ?? T[n]) + (T[n] - (this.lv[n] ?? T[n])) * k;
    // stingers on changes in the mood
    if (audible && B) {
      if ((m.kills ?? 0) > (prev.kills ?? 0)) this.sting('kill');
      if (prev.alive !== false && m.alive === false) this.sting('down');
      if (m.over && !prev.over) this.sting(m.win ? 'win' : 'lose');
    }
    this.prev = { ...m };
    if (!audible) { this.next = Math.max(this.next, ctx.currentTime + .05); return; }
    // look-ahead scheduler: queue every 16th note that falls in the next 150 ms
    if (this.next < ctx.currentTime - .5) this.next = ctx.currentTime + .05; // after a pause, don't burst
    while (this.next < ctx.currentTime + .15) { this.tick(this.next); this.next += 60 / this.bpm / 4; this.step++; }
  }

  tick(t) {
    const s = this.step % 16, m = this.mood, L = this.lv, B = m.scene === 'battle';
    // tempo, progression and harmonic rhythm only change on a bar line
    if (s === 0) {
      const bpm = B ? 132 : 88;
      if (bpm !== this.bpm) { this.bpm = bpm; this.step = 0; this.bar = -1; }
      this.prog = B ? (L.danger > .5 ? PROG.danger : m.era === 'prop' ? PROG.prop : PROG.battle) : PROG.home;
      this.barsPer = B ? 1 : 2; this.bar = (this.bar ?? -1) + 1;
    }
    const st = 60 / this.bpm / 4, bar = this.bar ?? 0, ch = this.prog[Math.floor(bar / this.barsPer) % this.prog.length];
    const first = s === 0 && bar % this.barsPer === 0;
    const dead = L.dead ?? 0, lp = 500 + 2600 * (B ? m.I : .2) * (1 - dead * .8);
    if (first && L.pad > .03) this.pad(ch, t, st * 16 * this.barsPer, L.pad, lp);
    // bass: half notes at home, driving eighths with an octave kick on the off-beats in battle
    const root = ch[0] - (ch[0] >= 48 ? 24 : 12);
    if (B) { if (s % 2 === 0 && L.bass > .03) this.bass(root + (s % 4 === 2 && L.kick > .5 ? 12 : 0), t, st * 1.6, L.bass * (s % 4 === 0 ? 1 : .75), lp); }
    else if (s % 8 === 0) this.bass(root, t, st * 7, L.bass * .7, 500);
    if (L.kick > .03 && (s % 4 === 0 || (L.snare > .5 && s === 10))) this.kick(t, L.kick);
    if (L.snare > .03 && (s === 4 || s === 12)) this.snare(t, L.snare);
    if (L.snare > .6 && bar % 4 === 3 && s >= 12) this.snare(t, L.snare * (.35 + .15 * (s - 12))); // fill into the next phrase
    if (L.hat > .03 && (L.hat > .55 || s % 2 === 0)) this.hat(t, L.hat * (s % 4 === 2 ? 1 : .55), s % 8 === 6 && L.hat > .7);
    // arpeggio: slow eighths at home, sixteenths in a fight
    const arpEvery = B && L.arp > .5 ? 1 : 2;
    if (L.arp > .03 && s % arpEvery === 0) { const seq = [0, 1, 2, 3, 2, 1, 3, 2], n = ch[1 + seq[(s / arpEvery) % 8] % (ch.length - 1)] + 12; this.arp(n, t, st * arpEvery * .9, L.arp); }
    if (L.lead > .05) { const ph = (bar % 2) * 16 + s; for (const [at, ci, len] of MOTIF) if (at === ph) this.lead(ch[Math.min(ci + 1, ch.length - 1)] + 12, t, st * len, L.lead); }
    if (L.danger > .05) this.danger(t, s, L.danger);
  }

  // ---- voices ----
  env(t, a, peak, dur, rel = .1) { const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setTargetAtTime(0, t + Math.max(a, dur), rel); return g; }
  osc(type, f, t, end, det = 0) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = det; o.start(t); o.stop(end); return o; }
  filt(type, f, q = .7) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  pad(ch, t, dur, v, lp) {
    const g = this.env(t, .9, .05 * v, dur - .4, .9), f = this.filt('lowpass', lp * .6, .5); f.connect(g); g.connect(this.verb); g.connect(this.bus);
    for (const n of ch) for (const det of [-7, 7]) this.osc('sawtooth', hz(n), t, t + dur + 4, det).connect(f);
  }
  bass(n, t, dur, v, lp) {
    const g = this.env(t, .005, .22 * v, dur * .6, .06), f = this.filt('lowpass', Math.min(1400, lp * .5), 4);
    f.frequency.setValueAtTime(Math.min(2400, lp), t); f.frequency.setTargetAtTime(220, t + .01, .08);
    this.osc('sawtooth', hz(n), t, t + dur + .5).connect(f); this.osc('square', hz(n - 12), t, t + dur + .5).connect(f); f.connect(g).connect(this.bus);
  }
  kick(t, v) {
    const o = this.osc('sine', 150, t, t + .4); o.frequency.exponentialRampToValueAtTime(42, t + .12);
    const g = this.env(t, .002, .7 * v, .02, .09); o.connect(g).connect(this.bus);
  }
  noise(t, dur, type, f, q, v, dest = this.bus) {
    const s = this.ctx.createBufferSource(); s.buffer = this.nz; const b = this.filt(type, f, q), g = this.env(t, .001, v, .005, dur);
    s.connect(b).connect(g).connect(dest); s.start(t, Math.random() * .5); s.stop(t + dur * 5 + .1);
  }
  snare(t, v) { this.noise(t, .06, 'bandpass', 1900, .8, .32 * v); this.noise(t, .05, 'bandpass', 1900, .8, .08 * v, this.verb); const o = this.osc('triangle', 190, t, t + .15); o.connect(this.env(t, .001, .12 * v, .01, .04)).connect(this.bus); }
  hat(t, v, open) { this.noise(t, open ? .09 : .018, 'highpass', 7500, .6, .09 * v); }
  arp(n, t, dur, v) {
    const g = this.env(t, .004, .05 * v, dur * .3, .05), f = this.filt('lowpass', 2800, 2);
    this.osc('square', hz(n), t, t + dur + .4).connect(f); f.connect(g); g.connect(this.bus); g.connect(this.dly);
  }
  lead(n, t, dur, v) {
    const g = this.env(t, .03, .06 * v, dur * .85, .15), f = this.filt('lowpass', 3200, .8), lfo = this.osc('sine', 5.5, t, t + dur + 1), lg = this.ctx.createGain(); lg.gain.value = 14;
    for (const det of [-6, 6]) { const o = this.osc('sawtooth', hz(n), t, t + dur + 1, det); lfo.connect(lg).connect(o.detune); o.connect(f); }
    f.connect(g); g.connect(this.bus); g.connect(this.verb);
  }
  danger(t, s, v) { // minor-second ostinato a register above the arp, and low toms on the bar's last beat
    const n = s % 2 ? 75 : 74, g = this.env(t, .003, .035 * v, .04, .04), f = this.filt('bandpass', hz(n) * 2, 3);
    this.osc('sawtooth', hz(n), t, t + .3).connect(f); f.connect(g).connect(this.bus);
    if (s >= 12 && s % 2 === 0) { const o = this.osc('sine', s === 12 ? 110 : s === 14 ? 92 : 82, t, t + .4); o.frequency.exponentialRampToValueAtTime(60, t + .25); o.connect(this.env(t, .002, .25 * v, .03, .12)).connect(this.bus); }
  }
  sting(kind) {
    const t = this.ctx.currentTime + .02;
    const chord = kind === 'kill' ? [62, 65, 69, 74] : kind === 'win' ? [50, 54, 57, 62, 66, 69] : kind === 'lose' ? [38, 50, 53, 56] : [45, 48, 51];
    const dur = kind === 'kill' ? .5 : kind === 'down' ? 2.4 : 3.6;
    const g = this.env(t, kind === 'kill' ? .005 : .15, kind === 'kill' ? .07 : .06, dur * .5, dur * .3), f = this.filt('lowpass', kind === 'down' || kind === 'lose' ? 900 : 4200, .7);
    f.connect(g); g.connect(this.bus); g.connect(this.verb);
    chord.forEach((n, i) => { const o = this.osc('sawtooth', hz(n), t + (kind === 'win' ? i * .09 : 0), t + dur + 2, i % 2 ? 6 : -6); if (kind === 'down') o.frequency.exponentialRampToValueAtTime(hz(n - 5), t + dur); o.connect(f); });
    if (kind === 'kill') this.noise(t, .25, 'highpass', 5000, .5, .12, this.verb);
  }
}
