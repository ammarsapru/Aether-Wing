// Ground war: airbases and ground units. GroundForce is the game logic (plain data: positions, hit points,
// timers; a match server can own it). GroundView draws it and never feeds anything back into the rules.
//
// Each team has an airbase at its own end of the map (runway along the spawn heading): fly low and slow
// along your own runway to repair and rearm. Ground units (flak, SAM sites, search radars, tanks, trucks)
// are deployed only when the mode asks for them (Ground strike, campaign missions).
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;
const t1 = V(), t2 = V(), t3 = V();

// Airbases: team 0 spawns at -z and flies +z, team 1 the mirror. Runway along z, threshold toward the map.
export const BASES = [{ team: 0, x: 0, z: -11200, len: 1900, w: 70 }, { team: 1, x: 0, z: 11200, len: 1900, w: 70 }];
// app: the side the approach comes in from (the map side); world.js keeps hills and scenery out of it
export const PADS = BASES.map(b => ({ x: b.x, z: b.z, hx: b.w / 2 + 140, hz: b.len / 2 + 120, blend: 450, app: -Math.sign(b.z) }));

// hp, radius (m, for hits), points (Ground strike score), name
export const UNIT = {
  aaa:   { hp: 130, r: 7, pts: 4, name: 'Flak gun', range: 1900, rof: .1, dmg: 5, air: true },
  sam:   { hp: 150, r: 8, pts: 6, name: 'SAM launcher', range: 6500, rMin: 700, lock: 2.6, reload: 11, air: true },
  radar: { hp: 110, r: 9, pts: 5, name: 'Search radar' },
  tank:  { hp: 220, r: 6, pts: 3, name: 'Tank', speed: 6 },
  truck: { hp: 70, r: 5, pts: 2, name: 'Supply truck', speed: 14 },
};

export class GroundForce {
  constructor(world, era = 'jet') {
    this.era = era; // propeller-era matches field flak instead of SAM sites
    this.world = world; this.units = []; this.nid = 0; this.any = false; // any = some unit alive (refreshed each update)
    this.bases = BASES;
  }
  // a dry, open, not-too-steep spot near (x, z): spiral search, rejecting water, slopes and buildings
  spot(x, z, r = 0, seed = 1) {
    const W = this.world;
    for (let k = 0; k < 60; k++) {
      const a = k * 2.399 + seed, d = r + k * 45;
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, h = W.height(px, pz);
      if (h < 2 || W.slopeAt(px, pz) > .3) continue;
      if (W.collide(t1.set(px, h + 4, pz)) || W.obstacle(px, pz) > h + 6) continue;
      return V(px, h, pz);
    }
    return null;
  }
  add(type, team, pos, extra = {}) {
    if (type === 'sam' && this.era === 'prop') type = 'aaa';
    const U = UNIT[type];
    const u = { id: this.nid++, type, team, pos: pos.clone(), vel: V(), yaw: extra.yaw ?? (team ? Math.PI : 0), hp: U.hp, maxHp: U.hp, alive: true,
      name: U.name, kills: 0, assists: 0, isUnit: true, fireT: Math.random() * 2, lockT: 0, target: null, locked: false, path: extra.path ?? null, pi: 0, ...extra };
    this.units.push(u); return u;
  }
  // Standard deployment for a team: air defence round the airbase, and a forward line across the map
  // (flak + SAM + radar per site, tank platoons, a truck convoy shuttling between two sites).
  deploy(team, opts = {}) {
    const s = team === 0 ? -1 : 1, B = this.bases[team];
    const put = (type, x, z, r = 0, extra) => { const p = this.spot(x, z, r, this.nid * 1.7); return p ? this.add(type, team, p, extra) : null; };
    // airbase defence
    put('sam', B.x - 420, B.z - s * 300); put('aaa', B.x + 260, B.z + s * 500); put('aaa', B.x - 260, B.z - s * 700); put('radar', B.x + 500, B.z - s * 200);
    // forward line
    const fz = s * (opts.forward ?? 4200);
    for (const x of [-8000, -4000, 0, 4000, 8000]) {
      put('aaa', x + 150, fz, 0); put('tank', x - 200, fz + s * 250, 0); put('tank', x - 120, fz + s * 330, 0);
      if (x % 8000 === 0) { put('sam', x + 400, fz + s * 600, 100); put('radar', x + 600, fz + s * 900, 100); }
    }
    // convoy along the line (x -6000 → +6000), trucks spaced out
    const a = this.spot(-6000, fz + s * 900), b = this.spot(6000, fz + s * 900);
    if (a && b) for (let i = 0; i < 4; i++) {
      const p = a.clone().lerp(b, .08 * i);
      this.add('truck', team, p, { path: [a, b], pi: 1 });
    }
  }
  alive(team) { return this.units.filter(u => u.alive && (team == null || u.team === team)); }

  // logic step: movement, radar-cued air defence. b = battle (planes, missiles, bullets, damage helpers)
  update(dt, b) {
    const W = this.world;
    this.any = this.units.some(u => u.alive);
    for (const u of this.units) {
      if (!u.alive) continue;
      const U = UNIT[u.type];
      if (U.speed) this.move(u, U, dt, W);
      if (!U.air || b.state !== 'live') continue;
      // nearest enemy aircraft inside range, radar coverage boosts SAM range a little
      let best = null, bd = U.range * (u.type === 'sam' && this.units.some(r => r.alive && r.type === 'radar' && r.team === u.team && r.pos.distanceTo(u.pos) < 3000) ? 1.2 : 1);
      for (const p of b.planes) {
        if (!p.alive || p.team === u.team || p.invuln > 0) continue;
        const d = p.pos.distanceTo(u.pos);
        if (d < bd && p.pos.y > u.pos.y + 20) { bd = d; best = p; }
      }
      u.target = best;
      if (u.type === 'aaa') {
        u.fireT -= dt;
        if (best && u.fireT <= 0) {
          u.fireT = U.rof;
          // lead the target; flak is inaccurate and worse against fast, distant aircraft
          const muz = t1.copy(u.pos); muz.y += 4;
          const tof = bd / 900, aim = t2.copy(best.pos).addScaledVector(best.vel, tof).sub(muz).normalize();
          const sp = .012 + bd / U.range * .02 + best.speed / 4e4;
          aim.x += (Math.random() - .5) * sp; aim.y += (Math.random() - .5) * sp; aim.z += (Math.random() - .5) * sp;
          b.bullets.push({ pos: muz.clone(), vel: aim.normalize().multiplyScalar(900), life: 2.2, owner: u, team: u.team, dmg: U.dmg, w: .6, len: 16, col: u.team === 0 ? [1.6, 2.6, 3.2] : [3.2, 1.8, .7] });
          u.shots = (u.shots || 0) + 1; u.burst = (u.burst || 0) + 1; if (u.burst > 14) { u.burst = 0; u.fireT = 1.4; }
        }
      } else if (u.type === 'sam') {
        u.fireT -= dt;
        const ok = best && bd > U.rMin;
        u.lockT = ok ? u.lockT + dt : Math.max(0, u.lockT - dt * 2);
        u.locked = ok && u.lockT >= U.lock;
        if (u.locked && u.fireT <= 0) { u.fireT = U.reload; u.lockT = 0; b.launchSAM(u, best); }
      }
    }
  }
  move(u, U, dt, W) {
    if (!u.path) { // tanks: a slow back-and-forth patrol round where they were placed
      u.home ??= u.pos.clone(); u.ph = (u.ph ?? Math.random() * 6) + dt * .05;
      const gx = u.home.x + Math.cos(u.ph) * 60, gz = u.home.z + Math.sin(u.ph * .7) * 40;
      const dx = gx - u.pos.x, dz = gz - u.pos.z, d = Math.hypot(dx, dz);
      if (d > 2) { u.vel.set(dx / d * U.speed, 0, dz / d * U.speed); u.yaw = Math.atan2(dx, dz); } else u.vel.set(0, 0, 0);
    } else { // trucks: drive the path end to end and back (a one-way convoy stops at the end)
      if (u.arrived) { u.vel.set(0, 0, 0); return; }
      const g = u.path[u.pi], dx = g.x - u.pos.x, dz = g.z - u.pos.z, d = Math.hypot(dx, dz);
      if (d < 20) { if (u.once && u.pi === u.path.length - 1) { u.arrived = true; return; } u.pi = (u.pi + 1) % u.path.length; }
      const sp = U.speed * (u.speedK ?? 1);
      u.vel.set(dx / Math.max(d, 1) * sp, 0, dz / Math.max(d, 1) * sp); u.yaw = Math.atan2(dx, dz);
    }
    const nx = u.pos.x + u.vel.x * dt, nz = u.pos.z + u.vel.z * dt, h = W.height(nx, nz);
    if (u.convoy) { u.pos.x = nx; u.pos.z = nz; u.pos.y = Math.max(0, h); } // the road goes through
    else if (h > 1 && W.slopeAt(nx, nz) < .45) { u.pos.x = nx; u.pos.z = nz; u.pos.y = h; } else u.vel.set(0, 0, 0);
  }

  // Segment a→b against units (bullets, rockets): first hit, or null.
  hitTest(a, b, team, pad = 0) {
    const ab = t1.copy(b).sub(a), l2 = ab.lengthSq() || 1;
    for (const u of this.units) {
      if (!u.alive || u.team === team) continue;
      const c = t2.copy(u.pos); c.y += 2;
      if (Math.abs(c.x - b.x) > 400 || Math.abs(c.z - b.z) > 400) continue;
      const f = clamp(t3.copy(c).sub(a).dot(ab) / l2, 0, 1);
      const q = t3.copy(a).addScaledVector(ab, f);
      const r = UNIT[u.type].r + pad;
      if (q.distanceToSquared(c) < r * r) return u;
    }
    return null;
  }
  // Blast damage with fall-off. Returns the units destroyed (the battle credits the kills).
  blast(pos, radius, dmg, team) {
    const out = [];
    for (const [u, d] of this.blastHits(pos, radius, dmg, team)) if (this.hurt(u, d)) out.push(u);
    return out;
  }
  // the damage a blast would deal, without applying it (online: sent to the host, who owns the units)
  blastHits(pos, radius, dmg, team) {
    const out = [];
    for (const u of this.units) {
      if (!u.alive || u.team === team) continue;
      const d = u.pos.distanceTo(pos) - UNIT[u.type].r;
      if (d <= radius) out.push([u, dmg * (1 - .7 * clamp(d / radius, 0, 1))]);
    }
    return out;
  }
  hurt(u, dmg) { if (!u.alive) return false; u.hp -= dmg; if (u.hp <= 0) { u.hp = 0; u.alive = false; u.vel.set(0, 0, 0); return true; } return false; }
  // Best enemy unit for a guided weapon: inside the cone round dir, inside range, nearest to the boresight.
  pick(team, pos, dir, coneDeg, range, skip) {
    let best = null, bs = Infinity; const cc = Math.cos(coneDeg * Math.PI / 180);
    for (const u of this.units) {
      if (!u.alive || u.team === team || skip?.has(u)) continue;
      const to = t1.copy(u.pos).sub(pos), d = to.length();
      if (d > range) continue;
      const c = to.dot(dir) / Math.max(d, 1);
      if (c < cc) continue;
      const sc = (1 - c) * 4000 + d * .1;
      if (sc < bs) { bs = sc; best = u; }
    }
    return best;
  }
  // On your own runway, low and slow? (airbase repair and rearm)
  onRunway(p) {
    const B = this.bases[p.team];
    if (Math.abs(p.pos.x - B.x) > B.w / 2 + 40 || Math.abs(p.pos.z - B.z) > B.len / 2) return false;
    return p.pos.y - this.world.height(p.pos.x, p.pos.z) < 45 && p.speed < Math.max(115, p.stats.speed * .45);
  }
}

// ---------- render side ----------
const TEAMC = [0x3d7fc4, 0xc4453d];
export class GroundView {
  constructor(scene, force) {
    this.scene = scene; this.force = force; this.objs = new Map();
    this.root = new THREE.Group(); scene.add(this.root);
    const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: .8, metalness: .1, ...o });
    this.mat = { body: [M(0x5d6b52), M(0x6b5a4c)], team: TEAMC.map(c => M(c)), dark: M(0x262a2e), wreck: M(0x1c1c1c, { roughness: 1 }),
      run: M(0x3a3d42, { roughness: .95 }), mark: M(0xe8e8e8, { roughness: .9 }), hangar: M(0x8a9096), glass: M(0x99c8e8, { metalness: .5, roughness: .2 }) };
    this.bases();
  }
  bases() {
    const W = this.force.world;
    for (const B of this.force.bases) {
      const g = new THREE.Group(), y = W.height(B.x, B.z) + .25;
      g.position.set(B.x, y, B.z);
      const run = new THREE.Mesh(new THREE.BoxGeometry(B.w, .5, B.len), this.mat.run); run.receiveShadow = true; g.add(run);
      for (let i = -B.len / 2 + 80; i < B.len / 2 - 80; i += 60) { const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, .52, 28), this.mat.mark); m.position.z = i; g.add(m); }
      for (const e of [-1, 1]) for (let k = -3; k <= 3; k++) { const m = new THREE.Mesh(new THREE.BoxGeometry(3, .52, 40), this.mat.mark); m.position.set(k * 8, 0, e * (B.len / 2 - 40)); g.add(m); }
      // apron, hangars and a tower beside the runway
      const ap = new THREE.Mesh(new THREE.BoxGeometry(160, .45, 420), this.mat.run); ap.position.set(B.w / 2 + 110, 0, 0); g.add(ap);
      for (let k = 0; k < 3; k++) {
        const h = new THREE.Mesh(new THREE.CylinderGeometry(18, 18, 50, 12, 1, false, 0, Math.PI), this.mat.hangar);
        h.rotation.set(0, 0, Math.PI / 2); h.rotation.order = 'ZXY'; h.rotation.x = Math.PI / 2;
        h.position.set(B.w / 2 + 170, 0, -140 + k * 140); g.add(h);
      }
      const tw = new THREE.Mesh(new THREE.BoxGeometry(8, 26, 8), this.mat.hangar); tw.position.set(B.w / 2 + 60, 13, 230); g.add(tw);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(12, 5, 12), this.mat.glass); cab.position.set(B.w / 2 + 60, 28, 230); g.add(cab);
      const fl = new THREE.Mesh(new THREE.BoxGeometry(6, 3.5, .2), this.mat.team[B.team]); fl.position.set(B.w / 2 + 60, 34, 230); g.add(fl);
      this.lights(g, B, y);
      this.root.add(g);
    }
  }
  // Runway lighting: white edge lights, green threshold bar on the approach end, red end bar, an approach
  // light line with crossbars 900 m out over the corridor (on poles where the ground falls away), and a
  // PAPI beside the touchdown zone whose four lamps turn red/white with the camera's glide angle (update).
  lights(g, B, y) {
    const W = this.force.world, app = -Math.sign(B.z) || 1, L = B.len / 2;
    const lamp = new THREE.SphereGeometry(.55, 6, 4), pole = new THREE.CylinderGeometry(.12, .12, 1, 5);
    const cols = { w: new THREE.MeshBasicMaterial({ color: 0xfff2cc }), g: new THREE.MeshBasicMaterial({ color: 0x40ff80 }), r: new THREE.MeshBasicMaterial({ color: 0xff4040 }), a: new THREE.MeshBasicMaterial({ color: 0xffe08a }) };
    const pts = { w: [], g: [], r: [], a: [] }, poles = [];
    for (let z = -L; z <= L + .1; z += 60) for (const sx of [1, -1]) pts.w.push([sx * (B.w / 2 + 3), .6, z]);
    for (let x = -B.w / 2; x <= B.w / 2 + .1; x += 5) { pts.g.push([x, .6, app * (L + 2)]); pts.r.push([x, .6, -app * (L + 2)]); }
    for (let d = 60; d <= 900; d += 30) {
      const bar = d === 300 || d === 600 ? 9 : 1;
      for (let k = -bar + 1; k < bar; k += 2) {
        const x = k * 2.2, z = app * (L + d), gh = W.height(B.x + x, B.z + z) - y, ly = Math.max(.6, gh + .6);
        if (ly - gh > 14) continue; // (no lamps on towers where the ground drops away)
        pts.a.push([x, ly, z]);
        if (ly - gh > 1.2) poles.push([x, (ly + gh) / 2, z, ly - gh]);
      }
    }
    for (const k in pts) {
      if (!pts[k].length) continue;
      const m = new THREE.InstancedMesh(lamp, cols[k], pts[k].length), M4 = new THREE.Matrix4();
      pts[k].forEach((p, i) => m.setMatrixAt(i, M4.makeTranslation(p[0], p[1], p[2])));
      g.add(m);
    }
    if (poles.length) {
      const m = new THREE.InstancedMesh(pole, this.mat.dark, poles.length), M4 = new THREE.Matrix4(), S = new THREE.Matrix4();
      poles.forEach((p, i) => m.setMatrixAt(i, M4.makeTranslation(p[0], p[1], p[2]).multiply(S.makeScale(1, p[3], 1))));
      g.add(m);
    }
    // PAPI: 4 boxes left of the runway (the lamp nearest the runway turns white last) 300 m in from the threshold, aimed at 2.5 / 2.83 / 3.17 / 3.5 deg
    const papi = [];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 1.2), cols.w.clone());
      m.position.set(-app * (B.w / 2 + 18 + i * 9), 1, app * (L - 300)); g.add(m); papi.push(m);
    }
    (this.papis ??= []).push({ papi, z: B.z + app * (L - 300), y: y + 1, app, ang: [3.5, 3.17, 2.83, 2.5].map(a => a * Math.PI / 180) });
  }
  build(u) {
    const g = new THREE.Group(), M = this.mat, body = M.body[u.team], tm = M.team[u.team];
    const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
    const cylr = (r, h, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
    if (u.type === 'tank') { box(3.6, 1.2, 6.5, body, 0, .9); box(3.9, .9, 6.8, M.dark, 0, .45); cylr(1.4, .9, body, 0, 1.9, -.3); const gun = box(.25, .25, 4.5, body, 0, 2, 2.4); gun.userData.gun = 1; box(1, .15, 1, tm, 0, 2.4, -.6); }
    else if (u.type === 'truck') { box(2.4, 1.8, 2.2, body, 0, 1.4, 2.4); box(2.5, 2.2, 4.6, tm, 0, 1.8, -1); box(2.6, .8, 7.4, M.dark, 0, .5, .3); }
    else if (u.type === 'aaa') { box(4, .7, 4, M.dark, 0, .35); cylr(1.2, 1.4, body, 0, 1.4); const b1 = box(.18, .18, 3.6, M.dark, .35, 2.4, 1.6); const b2 = box(.18, .18, 3.6, M.dark, -.35, 2.4, 1.6); b1.rotation.x = b2.rotation.x = -.5; box(.8, .2, .8, tm, 0, 2.2, -.6); }
    else if (u.type === 'sam') { box(3, 1.2, 6, body, 0, .8); const r = new THREE.Group(); r.position.set(0, 1.8, -1); r.rotation.x = -.55; g.add(r);
      for (const x of [-.7, .7]) for (const y of [0, .7]) { const t = new THREE.Mesh(new THREE.CylinderGeometry(.3, .3, 5.4, 8), M.hangar); t.rotation.x = Math.PI / 2; t.position.set(x, y, 2.4); r.add(t); }
      box(1.2, .2, 1.2, tm, 0, 1.5, -2.6); }
    else if (u.type === 'radar') { box(3, 2, 3, body, 0, 1); cylr(.25, 4, M.dark, 0, 4); const d = box(6, 2.4, .3, M.hangar, 0, 6.6); d.userData.spin = 1; box(1, .2, 1, tm, 0, 2.1, 0); }
    g.scale.setScalar(1.6); // readable from the air
    this.root.add(g); return g;
  }
  update(dt, cam) {
    for (const P of this.papis ?? []) { // red below each lamp's angle, white above: 2 white + 2 red = on the path
      const d = (cam.position.z - P.z) * P.app, el = Math.atan2(cam.position.y - P.y, Math.max(d, 1));
      P.papi.forEach((m, i) => m.material.color.setHex(d > 0 && el > P.ang[i] ? 0xfff2cc : 0xff3030));
    }
    for (const u of this.force.units) {
      let g = this.objs.get(u);
      const near = cam.position.distanceToSquared(u.pos) < 9000 * 9000;
      if (!g) { if (!near) continue; g = this.build(u); this.objs.set(u, g); }
      g.visible = near;
      if (!near) continue;
      g.position.copy(u.pos); g.rotation.y = u.yaw;
      if (u.type === 'radar' && u.alive) g.children.forEach(o => { if (o.userData.spin) o.rotation.y += dt * 1.5; });
      if (!u.alive && !g.userData.dead) { g.userData.dead = 1; g.traverse(o => { if (o.isMesh) o.material = this.mat.wreck; }); g.rotation.z = (Math.random() - .5) * .3; g.position.y -= .6; }
      if (u.alive && u.target && u.type === 'aaa') g.rotation.y = Math.atan2(u.target.pos.x - u.pos.x, u.target.pos.z - u.pos.z);
    }
  }
  dispose() { this.scene.remove(this.root); }
}
