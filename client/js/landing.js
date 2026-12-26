// Landing gear, touchdown, rollout, takeoff and the airbase service stop. Mixed into Battle (like arms.js).
// Game logic works on plain per-plane data only: p.gearCmd (wanted), p.gearT (0 up .. 1 down and locked),
// p.landed, p.svcT (service clock) and the wheel height p.gearH / three-point pitch p.gearPitch copied from
// the model info when the plane spawns. The rig (anim.js) draws the gear from p.gearT.
import * as THREE from 'three';
import { sfx } from './audio.js?v=118';

const clamp = THREE.MathUtils.clamp, D = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0), LEFT = new THREE.Vector3(1, 0, 0), FWD = new THREE.Vector3(0, 0, 1);
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
export const GEAR_TIME = 3.2;   // s for a full cycle
export const GLIDE = 3 * D;      // approach path
// jets that land with a brake chute (the real ones: MiG and Sukhoi families, Mirages, JF-17, Typhoon, J-10/J-20...)
const CHUTE = new Set(['thunder', 'borei', 'j11b', 'su30', 'su35', 'su57', 'mig29', 'mig35', 'mig21', 'mig21b', 'mig23', 'mig27', 'mig25', 'mig31', 'su7', 'su25', 'f104', 'draken', 'lightning', 'mirage3', 'mirage5', 'mf1', 'm2k', 'tejas', 'j10', 'j20', 'j8', 'typhoon', 'jaguar', 'f4e']);
const SVC = [['REARMING', 1.2]]; // service stop: then a respawn in the air
export const SVC_T = SVC.reduce((a, s) => a + s[1], 0);

export const Landing = {
  // runway frame of a base: along-runway distance from the centre (s, + toward the far end for an
  // aircraft landing from the map side), lateral offset (x) and the threshold the approach aims at
  runwayFrame(p, B) {
    const dir = B.z < 0 ? -1 : 1; // landing direction: from the map side toward the far end (away from the map)
    const s = (p.pos.z - B.z) * dir, x = p.pos.x - B.x;
    return { dir, s, x, thr: -B.len / 2 + 150 };
  },
  // brake chute: a simple canopy on risers behind the tail, shown while it streams
  chuteMesh(p, on) {
    if (!on) { if (p._chute) { p.mesh.remove(p._chute); p._chute = null; } return; }
    if (p._chute) return;
    const L = p.info.length || 14, g = new THREE.Group();
    const can = new THREE.Mesh(new THREE.SphereGeometry(L * .22, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe8ddc8, side: THREE.DoubleSide, roughness: .9 }));
    can.rotation.x = -Math.PI / 2; can.position.set(0, .6, -L * 1.25); g.add(can);
    const lines = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, L * .75, 4), new THREE.MeshBasicMaterial({ color: 0x555555 }));
    lines.rotation.x = Math.PI / 2; lines.position.set(0, .4, -L * .85); g.add(lines);
    p.mesh.add(g); p._chute = g;
  },
  onStrip(p, B, pad = 0) { return Math.abs(p.pos.x - B.x) < B.w / 2 + 12 + pad && Math.abs(p.pos.z - B.z) < B.len / 2 + pad; },
  stripUnder(p) { for (const B of this.ground.bases) if (this.onStrip(p, B)) return B; return null; },
  vRotate(p) { const F = p.stats.fm, rho = Math.exp(-(p.pos.y - F.href) / F.H); return Math.sqrt(F.g / (rho * F.Lk * F.CLmax * .62)); },

  toggleGear(p = this.player) {
    if (!p.alive) return;
    if (p.landed && p.gearCmd) { this.toast('Gear stays down on the ground', 'bad'); return; }
    p.gearCmd = !p.gearCmd; p.gearManualT = this.time;
    this.toast(p.gearCmd ? 'Gear DOWN' : 'Gear UP', 'sub'); sfx('gear');
  },
  // every frame for every plane (local and remote): drive the gear toward the command
  gearStep(p, dt) {
    const want = p.gearCmd ? 1 : 0;
    p.gearT = clamp((p.gearT ?? 0) + Math.sign(want - (p.gearT ?? 0)) * dt / GEAR_TIME, 0, 1);
    if (!p.isPlayer || !p.alive || p.landed) return;
    // auto gear: lowered on a slow, low approach to your own runway, raised after a climb-out
    const B = this.ground.bases[p.team], R = this.runwayFrame(p, B), agl = p.pos.y - this.world.height(p.pos.x, p.pos.z);
    const manual = this.time - (p.gearManualT ?? -99) < 25;
    if (!p.gearCmd && !manual && this.inHover(p) && agl < 80) { p.gearCmd = true; this.toast('Gear DOWN (auto) · sink with BRAKE to land', 'sub'); sfx('gear'); }
    if (!p.gearCmd && !manual && R.s < B.len / 2 && R.s > -7000 && Math.abs(R.x) < 900 && agl < 420 && p.vel.y < 1 && p.speed < p.stats.speed * .62) {
      p.gearCmd = true; this.toast('Gear DOWN (auto) · land on the runway to refuel, repair and rearm', 'sub'); sfx('gear');
    }
    if (p.gearCmd && !manual && agl > 250 && p.vel.y > 2 && p.speed > this.vRotate(p) * 1.15 && p.liftT != null && this.time - p.liftT < 30) {
      p.gearCmd = false; p.liftT = null; this.toast('Gear UP', 'sub'); sfx('gear');
    }
  },
  // ---------- VTOL (F-35B, Harrier): hover mode ----------
  // p.hover: wanted; p.nozT: nozzles 0 aft .. 1 down, swinging at 0.5/s and only below 110 m/s. Jet-borne
  // (hoverFly) once they are more than half down and the jet is slower than 75 m/s; in between, fly() adds
  // part of the lift (transition).
  toggleHover(p = this.player) {
    if (!p.alive) return;
    if (!p.stats.fm.vtol) { if (p.isPlayer) this.toast(`The ${p.ac.name} cannot hover · F-35B and Harrier only`, 'bad'); return; }
    p.hover = !p.hover; sfx('click');
    if (!p.isPlayer) return;
    if (p.hover && !p.landed && p.speed > 110) this.toast('Hover mode armed · slow below 110 m/s and the nozzles swing down', 'sub');
    else this.toast(p.hover ? 'Hover mode · BOOST climbs, BRAKE sinks, stick tilts the jet to move · gear down to land anywhere flat' : 'Hover mode off · nozzles aft, gain speed', 'sub');
  },
  // leaving the hover the nozzles follow the speed back aft (jet-borne to wing-borne), so the jet never drops
  nozzleStep(p, dt) {
    const want = !p.alive ? 0 : p.hover ? (p.speed < 110 ? 1 : 0) : p.hv && !p.landed ? clamp((88 - p.speed) / 50, 0, 1) : 0;
    p.nozT = clamp((p.nozT ?? 0) + clamp(want - (p.nozT ?? 0), -dt * .5, dt * .5), 0, 1);
  },
  inHover(p) { return !!p.stats.fm.vtol && (p.hover || p.hv) && (p.nozT ?? 0) > .2 && p.speed < 75 && !p.landed; },
  hoverFly(p, dt) {
    const c = p.ctl, g = p.stats.fm.g, F = p.stats.fm;
    const h = p.hv ??= (() => { const f = v1.copy(FWD).applyQuaternion(p.q); return { yaw: Math.atan2(f.x, f.z), pitch: Math.asin(clamp(f.y, -1, 1)), roll: 0 }; })();
    // attitude follows the stick (tilt to translate) and comes back level when it is released
    h.pitch += (clamp(c.p, -1, 1) * 25 * D + (p.hover ? 3 : -4) * D - h.pitch) * Math.min(1, dt * 2.2);
    h.roll += (clamp(c.r, -1, 1) * 22 * D - h.roll) * Math.min(1, dt * 2.5);
    h.yaw += (-c.y * .8 - c.r * .3) * dt;
    p.q.setFromAxisAngle(UP, h.yaw).multiply(q1.setFromAxisAngle(LEFT, -h.pitch)).multiply(q2.setFromAxisAngle(FWD, h.roll));
    const up = v2.copy(UP).applyQuaternion(p.q), fwd = v1.copy(FWD).applyQuaternion(p.q);
    p.boosting = !!c.boost;
    const k = clamp((p.nozT - .55) / .45, 0, 1);
    const lift = g / Math.max(.5, up.y) * (p.hover ? .85 + .15 * k : 1) * (1 + (c.boost ? .45 : 0) - (c.brake ? .5 : 0));
    // hover off: the nozzles swing aft as speed builds and the thrust pushes the jet forward
    const push = p.hover ? F.T0 * (1 - p.nozT) * .6 : F.T0 * .8 * (c.boost ? 1.3 : 1);
    const a = v3.set(0, -g, 0).addScaledVector(up, lift).addScaledVector(fwd, push);
    // the flight control system damps drift: neutral stick holds position and height
    const damp = !p.hover ? .02 : Math.abs(c.p) + Math.abs(c.r) > .1 ? .08 : .35;
    a.x -= p.vel.x * damp; a.z -= p.vel.z * damp; a.y -= p.vel.y * .9;
    p.vel.addScaledVector(a, dt); p.speed = p.vel.length();
    p.pos.addScaledVector(p.vel, dt);
    if (p.w) p.w.p = p.w.r = p.w.y = p.w.qa = p.w.qb = 0;
    p.rates.p = p.rates.r = p.rates.y = 0; p.gLoad = 1; p.aoa = h.pitch; p.beta = 0; p.stalled = false;
    if (p.alive) p.sc.time += dt;
    // the ground: a gentle vertical landing (gear down, level, slow) anywhere flat, else a crash
    const ground = this.world.height(p.pos.x, p.pos.z);
    if (p.alive && p.pos.y < ground + p.gearH) {
      const hs = Math.hypot(p.vel.x, p.vel.z), sink = -p.vel.y;
      const slope = Math.abs(this.world.height(p.pos.x + 4, p.pos.z) - this.world.height(p.pos.x - 4, p.pos.z)) + Math.abs(this.world.height(p.pos.x, p.pos.z + 4) - this.world.height(p.pos.x, p.pos.z - 4));
      const fail = (p.gearT ?? 0) < .98 ? 'Gear up' : sink > 6 ? 'Too fast a descent' : hs > 14 ? 'Moving too fast' : Math.abs(h.roll) > 15 * D ? 'Wing tip on the ground' : slope > 3.5 ? 'Too steep to land' : null;
      if (fail) { if (p.isPlayer) this.toast(fail, 'bad'); this.kill(p, null, true); }
      else {
        p.landed = true; p.vtolDown = true; p.pos.y = ground + p.gearH; p.vel.set(0, 0, 0); p.speed = 0; p.gPitch = p.gearPitch ?? 0; p.svcT = 0; p.svcDone = false; p.liftT = null; p.hv = null;
        if (p.isPlayer) { this.toast(`Vertical landing · ${sink < 1.5 ? 'Butter' : sink < 3 ? 'Smooth' : 'Firm'} · BOOST to lift off`, 'sub'); sfx('hit'); }
        this.tyreSmoke(p, .6);
      }
    } else if (p.alive && this.world.collide(p.pos)) this.kill(p, null, true);
    if (Math.abs(p.pos.x) > 14000 || Math.abs(p.pos.z) > 14000 || this.mode.outside(p)) p.outside = true; else p.outside = false;
    this.flyEnd(p, dt);
  },
  // gear adds drag (and is not built for full speed)
  gearDrag(p) { return (p.gearT ?? 0) * p.stats.fm.CD0 * .9; },

  // Called from fly() when the wheels reach the ground. Returns true if the plane is now rolling on the
  // runway, false if it should crash.
  touchdown(p, ground) {
    const B = this.stripUnder(p);
    if (!B || (p.gearT ?? 0) < .98) return false;
    const fwd = v1.copy(FWD).applyQuaternion(p.q), up = v2.copy(UP).applyQuaternion(p.q);
    const pitch = Math.asin(clamp(fwd.y, -1, 1)), bank = Math.atan2(v3.copy(LEFT).applyQuaternion(p.q).y, up.y);
    const sink = -p.vel.y, head = Math.abs(Math.atan2(fwd.x, Math.abs(fwd.z))); p.tdT = this.time; p.chuteGone = false;
    const fail = sink > 8.5 ? 'Too fast a descent' : Math.abs(bank) > 28 * D ? 'Wing tip on the runway' : pitch < -7 * D ? 'Nose first' : pitch > 24 * D ? 'Tail strike' : head > 32 * D ? 'Sideways on the runway' : null;
    if (fail) { if (p.isPlayer) this.toast(fail, 'bad'); return false; }
    p.landed = true; p.pos.y = ground + p.gearH; p.vel.y = 0; p.svcT = 0; p.svcDone = false; p.liftT = null;
    if (p.isPlayer) {
      const grade = sink < 1.5 ? 'Butter' : sink < 3 ? 'Smooth' : sink < 5 ? 'Firm' : 'Hard';
      this.toast(`Touchdown · ${grade} (${sink.toFixed(1)} m/s) · hold BRAKE`, sink < 5 ? 'sub' : 'bad');
      sfx('hit');
    }
    if (sink > 5) p.hp = Math.max(1, p.hp - (sink - 5) * p.stats.hp * .08);
    this.tyreSmoke(p, 1 + sink * .3);
    return true;
  },
  tyreSmoke(p, k = 1) {
    if (!this.fx?.ink) return;
    const fwd = v1.copy(FWD).applyQuaternion(p.q), lw = v2.copy(LEFT).applyQuaternion(p.q), g = this.world.height(p.pos.x, p.pos.z) + .3;
    for (const sx of [1, -1]) for (let i = 0; i < 4 * k; i++) {
      const pos = v3.copy(p.pos).addScaledVector(lw, sx * 1.8).addScaledVector(fwd, -1.5); pos.y = g;
      this.fx.ink(pos.clone(), p.vel.clone().multiplyScalar(.25).add(new THREE.Vector3((Math.random() - .5) * 3, 1.5, (Math.random() - .5) * 3)),
        { life: 1.4 + Math.random(), size: 2.2, grow: 4, drag: 1.4, c0: [.92, .92, .9, .55], c1: [.9, .9, .88, 0] });
    }
  },

  // Wheels on the runway: steering, idle/takeoff thrust, wheel brakes, rotation and liftoff.
  groundRoll(p, dt) {
    const s = p.stats, c = p.ctl, F = s.fm;
    if (F.vtol && p.hover && (p.nozT ?? 0) > .55 && c.boost) { // vertical takeoff
      p.landed = false; p.vtolDown = false; p.hv = null; p.liftT = this.time; p.svcT = 0; p.svcDone = false;
      p.vel.set(0, 3, 0); p.speed = 3; p.pos.y += .4;
      if (p.isPlayer) this.toast('Vertical takeoff · turn hover off (J) and push the nose down to fly away', 'sub');
      return;
    }
    if (c.boost && p.boost > 0) p.boost = Math.max(0, p.boost - dt / s.boostTime * .5); else if (!c.boost) p.boost = Math.min(1, p.boost + dt / 14);
    p.boosting = c.boost && p.boost > 0;
    const fwd = v1.copy(FWD).applyQuaternion(p.q);
    let yaw = Math.atan2(fwd.x, fwd.z), v = Math.max(0, p.vel.dot(fwd.setY(0).normalize()));
    const vr = this.vRotate(p);
    // nose-wheel steering (rudder or roll input), gentler at speed
    const st = Math.abs(c.y) > Math.abs(c.r) ? c.y : -c.r;
    yaw += -st * clamp(1.1 - v / 70, .12, 1) * .5 * dt;
    // thrust: idle unless BOOST (takeoff power); brakes and the rolling drag
    const rho = Math.exp(-(p.pos.y - F.href) / F.H);
    // (taxi power on pull only at walking pace: with mouse aim the stick often sits back after touchdown, which
    // used to put the engine at 55% and switch the auto-brake off for the whole rollout)
    const taxi = c.p > .3 && !c.brake && v < 12;
    const thr = p.boosting ? F.T0 * F.shape(Math.max(v, 1)) * Math.pow(rho, .7) * F.ab : (taxi ? F.T0 * .55 : F.T0 * .04);
    const brake = c.brake ? 6.2 : p.boosting || taxi ? 0 : 2.4; // wheel brakes (m/s²), auto-brake at idle
    // drag chute: jets that carry one stream it on the rollout (hold BRAKE, or by itself above ~200 km/h) and drop it slow
    if (CHUTE.has(p.ac.id) || CHUTE.has(p.ac.variantOf)) {
      if (!p.chute && !p.chuteGone && v > 45 && (c.brake || this.time - (p.tdT ?? -9) < 1.2) && !p.boosting) { p.chute = true; this.chuteMesh(p, true); if (p.isPlayer) { this.toast('Drag chute', 'sub'); sfx('chaff', .5); } }
      if (p.chute && (v < 12 || p.boosting)) { p.chute = false; p.chuteGone = true; this.chuteMesh(p, false); }
    }
    const chute = p.chute ? Math.min(4.2, 3.4 * (v / 70) ** 2) : 0;
    const drag = rho * v * v * F.Lk * (F.CD0 * (c.brake ? 6 : 3) + .02) + .25 + (v > .2 ? brake : 0) + chute;
    v = Math.max(0, v + (thr - drag) * dt);
    // pitch: three-point attitude (tail draggers) lifting to level as speed builds; nose up to rotate
    const tail = (p.gearPitch ?? 0) * (1 - clamp((v - 18) / 25, 0, 1));
    const rot = v > vr * .82 && c.p > .2 ? clamp(c.p, 0, 1) * 9 * D * clamp((v - vr * .82) / (vr * .18), 0, 1) : 0;
    p.gPitch = (p.gPitch ?? tail) + (Math.max(tail, rot) - (p.gPitch ?? tail)) * Math.min(1, dt * 3);
    q1.setFromAxisAngle(UP, yaw); q2.setFromAxisAngle(LEFT, -p.gPitch); p.q.copy(q1).multiply(q2);
    const ground = this.world.height(p.pos.x, p.pos.z);
    p.vel.set(Math.sin(yaw) * v, 0, Math.cos(yaw) * v); p.speed = v;
    p.pos.addScaledVector(p.vel, dt); p.pos.y = ground + p.gearH;
    if (p.w) p.w.p = p.w.r = p.w.y = p.w.qa = p.w.qb = 0;
    p.rates.p = p.rates.r = p.rates.y = 0; p.gLoad = 1; p.aoa = p.gPitch; p.beta = 0; p.stalled = false;
    // off the end or the side of the strip: fine at walking pace, a wreck at speed
    const B = this.stripUnder(p) ?? (this.ground.bases.find(b => this.onStrip(p, b, 120)));
    if ((!B || !this.onStrip(p, B, 8)) && !(p.vtolDown && v < 22)) {
      if (v > 22) { this.kill(p, null, true); if (p.isPlayer) this.toast('Ran off the runway', 'bad'); return; }
      if (!B) { p.landed = false; this.kill(p, null, true); return; }
    }
    // liftoff
    if (v > vr && c.p > .2 && p.gPitch > 5 * D) {
      p.landed = false; p.vtolDown = false; p.liftT = this.time; p.svcT = 0; p.svcDone = false;
      p.vel.copy(FWD).applyQuaternion(p.q).multiplyScalar(v); p.vel.y = Math.max(p.vel.y, 2.5); p.pos.y += .3;
      if (p.isPlayer) this.toast('Airborne · L raises the gear (it also goes up by itself in the climb)', 'sub');
    }
  },

  // Slowed down on your own runway: back into the fight, repaired, refuelled and rearmed (a respawn that is
  // not a death; a pending aircraft / loadout change is applied).
  service(p, dt) {
    const B = this.ground.bases[p.team];
    if (!p.landed || p.svcDone || p.speed > 15 || !this.onStrip(p, B)) { p.svcT = 0; p.padT = 0; return; }
    p.svcT = (p.svcT ?? 0) + dt; p.padT = p.svcT;
    if (p.svcT < SVC_T) return;
    this.respawnOnRunway(p);
    if (p.isPlayer) { this.toast('Repaired, refuelled and rearmed · hold BOOST and pull up to take off', 'sub'); sfx('xp'); }
  },
  // A fresh aircraft (respawn rules: repaired, rearmed, pending swap applied) parked at the takeoff end of
  // its own runway, gear down, pointing toward the battle.
  respawnOnRunway(p) {
    this.respawn(p); if (p.isPlayer) this._camInit = false;
    const B = this.ground.bases[p.team], app = -Math.sign(B.z) || 1; // takeoff toward the map side
    p.pos.set(B.x, 0, B.z - app * (B.len / 2 - 60)); p.pos.y = this.world.height(p.pos.x, p.pos.z) + p.gearH;
    p.q.setFromAxisAngle(UP, app > 0 ? 0 : Math.PI); p.vel.set(0, 0, 0); p.speed = 0; p.w = null;
    p.landed = true; p.gearCmd = true; p.gearT = 1; p.gPitch = p.gearPitch ?? 0; p.svcT = 0; p.svcDone = true; p.invuln = 3;
  },
  svcStage(p) {
    let a = 0;
    for (const [name, d] of SVC) { if (p.svcT < a + d) return { name, f: (p.svcT - a) / d }; a += d; }
    return null;
  },

  // ---------- HUD (render side) ----------
  drawLandingHUD(c, W, H) {
    const P = this.player; if (!P.alive) return;
    const B = this.ground.bases[P.team], R = this.runwayFrame(P, B), G = '#7dffb0', Y = '#ffd34d', Rd = '#ff4d5e';
    const ground = this.world.height(P.pos.x, P.pos.z), agl = P.pos.y - ground - (P.gearH ?? 0);
    const gt = P.gearT ?? 0, near = R.s > -9000 && R.s < B.len / 2 + 300 && Math.abs(R.x) < 2500 && agl < 900;
    c.save(); c.font = '700 12px "Chakra Petch",system-ui'; c.textAlign = 'left'; c.textBaseline = 'middle';
    // gear lights
    if (gt > 0 || P.gearCmd) {
      const x = W * .5 - 150, y = H - 128;
      c.fillStyle = gt >= 1 ? G : Y; this.note(c, gt >= 1 ? 'GEAR DOWN' : gt <= 0 ? 'GEAR UP' : 'GEAR ' + (P.gearCmd ? '▼' : '▲'), x + 26, y);
      for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(x + 4 + i * 8, y, 3, 0, 7); c.fillStyle = gt >= 1 ? G : gt > 0 ? Y : 'rgba(255,255,255,.25)'; c.fill(); }
    }
    if (P.landed) {
      const x = W / 2; c.textAlign = 'center';
      c.font = '800 15px "Chakra Petch",system-ui'; c.fillStyle = G;
      this.note(c, `${Math.round(P.speed * 3.6)} km/h${P.boosting ? ' · TAKEOFF POWER' : ''}`, x, H - 150);
      const st = P.svcT > 0 && !P.svcDone ? this.svcStage(P) : null;
      if (st) { // service stop: stage, bar
        const w = 220, y = this.noteY(H * .32) + 10;
        c.fillStyle = 'rgba(0,10,20,.55)'; c.fillRect(x - w / 2 - 8, y - 22, w + 16, 46);
        c.fillStyle = G; this.note(c, `${st.name}`, x, y - 8);
        const tot = Math.min(1, P.svcT / SVC_T);
        c.strokeStyle = G; c.strokeRect(x - w / 2, y + 6, w, 8); c.fillRect(x - w / 2, y + 6, w * tot, 8);
      } else if (P.boosting) this.note(c, 'Pull up at ' + Math.round(this.vRotate(P) * 3.6) + ' km/h', x, this.noteY(H * .32));
      else if (P.svcDone) this.note(c, 'READY · hold BOOST, pull up at ' + Math.round(this.vRotate(P) * 3.6) + ' km/h', x, this.noteY(H * .32));
      else if (P.speed > 15 && this.onStrip(P, B)) this.note(c, 'Hold BRAKE · slow down to rearm and get back in the fight', x, this.noteY(H * .32));
      else if (!this.onStrip(P, B)) this.note(c, 'Enemy runway · no service here', x, this.noteY(H * .32));
      c.restore(); return;
    }
    if (!near) { c.restore(); return; }
    // approach aids: distance to the touchdown zone, glide path and centreline deviation, sink rate
    const hr = P.pos.y - (P.gearH ?? 0) - this.world.height(B.x, B.z); // above the runway, not the ground below
    const dist = R.thr - R.s, want = Math.max(0, dist) * Math.tan(GLIDE), dy = (hr - want), sink = -P.vel.y;
    const wide = W >= 1100, bx = Math.min(W * .5 + 420, W - 64), by = H * .5 - (wide ? this.touchUI ? 70 : 20 : 230); // outside the jet's own altitude read-outs, or above them on a narrow screen
    c.strokeStyle = 'rgba(125,255,176,.6)'; c.lineWidth = 1.4; c.fillStyle = G;
    c.strokeRect(bx - 40, by - 60, 80, 120); c.beginPath(); c.moveTo(bx - 40, by); c.lineTo(bx + 40, by); c.moveTo(bx, by - 60); c.lineTo(bx, by + 60); c.stroke();
    const gy = clamp(dy / 6, -55, 55), gx = clamp(R.x * R.dir / 6, -35, 35);
    c.fillStyle = Math.abs(dy) < 25 ? G : Y; c.beginPath(); c.moveTo(bx + 40, by + gy); c.lineTo(bx + 50, by + gy - 6); c.lineTo(bx + 50, by + gy + 6); c.fill();
    c.fillStyle = Math.abs(R.x) < 30 ? G : Y; c.beginPath(); c.moveTo(bx + gx, by + 60); c.lineTo(bx + gx - 6, by + 70); c.lineTo(bx + gx + 6, by + 70); c.fill();
    c.fillStyle = G; c.textAlign = 'center'; c.font = '600 11px "Chakra Petch",system-ui';
    this.note(c, 'ILS', bx, by - 70); this.note(c, dist > 0 ? `${(dist / 1000).toFixed(1)} km` : 'RUNWAY', bx, by + 84);
    this.note(c, `VS ${(-sink).toFixed(1)} m/s`, bx, by + 98);
    const vApp = this.vRotate(P) * 1.25;
    c.fillStyle = P.speed > vApp * 1.35 ? Y : G; this.note(c, `APP ${Math.round(vApp * 3.6)} km/h`, bx, by + 112);
    // warnings
    if (gt < 1 && agl < 160 && sink > 0 && dist < 4000) this.blink(c, this.touchUI ? 'GEAR!  tap GEAR' : 'GEAR!  press L', W / 2, this.noteY(H * .3), Rd, 20);
    else if (agl < 60 && sink > 6.5) this.blink(c, 'SINK RATE', W / 2, this.noteY(H * .3), Rd, 20);
    else if (gt >= 1 && agl < 120 && dist < 2500) { c.font = '700 13px "Chakra Petch",system-ui'; c.fillStyle = G; this.note(c, 'Touch down gently · under 4 m/s sink, wings level', W / 2, this.noteY(H * .3)); }
    c.restore();
  },
};
