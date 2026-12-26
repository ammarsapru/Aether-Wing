// Online match sync, mixed into Battle. Each player's game owns that player's aircraft; the host's game
// owns the bots, the ground units and the score. Owners send state; everyone else draws it interpolated.
// Damage is found by whoever owns the weapon and applied by whoever owns the target (a `hit` message).
// Weapons fired by aircraft you don't own are flown here as "ghosts": they look the same but never deal
// damage. Messages are plain JSON (see server/index.js for the relay).
import * as THREE from 'three';
import { AGK } from './arms.js?v=119';

const V = () => new THREE.Vector3();
const DELAY = .12, SEND_ME = 1 / 20, SEND_WORLD = 1 / 10;
const n1 = v => Math.round(v * 10) / 10, n3 = v => Math.round(v * 1000) / 1000;
const t1 = V(), t2 = V(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();

function packPlane(p) {
  const c = p.ctl;
  return [p.idx, n1(p.pos.x), n1(p.pos.y), n1(p.pos.z), n3(p.q.x), n3(p.q.y), n3(p.q.z), n3(p.q.w), n1(p.vel.x), n1(p.vel.y), n1(p.vel.z),
    (p.alive ? 1 : 0) | (c.fire ? 2 : 0) | (p.boosting ? 4 : 0) | (c.brake ? 8 : 0) | (p.radarOn === false ? 16 : 0) | (p.gearCmd ? 32 : 0) | (p.landed ? 64 : 0), Math.round(p.hp)];
}

export const NetSync = {
  get isHost() { return !this.net || this.net.isHost; },
  owned(p) { return p.owner === this.me || (p.owner === 'host' && this.isHost); },
  ref(o) { return !o ? null : o.isUnit ? { u: o.id } : { p: o.idx }; },
  deref(r) { return !r ? null : r.u != null ? this.ground.units.find(u => u.id === r.u) ?? null : this.planes[r.p] ?? null; },
  ownerNetId(p) { return p.owner === 'host' ? this.net.room?.host : p.owner; },

  netInit() {
    const N = this.net; if (!N) return;
    this._nT = 0; this._wT = 0; this._seat = N.seat(); this._rc = null;
    this._off = [N.on('*', m => this.netRecv(m)), N.on('closed', () => {
      if (this._seat) { this._rc = { t: 1, left: 90 }; this.toast('Connection lost · reconnecting…', 'bad'); }
      else this.toast('Disconnected from the server', 'bad');
    })];
  },
  // a dropped connection: reconnect every 2 s for up to 90 s, then ask for our seat back (same player id)
  netRetry(dt) {
    const R = this._rc, N = this.net; if (!R || N.open || R.busy) return;
    R.left -= dt; R.t -= dt;
    if (R.left <= 0) { this._rc = null; this.toast('Could not reconnect · this match is now offline', 'bad'); return; }
    if (R.t > 0) return;
    R.t = 2; R.busy = true;
    N.connect(this._seat.url).then(() => { R.busy = false; N.rejoin(this._seat.code, this._seat.token); }, () => { R.busy = false; });
  },
  netDispose() { for (const f of this._off ?? []) f(); },

  // ---------- sending ----------
  netTick(dt) {
    const N = this.net; if (!N) return;
    if (!N.open || this._rc) { this.netRetry(dt); if (!N.room) return; }
    this._nT -= dt; this._wT -= dt;
    if (this._nT <= 0) { this._nT = SEND_ME; N.send({ t: 's', d: packPlane(this.player) }); }
    if (this.isHost && this._wT <= 0) {
      this._wT = SEND_WORLD;
      const planes = this.planes.filter(p => !p.human).map(packPlane);
      const units = [];
      for (const u of this.ground.units) {
        if (!u.alive && u._sentDead) continue; u._sentDead = !u.alive;
        units.push([u.id, n1(u.pos.x), n1(u.pos.y), n1(u.pos.z), n3(u.yaw), Math.round(u.hp), u.alive ? 1 : 0, u.arrived ? 1 : 0, u.target && !u.target.isUnit ? u.target.idx : -1, u.shots || 0]);
      }
      N.send({ t: 'w', planes, units, score: this.score, clock: n1(this.clock), state: this.state, own: this.sectorOwn.map(n3), ms: this.mode.sync?.() ?? null });
    }
  },
  netEvent(m) { this.net?.send(m); },

  // ---------- receiving ----------
  netRecv(m) {
    this._netRx = true;
    try {
      switch (m.t) {
        case 's': this.netState(m.d); break;
        case 'w': if (!this.isHost) this.netWorld(m); break;
        case 'hit': { const p = this.planes[m.v], by = this.deref(m.by); if (p && this.owned(p)) this.damage(p, m.d, by, m.pos ? V().fromArray(m.pos) : null); break; }
        case 'kill': { const p = this.planes[m.v]; if (p && p.alive) this.kill(p, this.deref(m.by), m.crash, m.wk); break; }
        case 'fire': this.netFire(m); break;
        case 'cm': { const p = this.planes[m.p]; if (p && !this.owned(p)) { p.flares = 99; p.flareT = 0; this.dropFlares(p); } break; }
        case 'uhit': if (this.isHost) for (const [id, d] of m.list) { const u = this.ground.units.find(x => x.id === id); if (u && this.ground.hurt(u, d)) this.unitKilled(u, this.deref(m.by)); } break;
        case 'ukill': { const u = this.ground.units.find(x => x.id === m.u); if (u && !this.isHost) { u.alive = false; u.hp = 0; u.vel.set(0, 0, 0); this.unitKilled(u, this.deref(m.by)); } break; }
        case 'left': this.netLeft(m); break;
        case 'back': this.netBack(m); break;
        case 'rejoined': this._rc = null; this.toast('Reconnected', 'sub'); break;
        case 'err': if (this._rc) { this._rc = null; this.toast(`Could not rejoin: ${m.msg}`, 'bad'); } break;
        case 'swap': { const p = this.planes[m.p]; if (p && !this.owned(p)) this.reequip(p, m.s, true); break; }
      }
    } finally { this._netRx = false; }
  },
  netState(d) {
    const p = this.planes[d[0]]; if (!p || this.owned(p)) return;
    (p.nb ??= []).push({ t: this.time, d });
    if (p.nb.length > 6) p.nb.shift();
  },
  netWorld(m) {
    for (const d of m.planes) this.netState(d);
    for (const a of m.units) {
      const u = this.ground.units.find(x => x.id === a[0]); if (!u) continue;
      u.pos.set(a[1], a[2], a[3]); u.yaw = a[4]; u.hp = a[5]; u.arrived = !!a[7];
      if (!a[6] && u.alive) { u.alive = false; u.vel.set(0, 0, 0); }
      u.target = a[8] >= 0 ? this.planes[a[8]] : null;
      if (a[9] !== (u.shots || 0)) { u.shots = a[9]; if (u.target && u.alive) this.netFlak(u); } // flak fire (looks only)
    }
    this.score[0] = m.score[0]; this.score[1] = m.score[1]; this.clock = m.clock;
    if (m.own) m.own.forEach((o, i) => { this.sectorOwn[i] = o; });
    if (m.ms) this.mode.load?.(m.ms);
    if (m.state === 'live' && this.state === 'intro') { this.state = 'live'; this.toast(this.mode.intro(), 'sub'); }
    if (m.state === 'over' && this.state !== 'over') this.finish();
  },
  netFlak(u) {
    const muz = t1.copy(u.pos); muz.y += 4;
    const aim = t2.copy(u.target.pos).sub(muz).normalize();
    this.bullets.push({ pos: muz.clone(), vel: aim.multiplyScalar(900), life: 2.2, owner: u, team: u.team, dmg: 0, ghost: true, w: .6, len: 16, col: u.team === 0 ? [1.6, 2.6, 3.2] : [3.2, 1.8, .7] });
  },
  // a remote aircraft: interpolated between received states (drawn ~0.12 s in the past)
  netPlane(p, dt) {
    const B = p.nb; if (!B?.length) return;
    const rt = this.time - DELAY;
    let a = B[0], b = null;
    for (let i = 0; i < B.length - 1; i++) if (B[i].t <= rt && B[i + 1].t >= rt) { a = B[i]; b = B[i + 1]; break; }
    if (!b) a = B[B.length - 1];
    const A = a.d;
    if (b) {
      const Bd = b.d, f = THREE.MathUtils.clamp((rt - a.t) / Math.max(1e-3, b.t - a.t), 0, 1);
      p.pos.set(A[1], A[2], A[3]).lerp(t1.set(Bd[1], Bd[2], Bd[3]), f);
      p.q.copy(q1.set(A[4], A[5], A[6], A[7])).slerp(q2.set(Bd[4], Bd[5], Bd[6], Bd[7]), f);
      p.vel.set(A[8], A[9], A[10]).lerp(t2.set(Bd[8], Bd[9], Bd[10]), f);
    } else { // past the newest state: carry on along its velocity for a moment
      const ex = Math.min(.25, rt - a.t);
      p.vel.set(A[8], A[9], A[10]); p.pos.set(A[1], A[2], A[3]).addScaledVector(p.vel, Math.max(0, ex)); p.q.set(A[4], A[5], A[6], A[7]);
    }
    const L = B[B.length - 1].d, bits = L[11];
    p.speed = p.vel.length(); p.ctl.fire = !!(bits & 2); p.boosting = !!(bits & 4); p.ctl.brake = !!(bits & 8); p.radarOn = !(bits & 16); p.gearCmd = !!(bits & 32); p.landed = !!(bits & 64); p.hp = L[12];
    if (bits & 1 && !p.alive) { // respawned
      p.alive = true; p.dying = 0; p.mesh.visible = true; p.invuln = 3; p.dmgBy.clear();
      p.pos.set(L[1], L[2], L[3]); p.nb = [B[B.length - 1]];
    }
    p.mesh.position.copy(p.pos); p.mesh.quaternion.copy(p.q);
  },
  // a weapon fired on another player's game: fly a ghost copy here
  netFire(m) {
    const o = this.deref(m.o); if (!o) return;
    const target = this.deref(m.tgt), pos = V().fromArray(m.pos), vel = V().fromArray(m.vel);
    let kind = null, extra = {};
    if (m.k === 'RKT') extra = { rocket: true, life: 5, arm: .15, dmg: 0, fuse: 11, wid: o.pick?.rkt };
    else if (AGK[m.k]) { kind = o.agk?.[m.k] ?? AGK[m.k]; extra = { life: kind.life, arm: kind.arm, dmg: 0, fuse: 0 }; }
    else if (m.k === 'SAM') { kind = this.SAMK; extra = { life: kind.life, arm: .8, dmg: 0, fuse: kind.fuse }; }
    else { kind = o.wpn?.[m.k]; if (!kind) return; extra = { life: kind.life, arm: kind.arm, dmg: 0, fuse: kind.fuse }; }
    this.missiles.push({ isMissile: !extra.rocket, kind, pos, vel, owner: o, team: o.team, t: 0, target, decoy: null, lost: false, search: 1e9, slot: m.slot ?? 0, alt0: pos.y, ghost: true, rocket: false, ...extra });
    if (!o.isUnit) o.ev.push({ type: 'launch', slot: m.slot ?? 0, kind: m.k === 'RKT' ? 'RKT' : m.k === 'SR' ? 'SR' : 'MR', bay: null });
  },
  netSendFire(m, k) {
    if (!this.net || m.ghost) return;
    const o = m.owner; if (o.isUnit ? !this.isHost : !this.owned(o)) return;
    this.net.send({ t: 'fire', o: this.ref(o), k, slot: m.slot, tgt: this.ref(m.target), pos: m.pos.toArray().map(n1), vel: m.vel.toArray().map(n1) });
  },
  // a player left: their aircraft becomes a bot flown by the host (which may now be us)
  netLeft(m) {
    for (const p of this.planes) if (p.owner === m.id) { p.owner = 'host'; p.human = false; p.nb = null; p.ai.mode = 'patrol'; }
    if (this.isHost) this.toast('A player left · bots take over', 'sub');
  },
  // a player who dropped is back in their seat: hand their aircraft back, and (as host) resend the whole
  // ground picture, since dead units are normally sent only once
  netBack(m) {
    for (const p of this.planes) if (p.seatId === m.id) { p.owner = m.id; p.human = true; p.nb = null; }
    if (this.isHost) for (const u of this.ground.units) u._sentDead = false;
    const p = this.planes.find(x => x.seatId === m.id);
    this.toast(`${p?.name ?? 'A player'} is back`, 'sub');
  },
};
