// Ground war: airbases and ground units. GroundForce is the game logic (plain data: positions, hit points,
// timers; a match server can own it). GroundView draws it and never feeds anything back into the rules.
//
// Each team has an airbase at its own end of the map (runway along the spawn heading): fly low and slow
// along your own runway to repair and rearm. Ground units (flak, SAM sites, search radars, tanks, trucks)
// are deployed only when the mode asks for them (Ground strike, campaign missions).
import { wetSurface, lampStreaks } from './real.js?v=133';
import * as THREE from 'three';
import { unitModel } from './unitgeo.js?v=133';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;
const t1 = V(), t2 = V(), t3 = V();

// Airbases: team 0 spawns at -z and flies +z, team 1 the mirror. Runway along z, threshold toward the map.
export const BASES = [{ team: 0, x: 0, z: -11200, len: 1900, w: 70 }, { team: 1, x: 0, z: 11200, len: 1900, w: 70 }];
// app: the side the approach comes in from (the map side); world.js keeps hills and scenery out of it
// (wide enough for the taxiways, shelters, fuel farm and tower beside the runway)
export const PADS = BASES.map(b => ({ x: b.x, z: b.z, hx: b.w / 2 + 470, hz: b.len / 2 + 160, blend: 450, app: -Math.sign(b.z) }));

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
    this.bases = BASES; this.baseUp = [false, false];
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
    this.deployBase(team); // (already up in every match; see deployBase)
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
  // Every airbase is defended in every mode: two SAM batteries on the flanks, flak round the runway and a
  // search radar (field flak only in propeller-era matches). Deployed once per team, the same on every peer.
  deployBase(team) {
    if (this.baseUp[team]) return; this.baseUp[team] = true;
    const s = team === 0 ? -1 : 1, B = this.bases[team];
    const put = (type, x, z) => { const p = this.spot(x, z, 0, this.nid * 1.7); return p ? this.add(type, team, p, { baseDef: true, yaw: team ? Math.PI : 0 }) : null; };
    put('sam', B.x - 700, B.z + s * 200); put('sam', B.x + 720, B.z - s * 350);
    put('aaa', B.x - 260, B.z - s * 820); put('aaa', B.x + 330, B.z + s * 700); put('aaa', B.x - 320, B.z + s * 560); put('aaa', B.x + 270, B.z - s * 1080);
    put('radar', B.x - 460, B.z + s * 520);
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
      run: M(0x3a3d42, { roughness: .95 }), mark: M(0xe8e8e8, { roughness: .9 }), hangar: M(0x8a9096), glass: M(0x99c8e8, { metalness: .5, roughness: .2 }),
      runOld: M(0x5a5a54, { roughness: 1 }), shelter: M(0x7d7f76, { roughness: .95 }), berm: M(0x5f6a42, { roughness: 1 }), white: M(0xe4e6e2, { roughness: .6 }),
      hut: M(0x5d6352, { roughness: .8, metalness: .3 }), watch: M(0xd8d2c2), hesco: M(0xb59c74, { roughness: 1 }), canvas: M(0xc8b896, { roughness: .95 }),
      fence: M(0x7a7e80, { transparent: true, opacity: .45 }) };
    // per-stage paving (pal.runway / pal.apron); stages without them keep the default dark asphalt
    const pal = force.world.def?.pal ?? {};
    if (pal.runway) this.mat.run = M(pal.runway, { roughness: 1, metalness: 0 });
    this.mat.apron = pal.apron ? M(pal.apron, { roughness: 1, metalness: 0 }) : this.mat.run;
    this.wet = force.world.wx?.wet ?? 0;
    if (this.wet) for (const m of new Set([this.mat.run, this.mat.runOld, this.mat.apron, this.mat.mark])) wetSurface(m, this.wet);
    this.bases();
  }
  bases() {
    const W = this.force.world, style = W.def.base?.style ?? 'modern';
    for (const B of this.force.bases) {
      const g = new THREE.Group(), y = W.height(B.x, B.z) + .25;
      g.position.set(B.x, y, B.z);
      if (B.team === 1) g.rotation.y = Math.PI; // the apron and shelters sit on the same hand for both teams
      this.baseKit(g, B, style);
      this.root.add(g);
      const L = new THREE.Group(); L.position.copy(g.position); this.lights(L, B, y); this.root.add(L);
    }
  }
  // Runway, taxiways, apron, tower and the base's own buildings. style: modern (shelters, fuel farm, radome),
  // ww2 (grass field with blast pens, Nissen huts and a watch office) or fob (HESCO walls, clamshells, an aerostat).
  baseKit(g, B, style) {
    const M = this.mat, L = B.len / 2;
    const box = (m, w, h, d, x, y, z, ry = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.y = ry; o.receiveShadow = true; g.add(o); return o; };
    const cyl = (m, r, h, x, y, z, seg = 14) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), m); o.position.set(x, y, z); g.add(o); return o; };
    const arch = (m, r, len, x, y, z, ry = 0) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 16, 1, false, -Math.PI / 2, Math.PI), m); o.rotation.set(Math.PI / 2, 0, 0); const p = new THREE.Group(); p.add(o); p.position.set(x, y, z); p.rotation.y = ry; g.add(p); return p; };
    const run = style === 'ww2' ? M.runOld : M.run;
    box(run, B.w, .5, B.len, 0, 0, 0);
    for (let i = -L + 80; i < L - 80; i += 60) box(M.mark, 1.2, .52, 28, 0, 0, i);
    for (const e of [-1, 1]) for (let k = -3; k <= 3; k++) box(M.mark, 3, .52, 40, k * 8, 0, e * (L - 40));
    // parallel taxiway with links at both ends and the middle, and the apron
    const apron = style === 'ww2' ? run : M.apron;
    box(apron, 23, .45, B.len - 60, 120, 0, 0);
    for (const z of [-L + 40, 0, L - 40]) box(apron, 90, .44, 23, 75, 0, z);
    box(apron, 200, .45, 460, 240, 0, 0);
    // tower beside the apron, team flag
    const tw = style === 'ww2' ? 9 : 28;
    box(M.hangar, 9, tw, 9, 175, tw / 2, 290); box(M.glass, 13, 5, 13, 175, tw + 2.5, 290);
    box(M.dark, 15, .6, 15, 175, tw + 5.3, 290);
    cyl(M.dark, .25, 14, 188, 7, 300, 6); box(M.team[B.team], 6, 3.5, .2, 191, 12.5, 300);
    const add = { modern: () => this.kitModern(g, B, box, cyl, arch), ww2: () => this.kitWW2(g, B, box, cyl, arch), fob: () => this.kitFob(g, B, box, cyl, arch) };
    (add[style] ?? add.modern)();
  }
  kitModern(g, B, box, cyl, arch) {
    const M = this.mat, L = B.len / 2;
    // maintenance hangars behind the apron
    for (let k = -1; k <= 1; k++) { box(M.hangar, 70, 18, 60, 385, 9, k * 150); arch(M.hangar, 30, 60, 385, 18, k * 150, Math.PI / 2); box(M.dark, 2, 16, 52, 349, 8, k * 150); }
    // hardened aircraft shelters across the runway, each on a taxi stub off a western taxiway
    box(M.apron, 20, .45, B.len - 300, -150, 0, 0);
    for (let k = 0; k < 6; k++) {
      const z = -L + 260 + k * (B.len - 520) / 5;
      box(M.apron, 120, .44, 22, -230, 0, z);
      arch(M.shelter, 14, 34, -310, 0, z, Math.PI / 2); box(M.shelter, 3, 9, 30, -326, 4.5, z); box(M.dark, 1, 8, 22, -292.6, 4, z);
    }
    for (const z of [-L + 160, L - 160]) box(M.apron, 120, .44, 20, -95, 0, z);
    // fuel farm in its bund, radome, perimeter fence
    for (let k = 0; k < 4; k++) cyl(M.white, 11, 12, 420 + (k % 2) * 30, 6, -560 - Math.floor(k / 2) * 30);
    box(M.berm, 90, 2.4, 90, 435, 1.2, -575).material = M.berm;
    box(M.hangar, 10, 10, 10, -400, 5, 640); const dome = new THREE.Mesh(new THREE.SphereGeometry(9, 16, 10), M.white); dome.position.set(-400, 14, 640); g.add(dome);
    this.fence(g, box, 490, L + 140);
  }
  kitWW2(g, B, box, cyl, arch) {
    const M = this.mat, L = B.len / 2;
    // dispersal: U-shaped earth blast pens, Nissen huts, a sandbagged gun pit
    for (const side of [-1, 1]) for (let k = 0; k < 5; k++) {
      const x = side * 230 + (side > 0 ? 160 : 0), z = -L + 220 + k * 340;
      if (side > 0 && Math.abs(z) < 330) continue;
      box(M.berm, 26, 4, 4, x, 2, z - 13); box(M.berm, 26, 4, 4, x, 2, z + 13); box(M.berm, 4, 4, 30, x - side * 13, 2, z);
    }
    for (let k = 0; k < 8; k++) arch(M.hut, 4.5, 16, 330 + (k % 4) * 16, 0, 360 + Math.floor(k / 4) * 26);
    for (let k = -1; k <= 1; k++) { box(M.hangar, 40, 10, 34, 380, 5, k * 110); arch(M.hangar, 17, 34, 380, 10, k * 110, Math.PI / 2); }
    box(M.watch, 22, 7, 14, 200, 3.5, -340); box(M.white, 24, .6, 16, 200, 7.3, -340); // the watch office
    this.fence(g, box, 480, L + 140);
  }
  kitFob(g, B, box, cyl, arch) {
    const M = this.mat, L = B.len / 2;
    // HESCO walls round the ramp and the perimeter, clamshell hangars, guard towers and the surveillance aerostat
    for (const side of [-1, 1]) for (let z = -L - 120; z < L + 120; z += 12) box(M.hesco, 1.6, 2.2, 12, side * 480, 1.1, z);
    for (const z of [-L - 120, L + 120]) for (let x = -480; x < 480; x += 12) box(M.hesco, 12, 2.2, 1.6, x, 1.1, z);
    for (let k = -1; k <= 1; k++) { arch(M.canvas, 20, 50, 380, 0, k * 160, Math.PI / 2); for (let x = 350; x <= 410; x += 12) box(M.hesco, 12, 2.6, 1.6, x, 1.3, k * 160 + 36); }
    for (let k = 0; k < 6; k++) { const z = -L + 200 + k * 300; box(M.hesco, 2, 4, 30, -250, 2, z); box(M.hesco, 30, 4, 2, -265, 2, z - 15); box(M.hesco, 30, 4, 2, -265, 2, z + 15); }
    for (const [x, z] of [[470, L + 110], [-470, L + 110], [470, -L - 110], [-470, -L - 110], [470, 0], [-470, 0]]) { box(M.hangar, 4, 10, 4, x, 5, z); box(M.hangar, 6, 3, 6, x, 11.5, z); }
    for (let k = 0; k < 6; k++) box(M.hesco, 14, 3, 6, 420, 1.5, -420 - k * 14); // container stacks
    // aerostat on its tether (persistent surveillance balloon), 600 m up
    const blimp = new THREE.Group(), env = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), M.white); env.scale.set(7, 7, 17); blimp.add(env);
    for (let e = 0; e < 3; e++) { const f = new THREE.Mesh(new THREE.BoxGeometry(.4, 6, 7), M.white); f.position.set(Math.sin(e * 2.09) * 4, Math.cos(e * 2.09) * 4, -15); f.rotation.z = -e * 2.09; blimp.add(f); }
    const pod = new THREE.Mesh(new THREE.SphereGeometry(1.4, 10, 8), M.dark); pod.position.y = -7.5; blimp.add(pod);
    blimp.position.set(-380, 600, -L - 40); g.add(blimp);
    const teth = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, 600, 4), M.dark); teth.position.set(-380, 300, -L - 40); g.add(teth);
    (this.spin ??= []).push(blimp);
  }
  fence(g, box, hx, hz) {
    const m = this.mat.fence;
    for (const s of [-1, 1]) { box(m, .3, 2.6, 2 * hz, s * hx, 1.3, 0); box(m, 2 * hx, 2.6, .3, 0, 1.3, s * hz); }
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
    if (this.wet) g.add(lampStreaks(Object.entries(pts).flatMap(([k, l]) => l.filter(p => p[1] < 1).map(p => [p[0], .36, p[2], cols[k].color])), this.wet));
    // PAPI: 4 boxes left of the runway (the lamp nearest the runway turns white last) 300 m in from the threshold, aimed at 2.5 / 2.83 / 3.17 / 3.5 deg
    const papi = [];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 1.2), cols.w.clone());
      m.position.set(-app * (B.w / 2 + 18 + i * 9), 1, app * (L - 300)); g.add(m); papi.push(m);
    }
    (this.papis ??= []).push({ papi, z: B.z + app * (L - 300), y: y + 1, app, ang: [3.5, 3.17, 2.83, 2.5].map(a => a * Math.PI / 180) });
  }
  build(u) {
    const g = unitModel(u.type, u.team, this.mat); // unitgeo.js
    if (u.type === 'sam' || u.type === 'aaa' || u.type === 'radar') { // an earth revetment round the emplacement
      const ring = new THREE.Mesh(new THREE.TorusGeometry(u.type === 'aaa' ? 5.5 : 8, 1.6, 6, 18), this.mat.berm); ring.rotation.x = Math.PI / 2; ring.scale.z = .7; ring.position.y = .4; g.add(ring);
    }
    g.scale.setScalar(1.35); // a little over life size so they read from the air
    g.userData.turret = g.children.find(o => o.userData.turret) ?? null;
    this.root.add(g); return g;
  }
  update(dt, cam) {
    if (this.wet) for (const m of [this.mat.run, this.mat.runOld, this.mat.apron, this.mat.mark]) m.userData.uT.value = (m.userData.uT.value + dt) % 600; // rain rings
    for (const b of this.spin ?? []) { b.userData.t = (b.userData.t ?? 0) + dt; b.rotation.y = Math.sin(b.userData.t * .05) * .5; b.position.y = 600 + Math.sin(b.userData.t * .3) * 3; }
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
      const T = g.userData.turret;
      if (T && u.alive) {
        if (T.userData.spin) T.rotation.y += dt * 1.5; // search radar
        else if (u.target) { const want = Math.atan2(u.target.pos.x - u.pos.x, u.target.pos.z - u.pos.z) - u.yaw, d = Math.atan2(Math.sin(want - T.rotation.y), Math.cos(want - T.rotation.y)); T.rotation.y += Math.sign(d) * Math.min(Math.abs(d), dt * 1.2); }
      }
      if (!u.alive && !g.userData.dead) { g.userData.dead = 1; g.traverse(o => { if (o.isMesh) o.material = this.mat.wreck; }); g.rotation.z = (Math.random() - .5) * .3; g.position.y -= .6; }
    }
  }
  dispose() { this.scene.remove(this.root); }
}
