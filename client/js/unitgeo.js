// Ground vehicle models (render side only): a main battle tank, a cargo truck, a self-propelled anti-aircraft
// gun, a tracked SAM launcher with four missiles on its rails, and a truck-mounted search radar. Original
// designs in the style of real Cold War and modern armour. Each part is a primitive placed in vehicle space
// (+z forward, y up, metres); parts are merged per material, so a vehicle is a handful of draw calls.
// The turret (or launcher, or radar head) is its own group so the game can turn it: userData.turret.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const R90 = Math.PI / 2;
// a bag of geometries per material, merged into meshes at the end
class Kit {
  constructor() { this.parts = {}; }
  put(mat, g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')));
    g.translate(x, y, z); (this.parts[mat] ??= []).push(g.index ? g.toNonIndexed() : g); return g;
  }
  box(mat, w, h, d, x, y, z, rx, ry, rz) { return this.put(mat, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz); }
  cyl(mat, r0, r1, h, seg, x, y, z, rx, ry, rz) { return this.put(mat, new THREE.CylinderGeometry(r0, r1, h, seg), x, y, z, rx, ry, rz); }
  // a side profile (points in z,y) extruded across the vehicle: sloped hulls and turrets
  prof(mat, pts, width, x = 0) {
    const s = new THREE.Shape(); pts.forEach(([z, y], i) => i ? s.lineTo(z, y) : s.moveTo(z, y));
    const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false });
    g.rotateY(-R90); g.translate(x + width / 2, 0, 0); return this.put(mat, g);
  }
  build(mats) {
    const g = new THREE.Group();
    for (const k in this.parts) {
      const list = this.parts[k].map(p => { for (const a of Object.keys(p.attributes)) if (!['position', 'normal'].includes(a)) p.deleteAttribute(a); return p; });
      const m = new THREE.Mesh(mergeGeometries(list), mats[k]); m.castShadow = true; m.receiveShadow = true; g.add(m);
    }
    return g;
  }
}
// running gear: road wheels, the track run (top and bottom), drive sprocket and idler, both sides
function tracks(K, halfW, len, wheelR, n, y0 = 0) {
  for (const sx of [1, -1]) {
    const x = sx * halfW;
    for (let i = 0; i < n; i++) { const z = -len / 2 + wheelR + i * (len - 2 * wheelR) / (n - 1); K.cyl('dark', wheelR, wheelR, .5, 12, x, y0 + wheelR, z, 0, 0, R90); K.cyl('metal', wheelR * .45, wheelR * .45, .54, 8, x, y0 + wheelR, z, 0, 0, R90); }
    K.box('track', .62, .14, len + wheelR * 1.2, x, y0 + .07, 0); // ground run
    K.box('track', .62, .14, len + wheelR * .6, x, y0 + wheelR * 2 + .1, 0); // top run
    for (const e of [1, -1]) K.cyl('track', wheelR * 1.05, wheelR * 1.05, .62, 12, x, y0 + wheelR * 1.05, e * (len / 2 + wheelR * .35), 0, 0, R90);
  }
}
function wheels(K, halfW, zs, r, w = .45) { for (const z of zs) for (const sx of [1, -1]) { K.cyl('tyre', r, r, w, 14, sx * halfW, r, z, 0, 0, R90); K.cyl('metal', r * .5, r * .5, w + .04, 8, sx * halfW, r, z, 0, 0, R90); } }

function tank() {
  const K = new Kit(), T = new Kit();
  tracks(K, 1.55, 6.2, .42, 6);
  // hull: sloped glacis, flat deck, rear plate; side skirts over the top run
  K.prof('body', [[-3.4, .45], [-3.4, 1.55], [2.2, 1.7], [3.7, 1.05], [3.5, .45]], 2.6);
  for (const sx of [1, -1]) { K.box('body', .1, .7, 6.4, sx * 1.9, 1.3, .1); K.box('body', 1.2, .12, 6.6, sx * 1.35, 1.68, 0); }
  K.box('dark', 1.6, .08, .9, 0, 1.6, -2.9); // engine deck grille
  K.box('metal', .3, .3, .3, 1.1, 1.75, -3.2); K.box('dark', 2.2, .5, .25, 0, 1.1, -3.45); // fuel drum mounts, rear plate
  K.box('body', .5, .1, .6, -.6, 1.62, 2.4); // driver's hatch
  // turret: low, wedge-fronted, with a bustle; gun with mantlet and fume extractor; cupola and machine gun
  T.prof('body', [[-2.4, 0], [-2.4, .75], [.4, .85], [1.9, .55], [2.0, 0]], 3.0);
  T.prof('body', [[-1.8, .75], [-1.6, .95], [.2, .95], [.4, .85]], 2.4);
  T.box('body', .9, .6, .5, 0, .45, 2.05); // mantlet
  T.cyl('metal', .1, .12, 5.2, 10, 0, .45, 4.8, R90); T.cyl('metal', .17, .17, .9, 10, 0, .45, 4.3, R90); // barrel, fume extractor
  T.cyl('body', .38, .42, .35, 10, .65, 1.1, -.5); T.cyl('dark', .05, .05, 1.1, 6, .65, 1.4, 0, R90); // cupola, MG
  for (const sx of [1, -1]) for (let k = 0; k < 4; k++) T.box('metal', .12, .12, .3, sx * 1.35, .55, 1.1 - k * .32); // smoke dischargers
  T.box('team', .7, .05, .7, -.5, 1.0, -1.2);
  const g = K.build(MATS), t = T.build(MATS); t.position.set(0, 1.7, .3); t.userData.turret = 1; g.add(t);
  return g;
}
function truck() {
  const K = new Kit();
  wheels(K, 1.1, [2.4, -1.2, -2.6], .55);
  K.box('dark', 1.2, .3, 7.4, 0, .75, -.2); // chassis rails
  // cab with windscreen and side windows, bonnet
  K.box('body', 2.3, 1.6, 1.9, 0, 1.75, 2.3); K.box('body', 2.1, .9, 1.1, 0, 1.35, 3.6);
  K.box('glass', 1.9, .6, .05, 0, 2.15, 3.27); for (const sx of [1, -1]) K.box('glass', .05, .5, .9, sx * 1.16, 2.15, 2.4);
  K.box('dark', 2.2, .3, .15, 0, 1.0, 4.17); // bumper
  // canvas-covered cargo bed with hoops
  K.box('body', 2.4, .5, 4.6, 0, 1.15, -1.2); K.box('canvas', 2.45, 1.5, 4.4, 0, 2.15, -1.2); K.box('team', .8, .05, .8, 0, 2.62, 2.3);
  for (let k = 0; k < 4; k++) K.box('dark', 2.5, .06, .1, 0, 2.92, -3.2 + k * 1.3);
  return K.build(MATS);
}
function spaag() {
  const K = new Kit(), T = new Kit();
  tracks(K, 1.4, 5.2, .38, 5);
  K.prof('body', [[-2.8, .4], [-2.8, 1.4], [1.9, 1.5], [3.0, .95], [2.9, .4]], 2.4);
  for (const sx of [1, -1]) K.box('body', .1, .6, 5.4, sx * 1.7, 1.2, 0);
  // turret: box with twin cannon either side and a dish radar on the back
  T.prof('body', [[-1.4, 0], [-1.4, 1.0], [.9, 1.0], [1.4, .4], [1.4, 0]], 2.2);
  for (const sx of [1, -1]) { T.box('dark', .3, .3, .8, sx * 1.25, .6, .9); T.cyl('metal', .07, .07, 3.2, 8, sx * 1.25, .62, 2.6, R90); T.cyl('metal', .1, .1, .4, 8, sx * 1.25, .62, 4.1, R90); }
  T.cyl('dark', .08, .08, .7, 6, 0, 1.35, -.9); T.cyl('metal', .9, .9, .1, 16, 0, 1.9, -.9, R90 * .8); // radar mast, dish
  T.box('team', .6, .05, .6, .3, 1.03, -.2);
  const g = K.build(MATS), t = T.build(MATS); t.position.set(0, 1.5, -.2); t.userData.turret = 1; g.add(t);
  return g;
}
// one missile on a rail: white body, dark nose, two sets of fins (tip along +z)
function missile(K, x, y, z, len = 5.4, r = .2) {
  K.cyl('white', r, r, len, 10, x, y, z, R90); K.cyl('dark', 0, r, len * .14, 10, x, y, z + len / 2 + len * .07, R90);
  for (const [zz, s] of [[-len * .42, .7], [len * .12, .38]]) for (let k = 0; k < 4; k++) { const a = k * R90 + Math.PI / 4; K.box('white', .04, r * 2.2 * s + r, len * .1, x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 1.3, z + zz, 0, 0, a); }
  K.box('metal', .14, .12, len * .9, x, y - r - .06, z); // rail
}
function sam() {
  const K = new Kit(), T = new Kit();
  tracks(K, 1.5, 6.4, .42, 6);
  K.prof('body', [[-3.4, .45], [-3.4, 1.6], [2.3, 1.6], [3.6, 1.0], [3.5, .45]], 2.8);
  K.box('body', 2.6, .9, 1.4, 0, 2.0, 2.5); K.box('glass', 2.2, .3, .05, 0, 2.2, 3.22); // crew cab
  // launcher: turntable, arms raised, four missiles; a small fire-control radar on the front of the table
  T.cyl('dark', 1.2, 1.3, .35, 16, 0, .18, 0);
  T.box('dark', .8, .9, .9, 0, .75, 1.0); T.box('metal', 1.4, .9, .15, 0, 1.15, 1.5); // radar face
  const L = new Kit();
  for (const sx of [1, -1]) for (const sy of [0, 1]) missile(L, sx * .55, sy * .65, 0);
  L.box('dark', 1.9, .2, 1.2, 0, -.4, -1.8); L.box('team', .8, .05, .8, 0, -.28, -1.8);
  const g = K.build(MATS), t = T.build(MATS), l = L.build(MATS);
  l.position.set(0, 1.3, -.6); l.rotation.x = -.6; t.add(l);
  t.position.set(0, 1.6, -1.4); t.userData.turret = 1; g.add(t);
  return g;
}
function radar() {
  const K = new Kit(), T = new Kit();
  wheels(K, 1.2, [3.2, -.8, -2.4], .6, .5);
  K.box('dark', 1.3, .35, 8, 0, .8, 0);
  K.box('body', 2.5, 1.7, 1.8, 0, 1.9, 3.3); K.box('glass', 2.1, .55, .05, 0, 2.3, 4.22);
  K.box('body', 2.6, 2.0, 4.4, 0, 2.0, -.9); // equipment shelter
  for (const sx of [1, -1]) K.box('dark', .3, .3, .3, sx * 1.4, .6, -3.4); // stabiliser jacks
  // rotating array: a tilted planar antenna with its element grid, on a mast
  T.cyl('dark', .3, .35, 1.6, 10, 0, .8, 0);
  const A = new Kit();
  A.box('metal', 6, 2.6, .25, 0, 0, 0);
  for (let i = -5; i <= 5; i++) A.box('dark', .04, 2.5, .3, i * .5, 0, .02);
  for (let j = -2; j <= 2; j++) A.box('dark', 5.9, .04, .3, 0, j * .5, .02);
  A.box('team', .7, .05, .4, 0, 1.33, 0);
  const g = K.build(MATS), t = T.build(MATS), a = A.build(MATS);
  a.position.set(0, 2.2, 0); a.rotation.x = -.35; t.add(a); t.position.set(0, 3.0, -.9); t.userData.turret = 1; t.userData.spin = 1; g.add(t);
  return g;
}

// materials: team camouflage paint per side, plus shared dark steel, tracks, tyres, glass and missile white
let MATS = null;
const BUILD = { tank, truck, aaa: spaag, sam, radar };
export function unitModel(type, team, base) {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: .82, metalness: .08, ...o });
  base.shared ??= { dark: M(0x2a2d2f), track: M(0x1d1f20, { roughness: .95 }), tyre: M(0x18191a, { roughness: .95 }), metal: M(0x4a4f53, { metalness: .4, roughness: .5 }),
    glass: M(0x1e2a33, { metalness: .6, roughness: .15 }), white: M(0xe6e8e4, { roughness: .6 }), canvas: [M(0x4b5540, { roughness: 1 }), M(0x7a6a52, { roughness: 1 })] };
  MATS = { ...base.shared, body: base.body[team], team: base.team[team], canvas: base.shared.canvas[team] };
  return (BUILD[type] ?? tank)();
}
