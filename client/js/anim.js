// Moving airframe parts ("rig"): variable nozzle petals / 2-D flaps, stabilators, canards, flaperons,
// rudders, speedbrakes, weapon-bay doors and the missiles on their rails. All of an aircraft's moving
// parts are merged into ONE extra mesh (+ its own ink hull in the anime style). Every vertex carries up
// to two hinge rotations (hinge point, unit axis, part index); a per-plane vec4[5] uniform holds the
// part angles, so animating a plane is writing ~20 floats: no geometry rebuilds, no bones. A zero axis
// means "collapse toward the hinge point" (used to hide a fired missile on its rail).
//
// Animation state is derived only from plain per-plane data (p.ctl, p.boosting, p.ord, p.alive and the
// p.ev event queue the game logic fills), so a remote (networked) plane animates the same way.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { taper, both, box, cyl, missileGeo } from './geo.js?v=134';
import { inkMaterial } from './materials.js?v=134';
import { BAY_T } from './data.js?v=134';

export const RIG = { OPEN: 0, VEC: 1, STAB_L: 2, STAB_R: 3, RUD_L: 4, RUD_R: 5, CANARD: 6, AIL_L: 7, AIL_R: 8, BRAKE: 9, BAY: 10, MSL: 11, EJ: 19, SDOOR: 27, SWEEP: 29, GEAR: 30, GEARC: 31 };
// MSL..MSL+7: per-slot missile collapse (hidden = 1); EJ..EJ+7: per-slot bay ejector / trapeze travel;
// SDOOR, SDOOR+1: F-22 side-bay doors (+x / -x side); SWEEP: F-14 variable-sweep wings (both sides);
// GEAR: landing-gear fold angle (0 = down and locked), GEARC: legs pulled into their wells (0..1)
const NV = 8; // vec4 slots = 32 parts
const D = Math.PI / 180;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

const RIG_GLSL = `attribute vec4 aRigA; attribute vec3 aAxA; attribute vec4 aRigB; attribute vec3 aAxB; uniform vec4 uRig[${NV}];
float rigAng(float k){ int i = int(k + 0.5); if (k < -0.5) return 0.0; vec4 v = uRig[i / 4]; int j = i - (i / 4) * 4; return j == 0 ? v.x : j == 1 ? v.y : j == 2 ? v.z : v.w; }
vec3 rigRot(vec3 p, vec3 h, vec3 ax, float a){
  if (a == 0.0) return p;
  if (dot(ax, ax) < 0.5) return mix(p, h, clamp(a, 0.0, 1.0));
  vec3 q = p - h; float c = cos(a), s = sin(a);
  return h + q * c + cross(ax, q) * s + ax * dot(ax, q) * (1.0 - c);
}
vec3 rigP(vec3 p){ p = rigRot(p, aRigA.xyz, aAxA, rigAng(aRigA.w)); return rigRot(p, aRigB.xyz, aAxB, rigAng(aRigB.w)); }
vec3 rigN(vec3 n){
  if (dot(aAxA, aAxA) > 0.5) n = rigRot(n, vec3(0.0), aAxA, rigAng(aRigA.w));
  if (dot(aAxB, aAxB) > 0.5) n = rigRot(n, vec3(0.0), aAxB, rigAng(aRigB.w));
  return n;
}
`;
// (all parts start at rest: a bare Vector4() has w = 1, which used to swing parts 3, 7, 11, ... out of place,
// e.g. the right stabilator tilted 57 deg in the hangar and the first missile on its rail hidden)
const newRigU = () => ({ value: Array.from({ length: NV }, () => new THREE.Vector4(0, 0, 0, 0)) });

// The rig is drawn with the aircraft's own skin material (toon patch, panel lines) plus vertex colours
// that tint each piece to its intended material (metal petals, chrome seeker heads, ...).
function makeRigMat(skin) {
  const m = skin.clone();
  m.vertexColors = true; m.name = 'rig';
  const u = newRigU();
  m.userData = { ...skin.userData, rigU: u, rig: true };
  m.onBeforeCompile = sh => {
    skin.onBeforeCompile(sh);
    sh.uniforms.uRig = u;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + RIG_GLSL)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = rigN(objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = rigP(transformed);');
  };
  m.customProgramCacheKey = () => 'rig1';
  return m;
}
function rigInkMat(color, u) {
  const m = inkMaterial(color);
  m.uniforms.uRig = u;
  m.vertexShader = RIG_GLSL + m.vertexShader.replace('void main(){', 'void main(){ vec3 rP = rigP(position); vec3 rN = rigN(normal);')
    .replace('vec4(position, 1.0)', 'vec4(rP, 1.0)').replace('normalMatrix * normal', 'normalMatrix * rN');
  m.name = 'inkRig';
  return m;
}

function indexed(g) { if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); return g; }
const KEEP = new Set(['position', 'normal', 'color', 'aRigA', 'aAxA', 'aRigB', 'aAxB']);

// Collects moving pieces for one part group. A/B: [part, hinge point, axis | null] (null axis = collapse).
export class RigBuilder {
  constructor(mats) { this.mats = mats; this.pieces = []; }
  add(mat, geos, A = null, B = null) { for (const g of [geos].flat()) this.pieces.push({ mat, g, A, B }); return this; }
  build() {
    if (!this.pieces.length) return null;
    const sk = this.mats.skin.color;
    const list = this.pieces.map(({ mat, g, A, B }) => {
      indexed(g);
      if (!g.attributes.normal) g.computeVertexNormals();
      for (const k of Object.keys(g.attributes)) if (!KEEP.has(k)) g.deleteAttribute(k);
      const n = g.attributes.position.count, tc = (this.mats[mat] ?? this.mats.skin).color;
      const col = new Float32Array(n * 3), ra = new Float32Array(n * 4), xa = new Float32Array(n * 3), rb = new Float32Array(n * 4), xb = new Float32Array(n * 3);
      // skin pieces stay exactly white (a ratio clamped at .02 tinted the stabs of dark-painted jets)
      const cr = mat === 'skin' ? [1, 1, 1] : [tc.r / Math.max(sk.r, 1e-4), tc.g / Math.max(sk.g, 1e-4), tc.b / Math.max(sk.b, 1e-4)];
      const fill = (r, x, H) => {
        for (let i = 0; i < n; i++) {
          if (!H) { r[i * 4 + 3] = -1; continue; }
          r[i * 4] = H[1].x; r[i * 4 + 1] = H[1].y; r[i * 4 + 2] = H[1].z; r[i * 4 + 3] = H[0];
          if (H[2]) { x[i * 3] = H[2].x; x[i * 3 + 1] = H[2].y; x[i * 3 + 2] = H[2].z; }
        }
      };
      for (let i = 0; i < n; i++) col.set(cr, i * 3);
      fill(ra, xa, A); fill(rb, xb, B);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('aRigA', new THREE.BufferAttribute(ra, 4)); g.setAttribute('aAxA', new THREE.BufferAttribute(xa, 3));
      g.setAttribute('aRigB', new THREE.BufferAttribute(rb, 4)); g.setAttribute('aAxB', new THREE.BufferAttribute(xb, 3));
      return g;
    });
    const mat = this.mats.rig ??= makeRigMat(this.mats.skin);
    const mesh = new THREE.Mesh(mergeGeometries(list), mat);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.rig = true; mesh.name = 'rig';
    return mesh;
  }
}

// battleModel: merge every group's rig into one prototype geometry + a welded copy for the ink hull.
export function rigProto(geos) {
  const geo = mergeGeometries(geos);
  geo.computeBoundingSphere(); geo.boundingSphere.radius += 1;
  const src = new THREE.BufferGeometry();
  for (const k of ['position', 'aRigA', 'aAxA', 'aRigB', 'aAxB']) src.setAttribute(k, geo.attributes[k]);
  src.setIndex(geo.index);
  const ink = mergeVertices(src, 1e-3); ink.computeVertexNormals(); ink.boundingSphere = geo.boundingSphere;
  return { geo, ink };
}
// Per plane: own materials (so each plane has its own angle uniform), shared geometry and program.
export function rigInstance(proto, skin, inkColor) {
  const mat = makeRigMat(skin), u = mat.userData.rigU;
  const mesh = new THREE.Mesh(proto.geo, mat); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.rig = true;
  const ink = new THREE.Mesh(proto.ink, rigInkMat(inkColor, u)); ink.userData.ink = true;
  return { mesh, ink, u: u.value, st: { open: 0, ov: 0, vec: 0, stabL: 0, stabR: 0, rudL: 0, rudR: 0, can: 0, ailL: 0, ailR: 0, brake: 0, bay: 0, sw: 0, sd: [0, 0], sl: new Float32Array(8).fill(-1) } };
}

// ---------- model-side helpers (called from buildJet) ----------
// Per-jet animation constants: thrust-vectoring limit (deg) and speedbrake kind.
const VEC = { wraith: 15, borei: 5, f35: 5, j35: 5, su57: 12, su30: 15, su35: 15 };
const TOE = new Set(['wraith', 'f35', 'j35', 'j20', 'su57']); // no dorsal brake: rudders toe in as the speedbrake

// Round convergent/divergent nozzle: a ring of overlapping petals hinged at the shroud lip. Built closed
// (mil power); OPEN rotates every petal outward about its own tangent, VEC swings the ring in pitch.
export function rigPetals(R, e, len, tn, vecOn) {
  const n = 14 + tn * 4, r = e.r;
  const zh = e.z - len * .45, rh = r * .93, Lp = len * .62, rc = r * (tn >= 1 ? .8 : .76);
  const beta = Math.asin((rh - rc) / Lp), betaOpen = Math.asin((rh - r * 1.02) / Lp);
  const wh = 2 * Math.PI * rh / n * 1.12, wt = 2 * Math.PI * r * 1.0 / n * 1.1;
  const H = V3(e.x, e.y, zh);
  for (let i = 0; i < n; i++) {
    const th = i / n * Math.PI * 2, inner = i % 2 ? -.016 : 0;
    const p = box(1, .035, Lp); p.translate(0, 0, -Lp / 2);
    const pa = p.attributes.position;
    for (let k = 0; k < pa.count; k++) pa.setX(k, pa.getX(k) * (wh + (wt - wh) * (-pa.getZ(k) / Lp)));
    p.rotateX(-beta); p.translate(0, rh + inner, 0); p.rotateZ(th); p.translate(e.x, e.y, zh);
    const rad = V3(-Math.sin(th), Math.cos(th), 0), hinge = V3(e.x, e.y, zh).addScaledVector(rad, rh + inner);
    const tan = rad.clone().cross(V3(0, 0, 1)).normalize();
    p.computeVertexNormals();
    R.add(i % 2 ? 'chrome' : 'metal', p, [RIG.OPEN, hinge, tan], vecOn ? [RIG.VEC, H, V3(1, 0, 0)] : null);
  }
  return beta - betaOpen;
}

// Control surfaces from the JET_CFG planform data.
export function rigStabs(R, H) {
  const g = both(taper({ s0: H.s0, s1: H.s1, le0: H.le0, le1: H.le1, c0: H.c0, c1: H.c1, t0: .05, t1: .04, y: H.y, dihedral: H.anh || 0, n: 2 }));
  const zp = H.le0 - H.c0 * .4, t = Math.tan(H.anh || 0);
  R.add('skin', g[0], [RIG.STAB_L, V3(H.s0, H.y, zp), V3(1, t, 0).normalize()]);
  R.add('skin', g[1], [RIG.STAB_R, V3(-H.s0, H.y, zp), V3(1, -t, 0).normalize()]);
}
export function rigCanards(R, K, trim) {
  const zp = K.le0 - K.c0 * .45, t = Math.tan(K.dih || 0);
  const add = (mat, geo) => { R.add(mat, geo[0], [RIG.CANARD, V3(K.s0, K.y, zp), V3(1, t, 0).normalize()]); R.add(mat, geo[1], [RIG.CANARD, V3(-K.s0, K.y, zp), V3(1, -t, 0).normalize()]); };
  add('skin', both(taper({ s0: K.s0, s1: K.s1, le0: K.le0, le1: K.le1, c0: K.c0, c1: K.c1, t0: .045, t1: .035, y: K.y, dihedral: K.dih || 0, n: 2 })));
  if (trim) add('trim', both(taper({ s0: K.s1 - .3, s1: K.s1 + .01, le0: K.le1 + .005, le1: K.le1 + .005, c0: K.c1 + .01, c1: K.c1 + .01, t0: .055, t1: .045, y: K.y, n: 1 })));
}
// Trailing-edge flaperon strip (spanwise hinge along its leading edge).
export function rigFlaperons(R, spec, sweep = null) {
  const g = both(taper(spec));
  const a = V3(spec.s0, spec.y, spec.le0), b = V3(spec.s1, spec.y + (spec.s1 - spec.s0) * Math.tan(spec.dihedral || 0), spec.le1), ax = b.clone().sub(a).normalize();
  R.add('metal', g[0], [RIG.AIL_L, a, ax], sweep?.[0]);
  R.add('metal', g[1], [RIG.AIL_R, V3(-a.x, a.y, a.z), V3(ax.x, -ax.y, -ax.z)], sweep?.[1]);
}
// Variable-sweep outer wing panels: each side pivots about a vertical axis at the glove (the hinge pair
// returned here is also given to the flaperons as their second rotation, so they sweep with the wing).
export function rigSweep(W, pivot) {
  return [[RIG.SWEEP, V3(pivot[0], W.y, pivot[1]), V3(0, 1, 0)], [RIG.SWEEP, V3(-pivot[0], W.y, pivot[1]), V3(0, -1, 0)]];
}
// Rudder: a slim overlay on the aft 28% of the fin's lower 60% (keeps clear of the fin markings).
export function rigRudder(R, tl) {
  const le = s => tl.le0 + (tl.le1 - tl.le0) * s / tl.s1, cc = s => tl.c0 + (tl.c1 - tl.c0) * s / tl.s1;
  const sa = tl.s1 * .06, sb = tl.s1 * .58, hl = s => le(s) - cc(s) * .72, rc = s => cc(s) * .28 + .02;
  const g = taper({ s0: sa, s1: sb, le0: hl(sa), le1: hl(sb), c0: rc(sa), c1: rc(sb), t0: .16, t1: .16, n: 1 });
  const M = new THREE.Matrix4().makeTranslation(tl.x, tl.y, 0).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2 + tl.cant));
  g.applyMatrix4(M);
  const h = V3(sa, 0, hl(sa)).applyMatrix4(M), ax = V3(sb - sa, 0, hl(sb) - hl(sa)).transformDirection(M);
  R.add('skin', g, [tl.x >= 0 ? RIG.RUD_L : RIG.RUD_R, h, ax]);
}
// Speedbrakes (panels hidden inside the skin until they open) and weapon-bay doors.
export function rigBrakes(R, id, C, top, bot) {
  if (id === 'lance') { // F-16: split clamshells at the aft end of the strakes
    for (const sx of [1, -1]) for (const sy of [1, -1]) {
      const p = box(.3, .025, 1.0); p.translate(0, 0, -.5); const h = V3(sx * .87, -.03 + sy * .045, -4.75); p.translate(h.x, h.y, h.z);
      R.add('metal', p, [RIG.BRAKE, h, V3(sy, 0, 0)]);
    }
    return 55 * D;
  }
  const DORSAL = { borei: [3.55, 2.05, .6], su30: [1.9, .4, .6], f15: [.7, -1.7, .9], typhoon: [1.5, -.2, .8], mig29: [-4.6, -5.6, .55], f14: [-7.0, -8.2, .75], f18: [-3.9, -5.2, .7] };
  if (DORSAL[id]) { // Su-27, F-15, Typhoon, MiG-29: dorsal panel behind the canopy (MiG: between the fins)
    const [z0, z1, bw] = DORSAL[id], y0 = top(z0) - .05, y1 = top(z1) - .05, L = z0 - z1;
    const p = box(bw, .03, L); p.translate(0, 0, -L / 2); p.rotateX(Math.atan2(y1 - y0, L)); p.translate(0, y0, z0);
    R.add('skin', p, [RIG.BRAKE, V3(0, y0, z0), V3(1, 0, 0)]);
    return 48 * D;
  }
  const SIDE = { thunder: [-4.3, -5.1, -.12], gripen: [-5.3, -6.0, .62], j10: [-5.6, -6.6, .05] };
  if (SIDE[id]) { // JF-17, Gripen: side panels on the rear fuselage
    const [z0, z1, py] = SIDE[id], wAt = z => { const a = C.fus.find((s, i) => C.fus[i + 1] && z <= s.z && z >= C.fus[i + 1].z), b = C.fus[C.fus.indexOf(a) + 1]; return a.w + (b.w - a.w) * (a.z - z) / (a.z - b.z); };
    for (const sx of [1, -1]) {
      const x0 = wAt(z0) - .06, x1 = wAt(z1) - .06, L = z0 - z1;
      const p = box(.025, .42, L); p.translate(0, 0, -L / 2); p.rotateY(sx * Math.atan2(x0 - x1, L)); p.translate(sx * x0, py, z0);
      R.add('metal', p, [RIG.BRAKE, V3(sx * x0, py, z0), V3(0, -sx, 0)]);
    }
    return 45 * D;
  }
  if (SPLIT.has(id)) return 60 * D; // A-10, Su-25: split wingtip surfaces (built with the wings, rigSplitBrake)
  const VP = VENTRAL[id];
  if (VP && C.fus?.length > 2) { // a pair of belly (or spine) panels, clear of the centreline store; hinged at the front edge
    const [fz, mode = 'bot', of = .8] = VP, zN = C.fus[0].z, zT = C.fus[C.fus.length - 1].z, Lf = zN - zT;
    const L = Math.max(.7, Math.min(1.5, Lf * .085)) * (mode === 'top' ? 1.35 : 1), z0 = zN - Lf * fz, z1 = z0 - L;
    const wAt = z => { const i = Math.max(0, C.fus.findIndex((s, k) => C.fus[k + 1] && z <= s.z && z >= C.fus[k + 1].z)), a = C.fus[i], b = C.fus[i + 1] ?? a; return a.w + (b.w - a.w) * (a.z - z) / ((a.z - b.z) || 1); };
    // closed, a panel must lie wholly inside the (roughly elliptical) fuselage section: its outer edge sits at 80%
    // of the half-width and its height is where the skin is at that edge, a little inside
    const up = mode === 'top', w = Math.min(wAt(z0), wAt(z1)), wide = mode === 'wide';
    let outer = w * of, inner = up ? w * .1 : Math.max(.3, outer - .5);
    if (outer - inner < .22) inner = Math.max(w * .15, outer - .3);
    if (wide) { inner = w + .05; outer = inner + .5; }
    const pw = outer - inner, xc = (outer + inner) / 2, ry = wide ? .55 : Math.sqrt(1 - of * of);
    const yAt = z => { const t = top(z), bt = bot(z), m = (t + bt) / 2, hh = (t - bt) / 2; return up ? m + hh * ry - .04 : m - hh * ry + .04; };
    const y0 = yAt(z0), y1 = yAt(z1);
    for (const sx of [1, -1]) {
      const p = box(pw, .03, L); p.translate(0, 0, -L / 2); p.rotateX(Math.atan2(y1 - y0, L)); p.translate(sx * xc, y0, z0);
      R.add('brakeIn', p, [RIG.BRAKE, V3(sx * xc, y0, z0), V3(up ? 1 : -1, 0, 0)]);
    }
    return 50 * D;
  }
  return TOE.has(id) ? 22 * D : 0;
}
// jets whose real airbrakes are fuselage panels: [distance from the nose as a fraction of the fuselage, 'bot' | 'top' | 'wide']
// ('wide' sits under the wing roots, as on the F-4; 'top' on the spine, as on the Tejas and Tornado), and optionally
// how far out the panel's edge reaches as a fraction of the fuselage half-width (default .8)
const VENTRAL = { mig21: [.36], mig21b: [.36], mf1: [.5], f4e: [.52, 'wide'], mig23: [.8], mig27: [.8], mig25: [.62], su7: [.8], f104: [.78],
  hunter: [.72], f86: [.74], mig15: [.74], mig17: [.74], harrier: [.62], f5e: [.42], jaguar: [.46], j8: [.75], f100: [.5], mystere: [.6],
  draken: [.78], lightning: [.72], tornado: [.8, 'top'], mirage3: [.5], mirage5: [.5], m2k: [.5], tejas: [.78, 'top', .75], ja37: [.66, 'bot', .6], meteor: [.55, 'bot', .55] };
const SPLIT = new Set(['a10', 'su25']);
// Split wingtip airbrakes (A-10 decelerons, Su-25 tip pods): upper and lower halves open apart about their front edge.
export function rigSplitBrake(R, W, wy) {
  const sa = W.s1 * .72, sb = W.s1 * .95, fr = s => W.le0 + (W.le1 - W.le0) * (s - W.s0) / (W.s1 - W.s0), ch = s => W.c0 + (W.c1 - W.c0) * (s - W.s0) / (W.s1 - W.s0);
  const hz = s => fr(s) - ch(s) * .7, cc = s => ch(s) * .28, dih = Math.atan2(wy(sb) - wy(sa), sb - sa);
  for (const half of [1, -1]) {
    const g = both(taper({ s0: sa, s1: sb, le0: hz(sa), le1: hz(sb), c0: cc(sa), c1: cc(sb), t0: .012, t1: .012, y: wy(sa) + half * .008, dihedral: dih, n: 1 }));
    const a = V3(sa, wy(sa) + half * .008, hz(sa)), b = V3(sb, wy(sb) + half * .008, hz(sb)), ax = b.clone().sub(a).normalize();
    R.add('metal', g[0], [RIG.BRAKE, a, ax.clone().multiplyScalar(half)]);
    R.add('metal', g[1], [RIG.BRAKE, V3(-a.x, a.y, a.z), V3(ax.x, -ax.y, -ax.z).multiplyScalar(half)]);
  }
}
// Weapon-bay doors. Jets with internal bays (C.bayAt: [x, y|null, z, 'main'|'side', nx, ny, depth]) get main
// doors spanning the main-bay stations and, for 'side' stations, a door on the lower intake side hinged
// at its upper edge. Doors sit just inside the skin when closed. Older configs: doors over 'bay' pylons.
// A piece built in its open-door place, folded back by -a about the door hinge (point h, axis ax): the door's
// rotation by +a then carries it to where it was built, so it lies hidden inside the airframe while shut.
const preFold = (g, h, ax, a) => g.applyMatrix4(new THREE.Matrix4().makeTranslation(h.x, h.y, h.z).multiply(new THREE.Matrix4().makeRotationAxis(ax, -a)).multiply(new THREE.Matrix4().makeTranslation(-h.x, -h.y, -h.z)));
export function rigBayDoors(R, C, bot) {
  const bayAt = C.bayAt ?? C.pylonsAt.filter(p => p[3] === 'bay').map(p => [p[0], p[1], p[2], 'main']);
  const main = bayAt.filter(p => p[3] === 'main'), side = bayAt.filter(p => p[3] === 'side');
  if (!main.length && !side.length) return { main: false, side: false };
  if (main.length) {
    const zs = main.map(p => p[2]), ext = C.bayAt ? 2.0 : 1.1, zf = Math.max(...zs) + ext, za = Math.min(...zs) - ext, L = zf - za, zc = (zf + za) / 2;
    const hy = bot(zc) + .14, xi = .04, xo = C.bayAt ? Math.max(...main.map(p => Math.abs(p[0]))) + .26 : .74, w = xo - xi;
    for (const sx of [1, -1]) {
      const p = box(w, .025, L); p.translate(sx * (xi + w / 2), hy, zc);
      const A = [RIG.BAY, V3(sx * xo, hy, zc), V3(0, 0, sx)];
      R.add('skin', p, A);
      // inside of the door: frames across it and a flange round the edge (inside the skin while closed)
      const yi = hy + .03, ribs = [box(w * .92, .04, .05).translate(sx * (xi + w / 2), yi, zf - .05), box(w * .92, .04, .05).translate(sx * (xi + w / 2), yi, za + .05),
        box(.05, .04, L).translate(sx * (xi + .04), yi, zc), box(.05, .04, L).translate(sx * (xo - .04), yi, zc)];
      for (let z = za + .7; z < zf - .4; z += .7) ribs.push(box(w * .85, .035, .04).translate(sx * (xi + w / 2), yi, z));
      R.add('metal', ribs, A);
      // the bay itself, seen once the door is open: a recessed roof with frames and a stringer, drawn just
      // outside the belly skin. It is built folded up inside the fuselage about the door hinge (-BAY_OPEN) so
      // the door's own rotation swings it into place as the door opens: no extra rig channel needed.
      const roof = [], fr = [], edge = [], n = Math.max(3, Math.round(L / 1.1)), dz = L / n;
      for (let j = 0; j < n; j++) {
        const zm = za + dz * (j + .5), y = bot(zm) - (C.bayDrop ?? .1);
        roof.push(box(w, .02, dz + .01).translate(sx * (xi + w / 2), y, zm));
        fr.push(box(w * .96, .03, .05).translate(sx * (xi + w / 2), y - .02, za + dz * j + (j ? 0 : .04)));
        fr.push(box(.04, .03, dz).translate(sx * (xi + w * .55), y - .02, zm));
        edge.push(box(.06, .035, dz + .01).translate(sx * (xo - .03), y - .015, zm), box(.03, .035, dz + .01).translate(sx * (xi + .015), y - .015, zm));
      }
      fr.push(box(w * .96, .03, .05).translate(sx * (xi + w / 2), bot(zf) - (C.bayDrop ?? .1) - .02, zf - .04));
      const fold = g => preFold(g, A[1], A[2], BAY_OPEN);
      R.add('radomeD', roof.map(fold), A); R.add('fin', fr.map(fold), A); R.add('dark', edge.map(fold), A);
    }
  }
  for (const q of side) for (const sx of [1, -1]) {
    const { S, n, u } = sideFrame(q, sx), w = .5, Ls = 3.1;
    const P0 = S.clone().addScaledVector(n, q[6] - .05);
    const p = box(w, .025, Ls); p.rotateZ(Math.atan2(u.y, u.x)); p.translate(P0.x, P0.y, P0.z);
    const A = [RIG.SDOOR + (sx > 0 ? 0 : 1), P0.clone().addScaledVector(u, w / 2), V3(0, 0, Math.sign(n.x))];
    R.add('skin', p, A);
    // the side bay's wall, folded in about the door hinge like the main bay roof above
    const P1 = S.clone().addScaledVector(n, q[6] + .015), ang = Math.atan2(u.y, u.x), fold = g => preFold(g.rotateZ(ang).translate(P1.x, P1.y, P1.z), A[1], A[2], SD_OPEN);
    R.add('radomeD', fold(box(w, .02, Ls)), A);
    R.add('fin', [-1.1, 0, 1.1].map(dz => fold(box(w * .95, .03, .05).translate(0, 0, dz))), A);
    R.add('dark', [-1, 1].map(e => fold(box(.04, .035, Ls).translate(e * (w / 2 - .02), 0, 0))), A);
  }
  return { main: main.length > 0, side: side.length > 0 };
}
// side-bay station frame: stowed missile centre S, outward skin normal n, up-the-wall tangent u
function sideFrame(q, sx) {
  const S = V3(sx * Math.abs(q[0]), q[1], q[2]), n = V3(sx * Math.abs(q[4]), q[5], 0).normalize();
  const t = V3(-n.y, n.x, 0); return { S, n, u: t.y >= 0 ? t : t.negate() };
}
// A missile stored in a bay: hidden (collapsed) except during its own launch, then moved out along n by
// dist (main bay: ejector stroke straight down; side bay: trapeze rail, which is drawn too). The travel is a
// tiny rotation about a hinge 30 m away, i.e. a near-pure translation. Returns the release point.
export function rigBayMissile(R, i, q, sx, len, r, bot, drop = .1) {
  const kind = q[3], side = kind === 'side';
  let S, n;
  if (side) ({ S, n } = sideFrame(q, sx));
  else { S = V3(sx * Math.abs(q[0]), q[1] ?? bot(q[2]) - drop - r * 1.15, q[2]); n = V3(0, -1, 0); } // on its ejector rack just under the bay roof (hidden while the doors are shut)
  const dist = side ? q[6] + .2 : .38, Lh = 30, a = 2 * Math.asin(dist / (2 * Lh));
  const H = S.clone().addScaledVector(V3(-n.y, n.x, 0), Lh), ax = V3(0, 0, 1);
  // tangent t = z x (-n): rotating S about H by +a moves it along +n
  const rel = S.clone().sub(H), c = Math.cos(a), s = Math.sin(a);
  const out = V3(rel.x * c - rel.y * s, rel.x * s + rel.y * c, rel.z).add(H);
  const hide = i < 8 ? [RIG.MSL + i, S, null] : null, mv = i < 8 ? [RIG.EJ + i, H, ax] : null;
  const m = missileGeo(len, r).map(g => g.translate(S.x, S.y, S.z));
  R.add('chrome', m[0], hide, mv); R.add('metal', m.slice(1), hide, mv);
  R.add('accent', cyl(r * 1.01, r * 1.01, .12, 10).translate(S.x, S.y, S.z + len * .2), hide, mv);
  if (!side) R.add('metal', box(.07, drop * .5 + .06, len * .4).translate(S.x, S.y + r + drop * .25 + .02, S.z), hide, mv); // ejector rack (LAU-142 style)
  if (side) { // LAU-141-style trapeze: launch rail on the missile's back plus two struts reaching into the bay
    const ang = Math.atan2(-n.x, n.y), rc = S.clone().addScaledVector(n, -(r + .035));
    R.add('metal', box(.06, .06, len * .55).rotateZ(ang).translate(rc.x, rc.y, rc.z + len * .05), mv);
    const sl = dist + .1, ac = rc.clone().addScaledVector(n, -(.03 + sl / 2));
    for (const dz of [-.45, .55]) R.add('metal', box(.05, sl, .08).rotateZ(ang).translate(ac.x, ac.y, ac.z + dz), mv);
  }
  return { pos: out, t: kind, a };
}
// Landing gear. spec = { gy: ground y under the wheels, legs: [{ x, y (top of the leg), z, r (wheel), w (tyre
// width), fold: unit axis the leg swings about as it retracts, twin (two wheels), side (main leg: wheel
// outboard, door inboard), brace (drag-brace rake, m), gy (own ground y) }], doors: [{ x, y, z, h, l }] }. Built down and locked; GEAR
// swings every leg up about its top, then GEARC pulls it into the well (collapse toward the hinge), so a leg
// never shows through the skin whatever the airframe.
export const GEAR_FOLD = 92 * D;
export function rigGear(R, spec) {
  for (const L of spec.legs) {
    const top = V3(L.x, L.y, L.z), axleY = (L.gy ?? spec.gy) + L.r, len = L.y - axleY;
    if (len < .15) continue;
    const A = [RIG.GEAR, top, L.fold], B = [RIG.GEARC, top, null], add = (m, g) => R.add(m, g, A, B);
    const sr = L.r > .3 ? .075 : .06;
    add('metal', cyl(sr, sr, len * .6, 8).rotateX(Math.PI / 2).translate(L.x, L.y - len * .3, L.z));       // strut
    add('chrome', cyl(sr * .7, sr * .7, len * .48, 8).rotateX(Math.PI / 2).translate(L.x, axleY + len * .24, L.z)); // oleo
    add('dark', box(.05, len * .22, .14).translate(L.x, axleY + len * .25, L.z + (L.z > 0 ? -.1 : .1)));       // torque link
    // drag brace: from the middle of the strut to the well, raked fore or aft
    const bz = L.brace ?? (L.z > 0 ? .55 : -.5), bl = Math.hypot(len * .45, bz);
    add('metal', cyl(.035, .035, bl, 6).rotateX(Math.atan2(-len * .45, bz)).translate(L.x, L.y - len * .225, L.z + bz / 2));
    const wheels = L.twin ? [-1, 1] : L.side ? [L.side] : [0];
    for (const k of wheels) {
      const wx = L.x + k * (L.w / 2 + sr + .01);
      add('dark', cyl(L.r, L.r, L.w, 18).rotateY(Math.PI / 2).translate(wx, axleY, L.z));
      add('metal', cyl(L.r * .55, L.r * .55, L.w + .02, 12).rotateY(Math.PI / 2).translate(wx, axleY, L.z));
    }
    if (L.side) add('metal', cyl(.04, .04, L.w / 2 + sr + .02, 6).rotateY(Math.PI / 2).translate(L.x + L.side * (L.w / 4 + sr / 2), axleY, L.z)); // axle
    if (L.side) { // leg door: a skin panel on the inboard face of the main leg
      const dh = len * .75;
      add('skin', box(.025, dh, Math.min(.9, L.r * 2.4)).translate(L.x - L.side * (sr + .03), L.y - dh / 2, L.z));
    }
  }
  for (const D0 of spec.doors ?? []) { // well doors standing open beside the bay; they close with the legs
    const h = V3(D0.x, D0.y, D0.z), p = box(.025, D0.h, D0.l).translate(D0.x, D0.y - D0.h / 2, D0.z);
    R.add('skin', p, [RIG.GEARC, h, null]);
  }
}
export function rigConsts(id) { return { vec: (VEC[id] ?? 0) * D, toe: TOE.has(id) }; }

// ---------- runtime ----------
const clamp = THREE.MathUtils.clamp;
const approach = (x, t, r) => x + clamp(t - x, -r, r);
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const SD_OPEN = 105 * D, BAY_OPEN = 100 * D;
const T_END = Math.max(BAY_T.ejSpawn + BAY_T.close, BAY_T.sideSpawn + BAY_T.railHold + BAY_T.railIn) + BAY_T.closeT + .15;
// Bay station at time tl since the trigger -> [missile shown, travel 0..1]
function bayPhase(kind, tl) {
  const T = BAY_T;
  if (tl < 0) return [false, 0];
  if (kind === 'side') {
    const out = tl < T.sideOpen ? 0 : tl < T.sideSpawn + T.railHold ? smooth((tl - T.sideOpen) / T.trap) : 1 - smooth((tl - T.sideSpawn - T.railHold) / T.railIn);
    return [tl < T.sideSpawn, out];
  }
  return [tl >= T.show && tl < T.ejSpawn, smooth((tl - (T.ejSpawn - T.stroke)) / T.stroke)];
}
// Drive one plane's rig from its plain state. full=false only keeps the rails (missiles) in sync.
export function animateRig(p, dt, full) {
  const r = p.mesh.userData.rig, A = p.info.anim;
  if (!r || !A) return;
  const u = r.u, s = r.st, c = p.ctl;
  const set = (k, v) => u[k >> 2].setComponent(k & 3, v);
  if (A.gear) { // p.gearT: 1 = down and locked, 0 = up (plain logic state, also sent over the net)
    const up = 1 - clamp(p.gearT ?? 0, 0, 1);
    set(RIG.GEAR, smooth(up / .7) * GEAR_FOLD); set(RIG.GEARC, smooth((up - .55) / .45));
  }
  if (A.propOnly) return;
  const nP = Math.min(8, p.info.pylons.length), slots = A.slots;
  // rails: jets fire SRMs from slots 0-1 and MRMs from 2+ (battle.js fireOrdnance), props in order
  const jet = p.mr != null && p.ac?.era === 'jet', sr = p.ord - (p.mr || 0);
  let mainOpen = false; const sideOpen = [false, false];
  for (let i = 0; i < nP; i++) {
    const b = slots?.[i];
    if (!b) { set(RIG.MSL + i, (p.slotFull ? p.slotFull[i] !== false : jet ? (i < 2 ? i < sr : i - 2 < p.mr) : i < p.ord) ? 0 : 1); continue; }
    // internal bay: the missile is only drawn during its own launch sequence (logic: p.ev 'bay' event)
    let tl = s.sl[i];
    if (tl >= 0 && dt > 0) { tl += dt; s.sl[i] = tl = tl > T_END ? -1 : tl; }
    const [show, out] = bayPhase(b.t, tl);
    set(RIG.MSL + i, show ? 0 : 1); set(RIG.EJ + i, out * b.a);
    if (tl >= 0) {
      if (b.t === 'side') sideOpen[b.sx > 0 ? 0 : 1] ||= tl < BAY_T.sideSpawn + BAY_T.railHold + BAY_T.railIn;
      else mainOpen ||= tl < BAY_T.ejSpawn + BAY_T.close;
    }
  }
  if (A.bay && dt > 0) { // doors: open to the sequence's timing, close after the missile is clear
    s.bay = approach(s.bay, mainOpen ? BAY_OPEN : 0, (mainOpen ? BAY_OPEN / BAY_T.open : BAY_OPEN / BAY_T.closeT) * dt); set(RIG.BAY, s.bay);
  }
  if (A.side && dt > 0) for (const k of [0, 1]) {
    s.sd[k] = approach(s.sd[k], sideOpen[k] ? SD_OPEN : 0, (sideOpen[k] ? SD_OPEN / BAY_T.sideOpen : SD_OPEN / BAY_T.closeT) * dt); set(RIG.SDOOR + k, s.sd[k]);
  }
  if (!full || dt <= 0) return;
  // variable nozzle: a slightly under-damped spring opens it in ~0.5 s; it closes more slowly
  const want = p.alive && p.boosting ? 1 : 0;
  if (want > 0) { const w = 10, z = .5; s.ov += (w * w * (want - s.open) - 2 * z * w * s.ov) * dt; s.open += s.ov * dt; }
  else { s.ov = 0; s.open += (0 - s.open) * Math.min(1, dt * 2.4); }
  set(RIG.OPEN, s.open * A.open);
  const rate = 3.2 * dt; // surface actuator rate, rad/s
  const P = clamp(c.p, -1, 1), Rl = clamp(c.r, -1, 1), Y = clamp(c.y, -1, 1), brk = c.brake ? 1 : 0;
  s.vec = approach(s.vec, P * A.vec * (p.boosting ? 1 : .6), rate * .6); set(RIG.VEC, s.vec);
  s.stabL = approach(s.stabL, clamp(P * 16 - Rl * 8, -25, 25) * D, rate); set(RIG.STAB_L, s.stabL);
  s.stabR = approach(s.stabR, clamp(P * 16 + Rl * 8, -25, 25) * D, rate); set(RIG.STAB_R, s.stabR);
  s.can = approach(s.can, -P * 14 * D, rate); set(RIG.CANARD, s.can);
  const el = A.delta ? P * 12 : 0;
  s.ailL = approach(s.ailL, (el - Rl * 15) * D, rate); set(RIG.AIL_L, s.ailL);
  s.ailR = approach(s.ailR, (el + Rl * 15) * D, rate); set(RIG.AIL_R, s.ailR);
  const toe = A.toe ? brk * A.brake : 0;
  s.rudL = approach(s.rudL, Y * 12 * D + toe, rate); set(RIG.RUD_L, s.rudL);
  s.rudR = approach(s.rudR, Y * 12 * D - toe, rate); set(RIG.RUD_R, s.rudR);
  if (!A.toe) { s.brake = approach(s.brake, brk * A.brake, dt * 2.2); set(RIG.BRAKE, s.brake); }
  if (A.sweep) { // wings follow speed like the real auto schedule: fully spread when slow (about 450 km/h and
    // below on most jets), sweeping smoothly back to full sweep at about 800 km/h; ~15 deg/s of travel
    const f = p.alive ? clamp((p.speed / (p.stats?.speed ?? 300) - .36) / .28, 0, 1) : s.sw / A.sweep;
    s.sw = approach(s.sw, f * A.sweep, dt * 15 * D); set(RIG.SWEEP, s.sw);
  }
  // the plume follows a vectoring nozzle (all engines share the hinge plane)
  if (A.vec && p.flame && A.pivot) {
    const F = p.flame, a = s.vec, py = A.pivot.y, pz = A.pivot.z, cs = Math.cos(a), sn = Math.sin(a);
    F.rotation.x = a; F.position.set(0, py - (py * cs - pz * sn), pz - (py * sn + pz * cs));
  }
}
// Game event 'bay': an internal-bay launch sequence started on this slot (release follows per BAY_T).
export function rigBayStart(p, e) { const r = p.mesh.userData.rig; if (r && p.info.anim?.slots?.[e.slot]) r.st.sl[e.slot] = 0; }
// Hangar preview: open/close the nozzle of a model built by buildAircraft/buildPart.
export function rigSetOpen(group, f, info) {
  let m = group.userData.rigMat;
  if (m === undefined) { m = null; group.traverse(o => { if (o.userData.rig) m = o.material; }); group.userData.rigMat = m; }
  if (m && info?.anim) m.userData.rigU.value[0].x = f * info.anim.open;
}
// Hangar preview of variable-sweep wings: f 0 = spread, 1 = fully swept.
export function rigSetSweep(group, f, info) {
  if (!info?.anim?.sweep) return;
  let m = group.userData.rigMat;
  if (m === undefined) { m = null; group.traverse(o => { if (o.userData.rig) m = o.material; }); group.userData.rigMat = m; }
  if (m) m.userData.rigU.value[RIG.SWEEP >> 2].setComponent(RIG.SWEEP & 3, f * info.anim.sweep);
}
// Hangar preview of the missile stack on a bay jet: f 0..1 opens the doors, shows the stored missiles and
// runs the side-bay trapezes out. With f = 0 the stores stay hidden (they are inside the closed bays).
export function rigSetBay(group, f, info) {
  const A = info?.anim; if (!A?.slots) return;
  let m = group.userData.rigMat;
  if (m === undefined) { m = null; group.traverse(o => { if (o.userData.rig) m = o.material; }); group.userData.rigMat = m; }
  if (!m) return;
  const u = m.userData.rigU.value, set = (k, v) => u[k >> 2].setComponent(k & 3, v);
  const fd = smooth(f / .5), fo = smooth((f - .5) / .5);
  set(RIG.BAY, fd * BAY_OPEN); set(RIG.SDOOR, fd * SD_OPEN); set(RIG.SDOOR + 1, fd * SD_OPEN);
  for (let i = 0; i < 8; i++) { const b = A.slots[i]; set(RIG.MSL + i, fd > .6 ? 0 : 1); set(RIG.EJ + i, b?.t === 'side' ? fo * b.a : 0); } // (all slots of a bay jet are internal)
}
