// Weapon stores and ground attack: ammunition per loadout, weapon groups, rockets, bombs, guided bombs and
// air-to-ground missiles, SAM launches, ground lock, CCIP and the airbase rearm. Game logic only (plain data
// on planes, units and projectiles); installed onto Battle.prototype by battle.js.
import * as THREE from 'three';
import { WEAPONS, AG, ammoFor } from './weapons.js?v=134';
import { ARSENAL } from './arsenal.js?v=134';
import { UNIT } from './ground.js?v=134';
import { BAY_T } from './data.js?v=134';
import { sfx } from './audio.js?v=134';

const V = () => new THREE.Vector3();
const FWD = new THREE.Vector3(0, 0, 1), UP = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;
const a1 = V(), a2 = V(), a3 = V(), ZERO = V(), RP = V(), RV = V();
const D2R = Math.PI / 180;

export const FAM = { SR: 'ir', MR: 'radar', LR: 'lr' }; // AA missile family → weapon id
export const CLS = { ir: 'SR', radar: 'MR', lr: 'LR' };
const AA = ['ir', 'radar', 'lr'], AGW = ['rkt', 'bomb', 'gbu', 'agm'];
export const XP_GROUND = 40;

// Flight figures for ground-attack stores; stepMissile reads them like a missile kind.
// drop: guidance starts at 0.7·drop. Bombs never steer.
export const AGK = {
  bomb: { id: 'bomb', cls: 'AG', name: 'BOMB', call: 'BOMBS AWAY', drop: 1e9, burn: 0, thrust: 0, cd: .25e-4, gLim: 0, noTrail: true, arm: .8, ...AG.bomb, ag: 'bomb' },
  gbu: { id: 'gbu', cls: 'AG', name: 'GBU', call: 'BOMBS AWAY', drop: .6, burn: 0, thrust: 0, cd: .2e-4, gLim: AG.gbu.glide, vRef: 200, N: 3, tau: .5, gimbal: 80, noTrail: true, arm: .8, ...AG.gbu, ag: 'gbu' },
  agm: { id: 'agm', cls: 'AG', name: 'AGM', call: 'RIFLE', drop: .3, loft: true, cd: .6e-4, vRef: 300, N: 3.2, tau: .3, gimbal: 60, arm: .5, ...AG.agm, ag: 'agm' },
};
// Bomb release point estimate with drag (same integration as stepMissile), for the CCIP pipper.
const CCIP_DT = .1, EJECT = 2; // ejector kick (m/s, down the jet's vertical axis), included in the CCIP solution

export const Arms = {
  // ---------- stores ----------
  armPlane(p, load) {
    const { ammo, slots } = ammoFor(load, p.pick);
    // ground stores: the type's flight figures with the real store's damage, blast, reach and guidance
    p.agk = {};
    for (const g of ['bomb', 'gbu', 'agm']) {
      const W = ARSENAL[p.pick?.[g]], K = AGK[g];
      p.agk[g] = W ? { ...K, wid: W.id ?? p.pick[g], name: W.name, dmg: K.dmg * (W.dmg ?? 1), blast: K.blast * (W.blast ?? 1), range: W.range ?? AG[g].range, guide: W.guide ?? (g === 'bomb' ? 'none' : 'iir') } : { ...K, range: AG[g].range };
    }
    const R = ARSENAL[p.pick?.rkt];
    p.rktK = { dmg: AG.rkt.dmg * (R?.dmg ?? 1), blast: AG.rkt.blast * (R?.blast ?? 1), wid: p.pick?.rkt };
    p.load = load; p.ammoMax = ammo; p.slotsOf = slots;
    p.groups = [...AA, ...AGW].filter(w => ammo[w]); // each missile type is its own group (number keys 1…n)
    p.sel = 0; p.slotFull = [];
  },
  rearm(p) { p.ammo = { ...p.ammoMax }; this.syncOrd(p); },
  // Derived counters the older code reads (p.ord = air-to-air stores, p.mr = radar-guided) and the rig's
  // per-station "store still on" flags.
  syncOrd(p) {
    const A = p.ammo, jet = p.ac.era === 'jet';
    p.mr = (A.radar || 0) + (A.lr || 0);
    p.ord = jet ? (A.ir || 0) + p.mr : (A.rkt || 0);
    p.agLeft = (A.bomb || 0) + (A.gbu || 0) + (A.agm || 0) + (A.rkt || 0);
    const full = p.slotFull; full.length = 0;
    for (const w in p.slotsOf) {
      const s = p.slotsOf[w], left = A[w] || 0;
      if (w === 'rkt') { for (const i of s) full[i] = left > 0; continue; }
      const fired = (p.ammoMax[w] || 0) - left;
      s.forEach((i, k) => { full[i] = k >= fired; });
    }
  },
  // take one store of weapon w; returns the station it leaves from
  shot(p, w) {
    const s = p.slotsOf[w], fired = p.ammoMax[w] - p.ammo[w];
    p.ammo[w]--; this.syncOrd(p);
    return s[fired % s.length] % Math.max(1, p.info.pylons.length);
  },
  // Air-to-air missiles and rockets reload slowly in the air; ground-attack stores only at the airbase
  // (bots, who can't land, get them back slowly too).
  regenAmmo(p, dt) {
    const list = p.isPlayer ? ['ir', 'radar', 'lr', 'rkt'] : ['ir', 'radar', 'lr', 'rkt', 'agm', 'gbu', 'bomb'];
    const w = list.find(k => (p.ammo[k] ?? 0) < (p.ammoMax[k] ?? 0));
    if (!w) { p.ordReload = 0; return; }
    p.ordReload = (p.ordReload || 0) + dt;
    const per = w === 'rkt' ? 4 : AA.includes(w) ? (p.ac.era === 'jet' ? 12 : 9) : 30;
    if (p.ordReload > per) { p.ordReload = 0; p.ammo[w] = Math.min(p.ammoMax[w], p.ammo[w] + (w === 'rkt' ? 2 : 1)); this.syncOrd(p); }
  },
  cycleWeapon(p = this.player) {
    if (!p.groups?.length) return;
    this.selectWeapon(p, (p.sel + 1) % p.groups.length);
  },
  // number keys: pick weapon group i directly (hot swap mid-flight)
  selectWeapon(p, i) {
    if (!p.groups?.length || !p.alive) return;
    if (i >= p.groups.length) { this.toast(`No weapon ${i + 1} on this loadout`, 'bad'); return; }
    if (i === p.sel) return;
    p.sel = i; p.gTarget = null; p.gLockT = 0; p.gLocked = false;
    if (CLS[p.groups[i]]) { p.lockT = 0; p.locked = false; } // a new seeker has to lock again
    const g = p.groups[i];
    this.toast(`${i + 1} · ${WEAPONS[g].name} (${this.groupAmmo(p, g)})`, 'sub'); sfx('click');
  },
  groupLabel(g) { return g === 'aa' ? 'AAM' : WEAPONS[g].short; },
  groupAmmo(p, g) { return g === 'aa' ? AA.reduce((n, w) => n + (p.ammo[w] || 0), 0) : p.ammo[g] || 0; },

  // ---------- firing ----------
  fireOrdnance(p, g) {
    if (!p.alive || p.ordT > 0 || this.state !== 'live') return;
    g ??= p.isPlayer ? p.groups[p.sel] : p.ac.era === 'jet' && p.ord > 0 ? 'aa' : 'rkt';
    if (!g) return;
    if (this.groupAmmo(p, g) <= 0) { if (p.isPlayer) this.toast(`${this.groupLabel(g)} empty · rearm at your airbase`, 'bad'); return; }
    if (g === 'aa' || CLS[g]) return this.fireAA(p, CLS[g]);
    if (g === 'rkt') return this.fireRockets(p);
    return this.fireAG(p, g);
  },
  fireAA(p, cls) {
    const tgt = p.target?.alive ? p.target : null;
    let locked = !!(p.locked && p.lockIn && tgt);
    let w = locked && p.lockW && p.ammo[FAM[p.lockW.cls]] > 0 && (!cls || p.lockW.cls === cls) ? p.lockW : cls ? p.wpn?.[cls] : this.pickWeapon(p, tgt ? tgt.pos.distanceTo(p.pos) : 0);
    if (cls && w !== p.lockW) locked = false; // the lock belonged to another seeker
    if (!w) return;
    const slot = this.shot(p, FAM[w.cls]); p.ordT = .6;
    const bay = p.info.bays?.[slot];
    if (bay) { // internal bay: doors open now, the missile is released BAY_T later (stepLaunches), lock taken now
      p.ev.push({ type: 'bay', slot, kind: w.cls === 'SR' ? 'SR' : 'MR' });
      (p.launchQ ??= []).push({ t: bay === 'side' ? BAY_T.sideSpawn : BAY_T.ejSpawn, w, slot, target: locked ? tgt : null });
    } else this.releaseOrdnance(p, w, slot, locked ? tgt : null);
    if (p.isPlayer) this.toast(locked ? w.call : `${w.name} · NO LOCK`, locked ? 'sub' : '');
    if (!p.isPlayer && locked) p.ai.lastShot = this.time;
  },
  fireRockets(p) {
    const n = Math.min(AG.rkt.salvo, p.ammo.rkt);
    for (let i = 0; i < n; i++) this.releaseOrdnance(p, null, this.shot(p, 'rkt'), null);
    p.ordT = .3;
  },
  fireAG(p, g) {
    const W = WEAPONS[g];
    const target = W.glock && p.gLocked && p.gTarget?.alive ? p.gTarget : null;
    // free-fall bombs with a ground target picked: the first press arms an automatic release (as a real jet's
    // bombing computer does), so you only fly the fall line over the target and the bombs go at the right moment;
    // a second press drops them at once. With no target picked they drop straight away, as before.
    if (p.isPlayer && !p._bombGo && (g === 'bomb' || (g === 'gbu' && !target))) {
      const T = p.gTarget?.alive ? p.gTarget : null, blast = (p.agk?.[g] ?? AGK[g]).blast ?? 55;
      if (p.bombArm) { p.bombArm = null; }
      else if (T && p.ccipP && Math.hypot(p.ccipP.x - T.pos.x, p.ccipP.z - T.pos.z) > blast * .4) {
        p.bombArm = { g, T, t: 0, min: 1e9 }; this.toast('Bombs armed · fly the fall line over the target, they release by themselves', 'sub'); sfx('click'); return;
      }
    }
    if (g === 'agm' && !target) { if (p.isPlayer) this.toast('AGM needs a ground lock', 'bad'); return; }
    const slot = this.shot(p, g); p.ordT = .5;
    const bay = p.info.bays?.[slot];
    if (bay) {
      p.ev.push({ type: 'bay', slot, kind: 'MR' });
      (p.launchQ ??= []).push({ t: bay === 'side' ? BAY_T.sideSpawn : BAY_T.ejSpawn, ag: g, slot, target });
    } else this.releaseAG(p, g, slot, target);
    const K = p.agk?.[g] ?? AGK[g];
    if (p.isPlayer) {
      this.toast(target || g === 'bomb' ? `${K.call} · ${K.name}` : `${K.name} · UNGUIDED`, 'sub');
      // fire and forget: the lock moves straight on to the next target (laser stores keep it: you must lase)
      if (target && K.guide !== 'laser') { p.gTarget = null; p.gLockT = 0; p.gLocked = false; }
    }
  },
  releaseAG(p, g, slot, target) {
    const K = p.agk?.[g] ?? AGK[g], pyl = p.info.pylons[slot] || ZERO;
    const pos = V().copy(pyl).applyQuaternion(p.q).add(p.pos);
    const vel = p.vel.clone().addScaledVector(a1.copy(UP).applyQuaternion(p.q), -EJECT);
    const m = {
      isMissile: true, kind: K, pos, vel, owner: p, team: p.team, t: 0, target: target ?? null,
      life: K.life, arm: K.arm, dmg: K.dmg, fuse: 0, decoy: null, lost: false, search: 0, slot, alt0: p.pos.y, wid: K.wid,
    };
    if (target && K.guide === 'gps') m.gps = target.pos.clone(); // satellite guidance: flies to where the target WAS
    p.sc.agShots++;
    this.missiles.push(m); this.netSendFire(m, g);
    p.ev.push({ type: 'launch', slot, kind: g === 'agm' ? 'MR' : 'AG', bay: p.info.bays?.[slot] || null });
    if (p.isPlayer) sfx(g === 'agm' ? 'missile' : 'bombRelease'); else if (g === 'agm' && this.camDist(pos) < 1500) sfx('missile', .3);
  },

  // ---------- impacts ----------
  // Rockets and ground-attack stores: blast the units round the impact and credit the kills.
  agBlast(m, cd) {
    const K = m.kind, ag = K?.ag, blast = ag ? K.blast : m.blast ?? AG.rkt.blast, dmg = ag ? m.dmg : m.dmg || AG.rkt.dmg;
    const h = this.world.height(m.pos.x, m.pos.z); if (m.pos.y < h + 1) m.pos.y = h + 1;
    if (!m.ghost && (m.arm <= 0 || !ag)) {
      if (m.owner?.sc && this.ground.blastHits(m.pos, blast, dmg, m.team).length) m.owner.sc[ag ? 'agHits' : 'rktHits']++;
      if (this.isHost) for (const u of this.ground.blast(m.pos, blast, dmg, m.team)) this.unitKilled(u, m.owner);
      else { const list = this.ground.blastHits(m.pos, blast, dmg, m.team).map(([u, d]) => [u.id, Math.round(d)]); if (list.length) this.net.send({ t: 'uhit', to: this.net.room?.host, list, by: this.ref(m.owner) }); }
    }
    this.fx.explosion(m.pos, ZERO, ag ? clamp(blast / 36, .5, 1.4) : .35);
    if (cd < 6000) sfx(ag ? 'impact' : 'boom', clamp(1 - cd / 6000, .15, 1) * (ag ? 1 : .4));
    if (ag && cd < 1500) this.camShake = Math.max(this.camShake, .35 * (1 - cd / 1500));
  },
  unitKilled(u, by) {
    const U = UNIT[u.type];
    if (this.net && this.isHost) this.netEvent({ t: 'ukill', u: u.id, by: this.ref(by) });
    if (by && !by.isUnit) by.gKills = (by.gKills || 0) + 1;
    if (by?.isPlayer) { this.stats.ground = (this.stats.ground || 0) + 1; this.medals?.groundKill(); this.popup('TARGET DESTROYED', `${U.name} · +${XP_GROUND} XP`); sfx('kill'); }
    this.feed.unshift({ t: 6, k: by?.name ?? '—', kt: by?.team ?? 2, v: U.name, vt: u.team, kp: !!by?.isPlayer, vp: false });
    this.feed.length = Math.min(this.feed.length, 6);
    this.mode.onUnitKill?.(u, by);
  },
  // gun rounds against ground units (armour soaks some of it)
  bulletVsGround(b, from) {
    if (b.owner?.isUnit) return false;
    const u = this.ground.hitTest(from, b.pos, b.team, .5);
    if (!u) return false;
    const d = b.dmg * (u.type === 'tank' ? .35 : .7);
    if (b.owner?.sc) b.owner.sc.gunHitsGnd++;
    if (b.owner?.isPlayer) this.markHit(null, 'gun');
    if (!this.isHost) this.net.send({ t: 'uhit', to: this.net.room?.host, list: [[u.id, Math.round(d * 10) / 10]], by: this.ref(b.owner) });
    else if (this.ground.hurt(u, d)) this.unitKilled(u, b.owner);
    if (this.camDist(b.pos) < 1200) this.fx.hit(b.pos, ZERO);
    return true;
  },
  launchSAM(u, target) {
    const pos = V().copy(u.pos); pos.y += 8;
    const dir = a1.copy(target.pos).sub(pos).normalize(); dir.y = Math.max(dir.y, .55); dir.normalize();
    const K = this.SAMK;
    const m = {
      isMissile: true, kind: K, pos, vel: dir.clone().multiplyScalar(70), owner: u, team: u.team, t: 0, target,
      life: K.life, arm: .8, dmg: K.dmg, fuse: K.fuse, decoy: null, lost: false, search: 0, slot: 0, alt0: pos.y,
    };
    m.tgt0 = target;
    this.missiles.push(m); this.netSendFire(m, 'SAM');
    if (target.isPlayer) { this.toast('SAM LAUNCH', 'bad'); sfx('launchWarn'); }
    if (this.camDist(pos) < 3000) sfx('missile', .4);
  },

  // ---------- aiming ----------
  // Player ground lock for guided stores: the unit nearest the boresight inside the weapon's cone, held 1.2 s.
  updateGroundLock(p, dt) {
    const g = p.groups[p.sel], W = WEAPONS[g];
    if (!W?.glock || !this.ground.any) { p.gTarget = null; p.gLockT = 0; p.gLocked = false; return; }
    const R = p.agk?.[g]?.range ?? AG[g].range, cone = AG[g].cone, fwd = a1.copy(FWD).applyQuaternion(p.q);
    let t = p.gTarget;
    if (t) {
      const to = a2.copy(t.pos).sub(p.pos), d = to.length();
      if (!t.alive || d > R * 1.15 || to.dot(fwd) < d * Math.cos(cone * 1.5 * D2R)) t = null;
    }
    if (!t) { const busy = new Set(this.missiles.filter(m => m.owner === p && m.target?.isUnit && m.life > 0).map(m => m.target)); t = this.ground.pick(p.team, p.pos, fwd, cone, R, busy); p.gLockT = 0; }
    p.gTarget = t;
    p.gLockT = t ? Math.min(1.2, (p.gLockT || 0) + dt) : 0;
    const was = p.gLocked; p.gLocked = p.gLockT >= 1.2;
    if (p.isPlayer && p.gLocked && !was) sfx('locked');
  },
  // Continuously computed impact point of a bomb released now (drag included).
  ccip(p) {
    const pos = a1.copy(p.pos), vel = a2.copy(UP).applyQuaternion(p.q).multiplyScalar(-EJECT).add(p.vel), cd = AGK.bomb.cd, W = this.world;
    let t = 0; const AT = p.bombArm?.T, ay = AT ? AT.pos.y + 4 : null, aimP = (p._bombAimP ??= V()); let aimSet = false;
    for (; t < 40; t += CCIP_DT) {
      const sp = vel.length(), py = pos.y; vel.y -= 9.8 * CCIP_DT; vel.addScaledVector(vel, -cd * sp * CCIP_DT); pos.addScaledVector(vel, CCIP_DT);
      // automatic release aims where the fall passes the TARGET's height, not where it meets the ground: diving down
      // a slope the path runs nearly parallel to the hillside, so a couple of metres of height moved the impact by
      // 100 m (a run onto a hillside SAM landed 90 m long)
      if (AT && !aimSet && pos.y <= ay) { const f = (py - ay) / Math.max(py - pos.y, 1e-3); aimP.copy(pos).addScaledVector(vel, -CCIP_DT * (1 - f)); aimSet = true; }
      if (pos.y < W.height(pos.x, pos.z)) break;
    }
    if (AT && !aimSet) aimP.copy(pos);
    p.ccipT = t; const out = (p.ccipP ??= V()).copy(pos);
    const A = p.bombArm; // automatic release: drop as the fall point passes over the target
    if (A) {
      const K = p.agk?.[A.g] ?? AGK[A.g], blast = K.blast ?? 55;
      A.t += this.rawDt || 1 / 60;
      if (!A.T.alive || p.groups[p.sel] !== A.g || A.t > 30 || this.groupAmmo(p, A.g) <= 0) { p.bombArm = null; if (p.isPlayer) this.toast('Bomb release cancelled', 'sub'); }
      else {
        const ap = p._bombAimP, miss = Math.hypot(ap.x - A.T.pos.x, ap.z - A.T.pos.z), hv = Math.hypot(p.vel.x, p.vel.z) || 1;
        // along-track error (+ = the fall point is past the target): release as it reaches the target, not as soon
        // as it is within reach (that dropped them ~30 m long); a run passing wide still drops at its closest
        const along = ((ap.x - A.T.pos.x) * p.vel.x + (ap.z - A.T.pos.z) * p.vel.z) / hv, cross = Math.sqrt(Math.max(0, miss * miss - along * along));
        if ((along > -4 && cross < blast * 1.2) || (A.min < blast * 1.1 && miss > A.min + 6)) { p.bombArm = null; p._bombGo = true; p.ordT = 0; this.fireAG(p, A.g); p._bombGo = false; }
        A.min = Math.min(A.min, miss);
      }
    }
    return out;
  },
  // Airbase: a slow low pass along your own runway repairs and rearms after a moment.
  airbase(p, dt) {
    if (!this.ground.onRunway(p)) { p.padT = 0; p.padDone = false; return; }
    p.padT = (p.padT || 0) + dt;
    if (p.padT > 2.5 && !p.padDone) {
      p.padDone = true; this.rearm(p); p.hp = p.stats.hp; p.flares = p.stats.cmCount; p.boost = 1;
      if (p.isPlayer) { this.toast('Repaired and rearmed', 'sub'); sfx('xp'); }
    }
  },

  // Closest approach (m) of a rocket fired now to unit u: the same motor, drag and gravity as stepMissile.
  rocketMiss(p, u) {
    const dir = a1.copy(FWD).applyQuaternion(p.q), pos = RP.copy(p.pos), vel = RV.copy(p.vel).addScaledVector(dir, 60);
    let best = Infinity;
    for (let t = 0; t < 3.5; t += .05) {
      const sp = vel.length(); if (t < .45) vel.addScaledVector(vel, 650 * .05 / sp);
      vel.addScaledVector(vel, -1.5e-4 * sp * .05); vel.y -= 9.8 * .05; pos.addScaledVector(vel, .05);
      const dx = pos.x - u.pos.x - u.vel.x * t, dy = pos.y - u.pos.y - 2, dz = pos.z - u.pos.z - u.vel.z * t;
      const m = Math.sqrt(dx * dx + dy * dy + dz * dz); if (m < best) best = m; else if (m > best + 60) break;
    }
    return best;
  },

  // ---------- AI strike pilots ----------
  // Returns true while the bot is busy with a ground target (fighters close by take priority).
  aiStrike(p, dt) {
    const ai = p.ai;
    if (!this.ground.any || !(p.agLeft > 0) || this.mode.strikeReady?.(p) === false || (p.target?.alive && p.target.pos.distanceTo(p.pos) < 1100)) return false;
    ai.gPick = (ai.gPick || 0) - dt;
    if (!ai.gT?.alive || ai.gPick <= 0) {
      ai.gPick = 5;
      let best = null, bd = 16000;
      for (const u of this.ground.units) {
        if (!u.alive || u.team === p.team || u.arrived) continue;
        const d = u.pos.distanceTo(p.pos) * (u.type === 'sam' || u.type === 'aaa' ? 1.25 : 1) * (this.mode.targetWeight?.(u) ?? 1);
        if (d < bd) { bd = d; best = u; }
      }
      ai.gT = best;
    }
    const u = ai.gT; if (!u) return false;
    const g = ['agm', 'gbu', 'bomb', 'rkt'].find(w => p.ammo[w] > 0); if (!g) return false;
    const c = p.ctl, to = a3.copy(u.pos).sub(p.pos), horiz = Math.hypot(to.x, to.z), d = to.length();
    const fwd = a1.copy(FWD).applyQuaternion(p.q);
    if ((g === 'rkt' && (p.pos.y - u.pos.y) / horiz > .45 && horiz > 300) || (ai.runT > this.time - 1.5 && horiz < 2400 && d > 300 && g === 'rkt')) { // dive (~25°+) and strafe
      ai.runT = this.time;
      // lead the target and hold the nose above it for the rockets' drop
      const tof = d / (p.speed + AG.rkt.speed * .55); // mean closing speed over the rockets' flight (drag)
      const aim = a2.copy(u.pos).addScaledVector(u.vel, tof); aim.y += 2 + 4.9 * tof * tof;
      const off = this.steer(p, aim.sub(p.pos).normalize(), 1.2);
      const miss = d < 1900 && d > 300 && off < .15 ? this.rocketMiss(p, u) : 999; ai.dbgMiss = Math.min(ai.dbgMiss ?? 999, miss);
      if (miss < 12 && p.ordT <= 0) this.fireOrdnance(p, 'rkt');
      c.fire = d < 900 && off < .05; // and the guns
      return true;
    }
    // level run-in at a working height above the target
    const alt = u.pos.y + (g === 'gbu' ? 1600 : g === 'agm' ? 1100 : g === 'bomb' ? 800 : 700);
    const dir = a2.set(to.x / horiz, clamp((alt - p.pos.y) / 1500, -.35, .35), to.z / horiz).normalize();
    this.steer(p, dir, .9);
    c.boost = horiz > 6000 && p.boost > .3;
    if (p.ordT > 0 || this.state !== 'live') return true;
    if (g === 'agm' || g === 'gbu') {
      const ok = horiz < AG[g].range * .65 && to.dot(fwd) > d * Math.cos(AG[g].cone * D2R);
      if (ok) { p.gTarget = u; p.gLocked = true; this.fireOrdnance(p, g); p.gLocked = false; p.ordT = 2 + Math.random() * 2; }
    } else if (g === 'bomb') {
      // drag-free fall time from the current height and climb rate
      const h = p.pos.y - u.pos.y, vy = p.vel.y, tf = (vy + Math.sqrt(vy * vy + 19.6 * Math.max(h, 1))) / 9.8;
      const ix = p.pos.x + p.vel.x * tf * .97, iz = p.pos.z + p.vel.z * tf * .97;
      if (Math.hypot(ix - u.pos.x, iz - u.pos.z) < 45) { this.fireOrdnance(p, 'bomb'); p.ordT = .25; }
    }
    return true;
  },
};

// ---------- HUD (render side, reads plain state only) ----------
Arms.drawGroundHUD = function (c, W, H) {
  const P = this.player; if (!P.alive) return;
  const g = P.groups[P.sel], R = '#ff4d5e', Y = '#ffd34d', G = '#7dffb0';
  c.save(); c.textAlign = 'center'; c.font = '600 11px "Chakra Petch",system-ui';
  // enemy ground units in view while a ground weapon is selected
  if (g && g !== 'aa' && !CLS[g] && this.ground.any) {
    c.strokeStyle = 'rgba(255,140,110,.75)'; c.lineWidth = 1.4;
    for (const u of this.ground.units) {
      if (!u.alive || u.team === P.team || u === P.gTarget) continue;
      const d = u.pos.distanceTo(P.pos); if (d > 7000) continue;
      const s = this.project(a1.copy(u.pos).setY(u.pos.y + 3)); if (s.behind || s.x < 0 || s.x > W || s.y < 0 || s.y > H) continue;
      c.beginPath(); c.moveTo(s.x, s.y - 7); c.lineTo(s.x + 6, s.y + 4); c.lineTo(s.x - 6, s.y + 4); c.closePath(); c.stroke();
    }
  }
  const T = P.gTarget;
  if (T?.alive) {
    const s = this.project(a1.copy(T.pos).setY(T.pos.y + 3));
    if (!s.behind) {
      const f = clamp((P.gLockT || 0) / 1.2, 0, 1), b = 14;
      c.strokeStyle = P.gLocked ? R : Y; c.lineWidth = 2;
      if (P.gLocked) c.strokeRect(s.x - b, s.y - b, 2 * b, 2 * b);
      else { c.beginPath(); c.arc(s.x, s.y, b + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f); c.stroke(); }
      c.fillStyle = c.strokeStyle;
      c.fillText(`${P.gLocked ? 'LOCK · ' : ''}${UNIT[T.type].name.toUpperCase()}  ${(T.pos.distanceTo(P.pos) / 1000).toFixed(1)} km`, s.x, s.y + b + 16);
    }
  }
  if ((g === 'bomb' || (g === 'gbu' && !P.gLocked)) && P.ccipP) {
    const s = this.project(P.ccipP), bs = this.project(a2.copy(FWD).applyQuaternion(P.q).multiplyScalar(800).add(P.pos));
    const A = P.bombArm, blast = (P.agk?.[g] ?? AGK[g])?.blast ?? 55;
    // the bomb's fall point is often below the bottom of the screen in level flight: say where it is and what to do
    if (s.behind || s.y > H - 30) {
      c.fillStyle = G; c.font = '600 13px "Chakra Petch",system-ui';
      const x = s.behind ? W / 2 : Math.min(W - 60, Math.max(60, s.x));
      c.beginPath(); c.moveTo(x, H - 28); c.lineTo(x - 9, H - 42); c.lineTo(x + 9, H - 42); c.closePath(); c.fill();
      this.note(c, 'BOMBS FALL BELOW · nose down to see where', x, H - 52);
      c.font = '600 11px "Chakra Petch",system-ui';
    }
    if (T?.alive && !s.behind) { // fall line: put the target on it and the bombs will hit
      const ts = this.project(a1.copy(T.pos).setY(T.pos.y + 3)), near = Math.hypot(P.ccipP.x - T.pos.x, P.ccipP.z - T.pos.z) < blast * .6;
      if (!ts.behind) { c.strokeStyle = near ? R : (A ? Y : G); c.lineWidth = 1.4; c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(ts.x, ts.y); c.stroke(); }
      c.fillStyle = near ? R : Y;
      this.note(c, A ? 'AUTO RELEASE ARMED · fly the circle onto the target' : near ? 'ON TARGET · release now' : `${this.touchUI ? 'tap the weapon button' : 'press ' + (this.keyName?.('missile') ?? 'the weapon key')} to arm auto release`, W / 2, H * .7);
    }
    if (!s.behind) {
      c.strokeStyle = G; c.lineWidth = 1.6;
      if (!bs.behind) { c.setLineDash([4, 6]); c.beginPath(); c.moveTo(bs.x, bs.y); c.lineTo(s.x, s.y); c.stroke(); c.setLineDash([]); }
      c.beginPath(); c.arc(s.x, s.y, 11, 0, 7); c.stroke(); c.fillStyle = G; c.fillRect(s.x - 1.5, s.y - 1.5, 3, 3);
      c.fillText(`CCIP ${P.ccipT.toFixed(1)}s`, s.x, s.y + 26);
    }
  }
  if (!P.human && P.padT > 0 && !P.padDone) this.blink(c, `REARMING ${Math.min(100, Math.round(P.padT / 2.5 * 100))}%`, W / 2, H * .32, G, 18);
  c.restore();
};
