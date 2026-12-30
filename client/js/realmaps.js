// Real-world stages: Kashmir, Kandahar, London and Berlin. The ground is real elevation data (geodata.js,
// built by tools/maps/build_maps.py) with rivers traced along the real valley floors; cities, landmarks and
// defences are placed at their real positions in the stage frame. Buildings keep their real size; the land is
// compressed (each stage lists its scale) so a whole theatre fits the 32 km battle area.
import * as THREE from 'three';
import { fbm, ridged, smooth, lerp, rng, hash } from './noise.js?v=133';
import { GEO } from './geodata.js?v=133';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const H = h => new THREE.Color(h);
const clamp01 = t => Math.min(1, Math.max(0, t));
const mix = (c, a, b, t) => c.copy(a).lerp(b, clamp01(t));
const SECT = [-8000, -4000, 0, 4000, 8000].map((x, i) => [x, i % 2 ? 900 : -900]);
const nearSector = (x, z, r) => SECT.some(([sx, sz]) => (x - sx) ** 2 + (z - sz) ** 2 < r * r);

// ---------- decoded stage fields ----------
const FIELDS = {};
function field(id) {
  if (FIELDS[id]) return FIELDS[id];
  const G = GEO[id], n = G.n, ext = G.ext, gs = 2 * ext / (n - 1);
  const dec = (s, two) => { const b = atob(s), out = new Float32Array(n * n); for (let k = 0; k < n * n; k++) out[k] = two ? (b.charCodeAt(2 * k) | (b.charCodeAt(2 * k + 1) << 8)) / 10 - 1000 : b.charCodeAt(k) / 255; return out; };
  const hv = dec(G.h, true), lk = G.lake ? dec(G.lake, false) : null;
  const samp = (A, x, z) => {
    const fx = Math.min(n - 1.0001, Math.max(0, (x + ext) / gs)), fz = Math.min(n - 1.0001, Math.max(0, (z + ext) / gs));
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    return (A[j * n + i] * (1 - u) + A[j * n + i + 1] * u) * (1 - v) + (A[(j + 1) * n + i] * (1 - u) + A[(j + 1) * n + i + 1] * u) * v;
  };
  // river segments bucketed in 800 m cells
  const CELL = 800, bk = new Map(), key = (a, b) => (a + 100) * 1000 + b + 100;
  const segs = [];
  for (const r of G.rivers) for (let k = 0; k + 1 < r.pts.length; k++) {
    const [ax, az, w0] = r.pts[k], [bx, bz, w1] = r.pts[k + 1], s = [ax, az, bx, bz, (w0 + w1) / 2, r.name];
    segs.push(s);
    const m = s[4] / 2 + 320;
    for (let a = Math.floor((Math.min(ax, bx) - m) / CELL); a <= Math.floor((Math.max(ax, bx) + m) / CELL); a++)
      for (let b = Math.floor((Math.min(az, bz) - m) / CELL); b <= Math.floor((Math.max(az, bz) + m) / CELL); b++) { const q = key(a, b); (bk.get(q) ?? bk.set(q, []).get(q)).push(s); }
  }
  const segD = (x, z, s) => { const dx = s[2] - s[0], dz = s[3] - s[1], l2 = dx * dx + dz * dz || 1, t = clamp01(((x - s[0]) * dx + (z - s[1]) * dz) / l2); return Math.hypot(x - s[0] - dx * t, z - s[1] - dz * t); };
  const out = [0, 0, null];
  // distance from the nearest river's bank (negative in the water), its width and the segment
  const riverT = (x, z) => {
    out[0] = 1e9; out[1] = 0; out[2] = null;
    const L = bk.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (L) for (const s of L) { const t = segD(x, z, s) - s[4] / 2; if (t < out[0]) { out[0] = t; out[1] = s[4]; out[2] = s; } }
    return out;
  };
  const lakeQ = (x, z) => { let q = 9; for (const [lx, lz, rx, rz, a] of G.lakes) { const dx = x - lx, dz = z - lz, c = Math.cos(a), s = Math.sin(a), u = (dx * c - dz * s) / rx, v = (dx * s + dz * c) / rz; q = Math.min(q, (u * u + v * v) * (1 + (fbm(x * .002, z * .002) - .5) * .5)); } return q; };
  const urban = (x, z) => { let u = 0; for (const [ux, uz, r, d] of G.urban) u = Math.max(u, d * (1 - smooth(r * .35, r, Math.hypot(x - ux, z - uz)))); return u * (.75 + .5 * fbm(x * .0011, z * .0011, 3)); };
  // a polyline's nearest distance and the side it lies on (cross product sign)
  const lineD = (pts, x, z) => { let best = 1e9, side = 1; for (let k = 0; k + 1 < pts.length; k++) { const [ax, az] = pts[k], [bx, bz] = pts[k + 1], s = [ax, az, bx, bz], d = segD(x, z, s); if (d < best) { best = d; side = Math.sign((bx - ax) * (z - az) - (bz - az) * (x - ax)) || 1; } } return [best, side]; };
  const bear = G.bearing * Math.PI / 180;
  return FIELDS[id] = { G, segs, h: (x, z) => samp(hv, x, z), lake: lk ? (x, z) => samp(lk, x, z) : () => 0, riverT, lakeQ, urban, lineD, P: G.pts,
    east: bear + Math.PI, // rotY that lays a box's length along real east-west
  };
}

// ground height with water carved in: rivers (bank to bed), lakes, dock basins
function carve(f, x, z, h, o = {}) {
  const lq = f.lakeQ(x, z);
  if (lq < 1.5) h = lq < 1 ? -2 - 6 * smooth(1, .5, lq) : lerp(Math.min(h, 1.5), h, smooth(1, 1.5, lq));
  const lm = f.lake(x, z);
  if (lm > .25) h = lerp(h, -5, smooth(.25, .55, lm));
  const [t, w] = f.riverT(x, z), bank = o.bank ?? 160;
  if (t < bank) h = t < 0 ? -1.5 - 6 * smooth(0, w * .3, -t) : lerp(Math.min(h, 1.2 + t * .03), h, smooth(o.quay ?? 10, bank, t));
  for (const [bx, bz, hx, hz, a] of o.basins ?? []) {
    const dx = x - bx, dz = z - bz, c = Math.cos(a), s = Math.sin(a), u = Math.abs(dx * c - dz * s), v = Math.abs(dx * s + dz * c);
    if (u < hx && v < hz) h = -6;
  }
  return h;
}
const isWater = (W, x, z) => W.height(x, z) < 1.5;

// ---------- small builders ----------
// gable roof as a prism (ridge along the box's length, x before rotation)
const prism = (() => { const s = new THREE.Shape(); s.moveTo(-.5, 0); s.lineTo(.5, 0); s.lineTo(0, 1); s.lineTo(-.5, 0); const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }); g.translate(0, 0, -.5); g.rotateY(Math.PI / 2); return g; })();
function gable(W, x, y, z, len, wid, rh, rot, color, mat = 'stone') {
  const g = prism.clone(); g.scale(len, rh, wid); g.rotateY(rot); g.translate(x, y, z); W.geo(g, mat, color);
}
function searchlights(W, list, col = 0xfff2c8) {
  const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .04, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const geo = new THREE.ConeGeometry(38, 2600, 16, 1, true); geo.translate(0, -1300, 0); geo.rotateX(Math.PI);
  list.forEach(([x, y, z], i) => {
    const piv = new THREE.Group(); piv.position.set(x, y, z);
    piv.add(new THREE.Mesh(geo, mat)); W.scene.add(piv);
    const ph = i * 1.7, sp = .16 + (i % 5) * .03;
    W.animate((dt, t) => { piv.rotation.set(.3 + Math.sin(t * sp + ph) * .28, Math.sin(t * sp * .7 + ph) * 1.6 + ph, 0, 'YXZ'); });
  });
}
// ships and boats along a river polyline
function riverBoats(W, river, n, seed, kind = 'barge', y = .2) {
  const pts = river.pts, cum = [0];
  for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
  const L = cum[cum.length - 1];
  const at = (u, off) => {
    const d = u * L; let k = 1; while (k < cum.length - 1 && cum[k] < d) k++;
    const t = (d - cum[k - 1]) / (cum[k] - cum[k - 1] || 1), [ax, az, w] = pts[k - 1], [bx, bz] = pts[k], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
    return [ax + dx * t - dz / l * off * w * .3, az + dz * t + dx / l * off * w * .3];
  };
  const r = rng(seed);
  const hull = new THREE.MeshStandardMaterial({ color: kind === 'barge' ? 0x3a3530 : 0x6b4a2f, roughness: .8 }), top = new THREE.MeshStandardMaterial({ color: kind === 'barge' ? 0x8a6a4a : 0xd8c8a0, roughness: .9 });
  for (let k = 0; k < n; k++) {
    const g = new THREE.Group(), big = kind === 'barge' && r() < .35;
    const len = big ? 70 : kind === 'barge' ? 32 : 18, wid = big ? 11 : kind === 'barge' ? 7 : 3.2;
    const h = new THREE.Mesh(new THREE.BoxGeometry(wid, 3, len), hull); h.position.y = 1.2; g.add(h);
    const c = new THREE.Mesh(new THREE.BoxGeometry(wid * .8, big ? 6 : 2.4, len * (big ? .25 : .5)), top); c.position.set(0, big ? 5 : 3.5, -len * .25); g.add(c);
    if (big) { const st = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 10, 8), hull); st.position.set(0, 12, -len * .25); g.add(st); }
    W.scene.add(g);
    const u0 = r(), sp = (.0012 + r() * .0012) * (r() < .5 ? 1 : -1) * 4000 / L, off = (r() - .5) * 1.6;
    W.animate((dt, t) => {
      let u = (u0 + t * sp) % 1; if (u < 0) u += 1;
      const [x, z] = at(u, off), [x2, z2] = at(Math.min(.9999, Math.max(0, u + .0005 * Math.sign(sp))), off);
      g.position.set(x, y, z); g.rotation.y = Math.atan2(x2 - x, z2 - z);
    });
  }
}
// a bridge across the river nearest (x, z): deck, piers and optional towers
function bridge(W, f, x, z, o = {}) {
  const [, w, s] = f.riverT(x, z); if (!s) return null;
  const dx = s[2] - s[0], dz = s[3] - s[1], l = Math.hypot(dx, dz) || 1, t = clamp01(((x - s[0]) * dx + (z - s[1]) * dz) / (l * l));
  const cx = s[0] + dx * t, cz = s[1] + dz * t, rot = Math.atan2(dx, dz) + Math.PI / 2; // deck runs across the flow
  const L = w + 2 * (o.ramp ?? 90), deck = o.deck ?? 12, col = o.color ?? 0x8a8278;
  W.add('box', 'stone', cx, deck, cz, o.width ?? 22, 3, L, rot, col); // box length (z) along rot = across the river
  const n = o.piers ?? Math.max(2, Math.round(w / 45));
  for (let k = 1; k < n; k++) { const u = (k / n - .5) * w, px = cx + Math.sin(rot) * u, pz = cz + Math.cos(rot) * u; W.add('box', 'stone', px, deck / 2 - 4, pz, (o.width ?? 22) * 1.1, deck + 8, 7, rot, o.pierColor ?? col); }
  return { cx, cz, rot, L, w };
}
// smoke columns and ground fires (Blitz fires, burning compounds)
function fires(W, list, o = {}) {
  if (!list.length) return;
  // glowing flame clusters (additive, flickering) with a dark smoke column leaning downwind
  const m = new THREE.MeshBasicMaterial({ color: 0xff7a20, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
  const n = list.length * 4, im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.5, 1), m, n), M4 = new THREE.Matrix4(), r = rng(list.length * 7 + 1), base = [];
  list.forEach(([x, y, z, s]) => { for (let k = 0; k < 4; k++) base.push([x + (r() - .5) * s * 1.6, y + r() * s * .3, z + (r() - .5) * s * 1.6, s * (.6 + r() * .6), r() * 6]); });
  W.scene.add(im);
  W.animate((dt, t) => {
    base.forEach(([x, y, z, s, ph], i) => { const k = .75 + .25 * Math.sin(t * 7 + ph) * Math.sin(t * 11.3 + ph * 2); im.setMatrixAt(i, M4.makeScale(s * k, s * 1.5 * k, s * k).setPosition(x, y + s * .5 * k, z)); });
    im.instanceMatrix.needsUpdate = true;
    const g = .85 + .15 * Math.sin(t * 9); m.color.setRGB(1.4 * g, .5 * g, .12 * g);
  });
  const smoke = [];
  for (const [x, y, z, s] of list) for (let k = 0; k < (o.puffs ?? 6); k++) smoke.push([x + k * k * 6, y + s + k * s * 2.4, z - k * k * 4, s * (2.4 + k * 1.3), s * (2.2 + k * 1.1), .6 - k * .05]);
  W.mist(smoke, { lit: o.lit ?? 0x6a5a52, shade: o.shade ?? 0x1e1a1a, pulse: .1, rate: .5, drift: .12 });
}

// ====================================================================================
// KASHMIR · Jhelum valley and the Line of Control
// ====================================================================================
const KS = { paddy: H(0x7aa040), paddy2: H(0x8f9e48), flood: H(0x6a8a62), mustard: H(0xb8a848), saffron: H(0x86709a), earth: H(0x8e7a5c), bund: H(0x667a3e),
  forest: H(0x223f28), forest2: H(0x2c4c30), gully: H(0x152a18), marg: H(0x647a40), marg2: H(0x768046), scree: H(0x9a9284), scrub: H(0x4e6438), scrubS: H(0x465832),
  rock: H(0x726a5e), rock2: H(0x8e8676), rockW: H(0x7d6a55), snow: H(0xf2f5fa), snowS: H(0xcdd5df), silt: H(0x8a8a5a),
  lane: H(0x8e8672), yard: H(0x6f8a46), roofR: H(0x8a7a5e), roofG: H(0x5a7a4a), loc: H(0x8a7a5e) };
const KT = new THREE.Color();
// Kashmiri shrine roof: stacked pyramid tiers (each 0.62 of the one below) on short drums, with a slim spire
function pagodaRoof(W, x, y, z, w, tiers, rot, col = 0x3a4a3a, drum = 0x7a5a3a) {
  let s = w, yy = y;
  for (let i = 0; i < tiers; i++) {
    const rh = s * .3; W.add('pyr', 'stone', x, yy + rh / 2, z, s, rh, s, rot, col, false); yy += rh * .5;
    if (i < tiers - 1) { const ds = s * .5; W.add('box', 'stone', x, yy + ds * .2, z, ds, ds * .4, ds, rot, drum, false); yy += ds * .4; }
    s *= .62;
  }
  W.add('cylLo', 'stone', x, yy + s * 1.2 + 3, z, .9, s * 2.4 + 6, .9, 0, 0x4a4a42, false);
  W.add('sphere', 'gold', x, yy + s * 2.4 + 6.5, z, 1.8, 1.8, 1.8, 0, 0xffffff, false);
  return yy;
}
// a straight beam between two points (cables, truss members), merged into one mesh per material
function beam(W, a, b, t, color, mat = 'metal') {
  const len = a.distanceTo(b); if (len < .1) return;
  const g = new THREE.BoxGeometry(t, t, len), m = new THREE.Matrix4().lookAt(a, b, new THREE.Vector3(0, 1, 0));
  m.setPosition(a.clone().add(b).multiplyScalar(.5)); g.applyMatrix4(m); W.geo(g, mat, color);
}
const kashmir = {
  pal: {
    sun: [.5, .55, -.65], sunCol: 0xfff1dc, sunInt: 2.5, hemiSky: 0xd6cfc0, hemiGround: 0x8c845a, hemiInt: 1.05, // shaded faces olive-grey, not navy
    zen: 0x1d4fa8, mid: 0x5d8fd6, hor: 0xcfe0f2, horSun: 0xffe6c4, fog: 0xc4d4e6, fogD: .000016,
    // jade-olive valley water; white water only in the Uri-Chakothi gorge
    water: { deep: 0x2a524c, shallow: 0x557f68, sky: 0x9fb8cc, foam: .15, foamZones: [[2094, 1265, 1400], [2501, 3430, 1300], [1480, 2622, 1000]] },
    cloud: { n: 26, alt: 2600, lit: 0xffffff, shade: 0xa4b4c8, mist: 0 }, night: 0, exposure: .98, winDay: .3, winStyle: 1,
    runway: 0x80745e, apron: 0xa09684, strata: .6, detail: { canopy: 1, rockCell: 1 },
  },
  base: { style: 'modern', names: ['Srinagar Air Force Station', 'Muzaffarabad'] }, landRim: 600,
  height(x, z) {
    const f = field('kashmir'), P = f.P;
    let h = f.h(x, z);
    const rough = smooth(40, 400, h);
    h += (ridged(x * .0014, z * .0014, 5) - .42) * 150 * rough * smooth(150, 900, h) + (fbm(x * .006, z * .006, 3) - .5) * 18 * rough;
    // Takht-e-Sulaiman (Shankaracharya hill) and Hari Parbat rise out of the city
    const g2 = (p, a, s) => { const d2 = (x - p[0]) ** 2 + (z - p[1]) ** 2; return d2 > 9 * s * s * 4 ? 0 : a * Math.exp(-d2 / (2 * s * s)); };
    h += g2(P.shankar, 190, 330) * (.85 + .3 * fbm(x * .01, z * .01, 2)) + g2(P.harip, 80, 180);
    // Gulmarg: a flat meadow bowl among the ridges
    const dg = Math.hypot(x - P.gulmarg[0], z - P.gulmarg[1]);
    if (dg < 1100) h = lerp(700 + (h - 700) * .15, h, smooth(550, 1100, dg));
    // the airbases sit in gorges: keep the ground round each pad to a climbable slope (no sheer walls beside the runway)
    // Muzaffarabad: benches stepping up both banks of the Neelum, room for the town above the gorge
    { const mz = 1 - smooth(0, 900, Math.hypot(Math.max(0, -3300 - x, x + 520), Math.max(0, 10400 - z, z - 12900)));
      if (mz > 0) { const [t] = f.riverT(x, z), hT = 6 + Math.max(0, Math.min(t, 300) - 15) * .3 + Math.max(0, Math.min(t, 700) - 300) * .2 + (fbm(x * .005, z * .005, 2) - .5) * 30; h = lerp(h, Math.min(h, Math.max(4, hT)), mz); } }
    for (const bz of [-11200, 11200]) { const d = Math.hypot(Math.max(0, Math.abs(x) - 505), Math.max(0, Math.abs(z - bz) - 1110)); if (d < 2500) h = Math.min(h, 95 + d * .5 + (fbm(x * .004, z * .004, 2) - .5) * 60); }
    return carve(f, x, z, h, { bank: 220 });
  },
  color(x, z, h, s, c) {
    const f = field('kashmir'), P = f.P;
    if (h < 1.5) return c.copy(KS.silt);
    const [t] = f.riverT(x, z);
    if (t < 80 && h < 25) return mix(c, KS.silt, KS.bund, smooth(35, 80, t)); // silt bank, wide enough to hide the 100 m grid notches
    const u = f.urban(x, z), hv = hash(Math.floor(x / 25), Math.floor(z / 25));
    const dg = Math.hypot(x - P.gulmarg[0], z - P.gulmarg[1]);
    // Muzaffarabad's quarters (same gate as the house blocks in build): dusty lanes and yards between the houses
    const muzK = x > -3500 && x < -400 && z > 10200 && z < 13400 ? smooth(.52, .7, (1 - smooth(450, 1080, t)) * (.45 + fbm(x * .0022 + 3, z * .0022, 2))) * .5 : 0;
    if (h < 90 && s < .14) { // valley floor: the paddy plots are drawn on top (build), this is bund and field earth under them
      mix(c, KS.bund, KS.paddy, .25 + hv * .25).multiplyScalar(.9);
      if (u > .2) { // town ground: lanes, kitchen gardens and roof-coloured plots, not grey
        const k = hash(Math.floor(x / 40) + 3, Math.floor(z / 40));
        KT.copy(k < .25 ? KS.lane : k < .65 ? KS.yard : k < .85 ? KS.roofR : KS.roofG);
        mix(c, c, KT, smooth(.2, .45, u));
      }
      mix(c, c, KS.scrub, smooth(55, 90, h));
      return muzK > 0 ? mix(c, c, KS.lane, muzK) : c;
    }
    // slopes: open ground is scrub (margs only on gentle ground); the forest floor goes dark wherever the trees stand
    // (same mask as tree()), so the cones read as one canopy with ragged edges; rock on steep faces
    const fm = fbm(x * .0015, z * .0015, 4) + (fbm(x * .01, z * .01, 2) - .5) * .25;
    // Takht-e-Sulaiman is wooded right down to the city; Gulmarg is an open meadow bowl ringed by a conifer belt
    const dS = Math.hypot(x - P.shankar[0], z - P.shankar[1]), hill = (1 - smooth(650, 900, dS)) * smooth(40, 70, h);
    const belt = smooth(720, 820, dg) * (1 - smooth(1400, 1700, dg));
    const forK = Math.max(hill, belt * smooth(95, 135, h) * (1 - smooth(.3, .45, s)) * (1 - smooth(880, 960, h)) * (.85 + fm * .3),
      smooth(.3, .38, fm) * smooth(95, 135, h) * (1 - smooth(830, 890, h)) * (1 - smooth(.3, .4, s)) * smooth(700, 820, dg) * smooth(1500, 2600, Math.hypot(x - P.srinagar[0], z - P.srinagar[1])));
    KT.copy(KS.scrub).lerp(KS.scrubS, smooth(.12, .3, s)); c.copy(KT);
    const margK = Math.max(smooth(800, 880, h) * (1 - smooth(1000, 1100, h)), (1 - smooth(.05, .1, s)) * smooth(420, 600, h)) * (1 - smooth(.14, .2, s));
    const ragged = fbm(x * .006, z * .006, 3);
    if (margK > 0) mix(c, c, ragged > .5 ? KS.marg2 : KS.marg, smooth(.25, .6, margK + (ragged - .5) * .8));
    if (h < 140) mix(c, c, KS.scrub, smooth(140, 60, h));
    if (forK > 0) { KT.copy(KS.forest).lerp(KS.forest2, Math.max(0, Math.min(1, fbm(x * .0025, z * .0025, 3) * 1.6 - .3))); mix(c, c, KT, forK); }
    c.multiplyScalar(.9 + hv * .2);
    mix(c, c, KS.gully, smooth(.55, .7, fbm(x * .003 + 9, z * .003, 3)) * .6);
    if (dg < 820) mix(c, c, H(0x82a24e), 1 - smooth(560, 820, dg));
    // scree fans at the foot of rock, then rock: faceted tone per cell (cells step with height too, so cliffs show
    // ledges rather than vertical streaks), darker crevices on ridged lines, only a touch of warm stone
    const rockK = smooth(.27, .5, s + (fbm(x * .004, z * .004, 2) - .5) * .14) + smooth(1000, 1200, h) * .4;
    if (s > .18) mix(c, c, KS.scree, smooth(.18, .3, s) * .4 * (1 - margK * .5) * (1 - forK * .7));
    if (s > .08 && h > 150) mix(c, c, KS.rock2, smooth(.62, .8, ridged(x * .0065 + 3, z * .0065, 3)) * .6 * (1 - forK)); // outcrops on the open slopes
    if (rockK > 0) {
      const cx = Math.floor(x / 55), cz = Math.floor(z / 55), cy = Math.floor(h / 36);
      KT.copy(hash(cx + cy * 17.3, cz) < .5 ? KS.rock : KS.rock2).multiplyScalar(.92 + hash(cx + 5, cz - cy * 7.1) * .16);
      if (ridged(x * .006, z * .006, 3) > .7) KT.multiplyScalar(.75);
      else if (hash(cx * 1.7 + cy, cz + 3) > .82) KT.lerp(KS.rockW, .3);
      mix(c, c, KT, Math.min(1, rockK));
    }
    // snow line: lower on faces turned from the sun, rock breaks through on ridges and steep ground
    const e = 60, gS = f.h(x + .55 * e, z - .65 * e) - f.h(x - .55 * e, z + .65 * e); // > 0: ground rises toward the sun, the face is shaded
    const snowLine = 820 + fbm(x * .0007, z * .0007) * 200 - 120 * smooth(0, 40, gS) + 40 * smooth(0, 40, -gS);
    if (h > snowLine - 60) {
      // broad, soft patches of thin snow over rock (low-frequency and smooth, so the 100 m vertex grid can't draw X shapes)
      const k = smooth(snowLine - 60, snowLine + 60, h) * (1 - smooth(.22, .4, s)), brk = smooth(.56, .72, fbm(x * .0011 + 7, z * .0011 - 2, 3)) * .3;
      KT.copy(KS.snow).lerp(KS.snowS, smooth(.15, .4, s)).lerp(KS.rock2, brk);
      mix(c, c, KT, k);
    }
    return muzK > 0 ? mix(c, c, KS.lane, muzK * (1 - smooth(.25, .4, s))) : c;
  },
  tree(x, z, h, s, r) {
    const f = field('kashmir'), P = f.P, dg = Math.hypot(x - P.gulmarg[0], z - P.gulmarg[1]);
    if (dg < 780) return null; // the open meadow bowl and its huts
    if (x > -3500 && x < -400 && z > 10200 && z < 13400 && f.riverT(x, z)[0] < 1100) return null; // Muzaffarabad's slopes are town
    const pine = (k = 1) => ({ type: 'cone', s: (14 + r() * 10) * k, c: r() < .5 ? 0x1d3622 : 0x2a4a2c });
    // Takht-e-Sulaiman: wooded from the city edge to the temple; Gulmarg: the conifer ring round the meadow
    if (Math.hypot(x - P.shankar[0], z - P.shankar[1]) < 820 && h > 45 && s < 1.1) return r() < .95 ? pine(.8) : null;
    if (dg < 1600 && h > 110 && h < 960 && s < 1) return r() < .95 ? pine() : null;
    if (h > 110 && h < 870 && s < 1) { // s is the gradient here: forest up to 45 degrees
      const m = fbm(x * .0015, z * .0015, 4) + (fbm(x * .01, z * .01, 2) - .5) * .25; // dense forest patches with ragged edges
      if (m > .37 && r() < .97) return pine();
      if (m > .3 && r() < .15) return { type: 'cone', s: 12 + r() * 8, c: 0x2a4a2c };
      return null;
    }
    return null;
  },
  treeCount: 13000, pineShape: 'pineL', terrTex: true, // the lighter 36-triangle pine, so the forest can be dense
  build(W) {
    const f = field('kashmir'), P = f.P, E = f.east, r = rng(901);
    const EV = [Math.cos(E), -Math.sin(E)], NV = [-Math.sin(E), -Math.cos(E)]; // real east and north as (x, z)
    const V3 = THREE.Vector3;
    const roofPick = () => { const k = r(); return k < .38 ? 0x4a6a50 : k < .62 ? 0x7a4232 : k < .88 ? 0x6e6a64 : 0x5e5a56; }; // weathered tin: green, rust, warm grey, dark (no blue: grey tin read lavender under the sky light)
    const wallPick = () => [0x9a5e44, 0xa8704e, 0xc8b89a, 0xb8a888][Math.floor(r() * 4)];
    // one house: walls on a plinth down to the lowest corner (so it can stand on a slope), pitched tin roof
    const house = (x, z, w, d, hh, rot, wall, roof, minG = 1.5) => {
      if (W.onPad(x, z, 40)) return false;
      const c = Math.cos(rot), s = Math.sin(rot); let lo = 1e9, hi = -1e9;
      for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const g = W.height(x + (a * w * c + b * d * s) / 2, z + (-a * w * s + b * d * c) / 2); lo = Math.min(lo, g); hi = Math.max(hi, g); }
      if (lo < minG) return false;
      const top = hi + hh;
      W.add('box', 'building', x, (lo - 2 + top) / 2, z, w, top - lo + 2, d, rot, wall, false);
      gable(W, x, top, z, w * 1.1, d * 1.15, 2.5 + d * .22, rot, roof);
      return true;
    };
    // ---------- towns ----------
    const discs = [['baramulla', 900, .8], ['sopore', 460, .45], ['uri', 420, .5], ['chakothi', 320, .45], ['awantipur', 300, .35]];
    // Baramulla's point sits in the gorge narrows; the town spreads upstream onto the valley flats, so centre it there
    const bd = Math.hypot(P.srinagar[0] - P.baramulla[0], P.srinagar[1] - P.baramulla[1]);
    const CEN = { baramulla: [P.baramulla[0] + (P.srinagar[0] - P.baramulla[0]) / bd * 700, P.baramulla[1] + (P.srinagar[1] - P.baramulla[1]) / bd * 700] };
    const inDisc = (x, z) => discs.some(([k, R]) => Math.hypot(x - (CEN[k] ?? P[k])[0], z - (CEN[k] ?? P[k])[1]) < R);
    const muzA = (x, z) => x > -3400 && x < -500 && z > 10300 && z < 13300;
    let n = 0;
    // scattered villages and the outer towns on a 70 m grid
    for (let a = -15000; a <= 15000; a += 70) for (let b = -15000; b <= 15000; b += 70) {
      const x = a + (r() - .5) * 30, z = b + (r() - .5) * 30, u = f.urban(x, z), rural = .016;
      if (r() > Math.max(u * .8, rural)) continue;
      if ((u > .3 && Math.hypot(x - P.srinagar[0], z - P.srinagar[1]) < 1400) || inDisc(x, z) || muzA(x, z)) continue;
      const g = W.height(x, z); if (g < 3 || g > 160 || W.slopeAt(x, z) > .18) continue;
      if (f.riverT(x, z)[0] < 25) continue;
      if (house(x, z, 11 + r() * 8, 9 + r() * 5, 6 + r() * (u > .5 ? 7 : 3), E + Math.floor(r() * 4) * Math.PI / 2 + (r() - .5) * .3, wallPick(), roofPick())) n++;
    }
    // Srinagar: the old city (u > .6) is terraced rows of 2-4 storey houses sharing walls along lanes, the lanes turned
    // at random per 150 m block; the outskirts keep a looser 34 m scatter
    { const [sx, sz] = P.srinagar, okAt = (x, z) => W.height(x, z) >= 1.5 && W.slopeAt(x, z) <= .22 && f.riverT(x, z)[0] >= 30 && f.lakeQ(x, z) >= 1.3;
      for (let a = sx - 1400; a <= sx + 1400; a += 150) for (let b = sz - 1400; b <= sz + 1400; b += 150) {
        const bx = a + 75, bz = b + 75; if (f.urban(bx, bz) < .5) continue;
        const rot = E + Math.floor(r() * 4) * Math.PI / 2 + (r() - .5) * .9, ux = Math.sin(rot), uz = Math.cos(rot), vx = uz, vz = -ux;
        for (let ln = -66; ln <= 66; ln += 24) { // rows of houses back to back across each lane
          let along = -75 + r() * 6;
          while (along < 75) {
            const nG = 2 + Math.floor(r() * 2);
            for (let k = 0; k < nG && along < 75; k++) {
              const w = 8 + r() * 5, d = 10 + r() * 5, x = bx + ux * (along + w / 2) + vx * ln, z = bz + uz * (along + w / 2) + vz * ln;
              along += w;
              if (f.urban(x, z) <= .6 || !okAt(x, z)) continue;
              if (house(x, z, w, d, 7 + Math.floor(r() * 3) * 3.2 + r() * 1.5, rot + Math.PI / 2, wallPick(), roofPick())) n++;
            }
            along += 4 + r() * 5;
          }
        }
      }
      for (let a = sx - 1400; a <= sx + 1400; a += 34) for (let b = sz - 1400; b <= sz + 1400; b += 34) {
        const x = a + (r() - .5) * 16, z = b + (r() - .5) * 16, u = f.urban(x, z);
        if (u <= .3 || u > .6 || r() > Math.min(.95, u * 1.25) || !okAt(x, z)) continue;
        const k = .7 + r() * .6;
        if (house(x, z, (10 + r() * 8) * k, (9 + r() * 5) * k, 7 + r() * 6, E + Math.floor(r() * 4) * Math.PI / 2 + (r() - .5) * .2, wallPick(), roofPick())) n++;
      }
    }
    // the outer towns, terraced up the gorge sides at Uri and Chakothi
    for (const [k, R, p] of discs) {
      const [cx, cz] = CEN[k] ?? P[k], gorge = k === 'uri' || k === 'chakothi' || k === 'baramulla';
      for (let a = cx - R; a <= cx + R; a += 38) for (let b = cz - R; b <= cz + R; b += 38) {
        const x = a + (r() - .5) * 14, z = b + (r() - .5) * 14, d = Math.hypot(x - cx, z - cz);
        if (r() > p * (1 - smooth(R * .35, R, d)) * (.7 + .6 * fbm(x * .004, z * .004, 2))) continue;
        const g = W.height(x, z); if (g < 3 || W.slopeAt(x, z) > (gorge ? .34 : .2) || f.riverT(x, z)[0] < 22) continue;
        if (house(x, z, 10 + r() * 7, 8 + r() * 5, 6 + r() * 6, E + Math.floor(r() * 4) * Math.PI / 2 + (r() - .5) * .3, wallPick(), roofPick())) n++;
      }
    }
    // Muzaffarabad climbs both banks of the Neelum above its confluence with the Jhelum (the airbase sits on the flats):
    // rows of 2-4 storey houses along lanes that follow the contours, in earth tones (beige, ochre, grey concrete),
    // mostly flat concrete roofs darker than the walls, some pitched tin
    { let m = 0;
      const MW = [0x9a8668, 0x8e7452, 0x86807a, 0x7e6c56, 0xa08a6a, 0x8a6e52, 0x948a7c];
      const flatHouse = (x, z, w, d, hh, rot, wall, roof) => {
        if (W.onPad(x, z, 40)) return false;
        const c = Math.cos(rot), s = Math.sin(rot); let lo = 1e9, hi = -1e9;
        for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const g = W.height(x + (a * w * c + b * d * s) / 2, z + (-a * w * s + b * d * c) / 2); lo = Math.min(lo, g); hi = Math.max(hi, g); }
        if (lo < 3) return false;
        const top = hi + hh;
        W.add('box', 'building', x, (lo - 2 + top) / 2, z, w, top - lo + 2, d, rot, wall, false);
        W.add('box', 'stone', x, top + .35, z, w + .5, .7, d + .5, rot, roof, false);
        return true;
      };
      const blocks = []; for (let a = -3400; a <= -500; a += 100) for (let b = 10300; b <= 13300; b += 100) blocks.push([a, b, r()]);
      blocks.sort((p, q) => p[2] - q[2]); // in random order, so the house cap thins the whole town evenly
      for (const [a, b] of blocks) {
        const bx = a + 50 + (r() - .5) * 30, bz = b + 50 + (r() - .5) * 30, [t0] = f.riverT(bx, bz);
        if (t0 > 1080 || (1 - smooth(450, 1080, t0)) * (.45 + fbm(bx * .0022 + 3, bz * .0022, 2)) < .6) continue; // contiguous quarters, thinning upslope
        const gx = W.height(bx + 25, bz) - W.height(bx - 25, bz), gz = W.height(bx, bz + 25) - W.height(bx, bz - 25);
        const rot = Math.hypot(gx, gz) > 4 ? Math.atan2(gx, gz) + Math.PI / 2 + (r() - .5) * .2 : E + Math.floor(r() * 4) * Math.PI / 2 + (r() - .5) * .3;
        const ux = Math.sin(rot), uz = Math.cos(rot), vx = uz, vz = -ux;
        for (let ln = -40; ln <= 40; ln += 20 + r() * 6) { // rows across the block, a lane or terrace step between them
          let along = -50 + r() * 8;
          while (along < 50) {
            const nG = 2 + Math.floor(r() * 3);
            for (let k = 0; k < nG && along < 50; k++) {
              const w = 12 + r() * 6, d = 12 + r() * 4, x = bx + ux * (along + w / 2) + vx * ln, z = bz + uz * (along + w / 2) + vz * ln;
              along += w + .4;
              const [t] = f.riverT(x, z), g = W.height(x, z);
              if (t < 22 || t > 1080 || g < 3 || g > 660 || W.slopeAt(x, z) > .5 || r() < .08) continue;
              const hh = 6.5 + Math.floor(r() * 3) * 3.2 + r(), wall = MW[Math.floor(r() * MW.length)];
              if (r() < .62) { KT.setHex(wall).multiplyScalar(.62 + r() * .1); if (flatHouse(x, z, w, d, hh, rot + Math.PI / 2, wall, KT.getHex())) m++; }
              else if (house(x, z, w, d, hh, rot + Math.PI / 2, wall, r() < .5 ? 0x4a5e4a : r() < .6 ? 0x6a6e70 : 0x6e4a3a)) m++;
            }
            along += 3 + r() * 8;
          }
        }
        if (m > 3200) break;
      }
      // a few 4-5 storey concrete blocks by the confluence
      for (let k = 0; k < 40; k++) {
        const x = -1400 + (r() - .5) * 1100, z = 12000 + (r() - .5) * 900, [t] = f.riverT(x, z), g = W.height(x, z);
        if (t < 30 || g < 3 || W.slopeAt(x, z) > .15 || W.onPad(x, z, 60)) continue;
        const hh = 14 + Math.floor(r() * 2) * 3.4, w = 18 + r() * 10, d = 13 + r() * 5, rot = E + Math.floor(r() * 2) * Math.PI / 2;
        W.add('box', 'building', x, g + hh / 2 - 2, z, w, hh + 4, d, rot, r() < .5 ? 0xb4aa98 : 0xa49c8e, false); W.add('box', 'stone', x, g + hh + .3, z, w + .6, .6, d + .6, rot, 0x6a665e, false); m++;
      }
      n += m;
    }
    // Jhelum riverside row in Srinagar: tall timber houses with balconies over the water, both banks
    const jSeg = f.segs.filter(s => s[5] === 'Jhelum' && Math.hypot((s[0] + s[2]) / 2 - P.srinagar[0], (s[1] + s[3]) / 2 - P.srinagar[1]) < 1300);
    for (const s of jSeg) {
      const dx = s[2] - s[0], dz = s[3] - s[1], l = Math.hypot(dx, dz) || 1, rot = Math.atan2(dx, dz) + Math.PI / 2;
      for (const side of [-1, 1]) for (let d = 5; d < l; d += 10) { // a continuous ghat frontage: houses touching, dark timber
        const off = s[4] / 2 + 16, x = s[0] + dx / l * d - dz / l * off * side, z = s[1] + dz / l * d + dx / l * off * side;
        const hh = 10 + Math.floor(r() * 3) * 3.4;
        if (house(x, z, 10.4, 15, hh, rot, r() < .7 ? 0x6a4a30 : 0x7a5a3e, roofPick(), .2)) {
          const g = W.height(x, z); W.add('box', 'stone', x - dz / l * 8.2 * side, g + hh - 3, z + dx / l * 8.2 * side, 8, 1, 2, rot + Math.PI / 2, 0x5a3e28, false); n++;
        }
      }
    }
    // kadals: seven timber-and-stone bridges across the Jhelum through Srinagar
    { for (let q = 0; q < Math.min(7, jSeg.length); q++) { const s = jSeg[Math.floor((q + .5) * jSeg.length / Math.min(7, jSeg.length))]; bridge(W, f, (s[0] + s[2]) / 2, (s[1] + s[3]) / 2, { deck: 8, ramp: 26, width: 11, piers: 4, color: 0x7a6450, pierColor: 0x8a8070 }); }
      for (const k of ['baramulla', 'uri', 'chakothi']) bridge(W, f, P[k][0], P[k][1], { deck: 14, ramp: 40, width: 12, piers: k === 'baramulla' ? 5 : 3, color: 0x7a7470 });
      bridge(W, f, -1900, 11980, { deck: 14, ramp: 40, width: 12, piers: 3, color: 0x8a8478 }); // Muzaffarabad, over the Neelum
    }
    // ---------- shrines ----------
    // Jamia Masjid: brick courtyard with four pagoda-roofed gate pavilions
    { const [hx, hz] = P.harip, x = hx + EV[0] * 250 - NV[0] * 280, z = hz + EV[1] * 250 - NV[1] * 280, g = W.height(x, z), S = 120;
      W.add('box', 'stone', x, g + .6, z, S - 8, 1.2, S - 8, E, 0x6f8a46, false);
      for (let k = 0; k < 4; k++) {
        const a = E + k * Math.PI / 2, ox = Math.cos(a) * S / 2, oz = -Math.sin(a) * S / 2;
        W.add('box', 'building', x + ox, g + 6, z + oz, 8, 14, S, a, 0x9a5a40);
        const big = k === 2, pw = big ? 34 : 24;
        W.add('box', 'building', x + ox, g + 9, z + oz, pw, 20, pw, a, 0x9a5a40);
        pagodaRoof(W, x + ox, g + 19, z + oz, pw * 1.3, 3, a, 0x3a4a3a);
      }
    }
    // Khanqah-e-Moula: a timber hall on the Jhelum bank with a tiered roof
    if (jSeg.length) { const s = jSeg[Math.floor(jSeg.length * .6)], dx = s[2] - s[0], dz = s[3] - s[1], l = Math.hypot(dx, dz) || 1, off = s[4] / 2 + 40;
      const x = (s[0] + s[2]) / 2 - dz / l * off, z = (s[1] + s[3]) / 2 + dx / l * off, g = W.height(x, z), rot = Math.atan2(dx, dz);
      W.add('box', 'stone', x, g + 2, z, 40, 4, 34, rot, 0x8a7a68); W.add('box', 'building', x, g + 11, z, 32, 14, 26, rot, 0x6a4a30);
      pagodaRoof(W, x, g + 18, z, 38, 3, rot, 0x3e4a3a, 0x5a3e28);
    }
    // ---------- Dal Lake ----------
    { const [lx, lz] = f.G.lakes[0];
      // the real shore, found by walking out from the centre along each bearing
      const shore = a => { let d = 30; while (d < 900 && W.height(lx + Math.sin(a) * d, lz + Math.cos(a) * d) < -.5) d += 8; return d; };
      const bearOf = v => Math.atan2(v[0], v[1]);
      const dirS = bearOf([-NV[0], -NV[1]]), dirW = bearOf([-EV[0], -EV[1]]), dirE = bearOf(EV), dirNW = bearOf([NV[0] - EV[0], NV[1] - EV[1]]), dirNE = bearOf([NV[0] + EV[0], NV[1] + EV[1]]);
      // houseboats moored in three rows along the south (Boulevard) and west shores, bows to the shore
      let boats = 0;
      let a0 = dirW, a1 = dirS; if (a1 < a0) a1 += Math.PI * 2;
      for (let row = 0; row < 3; row++) for (let a = a0 - .3; a < a1 + .6 && boats < 90; a += .05 + row * .006) {
        const R = shore(a) - 22 - row * 42, x = lx + Math.sin(a) * R, z = lz + Math.cos(a) * R;
        if (W.height(x, z) > -1 || W.height(x - Math.sin(a) * 18, z - Math.cos(a) * 18) > -1 || R < 60) continue;
        const rot = a, y = .6;
        W.add('box', 'stone', x, y, z, 6, 2.4, 32, rot, 0x5a3a24, false);
        W.add('box', 'building', x - Math.sin(a) * 2, y + 3, z - Math.cos(a) * 2, 5, 3.6, 22, rot, 0x8a5a34, false);
        gable(W, x - Math.sin(a) * 2, y + 4.8, z - Math.cos(a) * 2, 23, 6, 2, rot + Math.PI / 2, 0xe0d4b8);
        W.add('box', 'cloth', x + Math.sin(a) * 12, y + 1.8, z + Math.cos(a) * 12, 5.6, 1.2, 4, rot, r() < .5 ? 0xc83a2a : 0x2a7a4a, false);
        boats++;
      }
      // the Boulevard along the south shore, lined with poplars
      for (let a = dirS - 1.1; a < dirS + .9; a += .03) {
        const R = shore(a) + 24, x = lx + Math.sin(a) * R, z = lz + Math.cos(a) * R, g = W.height(x, z); if (g < 1) continue;
        W.add('box', 'stone', x, g + .4, z, 12, 1, R * .034, a + Math.PI / 2, 0x6a6560, false);
        const xp = lx + Math.sin(a) * (R + 12), zp = lz + Math.cos(a) * (R + 12); W.add('coneT', 'leaf', xp, W.height(xp, zp) + 9, zp, 4, 22, 4, 0, 0x6a8a3a, false);
      }
      // floating gardens and the Char Chinari islet
      for (let k = 0; k < 25; k++) {
        const a = dirNE + (r() - .5) * 1.6, R = shore(a) * (.35 + r() * .5), x = lx + Math.sin(a) * R, z = lz + Math.cos(a) * R;
        if (W.height(x, z) > -1) continue;
        W.add('cylLo', 'leaf', x, .3, z, 30 + r() * 30, .8, 18 + r() * 16, r() * 3, r() < .5 ? 0x5f8a3a : 0x6f9a44, false);
      }
      { const x = lx + Math.sin(dirE) * 60, z = lz + Math.cos(dirE) * 60;
        W.add('cyl', 'leaf', x, .4, z, 46, 2, 46, 0, 0x6a8a3e, false);
        for (let k = 0; k < 4; k++) W.add('broad', 'tree', x + Math.cos(k * 1.57 + .4) * 15, 9, z + Math.sin(k * 1.57 + .4) * 15, 15, 17, 15, k, 0xc85a22, false); }
      // shikaras across the lake
      { const pts = []; for (let k = 0; k <= 40; k++) { const a = k / 40 * Math.PI * 2, R = shore(a) * .55; pts.push([lx + Math.sin(a) * R, lz + Math.cos(a) * R, 120]); }
        riverBoats(W, { pts }, 14, 41, 'skiff'); }
      // Hazratbal on the north-west shore: white marble dome and one minaret
      { const R = shore(dirNW) + 70, x = lx + Math.sin(dirNW) * R, z = lz + Math.cos(dirNW) * R, g = W.height(x, z);
        W.add('box', 'building', x, g + 8, z, 56, 16, 34, E, 0xf2f0ea);
        W.add('cyl', 'stone', x, g + 19, z, 16, 6, 16, 0, 0xf2f0ea); W.add('sphere', 'stone', x, g + 27, z, 22, 20, 22, 0, 0xf6f4ee);
        W.add('cylLo', 'gold', x, g + 39, z, .8, 6, .8, 0, 0xffffff, false);
        W.add('cyl', 'stone', x + EV[0] * 40, g + 20, z + EV[1] * 40, 4.4, 40, 4.4, 0, 0xf2f0ea); W.add('cone', 'stone', x + EV[0] * 40, g + 43, z + EV[1] * 40, 5, 7, 5, 0, 0x8a9a8a, false);
      }
      // Mughal gardens (Nishat, Shalimar): terraces rising from the east shore, a water channel down the middle, chinar rows
      for (const [a0, nT] of [[dirE, 7], [dirNE + .25, 6]]) {
        const R0 = shore(a0) + 30, ux = Math.sin(a0), uz = Math.cos(a0), rot = a0;
        const base = Math.max(2, W.height(lx + ux * R0, lz + uz * R0));
        for (let k = 0; k < nT; k++) {
          const R = R0 + 15 + k * 30, x = lx + ux * R, z = lz + uz * R, top = Math.max(base + 2 + k * 4, W.height(x, z) + 1);
          let lo = 1e9; for (const o of [-40, 40]) lo = Math.min(lo, W.height(x + uz * o, z - ux * o));
          W.add('box', 'stone', x, (lo - 2 + top) / 2, z, 84, top - lo + 2, 30, rot, 0x9a8a70);
          W.add('box', 'leaf', x, top + .3, z, 78, .6, 25, rot, k % 2 ? 0x6a9a44 : 0x5f8f3e, false);
          W.add('box', 'stone', x, top + .5, z, 6, .6, 30, rot, 0x6aa8c0, false);
          for (const o of [-34, 34]) for (const v of [-9, 5]) W.add('broad', 'tree', x + uz * o + ux * v, top + 8, z - ux * o + uz * v, 11, 15, 11, k + o, 0xa8501e, false);
          if (k === nT - 1) { W.add('box', 'building', x, top + 4, z, 14, 8, 12, rot, 0xd8c8a8, false); pagodaRoof(W, x, top + 8, z, 17, 2, rot); }
        }
      }
    }
    // Hari Parbat fort along its summit; Shankaracharya temple on Takht-e-Sulaiman
    { const [x, z] = P.harip;
      for (let k = 0; k < 4; k++) { const a = E + k * Math.PI / 2;
        for (let j = -1; j <= 1; j++) { const px = x + Math.cos(a) * 60 + Math.sin(a) * j * 40, pz = z - Math.sin(a) * 60 + Math.cos(a) * j * 40, g = W.height(px, pz); W.add('box', 'stone', px, g + 5, pz, 42, 16, 6, a + Math.PI / 2, 0xb8a888); }
        const bx = x + Math.cos(a + .785) * 85, bz = z - Math.sin(a + .785) * 85; W.add('cyl', 'stone', bx, W.height(bx, bz) + 9, bz, 14, 24, 14, 0, 0xa89878); }
      const g = W.height(x, z); W.add('box', 'stone', x, g + 12, z, 30, 24, 22, E, 0xc0b090); W.add('box', 'stone', x, g + 25, z, 32, 2, 24, E, 0x8a7a68, false);
    }
    { const [x, z] = P.shankar, g = W.height(x, z);
      W.add('cylLo', 'stone', x, g + 3, z, 38, 10, 38, Math.PI / 8, 0xc0b6a2); W.add('cylLo', 'stone', x, g + 10, z, 24, 6, 24, Math.PI / 8, 0xb0a690);
      W.add('box', 'stone', x, g + 16, z, 11, 10, 11, E, 0x8a8070); W.add('pyr', 'stone', x, g + 29, z, 12, 18, 12, E, 0x6a6a66); W.add('cylLo', 'gold', x, g + 40, z, .8, 5, .8, 0, 0xffffff, false);
    }
    // ---------- valley floor: paddy plots on a grid turned along the Jhelum, with bunds between them ----------
    { const ang = Math.atan2(P.baramulla[0] - P.srinagar[0], P.baramulla[1] - P.srinagar[1]), ca = Math.cos(ang), sa = Math.sin(ang);
      const gap = 3.5, chunks = new Map();
      const cols = [[KS.paddy, .42], [KS.paddy2, .3], [H(0x84a648), .13], [KS.flood, .05], [KS.mustard, .04], [KS.earth, .06]];
      const lift = .5, GND = new THREE.Color().copy(KS.bund).lerp(KS.paddy, .38).multiplyScalar(.93), bundRows = [];
      // field blocks: a jittered 400 m grid of seeds, each owning its Voronoi cell, so block edges wander; every block has its
      // own plot size (40-80 m on each axis), its own turn (+-12 deg about the local river line) and its own grid origin,
      // so no bund runs on from one block into the next; plots straddling a block edge are cut back to the half that fits
      const BS = 400, seedOf = new Map();
      const seed = (bi, bj) => { const q = bi * 1000 + bj; let o = seedOf.get(q); if (!o) seedOf.set(q, o = [(bi + .5 + (hash(bi * 1.7 + .2, bj * .9 - .4) - .5) * .7) * BS, (bj + .5 + (hash(bi * .8 - 3.1, bj * 1.3 + .6) - .5) * .7) * BS]); return o; };
      const intrude = (bi, bj, px, pz) => { // how far (m) a point lies past its block's Voronoi edge (<= 0: inside)
        const [ox, oz] = seed(bi, bj), d0 = (px - ox) ** 2 + (pz - oz) ** 2; let m = -1e9;
        for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { if (!di && !dj) continue; const [nx, nz] = seed(bi + di, bj + dj), sep = Math.hypot(nx - ox, nz - oz); m = Math.max(m, (d0 - (px - nx) ** 2 - (pz - nz) ** 2) / (2 * sep)); }
        return m;
      };
      const nB = Math.ceil(15200 / BS);
      for (let bi = -nB; bi < nB; bi++) for (let bj = -nB; bj < nB; bj++) {
        const [sx, sz] = seed(bi, bj);
        let any = false; for (const [ox, oz] of [[0, 0], [220, 0], [-220, 0], [0, 220], [0, -220]]) { const g = W.height(sx + ox, sz + oz); if (g >= 3 && g <= 96) { any = true; break; } }
        if (!any) continue;
        const rs = f.riverT(sx, sz)[2]; let dA = 0;
        if (rs) { dA = Math.atan2(rs[2] - rs[0], rs[3] - rs[1]) - ang; dA -= Math.PI / 2 * Math.round(dA / (Math.PI / 2)); }
        const ba = ang + dA * .7 + (hash(bi + .3, bj - .7) - .5) * .42, cb = Math.cos(ba), sb = Math.sin(ba);
        const PW = 40 + hash(bi - 1.3, bj + 2.2) * 40, PD = 40 + hash(bi + 4.1, bj - .9) * 40, ou0 = hash(bi * .3, bj * 1.9) * PW, ov0 = hash(bi * 2.1, bj * .4) * PD;
        const nI = Math.ceil(380 / PW), nJ = Math.ceil(380 / PD);
        for (let ii = -nI; ii <= nI; ii++) for (let jj = -nJ; jj <= nJ; jj++) {
          // each row of plots slides along by a random part of a plot, so the cross bunds do not line up from row to row
          const u = ou0 + (ii + hash(bi * 3.1 + jj, bj - .5) * .8) * PW, v = ov0 + jj * PD, x = sx + u * cb + v * sb, z = sz - u * sb + v * cb;
          if (Math.abs(x) > 15200 || Math.abs(z) > 15200 || intrude(bi, bj, x, z) > 0) continue;
          const g = W.height(x, z); if (g < 3 || g > 96 || f.lakeQ(x, z) < 1.6) continue;
          const sl = W.slopeAt(x, z), ur = f.urban(x, z), [rt] = f.riverT(x, z);
          if (sl > .11 || ur > .22 || rt < 45 || W.onPad(x, z, 60)) continue;
          const i = bi * 97 + ii, j = bj * 89 + jj; // per-plot hash keys
          // fade into the ground colour toward the edge of the field area, so there is no plate edge against the land
          const lq = f.lakeQ(x, z), edge = smooth(.11, .06, sl) * smooth(96, 78, g) * smooth(.22, .14, ur) * smooth(45, 80, rt) * smooth(1.6, 2.4, lq);
          const k = hash(i * 1.37, j * .91);
          let cc = null, acc = 0; for (const [c0, p] of cols) { acc += p; if (k < acc) { cc = c0; break; } } cc ??= KS.paddy;
          if (fbm(x * .0012 + 4, z * .0012, 3) < .3 && hash(i + 9, j) < .6) cc = KS.earth; // fallow
          if (Math.hypot(x - P.awantipur[0], z - P.awantipur[1]) < 2600 && hash(i, j + 7) < .35) cc = KS.saffron; // Pampore saffron
          KT.copy(cc).multiplyScalar(.91 + hash(i + 3, j) * .12).lerp(KS.bund, .12 + .2 * fbm(x * .002, z * .002, 2)).lerp(GND, 1 - edge * .85);
          const key = Math.floor(x / 4000) * 100 + Math.floor(z / 4000);
          let ch = chunks.get(key); if (!ch) chunks.set(key, ch = { p: [], c: [] });
          // each plot a little smaller than its cell (bunds of varying width), shifted within the slack; some cells are
          // split into two strips of different crops; about one in five is a trapezoid
          const fu = .84 + hash(i - 2, j + 5) * .16, fv = .84 + hash(i + 6, j - 1) * .16;
          const hu = (PW / 2 - gap / 2) * fu, hv = (PD / 2 - gap / 2) * fv, ou = (PW / 2 - gap / 2 - hu) * (hash(i, j - 3) - .5), ov = (PD / 2 - gap / 2 - hv) * (hash(i - 5, j) - .5);
          const sp = hash(i + .5, j + .25), C2 = KT.clone(), tz = hash(i - 3.3, j + 1.7), tw = tz < .2 ? (tz < .1 ? 1 : -1) * hu * .28 : 0;
          if (sp < .4) { const k2 = hash(i - 7, j + 2), c2 = k2 < .5 ? KS.paddy2 : k2 < .75 ? KS.paddy : k2 < .9 ? KS.earth : KS.mustard; C2.copy(c2).multiplyScalar(.92 + k2 * .1).lerp(KS.bund, .15).lerp(GND, 1 - edge * .85); }
          let quads = sp < .25 ? [[-hu, -hv, -1.5, hv, KT], [1.5, -hv, hu, hv, C2]] : sp < .4 ? [[-hu, -hv, hu, -1.2, KT], [-hu, 1.2, hu, hv, C2]] : [[-hu, -hv, hu, hv, KT]];
          const toW = (a, b) => [x + a * cb + b * sb, z - a * sb + b * cb];
          const fits = (a0, b0, a1, b1) => [[a0, b0], [a1, b0], [a1, b1], [a0, b1]].every(([a, b]) => { const [px, pz] = toW(a + ou, b + ov); return intrude(bi, bj, px, pz) < 3; });
          if (!fits(-hu, -hv, hu, hv)) { // straddles the block edge: keep the half (or quarter) on this side, as one crop
            const cand = [[-hu, -hv, -1.5, hv], [1.5, -hv, hu, hv], [-hu, -hv, hu, -1.2], [-hu, 1.2, hu, hv], [-hu, -hv, -1.5, -1.2], [1.5, -hv, hu, -1.2], [-hu, 1.2, -1.5, hv], [1.5, 1.2, hu, hv]].find(q => fits(...q));
            if (!cand) continue;
            quads = [[...cand, KT]];
          }
          for (const [a0, b0, a1, b1, cq] of quads) {
            const sh = b1 > 0 ? tw : 0; // trapezoid: pull the far edge in (or out) a little
            const cs = [[a0, b0], [a1, b0], [a1 - sh * Math.sign(a1), b1], [a0 - sh * Math.sign(a0), b1]].map(([a, b]) => { const [px, pz] = toW(a + ou, b + ov); return [px, W.height(px, pz) + lift, pz]; });
            for (const q of [0, 2, 1, 0, 3, 2]) { ch.p.push(...cs[q]); ch.c.push(cq.r, cq.g, cq.b); }
          }
          // willows and poplars along every 4th bund, in some field blocks
          if ((ii & 3) === 0 && edge > .5 && hash(bi + 1.1, bj * 1.3) < .3) bundRows.push([x - (PW / 2) * cb, z + (PW / 2) * sb, hash(i, j), sb, cb]);
        }
      }
      for (const [x, z, hq, bs, bc] of bundRows.slice(0, 900)) for (const o of [-10, 10]) {
        const px = x + o * bs, pz = z + o * bc, g = W.height(px, pz); if (g < 3) continue;
        if (hq < .55) W.add('coneT', 'leaf', px, g + 8, pz, 4.5, 20, 4.5, 0, hq < .3 ? 0x5e7e34 : 0x6a8a3a, false); // poplar
        else W.add('blob', 'leaf', px, g + 3.5, pz, 8, 6, 8, 0, 0x5e7a3c, false); // willow
      }
      let ci = 0;
      for (const ch of chunks.values()) {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ch.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(ch.c, 3)); g.computeVertexNormals();
        W.geo(g, 'leaf', 0xfeff00 + (ci++));
      }
      // Lombardy poplar lines along the Jhelum and the canal banks
      for (const s of f.segs) {
        if (s[5] !== 'Jhelum') continue;
        const dx = s[2] - s[0], dz = s[3] - s[1], l = Math.hypot(dx, dz) || 1;
        for (const side of [-1, 1]) for (let d = 0; d < l; d += 24) {
          const off = s[4] / 2 + 70, x = s[0] + dx / l * d - dz / l * off * side, z = s[1] + dz / l * d + dx / l * off * side, g = W.height(x, z);
          if (g < 3 || g > 80 || W.slopeAt(x, z) > .1 || f.urban(x, z) > .3 || hash(Math.floor(x / 300), Math.floor(z / 300)) < .35) continue;
          W.add('coneT', 'leaf', x, g + 9, z, 4.5, 22, 4.5, 0, r() < .5 ? 0x6a8a3a : 0x5e7e34, false);
        }
      }
      // chinar groves round the towns
      for (const k of ['srinagar', 'baramulla', 'sopore', 'awantipur']) for (let q = 0; q < 70; q++) {
        const a = r() * 6.28, d = 500 + r() * 900, x = P[k][0] + Math.cos(a) * d, z = P[k][1] + Math.sin(a) * d, g = W.height(x, z);
        if (g < 3 || g > 90 || f.riverT(x, z)[0] < 30 || W.slopeAt(x, z) > .12) continue;
        for (let j = 0; j < 4; j++) { const px = x + (r() - .5) * 60, pz = z + (r() - .5) * 60, gp = W.height(px, pz); if (gp > 3) W.add('broad', 'tree', px, gp + 8, pz, 16 + r() * 6, 18, 16 + r() * 6, r() * 6, 0xa8501e, false); }
      }
      // Sopore's apple orchards: rows of small round trees
      { const [ox, oz] = P.sopore;
        for (let i = -26; i <= 26; i++) for (let j = -28; j <= 28; j++) {
          const u = i * 30, v = j * 17, x = ox + 700 * ca + u * ca + v * sa, z = oz - 700 * sa - u * sa + v * ca, g = W.height(x, z);
          if (g < 3 || g > 90 || W.slopeAt(x, z) > .1 || f.riverT(x, z)[0] < 30 || f.urban(x, z) > .2 || hash(Math.floor(i / 5), Math.floor(j / 6)) < .25) continue;
          W.add('blob', 'leaf', x, g + 3.5, z, 7, 6, 7, 0, hash(i, j) < .2 ? 0x7a7a30 : 0x5a8a34, false);
        }
      }
    }
    // ---------- the gorges and the mountains ----------
    // Kaman Aman Setu: the white truss bridge at the crossing
    { const b = bridge(W, f, P.kaman[0], P.kaman[1], { deck: 12, ramp: 20, width: 9, piers: 2, color: 0xe8e8e0 });
      if (b) { const { cx, cz, rot, L } = b, ax = Math.sin(rot), az = Math.cos(rot), px = Math.cos(rot), pz = -Math.sin(rot);
        for (const sd of [-4.5, 4.5]) { const ox = px * sd, oz = pz * sd;
          beam(W, new V3(cx - ax * L * .4 + ox, 20, cz - az * L * .4 + oz), new V3(cx + ax * L * .4 + ox, 20, cz + az * L * .4 + oz), .8, 0xe8e8e0);
          for (let k = 0; k <= 10; k++) { const t = (k / 10 - .5) * L * .8, t2 = ((k + 1) / 10 - .5) * L * .8;
            beam(W, new V3(cx + ax * t + ox, 13, cz + az * t + oz), new V3(cx + ax * t + ox, 20, cz + az * t + oz), .5, 0xe8e8e0);
            if (k < 10) beam(W, new V3(cx + ax * t + ox, 13, cz + az * t + oz), new V3(cx + ax * t2 + ox, 20, cz + az * t2 + oz), .4, 0xe8e8e0); } }
      } }
    // Uri hydro barrage
    { const [x, z] = P.uri; bridge(W, f, x + 900, z - 500, { deck: 18, ramp: 20, width: 30, piers: 5, color: 0x9a948a }); }
    // Gulmarg: huts round the meadow bowl and the gondola up to the snow ridge
    { const [x, z] = P.gulmarg;
      for (let k = 0; k < 22; k++) { const a = k * .29 + (r() - .5) * .2, R = 620 + r() * 120, px = x + Math.cos(a) * R, pz = z + Math.sin(a) * R; house(px, pz, 14, 10, 6, a, 0x8a5a3a, r() < .7 ? 0x3f6a4a : 0x8a3a2e); }
      let best = null, bh = -1;
      for (let a = 0; a < 6.28; a += .1) for (let d = 1800; d <= 3600; d += 200) { const px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, h = W.height(px, pz); if (h > bh && Math.abs(px) < 14000 && Math.abs(pz) < 14000) { bh = h; best = [px, pz]; } }
      const sx0 = x + (best[0] - x) * .25, sz0 = z + (best[1] - z) * .25; let prev = null;
      W._gondola = [Math.round((sx0 + best[0]) / 2), Math.round((sz0 + best[1]) / 2)];
      for (let k = 0; k < 12; k++) {
        const t = k / 11, px = lerp(sx0, best[0], t), pz = lerp(sz0, best[1], t), g = W.height(px, pz), top = g + 22;
        W.add('box', 'metal', px, g + 11, pz, 2, 22, 2, 0, 0x9aa0a6, false); W.add('box', 'metal', px, top, pz, 10, 1, 1.2, Math.atan2(best[0] - x, best[1] - z) + Math.PI / 2, 0x9aa0a6, false);
        const cur = new V3(px, top, pz); if (prev) beam(W, prev, cur, 1.5, 0x3a3e42); prev = cur;
        if (k === 0 || k === 11) { W.add('box', 'building', px, g + 5, pz, 22, 10, 16, 0, 0xb8a888); gable(W, px, g + 10, pz, 24, 18, 5, 0, 0x7a8088); }
      }
    }
    // gorge mist: a chain of large, faint, overlapping puffs laid along the river through each gorge, below the ridgelines,
    // so they merge into one soft band (the concept art's mist between the ridges); a thin band over Wular
    { const puffs = [], sheets = [];
      const chain = (cx, cz, R, nP, up = 0) => {
        const near = f.segs.filter(s => Math.hypot((s[0] + s[2]) / 2 - cx, (s[1] + s[3]) / 2 - cz) < R);
        if (!near.length) return;
        // order the river points along the gorge's main axis, then walk them at even spacing
        const pts = near.map(s => [(s[0] + s[2]) / 2, (s[1] + s[3]) / 2]);
        const [ax, az] = [pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1]], al = Math.hypot(ax, az) || 1;
        pts.sort((p, q) => (p[0] * ax + p[1] * az) - (q[0] * ax + q[1] * az));
        for (let k = 0; k < nP; k++) {
          const [x0, z0] = pts[Math.min(pts.length - 1, Math.floor((k + .5) / nP * pts.length))];
          const x = x0 + (r() - .5) * 120, z = z0 + (r() - .5) * 120;
          const g0 = Math.max(0, W.height(x0, z0));
          // a lying sheet (reads as a band from above) and an upright puff (reads from inside the gorge)
          sheets.push([x, g0 + 70 + up + r() * 70, z, 650 + r() * 300, 380 + r() * 180, .26 + r() * .08]);
          puffs.push([x + (r() - .5) * 200, g0 + 50 + up + r() * 60, z + (r() - .5) * 200, 420 + r() * 280, 90 + r() * 50 + up * .5, .16 + r() * .06]);
        }
      };
      chain(P.uri[0], P.uri[1], 1800, 11); chain(P.chakothi[0], P.chakothi[1], 1700, 10, 80); chain(P.kaman[0], P.kaman[1], 1100, 7);
      chain(P.tithwal[0], P.tithwal[1], 2200, 10);
      { const [wx, wz, rx, rz] = f.G.lakes[1]; for (let k = 0; k < 6; k++) puffs.push([wx + (r() - .5) * rx * 1.4, 25 + r() * 20, wz + (r() - .5) * rz * 1.4, 300 + r() * 150, 80 + r() * 30, .15]); }
      W.mist(puffs, { lit: 0xf2f5f8, shade: 0xc4ccd4, pulse: .04, rate: .12, drift: .04 });
      W.mist(sheets, { lit: 0xf4f6f8, shade: 0xccd2d8, pulse: .05, rate: .1, drift: .03, flat: true });
    }
    // dense forest: tight clumps of 6-10 large crowns (16-26 m) about 12 m apart, so they overlap into dark masses with
    // ragged edges that read from flight altitude; also packed onto Takht-e-Sulaiman and the Gulmarg ring
    { const tr = rng(907), cols = [0x1e3622, 0x223c26, 0x2a4a2e];
      let nT = 0;
      const okAt = (x, z) => !W.onPad(x, z, 80) && !(muzA(x, z) && f.riverT(x, z)[0] < 1100) && !inDisc(x, z) && f.urban(x, z) <= .2;
      const clump = (x0, z0, nC, k = 1) => {
        const a0 = tr() * 6.28, sp = 10 + tr() * 4;
        for (let j = 0; j < nC; j++) { // a sunflower spiral: neighbours ~sp apart, crowns overlapping
          const rr = sp * Math.sqrt(j + .3) * .9, a = a0 + j * 2.4, x = x0 + Math.cos(a) * rr + (tr() - .5) * 4, z = z0 + Math.sin(a) * rr + (tr() - .5) * 4, h = W.height(x, z);
          if (h < 3) continue;
          const tall = (16 + tr() * 10) * k, w = tall * (.4 + tr() * .08);
          W.add('pineL', 'tree', x, h + tall / 2 - 2, z, w, tall, w, tr() * 6.28, cols[Math.floor(tr() * 3)], false); nT++;
        }
      };
      // Takht-e-Sulaiman: wooded flanks below the temple
      for (let q = 0, c = 0; q < 3000 && c < 170; q++) {
        const a = tr() * 6.28, d = 70 + Math.sqrt(tr()) * 720, x = P.shankar[0] + Math.cos(a) * d, z = P.shankar[1] + Math.sin(a) * d, h = W.height(x, z);
        if (h < 50 || W.slopeAt(x, z) > 1.1 || f.riverT(x, z)[0] < 40 || f.lakeQ(x, z) < 1.4) continue;
        clump(x, z, 6 + Math.floor(tr() * 5), .85); c++;
      }
      // Gulmarg: the conifer ring round the meadow bowl
      for (let q = 0, c = 0; q < 4000 && c < 260; q++) {
        const a = tr() * 6.28, d = 800 + tr() * 750, x = P.gulmarg[0] + Math.cos(a) * d, z = P.gulmarg[1] + Math.sin(a) * d, h = W.height(x, z);
        if (h < 110 || h > 960 || W.slopeAt(x, z) > 1) continue;
        clump(x, z, 6 + Math.floor(tr() * 5)); c++;
      }
      // the rest in the cores of the forest patches, weighted toward the band the fighting crosses (the gorges round Uri,
      // Kaman and Chakothi and the slopes either side), so the forest there reads as massed canopy
      for (let q = 0; q < 200000 && nT < 22000; q++) {
        const x0 = (tr() - .5) * 28000, z0 = tr() < .6 ? -5500 + tr() * 11500 : (tr() - .5) * 28000, h0 = W.height(x0, z0);
        if (h0 < 115 || h0 > 860) continue;
        const m = fbm(x0 * .0015, z0 * .0015, 4) + (fbm(x0 * .01, z0 * .01, 2) - .5) * .25;
        if (m < .44 || Math.hypot(x0 - P.gulmarg[0], z0 - P.gulmarg[1]) < 1000) continue;
        if (W.slopeAt(x0, z0) > 1 || !okAt(x0, z0)) continue;
        clump(x0, z0, 7 + Math.floor(tr() * 7));
      }
      W._fill = nT;
    }
    // The Line of Control: double row of fence posts, posts on the heights, each side's flag (no painted strip: on the
    // 100 m vertex grid it smeared into a wide brown band down the slopes)
    { const L = f.G.loc, posts = [];
      for (let k = 0; k + 1 < L.length; k++) {
        const [ax, az] = L[k], [bx, bz] = L[k + 1], len = Math.hypot(bx - ax, bz - az), rot = Math.atan2(bx - ax, bz - az);
        for (let d = 0; d < len; d += 60) {
          const x = ax + (bx - ax) * d / len, z = az + (bz - az) * d / len, g = W.height(x, z);
          if (g < 2) continue;
          for (const o of [-6, 6]) W.add('box', 'stone', x + Math.cos(rot) * o, g + 2.2, z - Math.sin(rot) * o, 1.2, 4.4, 1.2, rot, 0xa89a78, false);
          if (d % 900 < 60) posts.push([x, z]);
        }
      }
      posts.forEach(([x, z], i) => {
        for (const side of [-1, 1]) {
          const px = x + side * 320 * Math.cos(i), pz = z + side * 320 * Math.sin(i), g = W.height(px, pz); if (g < 4) continue;
          W.add('box', 'stone', px, g + 3, pz, 16, 6, 12, i, 0x7a7262); // bunker
          W.add('box', 'stone', px, g + 6.5, pz, 18, 1.2, 14, i, 0x5a5a4a, false);
          W.add('cylLo', 'metal', px + 8, g + 9, pz, .4, 18, .4, 0, 0xdddddd, false);
          W.add('box', 'cloth', px + 11, g + 16, pz, 6, 4, .2, 0, side < 0 ? 0xff9933 : 0x01411c, false);
        }
      });
    }
    // Muzaffarabad: the Red Fort at the river bend, with two round bastions
    { const x = -1000, z = 12300, g = W.height(x, z);
      for (let k = 0; k < 4; k++) { const a = E + k * Math.PI / 2; W.add('box', 'stone', x + Math.cos(a) * 45, W.height(x + Math.cos(a) * 45, z - Math.sin(a) * 45) + 6, z - Math.sin(a) * 45, 90, 16, 7, a + Math.PI / 2, 0x9a4a38); }
      for (const a of [E + .785, E + 3.93]) W.add('cyl', 'stone', x + Math.cos(a) * 64, g + 9, z - Math.sin(a) * 64, 18, 22, 18, 0, 0x8a4232);
    }
    // a white mosque dome in Baramulla and Muzaffarabad
    for (const [x, z] of [[P.baramulla[0] + 120, P.baramulla[1] + 80], [-1650, 11800]]) { const g = W.height(x, z); W.add('box', 'stone', x, g + 8, z, 30, 16, 30, E, 0xe8e4dc); W.add('sphere', 'stone', x, g + 20, z, 22, 20, 22, 0, 0xeaeaea); W.add('cylLo', 'stone', x + 20, g + 24, z + 20, 4, 48, 4, 0, 0xeaeaea); }
    riverBoats(W, f.G.rivers[0], 8, 33, 'skiff');
    W.cityStats = { houses: n, fill: W._fill, gondola: W._gondola };
  },
};

// ====================================================================================
// KANDAHAR · the city, the Arghandab green zone and the airfield
// ====================================================================================
const KD = { sand: H(0xd2b88c), sand2: H(0xc4a274), dasht: H(0xb8a888), rock: H(0x7e6450), rock2: H(0x6a5444), rockD: H(0x574538), talus: H(0xa8987e),
  gravel: H(0xab9a7c), gravel2: H(0x9a8a6e), wadiD: H(0xa08a6c), green: H(0x5a5e32), green2: H(0x6a6a3c),
  city: H(0xa48c6c), red: H(0xc08a62), red2: H(0xcc9a6e), redL: H(0x9a6a4c), greenD: H(0x464e26), ripar: H(0x3a4a24), wet: H(0x5e5c46), town: H(0xa8946e) };
const KDT = new THREE.Color();
const sgArk = (f, x, z) => { const sg = f.riverT(x, z)[2]; return !!sg && sg[5] === 'Arghandab'; };
const kdL = (e, n) => { const f = field('kandahar'), E = f.east, [cx, cz] = f.P.city; return [cx + Math.cos(E) * e - Math.sin(E) * n, cz - Math.sin(E) * e - Math.cos(E) * n]; }; // (e, n) metres east and north of the city centre
// distance (m) to the Arghandab and Tarnak centre lines on a 200 m grid, for masks wider than riverT's reach
let _kdDist = null;
function kdDist() {
  if (_kdDist) return _kdDist;
  const f = field('kandahar'), N = 129, S = 250, A = new Float32Array(N * N), T = new Float32Array(N * N);
  const segD = (x, z, s) => { const dx = s[2] - s[0], dz = s[3] - s[1], l2 = dx * dx + dz * dz || 1, t = clamp01(((x - s[0]) * dx + (z - s[1]) * dz) / l2); return Math.hypot(x - s[0] - dx * t, z - s[1] - dz * t); };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -16000 + i * S, z = -16000 + j * S; let a = 1e9, t = 1e9;
    for (const s of f.segs) { const d = segD(x, z, s); if (s[5] === 'Arghandab') { if (d < a) a = d; } else if (d < t) t = d; }
    A[j * N + i] = a; T[j * N + i] = t;
  }
  const samp = (G, x, z) => { const fx = Math.min(N - 1.001, Math.max(0, (x + 16000) / S)), fz = Math.min(N - 1.001, Math.max(0, (z + 16000) / S)), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    return (G[j * N + i] * (1 - u) + G[j * N + i + 1] * u) * (1 - v) + (G[(j + 1) * N + i] * (1 - u) + G[(j + 1) * N + i + 1] * u) * v; };
  return _kdDist = { a: (x, z) => samp(A, x, z), t: (x, z) => samp(T, x, z) };
}
// where the Arghandab braids round an island (a side channel 45-60 m off the main one), and its flat bed's half width
const kdBraid = (x, z) => smooth(.56, .68, fbm(x * .0009 + 5, z * .0009 - 3, 2));
const kdBedW = (x, z) => 46 + 30 * kdBraid(x, z);
// the Dahla dam stand-in: across the Arghandab where it leaves the hills (the real dam lies beyond the map edge),
// its reservoir up the valley toward the rim; s runs upstream from the dam axis, q across it
let _kdDam = null;
function kdDam() {
  if (_kdDam) return _kdDam;
  const R = field('kandahar').G.rivers[0].pts, cross = X => { for (let k = 0; k + 1 < R.length; k++) if (R[k][0] <= X && R[k + 1][0] > X) { const t = (X - R[k][0]) / (R[k + 1][0] - R[k][0]); return [X, R[k][1] + (R[k + 1][1] - R[k][1]) * t]; } return [X, 0]; };
  const [cx, cz] = cross(-10950), [ex, ez] = cross(-13300), l = Math.hypot(ex - cx, ez - cz), ux = (ex - cx) / l, uz = (ez - cz) / l;
  return _kdDam = { cx, cz, ux, uz, lx: -uz, lz: ux, crest: 42, bed: 22, lake: 34 };
}
function kdResv(x, z) { // [s, q with the shore wiggle, lake half-width at s, plain q]
  const D = kdDam(), dx = x - D.cx, dz = z - D.cz, s = dx * D.ux + dz * D.uz, q = dx * D.lx + dz * D.lz;
  if (s < -600 || s > 3500 || Math.abs(q) > 1950) return [s, q, 0, q];
  const hw = s < 0 ? 0 : (250 + 300 * smooth(0, 700, s) - 550 * smooth(1500, 2450, s)) * (.85 + .3 * fbm(s * .003 + 3, 1.7, 2));
  return [s, q + (fbm(s * .0016, 4.2, 2) - .5) * 260 * smooth(200, 900, s), hw, q];
}
// the Registan: a red dune sea in the real south-west, beyond the Tarnak
const kdRed = (x, z) => { if (x < 3700 || z > -4700) return 0; const n = (fbm(x * .0007 + 1, z * .0007 + 4, 2) - .5) * 1600; return smooth(0, 1400, x - 4600 + n) * smooth(0, 1400, -5600 - z + n) * (1 - smooth(12600, 14000, Math.max(Math.abs(x), Math.abs(z)))); };
function kdDunePh(x, z) { // crest-line phase: gentle stoss slope for 74% of each wave, a steep lee face after the crest
  const u = x * .42 + z * .91, v = -x * .91 + z * .42, ph = u / 600 + (fbm(v * .0006 + 3, u * .0003, 2) - .5) * 1.6 + (fbm(v * .0019 - 2, u * .0011 + 5, 2) - .5) * .9;
  return ph - Math.floor(ph);
}
const kdDune = (x, z) => { const fr = kdDunePh(x, z), tri = fr < .78 ? fr / .78 : (1 - fr) / .22, v = -x * .91 + z * .42, u = x * .42 + z * .91;
  return Math.pow(tri, 1.3) * (46 + 36 * fbm(x * .0007 + 5, z * .0007 - 2, 2)) * (.55 + .45 * smooth(.3, .7, fbm(v * .0012, u * .0012 + 7, 2))); };
// braided dry wadis across the plains (broad bands, wide enough for the 100 m vertex grid)
const kdWadi = (x, z) => { const a = 1 - Math.abs(2 * fbm(x * .00055 + 11, z * .00055 - 4, 3) - 1), b = 1 - Math.abs(2 * fbm(x * .0011 + 3, z * .0011 + 8, 2) - 1);
  return Math.max(smooth(.9, .97, a), smooth(.93, .985, b) * smooth(.45, .6, fbm(x * .0004 - 6, z * .0004 + 2, 2))); };
// irrigated land: the Arghandab green zone (1-1.5 km either side), patches along the Tarnak, the Panjwai district,
// orchards starting below the dam
function kdGreen(x, z, h, s) {
  const K = kdDist(), P = field('kandahar').P, dA = K.a(x, z), dT = K.t(x, z), dP = Math.hypot(x - P.panjwai[0], z - P.panjwai[1]);
  if (dA > 2000 && dT > 1100 && dP > 2800) return 0;
  let g = 1 - smooth(950, 1550, dA + (fbm(x * .0013, z * .0013, 3) - .5) * 700);
  if (g < 1) g = Math.max(g, (1 - smooth(200, 480, dT + (fbm(x * .002 + 4, z * .002, 2) - .5) * 300)) * smooth(.28, .4, fbm(x * .0006 + 9, z * .0006, 2))); // the Tarnak: a thin, broken irrigated thread
  if (g < 1) g = Math.max(g, 1 - smooth(1500, 2400, dP + (fbm(x * .002, z * .002 + 3, 2) - .5) * 600));
  if (g <= 0) return 0;
  const [sR, , , qR] = kdResv(x, z);
  if (Math.abs(qR) < 1900 && sR < 3600) g *= smooth(-160, -380, sR) + smooth(1700, 1900, Math.abs(qR)) * (1 - smooth(-160, -380, sR));
  return g * (1 - smooth(48, 85, h)) * (1 - smooth(.1, .17, s));
}
// the two market towns: Arghandab at its bridge, Panjwai moved off its inselberg onto the irrigated flat at the hill foot;
// the urban field counts only near them (and round the city), so the green zone is not left as bare 'town' ground
let _kdTowns = null;
function kdTowns() {
  if (_kdTowns) return _kdTowns;
  const P = field('kandahar').P, Hh = (x, z) => kandahar.height(x, z); let best = null, bd = 1e9;
  for (let a = -1600; a <= 1600; a += 100) for (let b = -1600; b <= 1600; b += 100) {
    const x = P.panjwai[0] + a, z = P.panjwai[1] + b, d = Math.hypot(a, b); if (d >= bd) continue;
    let ok = true; for (let k = 0; k < 12 && ok; k++) { const rr = k < 4 ? 120 : k < 8 ? 260 : 400, an = k * 2.1; if (Hh(x + Math.cos(an) * rr, z + Math.sin(an) * rr) > 34) ok = false; }
    if (ok && Hh(x, z) < 32) { bd = d; best = [x, z]; }
  }
  return _kdTowns = { a: P.arghandab, p: best ?? P.panjwai, hP: best ? Hh(...best) : 30 };
}
function kdUrb(x, z) {
  const f = field('kandahar'), u = f.urban(x, z); if (u <= 0) return 0;
  const C = f.P.city; if (Math.hypot(x - C[0], z - C[1]) < 3400) return u;
  const T = kdTowns(); return u * (1 - smooth(480, 680, Math.min(Math.hypot(x - T.a[0], z - T.a[1]), Math.hypot(x - T.p[0], z - T.p[1]))));
}
const kandahar = {
  pal: {
    sun: [-.45, .68, -.5], sunCol: 0xfff0d6, sunInt: 2.7, hemiSky: 0xd6d4ce, hemiGround: 0xb8966a, hemiInt: .95,
    zen: 0x2a62b8, mid: 0x6a9ad6, hor: 0xe0d8c8, horSun: 0xfff0d8, fog: 0xd8cdb8, fogD: .000019,
    // the rivers and the reservoir are ribbons drawn in build (muddy turquoise); the sea plane is never seen
    water: { deep: 0x3e6a64, shallow: 0x6a8a78, sky: 0x8aa49a, foam: 0 }, cloud: { n: 5, alt: 3200, lit: 0xffffff, shade: 0xc8c0b0 }, night: 0, exposure: .97,
    runway: 0x8c8474, apron: 0xbcaa8c, // sun-bleached concrete, not the default dark asphalt (read navy in the desert light)
    detail: { rockCell: 1 }, // soft ledge banding on the bare rock ridges
  },
  base: { style: 'fob', names: ['Kandahar Airfield', 'Arghandab strip'] }, landRim: true, terrTex: true, // terrTex: the baked 25 m ground texture (world.js TerrainTex)
  height(x, z) {
    const f = field('kandahar');
    let h = f.h(x, z);
    const rock = smooth(30, 140, h), rd = kdRed(x, z);
    h += (ridged(x * .0022, z * .0022, 4) - .4) * 60 * rock * rock;
    // the open desert: low swells and braided wadis cut a few metres in; the Registan's dunes
    h += (fbm(x * .0018, z * .0018, 3) - .5) * 14 * (1 - rock) * (1 - rd) - kdWadi(x, z) * 3 * (1 - rock);
    if (rd > 0) h += kdDune(x, z) * rd;
    // river beds: flat pale gravel out to 120 m (Tarnak 80 m) beyond the banks, then the bank up to the plain;
    // the water itself is a narrow ribbon laid on the bed in build, so nothing is carved below the sea plane
    // the Arghandab: a narrow flat bed (50-80 m either side of the centre line) in a broad gentle flood plain that the
    // orchards reach down to (low banks, no steep bare face for the 100 m vertex grid to smear); the Tarnak's bed is
    // a little wider, with low banks too
    const [t, , sg] = f.riverT(x, z), ka = kdDist().a(x, z);
    if (ka < 1300) {
      const dc = t < 300 && sg && sg[5] === 'Arghandab' ? lerp(t + sg[4] / 2, ka, smooth(200, 300, t)) : Math.max(ka, t < 1e8 && sg && sg[5] === 'Arghandab' ? t + sg[4] / 2 : 0);
      const bw = kdBedW(x, z), lo = (1 - Math.pow(smooth(bw, bw + 820, dc), 1.1)) * (1 - smooth(55, 110, h));
      if (lo > 0) h = Math.max(1.6, lerp(h, 1.6, lo));
    }
    if (t < 520 && sg && sg[5] !== 'Arghandab') h = Math.max(1.6, lerp(1.6, h, smooth(30, 420, t)));
    // the dam's valley: the basin and its shores, hills either side, the abutments and the gorge mouth below
    const D = kdDam(), [s, qq, hw, q] = kdResv(x, z);
    if (s > -520 && s < 3400 && Math.abs(q) < 1800) {
      const aq = Math.abs(qq), hills = 70 + ridged(x * .0017, z * .0017, 4) * 190;
      let zh;
      if (s >= 0) zh = aq < hw + 60 ? lerp(D.bed, D.crest + 6, hw > 0 ? smooth(hw - 140, hw + 60, aq) : .62) : lerp(D.crest + 6, hills, smooth(hw + 60, hw + 520, aq));
      else { const open = 240 + -s * .9; zh = lerp(h, Math.max(h, D.crest + hills * smooth(-520, -60, s)), smooth(open, open + 140, Math.abs(q))); }
      h = lerp(h, zh, smooth(-520, -380, s) * (1 - smooth(3000, 3400, s)) * (1 - smooth(1400, 1800, Math.abs(q))));
    }
    return h;
  },
  color(x, z, h, s, c) {
    const f = field('kandahar');
    const [t] = f.riverT(x, z), u = kdUrb(x, z), rd = kdRed(x, z);
    // desert plain: beige with broad tone fields and greyer gravel dasht
    mix(c, KD.sand, KD.sand2, fbm(x * .0012, z * .0012, 3) * 1.4 - .2);
    mix(c, c, KD.dasht, smooth(.55, .75, fbm(x * .0005 + 20, z * .0005, 3)) * .45);
    if (rd > 0) { const fr = kdDunePh(x, z); KDT.copy(KD.red).lerp(KD.red2, fbm(x * .002, z * .002, 2)).lerp(KD.redL, smooth(.78, .86, fr) * .5).multiplyScalar(.92 + .14 * smooth(.4, .78, fr) * (1 - smooth(.78, .8, fr))); mix(c, c, KDT, rd); }
    // bare dark rock on the inselbergs, from the foot up; a pale talus apron round them
    const rk = Math.max(smooth(.14, .3, s), smooth(60, 130, h) * smooth(.03, .1, s));
    if (s > .06 && s < .2) mix(c, c, KD.talus, smooth(.06, .12, s) * (1 - rk) * .6);
    if (rk > 0) { KDT.copy(KD.rock).lerp(KD.rock2, smooth(.22, .45, s)).lerp(KD.rockD, smooth(.45, .8, s) * .7); mix(c, c, KDT, rk); }
    const g = kdGreen(x, z, h, s);
    const wk = (1 - g) * (1 - rd) * (1 - rk) * (1 - smooth(.15, .3, u)), wd = wk > .02 ? kdWadi(x, z) * wk : 0;
    if (wd > 0) mix(c, c, KD.wadiD, wd * .62);
    if (g > 0) { // olive, mottled with darker under-canopy patches; a darker riparian belt of willow and poplar along the Arghandab
      KDT.copy(KD.green).lerp(KD.green2, fbm(x * .004, z * .004, 2) * 1.4 - .2).lerp(KD.greenD, smooth(.45, .7, fbm(x * .0075 + 3, z * .0075 - 1, 2)) * .75);
      mix(c, c, KDT, g);
      const ka = kdDist().a(x, z); if (ka < 420) mix(c, c, KD.ripar, (1 - smooth(150, 400, ka)) * g * .85);
    }
    if (t < 130 && h < 14) { const ark = sgArk(f, x, z); // the bed: the Arghandab's a dark wet strip right at the channel, the dry Tarnak's pale gravel
      if (ark) mix(c, c, KD.wet, (1 - smooth(-10, 40, t)) * .8);
      else { KDT.copy(KD.gravel).lerp(KD.gravel2, fbm(x * .006, z * .006, 2)); mix(c, c, KDT, (1 - smooth(0, 60, t)) * (1 - smooth(6, 14, h))); } }
    if (u > .2) mix(c, c, KD.city, smooth(.2, .5, u) * .85 * smooth(90, 160, t));
    { const T = kdTowns(), dT = Math.min(Math.hypot(x - T.a[0], z - T.a[1]), Math.hypot(x - T.p[0], z - T.p[1])); if (dT < 700) mix(c, c, KD.town, (1 - smooth(380, 640, dT + (fbm(x * .004, z * .004, 2) - .5) * 160)) * .8 * smooth(20, 80, t)); } // the market towns' dusty ground
    return c;
  },
  build(W) {
    const f = field('kandahar'), P = f.P, E = f.east, r = rng(911), PI = Math.PI;
    const EV = [Math.cos(E), -Math.sin(E)], NV = [-Math.sin(E), -Math.cos(E)], C = P.city;
    const eOf = (x, z) => (x - C[0]) * EV[0] + (z - C[1]) * EV[1], nOf = (x, z) => (x - C[0]) * NV[0] + (z - C[1]) * NV[1];
    const along = (rot, a, b) => [Math.cos(rot) * a + Math.sin(rot) * b, -Math.sin(rot) * a + Math.cos(rot) * b]; // a along the box's length, b across it
    const G = kdGeos(), IL = {}; for (const k in G) IL[k] = [];
    const put = (k, x, y, z, sx, sy, sz, rot, col) => IL[k].push([x, y, z, sx, sy, sz, rot, col]);
    const R = ROADS_KD(), roadD = (x, z) => f.lineD(R, x, z)[0];
    const okGround = (x, z, sl = .14) => { const g = W.height(x, z); if (g < 1.9 || W.slopeAt(x, z) > sl || f.riverT(x, z)[0] < 70 || W.onPad(x, z, 40)) return null; const [s, , , q] = kdResv(x, z); if (s > -450 && s < 3400 && Math.abs(q) < 1800) return null; return g; };
    const wmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, metalness: 0, envMapIntensity: .3, normalMap: rippleNormals(), normalScale: new THREE.Vector2(.22, .22) });
    W.animate((dt, t) => wmat.normalMap.offset.set(t * .006, -t * .02));
    let nCity = 0, nHouse = 0, nCol = 0;
    const coll = (x, y, z, hx, hy, hz, rot) => { W.collider({ type: 'box', x, y, z, hx, hy, hz, rot }); nCol++; };

    // ---------- the rivers: a narrow muddy-turquoise channel on a wide pale gravel bed; the Tarnak runs dry ----------
    const D = kdDam();
    const chaikin = (pts, n) => { for (let it = 0; it < n; it++) { const o = [pts[0]]; for (let k = 0; k + 1 < pts.length; k++) { const a = pts[k], b = pts[k + 1]; o.push(a.map((v, i) => v * .75 + b[i] * .25), a.map((v, i) => v * .25 + b[i] * .75)); } o.push(pts[pts.length - 1]); pts = o; } return pts; };
    const ribbon = (P0, half, y, cols, mat, color) => { // a strip along P0 ([x, z]); half(k, cum) the half width; 3 columns (edge, centre, edge)
      const pos = [], col = [], uv = [], idx = []; let cum = 0;
      for (let k = 0; k < P0.length; k++) {
        const a = P0[Math.max(0, k - 1)], b = P0[Math.min(P0.length - 1, k + 1)], tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1, nx = -tz / l, nz = tx / l;
        if (k) cum += Math.hypot(P0[k][0] - P0[k - 1][0], P0[k][1] - P0[k - 1][1]);
        const hw = half(k, cum), yy = typeof y === 'function' ? y(P0[k][0], P0[k][1], hw, nx, nz) : y;
        for (const s of [-1, 0, 1]) { pos.push(P0[k][0] + nx * hw * s, yy, P0[k][1] + nz * hw * s); const c0 = s ? cols[0] : cols[1]; col.push(c0.r, c0.g, c0.b); uv.push(s * hw / 40, cum / 40); }
        if (k) { const o = (k - 1) * 3; idx.push(o, o + 3, o + 1, o + 1, o + 3, o + 4, o + 1, o + 4, o + 2, o + 2, o + 4, o + 5); }
      }
      if (idx.length < 3) return;
      const i0 = idx[0] * 3, i1 = idx[1] * 3, i2 = idx[2] * 3, ux = pos[i1] - pos[i0], uz = pos[i1 + 2] - pos[i0 + 2], vx = pos[i2] - pos[i0], vz = pos[i2 + 2] - pos[i0 + 2];
      if (uz * vx - ux * vz < 0) for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; } // wind the faces upward
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      if (mat) { g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.computeBoundingSphere(); W.scene.add(new THREE.Mesh(g, mat)); }
      else { g.computeVertexNormals(); W.geo(g, 'stone', color); }
    };
    const runsOf = (pts, keep) => { const out = [[]]; for (const p of pts) { if (keep(p[0], p[1])) out[out.length - 1].push(p); else if (out[out.length - 1].length) out.push([]); } return out.filter(q => q.length > 2); };
    const inMap = (x, z) => Math.max(Math.abs(x), Math.abs(z)) < 13250;
    { const ark = f.G.rivers.find(v => v.name === 'Arghandab'), tar = f.G.rivers.find(v => v.name === 'Tarnak');
      const deep = H(0x2f5c58), shal = H(0x5a8072), wet = [H(0x504c3c), H(0x504c3c)];
      const bars = { p: [], c: [] }, barDry = H(0x8c7e66), barWet = H(0x5a5446), barMid = H(0x736a58);
      // an irregular gravel bar: a lobed teardrop, dry pale crown, its rim dipping under the water so the waterline wanders
      const bar = (x, z, ax, az, L, Wd, yW) => {
        const n = 16, ph = r() * 6, pts = [];
        for (let i = 0; i < n; i++) { const a = i / n * PI * 2, ca = Math.cos(a), sa = Math.sin(a), k = 1 + .22 * Math.sin(a * 3 + ph) + .12 * Math.sin(a * 5 + ph * 2), w = Wd / 2 * (1 - .45 * ca) * k;
          pts.push([x + ax * ca * L / 2 * k - az * sa * w, z + az * ca * L / 2 * k + ax * sa * w]); }
        const cx = x - ax * L * .08, cz = z - az * L * .08;
        for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], ma = [(a[0] + cx) / 2, (a[1] + cz) / 2], mb = [(b[0] + cx) / 2, (b[1] + cz) / 2];
          // inner fan (dry crown) and outer ring (wet rim), wound upward
          for (const [p, q, s, cp, cq, cs] of [[[cx, cz], mb, ma, barDry, barMid, barMid], [ma, mb, b, barMid, barMid, barWet], [ma, b, a, barMid, barWet, barWet]]) {
            for (const [v, cv, y] of [[p, cp, cp === barDry ? .5 : cp === barMid ? .22 : -.12], [q, cq, cq === barDry ? .5 : cq === barMid ? .22 : -.12], [s, cs, cs === barDry ? .5 : cs === barMid ? .22 : -.12]]) { bars.p.push(v[0], yW + y, v[1]); bars.c.push(cv.r, cv.g, cv.b); }
          }
        }
      };
      for (const run of runsOf(chaikin(ark.pts.map(p => [p[0], p[1], p[2]]), 2), (x, z) => inMap(x, z) && kdResv(x, z)[0] < -95)) {
        const cumL = [0]; for (let k = 1; k < run.length; k++) cumL.push(cumL[k - 1] + Math.hypot(run[k][0] - run[k - 1][0], run[k][1] - run[k - 1][1]));
        const wid = (k, cum) => 14 + 10 * fbm(cum * .0012, 3.3, 2) + 6 * Math.sin(cum * .0021) + 5 * (fbm(cum * .006, 1.1, 2) - .5); // 25-65 m across
        const wy = (x, z, hw, nx, nz) => Math.max(2.4, W.height(x, z) + .3, W.height(x + nx * hw, z + nz * hw) + .2, W.height(x - nx * hw, z - nz * hw) + .2);
        ribbon(run, (k, cum) => wid(k, cum) + 9, (x, z, hw, nx, nz) => wy(x, z, hw - 9, nx, nz) - .3, wet, null, 0x8e8068);
        ribbon(run, wid, wy, [shal, deep], wmat);
        const nrm = k => { const a = run[Math.max(0, k - 1)], b = run[Math.min(run.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
        // braids: a side channel round a willow island where kdBraid says so
        { let side = []; const flush = () => { if (side.length > 3) ribbon(side.map(s => s[0]), (k) => side[k][1], (x, z) => Math.max(2.35, W.height(x, z) + .25), [shal, H(0x3e6c64)], wmat); side = []; };
          for (let k = 0; k < run.length; k++) { const [x, z] = run[k], b = kdBraid(x, z); if (b < .04) { flush(); continue; }
            const [tx, tz] = nrm(k), sd = fbm(x * .00035 + 2, z * .00035, 2) > .5 ? 1 : -1, w = wid(k, cumL[k]), off = (w + 18 + 16 * b) * smooth(.04, .5, b), hs = 3 + 6 * b;
            side.push([[x - tz * sd * off, z + tx * sd * off], hs]);
            if (b > .5 && k % 2 === 0) { const ix = x - tz * sd * (w + off - hs) / 2, iz = z + tx * sd * (w + off - hs) / 2; for (let j = 0; j < 2; j++) { const s = 7 + r() * 4; put('crown', ix + (r() - .5) * 20, W.height(ix, iz) + s * .5, iz + (r() - .5) * 20, s, s * 1.1, s, r() * 6, 0x5a7432); } }
          }
          flush(); }
        // gravel bars, irregular and tonal: on the inside of the bends and the odd mid-channel shoal
        for (let k = 4; k + 4 < run.length; k += 3) {
          const [ax, az] = nrm(k - 3), [bx, bz] = nrm(k + 3), curl = ax * bz - az * bx, [x, z] = run[k], [tx, tz] = nrm(k), w = wid(k, cumL[k]);
          if (Math.abs(curl) < .05 && r() > .12) continue; if (r() > .7) continue;
          const sd = Math.abs(curl) < .05 ? 0 : curl > 0 ? 1 : -1, o = sd ? sd * (w - 3 - r() * 6) : (r() - .5) * w * .5, L = 50 + r() * 90, Wd = sd ? 14 + r() * 16 : 8 + r() * 8;
          const yW = wy(x, z, w, -tz, tx); bar(x - tz * o, z + tx * o, tx, tz, L, Wd, yW);
        }
        // willow and poplar lines down both banks, 15-45 m beyond the water, gapped
        for (let k = 0; k < run.length; k++) for (const sd of [-1, 1]) {
          const [x, z] = run[k], [tx, tz] = nrm(k), w = wid(k, cumL[k]) + (kdBraid(x, z) > .3 && sd === (fbm(x * .00035 + 2, z * .00035, 2) > .5 ? 1 : -1) ? 70 : 0);
          if (fbm(cumL[k] * .004 + sd * 7, 2.5, 2) < .36) continue;
          for (let j = 0; j < 3; j++) {
            const a = (j - 1) * 12 + (r() - .5) * 6, o = w + 15 + r() * 28, px = x + tx * a - tz * sd * o, pz = z + tz * a + tx * sd * o, g = W.height(px, pz);
            if (g > 14 || roadD(px, pz) < 18 || W.onPad(px, pz, 30)) continue;
            if (r() < .4) { const hh = 16 + r() * 9; W.add('coneT', 'leaf', px, g + hh / 2 - 2, pz, 4 + r() * 1.5, hh, 4 + r() * 1.5, 0, r() < .5 ? 0x4a6a2c : 0x56742e, false); }
            else { const s = 8 + r() * 4; put('crown', px, g + s * .5, pz, s * 1.1, s * .95, s * 1.1, r() * 6, [0x5a7a34, 0x4e6e2e, 0x627e3a][Math.floor(r() * 3)]); }
          }
        }
      }
      for (let i = 0; i < bars.p.length; i += 9) { const P = bars.p, C = bars.c, ux = P[i + 3] - P[i], uz = P[i + 5] - P[i + 2], vx = P[i + 6] - P[i], vz = P[i + 8] - P[i + 2];
        if (uz * vx - ux * vz < 0) for (let j = 0; j < 3; j++) { [P[i + 3 + j], P[i + 6 + j]] = [P[i + 6 + j], P[i + 3 + j]]; [C[i + 3 + j], C[i + 6 + j]] = [C[i + 6 + j], C[i + 3 + j]]; } }
      if (bars.p.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(bars.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(bars.c, 3)); g.computeVertexNormals(); W.geo(g, 'stone', 0xa49881); }
      // the Tarnak: a dry braided bed, two darker gravel threads wandering across it
      for (const run of runsOf(chaikin(tar.pts.map(p => [p[0], p[1]]), 2), inMap)) for (const ph of [0, 2.1]) {
        const off = [], cumL = [0];
        for (let k = 1; k < run.length; k++) cumL.push(cumL[k - 1] + Math.hypot(run[k][0] - run[k - 1][0], run[k][1] - run[k - 1][1]));
        for (let k = 0; k < run.length; k++) { const a = run[Math.max(0, k - 1)], b = run[Math.min(run.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o = Math.sin(cumL[k] / 260 + ph) * 34 + (fbm(cumL[k] * .003 + ph, 1, 2) - .5) * 40; off.push([run[k][0] - (b[1] - a[1]) / l * o, run[k][1] + (b[0] - a[0]) / l * o]); }
        ribbon(off, (k, cum) => 4 + 4 * fbm(cum * .004 + ph, 2, 2), 1.85, [H(0x958a76), H(0x958a76)], null, 0x958a76);
      }
    }
    // ---------- roads: Highway 1 (bleached asphalt with dust shoulders) and the road north to Arghandab ----------
    const roadY = (x, z, hw, nx, nz) => { let y = -1e9; for (const s of [-1, 0, 1]) y = Math.max(y, W.height(x + nx * hw * s, z + nz * hw * s)); const [t] = f.riverT(x, z); return Math.max(y, 9.5 * (1 - smooth(60, 170, t))) + .32; };
    const dense = (pts, step) => { const o = []; for (let k = 0; k + 1 < pts.length; k++) { const [ax, az] = pts[k], [bx, bz] = pts[k + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / step)); for (let j = 0; j < n; j++) o.push([ax + (bx - ax) * j / n, az + (bz - az) * j / n]); } o.push(pts[pts.length - 1]); return o; };
    const ROADN = [kdL(0, 470), kdL(-150, 1500), P.arghandab, [P.arghandab[0] - 1500, P.arghandab[1] + 4200]];
    for (const [pts, hw] of [[R, 6], [ROADN, 4.5]]) for (const run of runsOf(dense(chaikin(pts.map(p => [p[0], p[1]]), 2), 25), inMap)) {
      ribbon(run, () => hw + 5, (x, z, w, nx, nz) => roadY(x, z, w, nx, nz) - .06, [H(0xc4ae8c), H(0xc4ae8c)], null, 0xc4ae8c);
      ribbon(run, () => hw, roadY, [H(0x77706a), H(0x77706a)], null, 0x77706a);
      // bridges: where the road is carried above the river bed, a deck under it on piers
      for (let k = 0; k + 1 < run.length; k++) {
        const [ax, az] = run[k], [bx, bz] = run[k + 1], mx = (ax + bx) / 2, mz = (az + bz) / 2, g = W.height(mx, mz), dy = 9.5 * (1 - smooth(60, 170, f.riverT(mx, mz)[0]));
        if (dy < g + 1.2) continue;
        const rot = Math.atan2(bx - ax, bz - az); W.add('box', 'stone', mx, dy - .5, mz, hw * 2 + 3, 1.8, Math.hypot(bx - ax, bz - az) + .6, rot, 0x9a9080, false);
        for (const sd of [-1, 1]) W.add('box', 'stone', mx + Math.cos(rot) * sd * (hw + 1.2), dy + .9, mz - Math.sin(rot) * sd * (hw + 1.2), .5, 1, Math.hypot(bx - ax, bz - az), rot, 0xb8b0a0, false);
        if (k % 2 === 0) W.add('box', 'stone', mx, (g + dy) / 2 - 1, mz, hw * 2 + 1, dy - g + 1, 2.4, rot, 0x8e8676, false);
      }
    }
    // traffic on Highway 1
    for (let k = 0; k + 1 < R.length; k++) { const [ax, az] = R[k], [bx, bz] = R[k + 1], L = Math.hypot(bx - ax, bz - az);
      for (let d = 0; d < L; d += 180) { const x = ax + (bx - ax) * d / L, z = az + (bz - az) * d / L, g = W.height(x, z); if (g > 2 && inMap(x, z) && r() < .55) W.add('box', 'metal', x + (r() - .5) * 6, g + 1.8, z, 2.6, 2.8, r() < .3 ? 12 : 5, Math.atan2(bx - ax, bz - az), [0xe8e0d0, 0x2a6ab0, 0xc8402a, 0xd8b020, 0x3a8a5a][Math.floor(r() * 5)], false); } }

    // ---------- the Dahla dam: earth embankment, concrete spillway, intake tower, the reservoir behind ----------
    { const M = new THREE.Matrix4().makeBasis(new THREE.Vector3(D.ux, 0, D.uz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(D.lx, 0, D.lz)).setPosition(D.cx, 0, D.cz);
      const at = (s, q) => [D.cx + D.ux * s + D.lx * q, D.cz + D.uz * s + D.lz * q], rotS = Math.atan2(D.ux, D.uz);
      // the embankment, built along q in 14 m slices so its faces can carry tone: grey riprap upstream, a dark crest road,
      // the downstream face in mottled earth and rock fill with pale berms every 10 m of height
      { const prof = [[78, 10], [6, D.crest], [3, D.crest + .3], [-3, D.crest + .3], [-6, D.crest]]; // upstream toe to the crest road
        for (let k = 1; k <= 4; k++) { const y = D.crest - k * 10, s0 = -6 - k * 10 * 2.2 - (k - 1) * 4; prof.push([s0, y], [s0 - 4, y]); }
        prof.push([-104, -2]);
        const pos = [], col = [], cR = H(0x8a867e), cR2 = H(0x6e6a62), cE = H(0x9a8464), cE2 = H(0x76644c), cB = H(0xbcae90), cT = H(0x5c5852), c = new THREE.Color();
        const colAt = (j, q, face) => { const [s, y] = prof[j], n = fbm(q * .02 + s * .03, y * .08 + 3, 2), n2 = hash(Math.floor(q / 6), Math.floor(y / 2.5));
          if (face[0] > 6.5) return c.copy(cR).lerp(cR2, n * .8 + n2 * .3);
          if (face[0] > -6.5) return c.copy(cT);
          return face[1] ? c.copy(cB).lerp(cE, n * .3) : c.copy(cE).lerp(cE2, n * .9 + (n2 - .5) * .3); };
        for (let q = -350; q < 350; q += 14) for (let i = 0; i + 1 < prof.length; i++) {
          const face = [(prof[i][0] + prof[i + 1][0]) / 2, Math.abs(prof[i][1] - prof[i + 1][1]) < .01]; // which face: riprap, crest road, berm or earth fill
          const v = [[i, q], [i + 1, q], [i + 1, q + 14], [i, q + 14]].map(([j, qq]) => [prof[j][0], prof[j][1], qq, colAt(j, qq, face).clone()]);
          for (const t of [0, 1, 2, 0, 2, 3]) { pos.push(v[t][0], v[t][1], v[t][2]); col.push(v[t][3].r, v[t][3].g, v[t][3].b); }
        }
        for (let i = 0; i < pos.length; i += 9) { const ux = pos[i + 3] - pos[i], uz = pos[i + 5] - pos[i + 2], vx = pos[i + 6] - pos[i], vz = pos[i + 8] - pos[i + 2]; // every face looks up and out
          if (uz * vx - ux * vz < 0) for (let j = 0; j < 3; j++) { [pos[i + 3 + j], pos[i + 6 + j]] = [pos[i + 6 + j], pos[i + 3 + j]]; [col[i + 3 + j], col[i + 6 + j]] = [col[i + 6 + j], col[i + 3 + j]]; } }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.applyMatrix4(M); g.computeVertexNormals(); W.geo(g, 'stone', 0xd0d001);
        // end caps where the embankment meets the abutments
        for (const qe of [-350, 350]) { const sh = new THREE.Shape(); sh.moveTo(prof[0][0], prof[0][1]); for (const [s, y] of prof.slice(1)) sh.lineTo(s, y); sh.lineTo(78, -2); const cg = new THREE.ShapeGeometry(sh); if (qe < 0) { const ix = cg.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } } cg.translate(0, 0, qe); cg.applyMatrix4(M); W.geo(cg, 'stone', 0x9a8a6e); }
      }
      // crest road parapets and lamp posts
      for (const s0 of [-4.6, 4.6]) { const b = new THREE.BoxGeometry(.6, 1.2, 700); b.translate(s0, D.crest + .9, 0); b.applyMatrix4(M); W.geo(b, 'stone', 0xe8e4da); }
      for (let q = -330; q <= 330; q += 30) { const [x, z] = at(4.6, q); W.add('box', 'stone', x, D.crest + 3, z, .3, 5, .3, 0, 0x9a968e, false); }
      // the spillway: a concrete chute down the downstream face on the river line, a stilling basin at the toe feeding the river
      for (const [w, th, q, col] of [[26, 1.4, 0, 0xd2cec4], [1.6, 5, -14, 0xc0bcb2], [1.6, 5, 14, 0xc0bcb2]]) {
        const b = new THREE.BoxGeometry(110, th, w); b.rotateZ(Math.atan2(D.crest - 1, 98)); b.translate(-55, D.crest / 2 + th / 2 + 1, q); b.applyMatrix4(M); W.geo(b, 'stone', col);
      }
      { const wq = new THREE.PlaneGeometry(40, 30); wq.rotateX(-PI / 2); wq.translate(-122, 2.7, 0); wq.applyMatrix4(M);
        const wc = new Float32Array(wq.attributes.position.count * 3); for (let i = 0; i < wc.length; i += 3) { wc[i] = .26; wc[i + 1] = .42; wc[i + 2] = .4; } wq.setAttribute('color', new THREE.BufferAttribute(wc, 3)); W.scene.add(new THREE.Mesh(wq, wmat));
        for (const [s0, q0, sx, sz] of [[-122, -16, 40, 2], [-122, 16, 40, 2]]) { const [x, z] = at(s0, q0); W.add('box', 'stone', x, 2.5, z, sx, 3, sz, rotS + PI / 2, 0xc8c4b8, false); }
        for (let k = 0; k < 6; k++) { const [x, z] = at(-112 - k * 4, (k % 2 - .5) * 8); W.add('blob', 'stone', x, 2.9, z, 4, .5, 3, r() * 6, 0xeef0ec, false); } } // white water at the chute foot
      { const [x, z] = at(-140, 170); W.add('box', 'building', x, 8, z, 22, 14, 44, rotS, 0xc8c0b0); }
      // intake tower in the lake with its footbridge to the crest
      { const [x, z] = at(118, 70); W.add('cyl', 'stone', x, 38, z, 13, 34, 13, 0, 0xd4d0c6); W.add('box', 'stone', x, 56, z, 15, 3, 15, rotS, 0x8a8478);
        const [bx, bz] = at(60, 70); W.add('box', 'stone', bx, D.crest + 1.2, bz, 3, 1.2, 116, rotS, 0xb8b4aa, false); }
      coll(D.cx, D.crest / 2, D.cz, 40, D.crest / 2, 340, rotS + PI / 2);
      // the reservoir: lit water on a 30 m grid, its colour by depth (a pale green shallow band at the shore, deep teal out in
      // the basin), and the pale drawdown ring of bare bleached shore above the waterline
      { const pos = [], col = [], deep = H(0x1f4c4c), mid = H(0x2e625c), shal = H(0x6a9a86), step = 30, c = new THREE.Color();
        const vtx = (s, q) => { const [x, z] = at(s, q), d = D.lake - W.height(x, z); c.copy(shal).lerp(mid, smooth(0, 4, d)).lerp(deep, smooth(4, 12, d)); return [x, z, c.r, c.g, c.b]; };
        for (let s = -20; s < 2700; s += step) for (let q = -1000; q < 1000; q += step) {
          const v = [vtx(s, q), vtx(s + step, q), vtx(s + step, q + step), vtx(s, q + step)];
          if (v.every(([x, z]) => W.height(x, z) > D.lake + .6)) continue;
          for (const t of [0, 1, 2, 0, 2, 3]) { pos.push(v[t][0], D.lake, v[t][1]); col.push(v[t][2], v[t][3], v[t][4]); }
        }
        for (let i = 0; i < pos.length; i += 9) { const ux = pos[i + 3] - pos[i], uz = pos[i + 5] - pos[i + 2], vx = pos[i + 6] - pos[i], vz = pos[i + 8] - pos[i + 2];
          if (uz * vx - ux * vz < 0) for (let j = 0; j < 3; j++) { [pos[i + 3 + j], pos[i + 6 + j]] = [pos[i + 6 + j], pos[i + 3 + j]]; [col[i + 3 + j], col[i + 6 + j]] = [col[i + 6 + j], col[i + 3 + j]]; } }
        const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        lg.setAttribute('uv', new THREE.Float32BufferAttribute(pos.filter((_, i) => i % 3 !== 1).map(v => v / 40), 2)); lg.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); lg.computeBoundingSphere(); W.scene.add(new THREE.Mesh(lg, wmat));
        // drawdown ring: 12 m cells where the shore lies 0-6 m above the lake, draped just over the ground
        const rp = [], rc = [], ring1 = H(0xd8ceb6), ring2 = H(0xc2b496), rs = 12;
        for (let s = -20; s < 2700; s += rs) for (let q = -1000; q < 1000; q += rs) {
          const [x0, z0] = at(s + rs / 2, q + rs / 2), h0 = W.height(x0, z0); if (h0 < D.lake - .8 || h0 > D.lake + 6.5) continue;
          const v = [[s, q], [s + rs, q], [s + rs, q + rs], [s, q + rs]].map(([a, b]) => { const [x, z] = at(a, b), h = W.height(x, z), k = smooth(D.lake + 2, D.lake + 6.5, h); c.copy(ring1).lerp(ring2, k * .7 + hash(x * .1, z * .1) * .25); return [x, Math.max(h, D.lake) + .3, z, c.r, c.g, c.b]; });
          for (const t of [0, 1, 2, 0, 2, 3]) { rp.push(v[t][0], v[t][1], v[t][2]); rc.push(v[t][3], v[t][4], v[t][5]); }
        }
        for (let i = 0; i < rp.length; i += 9) { const ux = rp[i + 3] - rp[i], uz = rp[i + 5] - rp[i + 2], vx = rp[i + 6] - rp[i], vz = rp[i + 8] - rp[i + 2];
          if (uz * vx - ux * vz < 0) for (let j = 0; j < 3; j++) { [rp[i + 3 + j], rp[i + 6 + j]] = [rp[i + 6 + j], rp[i + 3 + j]]; [rc[i + 3 + j], rc[i + 6 + j]] = [rc[i + 6 + j], rc[i + 3 + j]]; } }
        if (rp.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3)); g.computeVertexNormals(); W.geo(g, 'stone', 0xd8ceb7); }
      }
      W.damAt = at(-200, 0);
    }

    // ---------- houses: courtyard houses wall to wall in lane rows ----------
    const MUD = [0xc8ad84, 0xb89a70, 0xa88d68, 0xc0a47c, 0xb4966c], NEW = [0xb8a484, 0xae9c7e, 0xbcaa8a, 0xb09a7a, 0xa89a84];
    const house = (x, z, w, d, rot, o) => {
      const g = okGround(x, z); if (g === null || (o.ok && !o.ok(x, z))) return false;
      const hb = o.h0 + r() * o.hr, v = o.vari ? o.vari() : [0, 1, 2, 3, 4, 5, 0, 1, 3, 5][Math.floor(r() * 10)];
      KDT.setHex(o.cols[Math.floor(r() * o.cols.length)]).multiplyScalar(.93 + r() * .12);
      put('h' + v, x, g, z, w, hb, d, rot, KDT.getHex());
      if (r() < (o.tank ?? .06)) { const [ax, az] = along(rot, (r() - .5) * w * .6, d * .3); put('tank', x + ax, g + hb, z + az, 1.6, 1.4, 1.6, 0, [0x2a2a2a, 0x3a6ab0, 0xd8d8d0][Math.floor(r() * 3)]); }
      if (r() < (o.yard ?? .07)) { const [ax, az] = along(rot, w * .12, -d * .12), s = 4 + r() * 3; put('crown', x + ax, g + s * .7, z + az, s, s * .9, s, r() * 6, r() < .5 ? 0x4a6a2a : 0x56702e); }
      nHouse++; if (Math.hypot(x - C[0], z - C[1]) < 2600) nCity++;
      return true;
    };
    // rows of plots along u, two rows back to back between lanes; fronts face the lanes
    const rows = (cx, cz, rot, hu, hv, o) => {
      const ux = Math.cos(rot), uz = -Math.sin(rot), vx = Math.sin(rot), vz = Math.cos(rot);
      let v = -hv + r() * 3;
      while (v < hv) {
        const d1 = o.d0 + r() * o.dr, d2 = o.d0 + r() * o.dr;
        for (const [dv, dd, back] of [[v + d1 / 2, d1, 0], [v + d1 + d2 / 2, d2, 1]]) {
          if (dv + dd / 2 > hv) break;
          let u = -hu + r() * 3;
          while (u < hu) {
            if (r() < (o.cross ?? .06)) { u += 5 + r() * 4; continue; }
            const w = o.w0 + r() * o.wr; if (u + w > hu) break;
            house(cx + ux * (u + w / 2) + vx * dv, cz + uz * (u + w / 2) + vz * dv, w, dd, back ? rot + PI : rot, o);
            u += w;
          }
        }
        v += d1 + d2 + o.l0 + r() * o.lr;
      }
    };
    // ---------- the old city: rampart square with four gates, the bazaars to the Char Suq, the Arg, the shrine ----------
    const OH = 450, ARG = [eOf(...P.arg), nOf(...P.arg)], KH = [eOf(...P.kherqa), nOf(...P.kherqa)];
    const inArg = (e, n) => Math.abs(e - ARG[0]) < 125 && Math.abs(n - ARG[1]) < 125, inKh = (e, n) => Math.abs(e - KH[0]) < 72 && Math.abs(n - KH[1]) < 72;
    const oldOk = (x, z) => { const e = eOf(x, z), n = nOf(x, z); return Math.abs(e) < OH - 14 && Math.abs(n) < OH - 14 && Math.abs(e) > 19 && Math.abs(n) > 19 && !inArg(e, n) && !inKh(e, n); };
    { const q = OH / 2;
      for (const [se, sn, k] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 0], [1, -1, 1]]) for (const [a, b] of [[-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5]]) {
        const [x, z] = kdL(se * q + a * q, sn * q + b * q);
        rows(x, z, E + ((k + (a * b > 0 ? 1 : 0)) % 2) * PI / 2 + (r() - .5) * .06, q / 2 + 2, q / 2 + 2, { ok: oldOk, cols: MUD, w0: 9, wr: 6, d0: 12, dr: 6, l0: 3.5, lr: 2.5, h0: 3.6, hr: 3.4, cross: .07, tank: .05 });
      }
    }
    // bazaar shop rows along the four streets: two-storey fronts with painted shutters and awnings
    { const AW = [0x2a6aa0, 0xc8402a, 0x2a8a5a, 0xd8a020, 0xe8e0d0, 0x8a3a8a, 0x3aa0a0];
      for (const ax of [0, 1]) for (const side of [-1, 1]) for (let a = -OH + 16; a < OH - 16;) {
        const w = 6 + r() * 3; a += w; if (Math.abs(a) < 34) continue;
        const e = ax ? side * 13 : a - w / 2, n = ax ? a - w / 2 : side * 13; if (inArg(e, n) || inKh(e, n)) continue;
        const [x, z] = kdL(e, n), g = W.height(x, z), rot = ax ? E + PI / 2 : E, hh = 6 + r() * 3;
        W.add('box', 'stone', x, g + hh / 2 - 1, z, w - .3, hh + 2, 8, rot, r() < .25 ? [0x7aa8b0, 0xd8c8a0, 0xc89a6a][Math.floor(r() * 3)] : MUD[Math.floor(r() * 5)], false);
        const [ox, oz] = ax ? [EV[0] * -side * 5, EV[1] * -side * 5] : [NV[0] * -side * 5, NV[1] * -side * 5];
        if (r() < .7) W.add('box', 'cloth', x + ox, g + 3.4, z + oz, w - .8, .25, 2.6, rot, AW[Math.floor(r() * AW.length)], false);
      }
      // the Char Suq: a domed crossing
      const g = W.height(C[0], C[1]);
      W.add('cylLo', 'stone', C[0], g + 6, C[1], 34, 14, 34, PI / 8, 0xb89a70); W.add('cylLo', 'stone', C[0], g + 15, C[1], 26, 4, 26, PI / 8, 0xc0a47c);
      put('dome', C[0], g + 17, C[1], 24, 10, 24, 0, 0xc4aa80);
      for (let k = 0; k < 4; k++) { const a = E + k * PI / 2, [x, z] = [C[0] + Math.cos(a) * 19, C[1] - Math.sin(a) * 19]; W.add('box', 'stone', x, g + 5, z, 3, 10, 14, a, 0x6a5a48, false); }
    }
    // rampart: mud walls with round bastions, gate towers at the four bazaar ends
    for (let k = 0; k < 4; k++) {
      const a = E + k * PI / 2, ca = Math.cos(a), sa = -Math.sin(a); // outward normal (east, north, west, south)
      const ox = ca * OH, oz = sa * OH, tx = -sa, tz = ca; // along the wall
      for (const sd of [-1, 1]) { const m = (OH + 14) / 2 * sd, x = C[0] + ox + tx * m, z = C[1] + oz + tz * m, g = W.height(x, z); W.add('box', 'stone', x, g + 3.5, z, 9, 11, OH - 14, a, 0xa88a60, false); coll(x, g + 3.5, z, 4.5, 5.5, (OH - 14) / 2, a); }
      for (let j = -4; j <= 4; j++) { if (!j) continue; const m = j * OH / 4, x = C[0] + ox + tx * m, z = C[1] + oz + tz * m; W.add('cylLo', 'stone', x, W.height(x, z) + 5, z, 16, 14, 16, 0, 0xa08458, false); }
      for (const sd of [-1, 1]) { const x = C[0] + ox + tx * 13 * sd, z = C[1] + oz + tz * 13 * sd, g = W.height(x, z); W.add('cyl', 'stone', x, g + 7, z, 12, 18, 12, 0, 0xae9064, false); W.add('box', 'stone', C[0] + ox, g + 14, C[1] + oz, 10, 4, 26, a, 0xa88a60, false); }
    }
    // the Arg: the citadel's curtain walls and towers, a gate on the bazaar side, palace and barrack blocks inside
    { const [x0, z0] = P.arg, g = W.height(x0, z0), q = 220;
      for (let e = 0; e < 4; e++) {
        const a = E + e * PI / 2, ox = Math.cos(a) * q / 2, oz = -Math.sin(a) * q / 2, tx = Math.sin(a), tz = Math.cos(a);
        if (e === 0) for (const sd of [-1, 1]) { const m = sd * (q / 2 + 14) / 2, x = x0 + ox + tx * m, z = z0 + oz + tz * m; W.add('box', 'stone', x, g + 7, z, 8, 16, q / 2 - 14, a, 0xa48660); coll(x, g + 7, z, 4, 8, (q / 2 - 14) / 2, a); W.add('cyl', 'stone', x0 + ox + tx * 12 * sd, g + 10, z0 + oz + tz * 12 * sd, 13, 22, 13, 0, 0xa88a62); }
        else { W.add('box', 'stone', x0 + ox, g + 7, z0 + oz, 8, 16, q, a, 0xa48660); coll(x0 + ox, g + 7, z0 + oz, 4, 8, q / 2, a); }
        W.add('cyl', 'stone', x0 + Math.cos(a + PI / 4) * q * .707, g + 10, z0 - Math.sin(a + PI / 4) * q * .707, 20, 24, 20, 0, 0xa08458);
      }
      W.add('box', 'stone', x0 + Math.cos(E) * q / 2, g + 17, z0 - Math.sin(E) * q / 2, 10, 6, 28, E, 0xa88a62, false); W.add('box', 'stone', x0 + Math.cos(E) * (q / 2 + 4.2), g + 5, z0 - Math.sin(E) * (q / 2 + 4.2), 1, 9, 9, E, 0x3a3028, false);
      const blk = (e, n, w, d, h, c) => { const x = x0 + EV[0] * e + NV[0] * n, z = z0 + EV[1] * e + NV[1] * n; W.add('box', 'stone', x, g + h / 2 - 1, z, w, h + 2, d, E, c, false); };
      blk(-40, 30, 70, 46, 13, 0xc0a47c); blk(-40, 30, 74, 50, 1.2, 0xa08660); put('dome', x0 + EV[0] * -40 + NV[0] * 30, g + 12, z0 + EV[1] * -40 + NV[1] * 30, 16, 7, 16, 0, 0xc8b088);
      for (let k = 0; k < 4; k++) { blk(-80 + k * 50, -80, 38, 14, 7, 0xb4966c); blk(-90, -40 + k * 40, 14, 30, 6, 0xae9268); }
      W.add('box', 'stone', x0 + EV[0] * 30 + NV[0] * 10, g + .3, z0 + EV[1] * 30 + NV[1] * 10, 70, .6, 70, E, 0xc8b490, false);
    }
    // the shrine precinct: Ahmad Shah Durrani's mausoleum (octagon, ribbed turquoise dome on a drum, gold finial) and the
    // Kherqa Sharif mosque (white and blue tile, four slender minarets), in a walled garden of cypresses on white paving
    { const [x0, z0] = P.kherqa, g = W.height(x0, z0), at = (e, n) => [x0 + EV[0] * e + NV[0] * n, z0 + EV[1] * e + NV[1] * n], Q = 120;
      W.add('box', 'stone', x0, g + .4, z0, Q - 4, 1.2, Q - 4, E, 0xeee8dc, false);
      for (let k = 0; k < 4; k++) { const a = E + k * PI / 2; for (const sd of [-1, 1]) { if (k === 3 && sd > 0) continue; const [x, z] = [x0 + Math.cos(a) * Q / 2 + Math.sin(a) * sd * Q / 4, z0 - Math.sin(a) * Q / 2 + Math.cos(a) * sd * Q / 4]; W.add('box', 'stone', x, g + 2.5, z, 1.6, 5, Q / 2, a, 0xe8e0d0); } }
      for (const [e, n] of [[-50, -50], [-50, 50], [50, -50], [50, 50], [-50, 0], [50, 0], [0, -50], [-25, -50], [25, -50], [-50, 25], [-50, -25], [50, 25], [50, -25], [25, 50], [-25, 50]]) { const [x, z] = at(e, n); W.add('coneT', 'leaf', x, g + 7, z, 4.5, 17, 4.5, 0, 0x2a4a2c, false); }
      // mausoleum (south half)
      { const [x, z] = at(0, -18);
        W.add('cylLo', 'stone', x, g + 8, z, 34, 16, 34, PI / 8 + E, 0xf2eee6); W.add('cylLo', 'stone', x, g + 15.4, z, 34.8, 2.4, 34.8, PI / 8 + E, 0x2a62a8, false);
        W.add('cyl', 'stone', x, g + 20.5, z, 22, 8, 22, 0, 0x3a9ab0); put('rib', x, g + 23.5, z, 23, 20, 23, 0, 0xffffff);
        W.add('cylLo', 'gold', x, g + 45, z, .9, 6, .9, 0, 0xffffff, false); W.add('sphere', 'gold', x, g + 44, z, 2.2, 2.2, 2.2, 0, 0xffffff, false); W.add('cone', 'gold', x, g + 49.5, z, 1.6, 3.5, 1.6, 0, 0xffffff, false);
        for (let k = 0; k < 4; k++) { const a = E + PI / 4 + k * PI / 2, px = x + Math.cos(a) * 15, pz = z - Math.sin(a) * 15; W.add('cylLo', 'stone', px, g + 18, pz, 4, 4, 4, 0, 0xf2eee6, false); put('dome', px, g + 20, pz, 4.4, 2.6, 4.4, 0, 0x3aa8b8); }
        coll(x, g + 20, z, 17, 20, 17, E);
      }
      // Kherqa Sharif mosque (north half)
      { const [x, z] = at(0, 30);
        W.add('box', 'stone', x, g + 7, z, 46, 14, 26, E, 0xf2f0ea); W.add('box', 'stone', x, g + 12.5, z, 46.6, 2, 26.6, E, 0x2a62a8, false);
        { const [px, pz] = at(0, 16.5); W.add('box', 'stone', px, g + 10, pz, 16, 20, 4, E, 0xf2f0ea); const [qx, qz] = at(0, 18.7); W.add('box', 'stone', qx, g + 9, qz, 9, 13, .6, E, 0x2a5aa0, false); }
        W.add('cylLo', 'stone', x, g + 16, z, 16, 4, 16, 0, 0x3a9ab0); put('dome', x, g + 18, z, 17, 11, 17, 0, 0xf4f2ec);
        for (const [e, n] of [[-24, -14], [24, -14], [-24, 14], [24, 14]]) { const [fx, fz] = at(e, 30 + n);
          W.add('cyl', 'stone', fx, g + 21, fz, 3.4, 42, 3.4, 0, 0xf0ece4, false); W.add('cylLo', 'stone', fx, g + 31, fz, 6.4, 1.4, 6.4, 0, 0x2a62a8, false); W.add('cylLo', 'stone', fx, g + 43, fz, 4.2, 2.2, 4.2, 0, 0xf0ece4, false); W.add('cone', 'stone', fx, g + 46.5, fz, 3.6, 5, 3.6, 0, 0x3aa8b8, false); }
        coll(x, g + 9, z, 23, 9, 13, E);
      }
    }
    // Shahr-e-Naw: the newer town west of the walls, a regular grid with wide streets and bigger compound houses
    { const BE = 124, BN = 88;
      for (let i = 0; i < 9; i++) for (let j = 0; j < 16; j++) {
        const e = -560 - BE / 2 - i * BE - (i > 3 ? 14 : 0), n = -880 + BN / 2 + j * BN + (j > 7 ? 14 : 0), [x, z] = kdL(e, n);
        if (Math.hypot(e, n) > 2500 || f.urban(x, z) < .25) continue;
        rows(x, z, E, BE / 2 - 9, BN / 2 - 9, { ok: (px, pz) => roadD(px, pz) > 22, cols: r() < .5 ? NEW : MUD, w0: 13, wr: 8, d0: 15, dr: 5, l0: 4, lr: 2, h0: 4, hr: 4.5, cross: 0, tank: .12, yard: .16, vari: () => [0, 1, 2, 5][Math.floor(r() * 4)] });
      }
    }
    // the mahallas round the old town: 200 m blocks of lane rows, turned block by block; plot by plot they thin out along a
    // noisy density field, so the built edge is ragged (no block outline, no circle) and scattered houses lead out into the desert
    const MT = .4, mDens = (x, z) => (1 - smooth(800, 1900, Math.hypot(x - C[0], z - C[1]) + (fbm(x * .0012 + 7, z * .0012, 2) - .5) * 1100)) * (.75 + .5 * fbm(x * .0016, z * .0016, 2));
    const nPreM = nHouse; { const blocks = []; for (let e = -2835; e <= 2900; e += 210) for (let n = -2835; n <= 2900; n += 210) blocks.push([e, n, r()]);
      blocks.sort((a, b) => a[2] - b[2]);
      for (const [e, n] of blocks) {
        if ((Math.abs(e) < OH + 60 && Math.abs(n) < OH + 60) || (e < -500 && e > -1700 && n > -900 && n < 600)) continue;
        const [x, z] = kdL(e, n);
        if (Math.hypot(e, n) > 3000 || Math.max(mDens(x, z), mDens(...kdL(e + 100, n + 100)), mDens(...kdL(e - 100, n - 100)), mDens(...kdL(e + 100, n - 100)), mDens(...kdL(e - 100, n + 100))) < MT - .07) continue;
        const brot = E + Math.floor(r() * 2) * PI / 2 + (r() - .5) * .2, bc = Math.cos(brot), bs = Math.sin(brot);
        // where the block is not deep inside dense fabric its outline frays: bays and spurs cut into the last 40-110 m
        const inner = (qx, qz) => { const e = eOf(qx, qz), n = nOf(qx, qz); return (Math.abs(e) < OH + 60 && Math.abs(n) < OH + 60) || (e < -500 && e > -1700 && n > -900 && n < 600); };
        const fray = (px, pz) => { const du = (px - x) * bc - (pz - z) * bs, dv = (px - x) * bs + (pz - z) * bc, alongU = Math.abs(du) > Math.abs(dv), sg = Math.sign(alongU ? du : dv) || 1;
          const qx = px + (alongU ? bc : bs) * sg * 70, qz = pz + (alongU ? -bs : bc) * sg * 70; // just across the nearest block edge
          if (inner(qx, qz) || mDens(qx, qz) > MT + .03) return true; // fabric continues there
          const ed = 96 - Math.max(Math.abs(du), Math.abs(dv)) + (fbm(px * .022 + 3, pz * .022, 2) - .5) * 150;
          return hash(px * .13, pz * .11) < smooth(-10, 70, ed); };
        rows(x, z, brot, 96, 96, { ok: (px, pz) => { const e = eOf(px, pz), n = nOf(px, pz), dn = mDens(px, pz); return !(Math.abs(e) < OH + 14 && Math.abs(n) < OH + 14) && !(e < -548 && e > -1700 && n > -890 && n < 640) && roadD(px, pz) > 20 && W.height(px, pz) < 75 && dn + (hash(px * .071, pz * .067) - .5) * .16 > MT && fray(px, pz); }, cols: r() < .3 ? NEW : MUD, ...(Math.hypot(x - C[0], z - C[1]) > 1350 ? { w0: 14, wr: 10, d0: 16, dr: 7, l0: 5, lr: 4 } : { w0: 11, wr: 8, d0: 14, dr: 6, l0: 4.5, lr: 3 }), h0: 3.6, hr: 3.6, cross: .05, tank: .07, yard: .09, vari: Math.hypot(x - C[0], z - C[1]) > 1350 ? () => (r() < .8 ? 6 + Math.floor(r() * 2) : Math.floor(r() * 6)) : null });
      }
    }
    W._nMah = [nPreM, nHouse - nPreM];
    // concrete blocks along Highway 1 through the city: broken frontage, varied setbacks and heights, shop rows between
    { const HC = [0xb4a286, 0xa89880, 0xa0927c, 0xb8a68a, 0x9c9488, 0xd2cabc, 0xa6b0aa, 0xc4b49a];
      for (let k = 0; k + 1 < R.length; k++) { const [ax, az] = R[k], [bx, bz] = R[k + 1], L = Math.hypot(bx - ax, bz - az), rot = Math.atan2(bx - ax, bz - az), nx = (bz - az) / L, nz = -(bx - ax) / L;
        for (const sd of [-1, 1]) for (let d = 0; d < L;) {
          const mx = ax + (bx - ax) * d / L, mz = az + (bz - az) * d / L, gap = fbm(mx * .006 + sd * 5, mz * .006, 2);
          const kind = gap < .4 ? 0 : r() < .35 ? 1 : 2, w = kind === 1 ? 8 + r() * 10 : 18 + r() * 16; d += w / 2;
          const sb = (kind === 1 ? 14 : 20) + r() * (kind === 1 ? 4 : 16), x = ax + (bx - ax) * d / L + nx * sd * sb, z = az + (bz - az) * d / L + nz * sd * sb; d += w / 2 + 3 + r() * 10;
          if (!kind || Math.hypot(x - C[0], z - C[1]) > 2300) continue;
          const g = okGround(x, z); if (g === null) continue;
          if (kind === 1) { // one-storey shop row with an awning
            const hh = 4 + r() * 1.5; W.add('box', 'stone', x, g + hh / 2 - 1, z, 9, hh + 2, w, rot, MUD[Math.floor(r() * 5)], false);
            if (r() < .8) W.add('box', 'cloth', x - nx * sd * 5.6, g + 3, z - nz * sd * 5.6, 2.4, .25, w - 1, rot, [0x2a6aa0, 0xc8402a, 0x2a8a5a, 0xd8a020, 0xe8e0d0][Math.floor(r() * 5)], false);
            continue;
          }
          const fl = r(), hh = fl < .2 ? 7 : fl < .75 ? 10 + Math.floor(r() * 2) * 3.4 : 17 + Math.floor(r() * 2) * 3.4, dd = 11 + r() * 6, turn = r() < .22, R2 = turn ? rot + PI / 2 : rot, A = turn ? w * .6 : dd, B = turn ? dd * 1.6 : w;
          W.add('box', 'building', x, g + hh / 2 - 1, z, A, hh + 2, B, R2, HC[Math.floor(r() * HC.length)], false); W.add('box', 'stone', x, g + hh + .4, z, A + .6, .8, B + .6, R2, 0x8a8274, false);
          if (r() < .3) W.add('box', 'stone', x, g + hh + 1.6, z, A * .4, 2.4, B * .3, R2, 0x9a9282, false); // stair head
          if (hh > 20) coll(x, g + hh / 2, z, A / 2, hh / 2, B / 2, R2);
          if (r() < .5) W.add('box', 'cloth', x - nx * sd * (dd / 2 + 1.2), g + 3.4, z - nz * sd * (dd / 2 + 1.2), 2.4, .25, w - 1, rot, [0x2a6aa0, 0xc8402a, 0x2a8a5a, 0xd8a020][Math.floor(r() * 4)], false);
        }
      }
    }
    // Arghandab town at the bridge and Panjwai in its green zone: bazaar towns of lane rows
    { const T = kdTowns();
      for (const [p, R0, cap, hMax] of [[T.a, 560, 1000, 60], [T.p, 560, 1000, T.hP + 6]]) { let m = 0;
        const cells = []; for (let a = -R0; a <= R0; a += 120) for (let b = -R0; b <= R0; b += 120) cells.push([a, b, Math.hypot(a, b)]); cells.sort((q, w) => q[2] - w[2]);
        for (const [a, b] of cells) {
          const x = p[0] + a, z = p[1] + b; if (Math.hypot(a, b) > R0 * (.7 + .5 * fbm(x * .003, z * .003, 2)) || m > cap) continue;
          // the town thins raggedly toward its edge; no plot on the hill face (slope and height above the plain)
          const n0 = nHouse; rows(x, z, E + (r() - .5) * .3, 54, 54, { ok: (px, pz) => { const d = Math.hypot(px - p[0], pz - p[1]); return d < R0 && roadD(px, pz) > 14 && W.slopeAt(px, pz) < .075 && W.height(px, pz) < hMax && hash(px * .05, pz * .05) > smooth(R0 * .45, R0, d) * .9; }, cols: MUD, w0: 10, wr: 6, d0: 12, dr: 5, l0: 4, lr: 3, h0: 3.6, hr: 3, cross: .08 }); m += nHouse - n0;
        }
      }
    }

    // the urban fringe out to about 3.5 km: loose walled compounds (a yard, one or two rooms) and dirt lanes in the sand
    // between the mahallas, thinning outward in clusters, the odd yard tree
    const occ = new Set(), ck = (i, j) => i * 100000 + j; // 24 m occupancy grid of every house so far
    for (let v = 0; v < 8; v++) for (const it of IL['h' + v]) occ.add(ck(Math.floor(it[0] / 24), Math.floor(it[2] / 24)));
    const near = (x, z, m = 1) => { const i = Math.floor(x / 24), j = Math.floor(z / 24); for (let a = -m; a <= m; a++) for (let b = -m; b <= m; b++) if (occ.has(ck(i + a, j + b))) return true; return false; };
    {
      let nY = 0; const lanes = [];
      for (let k = 0; k < 40000 && nY < 2100; k++) {
        const a = r() * PI * 2, d = 650 + Math.sqrt(r()) * 2950, x = C[0] + Math.cos(a) * d, z = C[1] + Math.sin(a) * d, e = eOf(x, z), n = nOf(x, z);
        if ((Math.abs(e) < OH + 30 && Math.abs(n) < OH + 30) || (e < -520 && e > -1720 && n > -910 && n < 660)) continue;
        if (r() > (1 - smooth(2800, 3600, d)) * (.2 + .8 * smooth(.35, .62, fbm(x * .0025 + 4, z * .0025 - 2, 2)))) continue;
        if (near(x, z)) continue;
        const g = okGround(x, z, .1); if (g === null || roadD(x, z) < 14 || kdGreen(x, z, g, .02) > .35 || kdRed(x, z) > .2) continue;
        const q = 20 + r() * 20, q2 = q * (.75 + r() * .5), rot = E + Math.floor(r() * 4) * PI / 2 + (r() - .5) * .3;
        put(r() < .5 ? 'ydA' : 'ydB', x, g, z, q, 1, q2, rot, MUD[Math.floor(r() * 5)]); occ.add(ck(Math.floor(x / 24), Math.floor(z / 24))); nY++;
        if (r() < .3) { const s = 5 + r() * 3; put('crown', x, g + s * .6, z, s, s, s, r() * 6, r() < .5 ? 0x4a6a2a : 0x56702e); }
        if (r() < .02) lanes.push([x, z, a]);
      }
      for (const [x0, z0, a0] of lanes) { let x = x0, z = z0, a = a0 + (r() - .5) * 1.2; const pts = [[x, z]];
        for (let s = 0; s < 30; s++) { a += (r() - .5) * .35; x += Math.cos(a) * 30; z += Math.sin(a) * 30; if (!inMap(x, z) || W.slopeAt(x, z) > .12 || f.riverT(x, z)[0] < 60) break; pts.push([x, z]); }
        if (pts.length > 5) ribbon(pts, () => 2.6, (px, pz) => W.height(px, pz) + .26, [H(0xd6c29c), H(0xd6c29c)], null, 0xd6c29c); }
      W._yards = nY;
    }
    // ---------- the green zone: field parcels turned with the river, vineyards in trench rows, orchards in rows ----------
    const K = kdDist(), fcols = [[H(0x4a6630), .18], [H(0x58702f), .18], [H(0x60763a), .18], [H(0x7a8244), .16], [H(0x8e904c), .12], [H(0x9a8a64), .1], [H(0x3e5a28), .08]];
    const vineD = H(0x3c4c26), vineL = H(0x66743a), GND = H(0x52683a), mudW = H(0x9c8464);
    const chunks = new Map(), orchards = [], edgeRows = [];
    { const BS = 360, seedOf = new Map();
      const seed = (bi, bj) => { const q = bi * 1000 + bj; let o = seedOf.get(q); if (!o) seedOf.set(q, o = [(bi + .5 + (hash(bi * 1.7 + .2, bj * .9 - .4) - .5) * .7) * BS, (bj + .5 + (hash(bi * .8 - 3.1, bj * 1.3 + .6) - .5) * .7) * BS]); return o; };
      const intrude = (bi, bj, px, pz) => { const [ox, oz] = seed(bi, bj), d0 = (px - ox) ** 2 + (pz - oz) ** 2; let m = -1e9;
        for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { if (!di && !dj) continue; const [nx, nz] = seed(bi + di, bj + dj), sep = Math.hypot(nx - ox, nz - oz); m = Math.max(m, (d0 - (px - nx) ** 2 - (pz - nz) ** 2) / (2 * sep)); }
        return m; };
      const gAt = (x, z) => { const g = W.height(x, z); return kdGreen(x, z, g, W.slopeAt(x, z)); };
      const nB = Math.ceil(13400 / BS);
      for (let bi = -nB; bi < nB; bi++) for (let bj = -nB; bj < nB; bj++) {
        const [sx, sz] = seed(bi, bj);
        if (Math.min(K.a(sx, sz), K.t(sx, sz) + 300, Math.hypot(sx - P.panjwai[0], sz - P.panjwai[1])) > 2700) continue;
        if (gAt(sx, sz) < .3 && gAt(sx + 150, sz) < .3 && gAt(sx - 150, sz) < .3 && gAt(sx, sz + 150) < .3 && gAt(sx, sz - 150) < .3) continue;
        const rs = f.riverT(sx, sz)[2] ?? f.segs.reduce((b, s) => { const d = Math.hypot((s[0] + s[2]) / 2 - sx, (s[1] + s[3]) / 2 - sz); return d < b[0] ? [d, s] : b; }, [1e9, null])[1];
        const ba = Math.atan2(rs[2] - rs[0], rs[3] - rs[1]) + (hash(bi + .3, bj - .7) - .5) * .35, cb = Math.cos(ba), sb = Math.sin(ba);
        const PW = 45 + hash(bi - 1.3, bj + 2.2) * 65, PD = 40 + hash(bi + 4.1, bj - .9) * 50, ou0 = hash(bi * .3, bj * 1.9) * PW, ov0 = hash(bi * 2.1, bj * .4) * PD;
        const hero = Math.min(Math.hypot(sx - P.arghandab[0], sz - P.arghandab[1]), Math.hypot(sx - P.panjwai[0], sz - P.panjwai[1]) + 500, Math.hypot(sx - P.babawali[0], sz - P.babawali[1]) + 800, Math.hypot(sx - D.cx, sz - D.cz) + 1200);
        const orchBlock = hash(bi + 7.7, bj - 2.2) < (hero < 3500 ? .55 : .25);
        const parcel = (uc, vc, pw, pd, i, j) => {
          const x = sx + uc * cb + vc * sb, z = sz - uc * sb + vc * cb;
          if (!inMap(x, z) || intrude(bi, bj, x, z) > -2) return;
          const g = W.height(x, z); if (g < 1.8) return;
          const [rt] = f.riverT(x, z), sl = W.slopeAt(x, z); if (rt < 14 || sl > .075 || (kdUrb(x, z) > .3 && Math.hypot(x - C[0], z - C[1]) < 3600) || W.onPad(x, z, 60) || roadD(x, z) < 16 || near(x, z, 2)) return;
          const gz = kdGreen(x, z, g, sl); if (gz < .5) return;
          const toW = (a, b) => [x + a * cb + b * sb, z - a * sb + b * cb];
          let hu = pw / 2 - 1.4, hv = pd / 2 - 1.4;
          const fits = () => [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]].every(([a, b]) => { const [px, pz] = toW(a, b); return intrude(bi, bj, px, pz) < 2; });
          if (!fits()) { hu *= .55; hv *= .55; if (!fits()) return; }
          if ([[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]].some(([a, b]) => near(...toW(a, b), 0))) { hu *= .6; hv *= .6; if ([[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]].some(([a, b]) => near(...toW(a, b), 0))) return; }
          const k = hash(i * 1.37, j * .91);
          let cc = null, acc = 0; for (const [c0, p] of fcols) { acc += p; if (k < acc) { cc = c0; break; } } cc ??= fcols[0][0];
          const kk = hash(i - 4, j + 1), kind = orchBlock && hash(i + 2, j - 3) < .6 ? 'orch' : kk < .3 ? 'vine' : kk < .52 ? 'wheat' : kk < .64 ? 'fallow' : 'field';
          if (kind === 'orch') cc = H(0x4a5c2c); else if (kind === 'fallow') cc = H(0x9a8a66); else if (kind === 'wheat') cc = hash(i + 9, j) < .5 ? H(0xa8a05a) : H(0x7c8a40);
          const tint = KDT.copy(cc).multiplyScalar(.92 + hash(i + 3, j) * .12).lerp(GND, (1 - smooth(.5, .8, gz)) * .6).clone();
          const key = Math.floor(x / 4000) * 100 + Math.floor(z / 4000); let ch = chunks.get(key); if (!ch) chunks.set(key, ch = { p: [], c: [] });
          const quad = (a0, b0, a1, b1, cq) => { // split into ~50 m cells so it follows the ground
            const na = Math.max(1, Math.ceil((a1 - a0) / 50)), nb = Math.max(1, Math.ceil((b1 - b0) / 50));
            for (let p = 0; p < na; p++) for (let q = 0; q < nb; q++) {
              const A0 = a0 + (a1 - a0) * p / na, A1 = a0 + (a1 - a0) * (p + 1) / na, B0 = b0 + (b1 - b0) * q / nb, B1 = b0 + (b1 - b0) * (q + 1) / nb;
              const cs = [[A0, B0], [A1, B0], [A1, B1], [A0, B1]].map(([a, b]) => { const [px, pz] = toW(a, b); return [px, W.height(px, pz) + .45, pz]; });
              for (const t of [0, 2, 1, 0, 3, 2]) { ch.p.push(...cs[t]); ch.c.push(cq.r, cq.g, cq.b); }
            }
          };
          if (kind === 'vine') { // the joie: raised mud trench rows, dark and light strips across the parcel
            const nS = Math.max(4, Math.round(hv * 2 / 8.5));
            for (let q = 0; q < nS; q++) quad(-hu, -hv + 2 * hv * q / nS, hu, -hv + 2 * hv * (q + .55) / nS, KDT.copy(q % 2 ? vineL : vineD).lerp(tint, .25).clone()), quad(-hu, -hv + 2 * hv * (q + .55) / nS, hu, -hv + 2 * hv * (q + 1) / nS, KDT.copy(vineL).lerp(tint, .5).clone());
          } else if (kind === 'wheat' || kind === 'fallow') { // drill rows or plough furrows: close tones in strips
            const nS = Math.max(3, Math.round(hu * 2 / (kind === 'wheat' ? 12 : 16))), c2 = KDT.copy(tint).multiplyScalar(kind === 'wheat' ? .86 : .9).clone();
            for (let q = 0; q < nS; q++) quad(-hu + 2 * hu * q / nS, -hv, -hu + 2 * hu * (q + 1) / nS, hv, q % 2 ? c2 : tint);
          } else { const nS = Math.max(2, Math.round(hv * 2 / 13)), c2 = KDT.copy(tint).multiplyScalar(.9).clone(); for (let q = 0; q < nS; q++) quad(-hu, -hv + 2 * hv * q / nS, hu, -hv + 2 * hv * (q + 1) / nS, q % 2 ? c2 : tint); } // clover and vegetable rows
          // a mud wall down one or two sides (2-2.6 m, the boundary walls of the bagh)
          const wall = (a0, b0, a1, b1) => { const [x0, z0] = toW(a0, b0), [x1, z1] = toW(a1, b1), L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 40)), dx = (x1 - x0) / L, dz = (z1 - z0) / L, nx = -dz * .45, nz = dx * .45, hh = 2 + hash(i + 1, j + 7) * .6;
            for (let s = 0; s < n; s++) { const ax = x0 + (x1 - x0) * s / n, az = z0 + (z1 - z0) * s / n, bx = x0 + (x1 - x0) * (s + 1) / n, bz = z0 + (z1 - z0) * (s + 1) / n, ga = W.height(ax, az) - .3, gb = W.height(bx, bz) - .3;
              const V = (px, py, pz) => [px, py, pz], A0 = V(ax + nx, ga, az + nz), A1 = V(bx + nx, gb, bz + nz), B0 = V(ax + nx, ga + hh, az + nz), B1 = V(bx + nx, gb + hh, bz + nz), C0 = V(ax - nx, ga, az - nz), C1 = V(bx - nx, gb, bz - nz), D0 = V(ax - nx, ga + hh, az - nz), D1 = V(bx - nx, gb + hh, bz - nz);
              for (const [tri, sh] of [[[A0, A1, B1], .86], [[A0, B1, B0], .86], [[C0, D1, C1], .72], [[C0, D0, D1], .72], [[B0, B1, D1], 1], [[B0, D1, D0], 1]]) { for (const v of tri) { ch.p.push(...v); ch.c.push(mudW.r * sh, mudW.g * sh, mudW.b * sh); } }
            } };
          const wk = hash(i + .7, j - .3);
          if (wk < .55) wall(-hu, hv + 1, hu, hv + 1);
          if (wk < .3) wall(hu + 1, -hv, hu + 1, hv);
          if (kind === 'orch') orchards.push([x, z, hu, hv, cb, sb, hero]);
          if (hash(i + .5, j + 9) < (kind === 'orch' ? .3 : .62)) edgeRows.push(wk < .55 ? [toW(-hu - 1.5, -hv), toW(-hu - 1.5, hv)] : [toW(-hu, hv + 1.5), toW(hu, hv + 1.5)]);
        };
        let v = -340 - ov0;
        for (let jj = 0; v < 340; jj++) {
          const pdj = PD * (.7 + .6 * hash(bi * 5.1 + jj, bj * .7 - 1)), vc = v + pdj / 2;
          let u = -340 - hash(bi * 2.3 - jj, bj + jj * .3) * PW;
          for (let ii = 0; u < 340; ii++) { const pw = PW * (.55 + .9 * hash(bi * 3.1 + ii * 1.3, bj - jj * .7 + .5)); parcel(u + pw / 2, vc, pw, pdj, bi * 97 + ii, bj * 89 + jj); u += pw; }
          v += pdj;
        }
      }
      let ci = 0;
      for (const ch of chunks.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ch.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(ch.c, 3)); g.computeVertexNormals(); W.geo(g, 'leaf', 0xfeef00 + (ci++)); }
    }
    // pomegranate and apricot orchards: rows of round crowns inside the parcels (the hero areas first); mulberry lines on parcel edges
    { let nT = 0; const CROWNS = 20000, TC = [0x3e5a26, 0x4a6a2a, 0x56702e, 0x445e28];
      orchards.sort((a, b) => a[6] - b[6] + (hash(a[0], a[1]) - hash(b[0], b[1])) * 2500);
      for (const [x, z, hu, hv, cb, sb] of orchards) {
        if (nT > CROWNS * .6) break;
        const sp = 7 + hash(x, z) * 2, rw = 9 + hash(z, x) * 3;
        for (let b = -hv + rw / 2; b < hv; b += rw) for (let a = -hu + sp / 2; a < hu; a += sp) {
          const px = x + a * cb + b * sb + (r() - .5) * 1.5, pz = z - a * sb + b * cb + (r() - .5) * 1.5, g = W.height(px, pz), s = 5.5 + r() * 2.5;
          put('crown', px, g + s * .55, pz, s, s * .85, s, r() * 6, TC[Math.floor(r() * 4)]); nT++;
        }
      }
      for (let q = edgeRows.length - 1; q > 0; q--) { const j = Math.floor(r() * (q + 1)); [edgeRows[q], edgeRows[j]] = [edgeRows[j], edgeRows[q]]; }
      for (const [[ax, az], [bx, bz]] of edgeRows) {
        if (nT > CROWNS) break;
        const L = Math.hypot(bx - ax, bz - az);
        for (let d = 4; d < L; d += 9) { const px = ax + (bx - ax) * d / L, pz = az + (bz - az) * d / L, g = W.height(px, pz), s = 7 + r() * 3; put('crown', px, g + s * .6, pz, s, s * 1.05, s, r() * 6, TC[Math.floor(r() * 4)]); nT++; }
      }
      W._crowns = nT;
    }
    // irrigation canals (juy) off the river, a dark thread through the parcels with a mulberry and willow line along one bank
    { const ark = f.G.rivers.find(v => v.name === 'Arghandab'), pts = chaikin(ark.pts.map(p => [p[0], p[1]]), 1); let nC = 0;
      for (const sd of [-1, 1]) for (const base of [420, 900]) {
        const off = []; let cum = 0;
        for (let k = 0; k < pts.length; k++) { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; if (k) cum += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
          const o = sd * base * (1 + .35 * (fbm(cum * .0011 + sd * 3 + base, 1.7, 2) - .5) * 2); off.push([pts[k][0] - (b[1] - a[1]) / l * o, pts[k][1] + (b[0] - a[0]) / l * o]); }
        const keep = (x, z) => { if (!inMap(x, z) || kdUrb(x, z) > .25 || W.onPad(x, z, 80)) return false; const g = W.height(x, z), sl = W.slopeAt(x, z); if (kdGreen(x, z, g, sl) < .6 || sl > .08 || f.riverT(x, z)[0] < 60) return false; const [s0, , , q0] = kdResv(x, z); return !(s0 > -450 && s0 < 3400 && Math.abs(q0) < 1800); };
        for (const run of runsOf(dense(off, 22), keep)) {
          ribbon(run, () => 1.8, (x, z) => W.height(x, z) + .62, [H(0x4a4c3c), H(0x3a4840)], null, 0x4a4c3c);
          for (let k = 0; k < run.length; k++) { if (fbm(k * .05 + base, sd * 4, 2) < .42) continue; const a = run[Math.max(0, k - 1)], b = run[Math.min(run.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
            for (const tsd of (k % 3 ? [1] : [1, -1])) { const o = tsd * (6 + r() * 3), px = run[k][0] + nx * o + (r() - .5) * 4, pz = run[k][1] + nz * o + (r() - .5) * 4, s = 6.5 + r() * 3; if (roadD(px, pz) < 14) continue; put('crown', px, W.height(px, pz) + s * .55, pz, s, s, s, r() * 6, [0x46642a, 0x52702e, 0x3e5a26][Math.floor(r() * 3)]); nC++; } }
        }
      }
      W._canalTrees = nC;
    }
    // qalats: square mud forts (5-7 m walls, round corner towers, rooms along the inside walls, a gate) in hamlets of
    // 3-8 along the canals of the green zone and at its desert edge; grape-drying huts (kishmish khana) beside them
    { const QL = [], segs = f.segs.filter(s => s[5] === 'Arghandab' || r() < .5); let tries = 0, nH = 0;
      const free = (x, z, rad, own = -1) => QL.every(([qx, qz, qr], i) => i === own || Math.hypot(x - qx, z - qz) > rad + qr + 14);
      let nQ = 0; const HS = [0, 1, 2, 3, 4, 5].map(k => [P.arghandab[0] + Math.cos(k * 1.05 + .3) * 900, P.arghandab[1] + Math.sin(k * 1.05 + .3) * 900]);
      while (nQ < 330 && tries++ < 1200) {
        const s = segs[Math.floor(r() * segs.length)], t = r(), dx = s[2] - s[0], dz = s[3] - s[1], l = Math.hypot(dx, dz) || 1, off = (r() < .5 ? -1 : 1) * (s[5] === 'Arghandab' ? 260 + Math.pow(r(), .7) * 1300 : 120 + r() * 380);
        const [hx, hz] = tries <= HS.length ? HS[tries - 1] : [s[0] + dx * t - dz / l * off, s[1] + dz * t + dx / l * off]; if (!inMap(hx, hz) || Math.hypot(hx - C[0], hz - C[1]) < 2400) continue;
        const rot0 = Math.atan2(dx, dz) + (r() - .5) * .3; let n = 3 + Math.floor(r() * 6);
        for (let k = 0; k < n * 3 && n > 0; k++) {
          const a = r() * PI * 2, d = 30 + r() * 230, x = hx + Math.cos(a) * d, z = hz + Math.sin(a) * d, q = 30 + r() * 40;
          const g = okGround(x, z, .1); if (g === null || !free(x, z, q * .72) || roadD(x, z) < q * .7 + 10 || kdUrb(x, z) > .3) continue;
          const rot = rot0 + Math.floor(r() * 4) * PI / 2 + (r() - .5) * .12;
          const own = QL.length; QL.push([x, z, q * .72]); nQ++; put(r() < .5 ? 'qA' : 'qB', x, g, z, q, 1, q, rot, MUD[Math.floor(r() * 5)]); coll(x, g + 3, z, q / 2, 4, q / 2, rot);
          for (let j = 0, nt = 2 + Math.floor(r() * 3); j < nt; j++) { const [ox, oz] = along(rot, (r() - .5) * q * .4, (r() - .6) * q * .35), s = 5 + r() * 3; put('crown', x + ox, g + s * .6, z + oz, s, s, s, r() * 6, 0x4a6a2a); }
          if (r() < .65) { const gs = r() < .5 ? 1 : -1; for (let j = 0, nt = 6 + Math.floor(r() * 8); j < nt; j++) { const [ox, oz] = along(rot, (r() - .5) * q * 1.1, gs * (q / 2 + 8 + r() * 22)), px = x + ox, pz = z + oz, s = 6 + r() * 3, gy = W.height(px, pz); if (gy < 1.8) continue; put('crown', px, gy + s * .55, pz, s, s * .95, s, r() * 6, [0x46642a, 0x52702e, 0x4a6a2a][Math.floor(r() * 3)]); } }
          for (let j = 0, nh = r() < .35 ? 2 : 1; j < nh; j++) { // drying huts outside a wall
            const side = j ? -1 : 1, L = 25 + r() * 10, [ox, oz] = along(rot, side * (q / 2 + 9), (r() - .5) * q * .4), px = x + ox, pz = z + oz;
            if (!free(px, pz, 2, own) || W.height(px, pz) < 2.5) continue; const gh = W.height(px, pz); put('hut', px, gh, pz, 10, 8, L, rot, [0xc4a478, 0xb8986c, 0xccb084][Math.floor(r() * 3)]); QL.push([px, pz, 14]); nH++;
          }
          n--;
        }
      }
      // more drying huts along field edges
      for (let k = 0; k < 140 && edgeRows.length; k++) { const [[ax, az], [bx, bz]] = edgeRows[Math.floor(r() * edgeRows.length)], px = (ax + bx) / 2, pz = (az + bz) / 2, g = W.height(px, pz); if (g < 2.5 || !free(px, pz, 16)) continue; put('hut', px, g, pz, 10, 8, 26 + r() * 8, Math.atan2(bx - ax, bz - az), 0xc0a074); QL.push([px, pz, 14]); nH++; }
      // the vineyard hut fields round Arghandab town and below Baba Wali: kishmish khana in twos and threes on the vine plots
      for (const [cx, cz, R0, want] of [[P.arghandab[0] + 60, P.arghandab[1] + 60, 420, 7], [(P.arghandab[0] + P.babawali[0]) / 2 - 80, (P.arghandab[1] + P.babawali[1]) / 2 + 60, 380, 7]]) {
        let m = 0;
        for (let k = 0; k < 160 && m < want; k++) {
          const a = r() * PI * 2, d = Math.sqrt(r()) * R0, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, g = W.height(x, z);
          if (g < 1.8 || W.slopeAt(x, z) > .1 || f.riverT(x, z)[0] < 30 || roadD(x, z) < 16 || !free(x, z, 16)) continue;
          const rot = E + (r() < .5 ? 0 : PI / 2) + (r() - .5) * .2;
          for (let j = 0, nh = 1 + Math.floor(r() * 2); j < nh && m < want; j++) { const [ox, oz] = along(rot, 0, j * 16), px = x + ox, pz = z + oz; if (!free(px, pz, 10)) continue; put('hut', px, W.height(px, pz), pz, 10, 8, 28 + r() * 8, rot, [0xc4a478, 0xb8986c, 0xccb084][Math.floor(r() * 3)]); QL.push([px, pz, 14]); nH++; m++; }
        }
      }
      W._qalats = IL.qA.length + IL.qB.length; W._ql = IL.qA.slice(0, 6).map(q => [Math.round(q[0]), Math.round(q[2])]); W._huts = nH;
      // dirt tracks out of the hamlets into the desert
      for (let k = 0; k < 90; k++) {
        const [x0, z0] = k % 2 ? QL[Math.floor(r() * QL.length)] ?? [0, 0] : [(r() - .5) * 24000, (r() - .5) * 24000]; let x = x0, z = z0, a = r() * PI * 2; const pts = [[x, z]];
        for (let s = 0; s < 120; s++) { a += (r() - .5) * .25; x += Math.sin(a) * 35; z += Math.cos(a) * 35; if (!inMap(x, z) || f.riverT(x, z)[0] < 160 || W.slopeAt(x, z) > .12 || W.onPad(x, z, 60)) break; pts.push([x, z]); }
        if (pts.length > 8) ribbon(pts, () => 3.2, (px, pz) => W.height(px, pz) + .28, [H(0xdac6a0), H(0xdac6a0)], null, 0xdac6a0);
      }
    }

    // ---------- the desert floor: camel-thorn scrub, kuchi tent camps, ruined compounds ----------
    { let n = 0;
      for (let k = 0; k < 70000 && n < 7500; k++) {
        const x = (r() - .5) * 26000, z = (r() - .5) * 26000, d = Math.min(K.a(x, z), K.t(x, z));
        if (d > 5200 || r() > (d < 2600 ? .9 : .45)) continue;
        const g = W.height(x, z); if (g < 3 || W.slopeAt(x, z) > .16 || W.onPad(x, z, 60) || kdGreen(x, z, g, W.slopeAt(x, z)) > .2 || kdUrb(x, z) > .2) continue;
        for (let j = 0, nc = 2 + Math.floor(r() * 4); j < nc; j++) { const px = x + (r() - .5) * 36, pz = z + (r() - .5) * 36, s = 2.2 + r() * 2.8; W.add('blob', 'leaf', px, W.height(px, pz) + s * .2, pz, s, s * .55, s * (.8 + r() * .4), r() * 6, [0x8a8a5a, 0x7a7a4e, 0x9a9262, 0x8e7e58][Math.floor(r() * 4)], false); n++; }
      }
      for (let k = 0, m = 0; k < 400 && m < 26; k++) { // kuchi camps: black goat-hair tents near the green-zone edge
        const x = (r() - .5) * 24000, z = (r() - .5) * 24000, d = Math.min(K.a(x, z), K.t(x, z)); if (d < 1500 || d > 3500) continue;
        const g = okGround(x, z, .08); if (g === null || kdRed(x, z) > .3) continue;
        for (let j = 0, nt = 4 + Math.floor(r() * 6); j < nt; j++) { const a = r() * 6.28, rr = 15 + r() * 50, px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr; W.add('pyr', 'cloth', px, W.height(px, pz) + 1.2, pz, 9 + r() * 4, 2.6, 6 + r() * 2, r() * 6, 0x2a2624, false); }
        for (let j = 0; j < 12; j++) W.add('blob', 'leaf', x + (r() - .5) * 120, W.height(x, z) + .6, z + (r() - .5) * 120, 1.4, 1, 1.8, r() * 6, r() < .5 ? 0xd8d0c0 : 0x3a3430, false);
        m++;
      }
      for (let k = 0, m = 0; k < 600 && m < 70; k++) { // ruined compounds: broken walls of uneven height
        const x = (r() - .5) * 25000, z = (r() - .5) * 25000, d = Math.min(K.a(x, z), K.t(x, z)); if (d > 3200) continue;
        const g = okGround(x, z, .1); if (g === null || kdGreen(x, z, g, .02) > .5 || kdUrb(x, z) > .2) continue;
        const q = 20 + r() * 26, rot = r() * PI;
        for (let e = 0; e < 4; e++) { const a = rot + e * PI / 2; for (let p = 0; p < 3; p++) { if (r() < .15) continue; const m2 = (p - 1) * q / 3, [ox, oz] = along(a, m2, q / 2), hh = .8 + r() * 3.6; W.add('box', 'stone', x + ox, g + hh / 2 - .5, z + oz, q / 3 - r() * 3, hh + 1, 1.3, a, 0xb49a74, false); } }
        m++;
      }
    }

    // desert wells: a stone well head, tracks worn out from it in three or four directions, a kuchi camp and its flock
    // beside it, and the camel-thorn thick round it in clumps
    for (const [wx, wz] of [[3500, -6560], [-5420, 5480], [-7800, -3200], [6200, 8200], [-2400, -5200], [9400, -900], [-9000, 9000]]) {
      const g = okGround(wx, wz, .1); if (g === null || kdRed(wx, wz) > .3 || kdGreen(wx, wz, g, .02) > .2) continue;
      W.add('cyl', 'stone', wx, g + .5, wz, 4, 1.6, 4, 0, 0xa08c70, false); W.add('box', 'stone', wx, g + 2.4, wz, 5, .4, .4, 0, 0x5a4a3a, false); W.add('blob', 'stone', wx + 6, g + .2, wz + 3, 9, .5, 7, 0, 0x8a7a62, false);
      for (let k = 0, nt = 3 + Math.floor(r() * 2); k < nt; k++) { let x = wx, z = wz, a = k * PI * 2 / nt + r() * .8; const pts = [[x, z]];
        for (let s = 0; s < 80; s++) { a += (r() - .5) * .22; x += Math.sin(a) * 30; z += Math.cos(a) * 30; if (!inMap(x, z) || W.slopeAt(x, z) > .12 || f.riverT(x, z)[0] < 80 || W.onPad(x, z, 60)) break; pts.push([x, z]); }
        if (pts.length > 6) ribbon(pts, () => 2.8, (px, pz) => W.height(px, pz) + .28, [H(0xe0ceaa), H(0xe0ceaa)], null, 0xe0ceaa); }
      { const ca = r() * PI * 2, cx = wx + Math.cos(ca) * 160, cz = wz + Math.sin(ca) * 160;
        for (let j = 0, nt = 5 + Math.floor(r() * 4); j < nt; j++) { const a = r() * 6.28, rr = 12 + r() * 40, px = cx + Math.cos(a) * rr, pz = cz + Math.sin(a) * rr; W.add('pyr', 'cloth', px, W.height(px, pz) + 1.3, pz, 10 + r() * 4, 2.8, 6.5 + r() * 2, r() * 6, 0x2a2624, false); }
        for (let j = 0; j < 30; j++) { const px = cx + (r() - .5) * 160, pz = cz + 60 + (r() - .5) * 120; W.add('blob', 'leaf', px, W.height(px, pz) + .6, pz, 1.4, 1, 1.8, r() * 6, r() < .6 ? 0xd8d0c0 : 0x3a3430, false); }
        W.add('box', 'metal', cx + 30, W.height(cx + 30, cz) + 1.2, cz, 2.2, 2, 5, r() * 6, 0x2a5a9a, false); }
      for (let c = 0; c < 140; c++) { const a = r() * PI * 2, d = 40 + Math.sqrt(r()) * 1000, x = wx + Math.cos(a) * d, z = wz + Math.sin(a) * d, gy = W.height(x, z); if (W.slopeAt(x, z) > .15 || kdGreen(x, z, gy, .02) > .2) continue;
        for (let j = 0, nb = 3 + Math.floor(r() * 5); j < nb; j++) { const px = x + (r() - .5) * 22, pz = z + (r() - .5) * 22, sz = 2 + r() * 2.2; W.add('blob', 'leaf', px, W.height(px, pz) + sz * .22, pz, sz, sz * .6, sz * (.8 + r() * .4), r() * 6, [0x8a8a5a, 0x7a7a4e, 0x9a9262, 0x6e6a44][Math.floor(r() * 4)], false); } }
    }
    // boulder spills at the foot of the rock ridges and loose stone on the gravel plains
    for (let k = 0, m = 0; k < 9000 && m < 1100; k++) {
      const x = (r() - .5) * 26000, z = (r() - .5) * 26000, g = W.height(x, z), sl = W.slopeAt(x, z);
      if (g < 3 || sl > .3 || W.onPad(x, z, 80) || kdUrb(x, z) > .15 || kdRed(x, z) > .2 || kdGreen(x, z, g, sl) > .1 || f.riverT(x, z)[0] < 200) continue;
      if (sl < .05 && r() < .7) continue;
      for (let j = 0, nb = 2 + Math.floor(r() * 5); j < nb; j++) { const px = x + (r() - .5) * 40, pz = z + (r() - .5) * 40, s = 2.5 + r() * 5; W.add('blob', 'rock', px, W.height(px, pz) + s * .15, pz, s, s * .6, s * (.7 + r() * .5), r() * 6, [0x6a5444, 0x7a6450, 0x5e4a3c][Math.floor(r() * 3)], false); m++; }
    }
    // ---------- Kandahar Airfield: HAS rows, the ramp with transports, T-wall lines, B-huts, clamshell, boardwalk, berm ----------
    // (the support areas sit west of the shelter row, so the view from the tower over the shelters takes them in)
    { const BX = 0, BZ = -11200, gB = W.height(BX, BZ), conc = 0xaea48e, tw = 0x9a968e;
      const twall = (x0, z0, x1, z1, h = 5.5) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 100)), rot = Math.atan2(x1 - x0, z1 - z0);
        for (let k = 0; k < n; k++) { const x = x0 + (x1 - x0) * (k + .5) / n, z = z0 + (z1 - z0) * (k + .5) / n, g = W.height(x, z); W.add('box', 'stone', x, g + h / 2 - .3, z, 2, h + .6, L / n - .4, rot, tw, false); W.add('box', 'stone', x, g + .6, z, 3.8, 1.2, L / n - .4, rot, 0x8e8a82, false); W.add('box', 'stone', x + Math.cos(rot) * 4, g + .05, z - Math.sin(rot) * 4, 4.5, .3, L / n - .4, rot, 0x9a8466, false); coll(x, g + h / 2, z, .6, h / 2, L / n / 2, rot); } };
      // 14 hardened aircraft shelters west of the runway: pale concrete arches 30 m wide, 13 m high, dark mouths toward it
      for (let k = 0; k < 14; k++) {
        const z = BZ - 910 + k * 140, x = -700, arch = new THREE.CylinderGeometry(15, 15, 40, 18, 1, true, 0, PI);
        arch.rotateZ(PI / 2); arch.translate(x, gB - 1.5, z); W.geo(arch, 'stone', 0xcac4b8);
        const mouth = new THREE.CircleGeometry(14.2, 16, 0, PI); mouth.rotateY(PI / 2); mouth.translate(x + 19.6, gB - 1.5, z); // facing +x
        W.geo(mouth, 'stone', 0x262624);
        const ring = new THREE.RingGeometry(14.2, 15.4, 16, 1, 0, PI); ring.rotateY(PI / 2); ring.translate(x + 20.1, gB - 1.5, z); W.geo(ring, 'stone', 0xdedad0);
        W.add('box', 'stone', x - 19, gB + 6, z, 2.4, 13, 30, 0, 0xa8a498, false);
        W.add('box', 'stone', x + 56, W.height(x + 56, z) + .2, z, 52, .6, 30, 0, conc, false); coll(x, gB + 7, z, 20, 7, 15, 0);
        if (k < 13) twall(x - 22, z + 70, x + 30, z + 70, 6);
      }
      for (let z = BZ - 1000; z < BZ + 1000; z += 100) W.add('box', 'stone', -606, W.height(-606, z + 50) + .2, z + 50, 24, .6, 100, 0, conc, false);
      twall(-745, BZ - 1000, -745, BZ + 1000, 6);
      // the ramp: concrete pads with parked transports, T-walls round it
      for (let x = -1250; x < -850; x += 100) for (let z = BZ - 700; z < BZ + 700; z += 100) W.add('box', 'stone', x + 50, W.height(x + 50, z + 50) + .2, z + 50, 100, .8, 100, 0, conc, false);
      for (let k = 0; k < 10; k++) { const x = -1130 + (k % 2) * 190, z = BZ - 640 + k * 135, rot = PI / 2, gy = W.height(x, z) + .5;
        W.add('box', 'metal', x, gy + 4.4, z, 6, 6, 46, rot, 0x5e646c, false); W.add('box', 'metal', x - 3, gy + 7.4, z, 6.5, 1, 52, rot, 0x60666e, false);
        W.add('box', 'metal', x + 21, gy + 10.5, z, 6, 9, 1, rot, 0x585e66, false); W.add('box', 'metal', x + 21, gy + 7.2, z, 4, .6, 20, rot, 0x585e66, false);
        W.add('box', 'metal', x - 24, gy + 4.4, z, 2, 4, 4.4, rot, 0x6a7076, false); }
      twall(-1270, BZ - 720, -1270, BZ + 720); twall(-830, BZ - 720, -830, BZ + 720); twall(-1270, BZ - 720, -830, BZ - 720); twall(-1270, BZ + 720, -830, BZ + 720);
      // B-hut and tent rows, the clamshell, the boardwalk
      for (let i = 0; i < 8; i++) for (let j = 0; j < 12; j++) { const x = -1350 - i * 42, z = BZ - 650 + j * 34; if (r() < .1) continue; const tent = i > 5, gh = W.height(x, z); W.add('box', 'stone', x, gh + 1.6, z, 9, 4, 22, 0, tent ? 0xc8b896 : 0xa89878, false); W.add('pyr', 'stone', x, gh + 4.4, z, 7, 1.6, 22, 0, tent ? 0xbcaa88 : 0x6e6252, false); }
      twall(-1320, BZ - 690, -1320, BZ + 690, 4); twall(-1700, BZ - 690, -1700, BZ + 690, 4);
      { const cs = new THREE.CylinderGeometry(26, 26, 76, 18, 1, true, 0, PI); cs.rotateX(PI / 2); cs.rotateZ(PI / 2); cs.translate(-1050, gB, BZ + 960); W.geo(cs, 'cloth', 0xf0ece4); }
      for (const [x, z, w, d] of [[-1530, BZ + 860, 210, 12], [-1530, BZ + 1060, 210, 12], [-1430, BZ + 960, 12, 210], [-1630, BZ + 960, 12, 210]]) W.add('box', 'stone', x, W.height(x, z) + 1, z, w, 1.4, d, 0, 0x8a6a48, false);
      W.add('box', 'stone', -1530, W.height(-1530, BZ + 960) + .3, BZ + 960, 120, .5, 70, 0, 0x7a8a5a, false);
      for (let k = 0; k < 24; k++) { const a = k % 6, s = Math.floor(k / 6), x = s < 2 ? -1630 + (s ? 200 : 0) + (s ? -10 : 10) : -1610 + a * 32, z = s < 2 ? BZ + 880 + a * 32 : BZ + (s === 2 ? 870 : 1050); W.add('box', 'stone', x, W.height(x, z) + 2, z, 8, 4, 8, 0, [0xd8d0c0, 0x2a6aa0, 0xc8402a, 0xd8b020][k % 4], false); }
      // perimeter berm with the patrol road inside it (gap for the approach)
      const berm = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 100)), rot = Math.atan2(x1 - x0, z1 - z0), nx = (z1 - z0) / L, nz = -(x1 - x0) / L;
        for (let k = 0; k < n; k++) { const x = x0 + (x1 - x0) * (k + .5) / n, z = z0 + (z1 - z0) * (k + .5) / n; if (Math.abs(x) < 360 && z > BZ) continue; const g = W.height(x, z);
          W.add('box', 'stone', x, g + 1, z, 14, 5, L / n + 1, rot, 0xb09a78, false); W.add('box', 'stone', x + nx * 16, g + .15, z + nz * 16, 8, .5, L / n + 1, rot, 0x9a907c, false); } };
      berm(-1850, BZ - 1650, 1000, BZ - 1650); berm(1000, BZ - 1650, 1000, BZ + 1550); berm(1000, BZ + 1550, -1850, BZ + 1550); berm(-1850, BZ + 1550, -1850, BZ - 1650);
    }
    // the Arghandab strip: a FOB west of the pad inside a HESCO perimeter with guard towers, walled compounds of tents and
    // containers, a vehicle park and a helipad
    { const BZ = 11200, hesco = (x0, z0, x1, z1, h = 3.4) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 60)), rot = Math.atan2(x1 - x0, z1 - z0);
        for (let k = 0; k < n; k++) { const x = x0 + (x1 - x0) * (k + .5) / n, z = z0 + (z1 - z0) * (k + .5) / n, g = W.height(x, z); W.add('box', 'stone', x, g + h / 2 - .2, z, 3, h, L / n, rot, 0x8e7a5c, false); W.add('box', 'stone', x, g + h - .1, z, 3.2, .3, L / n, rot, 0x766650, false); } };
      const tower = (x, z) => { const g = W.height(x, z); W.add('box', 'stone', x, g + 6, z, 4, 12, 4, 0, 0x8a8478, false); W.add('box', 'stone', x, g + 13, z, 7, 3, 7, 0, 0x6e685c, false); W.add('pyr', 'stone', x, g + 15.2, z, 8.4, 1.8, 8.4, 0, 0x4e4a40, false); };
      const X0 = -540, X1 = -1060, Z0 = BZ - 420, Z1 = BZ + 560;
      hesco(X0, Z0, X0, Z1); hesco(X1, Z0, X1, Z1); hesco(X0, Z0, X1, Z0); hesco(X0, Z1, X1, Z1);
      for (const [x, z] of [[X0, Z0], [X0, Z1], [X1, Z0], [X1, Z1], [X0, BZ + 70], [X1, BZ + 70], [(X0 + X1) / 2, Z0], [(X0 + X1) / 2, Z1]]) tower(x, z);
      for (const [x, z, q] of [[-650, BZ - 290, 130], [-650, BZ - 100, 120], [-680, BZ + 120, 150], [-690, BZ + 400, 130], [-900, BZ + 300, 140], [-900, BZ - 220, 150]]) {
        const g = W.height(x, z);
        W.add('box', 'stone', x, g + .15, z, q - 4, .4, q - 4, 0, 0x9a9488, false); // gravel floor
        for (let e = 0; e < 4; e++) { const a = e * PI / 2, [ox, oz] = along(a, 0, q / 2); W.add('box', 'stone', x + ox, g + 1.4, z + oz, q, 3, 2.6, a, 0x9a8462, false); }
        tower(x + q / 2 - 4, z + q / 2 - 4);
        for (let j = 0; j < 8; j++) W.add('box', 'cloth', x + ((j % 4) - 1.5) * q * .2, g + 1.8, z + (Math.floor(j / 4) - .5) * q * .42, 9, 3.6, 22, 0, j % 3 ? 0xd0c4a4 : 0xb4a888, false);
        for (let j = 0; j < 5; j++) W.add('box', 'metal', x - q * .38, g + 1.3, z + (j - 2) * 8, 12, 2.6, 2.5, PI / 2, [0x6a7a5a, 0x8a6a4a, 0x5a6a7a, 0xb0a080, 0x7a5a4a][j], false);
      }
      for (let k = 0; k < 12; k++) { const x = -980 + (k % 4) * 12, z = BZ + 470 - Math.floor(k / 4) * 16, g = W.height(x, z); W.add('box', 'metal', x, g + 1.4, z, 3.2, 2.8, 7, 0, 0x5a6248, false); }
      { const x = -800, z = BZ + 470, g = W.height(x, z); W.add('cylLo', 'stone', x, g + .3, z, 40, .6, 40, 0, 0x8a8a84, false); W.add('cylLo', 'stone', x, g + .65, z, 16, .1, 16, 0, 0xe8e4dc, false);
        W.add('box', 'metal', x + 4, g + 2.4, z, 3, 3, 16, .4, 0x4e5a44, false); W.add('box', 'metal', x + 4, g + 4.4, z, 1, .3, 20, 1.2, 0x2e2e2e, false); }
      // the small HESCO squares east of the pad
      for (const [x, z, q] of [[650, BZ - 200, 80], [650, BZ + 500, 60]]) { const g = W.height(x, z); for (let e = 0; e < 4; e++) { const a = e * PI / 2, [ox, oz] = along(a, 0, q / 2); W.add('box', 'stone', x + ox, g + 1.4, z + oz, q, 3, 2.4, a, 0x9a8462, false); } tower(x + q / 2 - 3, z + q / 2 - 3); }
    }

    // ---------- Baba Wali: the hilltop shrine above the river, a green dome on a white drum ----------
    { let [x, z] = P.babawali, best = -1; const rb = rng(5150); for (let k = 0; k < 80; k++) { const px = P.babawali[0] + (rb() - .5) * 300, pz = P.babawali[1] + (rb() - .5) * 300, h = W.height(px, pz); if (h > best && W.slopeAt(px, pz) < .22) { best = h; x = px; z = pz; } }
      const g = W.height(x, z);
      // a low paved terrace inside a whitewashed perimeter wall (gate to the south), the shrine an octagon under a drum and a
      // flattened green dome, a small portal, the minaret at one corner
      W.add('box', 'stone', x, g + .2, z, 64, 2.4, 48, E, 0xe0d6c0);
      for (const [la, lb, sx, sz] of [[0, 24, 64, 1.2], [-19, -24, 26, 1.2], [19, -24, 26, 1.2], [-32, 0, 1.2, 48], [32, 0, 1.2, 48]]) { const [ox, oz] = along(E, la, lb); W.add('box', 'stone', x + ox, g + 2.2, z + oz, sx, 2.8, sz, E, 0xf0ece2, false); }
      W.add('cylLo', 'stone', x, g + 5.5, z, 22, 9, 22, PI / 8 + E, 0xf4f0e6); W.add('cylLo', 'stone', x, g + 9.6, z, 22.6, 1.2, 22.6, PI / 8 + E, 0x3a8a6a, false);
      W.add('cyl', 'stone', x, g + 12.2, z, 15, 4, 15, 0, 0xf0ece2); put('dome', x, g + 14, z, 17, 6.5, 17, 0, 0x3a8a4a); W.add('cone', 'gold', x, g + 21.5, z, 1, 2.6, 1, 0, 0xffffff, false);
      { const [ox, oz] = along(E + PI / 2, 0, -13); W.add('box', 'stone', x + ox, g + 5, z + oz, 10, 10, 5, E, 0xf4f0e6, false); const [px, pz] = along(E + PI / 2, 0, -15.6); W.add('box', 'stone', x + px, g + 4.2, z + pz, 5, 6.5, .5, E, 0x2a6a5a, false); }
      { const [ox, oz] = along(E, 26, 18); W.add('cyl', 'stone', x + ox, g + 12, z + oz, 2.6, 24, 2.6, 0, 0xf0ece2, false); W.add('cylLo', 'stone', x + ox, g + 18, z + oz, 4, 1, 4, 0, 0x3a8a6a, false); W.add('cone', 'stone', x + ox, g + 25.5, z + oz, 3, 3.5, 3, 0, 0x3a8a4a, false); }
      for (let k = 0; k < 10; k++) { const a = k * .63, px = x + Math.cos(a) * 40, pz = z + Math.sin(a) * 33; W.add('broad', 'tree', px, W.height(px, pz) + 6, pz, 9, 12, 9, k, 0x4a6a2a, false); }
      coll(x, g + 8, z, 12, 9, 12, E);
    }
    // ---------- Chehel Zina: forty steps cut up a rock face to the inscription niche, a terrace at the foot ----------
    { let best = null, bs = 0; const rc = rng(4040); for (let k = 0; k < 700; k++) { const a = rc() * 6.28, d = 200 + rc() * 2600, x = P.chehelzina[0] + Math.cos(a) * d, z = P.chehelzina[1] + Math.sin(a) * d, h = W.height(x, z), s = W.slopeAt(x, z);
        if (!(h > 60 && h < 220 && s > bs && s < 1.2)) continue; const gx = W.height(x + 30, z) - W.height(x - 30, z), gz = W.height(x, z + 30) - W.height(x, z - 30), gl = Math.hypot(gx, gz) || 1;
        if ((gx * -.75 + gz * .67) / gl < .45) continue; // a face looking south-east, out over the plain toward the city,
        const cx = x + .746 * 1100, cz = z - .666 * 1100, cy = Math.max(W.height(cx, cz), h) + 300; let clear = true; // and open to the sky that way (no hill in front)
        for (let j = 1; j < 30 && clear; j++) { const t = j / 30, px = x + (cx - x) * t, pz = z + (cz - z) * t; if (W.height(px, pz) > h + 8 + (cy - h - 8) * t) clear = false; }
        if (clear) { bs = s; best = [x, z]; } }
      if (best) { const [x, z] = best, e = 30, gx = W.height(x + e, z) - W.height(x - e, z), gz = W.height(x, z + e) - W.height(x, z - e), gl = Math.hypot(gx, gz) || 1, ux = gx / gl, uz = gz / gl, rot = Math.atan2(ux, uz);
        // walk down to the foot of the face
        let fx = x, fz = z; for (let k = 0; k < 40 && W.height(fx - ux * 10, fz - uz * 10) < W.height(fx, fz) - 1; k++) { fx -= ux * 10; fz -= uz * 10; }
        const g0 = W.height(fx, fz), top = g0 + 40 * 1.1;
        W.add('box', 'stone', fx - ux * 16, g0 + .6, fz - uz * 16, 34, 1.8, 26, rot, 0xd8ccb4); W.add('box', 'stone', fx - ux * 29, g0 + 1.8, fz - uz * 29, 34, 1, .5, rot, 0xe8e0d0, false);
        // forty pale treads, each running back to the one below, so the flight reads as one continuous stair; low cheeks of
        // shaded rock either side (the notch), the inscription niche in a pale frame at the top
        let d = 0; const st = []; for (let k = 0; k < 40; k++) { const y = g0 + k * 1.1; while (d < 600 && W.height(fx + ux * d, fz + uz * d) < y + 1.1) d += 1.5; st.push([d, y]); }
        for (let k = 0; k < 40; k++) {
          const [dk, y] = st[k], dp = k ? st[k - 1][0] : dk - 3.2, len = Math.max(3.2, dk - dp + 1.4), c = dk - len / 2 + .4, px = fx + ux * c, pz = fz + uz * c;
          W.add('box', 'stone', px, y + 1.6 - 7, pz, 9, 14, len, rot, k % 2 ? 0xe0d4b8 : 0xd4c6a8, false);
          for (const sd of [-1, 1]) W.add('box', 'stone', px + uz * sd * 6, y - 2, pz - ux * sd * 6, 3, 10.8, len, rot, sd > 0 ? 0x7a6652 : 0x6a5846, false);
        }
        const nx = fx + ux * (d + 2), nz = fz + uz * (d + 2); W.add('box', 'stone', nx, top + 7, nz, 26, 20, 3, rot, 0xe0d4b8, false); W.add('box', 'stone', nx - ux * 1.6, top + 6, nz - uz * 1.6, 15, 12, 1, rot, 0x4a3a2e, false);
        W.add('box', 'stone', nx - ux * 1.9, top + 12.6, nz - uz * 1.9, 17, 1.2, 1, rot, 0xf0e8d6, false);
        W._chehel = [Math.round(fx), Math.round(fz)];
      }
    }
    // a few burning compounds out in the green zone
    fires(W, Array.from({ length: 5 }, () => { const s = f.segs[Math.floor(r() * f.segs.length)], x = s[0] + (r() - .5) * 2400, z = s[1] + (r() - .5) * 2400; return [x, W.height(x, z) + 2, z, 6 + r() * 4]; }), { puffs: 6, lit: 0x5a5048, shade: 0x2a2624 });

    for (const k in G) instGeo(W, G[k], 'tree', IL[k]);
    W.cityStats = { mah: W._nMah, yards: W._yards, canalTrees: W._canalTrees, houses: nHouse, city26: nCity, qalats: W._qalats, huts: W._huts, crowns: W._crowns, colliders: nCol, ql: W._ql, chehel: W._chehel, dam: W.damAt };
  },
};
// custom instanced shapes for Kandahar (unit footprints; vertex shade times the instance colour, drawn with the
// vertex-coloured 'tree' material): courtyard houses, qalats, grape-drying huts, domes, round crowns, water tanks
let _kdGeos = null;
function kdGeos() {
  if (_kdGeos) return _kdGeos;
  const parts = [];
  const shade = (g, fn) => { g = g.index ? g.toNonIndexed() : g; if (!g.attributes.normal) g.computeVertexNormals(); const P = g.attributes.position, N = g.attributes.normal, c = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { const k = fn(P.getX(i), P.getY(i), P.getZ(i), N.getY(i)); c[i * 3] = k; c[i * 3 + 1] = k; c[i * 3 + 2] = k * .98; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(a)) g.deleteAttribute(a); return g; };
  const noBottom = g => { const P = g.attributes.position, N = g.attributes.normal, keep = []; for (let i = 0; i < P.count; i += 3) if (N.getY(i) > -.5) keep.push(i, i + 1, i + 2); // the underside is never seen
    const o = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'color']) { const A = g.attributes[a], arr = new Float32Array(keep.length * 3); keep.forEach((v, k) => { arr[k * 3] = A.getX(v); arr[k * 3 + 1] = A.getY(v); arr[k * 3 + 2] = A.getZ(v); }); o.setAttribute(a, new THREE.BufferAttribute(arr, 3)); } return o; };
  const box = (x0, x1, y0, y1, z0, z1, top = .97) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return noBottom(shade(g, (x, y, z, ny) => ny > .5 ? top : ny < -.5 ? .5 : .74 + .26 * clamp01((y - y0) / (y1 - y0 || 1)))); };
  const roof = (x0, x1, y, z0, z1, k = .84) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, y, (z0 + z1) / 2); return shade(g, () => k); };
  const slot = (x, y, z, w, h, face, k = .2) => { const g = new THREE.PlaneGeometry(w, h); if (face === 'x+') g.rotateY(Math.PI / 2); else if (face === 'x-') g.rotateY(-Math.PI / 2); else if (face === 'z-') g.rotateY(Math.PI); g.translate(x, y, z); return shade(g, () => k); };
  const dome = (x, y, z, rx, ry, rz, seg = 10, rings = 4) => { const g = new THREE.SphereGeometry(.5, seg, rings, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(rx * 2, ry * 2, rz * 2); g.translate(x, y, z); return shade(g, (px, py) => .9 + .14 * clamp01((py - y) / ry)); };
  const merge = list => { const n = list.reduce((a, g) => a + g.attributes.position.count, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3), Cc = new Float32Array(n * 3); let o = 0; for (const g of list) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); Cc.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(Cc, 3)); g.computeBoundingSphere(); return g; };
  // courtyard house, unit plot (x across the front, z from the lane (-.5) to the back (+.5)), y = 1 at the main roof:
  // the main rooms across the back, a wing down one side, a low wall and gate on the lane, a wall on the open side
  const houseGeo = ({ db = .46, ws = .34, mirror = false, wing2 = false, domes = 0, top = 1, room = false, simple = false }) => {
    const L = [], m = v => mirror ? -v : v, X = (a, b) => mirror ? [-b, -a] : [a, b], y0 = -.3;
    if (simple) return merge([box(-.5, .5, y0, top, .5 - db, .5, .9), box(...X(-.5, -.5 + ws), y0, .72, -.5, .5 - db, .86), box(...X(-.5 + ws, .5), y0, .42, -.5, -.46), slot(m(.16), .05, -.502, .1, .26, 'z-', .28)]);
    L.push(box(-.5, .5, y0, top, .5 - db, .5), roof(-.47, .47, top + .004, .5 - db + .03, .47));
    L.push(box(...X(-.5, -.5 + ws), y0, .72, -.5, .5 - db, .95), roof(...X(-.47, -.5 + ws - .03), .724, -.47, .5 - db - .02));
    if (wing2) L.push(box(...X(.5 - ws * .8, .5), y0, .66, -.5, .5 - db, .95), roof(...X(.5 - ws * .8 + .03, .47), .664, -.47, .5 - db - .02));
    else L.push(box(...X(.46, .5), y0, .42, -.5, .5 - db));
    L.push(box(...X(-.5 + ws, wing2 ? .5 - ws * .8 : .5), y0, .42, -.5, -.46));
    L.push(slot(m(.16), .05, -.502, .1, .26, 'z-', .28));
    for (let k = 0; k < domes; k++) L.push(dome((k - (domes - 1) / 2) * .26, top, .5 - db / 2, .1, .22, Math.min(.16, db * .36), 5, 2));
    if (room) L.push(box(...X(.12, .46), top, top + .5, .5 - db + .04, .46, .92));
    return merge(L);
  };
  // qalat: unit square (x, z), heights in metres; walls 6 m with a gate gap, round towers, rooms inside
  const qalatGeo = mirror => {
    const L = [], X = (a, b) => mirror ? [-b, -a] : [a, b], t = .035;
    L.push(box(-.5, -.05, -1, 6, -.5, -.5 + t), box(.05, .5, -1, 6, -.5, -.5 + t), box(-.05, .05, 4.6, 6.4, -.5, -.5 + t), slot(0, 1.8, -.501, .1, 5.2, 'z-', .3));
    L.push(box(-.5, .5, -1, 6, .5 - t, .5), box(-.5, -.5 + t, -1, 6, -.5, .5), box(.5 - t, .5, -1, 6, -.5, .5));
    for (const [cx, cz] of [[-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5]]) { const g = new THREE.CylinderGeometry(.055, .062, 9.5, 8); g.translate(cx, 3.75, cz); L.push(shade(g, (x, y, z, ny) => ny > .5 ? .95 : .74 + .26 * clamp01((y + 1) / 9.5))); }
    L.push(box(-.5 + t, .5 - t, -1, 4, .5 - t - .2, .5 - t, .96), roof(-.5 + t + .02, .5 - t - .02, 4.004, .5 - t - .18, .5 - t - .02));
    L.push(box(...X(-.5 + t, -.5 + t + .17), -1, 3.6, -.22, .5 - t - .2, .96), roof(...X(-.5 + t + .02, -.5 + t + .15), 3.604, -.2, .5 - t - .22));
    return merge(L);
  };
  // walled compound of the urban fringe: unit square (x, z), heights in metres; 2.6 m walls with a gate, rooms at the back
  const yardGeo = two => {
    const L = [], t = .035;
    L.push(box(-.5, -.08, -1, 2.6, -.5, -.5 + t), box(.08, .5, -1, 2.6, -.5, -.5 + t), slot(0, .8, -.501, .14, 2.2, 'z-', .3));
    L.push(box(-.5, .5, -1, 2.6, .5 - t, .5), box(-.5, -.5 + t, -1, 2.6, -.5, .5), box(.5 - t, .5, -1, 2.6, -.5, .5));
    L.push(box(-.5 + t, .5 - t, -1, 3.3, .5 - t - .3, .5 - t, .86));
    if (two) L.push(box(-.5 + t, -.5 + t + .26, -1, 3, -.15, .5 - t - .3, .84));
    return merge(L);
  };
  // grape-drying hut: a tall blind mud box with rows of dark ventilation slots on every face
  const hutGeo = () => {
    const L = [box(-.5, .5, -.1, 1, -.5, .5, .92)];
    for (let r = 0; r < 4; r++) { const y = .22 + r * .19; // big dark slots (about 1.8 x 1 m on a 30 m hut) that read from a kilometre
      for (let c = 0; c < 9; c++) { const z = -.42 + c * .105; L.push(slot(.503, y, z, .06, .125, 'x+', .16), slot(-.503, y, z, .06, .125, 'x-', .16)); }
      for (let c = 0; c < 3; c++) { const x = -.28 + c * .28; L.push(slot(x, y, .503, .14, .125, 'z+', .16), slot(x, y, -.503, .14, .125, 'z-', .16)); } }
    return merge(L);
  };
  // a ribbed dome: alternate gores darker, a slightly bulbous profile
  const ribGeo = () => { const g = new THREE.SphereGeometry(.5, 24, 8, 0, Math.PI * 2, 0, Math.PI * .58); g.translate(0, .02, 0); const n = g.toNonIndexed(); n.computeVertexNormals();
    const P = n.attributes.position, c = new Float32Array(P.count * 3), A = H(0x3aa8b8), B = H(0x2a7e90);
    for (let i = 0; i < P.count; i += 3) { const cx = (P.getX(i) + P.getX(i + 1) + P.getX(i + 2)) / 3, cz = (P.getZ(i) + P.getZ(i + 1) + P.getZ(i + 2)) / 3, k = Math.floor((Math.atan2(cz, cx) + Math.PI) / (Math.PI * 2) * 24 + .001) % 2 ? B : A; for (let j = 0; j < 3; j++) { c[(i + j) * 3] = k.r; c[(i + j) * 3 + 1] = k.g; c[(i + j) * 3 + 2] = k.b; } }
    n.setAttribute('color', new THREE.BufferAttribute(c, 3)); for (const a of Object.keys(n.attributes)) if (!['position', 'normal', 'color'].includes(a)) n.deleteAttribute(a); return n; };
  // round crown: an icosahedron with smooth normals (20 triangles), darker underneath
  const crownGeo = () => { const g = new THREE.IcosahedronGeometry(.5, 0).toNonIndexed(), P = g.attributes.position, N = new Float32Array(P.count * 3), c = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), l = Math.hypot(x, y, z) || 1; N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l; const k = .7 + .4 * (y + .5); c[i * 3] = k * .96; c[i * 3 + 1] = k; c[i * 3 + 2] = k * .9; }
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g; };
  return _kdGeos = {
    h6: houseGeo({ simple: true }), h7: houseGeo({ simple: true, mirror: true }), // the cheap fringe house: back rooms, a wing, the lane wall
    h0: houseGeo({}), h1: houseGeo({ mirror: true }), h2: houseGeo({ domes: 3, ws: .3 }), h3: houseGeo({ wing2: true, ws: .28, db: .4 }), h4: houseGeo({ mirror: true, domes: 2 }), h5: houseGeo({ top: 1.05, room: true, db: .5 }),
    qA: qalatGeo(false), qB: qalatGeo(true), ydA: yardGeo(false), ydB: yardGeo(true), hut: hutGeo(), dome: dome(0, 0, 0, .5, 1, .5, 14), rib: ribGeo(), crown: crownGeo(),
    tank: (() => { const g = new THREE.CylinderGeometry(.5, .5, 1, 8); g.translate(0, .5, 0); return shade(g, (x, y, z, ny) => ny > .5 ? 1 : .8); })(),
  };
}
let _roadsKd = null;
function ROADS_KD() { // Highway 1 from the south-east edge past the airfield, along the old city's south side as the boulevard through Shahr-e-Naw, then west to Herat
  if (_roadsKd) return _roadsKd;
  const P = field('kandahar').P;
  return _roadsKd = [P.hwy_e, [P.kaf[0] - 1200, P.kaf[1] + 900], kdL(800, -1300), kdL(560, -560), kdL(-2300, -560), kdL(-4200, -900), P.hwy_w];
}

// ====================================================================================
// LONDON · the Blitz, 1940: docks burning, barrage balloons, searchlights and the dome of St Paul's
// ====================================================================================
const LD = { brick: H(0x7a5a4a), brick2: H(0x6a5048), slate: H(0x4a4a50), street: H(0x4a464a), park: H(0x4e7a40), park2: H(0x5c8644), field: H(0x6a8a44), field2: H(0x8a9a50),
  wood: H(0x2e4a2a), hedge: H(0x3a5430), chalk: H(0x9aa070), mud: H(0x3a3430), dock: H(0x4a4644), ash: H(0x3a3432), yard: H(0x6e7056), town: H(0x7e7266) };
const londonBasins = () => {
  const P = field('london').P, E = field('london').east, a = E;
  const [wx, wz] = P.westindia, [rx, rz] = P.royaldocks, [sx, sz] = P.surrey;
  const c = Math.cos(a + Math.PI / 2), s = Math.sin(a + Math.PI / 2);
  return [[wx, wz, 450, 30, a], [wx + c * 80, wz - s * 80, 450, 30, a], [wx - c * 80, wz + s * 80, 380, 25, a], // West India Docks
    [rx, rz, 720, 50, a], [rx + c * 220, rz - s * 220, 640, 45, a], // Royal Victoria and Royal Albert
    [sx, sz, 260, 60, a + .4], [sx + 150, sz + 80, 180, 50, a + .4]]; // Surrey Commercial
};
let _ldB = null;
// local frame: (e, n) metres east and north of a point
const ldAt = (p, e, n) => { const E = field('london').east, c = Math.cos(E), s = Math.sin(E); return [p[0] + e * c - n * s, p[1] - e * s - n * c]; };
// the parks, kept open and green: [e/n centre from a named point, half-axes along east and north]
function ldParks() {
  const P = field('london').P;
  return [[...ldAt(P.hydepark, -350, 60), 1150, 420], [...ldAt(P.regents, 0, 0), 480, 420], [...ldAt(P.victoriapark, 0, 0), 520, 260],
    [...ldAt(P.greenwich, 0, -420), 380, 330], [...ldAt(P.buckingham, 520, 60), 420, 120], [...ldAt(P.buckingham, 180, 330), 300, 200], // St James's and Green Park
    [...ldAt(P.allypally, 0, -60), 420, 260], [...ldAt(P.battersea, -500, -80), 360, 260]]; // Battersea Park
}
let _ldP = null;
const ldPark = (x, z, m = 0) => { const E = field('london').east, c = Math.cos(E), s = Math.sin(E);
  for (const [px, pz, a, b] of _ldP ??= ldParks()) { const dx = x - px, dz = z - pz, e = dx * c - dz * s, n = -dx * s - dz * c; if ((e / (a + m)) ** 2 + (n / (b + m)) ** 2 < 1) return true; }
  return false; };

// Additive sprites: soft glows (billboards), pools of light on the ground and water (flat), upright flame tongues
// (flame) and dark smoke or flak puffs (dark, normal blending). list: [x, y, z, sx, sy, hex, intensity, flicker]
function ldSprites(W, list, mode = 'glow', o = {}) {
  if (!list.length) return null;
  const g = new THREE.InstancedBufferGeometry(), base = new THREE.PlaneGeometry(1, 1);
  g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
  const n = list.length, ip = new Float32Array(n * 3), is = new Float32Array(n * 2), ic = new Float32Array(n * 3), ifl = new Float32Array(n), c = new THREE.Color();
  list.forEach((it, i) => { ip.set([it[0], it[1], it[2]], i * 3); is.set([it[3], it[4]], i * 2); c.set(it[5]).multiplyScalar(it[6] ?? 1); ic.set([c.r, c.g, c.b], i * 3); ifl[i] = it[7] ?? 0; });
  const A = (k, a, s) => { const b = new THREE.InstancedBufferAttribute(a, s); if (o.dynamic) b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); return b; };
  const attrs = { pos: A('iPos', ip, 3), size: A('iSize', is, 2), col: A('iCol', ic, 3), fl: A('iFl', ifl, 1) };
  g.instanceCount = n;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: mode === 'dark' ? THREE.NormalBlending : THREE.AdditiveBlending, side: THREE.DoubleSide,
    defines: { [mode.toUpperCase()]: 1 },
    uniforms: { uT: { value: 0 }, uFogD: { value: (W.pal.fogD ?? .00003) * (o.fogK ?? .7) }, uNear: { value: o.near ?? 0 } },
    vertexShader: `attribute vec3 iPos; attribute vec2 iSize; attribute vec3 iCol; attribute float iFl; uniform float uT, uFogD, uNear; varying vec2 vUv; varying vec3 vCol; varying float vPh;
      void main(){
        vUv = uv; float ph = fract(sin(dot(iPos.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832; vPh = ph;
        float k = 1.0 - iFl * (0.5 + 0.5 * sin(uT * 7.0 + ph) * sin(uT * 11.3 + ph * 2.0));
        vec3 toCam = cameraPosition - iPos; float d = length(toCam); toCam /= d;
        vec3 wp;
        #ifdef FLAT
          wp = iPos + vec3(position.x * iSize.x, 0.0, position.y * iSize.y);
        #elif defined(FLAME)
          vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam) + vec3(1e-4, 0.0, 0.0));
          float sy = iSize.y * (0.75 + 0.25 * k);
          wp = iPos + right * position.x * iSize.x + vec3(0.0, (position.y + 0.5) * sy, 0.0);
        #else
          vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam) + vec3(1e-4, 0.0, 0.0)), up = normalize(cross(toCam, right));
          wp = iPos + right * position.x * iSize.x + up * position.y * iSize.y;
        #endif
        float fog = exp(-pow(uFogD * d, 2.0));
        vCol = iCol * k * fog * smoothstep(uNear * 0.5, uNear, d);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: `uniform float uT; varying vec2 vUv; varying vec3 vCol; varying float vPh;
      void main(){
        #ifdef FLAME
          float y = vUv.y, x = vUv.x * 2.0 - 1.0;
          float off = sin(y * 7.0 - uT * 9.0 + vPh) * 0.16 * y + sin(y * 13.0 - uT * 15.0 + vPh * 3.0) * 0.06 * y;
          float w = pow(y, 0.35) * pow(1.0 - y, 0.9) * 1.9 + 0.02;
          float core = 1.0 - abs(x - off) / w;
          float a = smoothstep(0.0, 0.55, core) * smoothstep(0.0, 0.08, y) * (1.0 - smoothstep(0.7, 1.0, y) * 0.5);
          // a yellow core only low down, orange above, deep red at the tips; no HDR white
          vec3 c = mix(vec3(1.0, 0.8, 0.45), vec3(0.95, 0.36, 0.08), smoothstep(0.04, 0.4, y));
          c = mix(c, vec3(0.6, 0.1, 0.03), smoothstep(0.55, 0.95, y)) * mix(0.65, 1.1, smoothstep(0.3, 0.9, core));
          gl_FragColor = vec4(c * vCol * a, 1.0);
        #elif defined(DARK)
          float r = length(vUv * 2.0 - 1.0); float a = smoothstep(1.0, 0.25, r);
          gl_FragColor = vec4(vCol, a * 0.75);
        #else
          float r = length(vUv * 2.0 - 1.0); float a = max(0.0, 1.0 - r); a = a * a * (0.6 + 0.4 * a);
          gl_FragColor = vec4(vCol * a, 1.0);
        #endif
      }`,
  });
  if (mode === 'dark') { mat.uniforms.uFogD.value = 0; }
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = o.order ?? 2;
  W.scene.add(m); W.animate((dt, t) => { mat.uniforms.uT.value = t; });
  return { m, mat, g, attrs };
}

// Blitz fires: upright flame tongues at roof level, a soft halo, a pool of firelight on the ground and water, and
// leaning smoke columns (lit orange from below, dark above) for the bigger fires. list: [x, roofY, z, size, groundY]
function ldFires(W, list, cols, r) {
  // neighbouring fires on a 60 m grid merge into one conflagration (bigger, fewer, not one candle per roof)
  const cells = new Map();
  for (const f of list) { const k = Math.floor(f[0] / 60) + ',' + Math.floor(f[2] / 60), c = cells.get(k);
    if (c) { c[3] = Math.min(34, Math.hypot(c[3], f[3])); c[1] = Math.max(c[1], f[1]); } else cells.set(k, [...f]); }
  const fl = [], halo = [], pool = [];
  for (const [x, y, z, s0, gy] of cells.values()) {
    const s = s0 * (.6 + r() * .9); // a wide spread of sizes
    // one clump: a big main tongue and 2-5 smaller ones round it, overlapping so they read as one fire
    fl.push([x, y - 1.5, z, s * (.9 + r() * .3), s * (2 + r() * 1.2), 0xffc090, 1.05, .45]);
    const n = 2 + Math.floor(r() * 4);
    for (let k = 0; k < n; k++) { const a = r() * 6.28, d = s * (.25 + r() * .45); fl.push([x + Math.cos(a) * d, y - 1.5, z + Math.sin(a) * d, s * (.4 + r() * .35), s * (.7 + r() * 1.1), 0xffb080, .95, .55]); }
    halo.push([x, y + s * .6, z, s * 5, s * 4, 0xff5a1a, .3, .25]);
    pool.push([x, (gy ?? 0) + 1.2, z, s * 14, s * 14, 0xff5a1a, .28, .2]);
  }
  ldSprites(W, halo, 'glow'); ldSprites(W, fl, 'flame', { order: 3 }); ldSprites(W, pool, 'flat');
  // smoke: each column rises 150-400 m, leaning downwind (to the east-north-east) and spreading as it goes;
  // translucent grey-brown, warm only at the root, fading out near the camera; a soft glow where it leaves the fire
  const lo = [], hi = [], base = [], E = field('london').east, wx = Math.cos(E) * .8 - Math.sin(E) * .35, wz = -Math.sin(E) * .8 - Math.cos(E) * .35;
  for (const [x, y, z, s, H] of cols) {
    const np = Math.round(H / 18);
    for (let k = 0; k < np; k++) {
      const t = k / (np - 1), hgt = t * H, lean = t * t * H * .8, w = s * (1.2 + t * 5) + 10;
      const p = [x + wx * lean + (r() - .5) * w * .35, y + hgt, z + wz * lean + (r() - .5) * w * .35, w * 1.6, w * 1.4, t < .18 ? .42 : .62 - t * .26];
      (t < .18 ? lo : hi).push(p);
    }
    base.push([x, y + 25, z, s * 9, s * 7, 0xff6a2a, .22, .15]);
  }
  ldSprites(W, base, 'glow');
  W.mist(lo, { lit: 0x8a5a44, shade: 0x3e302a, pulse: .12, rate: .5, drift: .05, near: 450 });
  W.mist(hi, { lit: 0x4a4440, shade: 0x262222, pulse: .1, rate: .35, drift: .08, near: 600 });
  W.fireClumps = cells.size;
  return fl.length + halo.length + pool.length + lo.length + hi.length + base.length;
}

// Searchlights: wide soft beams (4 m at the lamp, about 80 m at 3 km), fading along their length, some groups
// coning on one moving point; each beam ends in a splash of light where it meets the cloud base.
function ldSearch(W, groups, cloudY) {
  const geo = new THREE.CylinderGeometry(1, 1, 1, 20, 8, true); geo.translate(0, .5, 0);
  const splash = [], beams = [];
  const sp = ldSprites(W, groups.flatMap(g => g.lamps.map(() => [0, -9999, 0, 230, 230, 0xdfe8ff, .16, 0])), 'flat', { dynamic: true, fogK: .4 });
  const mk = () => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uLen: { value: 2000 }, uCol: { value: new THREE.Color(0xdfe8ff) }, uFogD: { value: (W.pal.fogD ?? .00003) * .5 } },
    vertexShader: `uniform float uLen, uFogD; varying float vY; varying float vEdge; varying float vFog;
      void main(){
        float r = 4.0 + 0.026 * uLen * position.y;
        vec3 p = vec3(position.x * r, position.y * uLen, position.z * r); vY = position.y;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vec3 n = normalize(mat3(modelMatrix) * vec3(position.x, 0.0, position.z));
        vec3 v = normalize(cameraPosition - wp.xyz);
        vEdge = pow(abs(dot(n, v)), 1.6);
        vFog = exp(-pow(uFogD * length(cameraPosition - wp.xyz), 2.0));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `uniform vec3 uCol; varying float vY; varying float vEdge; varying float vFog;
      void main(){ float a = pow(1.0 - vY, 1.3) * smoothstep(0.0, 0.02, vY) * vEdge * 0.16 * vFog; gl_FragColor = vec4(uCol * a, 1.0); }`,
  });
  let i = 0;
  const up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), q = new THREE.Quaternion();
  for (const G of groups) for (const [x, y, z] of G.lamps) {
    const mat = mk(), m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.frustumCulled = false; W.scene.add(m);
    beams.push({ m, mat, G, i: i++, x, y, z, ph: i * 1.7, spd: .1 + (i % 5) * .025 });
  }
  W.animate((dt, t) => {
    const P = sp.attrs.pos.array;
    for (const b of beams) {
      let tx, ty, tz;
      if (b.G.cone) { // the group follows one point that wanders across the sky
        const c = b.G.cone, a = t * c[3] + c[4];
        tx = c[0] + Math.sin(a) * 900; ty = cloudY - 80; tz = c[1] + Math.cos(a * .7) * 700;
      } else {
        const tilt = .3 + Math.sin(t * b.spd + b.ph) * .28, yaw = Math.sin(t * b.spd * .7 + b.ph) * 1.6 + b.ph;
        tx = b.x + Math.sin(yaw) * Math.tan(tilt) * (cloudY - b.y); ty = cloudY - 40; tz = b.z + Math.cos(yaw) * Math.tan(tilt) * (cloudY - b.y);
      }
      d.set(tx - b.x, ty - b.y, tz - b.z); const L = d.length(); d.divideScalar(L);
      b.m.quaternion.copy(q.setFromUnitVectors(up, d)); b.mat.uniforms.uLen.value = L * 1.08;
      P[b.i * 3] = tx; P[b.i * 3 + 1] = ty + 20; P[b.i * 3 + 2] = tz;
    }
    sp.attrs.pos.needsUpdate = true;
  });
}

// flak: bursts at altitude (a flash, then a dark puff that drifts and fades) and tracer streams from the gun sites
function ldFlak(W, sites, area, r) {
  const N = 36, flash = ldSprites(W, Array.from({ length: N }, () => [0, -9999, 0, 60, 60, 0xffa050, 1, 0]), 'glow', { dynamic: true, fogK: .4 });
  const puff = ldSprites(W, Array.from({ length: N }, () => [0, -9999, 0, 30, 30, 0x1c1a1a, 1, 0]), 'dark', { dynamic: true });
  const B = Array.from({ length: N }, (_, i) => ({ T: 5 + r() * 5, ph: r() * 10, i }));
  const NT = 48, tp = new Float32Array(NT * 6), tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(tp, 3).setUsage(THREE.DynamicDrawUsage));
  const tm = new THREE.LineBasicMaterial({ color: 0xffa040, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false });
  const lines = new THREE.LineSegments(tg, tm); lines.frustumCulled = false; W.scene.add(lines);
  const T = Array.from({ length: NT }, (_, i) => ({ s: sites[i % sites.length], ph: r() * 6, az: r() * 6.28, el: .9 + r() * .45 }));
  W.animate((dt, t) => {
    const fp = flash.attrs.pos.array, fs = flash.attrs.size.array, pp = puff.attrs.pos.array, ps = puff.attrs.size.array, pc = puff.attrs.col.array;
    for (const b of B) {
      const tt = t + b.ph, cyc = Math.floor(tt / b.T), age = tt - cyc * b.T, h1 = hash(cyc * .37 + b.i, b.i * 1.3), h2 = hash(b.i * .7, cyc * 1.9 + .3), h3 = hash(cyc + .5, b.i + .25);
      const [ax, az, ar] = area[Math.floor(h3 * area.length)];
      const x = ax + (h1 - .5) * ar * 2 + age * 6, y = 1700 + h2 * 2600, z = az + (h2 - .5) * ar * 2;
      const fk = Math.exp(-age * 9);
      fp.set([x, y, z], b.i * 3); fs[b.i * 2] = fs[b.i * 2 + 1] = 40 + 60 * fk; flash.attrs.col.array.set([1.6 * fk, .75 * fk, .3 * fk], b.i * 3);
      const pa = smooth(0, .15, age) * (1 - age / b.T), sz = 14 + age * 9;
      pp.set([x, y + age * 3, z], b.i * 3); pc.set([.12, .11, .11], b.i * 3);
      ps[b.i * 2] = ps[b.i * 2 + 1] = sz * smooth(0, .3, pa); // shrinks away as it fades
    }
    for (const k of [flash, puff]) { k.attrs.pos.needsUpdate = k.attrs.size.needsUpdate = k.attrs.col.needsUpdate = true; }
    T.forEach((q, i) => {
      const life = 4, a = ((t * .9 + q.ph) % life), burst = Math.floor((t * .9 + q.ph) / life), az = q.az + hash(burst, i) * 1.2, el = q.el;
      const dx = Math.cos(el) * Math.sin(az), dy = Math.sin(el), dz = Math.cos(el) * Math.cos(az), s = a * 650, L = 28;
      const on = a < 3.2 ? 1 : 0;
      tp.set([q.s[0] + dx * s, q.s[1] + dy * s * on - (1 - on) * 9999, q.s[2] + dz * s, q.s[0] + dx * (s + L), q.s[1] + dy * (s + L) * on - (1 - on) * 9999, q.s[2] + dz * (s + L)], i * 6);
    });
    tg.attributes.position.needsUpdate = true;
  });
}

// a terrace roof: slate gable (ridge 4.5 m) with brick chimney stacks every 14 m on the ridge (shared by two 7 m houses), one geometry per stack
// count (the terrace is 7 m per stack), so roof and chimneys are one instance; vertex colours tint the stacks
const _ldComb = new Map();
function ldComb(n) {
  if (_ldComb.has(n)) return _ldComb.get(n);
  const roof = prism.clone(); roof.scale(n * 7 + .6, 4.5, 11.2);
  const parts = [roof.toNonIndexed()];
  const stack = (() => { const b = new THREE.BoxGeometry(1.4, 2.8, 2.6).toNonIndexed(), P = b.attributes.position.array, N = b.attributes.normal.array, kp = [], kn = []; // the four sides only (8 triangles): top and bottom are never read at 1.4 m
    for (let i = 0; i < P.length; i += 9) if (Math.abs(N[i + 1]) < .5) { kp.push(...P.slice(i, i + 9)); kn.push(...N.slice(i, i + 9)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(kp, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(kn, 3)); return g; })();
  for (let k = n % 2 ? 0 : .5; k < n; k += 2) { const b = stack.clone(); b.translate((k - (n - 1) / 2) * 7, 4.5 + .6, 0); parts.push(b); } // one shared stack per pair of houses (14 m)
  parts.forEach((q, i) => { if (q.attributes.uv) q.deleteAttribute('uv'); const c = new Float32Array(q.attributes.position.count * 3); for (let j = 0; j < c.length; j += 3) c.set(i ? [1.1, .8, .68] : [1, 1, 1], j); q.setAttribute('color', new THREE.BufferAttribute(c, 3)); });
  const g = mergeGeometries(parts); _ldComb.set(n, g); return g;
}

// irregular field plots: a jittered Voronoi pattern of cells about S metres across with fbm-warped edges. Returns the
// plot's hash (0-1); _plotE is the distance to the plot edge in cell units (for hedgerows)
let _plotE = 0;
function plotK(x, z, S) {
  const gx = (x + (fbm(x * .004, z * .004, 2) - .5) * 60) / S, gz = (z + (fbm(x * .004 + 7, z * .004 - 3, 2) - .5) * 60) / S, ix = Math.floor(gx), iz = Math.floor(gz);
  let d1 = 9, d2 = 9, k = 0;
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
    const px = ix + a + .1 + .8 * hash(ix + a, iz + b), pz = iz + b + .1 + .8 * hash(ix + a + 31.7, iz + b - 12.3), d = (gx - px) ** 2 + (gz - pz) ** 2;
    if (d < d1) { d2 = d1; d1 = d; k = hash(ix + a - 5.1, iz + b + 8.9); } else if (d < d2) d2 = d;
  }
  _plotE = Math.sqrt(d2) - Math.sqrt(d1);
  return k;
}
const london = {
  pal: {
    sun: [.62, .1, .78], sunCol: 0xffae84, sunInt: 1.1, hemiSky: 0x7c8288, hemiGround: 0x6e5646, hemiInt: 3.2,
    zen: 0x101a38, mid: 0x3a3660, hor: 0xc0603a, horSun: 0xff8a3a, fog: 0x4a4258, fogD: .000026, skyBand: 0,
    water: { deep: 0x10161e, shallow: 0x1c1e22, sky: 0x7a4a3a, foam: 0 },
    cloud: { n: 34, alt: 850, spread: 260, flat: .8, toon: 0, atK: .55, lit: 0x565c70, under: 0x9a4a30, shade: 0x34363f, clear: [[0, -11200, 2600], [0, 11200, 2600]], glow: [[3795, -1925, 4200, 1], [1285, -1352, 3800, .9], [4442, -2537, 3400, .9], [6457, -1965, 3000, .8]],
      at: [[3300, -1100], [700, -1900], [6900, -1500]] }, // a broken deck over the burning docks and the City
    night: .3, winLit: .05, exposure: 1.4,
  },
  base: { style: 'ww2', names: ['RAF Biggin Hill', 'RAF North Weald'] },
  height(x, z) {
    const f = field('london');
    let h = f.h(x, z) + (fbm(x * .004, z * .004, 3) - .5) * 6;
    return carve(f, x, z, h, { bank: 90, quay: 4, basins: _ldB ??= londonBasins() });
  },
  color(x, z, h, s, c, res) {
    const f = field('london');
    if (h < 1.5) return c.copy(LD.mud);
    const u = f.urban(x, z);
    // open country on the hills: fields, hedges and woods (Epping Forest, the North Downs)
    // fields: irregular plots (a jittered Voronoi pattern, ~150 m) with hedgerows along their edges in the sharp ground texture
    const k = plotK(x, z, 150);
    c.copy(k < .4 ? LD.field : k < .7 ? LD.field2 : LD.park2);
    if (res && res < 50 && u < .3) { // (sharp ground texture only, res = metres per texel) hedgerows, about 10 m wide
      const d = _plotE * 75; // ~ metres to the plot edge
      mix(c, c, LD.hedge, (1 - smooth(3, 15, d)) * .38 * (1 - smooth(.15, .3, u)));
    }
    // woods where tree() plants them (organic patches, not field-shaped squares that a sharp ground texture would show)
    if (u < .3 && h > 30) mix(c, c, LD.wood, smooth(.54, .62, fbm(x * .0011, z * .0011)) * .5 * (1 - smooth(.2, .3, u)));
    if (u > .15) { // the town: street and roof tone with back gardens, broad and soft (the rows are meshes)
      tmp.copy(LD.town).lerp(LD.yard, smooth(.35, .7, fbm(x * .003 + 2, z * .003 - 1, 2)) * .6);
      mix(c, c, tmp, smooth(.15, .45, u));
    }
    if (ldPark(x, z)) c.copy(hash(Math.floor(x / 90), Math.floor(z / 90)) < .5 ? LD.park : LD.park2);
    const [t] = f.riverT(x, z); if (t < 40) mix(c, c, LD.dock, 1 - smooth(6, 40, t));
    return c;
  },
  tree(x, z, h, s, r) {
    const f = field('london'), u = f.urban(x, z);
    if (u < .3 && h > 30 && fbm(x * .0011, z * .0011) > .52 && r() < .8) return { type: 'blob', s: 14 + r() * 8, c: r() < .5 ? 0x42603a : 0x507040 };
    return null;
  },
  treeCount: 3600, terrTex: true,
  build(W) {
    const f = field('london'), P = f.P, E = f.east, NS = E + Math.PI / 2, r = rng(921), burning = [], cols = [];
    // the indigo dusk sky as environment light turned roofs plastic blue: this world's own materials take less of it
    for (const k of ['stone', 'building', 'glass', 'metal', 'leaf']) W.mats[k].envMapIntensity = .4;
    const ce = Math.cos(E), se = Math.sin(E), EX = [ce, -se], NO = [-se, -ce]; // unit vectors east and north
    const roofs = [], mans = [], combs = new Map(), gardens = [], cornice = [];
    const [spx, spz] = P.stpauls, [twx, twz] = P.trafalgar;
    // Westminster: the river edge east of Big Ben (the palace's river front) and the Abbey, worked out first so the streets keep clear
    let wmRe = 0; for (; wmRe < 300; wmRe += 6) { const [px, pz] = ldAt(P.bigben, wmRe, -120); if (W.height(px, pz) < 1.5) break; }
    const wmFe = wmRe - 14, wmAbbey = ldAt(P.bigben, wmFe - 300, -190);
    // places kept clear of the street grid: [x, z, r]
    const keep = [[spx, spz, 115], [...ldAt(P.parliament, 0, -40), 230], [...P.bigben, 40], [...ldAt(P.bigben, wmFe - 60, -150), 150], [...wmAbbey, 120], [...P.tower, 190], [...P.battersea, 130], [...P.buckingham, 110], [...P.trafalgar, 60],
      [...ldAt(P.towerbridge, 0, 0), 90], [...P.allypally, 200], [...P.beckton, 260]];
    const kept = (x, z, m) => keep.some(([kx, kz, kr]) => (x - kx) ** 2 + (z - kz) ** 2 < (kr + m) ** 2);
    // where the fires are: the docks (Black Saturday), the City round St Paul's (29 December), and the East End
    const hot = [[...P.westindia, 900, .5], [...P.surrey, 800, .45], [...P.royaldocks, 1000, .45], [spx, spz, 850, .22], [...ldAt(P.tower, -1400, 200), 900, .25], [...ldAt(P.westindia, 900, 900), 800, .18], [...P.beckton, 600, .25], [...ldAt(P.surrey, 700, -300), 600, .2]];
    const heat = (x, z) => { let h = 0; for (const [hx, hz, hr, hk] of hot) h = Math.max(h, hk * (1 - smooth(hr * .3, hr, Math.hypot(x - hx, z - hz)))); return h; };
    const ok = (x, z, m) => { const g = W.height(x, z); if (g < 3) return null; const [t] = f.riverT(x, z); if (t < 18 + m * .3) return null; if (ldPark(x, z, m * .5) || kept(x, z, m)) return null; return g; };
    let nT = 0, nB = 0, nW = 0;
    // ---- the streets: per district (700 m cells) one street angle from the noise; rows of buildings along it ----
    const DC = 700;
    for (let ci = -21; ci < 21; ci++) for (let cj = -21; cj < 21; cj++) {
      const cx = (ci + .5) * DC, cz = (cj + .5) * DC;
      let um = 0; for (const [ox, oz] of [[0, 0], [-300, -300], [300, -300], [-300, 300], [300, 300]]) um = Math.max(um, f.urban(cx + ox, cz + oz));
      if (um < .14) continue;
      const dSP = Math.hypot(cx - spx, cz - spz), dWE = Math.hypot(cx - twx, cz - twz);
      const zone = dSP < 1500 ? 'city' : dWE < 1700 ? 'west' : 'terr';
      const ang = E + [0, .5, -.42, Math.PI / 2, .95, -.9][Math.floor(hash(ci * 1.7 + .3, cj * 2.3 + .1) * 6)] + (fbm(cx * .0005, cz * .0005) - .5) * .35;
      const ca = Math.cos(ang), sa = Math.sin(ang), R = DC * .75;
      // row pattern across the street: street | front row | yards | back row (back-to-back)
      const deep = zone === 'terr' ? 12 : 18, yard = zone === 'terr' ? 12 : 8, st = zone === 'terr' ? 10 : 12, per = st + deep * 2 + yard;
      for (let v = -R + hash(ci, cj) * per; v < R; v += per) {
        let u = -R + hash(ci + v * .01, cj) * 60;
        const rows = [v + st + deep / 2, v + st + deep * 1.5 + yard];
        while (u < R) {
          const len = zone === 'terr' ? 63 + Math.floor(r() * 13) * 7 : 50 + r() * 70, uc = u + len / 2;
          u += len + (zone === 'terr' ? 13 : 16);
          const wx0 = cx + ca * uc + sa * (rows[0] + rows[1]) / 2, wz0 = cz - sa * uc + ca * (rows[0] + rows[1]) / 2;
          if (Math.abs(wx0 - cx) > DC / 2 || Math.abs(wz0 - cz) > DC / 2) continue;
          const uu = f.urban(wx0, wz0);
          if (r() > (uu - .18) * 2.6) continue;
          let any = 0;
          for (const vr of rows) {
            const x = cx + ca * uc + sa * vr, z = cz - sa * uc + ca * vr;
            const g = ok(x, z, len / 2); if (g == null) continue;
            const ga = W.height(x + ca * len / 2, z - sa * len / 2), gb = W.height(x - ca * len / 2, z + sa * len / 2);
            if (Math.min(ga, gb) < 2.5 || Math.abs(ga - gb) > 9) continue;
            const [t] = f.riverT(x, z), hk = heat(x, z), wh = zone !== 'city' && t < 170 && x < 5900; // riverside warehouses below Tower Bridge
            if (r() < .025 * hk / .3) { W.add('box', 'stone', x, g + .6, z, len * .6, 2.4, deep, ang, 0x4a4240, false); continue; } // a bombed gap: rubble
            any++;
            if (wh) { // a brick warehouse range, 5-7 storeys
              const hh = 18 + r() * 8, dp = 20;
              W.add('box', 'building', x, g + hh / 2 - 2, z, len, hh + 4, dp, ang, [0x6a4636, 0x5e4034, 0x76523e][Math.floor(r() * 3)], true);
              roofs.push([x, g + hh, z, len, 5, dp + 1, ang, 0x6e6a68]); nW++;
              if (r() < .35 * hk / .3 + .06) burning.push([x + ca * (r() - .5) * len * .6, g + hh + 2, z - sa * (r() - .5) * len * .6, 10 + r() * 8, g]);
            } else if (zone === 'terr') { // a terrace: 2-3 storeys, slate gable, chimney stacks on the ridge
              const hh = 7 + Math.floor(r() * 2) * 2.8 + r() * .8, rh = 4 + r();
              W.add('box', 'building', x, g + hh / 2 - 2, z, len, hh + 4, deep, ang, [0x7e705a, 0x8a7a5e, 0x6e6250, 0x6a4a3e, 0x5e4a40][Math.floor(r() * 5)], false);
              const nc = Math.round(len / 7); let cl = combs.get(nc); if (!cl) combs.set(nc, cl = []);
              cl.push([x, g + hh, z, 1, rh / 4.5, 1, ang, [0x8a8c86, 0x80827c, 0x92928a][Math.floor(r() * 3)]]);
              nT++;
              if (r() < .08 * hk) burning.push([x + ca * (r() - .5) * len * .6, g + hh + 2, z - sa * (r() - .5) * len * .6, 6 + r() * 6, g]);
            } else { // Victorian blocks and City offices: 4-6 storeys (18-30 m by St Paul's), mansard roofs
              const dS = Math.hypot(x - spx, z - spz), hh = zone === 'city' ? (dS < 500 ? 12 + r() * 6 : 16 + r() * 12) : 15 + r() * 8; // the City kept low round St Paul's
              W.add('box', 'building', x, g + hh / 2 - 2, z, len, hh + 4, deep, ang, [0x8e8470, 0x7e7462, 0x9a8e78, 0x6e5244, 0xa69a82][Math.floor(r() * 5)], hh > 20);
              cornice.push([x, g + hh - .5, z, len + 1.2, 1.3, deep + 1.2, ang, 0x4a443e]);
              mans.push([x, g + hh, z, len + .8, 5 + r() * 1.5, deep + 1, ang, [0x84867e, 0x7a7c76, 0x8c8c84][Math.floor(r() * 3)]]);
              nB++;
              if (r() < .18 * hk) burning.push([x + ca * (r() - .5) * len * .6, g + hh + 3, z - sa * (r() - .5) * len * .6, 8 + r() * 8, g]);
              if (zone === 'city' && dS > 220 && r() < .03) { const sx = x + ca * len * .3, sz = z - sa * len * .3; W.add('box', 'stone', sx, g + 22, sz, 7, 44, 7, ang, 0xc8bca4); W.add('pyr', 'stone', sx, g + 50, sz, 6, 14, 6, ang, 0x5a6066, false); } // a Wren church tower and spire
            }
          }
          if (any === 2 && zone === 'terr') { const vm = (rows[0] + rows[1]) / 2, x = cx + ca * uc + sa * vm, z = cz - sa * uc + ca * vm, g = W.height(x, z); gardens.push([x, g, z, len, yard, ang]); }
        }
      }
    }
    // the strips of back yards between the rows
    for (const [x, g, z, len, yard, ang] of gardens) W.add('box', 'leaf', x, g + .2, z, len, .8, yard - .5, ang, [0x6a6a50, 0x72705a, 0x646852][Math.floor(r() * 3)], false);
    instGeo(W, prism, 'stone', roofs); instGeo(W, mansardGeo, 'stone', mans); for (const c of cornice) W.add('box', 'stone', ...c, false); // a dark cornice band under each mansard
    W.mats.ldRoof ??= Object.assign(W.mats.stone.clone(), { vertexColors: true });
    for (const [nc, list] of combs) instGeo(W, ldComb(nc), 'ldRoof', list);
    W.cityStats = { terraces: nT, blocks: nB, warehouses: nW, gardens: gardens.length, chimneyCombs: [...combs.values()].reduce((a, l) => a + l.length, 0) };

    // ---- the docks: basins with quayside warehouse ranges, portal cranes with jibs, ships at berth ----
    { const jib = new THREE.BoxGeometry(1.4, 1.4, 34); jib.translate(0, 0, 17); jib.rotateX(-.55);
      const legs = [], cabs = [], jibs = [], ships = [];
      for (const [bx, bz, hx, hz, a] of _ldB ?? londonBasins()) {
        const c = Math.cos(a), s = Math.sin(a), hk = heat(bx, bz);
        for (const side of [-1, 1]) {
          // warehouse ranges behind the crane rail
          for (let k = -hx + 30; k < hx - 30;) {
            const len = 90 + r() * 60, kc = k + len / 2; k += len + 12; if (kc > hx - 40) break;
            const off = side * (hz + 34), x = bx + c * kc + s * off, z = bz - s * kc + c * off, g = W.height(x, z); if (g < 2) continue;
            const hh = 18 + Math.floor(r() * 3) * 3.4;
            W.add('box', 'building', x, g + hh / 2 - 2, z, len, hh + 4, 26, a, [0x6a4636, 0x5e4034, 0x7a5440][Math.floor(r() * 3)], true);
            W.add('box', 'stone', x, g + hh + .8, z, len + 1, 1.6, 27, a, 0x3a3a3e, false);
            for (let q = -len / 2 + 8; q < len / 2 - 4; q += 15) W.add('box', 'stone', x + c * q + s * side * -13.2, g + hh / 2, z - s * q + c * side * -13.2, 3.2, hh - 2, .6, a, 0x241c18, false); // loading bays up the quay face
            nW++;
            if (r() < .18 + hk * .15) burning.push([x + c * (r() - .5) * len * .5, g + hh + 2, z - s * (r() - .5) * len * .5, 12 + r() * 10, g]);
          }
          // cranes on the quay edge
          for (let k = -hx + 40; k < hx - 20; k += 70 + r() * 30) {
            const off = side * (hz + 9), x = bx + c * k + s * off, z = bz - s * k + c * off, g = Math.max(1, W.height(x, z)), yaw = a + Math.PI / 2 * side + (r() - .5) * 1.2;
            for (const [lu, lv] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) legs.push([x + c * lu + s * lv, g + 6, z - s * lu + c * lv, .9, 12, .9, a, 0x3e3632]);
            cabs.push([x, g + 15, z, 7, 6, 9, yaw, 0x4a4038]);
            jibs.push([x, g + 17, z, 1, 1, 1, yaw, 0x4e443c]);
          }
        }
        // ships at berth along the quays
        for (let k = 0; k < 2; k++) if (r() < .8) { const kc = (r() - .5) * hx * 1.2, side = r() < .5 ? -1 : 1, off = side * (hz - 9), x = bx + c * kc + s * off, z = bz - s * kc + c * off; ships.push([x, z, a]); }
      }
      for (const it of legs) W.add('box', 'metal', ...it, false);
      for (const it of cabs) W.add('box', 'metal', ...it, false);
      instGeo(W, jib, 'metal', jibs);
      for (const [x, z, a] of ships) {
        const len = 90 + r() * 50, c = Math.cos(a), s = Math.sin(a);
        W.add('box', 'metal', x, 2, z, len, 8, 14, a, 0x2a2826, false);
        W.add('box', 'metal', x - c * len * .1, 8, z + s * len * .1, len * .22, 6, 11, a, 0x8a8478, false);
        W.add('cylLo', 'metal', x - c * len * .1, 15, z + s * len * .1, 3.6, 9, 3.6, 0, 0x3a2a22, false);
        for (const m of [-.32, .3]) W.add('cylLo', 'metal', x + c * len * m, 14, z - s * len * m, .7, 20, .7, 0, 0x3a3430, false);
        if (r() < .5) burning.push([x, 12, z, 10 + r() * 6, 0]);
      }
    }

    // ---- St Paul's Cathedral at full size: nave, transepts, peristyle drum, dome, lantern and cross, west towers and portico ----
    { const [x, z] = P.stpauls, g = W.height(x, z), C = 0xd2ccbc, Ld = 0x5e6a6c, at = (e, n) => [x + e * EX[0] + n * NO[0], z + e * EX[1] + n * NO[1]];
      W.add('box', 'stone', x, g + 15, z, 150, 30, 30, E, C); // nave and choir
      W.add('box', 'stone', x, g + 9, z, 146, 18, 42, E, 0xc8c2b2); // aisles
      W.add('box', 'stone', x, g + 15, z, 32, 30, 76, E, C); // transepts
      gable(W, x, g + 30, z, 150, 30, 8, E, Ld); gable(W, x, g + 30, z, 76, 32, 8, NS, Ld);
      for (const [e, n] of [[0, 38], [0, -38]]) { const [px, pz] = at(e, n); W.add('cyl', 'stone', px, g + 15, pz, 26, 30, 26, 0, C); } // the transept porticoes
      W.add('cyl', 'stone', x, g + 36, z, 46, 12, 46, 0, C); // drum base
      for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; W.add('cylLo', 'stone', x + Math.cos(a) * 21.5, g + 50, z + Math.sin(a) * 21.5, 2, 16, 2, 0, 0xe0dccc, false); } // the peristyle
      W.add('cyl', 'stone', x, g + 50, z, 38, 16, 38, 0, 0xa8a496); // drum wall behind the columns
      W.add('cyl', 'stone', x, g + 59, z, 47, 2.4, 47, 0, C); // entablature
      W.add('cyl', 'stone', x, g + 64, z, 37, 8, 37, 0, C); // attic
      W.add('sphere', 'stone', x, g + 68, z, 35, 40, 35, 0, 0x6a7676); // the dome (lead)
      for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; W.add('box', 'stone', x + Math.cos(a) * 12.6, g + 80, z + Math.sin(a) * 12.6, .8, 14, 1.2, -a, 0x9aa4a0, false); } // ribs
      W.add('cyl', 'stone', x, g + 93, z, 7, 10, 7, 0, C); W.add('sphere', 'stone', x, g + 99, z, 6.5, 5, 6.5, 0, 0x7e8a88, false); // lantern
      W.add('cylLo', 'stone', x, g + 102.5, z, 2.4, 3, 2.4, 0, C, false); W.add('sphere', 'gold', x, g + 105, z, 2.4, 2.4, 2.4, 0, 0xffffff, false);
      W.add('box', 'gold', x, g + 108, z, .7, 6, .7, 0, 0xffffff, false); W.add('box', 'gold', x, g + 109.2, z, 3.2, .7, .7, E, 0xffffff, false); // the cross, 111 m
      for (const s of [-1, 1]) { // west towers
        const [tx, tz] = at(-70, s * 15);
        W.add('box', 'stone', tx, g + 22, tz, 12, 44, 12, E, C); W.add('cyl', 'stone', tx, g + 50, tz, 10, 12, 10, 0, C);
        for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; W.add('cylLo', 'stone', tx + Math.cos(a) * 5.6, g + 50, tz + Math.sin(a) * 5.6, 1, 12, 1, 0, 0xe0dccc, false); }
        W.add('cone', 'stone', tx, g + 60, tz, 8, 8, 8, 0, Ld, false); W.add('sphere', 'gold', tx, g + 64.5, tz, 1.4, 1.4, 1.4, 0, 0xffffff, false);
      }
      { const [px, pz] = at(-80, 0); W.add('box', 'stone', px, g + 1.5, pz, 10, 3, 34, E, C); // portico steps, two tiers of columns and the pediment
        for (let k = 0; k < 6; k++) { const [cx2, cz2] = at(-82, -11 + k * 4.4); W.add('cylLo', 'stone', cx2, g + 10, cz2, 1.8, 15, 1.8, 0, 0xe4e0d0, false); W.add('cylLo', 'stone', cx2, g + 24, cz2, 1.5, 12, 1.5, 0, 0xe4e0d0, false); }
        const [qx, qz] = at(-80, 0); W.add('box', 'stone', qx, g + 17.5, qz, 8, 2, 30, E, C); gable(W, qx, g + 30, qz, 30, 8, 6, NS, C); }
      W.collider({ type: 'box', x, y: g + 15, z, hx: 75, hy: 15, hz: 21, rot: E });
      W.collider({ type: 'cyl', x, y: g + 45, z, hx: 24, hy: 45, hz: 24, rot: 0 });
      W.collider({ type: 'cyl', x, y: g + 95, z, hx: 4, hy: 16, hz: 4, rot: 0 });
      // smoke wrapping the dome and fires all round it in the City
      for (const [e, n, H] of [[60, -90, 340], [-120, 70, 260], [140, 110, 300]]) { const [fx, fz] = at(e, n), fg = W.height(fx, fz); cols.push([fx, fg + 20, fz, 16, H]); burning.push([fx, fg + 22, fz, 16, fg]); }
      ldSprites(W, [[x, g + 70, z, 520, 360, 0xff7a3a, .5, .08], [x, g + 40, z, 800, 300, 0xff5a20, .2, .1]], 'glow', { order: 1 }); // the firelit haze behind the dome: it stands out as a silhouette
    }
    // ---- the Palace of Westminster: a long warm-stone Gothic front with pavilions and a dense run of pinnacles, dark slate roofs,
    // the octagonal Central Tower, Victoria Tower with corner turrets, Westminster Hall; the Elizabeth Tower (Big Ben); the Abbey ----
    { const [bx, bz] = P.bigben, gb = W.height(bx, bz), C = 0xb2a07c, C2 = 0xa89878, Ld = 0x34383c, PIN = 0xbcaa84;
      const fe = wmFe, at = (e, n) => ldAt(P.bigben, e, n), g = Math.max(4, W.height(...at(fe - 30, -130)));
      const pins = [], pinTops = [];
      const pinRow = (e, n0, n1, step, y, h = 7) => { for (let n = n0; n >= n1; n -= step) { const [x, z] = at(e, n); pins.push([x, y + h * .3, z, 1.5, h * .6, 1.5]); pinTops.push([x, y + h * .6 + h * .2, z, 1.6, h * .4, 1.6]); } };
      const range = (e, n, l, w, h, rh = 7, col = C) => { const [x, z] = at(e, n); W.add('box', 'building', x, g + h / 2, z, l, h, w, NS, col); gable(W, x, g + h, z, l, w, rh, NS, Ld); };
      // the river front and the ranges behind it (about 100 m deep in all)
      range(fe - 11, -140, 266, 22, 25);
      for (let n = -8; n > -272; n -= 8) { const [x, z] = at(fe - 0.5, n); W.add('box', 'stone', x, g + 13, z, 2.2, 26, 2.2, NS, PIN, false); } // buttresses up the river face
      pinRow(fe, -8, -272, 8, g + 25); pinRow(fe - 22, -8, -272, 8, g + 25);
      range(fe - 46, -140, 250, 18, 22, 6, C2); pinRow(fe - 37, -20, -260, 10, g + 22);
      range(fe - 84, -150, 220, 16, 22, 6, C2); pinRow(fe - 92, -40, -260, 10, g + 22);
      for (const n of [-60, -110, -170, -220]) { const [x, z] = at(fe - 50, n); W.add('box', 'building', x, g + 10, z, 72, 20, 12, E, C2, false); gable(W, x, g + 20, z, 72, 12, 5, E, Ld); }
      // pavilions along the river front, taller, with steep dark roofs and corner pinnacles
      for (const n of [-12, -96, -184, -266]) { const [x, z] = at(fe - 9, n); W.add('box', 'stone', x, g + 17, z, 18, 34, 26, NS, C);
        W.add('pyr', 'stone', x, g + 39, z, 16, 10, 22, NS, Ld, false);
        for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const [px, pz] = at(fe - 9 + u * 12, n + v * 8.5); pins.push([px, g + 37, pz, 2, 6, 2]); pinTops.push([px, g + 43, pz, 2.2, 6, 2.2]); } }
      // the Central Tower: octagonal lantern and spire over the central lobby (91 m)
      { const [x, z] = at(fe - 50, -135); W.add('cylLo', 'stone', x, g + 42, z, 14, 40, 14, 0, C); W.add('cylLo', 'stone', x, g + 63, z, 15, 3, 15, 0, PIN, false);
        for (let k = 0; k < 8; k++) { const a = (k + .5) / 8 * Math.PI * 2; W.add('box', 'stone', x + Math.cos(a) * 6.55, g + 48, z + Math.sin(a) * 6.55, 2.4, 16, .4, Math.PI / 2 - a, 0x3a3430, false); } // tall lancets
        W.add('cone', 'stone', x, g + 80, z, 11, 34, 11, 0, Ld);
        for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; pinTops.push([x + Math.cos(a) * 7.4, g + 68, z + Math.sin(a) * 7.4, 1.6, 8, 1.6]); } }
      // Victoria Tower (98 m): square, corner shafts that run up past the parapet into turrets, a flagstaff
      { const [x, z] = at(fe - 60, -262), H = 98; W.add('box', 'stone', x, g + H / 2, z, 22, H, 22, NS, C);
        for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const [px, pz] = at(fe - 60 + u * 11, -262 + v * 11);
          W.add('box', 'stone', px, g + (H + 8) / 2, pz, 3.6, H + 8, 3.6, NS, PIN, false); W.add('pyr', 'stone', px, g + H + 12, pz, 3.8, 8, 3.8, NS, Ld, false); }
        for (const [u, v] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const [px, pz] = at(fe - 60 + u * 11.2, -262 + v * 11.2); W.add('box', 'stone', px, g + 52, pz, u ? .6 : 9, 70, v ? .6 : 9, NS, 0x6e6450, false); } // dark window panels up each face
        W.add('box', 'stone', x, g + H + 1.5, z, 20, 3, 20, NS, PIN, false); W.add('cylLo', 'metal', x, g + H + 16, z, .6, 28, .6, 0, 0x2a2a2a, false); }
      // Westminster Hall: the steep medieval roof, west of the clock tower
      { const [x, z] = at(fe - 120, -40); W.add('box', 'stone', x, g + 12, z, 74, 24, 21, E, C2); gable(W, x, g + 24, z, 74, 22, 14, E, Ld);
        for (const s of [-1, 1]) { const [px, pz] = at(fe - 120 - s * 40, -40); W.add('box', 'stone', px, g + 17, pz, 6, 34, 21, E, C, false); for (const v of [-9, 9]) { const [qx, qz] = at(fe - 120 - s * 40, -40 + v); pinTops.push([qx, g + 37, qz, 2, 7, 2]); } } }
      // the Elizabeth Tower, 96 m: a panelled shaft, a wider clock stage with four lit faces, the belfry, a dark iron spire
      const S = 0xc8b48c, ct = (e, n) => [bx + EX[0] * e + NO[0] * n, bz + EX[1] * e + NO[1] * n];
      W.add('box', 'stone', bx, gb + 27.5, bz, 12, 55, 12, NS, S);
      for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const [px, pz] = ct(u * 6, v * 6); W.add('box', 'stone', px, gb + 28, pz, 2.2, 56, 2.2, NS, 0xd8c8a0, false); }
      for (const [u, v] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const [px, pz] = ct(u * 6.05, v * 6.05); W.add('box', 'stone', px, gb + 30, pz, u ? .4 : 5, 44, v ? .4 : 5, NS, 0x7a6c54, false); } // dark panel up each face
      W.add('box', 'stone', bx, gb + 62, bz, 16, 14, 16, NS, S); // the clock stage
      W.add('box', 'stone', bx, gb + 69.5, bz, 17, 1.4, 17, NS, 0xd8c8a0, false);
      for (let k = 0; k < 4; k++) { const a = NS + k * Math.PI / 2, [cx, cz] = [bx + Math.sin(a) * 8.1, bz + Math.cos(a) * 8.1];
        const g2 = new THREE.CylinderGeometry(5, 5, .3, 20); g2.rotateX(Math.PI / 2); g2.rotateY(a); g2.translate(cx, gb + 62, cz); W.geo(g2, 'emis', 0xfff0c8); }
      ldSprites(W, [[bx, gb + 62, bz, 64, 64, 0xffd890, .42, 0]], 'glow', { order: 4 });
      W.add('box', 'stone', bx, gb + 74, bz, 13, 9, 13, NS, 0xb8a47c); // belfry
      for (const [u, v] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const [px, pz] = ct(u * 6.55, v * 6.55); W.add('box', 'stone', px, gb + 74, pz, u ? .3 : 8, 6, v ? .3 : 8, NS, 0x2a2420, false); } // its dark openings
      for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const [px, pz] = ct(u * 6.6, v * 6.6); W.add('pyr', 'stone', px, gb + 81, pz, 1.8, 7, 1.8, NS, 0x2e3436, false); }
      W.add('pyr', 'stone', bx, gb + 88, bz, 12, 20, 12, NS, 0x2e3436); W.add('cylLo', 'gold', bx, gb + 99.5, bz, .9, 4, .9, 0, 0xffffff, false);
      W.collider({ type: 'box', x: bx, y: gb + 45, z: bz, hx: 8, hy: 52, hz: 8, rot: NS });
      // Westminster Abbey: the long nave with buttresses and pinnacles, transepts, the twin flat-topped west towers (69 m) with corner pinnacles
      { const [ax, az] = wmAbbey, ga = W.height(ax, az), AC = 0xa89c80, at2 = (e, n) => [ax + EX[0] * e + NO[0] * n, az + EX[1] * e + NO[1] * n];
        W.add('box', 'stone', ax, ga + 16, az, 150, 32, 24, E, AC); gable(W, ax, ga + 32, az, 150, 24, 10, E, Ld);
        W.add('box', 'stone', ax, ga + 8, az, 140, 16, 38, E, 0x9a8e74); // aisles
        { const [tx, tz] = at2(15, 0); W.add('box', 'stone', tx, ga + 16, tz, 24, 32, 70, E, AC); gable(W, tx, ga + 32, tz, 70, 24, 10, NS, Ld); W.add('box', 'stone', tx, ga + 36, tz, 15, 10, 15, E, AC, false); }
        for (let e = -60; e <= 70; e += 10) for (const s of [-1, 1]) { const [px, pz] = at2(e, s * 19.5); pins.push([px, ga + 18, pz, 1.4, 10, 1.4]); pinTops.push([px, ga + 26, pz, 1.6, 6, 1.6]); }
        for (const s of [-1, 1]) { const [tx, tz] = at2(-80, s * 11); W.add('box', 'stone', tx, ga + 31, tz, 13, 62, 13, E, 0xb0a486);
          for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const [px, pz] = at2(-80 + u * 6, s * 11 + v * 6); pinTops.push([px, ga + 66, pz, 2, 8, 2]); }
          { const [qx, qz] = at2(-86.6, s * 11); W.add('box', 'stone', qx, ga + 40, qz, .4, 14, 5, E, 0x3a3430, false); } }
        { const [wx2, wz2] = at2(-80, 0); W.add('box', 'stone', wx2, ga + 20, wz2, 11, 40, 10, E, 0xa89c80, false); }
        W.collider({ type: 'box', x: ax, y: ga + 16, z: az, hx: 75, hy: 16, hz: 19, rot: E }); }
      for (const [x, y, z, sx, sy, sz] of pins) W.add('box', 'stone', x, y, z, sx, sy, sz, NS, PIN, false);
      for (const [x, y, z, sx, sy, sz] of pinTops) W.add('pyr', 'stone', x, y, z, sx, sy, sz, NS, 0x8a7c62, false);
    }
    // Westminster Bridge (green), and the other bridges
    bridge(W, f, P.westminsterbr[0], P.westminsterbr[1], { deck: 10, ramp: 40, width: 26, piers: 7, color: 0x4a6a4a, pierColor: 0x8a8478 });
    for (const k of ['londonbridge', 'blackfriars']) bridge(W, f, P[k][0], P[k][1], { deck: 10, ramp: 40, width: 24, piers: 5, color: 0x9a948a });
    // ---- Tower Bridge: tall slim Gothic towers with four turrets and a pointed roof, high walkways, suspension chains to the shore towers ----
    { const b = bridge(W, f, P.towerbridge[0], P.towerbridge[1], { deck: 11, ramp: 120, width: 20, piers: 2, color: 0x5a6670 });
      if (b) { const { cx, cz, rot, w } = b, dx = Math.sin(rot), dz = Math.cos(rot), ax = Math.cos(rot), az = -Math.sin(rot), TC = 0x9e978a, RF = 0x2a3034, BL = 0x4a7cae;
        // grey-buff stone towers: corner turrets with pointed caps, dark lancet windows, a steep dark roof and a gilt finial
        const tow = (u, H, sz) => { const tx = cx + dx * u, tz = cz + dz * u;
          W.add('box', 'stone', tx, H / 2 - 4, tz, sz * 1.25, H + 8, sz, rot, TC);
          for (const [p, q] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const px = tx + ax * p * sz * .62 + dx * q * sz * .5, pz = tz + az * p * sz * .62 + dz * q * sz * .5;
            W.add('cylLo', 'stone', px, H / 2 + 3, pz, sz * .32, H + 6, sz * .32, 0, 0xaaa294, false); W.add('pyr', 'stone', px, H + 11, pz, sz * .32, sz * .7, sz * .32, rot, RF, false); }
          if (H > 40) for (const y of [H * .45, H * .75]) for (const q of [-1, 1]) W.add('box', 'stone', tx + dx * q * sz * .51, y, tz + dz * q * sz * .51, sz * .5, H * .16, .4, rot, 0x2a2622, false); // lancet windows, front and back
          W.add('pyr', 'stone', tx, H + 9, tz, sz * 1.05, sz * 1.1, sz * .85, rot, RF); W.add('cylLo', 'gold', tx, H + 9 + sz * .6, tz, .7, 5, .7, 0, 0xffffff, false); return [tx, tz]; };
        const T1 = tow(-38, 68, 20), T2 = tow(38, 68, 20), s1 = tow(-w / 2 + 6, 26, 10), s2 = tow(w / 2 - 6, 26, 10);
        for (const o of [-6.5, 6.5]) { W.add('box', 'stone', cx + ax * o, 50, cz + az * o, 5, 7, 56, rot, BL); W.add('box', 'stone', cx + ax * o, 54, cz + az * o, 5.6, 1, 56, rot, 0x2e4a6a, false); } // the high walkways, painted blue
        const V = (u, o, y) => new THREE.Vector3(cx + dx * u + ax * o, y, cz + dz * u + az * o);
        for (const o of [-9, 9]) for (const [u0, u1] of [[-46, -w / 2 + 10], [46, w / 2 - 10]]) { // the chains: tower top down to the deck and up to the shore tower
          let prev = V(u0, o, 48);
          for (let k = 1; k <= 8; k++) { const t = k / 8, pt = V(u0 + (u1 - u0) * t, o, 48 + (26 - 48) * t - 26 * Math.sin(Math.PI * t)); beam(W, prev, pt, 2.6, BL, 'stone'); prev = pt; }
        }
        W.collider({ type: 'box', x: cx, y: 50, z: cz, hx: 8, hy: 4, hz: 28, rot });
        W.collider({ type: 'box', x: T1[0], y: 36, z: T1[1], hx: 12.5, hy: 40, hz: 10, rot }); W.collider({ type: 'box', x: T2[0], y: 36, z: T2[1], hx: 12.5, hy: 40, hz: 10, rot });
      }
    }
    // ---- the Tower of London: the White Tower with four capped turrets, inner and outer curtain walls with towers, the dry moat ----
    { const [x, z] = P.tower, g = W.height(x, z), at = (e, n) => [x + e * EX[0] + n * NO[0], z + e * EX[1] + n * NO[1]], C = 0xb4b0a6;
      W.add('box', 'stone', x, g + 14, z, 36, 28, 32, E, C);
      for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const [px, pz] = at(u * 17, v * 15); W.add(u > 0 && v > 0 ? 'cyl' : 'box', 'stone', px, g + 16, pz, 7, 32, 7, E, C, false); W.add('sphere', 'stone', px, g + 33, pz, 6, 5, 6, 0, 0x4a5458, false); W.add('cylLo', 'gold', px, g + 37, pz, .4, 3, .4, 0, 0xffffff, false); }
      // walls and towers stand on their own ground (the site falls to the river), reaching down to it rather than hanging on stilts
      const foot = (px, pz, top) => { const gl = Math.max(.5, Math.min(g, W.height(px, pz))) - 1.5; return [(gl + top) / 2, top - gl]; };
      for (const [hw, hh, wh] of [[66, 58, 11], [90, 82, 8]]) {
        for (const [e, n, l, rr] of [[0, hh, hw * 2, E], [0, -hh, hw * 2, E], [hw, 0, hh * 2, NS], [-hw, 0, hh * 2, NS]]) for (let k = -1.5; k <= 1.5; k++) { // each wall in four lengths
          const [px, pz] = at(rr === E ? e + k * l / 4 : e, rr === E ? n : n + k * l / 4), [cy, hy] = foot(px, pz, g + wh); W.add('box', 'stone', px, cy, pz, l / 4 + .5, hy, 4, rr, 0x9a958a, false); }
        for (const [e, n] of [[hw, hh], [hw, -hh], [-hw, hh], [-hw, -hh], [0, hh], [0, -hh], [hw, 0], [-hw, 0]]) { const [px, pz] = at(e, n), [cy, hy] = foot(px, pz, g + wh + 4); W.add('cyl', 'stone', px, cy, pz, 12, hy, 12, 0, 0x9a958a, false); }
      }
      { for (const [e, n, l, rr] of [[0, 100, 210, E], [0, -100, 210, E], [106, 0, 210, NS], [-106, 0, 210, NS]]) { const [px, pz] = at(e, n), gm = Math.max(.5, W.height(px, pz)); W.add('box', 'leaf', px, gm + .2, pz, l, .8, 16, rr, 0x3e5a32, false); } } // the moat (drained, grass)
    }
    // Battersea Power Station: brick hall and four white chimneys
    { const [x, z] = P.battersea, g = W.height(x, z);
      W.add('box', 'building', x, g + 25, z, 160, 50, 100, E, 0x8a5a44);
      for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) W.add('cyl', 'stone', x + Math.cos(E) * u * 76 + Math.sin(E) * v * 46, g + 50 + 50, z - Math.sin(E) * u * 76 + Math.cos(E) * v * 46, 8, 100, 8, 0, 0xeae6dc);
    }
    // Buckingham Palace and the Mall; Nelson's Column in Trafalgar Square
    { const [x, z] = P.buckingham, g = W.height(x, z); W.add('box', 'building', x, g + 12, z, 30, 24, 110, E, 0xd0c8b4); { const [wx2, wz2] = ldAt(P.buckingham, -45, 0); W.add('box', 'building', wx2, g + 11, wz2, 60, 22, 18, E, 0xc8c0ac, false); }
      const [tx, tz] = P.trafalgar, gt = W.height(tx, tz); W.add('cylLo', 'stone', tx, gt + 26, tz, 3, 46, 3, 0, 0xd0c8b4); W.add('box', 'stone', tx, gt + 4, tz, 9, 8, 9, E, 0xb8b0a0, false); W.add('cylLo', 'stone', tx, gt + 51, tz, 1.4, 5, 1.4, 0, 0x6a6a60, false); }
    // gasholders at Beckton
    { const [x, z] = P.beckton; for (let k = 0; k < 5; k++) { const gx = x + (k % 3) * 90, gz = z + Math.floor(k / 3) * 90, g = W.height(gx, gz); W.add('cyl', 'metal', gx, g + 25, gz, 70, 50, 70, 0, 0x5a5048); W.add('cyl', 'metal', gx, g + 52, gz, 74, 3, 74, 0, 0x3a3430, false); } }
    // Alexandra Palace and its television mast
    { const [x, z] = P.allypally, g = W.height(x, z); W.add('box', 'building', x, g + 14, z, 260, 28, 40, E, 0xb8a890); W.add('box', 'metal', x + 60, g + 28 + 40, z, 6, 80, 6, E, 0x6a6a6a); W.add('sphere', 'blink', x + 60, g + 112, z, 4, 4, 4, 0, 0xffffff, false); }
    // the Embankment: dark stone river walls along the Thames through the centre
    { const pts = f.G.rivers[0].pts;
      for (let k = 0; k + 1 < pts.length; k++) {
        const [ax, az, w0] = pts[k], [bx2, bz2, w1] = pts[k + 1], mx = (ax + bx2) / 2, mz = (az + bz2) / 2;
        if (Math.hypot(mx - spx, mz - spz) > 7500) continue;
        const dx = bx2 - ax, dz = bz2 - az, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l, ww = (w0 + w1) / 4, rot = Math.atan2(dx, dz) + Math.PI / 2;
        for (const s of [-1, 1]) { const x = mx + nx * s * (ww + 1), z = mz + nz * s * (ww + 1); W.add('box', 'stone', x, 1, z, l + 4, 7, 3.5, rot, 0x3e3a38, false); }
      }
    }
    // park trees: planes along the park edges and clumps inside
    for (const [px, pz, a, b] of _ldP ??= ldParks()) for (let k = 0; k < (a * b) / 2200; k++) {
      const t = r() * 6.28, q = Math.sqrt(r()), e = Math.cos(t) * a * (r() < .5 ? .96 : q), n = Math.sin(t) * b * (r() < .5 ? .96 : q), x = px + e * EX[0] + n * NO[0], z = pz + e * EX[1] + n * NO[1], g = W.height(x, z);
      if (g < 2) continue; const s = 12 + r() * 8; W.add('blob', 'leaf', x, g + s * .55, z, s, s * 1.05, s, r() * 6, r() < .5 ? 0x4a6a3a : 0x587a44, false);
    }
    // anti-aircraft gun sites: Hyde Park, the Thames marshes, Woolwich (sandbagged pits with the guns pointing up)
    const aa = [ldAt(P.hydepark, 200, 140), ldAt(P.dagenham, 600, -600), ldAt(P.woolwich, 300, -350), ldAt(P.beckton, 900, -500)];
    for (const [ax, az] of aa) for (let k = 0; k < 6; k++) { const gx = ax + (k % 3) * 40 - 40, gz = az + Math.floor(k / 3) * 40, g = W.height(gx, gz); W.add('cyl', 'stone', gx, g + 1, gz, 14, 2, 14, 0, 0x7a6e56, false); W.add('cylLo', 'metal', gx, g + 4, gz + 3, 1, 9, 1, 0, 0x2a2a2a, false); }
    ldFlak(W, aa.map(([x, z]) => [x, W.height(x, z) + 6, z]), [[spx, spz, 2600], [...P.westindia, 2400], [...P.royaldocks, 2400], [...P.parliament, 2000]], r);

    // ---- the fires and smoke ----
    for (const [bx, bz] of _ldB ?? londonBasins()) for (let k = 0; k < 2; k++) { const x = bx + (r() - .5) * 500, z = bz + (r() - .5) * 400, g = Math.max(0, W.height(x, z)); cols.push([x, g + 15, z, 22, 260 + r() * 140]); }
    for (const [hx, hz, hr, hk] of hot) for (let k = 0; k < Math.round(hk * 8); k++) { const x = hx + (r() - .5) * hr, z = hz + (r() - .5) * hr, g = W.height(x, z); if (g < 2) continue; cols.push([x, g + 12, z, 14 + r() * 8, 160 + r() * 200]); }
    while (burning.length > 1400) burning.splice(Math.floor(r() * burning.length), 1);
    W.fireStats = { fires: burning.length, columns: cols.length, sprites: ldFires(W, burning, cols, r) };
    // the warm glow over the burning East End and the docks
    ldSprites(W, [[...P.westindia, 5200, 2200, 0xff5a20, .14, .05], [...P.royaldocks, 4800, 2000, 0xff5a20, .12, .05], [...P.surrey, 3600, 1600, 0xff6020, .12, .05], [spx, spz, 3000, 1400, 0xff6a2a, .1, .05]].map(([x, z, sx, sy, c, k, fl]) => [x, 350, z, sx, sy, c, k, fl]), 'glow', { order: -1, fogK: .25, near: 1500 }); // drawn before the clouds, so the cloud deck is not tinted by it
    // firelight on the buildings and the water: a few broad warm lights over the worst fires
    for (const [x, z, I] of [[...P.westindia, 1], [...P.surrey, .8], [...P.royaldocks, .9], [spx, spz, .8]]) { const L = new THREE.PointLight(0xff7030, 2.2 * I, 2600, .9); L.position.set(x, 180, z); W.scene.add(L); }

    // ---- RAF Biggin Hill and North Weald at dusk: hooded lamps, glows round the huts and the watch office, sandbagged flak pits ----
    { const lamps = [], pools = [];
      const hut = (x, y, z, rot) => { const g = new THREE.CylinderGeometry(5, 5, 18, 12, 1, false, -Math.PI / 2, Math.PI); g.rotateX(-Math.PI / 2); g.rotateY(rot); g.translate(x, y, z); W.geo(g, 'stone', 0xa8ae9c); const e = new THREE.BoxGeometry(10, 5, .4); e.translate(0, 2.5, 9); e.rotateY(rot); e.translate(x, y, z); W.geo(e, 'stone', 0x5a4a3a); };
      const pit = (x, y, z) => { const ring = new THREE.CylinderGeometry(8, 8.5, 1.8, 16, 1, true); ring.translate(x, y + .9, z); W.geo(ring, 'stone', 0x9a8a62);
        const gun = new THREE.CylinderGeometry(.35, .35, 7, 6); gun.rotateX(-.9); gun.translate(x, y + 3.2, z + 1.5); W.geo(gun, 'metal', 0x2a2a28);
        pools.push([x, y + .3, z, 34, 34, 0xff8a3a, .34, .15]); lamps.push([x, y + 2.2, z, 9, 6, 0xff9040, .55, .2]); };
      for (const [bxx, bzz, s] of [[0, -11200, 1], [0, 11200, -1]]) {
        const gy = W.height(bxx, bzz) + .5, Wp = (lx, lz) => [bxx + s * lx, bzz + s * lz];
        // the kit's own huts, watch office and hangars (local frame), lit by hooded lamps
        for (const [lx, lz] of [[330, 345], [378, 345], [330, 400], [378, 400], [200, -325], [215, -355], [345, -110], [345, 0], [345, 110], [240, -230], [240, 230]]) {
          const [x, z] = Wp(lx, lz); lamps.push([x, gy + 5, z, 7, 7, 0xffc070, .9, .05]); pools.push([x, gy + .2, z, 48, 48, 0xffa050, .3, 0]);
        }
        // a dispersal site in the grass west of the runway (the kit's local frame): two rows of Nissen huts with lamps, sandbagged flak pits
        for (let k = 0; k < 8; k++) { const [x, z] = Wp(-78 - (k % 2) * 34, -150 + Math.floor(k / 2) * 44); hut(x, gy - .3, z, Math.PI / 2); if (k % 2 === 0) { const [lx2, lz2] = Wp(-95, -150 + Math.floor(k / 2) * 44 + 14); lamps.push([lx2, gy + 4.5, lz2, 7, 7, 0xffc070, .9, .05]); pools.push([lx2, gy + .2, lz2, 46, 46, 0xffa050, .34, 0]); } }
        for (const [lx, lz] of [[-150, -230], [-160, 60], [-140, 250]]) { const [x, z] = Wp(lx, lz); pit(x, gy, z); }
        pools.push([bxx, gy + .15, bzz, 1400, 2300, 0x7a90c8, .05, 0]); // pale moonlight wash over the field
      }
      ldSprites(W, lamps, 'glow', { order: 4 }); ldSprites(W, pools, 'flat');
    }
    // ---- barrage balloons: about 50 silver-grey balloons in loose rows, 450-1500 m up, on one merged cable mesh ----
    { const env = new THREE.SphereGeometry(1, 14, 10); env.scale(4.2, 4.2, 11); const fin = new THREE.BoxGeometry(.5, 6.4, 6.5); fin.translate(0, 4.4, -9.2);
      const fins = mergeGeometries([0, 1, 2].map(e => fin.clone().rotateZ(e * 2.094 + Math.PI)));
      const geo = mergeGeometries([env, fins].map(g => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; }));
      const cnt = geo.attributes.position.count, cc = new Float32Array(cnt * 3);
      for (let k = 0; k < cnt; k++) { const ny = geo.attributes.normal.getY(k), t = clamp01(-ny), fz = geo.attributes.position.getZ(k) < -6.5 && Math.abs(geo.attributes.position.getX(k)) + Math.abs(geo.attributes.position.getY(k)) > 3.6 ? .62 : 1; cc.set([(.78 + .2 * t) * fz, (.76 + .02 * t) * fz, (.74 - .2 * t) * fz], k * 3); } // warm firelit undersides; the fins darker so they read
      geo.setAttribute('color', new THREE.BufferAttribute(cc, 3));
      const mat = new THREE.MeshStandardMaterial({ color: 0xb8b8b4, roughness: .55, metalness: .25, vertexColors: true, emissive: 0x2a1610 });
      const rows = [[spx, spz], P.westindia, P.royaldocks, P.towerbridge, P.parliament, P.surrey, P.greenwich, P.woolwich, P.victoriapark, ldAt(P.stpauls, 1800, 400)];
      const B = [];
      for (const [px, pz] of rows) { const a = r() * 6.28; for (let k = 0; k < 5; k++) { const x = px + Math.cos(a) * (k - 2) * 520 + (r() - .5) * 260, z = pz - Math.sin(a) * (k - 2) * 520 + (r() - .5) * 260; if (nearSector(x, z, 600)) continue; const g = Math.max(0, W.height(x, z)); B.push([x, g + 450 + r() * 1050, z, g, r() * 6.28]); } }
      const im = new THREE.InstancedMesh(geo, mat, B.length), M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), V = new THREE.Vector3(), S1 = new THREE.Vector3(2.4, 2.4, 2.4), Y = new THREE.Vector3(0, 1, 0);
      const cp = new Float32Array(B.length * 6);
      B.forEach(([x, y, z, g, h], i) => { cp.set([x, g, z, x, y - 6, z], i * 6); W.collider({ type: 'sphere', x, y, z, hx: 16, hy: 16, hz: 16, rot: 0 }); });
      const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(cp, 3));
      W.scene.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0x2a2624, transparent: true, opacity: .2 })));
      im.frustumCulled = false; W.scene.add(im);
      W.animate((dt, t) => { B.forEach(([x, y, z, g, h], i) => { im.setMatrixAt(i, M4.compose(V.set(x, y + Math.sin(t * .4 + h) * 2, z), Q4.setFromAxisAngle(Y, Math.sin(t * .05 + h) * .5 + h), S1)); }); im.instanceMatrix.needsUpdate = true; });
      W.balloonCount = B.length;
    }
    // ---- searchlights: coned groups over the City and the docks, sweeping beams from the parks and the river banks ----
    { const L = (p, n, sp) => Array.from({ length: n }, () => { const x = p[0] + (r() - .5) * sp, z = p[1] + (r() - .5) * sp; return [x, Math.max(0, W.height(x, z)) + 3, z]; });
      ldSearch(W, [
        { lamps: L(ldAt(P.stpauls, 1200, 900), 4, 1400), cone: [spx, spz, 0, .05, 0] },
        { lamps: L(P.victoriapark, 3, 1200), cone: [...P.westindia, 0, .06, 2] },
        { lamps: L(P.greenwich, 3, 1200), cone: [...P.surrey, 0, .045, 4] },
        { lamps: [...L(P.hydepark, 2, 1400), ...L(P.regents, 2, 1000), ...L(P.woolwich, 2, 1400), ...L(P.beckton, 2, 1400), ...L(P.allypally, 2, 1200), ...L(P.epping, 2, 1600)] },
      ], 980);
    }
    riverBoats(W, f.G.rivers[0], 18, 35, 'barge');
  },
};
const tmp = new THREE.Color();

// ====================================================================================
// BERLIN · the divided city: the Wall, the Brandenburg Gate, the TV tower and Tempelhof
// Bright afternoon light from the south-east. The centre is levelled (Berlin is flat), the Spree and the
// Landwehrkanal are drawn as their own water ribbons between stone quays, and the city is zoned: mansard
// Altbau blocks round green courtyards in the west and Mitte, Plattenbau slabs in the east, villas and
// trees at the edge, with the Tiergarten and the Tempelhof field left open.
// ====================================================================================
const BL = { street: H(0x807a70), street2: H(0x787268), park: H(0x5a8a40), tier: H(0x46762f), thf: H(0x7aa04a), pine: H(0x3a5a30), field: H(0x8a9a5a), field2: H(0xa8a86a),
  quay: H(0xb4ac9c), strip: H(0xf0e6cc), mud: H(0x5a6058), yard: H(0x6f8f4a), allot: H(0x7e9a52), allot2: H(0x9a8a5a),
  stub: H(0xb4aa78), fieldG: H(0x74904c), hedge: H(0x4a6034) };
const BLV = 28.5; // street level of the river corridor; the water floats .7 m above it, held in by the quay walls
// Extra real places (lat/lon put through the same frame as GEO.berlin.pts, fitted to within 1 m)
const BLM = { rathaus: [-3104, 3595], gedaechtnis: [1130, 5268], europa: [1018, 5141], zoofenster: [1204, 5365], upperwest: [1244, 5458], sony: [-966, 4248], dbtower: [-1054, 4129],
  kollhoff: [-1104, 4039], esg0: [-3716, 1436], frankfurtertor: [-5068, 1694], strausberger: [-4012, 2809], parkinn: [-3533, 3752], linden_end: [-2569, 3858], altes: [-2703, 4026],
  lustgarten: [-2701, 3928], marxengels: [-2873, 3715], gendarmenmarkt: [-2087, 3805], kanzleramt: [-1380, 5178], hbf: [-1697, 5537], treptowers: [-4166, -107], ernstreuter: [1261, 6333],
  kudamm_e: [1277, 5273], kudamm_w: [3115, 6112] };
let BG = null;
function berlinFrame() { // local metres east (e) and north (n) of the Brandenburg Gate
  if (BG) return BG;
  const f = field('berlin'), E = f.east, c = Math.cos(E), s = Math.sin(E), [gx, gz] = f.P.brandenburg;
  const W2L = (x, z) => { const dx = x - gx, dz = z - gz; return [dx * c - dz * s, -dx * s - dz * c]; };
  const L2W = (e, n) => [gx + e * c - n * s, gz - e * s - n * c];
  const [tx, tz] = f.P.thf_field, [ux, uz] = f.P.tempelhof;
  return BG = { f, E, c, s, W2L, L2W, thf: W2L(tx + .3 * (ux - tx), tz + .3 * (uz - tz)) };
}
const inTiergarten = (e, n) => e > -2550 && e < -40 && n > -600 && n < (e > -380 ? 110 : 300);
const inTHF = (e, n) => { const B = berlinFrame(), a = (e - B.thf[0]) / 1250, b = (n - B.thf[1]) / 950; return a * a + b * b < 1; };
const segDist = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
// The fabric grid: 112 m cells on a grid turned to the real east-west. Which cells get a block is a fixed hash, so
// color() can paint the cells left empty as gardens and allotments instead of bare asphalt.
const BLK = 112, BLK0 = 15400, BK0 = 1.375; // BK0: the thinning constant, measured once from the round-1 build
let BZ = null;
function berlinZones() { // the quarters kept dense: City West and the Ku'damm, the ring round Tempelhof, Prenzlauer Berg
  if (BZ) return BZ;
  const B = berlinFrame(), P = B.f.P, tv = B.W2L(...P.tvtower);
  return BZ = { gw: BLM.gedaechtnis, ka: BLM.kudamm_e, kb: BLM.kudamm_w, thf: P.thf_field, pb: B.L2W(tv[0], tv[1] + 2500) };
}
function denseZone(x, z, e, n) {
  const Z = berlinZones();
  if ((x - Z.gw[0]) ** 2 + (z - Z.gw[1]) ** 2 < 2200 ** 2 || segDist(x, z, ...Z.ka, ...Z.kb) < 600) return true;
  if ((x - Z.pb[0]) ** 2 + (z - Z.pb[1]) ** 2 < 1800 ** 2) return true;
  const dt = Math.hypot(x - Z.thf[0], z - Z.thf[1]); return dt > 300 && dt < 1800 && !inTHF(e, n);
}
const keepP = (u, x, z, e, n) => u < .12 ? 0 : denseZone(x, z, e, n) ? 1 : Math.min(1, 1.08 * u) * clamp01(BK0 * u * u);
function blkCell(x, z) { // the cell centre and index for a world point
  const B = berlinFrame(), a = x * B.c - z * B.s, b = x * B.s + z * B.c, ia = Math.round((a + BLK0) / BLK), ib = Math.round((b + BLK0) / BLK);
  const ac = ia * BLK - BLK0, bc = ib * BLK - BLK0;
  return [ia, ib, ac * B.c + bc * B.s, -ac * B.s + bc * B.c];
}
const blkKeep = (ia, ib) => hash(ia * 1.013 + .37, ib * .987 + .61); // kept when below keepP
const blkFill = (ia, ib) => hash(ia * .71 + 13.1, ib * 1.29 + 7.7);
// a kept cell that build() still leaves empty (too steep or low, a landmark's clearing, an avenue, the airbase): asked only
// by the sharp ground texture (world.js TerrainTex, baked after build), which would otherwise show it as a bare grey block
let _blB = null;
function blVoid(ia, ib, x, z) {
  const B = _blB; if (!B) return false;
  const k = ia * 4096 + ib; let v = B.m.get(k);
  if (v === undefined) {
    const W = B.W, g = W.height(x, z);
    v = g < 3 || W.slopeAt(x, z) > .15 || B.clear.some(([cx, cz, cr]) => (x - cx) ** 2 + (z - cz) ** 2 < (cr + 52) ** 2)
      || B.aves.some(([ax, az, bx, bz, hw]) => segDist(x, z, ax, az, bx, bz) < hw) || (W.pads.length > 0 && W.onPad(x, z, 90));
    B.m.set(k, v);
  }
  return v;
}
// mansard roof in a unit box: steep lower slope, shallow top, gable ends (ridge along x)
const mansardGeo = (() => { const s = new THREE.Shape(); s.moveTo(-.5, 0); s.lineTo(.5, 0); s.lineTo(.56, .1); s.lineTo(.4, .68); s.lineTo(0, 1); s.lineTo(-.4, .68); s.lineTo(-.56, .1); s.lineTo(-.5, 0); const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }); g.translate(0, 0, -.5); g.rotateY(Math.PI / 2); return g; })(); // with an undercut cornice lip at the eaves that reads as a dark line
// an instanced batch of a custom geometry, culled per cell like the engine's own batches
function instGeo(W, geo, mat, items) {
  if (!items.length) return;
  const im = new THREE.InstancedMesh(geo, W.mats[mat], items.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), Y = new THREE.Vector3(0, 1, 0);
  if (items.length > 64) items = W.cells(im, items);
  items.forEach((it, i) => { q.setFromAxisAngle(Y, it[6]); im.setMatrixAt(i, m4.compose(v.set(it[0], it[1], it[2]), q, s.set(it[3], it[4], it[5]))); im.setColorAt(i, c.set(it[7])); });
  im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.computeBoundingSphere(); W.scene.add(im);
  if (im.userData.cells) {
    im.userData.allM = im.instanceMatrix.array.slice(); im.userData.allC = im.instanceColor.array.slice();
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceColor.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; W.culled.push(im);
  }
}
// small tiling ripple normal map for the river ribbons
function rippleNormals() {
  const N = 64, d = new Uint8Array(N * N * 4), T = Math.PI * 2 / N;
  const h = (i, j) => Math.sin(i * T * 3 + Math.sin(j * T * 2) * 1.5) + .6 * Math.sin((i * 2 + j * 5) * T + 1) + .4 * Math.sin((j * 7 - i * 3) * T + 2) + .25 * Math.sin((i * 9 + j * 4) * T);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const dx = h(i + 1, j) - h(i - 1, j), dz = h(i, j + 1) - h(i, j - 1), l = Math.hypot(dx, dz, 2.2), o = (j * N + i) * 4;
    d[o] = 128 - dx / l * 127; d[o + 1] = 128 - dz / l * 127; d[o + 2] = 128 + 2.2 / l * 127; d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
// A river as a ribbon at level y between quay walls and embankment walks. Skips points off the map or in lakes.
function berlinRiver(W, f, river, y, mat) {
  const runs = [[]];
  for (const p of river.pts) { if (Math.abs(p[0]) < 15800 && Math.abs(p[1]) < 15800 && f.lake(p[0], p[1]) < .2) runs[runs.length - 1].push(p); else if (runs[runs.length - 1].length) runs.push([]); }
  const deep = new THREE.Color(0x2a4a5a), shal = new THREE.Color(0x4a6e78);
  for (const P of runs) {
    if (P.length < 2) continue;
    const pos = [], col = [], uv = [], idx = [], edges = [[], []];
    let cum = 0;
    for (let k = 0; k < P.length; k++) {
      const a = P[Math.max(0, k - 1)], b = P[Math.min(P.length - 1, k + 1)], tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1, nx = -tz / l, nz = tx / l, hw = P[k][2] / 2 + 1.2;
      if (k) cum += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]);
      for (const [s, c] of [[-1, shal], [0, deep], [1, shal]]) { pos.push(P[k][0] + nx * hw * s, y, P[k][1] + nz * hw * s); col.push(c.r, c.g, c.b); uv.push(s * hw / 40, cum / 40); }
      edges[0].push([P[k][0] - nx * hw, P[k][1] - nz * hw, -nx, -nz]); edges[1].push([P[k][0] + nx * hw, P[k][1] + nz * hw, nx, nz]);
      if (k) { const o = (k - 1) * 3; idx.push(o, o + 3, o + 1, o + 1, o + 3, o + 4, o + 1, o + 4, o + 2, o + 2, o + 4, o + 5); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    { const a = idx[0] * 3, b = idx[1] * 3, c = idx[2] * 3, ux = pos[b] - pos[a], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vz = pos[c + 2] - pos[a + 2];
      if (uz * vx - ux * vz < 0) for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; } } // wind the faces upward
    g.setIndex(idx); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.computeBoundingSphere();
    W.scene.add(new THREE.Mesh(g, mat));
    // quay walls along the ribbon edges, and the embankment walk behind them
    for (const E of edges) for (let k = 0; k + 1 < E.length; k++) {
      const [ax, az, nx, nz] = E[k], [bx, bz, mx, mz] = E[k + 1], L = Math.hypot(bx - ax, bz - az) + 1.5, rot = Math.atan2(bx - ax, bz - az), cx = (ax + bx) / 2, cz = (az + bz) / 2, ox = (nx + mx) / 2, oz = (nz + mz) / 2;
      W.add('box', 'stone', cx + ox * .6, y - .4, cz + oz * .6, 2.4, 3.6, L, rot, 0xb8b0a0, false);
      W.add('box', 'stone', cx + ox * 6.5, y - .3, cz + oz * 6.5, 10, 3, L, rot, 0xcac2b2, false);
    }
  }
}

const berlin = {
  pal: {
    sun: [.55, .62, -.55], sunCol: 0xfff1dc, sunInt: 2.45, hemiSky: 0xb0c0d4, hemiGround: 0x8a8270, hemiInt: 1.0,
    zen: 0x3a64a8, mid: 0x7c9ccc, hor: 0xd4dce4, horSun: 0xffe8c8, fog: 0xb8c4d0, fogD: .000034,
    water: { deep: 0x2a4a5a, shallow: 0x4a6e78, sky: 0xa8b8c8 }, cloud: { n: 28, alt: 2200, lit: 0xffffff, shade: 0x9aa4b4 }, night: 0, exposure: 1.0, winDay: .5, winStyle: 1,
  },
  base: { style: 'modern', names: ['Schönefeld', 'Tegel'] }, landRim: 160,
  height(x, z) {
    const f = field('berlin');
    let h = f.h(x, z);
    const w = 1 - smooth(10000, 13500, Math.hypot(x + 2000, z - 3500)); // Berlin is flat: level the centre, keep the real hills (Teufelsberg) as gentle rises
    h = lerp(h, 30 + .12 * (h - 40) + .85 * Math.max(0, h - 95), w) + (fbm(x * .003, z * .003, 3) - .5) * lerp(5, 1.2, w);
    const lm = f.lake(x, z);
    if (lm > .25) return lerp(h, -5, smooth(.25, .55, lm));
    const [t, rw, sg] = f.riverT(x, z);
    if (!sg || t > 420) return h;
    if (sg[5] === 'Havel') return t < 0 ? -1.5 - 6 * smooth(0, rw * .3, -t) : lerp(Math.min(h, 1.2 + t * .03), h, smooth(3, 60, t));
    return lerp(BLV, h, smooth(145, 420, t)); // Spree and Landwehrkanal: a level corridor; the water is its own ribbon
  },
  color(x, z, h, s, c, res) {
    const f = field('berlin');
    if (h < 1.5) return c.copy(BL.mud);
    const [e, n] = berlinFrame().W2L(x, z), u = f.urban(x, z), [wd] = f.lineD(f.G.wall, x, z);
    const k = hash(Math.floor(x / 160 + z / 500), Math.floor(z / 120));
    if (fbm(x * .0009 + 2, z * .0009) > .55) c.copy(BL.pine);
    else if (!res) c.copy(k < .5 ? BL.field : BL.field2);
    else { // (sharp ground texture only: the 160 x 120 m checker above would show as paving) irregular plots, ~200 m, 4 tones
      const p = plotK(x + 3100, z - 1700, 200);
      c.copy(p < .35 ? BL.field : p < .65 ? BL.field2 : p < .83 ? BL.stub : BL.fieldG);
      if (res < 50 && u < .3) mix(c, c, BL.hedge, (1 - smooth(3, 12, _plotE * 100)) * .3 * (1 - smooth(.15, .3, u)));
    }
    if (u > .15) { // the edge fades from fields through parkland into the city; empty cells become gardens, not asphalt
      const park = fbm(x * .0013 + 9, z * .0013) > .68;
      mix(c, c, BL.park, smooth(.15, .35, u) * (park ? 1 : .45));
      if (u > .33) {
        const [ia, ib, xc, zc] = blkCell(x, z), [ec, nc] = berlinFrame().W2L(xc, zc);
        if (park) tmp.copy(BL.park);
        else if (blkKeep(ia, ib) < keepP(f.urban(xc, zc), xc, zc, ec, nc) && !(res && blVoid(ia, ib, xc, zc))) tmp.copy(k < .5 ? BL.street : BL.street2);
        else { const v = hash(ia * 2.31 + 1.7, ib * 1.73 + 3.3); tmp.copy(v < .45 ? BL.yard : v < .7 ? ((res > 15 ? hash(Math.floor(x / 48) + .3, Math.floor(z / 48) - .7) < .5 : (Math.floor(x / 20) + Math.floor(z / 20)) & 1) ? BL.allot : BL.allot2) : v < .9 ? BL.field : BL.street); }
        mix(c, c, tmp, smooth(.35, .6, u));
      }
    }
    if (inTiergarten(e, n)) c.copy(BL.tier);
    else if (inTHF(e, n)) c.copy(BL.thf);
    const [t, , sg] = f.riverT(x, z);
    if (sg && sg[5] !== 'Havel' && t < 30) mix(c, c, BL.quay, 1 - smooth(10, 30, t));
    if (wd < 90) mix(c, c, BL.strip, 1 - smooth(55, 90, wd)); // the death strip
    return c;
  },
  tree(x, z, h, s, r) {
    const f = field('berlin'), u = f.urban(x, z), [e, n] = berlinFrame().W2L(x, z);
    if (inTHF(e, n) || inTiergarten(e, n) || f.riverT(x, z)[0] < 25) return null;
    if (fbm(x * .0009 + 2, z * .0009) > .55 && u < .5 && r() < .9 && f.lineD(f.G.wall, x, z)[0] > 70) return { type: 'cone', s: 11 + r() * 6, c: r() < .5 ? 0x2e4a2a : 0x3a5a32 };
    if (u > .2 && fbm(x * .0013 + 9, z * .0013) > .68 && r() < .6) return { type: 'blob', s: 13 + r() * 6, c: r() < .5 ? 0x4a7434 : 0x5a8440 };
    return null;
  },
  treeCount: 7000, terrTex: true,
  release() { _blB = null; }, // (World: after the ground bake, and before any new World is built)
  build(W) {
    const B = berlinFrame(), f = B.f, P = f.P, E = B.E, NS = E + Math.PI / 2, r = rng(931), wall = f.G.wall, W2L = B.W2L, ce = B.c, se = B.s, PI = Math.PI;
    const off = (x0, z0, de, dn) => [x0 + de * ce - dn * se, z0 - de * se - dn * ce]; // de metres east, dn north of (x0, z0)
    const gmax = (x, z, sx, sz, rot) => { let g = W.height(x, z); const c = Math.cos(rot), s = Math.sin(rot); for (const [u, v] of [[.5, .5], [.5, -.5], [-.5, .5], [-.5, -.5]]) g = Math.max(g, W.height(x + u * sx * c + v * sz * s, z - u * sx * s + v * sz * c)); return g; };
    const plate = (x, z, sx, sz, rot, col, lift = .3) => { const g = gmax(x, z, sx, sz, rot); W.add('box', 'stone', x, g + lift - 2, z, sx, 4, sz, rot, col, false); return g; };
    const tree = (x, z, s, col, g = W.height(x, z)) => W.add('broad', 'tree', x, g + s * .55 - 2, z, s, s * 1.1, s, r() * 6.28, col, false);
    const pick = a => a[Math.floor(r() * a.length)];
    const mans = []; // mansard roofs, one instanced batch
    const FAC_W = [0xe6d8bc, 0xd8c8a8, 0xefe4cc, 0xc8b49a, 0xdcc4a4], FAC_E = [0xd8d0c0, 0xcac2b2, 0xe0d6c2, 0xbcb4a6];
    const roofCol = () => { const q = r(); return q < .5 ? pick([0x9c5a44, 0x8e5440, 0xa4644c, 0x946048]) : q < .93 ? pick([0x6e6c6a, 0x646260, 0x7a7774]) : 0x6a8a7c; };
    const TREES = [0x4a7434, 0x55803c, 0x426a30, 0x5c8442];
    const jc = new THREE.Color(), jit = col => { jc.set(col).multiplyScalar(.88 + r() * .24); return jc.getHex(); }; // about ±6% lightness (in sRGB) per wing

    // ---------- the Wall: a pale 80 m strip with the patrol road, the front wall facing west, the inner wall, lamps and towers ----------
    const gate = P.brandenburg, potz = P.potsdamer;
    for (let k = 0; k + 1 < wall.length; k++) {
      const [ax, az] = wall[k], [bx, bz] = wall[k + 1], L = Math.hypot(bx - ax, bz - az), rot = Math.atan2(bx - ax, bz - az), nx = -Math.cos(rot), nz = Math.sin(rot); // +n faces west
      for (let d = 0; d < L; d += 40) {
        const x = ax + (bx - ax) * (d + 20) / L, z = az + (bz - az) * (d + 20) / L;
        if (Math.abs(x) > 15500 || Math.abs(z) > 15500) continue;
        const g = W.height(x, z); if (g < 1.5 || f.lake(x, z) > .15) continue;
        const [t, , sg] = f.riverT(x, z); if (sg && t < 12) continue; // the river is the border here
        if (Math.hypot(x - gate[0], z - gate[1]) < 95 || Math.hypot(x - potz[0], z - potz[1]) < 230) continue; // the Gate stands in the strip; the 1989 opening at Potsdamer Platz
        const gt = Math.max(gmax(x, z, 100, 41, rot), g);
        W.add('box', 'stone', x, gt + .25 - 2, z, 100, 4, 41, rot, 0xf0e6cc, false);
        W.add('box', 'stone', x - nx * 12, gt + .4 - 2, z - nz * 12, 6, 4, 41, rot, 0x8a8a88, false);
        W.add('box', 'stone', x + nx * 39, gt + 1.8, z + nz * 39, 1.2, 3.6, 40.4, rot, 0xeeeae0);
        W.add('box', 'stone', x + nx * 39, gt + 3.7, z + nz * 39, 1.6, .5, 40.4, rot, 0xd8d4c8, false);
        W.add('box', 'stone', x - nx * 39, gt + 1.5, z - nz * 39, 1, 3, 40.4, rot, 0xd4d0c4, false);
        if (d % 80 < 40) W.add('cylLo', 'metal', x - nx * 22, gt + 6, z - nz * 22, .5, 12, .5, 0, 0x7a7a7a, false);
        if (d % 520 < 40) { const tx = x - nx * 16, tz = z - nz * 16; W.add('cyl', 'stone', tx, gt + 6, tz, 4.2, 12, 4.2, 0, 0xe0dcd0); W.add('box', 'glass', tx, gt + 13.5, tz, 6, 3.4, 6, rot, 0x3a4a5a, false); W.add('box', 'stone', tx, gt + 15.6, tz, 6.6, .8, 6.6, rot, 0xd8d4c8, false); }
      }
    }
    { const [x, z] = gate, g = W.height(x, z); // the curved wall in front of the Gate
      for (let a = -55; a <= 55; a += 10) { const t = a * PI / 180, [px, pz] = off(x, z, -78 * Math.cos(t), 78 * Math.sin(t)); W.add('box', 'stone', px, g + 1.8, pz, 1.2, 3.6, 14, E + t, 0xeeeae0); } }

    // ---------- Brandenburg Gate (65.5 x 26 x 11 m) with the Quadriga, Pariser Platz and Unter den Linden ----------
    const LE = W2L(...BLM.linden_end), lindenN = e => LE[1] * e / LE[0];
    { const [x, z] = gate, g = plate(x, z, 30, 150, E, 0x5e5a54), C = 0xfbf3df; // the pale Gate on dark paving
      plate(...off(x, z, 70, 0), 128, 124, E, 0x66625a);
      plate(...off(x, z, -55, 0), 70, 160, E, 0x5e5a54);
      W.add('box', 'stone', x, g + 1, z, 66, 2, 13, NS, C);
      for (const de of [-3.6, 3.6]) for (let k = 0; k < 6; k++) { const [px, pz] = off(x, z, de, (k - 2.5) * 11.6); W.add('cyl', 'stone', px, g + 9, pz, 2.6, 14, 2.6, 0, C); }
      W.add('box', 'stone', x, g + 18.25, z, 65.5, 4.5, 11, NS, C);
      W.add('box', 'stone', x, g + 18.25, z, 66.2, 1, 11.6, NS, 0xd8ccae, false);
      W.add('box', 'stone', x, g + 15.9, z, 66.4, .6, 11.8, NS, 0x9c9078, false); // shadow line under the attic
      W.add('box', 'stone', x, g + 22, z, 44, 3, 9.5, NS, C);
      W.add('box', 'stone', x, g + 24.2, z, 30, 1.4, 8, NS, C);
      for (const s of [-1, 1]) { const [px, pz] = off(x, z, 0, s * 38); W.add('box', 'stone', px, g + 7, pz, 10, 14, 20, NS, C); W.add('box', 'stone', px, g + 14.6, pz, 11, 1.2, 21, NS, 0xd8ccae, false); }
      const QC = 0x4f9a7c, QS = 1.6, Q0 = g + 24.9; // the Quadriga facing east, at 1.6x so it reads from afar: chariot, four horses, Victoria
      const qa = (shape, de, dn, y, sx, sy, sz) => { const [px, pz] = off(x, z, de * QS, dn * QS); W.add(shape, 'stone', px, Q0 + (y - 24.9) * QS, pz, sx * QS, sy * QS, sz * QS, shape === 'box' ? NS : 0, QC, false); };
      qa('box', -.8, 0, 27.4, 7, 5, 4);
      for (let k = 0; k < 4; k++) { qa('box', 2.6, (k - 1.5) * 1.75, 26.8, 1.2, 2.4, 4.2); qa('box', 4.6, (k - 1.5) * 1.75, 28.4, .9, 1.8, 1.2); }
      qa('box', -1.4, 0, 31.6, 1.4, 3.6, 1.4); qa('cylLo', -1.4, 0, 34, 2.6, .5, 2.6);
      // Pariser Platz frontages, then Unter den Linden east to the Schlossbrücke: lime trees on the centre walk
      for (const s of [-1, 1]) { const [px, pz] = off(x, z, 70, s * 72); W.add('box', 'building', px, g + 11 - 2, pz, 112, 26, 20, E, pick(FAC_W)); mans.push([px, g + 22, pz, 112, 5, 21, E, 0x6a6e74]); }
      const rotL = E + Math.atan2(LE[1], LE[0]);
      for (let e = 140; e < LE[0] - 30; e += 140) for (const s of [-1, 1]) {
        const [px, pz] = off(x, z, e + 60, lindenN(e + 60) + s * 41), hh = 20 + r() * 5, gg = W.height(px, pz);
        W.add('box', 'building', px, gg + hh / 2 - 2, pz, 122, hh + 4, 20, rotL, pick(FAC_W)); mans.push([px, gg + hh, pz, 122, 5.5, 21, rotL, roofCol()]);
      }
      for (let e = 136; e < LE[0] - 10; e += 15) for (const s of [-1, 1]) { const [px, pz] = off(x, z, e, lindenN(e) + s * 6.5); tree(px, pz, 8, pick(TREES)); }
      const [mx, mz] = off(x, z, (130 + LE[0]) / 2, lindenN((130 + LE[0]) / 2)); plate(mx, mz, LE[0] - 130, 20, rotL, 0xc8bca0, .2);
      // Straße des 17. Juni west through the Tiergarten to the Großer Stern and Ernst-Reuter-Platz
      const [sx, sz] = P.siegessaeule, [ex, ez] = BLM.ernstreuter;
      for (const [ax, az, bx, bz, w, col] of [[x, z, sx, sz, 50, 0x5e5c58], [sx, sz, ex, ez, 44, 0x7a7874]]) { const L = Math.hypot(bx - ax, bz - az); plate((ax + bx) / 2, (az + bz) / 2, w, L, Math.atan2(bx - ax, bz - az), col, .15); } // a dark line through the green that ends at the Gate
    }

    // ---------- Reichstag (137 x 97 m, 35 m) with its four corner towers, portico and the glass dome ----------
    { const [x, z] = P.reichstag, C = 0xd8ccae, g = plate(x, z, 150, 112, NS, 0xc8c0b0);
      plate(...off(x, z, -150, 0), 180, 230, E, 0x6c9a48, .2); // Platz der Republik
      for (const s of [-1, 1]) { const [px, pz] = off(x, z, s * 38.5, 0); W.add('box', 'building', px, g + 17.5 - 1, pz, 137, 37, 20, NS, C); }
      for (const s of [-1, 1]) { const [px, pz] = off(x, z, 0, s * 58.5); W.add('box', 'building', px, g + 17.5 - 1, pz, 57, 37, 20, E, C); }
      W.add('box', 'building', x, g + 17.5 - 1, z, 57, 37, 36, E, C); // the plenary hall between the two courtyards
      for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const [px, pz] = off(x, z, u * 41, v * 61); W.add('box', 'stone', px, g + 24 - 1, pz, 17, 50, 17, E, C); W.add('box', 'stone', px, g + 48, pz, 18.4, 2, 18.4, E, 0xc8bc9e, false); }
      for (let k = 0; k < 6; k++) { const [px, pz] = off(x, z, -55, (k - 2.5) * 6.4); W.add('cyl', 'stone', px, g + 12, pz, 2.4, 24, 2.4, 0, C); }
      { const [px, pz] = off(x, z, -54, 0); W.add('box', 'stone', px, g + 26, pz, 14, 4, 42, E, C); gable(W, px, g + 28, pz, 14, 42, 7, E, C); W.add('box', 'stone', px, g + 1.5, pz, 18, 3, 46, E, 0xc8bc9e); }
      W.add('sphere', 'glass', x, g + 35, z, 38, 47, 38, 0, 0xcfe4ee);
      W.add('cylLo', 'metal', x, g + 59, z, 7, 1.2, 7, 0, 0x4a5058, false);
      for (const [y, rr] of [[39.5, 19.1], [45, 17.7], [50.5, 14.8]]) { const t = new THREE.TorusGeometry(rr, .7, 4, 28); t.rotateX(PI / 2); t.translate(x, g + y, z); W.geo(t, 'metal', 0x3a4048); }
    }

    // ---------- Fernsehturm: tapered shaft, the steel sphere with its window band, the red and white antenna ----------
    { const [x, z] = P.tvtower, g = plate(x, z, 300, 300, E, 0x9e988c), C = 0xe8e6e0;
      W.geo(new THREE.CylinderGeometry(10, 16, 122, 28).translate(x, g + 59, z), 'stone', C);
      W.geo(new THREE.CylinderGeometry(6.8, 9.6, 134, 24).translate(x, g + 183, z), 'stone', C);
      W.collider({ type: 'cyl', x, y: g + 125, z, hx: 13, hy: 125, hz: 13 });
      { const sm = W.mats.metal.clone(); sm.color.set(0x8a96a6); sm.metalness = .35; sm.roughness = .35; sm.fog = false; // the sphere at 1.5x, darker steel and unfogged so it reads as a ball against the pale city
        const sp = new THREE.Mesh(new THREE.SphereGeometry(24, 32, 20), sm); sp.position.set(x, g + 216, z); W.scene.add(sp);
        W.collider({ type: 'cyl', x, y: g + 216, z, hx: 24, hy: 24, hz: 24 }); }
      W.add('cyl', 'glass', x, g + 216, z, 49.4, 7, 49.4, 0, 0x1e2630, false);
      W.add('cyl', 'stone', x, g + 220.6, z, 48.6, 1.2, 48.6, 0, 0xc0c4cc, false);
      W.add('cylLo', 'stone', x, g + 241, z, 10.6, 18, 10.6, 0, C, false);
      for (let k = 0; k < 8; k++) { const rr = (3.4 - k * .3) * 1.5; W.add('cylLo', 'stone', x, g + 250 + k * 14.75 + 7.375, z, rr * 2, 14.8, rr * 2, 0, k % 2 ? 0xf4f4f2 : 0xd8382a, false); }
      W.add('sphere', 'blink', x, g + 369, z, 9, 9, 9, 0, 0xffffff, false);
      W.add('sphere', 'blink', x, g + 300, z, 6, 6, 6, 0, 0xff3020, false);
      for (let k = 0; k < 6; k++) { const a = E + k * PI / 3, px = x + Math.sin(a) * 40, pz = z + Math.cos(a) * 40; W.add('pyr', 'stone', px, g + 7, pz, 44, 14, 26, a, 0xeae6de); }
      W.add('cyl', 'stone', x, g + 1.2, z, 120, 2.4, 120, 0, 0xd8d2c4, false);
      // Marx-Engels-Forum and the Neptune fountain lawns toward the Spree, the Rotes Rathaus beside
      plate(...BLM.marxengels, 200, 150, E, 0x6c9a48, .25);
      for (let k = 0; k < 40; k++) { const [px, pz] = off(...BLM.marxengels, (r() - .5) * 180, (r() - .5) * 130); tree(px, pz, 10 + r() * 4, pick(TREES)); }
    }
    { const [x, z] = BLM.rathaus, g = plate(x, z, 110, 100, E, 0xc8c0b0), C = 0xa04a38; // Rotes Rathaus: red brick round two courtyards, the 74 m tower
      for (const s of [-1, 1]) { const [px, pz] = off(x, z, 0, s * 35); W.add('box', 'building', px, g + 13.5 - 1, pz, 99, 29, 18, E, C); mans.push([px, g + 27, pz, 99, 5, 19, E, 0x5e6268]); }
      for (const s of [-1, 0, 1]) { const [px, pz] = off(x, z, s * 40.5, 0); W.add('box', 'building', px, g + 13.5 - 1, pz, 18, 29, 52, E, C); mans.push([px, g + 27, pz, 52, 5, 19, NS, 0x5e6268]); }
      const [tx, tz] = off(x, z, 0, 40); W.add('box', 'building', tx, g + 32, tz, 16, 64, 16, E, C); W.add('box', 'stone', tx, g + 65, tz, 18, 3, 18, E, 0x8a3a2c);
      W.add('box', 'stone', tx, g + 69, tz, 11, 6, 11, E, C); W.add('pyr', 'stone', tx, g + 74, tz, 9, 5, 9, E, 0x4a7a6a, false);
    }
    { const [x, z] = BLM.parkinn, g = W.height(x, z); // Alexanderplatz: Park Inn slab, Haus des Lehrers with its blue frieze, the World Clock
      plate(...P.alex, 230, 200, E, 0xd0c8b8);
      W.add('box', 'building', x, g + 62.5 - 1, z, 44, 127, 18, NS, 0xd8d8d4); W.add('box', 'stone', x, g + 127, z, 30, 4, 12, NS, 0xb0b0ac, false); W.add('cylLo', 'metal', x, g + 140, z, 1.2, 22, 1.2, 0, 0xd8382a, false);
      const [hx, hz] = off(...P.alex, 150, -110), gh = W.height(hx, hz); W.add('box', 'building', hx, gh + 25, hz, 46, 54, 22, E, 0xd4d4cc); W.add('box', 'stone', hx, gh + 12, hz, 46.6, 7, 22.6, E, 0x3a6aa8, false);
      const [wx, wz] = off(...P.alex, -40, 30); W.add('cylLo', 'metal', wx, W.height(wx, wz) + 5, wz, 1.2, 10, 1.2, 0, 0x8a8a8a, false); W.add('cylLo', 'stone', wx, W.height(wx, wz) + 11, wz, 10, 2.4, 10, 0, 0xd8b060, false);
    }

    // ---------- Museum Island: Berliner Dom (green dome 98 m), the Lustgarten and the Altes Museum ----------
    { const [x, z] = P.dom, C = 0xb4a890, CU = 0x4a8a78, g = plate(x, z, 125, 85, NS, 0xc8c0b0);
      W.add('box', 'stone', x, g + 16 - 1, z, 114, 34, 73, NS, C);
      W.add('box', 'stone', x, g + 33, z, 70, 4, 50, NS, 0xa89c84, false);
      { const [px, pz] = off(x, z, -38, 0); W.add('box', 'stone', px, g + 18, pz, 8, 38, 44, E, C); gable(W, px, g + 37, pz, 8, 44, 7, E, C); }
      W.add('cyl', 'stone', x, g + 45, z, 40, 26, 40, 0, C);
      W.add('cylLo', 'stone', x, g + 58.5, z, 42, 2, 42, 0, 0xa89c84, false);
      W.add('sphere', 'stone', x, g + 58, z, 38, 46, 38, 0, CU);
      W.add('cylLo', 'stone', x, g + 84, z, 7, 10, 7, 0, CU, false); W.add('sphere', 'stone', x, g + 89.5, z, 7, 6, 7, 0, CU, false); W.add('cone', 'gold', x, g + 95, z, 2, 6, 2, 0, 0xffffff, false);
      for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const [px, pz] = off(x, z, u * 30, v * 50); W.add('box', 'stone', px, g + 27, pz, 13, 58, 13, E, C); W.add('cylLo', 'stone', px, g + 58, pz, 11, 4, 11, 0, C, false); W.add('sphere', 'stone', px, g + 62, pz, 11, 13, 11, 0, CU, false); W.add('cone', 'gold', px, g + 70, pz, 1.2, 3.5, 1.2, 0, 0xffffff, false); }
      plate(...BLM.lustgarten, 130, 110, E, 0x6c9a48, .25);
      const [ax, az] = BLM.altes, ga = W.height(ax, az); W.add('box', 'building', ax, ga + 10, az, 87, 24, 52, E, 0xe2d6bc); mans.push([ax, ga + 22, az, 87, 4, 52, E, 0x8a8a84]);
      W.add('box', 'stone', ax, ga + 26, az, 26, 8, 26, E, 0xd8ccb2);
      for (let k = 0; k < 18; k++) { const [px, pz] = off(ax, az, (k - 8.5) * 4.6, -28); W.add('cyl', 'stone', px, ga + 10, pz, 1.6, 20, 1.6, 0, 0xeee4cc, false); }
    }

    // ---------- Gendarmenmarkt: the two domed churches and the concert hall ----------
    { const [x, z] = BLM.gendarmenmarkt, g = plate(x, z, 190, 110, E, 0xd0c8b8);
      for (const s of [-1, 1]) { const [px, pz] = off(x, z, 0, s * 42); W.add('box', 'stone', px, g + 14, pz, 30, 30, 30, E, 0xd8ccb0); W.add('cyl', 'stone', px, g + 38, pz, 18, 20, 18, 0, 0xd8ccb0); W.add('sphere', 'stone', px, g + 50, pz, 17, 22, 17, 0, 0x5a8a78); W.add('cone', 'gold', px, g + 64, pz, 1.5, 6, 1.5, 0, 0xffffff, false); }
      W.add('box', 'building', x, g + 13, z, 34, 28, 60, NS, 0xe8dcc4); gable(W, x, g + 26, z, 36, 62, 8, NS, 0xd8ccb0);
    }

    // ---------- Potsdamer Platz: the DB tower, the brick Kollhoff tower and the Sony Center tent ----------
    { const [x, z] = BLM.dbtower, g = W.height(x, z); plate(...P.potsdamer, 220, 160, E, 0xccc4b4);
      W.add('cyl', 'glass', x, g + 50.5, z, 44, 103, 30, NS, 0x5a7a9a); { const [px, pz] = off(x, z, 10, 0); W.add('box', 'glass', px, g + 26, pz, 30, 54, 30, E, 0x6a88a4); }
      const [kx, kz] = BLM.kollhoff, gk = W.height(kx, kz); W.add('box', 'building', kx, gk + 40, kz, 38, 84, 30, E, 0x7a3a2a); W.add('box', 'building', kx, gk + 89, kz, 30, 14, 24, E, 0x7a3a2a); W.add('box', 'building', kx, gk + 99.5, kz, 22, 7, 18, E, 0x6e3424); W.add('box', 'stone', kx, gk + 103.5, kz, 23, 1, 19, E, 0x4a2a22, false);
      const [sx, sz] = BLM.sony, gs = W.height(sx, sz);
      for (let k = 0; k < 16; k++) { const a = k / 16 * PI * 2, [px, pz] = off(sx, sz, Math.cos(a) * 54, Math.sin(a) * 44); W.add('box', 'glass', px, gs + 13, pz, 24, 28, 14, E + Math.atan2(Math.sin(a) * 54, Math.cos(a) * 44) + PI / 2, 0x7a94ac); }
      W.add('cone', 'glass', sx, gs + 38, sz, 104, 22, 104, 0, 0xdce8f0, false); W.add('cylLo', 'metal', sx, gs + 48, sz, 2, 8, 2, 0, 0x8a8a8a, false);
      const [bx, bz] = off(sx, sz, 30, 70), gb = W.height(bx, bz); W.add('box', 'glass', bx, gb + 34, bz, 34, 70, 30, E, 0x6a88a0); // Beisheim towers
      const [lx, lz] = off(x, z, 160, -10), gl = W.height(lx, lz); for (const s of [-1, 1]) { const [px, pz] = off(lx, lz, 0, s * 70); W.add('box', 'building', px, gl + 14, pz, 80, 32, 40, E, 0xd8d0c0); } // Leipziger Platz
    }
    // Checkpoint Charlie: the guard hut on Friedrichstraße, its sandbags and the sign
    { const [x, z] = P.checkpoint, g = plate(x, z, 30, 70, E, 0xa8a8a2, .2);
      W.add('box', 'building', x, g + 1.6, z, 4.2, 3.2, 3.2, E, 0xf0f0ea, false); W.add('box', 'stone', x, g + 3.4, z, 5, .4, 4, E, 0xd8d8d0, false);
      for (const s of [-1, 1]) { const [px, pz] = off(x, z, s * 3.2, 0); W.add('box', 'stone', px, g + .6, pz, 1.2, 1.2, 5, E, 0xb8a880, false); }
      const [px, pz] = off(x, z, 0, -14); W.add('cylLo', 'metal', px, g + 4, pz, .4, 8, .4, 0, 0x8a8a8a, false); W.add('box', 'emis', px, g + 9, pz, 7, 4, .3, E, 0xf4f4f0, false);
    }

    // ---------- Gedächtniskirche: the broken spire, the blue octagons; the Europa-Center and the Zoo towers ----------
    { const [x, z] = BLM.gedaechtnis, g = plate(x, z, 170, 120, E, 0xd0c8b8), D = 0x4a4440;
      W.add('box', 'stone', x, g + 29, z, 18, 60, 18, E, D);
      for (const [de, dn, sx, sz, h] of [[-5, 0, 8, 18, 11], [6, -5, 6, 8, 7], [6, 6, 6, 6, 4]]) { const [px, pz] = off(x, z, de, dn); W.add('box', 'stone', px, g + 59 + h / 2, pz, sx, h, sz, E, D); }
      { const [px, pz] = off(x, z, 22, 0); W.add('box', 'stone', px, g + 14, pz, 30, 28, 22, E, 0x5a524c); }
      { const [px, pz] = off(x, z, -38, 0); W.add('cylLo', 'glass', px, g + 10, pz, 35, 20, 35, PI / 8, 0x2a4a8a); W.add('cylLo', 'stone', px, g + 20.4, pz, 35.6, .8, 35.6, PI / 8, 0x8a8a86, false); }
      { const [px, pz] = off(x, z, 50, 2); W.add('cylLo', 'glass', px, g + 26.5, pz, 13, 53, 13, PI / 8, 0x2a4a8a); }
      const [ex, ez] = BLM.europa, ge = W.height(ex, ez); W.add('box', 'building', ex, ge + 42, ez, 32, 86, 26, E, 0xc8ccd0); W.add('box', 'building', ex, ge + 8, ez, 90, 18, 70, E, 0xd0ccc4);
      W.add('cyl', 'metal', ex, ge + 92, ez, 10, 1, 10, 0, 0xe0e0e0, false);
      for (const k of ['zoofenster', 'upperwest']) { const [tx, tz] = BLM[k], gt = W.height(tx, tz); W.add('box', 'glass', tx, gt + 59, tz, 30, 118, 26, E + (k === 'zoofenster' ? .3 : -.2), k === 'zoofenster' ? 0x5a6a7a : 0x8aa0b4); }
    }

    // ---------- Siegessäule on the Großer Stern: red granite base, columned hall, gilded drums, Victoria ----------
    { const [x, z] = P.siegessaeule, g = W.height(x, z);
      W.add('cyl', 'stone', x, g - 1.6, z, 230, 4, 230, 0, 0x9a9a94, false);
      W.add('cyl', 'stone', x, g - 1.4, z, 120, 4, 120, 0, 0x6c9a48, false);
      W.add('box', 'stone', x, g + 4, z, 24, 8, 24, E, 0x8a3a30);
      W.add('cyl', 'stone', x, g + 11.5, z, 17, 7, 17, 0, 0xd8ccb0);
      W.add('cyl', 'stone', x, g + 15.5, z, 18.5, 1.2, 18.5, 0, 0xc8bc9e, false);
      W.add('cyl', 'stone', x, g + 38, z, 7.6, 46, 7.6, 0, 0xd4c8aa);
      for (const y of [24, 34, 44]) W.add('cyl', 'gold', x, g + y, z, 8.4, 3, 8.4, 0, 0xffffff, false);
      W.add('cyl', 'stone', x, g + 61.5, z, 9, 1.5, 9, 0, 0xc8bc9e, false);
      W.add('cone', 'gold', x, g + 64, z, 3.4, 6, 3.4, 0, 0xffffff, false); W.add('sphere', 'gold', x, g + 67.5, z, 2.2, 2.6, 2.2, 0, 0xffffff, false);
      W.add('box', 'gold', x, g + 65.5, z, 7, 1.2, .6, E, 0xffffff, false); // the wings
      W.collider({ type: 'cyl', x, y: g + 33, z, hx: 5, hy: 34, hz: 5 });
    }
    // the Tiergarten: dense woods west of the Gate, kept off the avenue, the Stern and the Reichstag lawn
    { const [gx, gz] = gate, [sx, sz] = P.siegessaeule, [ex, ez] = BLM.ernstreuter;
      for (let e = -2530; e < -60; e += 22) for (let n = -590; n < 300; n += 22) {
        const ee = e + (r() - .5) * 16, nn = n + (r() - .5) * 16; if (!inTiergarten(ee, nn)) continue;
        const [x, z] = B.L2W(ee, nn); if (f.riverT(x, z)[0] < 30 || Math.hypot(x - sx, z - sz) < 130) continue;
        if (segDist(x, z, gx, gz, sx, sz) < 40 || segDist(x, z, sx, sz, ex, ez) < 34 || Math.hypot(x - P.flak_zoo[0], z - P.flak_zoo[1]) < 70 || r() < .06) continue;
        tree(x, z, 11 + r() * 7, pick(TREES));
      }
    }

    // ---------- Karl-Marx-Allee: 89 m wide, tiled wedding-cake blocks, Strausberger Platz and the Frankfurter Tor towers ----------
    const [S0x, S0z] = BLM.strausberger, [F0x, F0z] = BLM.frankfurtertor, KA = [S0x + (S0x - F0x) * .45, S0z + (S0z - F0z) * .45], KB = [F0x + (F0x - S0x) * .08, F0z + (F0z - S0z) * .08];
    { const dx = KB[0] - KA[0], dz = KB[1] - KA[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, rot = Math.atan2(-uz, ux), nx = -uz, nz = ux;
      const sL = Math.hypot(S0x - KA[0], S0z - KA[1]), fL = Math.hypot(F0x - KA[0], F0z - KA[1]);
      for (let d = 30; d < L - 60; d += 340) for (const s of [-1, 1]) {
        if (Math.abs(d + 150 - sL) < 230 || Math.abs(d + 150 - fL) < 220) continue;
        const cx = KA[0] + ux * (d + 150) + nx * s * 55, cz = KA[1] + uz * (d + 150) + nz * s * 55, g = W.height(cx, cz), hh = 30 + r() * 8;
        W.add('box', 'building', cx, g + hh / 2 - 2, cz, 300, hh + 4, 20, rot, 0xeae2ce);
        W.add('box', 'building', cx, g + hh + 3.5, cz, 120, 7, 17, rot, 0xe4dcc8, false);
        W.add('box', 'building', cx, g + hh + 9, cz, 34, 6, 14, rot, 0xe4dcc8, false);
        W.add('box', 'stone', cx, g + 3, cz, 301, 6, 20.6, rot, 0xc8b89a, false);
      }
      for (let d = 0; d < L; d += 300) { const l = Math.min(300, L - d), m = d + l / 2; if (Math.abs(m - sL) > 150) plate(KA[0] + ux * m, KA[1] + uz * m, 89, l + 2, Math.atan2(ux, uz), 0xd8d2c4, .2); } // pale paving
      for (let d = 0; d < L; d += 24) for (const s of [-1, 1]) { if (Math.abs(d - sL) < 110) continue; tree(KA[0] + ux * d + nx * s * 36, KA[1] + uz * d + nz * s * 36, 9, 0x3e6a2e); }
      { const g = W.height(S0x, S0z); W.add('cyl', 'stone', S0x, g - 1.5, S0z, 200, 4, 200, 0, 0xd0c8b8, false); W.add('cyl', 'stone', S0x, g - 1.3, S0z, 70, 4, 70, 0, 0x6c9a48, false); W.add('cyl', 'stone', S0x, g + .8, S0z, 20, 1.6, 20, 0, 0x8ab4c8, false);
        for (const s of [-1, 1]) { const tx = S0x - ux * 90 + nx * s * 75, tz = S0z - uz * 90 + nz * s * 75; W.add('box', 'building', tx, g + 26, tz, 30, 56, 30, rot, 0xeae2ce); W.add('box', 'building', tx, g + 57, tz, 18, 6, 18, rot, 0xe4dcc8); W.add('cone', 'stone', tx, g + 64, tz, 6, 8, 6, 0, 0xd8d0bc, false); } }
      { const g = W.height(F0x, F0z); for (const s of [-1, 1]) { const tx = F0x + nx * s * 60, tz = F0z + nz * s * 60; W.add('box', 'building', tx, g + 16, tz, 120, 36, 22, rot, 0xeae2ce); W.add('cyl', 'stone', tx, g + 30, tz, 26, 52, 26, 0, 0xeae2ce); W.add('cylLo', 'stone', tx, g + 50, tz, 21, 6, 21, 0, 0xe4dcc8); W.add('sphere', 'stone', tx, g + 53.5, tz, 21, 18, 21, 0, 0x4f8a6e); W.add('cone', 'stone', tx, g + 63, tz, 2, 5, 2, 0, 0x4f8a6e, false); } }
    }

    // ---------- Flak towers: the great concrete gun towers with a turret at each corner ----------
    for (const k of ['flak_zoo', 'flak_humboldt', 'flak_fhain']) {
      const [x, z] = P[k], g = W.height(x, z);
      W.add('box', 'stone', x, g + 20, z, 70, 40, 70, E, 0x9a9890);
      for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const tx = x + Math.cos(E) * u * 30 + Math.sin(E) * v * 30, tz = z - Math.sin(E) * u * 30 + Math.cos(E) * v * 30; W.add('cyl', 'stone', tx, g + 44, tz, 16, 8, 16, 0, 0x8a8880); W.add('cylLo', 'metal', tx, g + 50, tz + 4, 1.4, 4, 9, 0, 0x3a3a3a, false); }
    }
    // ---------- Tempelhof: the quarter-mile arc of the terminal, its apron, and the open field with two pale runways ----------
    { const [cx, cz] = P.thf_field, [tx, tz] = P.tempelhof, R = Math.hypot(tx - cx, tz - cz) * 1.05, a0 = Math.atan2(tx - cx, tz - cz);
      for (let k = -9; k <= 9; k++) { const a = a0 + k * .055, x = cx + Math.sin(a) * R, z = cz + Math.cos(a) * R, g = W.height(x, z); W.add('box', 'building', x, g + 12, z, R * .056, 24, 50, a + PI / 2, 0xd8ccb4); W.add('box', 'stone', cx + Math.sin(a) * (R - 90), g + 9, cz + Math.cos(a) * (R - 90), R * .058, 2, 70, a + PI / 2, 0xb8b0a0, false); }
      for (let k = -9; k <= 9; k++) { const a = a0 + k * .055; plate(cx + Math.sin(a) * (R - 170), cz + Math.cos(a) * (R - 170), R * .06, 150, a + PI / 2, 0xbcb8ae, .15); }
      { const [x, z] = P.tempelhof, g = W.height(x, z); W.add('box', 'building', x, g + 20, z, 80, 40, 60, a0 + PI / 2, 0xd8ccb4); }
      for (const s of [-1, 1]) { const [x, z] = off(cx, cz, -80, s * 170 - 40); plate(x, z, 1850, 42, E + .05, 0xc8c4b8, .15); }
    }
    // ---------- Teufelsberg listening station, the Funkturm, the Olympic stadium, the Treptowers ----------
    { const [x, z] = P.teufelsberg, g = W.height(x, z); W.add('box', 'building', x, g + 12, z, 60, 24, 30, E, 0xd8d8d4); for (const [u, h] of [[0, 52], [-28, 34], [28, 34]]) W.add('sphere', 'stone', x + Math.cos(E) * u, g + h, z - Math.sin(E) * u, 24, 24, 24, 0, 0xf4f4f0); W.add('cyl', 'stone', x, g + 36, z, 10, 24, 10, 0, 0xd8d8d4); }
    { const [x, z] = P.funkturm, g = W.height(x, z); W.add('pyr', 'metal', x, g + 60, z, 20, 120, 20, E, 0x9a7a5a); W.add('box', 'glass', x, g + 55, z, 12, 5, 12, E, 0x4a5a6a, false); W.add('cylLo', 'metal', x, g + 135, z, 2, 30, 2, 0, 0x9a7a5a); W.add('sphere', 'blink', x, g + 150, z, 3, 3, 3, 0, 0xffffff, false); }
    { const [x, z] = P.olympia, g = W.height(x, z); for (let k = 0; k < 20; k++) { const a = k / 20 * PI * 2; W.add('box', 'stone', x + Math.cos(a) * 140, g + 8, z + Math.sin(a) * 100, 46, 16, 10, -a + PI / 2, 0xd8d0b8, false); } W.add('cyl', 'stone', x, g - 1.4, z, 250, 4, 180, 0, 0x6c9a48, false); }
    { const [x, z] = BLM.treptowers, g = W.height(x, z); W.add('box', 'glass', x, g + 62, z, 30, 125, 30, E, 0x7a8ea4); { const [px, pz] = off(x, z, 60, 0); W.add('box', 'building', px, g + 18, pz, 90, 36, 20, E, 0xd8d4cc); } }
    { const [x, z] = BLM.kanzleramt, g = plate(x, z, 120, 300, E, 0xd0c8b8); W.add('box', 'building', x, g + 18, z, 60, 36, 60, E, 0xf0eee8); for (const s of [-1, 1]) { const [px, pz] = off(x, z, 0, s * 100); W.add('box', 'building', px, g + 9, pz, 50, 18, 140, E, 0xeceae4); } }
    { const [x, z] = BLM.hbf, g = W.height(x, z); W.add('box', 'glass', x, g + 9, z, 320, 18, 46, E, 0x8aa4b8); for (const s of [-1, 1]) { const [px, pz] = off(x, z, 0, s * 40); W.add('box', 'glass', px, g + 24, pz, 50, 46, 22, E, 0x7a94a8); } }

    // ---------- the Spree and the Landwehrkanal: water ribbons with quays, embankments, bridges and barges ----------
    const wmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: 0, envMapIntensity: .6, normalMap: rippleNormals(), normalScale: new THREE.Vector2(.22, .22) });
    W.animate((dt, t) => wmat.normalMap.offset.set(t * .006, -t * .025));
    const spree = f.G.rivers.find(v => v.name === 'Spree'), kanal = f.G.rivers.find(v => v.name === 'Landwehrkanal');
    berlinRiver(W, f, spree, BLV + .7, wmat);
    if (kanal) berlinRiver(W, f, kanal, BLV + .45, wmat);
    const ob = P.oberbaum;
    const bridgeB = (x, z, wd, col) => {
      const [, w, s] = f.riverT(x, z); if (!s) return;
      const dx = s[2] - s[0], dz = s[3] - s[1], l = Math.hypot(dx, dz) || 1, t = clamp01(((x - s[0]) * dx + (z - s[1]) * dz) / (l * l)), cx = s[0] + dx * t, cz = s[1] + dz * t, ax = -dz / l, az = dx / l, rot = Math.atan2(ax, az), L = w + 30;
      W.add('box', 'stone', cx, BLV + 6, cz, wd, 2.4, L, rot, col);
      W.add('box', 'stone', cx, BLV + 7.6, cz, wd + .6, .8, L, rot, 0x9a9a94, false);
      for (const k of [-1, 1]) { W.add('box', 'stone', cx + ax * k * (L / 2 + 8), BLV + 3, cz + az * k * (L / 2 + 8), wd, 6.8, 18, rot, col, false); W.add('box', 'stone', cx + ax * k * w * .25, BLV + 2, cz + az * k * w * .25, wd + 2, 8, 5, rot, col, false); }
    };
    f.segs.filter(s => s[5] === 'Spree' && f.urban(s[0], s[1]) > .4 && Math.hypot(s[0] - ob[0], s[1] - ob[1]) > 400).forEach((s, i) => { if (i % 3 === 0) bridgeB(s[0], s[1], 22, 0xa8a49a); });
    if (kanal) f.segs.filter(s => s[5] === 'Landwehrkanal').forEach((s, i) => { if (i % 2 === 0) bridgeB(s[0], s[1], 16, 0xa8a49a); });
    // the Oberbaumbrücke: red brick, seven arches, the U-Bahn arcade on top and the twin crenellated towers
    { const [, w, s] = f.riverT(ob[0], ob[1]);
      if (s) {
        const dx = s[2] - s[0], dz = s[3] - s[1], l = Math.hypot(dx, dz) || 1, t = clamp01(((ob[0] - s[0]) * dx + (ob[1] - s[1]) * dz) / (l * l)), cx = s[0] + dx * t, cz = s[1] + dz * t, ax = -dz / l, az = dx / l, fx = dx / l, fz = dz / l;
        const L = w + 70, rotX = Math.atan2(-az, ax), C = 0xa04a38, y0 = BLV - 1;
        const arcade = (len, hgt, n, rad, spring) => { const sh = new THREE.Shape(); sh.moveTo(-len / 2, 0); for (let k = 0; k < n; k++) { const c = -len / 2 + (k + .5) * len / n; sh.lineTo(c - rad, 0); sh.lineTo(c - rad, spring); sh.absarc(c, spring, rad, PI, 0, true); sh.lineTo(c + rad, 0); } sh.lineTo(len / 2, 0); sh.lineTo(len / 2, hgt); sh.lineTo(-len / 2, hgt); sh.lineTo(-len / 2, 0); return sh; };
        const g1 = new THREE.ExtrudeGeometry(arcade(L, 10.5, 7, L / 7 * .36, 2.6), { depth: 26, bevelEnabled: false }); g1.translate(0, 0, -13); g1.rotateY(rotX); g1.translate(cx, y0, cz); W.geo(g1, 'stone', C);
        const g2 = new THREE.ExtrudeGeometry(arcade(L - 20, 6.5, 24, (L - 20) / 24 * .34, 2.4), { depth: 8, bevelEnabled: false }); g2.translate(0, 0, -4); g2.rotateY(rotX); g2.translate(cx + fx * 8, y0 + 10.5, cz + fz * 8); W.geo(g2, 'stone', C);
        W.add('box', 'stone', cx + fx * 8, y0 + 17.4, cz + fz * 8, 9, 1, L - 20, Math.atan2(ax, az), 0x8a3a2c, false);
        W.add('box', 'stone', cx - fx * 4, y0 + 10.9, cz - fz * 4, 17, .8, L, Math.atan2(ax, az), 0x8a8a86, false);
        W.collider({ type: 'box', x: cx, y: y0 + 9, z: cz, hx: 13, hy: 9, hz: L / 2, rot: Math.atan2(ax, az) });
        for (const k of [-1, 1]) {
          const tx = cx + ax * k * 11 + fx * 8, tz = cz + az * k * 11 + fz * 8;
          W.add('box', 'stone', tx, y0 + 17, tz, 8, 34, 8, rotX, C);
          for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) W.add('box', 'stone', tx + (u * ax + v * fx) * 3.6, y0 + 35, tz + (u * az + v * fz) * 3.6, 1.8, 2.4, 1.8, rotX, C, false);
          W.add('pyr', 'stone', tx, y0 + 40, tz, 6.4, 11, 6.4, rotX, 0x4a8a78, false);
        }
        // the East Side Gallery: 1.3 km of painted Wall along the Friedrichshain bank, upstream of the bridge
        const pts = spree.pts; let k0 = 0, best = 1e9;
        pts.forEach((p, k) => { const d = Math.hypot(p[0] - ob[0], p[1] - ob[1]); if (d < best) { best = d; k0 = k; } });
        const PAL = [0xe8463a, 0xf2c230, 0x3a8ad8, 0x4ab86a, 0xe87ab8, 0xf4f0e6];
        let run = 0, colr = PAL[0];
        for (let k = k0, walked = 0; k + 1 < pts.length && walked < 1140; k++) {
          const [px, pz, pw] = pts[k], [qx, qz] = pts[k + 1], sl = Math.hypot(qx - px, qz - pz), ux = (qx - px) / sl, uz = (qz - pz) / sl;
          let nx = -uz, nz = ux; if (W2L(px + nx * 50, pz + nz * 50)[1] < W2L(px - nx * 50, pz - nz * 50)[1]) { nx = -nx; nz = -nz; }
          for (let d = 0; d < sl && walked < 1140; d += 6, walked += 6) {
            const x = px + ux * d + nx * (pw / 2 + 16), z = pz + uz * d + nz * (pw / 2 + 16), g = W.height(x, z);
            if (run-- <= 0) { colr = pick(PAL); run = 1 + Math.floor(r() * 4); }
            W.add('box', 'stone', x, g + 1.8, z, .6, 3.6, 6.1, Math.atan2(ux, uz), colr, false);
          }
        }
      }
    }
    riverBoats(W, spree, 10, 36, 'barge', BLV + .5);
    riverBoats(W, f.G.rivers.find(v => v.name === 'Havel') ?? f.G.rivers[1], 8, 37, 'barge');
    // the Spree and the canal on the map
    if (W.mapPix) { const M = W.mapPix; for (let j = 0; j < M.n; j++) for (let i = 0; i < M.n; i++) { const x = -M.ext + i * M.gs, z = -M.ext + j * M.gs, [t, , s] = f.riverT(x, z); if (s && s[5] !== 'Havel' && t < 10) { const o = (j * M.n + i) * 4; M.px[o] = 58; M.px[o + 1] = 106; M.px[o + 2] = 128; } } }

    // ---------- the city fabric ----------
    const clear = [[...gate, 150], [...P.reichstag, 190], [...P.tvtower, 250], [...P.alex, 170], [...BLM.parkinn, 60], [...P.dom, 150], [...BLM.lustgarten, 110], [...BLM.altes, 90], [...BLM.rathaus, 120], [...BLM.marxengels, 140],
      [...BLM.gendarmenmarkt, 140], [...P.potsdamer, 230], [...BLM.sony, 120], [...BLM.dbtower, 60], [...BLM.kollhoff, 60], [...BLM.gedaechtnis, 120], [...BLM.europa, 70], [...BLM.zoofenster, 50], [...BLM.upperwest, 50],
      [...P.checkpoint, 50], [...ob, 130], [...P.flak_zoo, 80], [...P.flak_humboldt, 80], [...P.flak_fhain, 80], [...P.teufelsberg, 170], [...P.funkturm, 110], [...P.olympia, 260], [...BLM.strausberger, 170],
      [...BLM.frankfurtertor, 120], [...BLM.kanzleramt, 170], [...BLM.hbf, 190], [...BLM.treptowers, 90], [...P.siegessaeule, 150], [...P.tempelhof, 120]];
    const [gX, gZ] = gate, LEW = BLM.linden_end;
    const aves = [[gX, gZ, LEW[0], LEW[1], 108], [...KA, ...KB, 125], [...BLM.kudamm_e, ...BLM.kudamm_w, 75], [gX, gZ, ...BLM.ernstreuter, 80]];
    _blB = { W, clear, aves, m: new Map() }; // (for blVoid)
    const blk = 112, q = blk - 18, d = 15;
    let nb = 0, nAlt = 0, nPl = 0, nVil = 0;
    const cand = []; // every buildable cell first, then thinned evenly so the cap never cuts off one side of the city
    for (let a = -15400; a <= 15400; a += blk) for (let b = -15400; b <= 15400; b += blk) {
      const x = a * ce + b * se, z = -a * se + b * ce;
      if (Math.abs(x) > 15000 || Math.abs(z) > 15000) continue;
      const u = f.urban(x, z); if (u < .12) continue;
      const g = W.height(x, z); if (g < 3 || W.slopeAt(x, z) > .15) continue;
      if (f.riverT(x, z)[0] < 64 || f.lake(x, z) > .12) continue;
      const [wd, side] = f.lineD(wall, x, z); if (wd < 100) continue;
      const [e, n] = W2L(x, z); if (inTiergarten(e, n) || inTHF(e, n)) continue;
      if (clear.some(([cx, cz, cr]) => (x - cx) ** 2 + (z - cz) ** 2 < (cr + 52) ** 2) || aves.some(([ax, az, bx, bz, hw]) => segDist(x, z, ax, az, bx, bz) < hw)) continue;
      if (W.pads.length && W.onPad(x, z, 90)) continue;
      cand.push([a, b, x, z, u, g, side, e, n]);
    }
    let nFill = 0;
    for (const [a, b, x, z, u, g, side, e, n] of cand) {
      const ia = Math.round((a + BLK0) / BLK), ib = Math.round((b + BLK0) / BLK);
      if (blkKeep(ia, ib) >= keepP(u, x, z, e, n)) { // an empty cell (gardens in color()): now and then a terrace row or a clump of trees
        const fv = blkFill(ia, ib); if (fv >= .5) continue;
        nFill++;
        if (u >= .4) {
          const rot = fv < .25 ? E : NS, ox = (r() - .5) * 30, oz = (r() - .5) * 30, hx = x + ox, hz = z + oz, gh = gmax(hx, hz, 80, 12, rot);
          W.add('box', 'building', hx, gh + 3.5, hz, 80, 15, 12, rot, jit(pick(side < 0 ? FAC_E : FAC_W)), false);
          mans.push([hx, gh + 11, hz, 80, 4.5, 13, rot, roofCol()]);
        } else for (let k = 0; k < 2; k++) { const tx = x + (r() - .5) * 60, tz = z + (r() - .5) * 60, ts = 12 + r() * 8; W.add('blob', 'leaf', tx, W.height(tx, tz) + ts * .4, tz, ts, ts * .9, ts, r() * 6.28, pick(TREES), false); } // cheap low-poly crowns
        continue;
      }
      const east = side < 0; // lineD's side is negative east of the Wall
      if (u < .4) { // the edge: villas in gardens
        for (let k = 0; k < 3; k++) {
          const hx = x + (r() - .5) * 70, hz = z + (r() - .5) * 70, gh = W.height(hx, hz), rot = E + (r() < .5 ? 0 : PI / 2), w = 10 + r() * 5, l = 12 + r() * 6;
          W.add('box', 'building', hx, gh + 3, hz, l, 10, w, rot, pick([0xeae2d2, 0xe0d4bc, 0xf0ece4, 0xd8ccb4]), false);
          W.add('pyr', 'stone', hx, gh + 10.5, hz, l + 1, 5, w + 1, rot, pick([0xa85a40, 0x9a5038, 0x6a6e74]), false);
          tree(hx + (r() - .5) * 40, hz + (r() - .5) * 40, 9 + r() * 6, pick(TREES));
        }
        nVil++;
      } else if (east && (e > 5200 || n > 2400 || n < -1800 || r() < .2)) { // Plattenbau: slabs and the odd tower
        if (r() < .12) {
          const hh = 70 + r() * 20; W.add('box', 'building', x, g + hh / 2 - 2, z, 26, hh + 4, 26, E, pick([0xd4d0c4, 0xc8ccd0])); W.add('box', 'stone', x, g + hh + 2, z, 10, 4, 8, E, 0xa8a8a4, false);
        } else {
          const rot = (Math.floor(a / blk / 2) + Math.floor(b / blk / 2)) % 2 ? E : NS;
          for (const s of [-1, 1]) {
            const hh = pick([18, 30, 30, 36, 36, 48, 60]), len = 70 + r() * 30, cx = x + Math.sin(rot) * s * 28, cz = z + Math.cos(rot) * s * 28, col = pick([0xb8b4aa, 0xaab0b4, 0xc2bcb0, 0xb2ac9e, 0xc8c2b4]);
            W.add('box', 'building', cx, g + hh / 2 - 2, cz, len, hh + 4, 13, rot, col);
            W.add('box', 'stone', cx, g + hh + .2, cz, len + .4, .8, 13.4, rot, 0x84827e, false);
            W.add('box', 'stone', cx, g + hh + 1.5, cz, 9, 3, 6, rot, 0x9a9894, false);
            if (r() < .35) { const pc = r() < .5 ? 0xc87a4a : 0x6a9ab8; for (const t of [-.25, .25]) W.add('box', 'stone', cx + Math.cos(rot) * len * t, g + hh / 2, cz - Math.sin(rot) * len * t, 4, hh, 13.8, rot, pc, false); }
          }
          W.add('box', 'stone', x, g - 1.45, z, 60, 3.4, 30, rot, 0x6c9448, false);
          tree(x + (r() - .5) * 30, z + (r() - .5) * 10, 10 + r() * 4, pick(TREES));
        }
        nPl++;
      } else { // an Altbau block: four wings round a courtyard, mansard roofs, a tree in the yard
        const hh = 20 + (r() - .5) * 12, fac = east ? pick(FAC_E) : pick(FAC_W), roof = roofCol();
        for (let k = 0; k < 4; k++) {
          if (r() < .1) continue;
          const ang = E + k * PI / 2, len = k % 2 ? q - 2 * d : q, o = q / 2 - d / 2, wx = x + Math.sin(ang) * o, wz = z + Math.cos(ang) * o, hw = hh + (r() - .5) * 4;
          W.add('box', 'building', wx, g + hw / 2 - 2, wz, len, hw + 4, d, ang, jit(fac), false);
          mans.push([wx, g + hw, wz, len, 6.5, d + 1, ang, roof]);
          if (r() < .25) W.add('box', 'stone', wx + Math.cos(ang) * (r() - .5) * len * .7, g + hw + 6, wz - Math.sin(ang) * (r() - .5) * len * .7, 1.6, 3, 1.2, ang, 0x8a6a5a, false);
        }
        W.collider({ type: 'box', x, y: g + hh / 2, z, hx: q / 2, hy: hh / 2 + 4, hz: q / 2, rot: E });
        const yard = q - 2 * d; W.add('box', 'stone', x, g - 1.45, z, yard, 3.4, yard, E, r() < .85 ? 0x6c9448 : 0xb4ac9c, false);
        if (r() < .6) tree(x + (r() - .5) * 20, z + (r() - .5) * 20, 10 + r() * 4, pick(TREES), g);
        nAlt++;
      }
      nb++;
    }
    instGeo(W, mansardGeo, 'stone', mans);
    W.cityStats = { fill: nFill, blocks: nb, altbau: nAlt, platten: nPl, villas: nVil, roofs: mans.length };
  },
};

// ====================================================================================
// HIGHLAND CASTLE · Loch Shiel at Glenfinnan: an original Scottish baronial castle on a crag above the loch,
// the curved Glenfinnan Viaduct on the West Highland line with its steam train, the monument at the head of
// the loch, Fort William and Corpach on the sea lochs, and Ben Nevis. A cool Highland evening with mist in the glens.
// ====================================================================================
const HL = { grass: H(0x435532), grass2: H(0x6e7c4e), moor: H(0x6c6a4a), heather: H(0x5e4c52), bracken: H(0x7a6644), rock: H(0x6a6a68), rock2: H(0x7c7c7a),
  scree: H(0x82807a), scree2: H(0x464644), scree3: H(0x55514a), bog: H(0x4e5a3c), snow: H(0xe6eaee), shingle: H(0x5e5a52), forest: H(0x1e3424), inbye: H(0x566c3a) };
// Loch centrelines [x, z, half-width] traced along the real valley floors of the elevation data (least-cost path
// through the lowest ground): Loch Shiel from Glenfinnan to Acharacle, Loch Eil from Kinlocheil to Corpach, and
// the upper Loch Linnhe from Fort William down to the open loch.
const HLL = {
  shiel: [[-3612, -3002, 170], [-3591, -2600, 235], [-3027, -1618, 250], [-2973, -1173, 250], [-2773, -532, 240], [-2427, 224, 235], [-2373, 518, 235], [-1659, 1791, 245], [-1573, 2327, 255],
    [-1209, 3341, 255], [-1173, 4077, 245], [-409, 5543, 265], [-398, 6450, 255], [-227, 6782, 240], [-209, 7059, 255], [-450, 7574, 310], [-1000, 8309, 360], [-1198, 8798, 360], [-1173, 9475, 320], [-1050, 9689, 260], [-900, 9800, 180]],
  eil: [[-2600, -3950, 110], [-2539, -4332, 160], [-2027, -5075, 210], [-1991, -5457, 210], [-1898, -5659, 210], [-1750, -5789, 195], [-1441, -5859, 195], [-1077, -6118, 215], [-827, -6482, 230],
    [-773, -6802, 240], [-536, -7250, 240], [-59, -7868, 250], [373, -8782, 250], [411, -9407, 250], [589, -9743, 245], [627, -10068, 245], [973, -10582, 245], [1035, -10900, 245], [1373, -11282, 255], [1429, -11850, 250], [1645, -11992, 280], [2000, -12000, 320]],
  linnhe: [[2000, -12000, 320], [2175, -11971, 320], [2364, -11818, 330], [2627, -11200, 340], [3366, -9952, 360], [3427, -9750, 360], [3773, -9318, 370], [4173, -8325, 370], [4227, -7973, 370],
    [4391, -7559, 370], [4402, -7098, 380], [4466, -6920, 380], [4643, -6809, 400], [5257, -6791, 400], [5625, -6600, 420], [6516, -5948, 450], [7500, -4750, 500]],
};
const HLLB = Object.fromEntries(Object.entries(HLL).map(([k, p]) => [k, [Math.min(...p.map(q => q[0])) - 1500, Math.max(...p.map(q => q[0])) + 1500, Math.min(...p.map(q => q[1])) - 1500, Math.max(...p.map(q => q[1])) + 1500]]));
// distance outside the nearest loch's water edge (negative inside), the loch's name and the along-loch direction
function hlLoch(x, z) {
  let best = 1e9, nm = null, dir = 0;
  for (const k in HLL) {
    const B = HLLB[k]; if (x < B[0] || x > B[1] || z < B[2] || z > B[3]) continue;
    const p = HLL[k];
    for (let i = 0; i + 1 < p.length; i++) {
      const [ax, az, wa] = p[i], [bx, bz, wb] = p[i + 1], dx = bx - ax, dz = bz - az, t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1));
      const d = Math.hypot(x - ax - dx * t, z - az - dz * t) - (wa + (wb - wa) * t);
      if (d < best) { best = d; nm = k; dir = Math.atan2(dx, dz); }
    }
  }
  if (nm) best -= (fbm(x * .0016 + 3, z * .0016 - 7, 2) - .5) * 110; // the shore wanders: bays and points
  return [best, nm, dir];
}
const FINNAN = () => field('highland').G.rivers[1].pts;
// The castle: a crag on the west shore of upper Loch Shiel, about 1.2 km down the loch from the monument
const HLC = { x: -3761, z: -2052, hc: 158, hk: 128, face: Math.atan2(.87, -.5), R0: 100, R1: 420, RC: 330, S: 2.4 }; // face: toward the loch; hk: the knoll under the crag
const hlCL = (u, v) => [HLC.x + Math.sin(HLC.face) * v + Math.cos(HLC.face) * u, HLC.z + Math.cos(HLC.face) * v - Math.sin(HLC.face) * u]; // u across, v toward the loch
const hlForest = (x, z) => fbm(x * .0011 + 5, z * .0011 - 3) + (fbm(x * .006 - 2, z * .006 + 4, 2) - .5) * .16;
// planted and native woods where the cameras look: the Finnan glen sides, the slopes behind the castle, the Shiel shore
// near the crag and round the viaduct [x, z, r]
const HLP = [[-4700, -3900, 900], [-5300, -3000, 700], [-3500, -3900, 600], [-4350, -1500, 650], [-4000, -1700, 300], [-3950, -1400, 380], [-3050, -1250, 520], [-3950, -3700, 420], [-4600, -2700, 420], [-2900, -2400, 500]];
const hlPlant = (x, z) => { let w = 0; for (const [px, pz, pr] of HLP) w = Math.max(w, 1 - smooth(pr * .55, pr, Math.hypot(x - px, z - pz))); return w * smooth(.38, .48, fbm(x * .004 + 11, z * .004 - 5, 2)); };
const hlSmin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
// villages [x, z, radius, cottages, kind]
const HLV = [[3150, -11700, 1100, 420, 'town'], [1450, -10750, 520, 70, 'village'], [1500, -12420, 320, 18, 'village'], [-4150, -2700, 360, 16, 'hamlet'],
  [-1900, 10200, 450, 36, 'croft'], [-6750, 3150, 520, 28, 'croft']];
const hlNearV = (x, z, m = 0) => HLV.some(([vx, vz, r]) => (x - vx) ** 2 + (z - vz) ** 2 < (r + m) ** 2);
const hlNearC = (x, z, m = 0) => (x - HLC.x) ** 2 + (z - HLC.z) ** 2 < (HLC.RC + m) ** 2;

// exact height of the drawn terrain triangle under (x, z) (the 100 m grid split along its b-c diagonal)
function hlGround(W, x, z) {
  const GSh = 32000 / 320, fx = (x + 16000) / GSh, fz = (z + 16000) / GSh;
  if (fx < 0 || fz < 0 || fx >= 320 || fz >= 320) return W.height(x, z);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, Hh = W.hgrid, n = 321;
  const a = Hh[j * n + i], b = Hh[j * n + i + 1], c = Hh[(j + 1) * n + i], d = Hh[(j + 1) * n + i + 1];
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}
// a ribbon along pts [[x, y, z], ...] (width w), optionally with sloping skirts down to the ground (embankments)
function hlRibbon(W, pts, w, color, mat = 'stone', skirt = 0, off = 0) {
  const pos = [], idx = [];
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k], a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = dz / l, nz = -dx / l;
    const L = [p[0] + nx * (off - w / 2), p[2] + nz * (off - w / 2)], R = [p[0] + nx * (off + w / 2), p[2] + nz * (off + w / 2)];
    if (skirt) {
      const sk = typeof skirt === 'function' ? skirt(k) : skirt, Lf = [L[0] + nx * -sk, L[1] + nz * -sk], Rf = [R[0] + nx * sk, R[1] + nz * sk];
      pos.push(Lf[0], Math.min(p[1] - .4, hlGround(W, ...Lf) - 1), Lf[1], L[0], p[1], L[1], R[0], p[1], R[1], Rf[0], Math.min(p[1] - .4, hlGround(W, ...Rf) - 1), Rf[1]);
      if (k) { const o = (k - 1) * 4; for (let s = 0; s < 3; s++) idx.push(o + s, o + s + 1, o + s + 4, o + s + 1, o + s + 5, o + s + 4); }
    } else {
      pos.push(L[0], p[1], L[1], R[0], p[1], R[1]);
      if (k) { const o = (k - 1) * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
  }
  if (pts.length < 2) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const g2 = g.toNonIndexed(); g2.computeVertexNormals();
  // both sides up: flip normals that point down (winding differs with the path direction)
  const N = g2.attributes.normal; for (let i = 0; i < N.count; i++) if (N.getY(i) < 0) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i));
  W.geo(g2, mat, color);
}
const hlRuns = (pts, ok) => { const out = [[]]; for (const p of pts) { if (ok(p)) out[out.length - 1].push(p); else if (out[out.length - 1].length) out.push([]); } return out.filter(q => q.length > 1); }; // the unbroken runs where ok holds
// resample a polyline [[x, z], ...] at even steps with a Catmull-Rom curve through the points
function hlSpline(P, step) {
  const out = [];
  for (let i = 0; i + 1 < P.length; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)], n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t, f = (a, b, c, d) => .5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3); out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]); }
  }
  out.push(P[P.length - 1]);
  return out;
}

const highland = {
  pal: {
    // a cool Highland evening under a broken blue-grey deck: a cool white sun, less sky fill, so the hills keep their form
    // a low sun from the west-south-west (the hero framings look across it, so the flanks away from it fall into shade)
    sun: [.9, .3, .42], sunCol: 0xf0e6dc, sunInt: 3.9, hemiSky: 0x9aaccc, hemiGround: 0x545250, hemiInt: 1.35, sunHalo: 0,
    zen: 0x3a4558, mid: 0x5e6a80, hor: 0xa2a8b0, horSun: 0xe2c8a4, fog: 0x8e98a6, fogD: .000036, skyBand: 0,
    // a storm-grey overcast painted on the dome, with blue-grey breaks
    skyDeck: { cover: .33, scale: .55, lit: 0x9c9fa6, shade: 0x474b53, dark: 1 },
    water: { deep: 0x122029, shallow: 0x22384a, sky: 0x66778a, foam: .18 },
    // a darker, broken deck with soft bases and a gap or two over the castle and the airfields
    cloud: { n: 26, alt: 2050, spread: 250, flat: .7, toon: 0, lit: 0x969ca6, shade: 0x5a6270, edgeFade: 1, clear: [[0, -11200, 2400], [0, 11200, 2400], [HLC.x, HLC.z, 1300], [5473, -14488, 1800]],
      at: [[-6200, -5200], [-1200, -1200], [-6000, -700], [1800, 2600], [-2400, -6400], [-5600, 1800]], atK: .8 },
    night: .22, exposure: 1.2, winDay: .5, winStyle: 1, winLit: .35, strata: .7, detail: { canopy: 1, rockCell: 1 },
  },
  base: { style: 'ww2', names: ['Banavie strip', 'Acharacle strip'] },
  pineShape: 'pineL',
  height(x, z) {
    const f = field('highland');
    let h = f.h(x, z);
    const rough = smooth(20, 300, h);
    h += (ridged(x * .002, z * .002, 4) - .45) * 50 * rough + (fbm(x * .007, z * .007, 3) - .5) * 10 * rough;
    // lochs: the bed under the water, then a shore that starts gentle and steepens into the hillside (soft minimum, no wall)
    // the castle knoll: a rounded spur rising out of the shore (a smooth maximum with the hillside, so no cut shelf)
    { const r = Math.hypot(x - HLC.x, z - HLC.z);
      if (r < HLC.R1 + 60) { const dome = HLC.hk * (1 - smooth(HLC.R0 * .4, HLC.R1, r)); h = -hlSmin(-h, -dome, 40); } }
    // a bealach on the east-shore ridge opposite the castle: the castle shows through it from the glen to the north-east
    { const r = Math.hypot(x + 2894, z + 2825); if (r < 230) h -= 80 * (1 - smooth(60, 220, r)); }
    // the Finnan's glen under the viaduct: a trench about 22 m deep across the arc, so the arches span a glen, not a lawn
    { const dx = x + 3940, dz = z + 3265, al = dx * .64 + dz * .77, ac = -dx * .77 + dz * .64;
      if (Math.abs(al) < 760 && Math.abs(ac) < 240) h -= 24 * (1 - smooth(30, 185, Math.abs(ac))) * (1 - smooth(260, 750, Math.abs(al))); }
    const [d] = hlLoch(x, z);
    if (d < 900) { const bed = d < 0 ? -4 - 8 * smooth(0, 160, -d) : -4 + .15 * d + .0014 * d * d; h = hlSmin(h, bed, 36); }
    const lm = f.lake(x, z); if (lm > .25) h = lerp(h, Math.min(h, -5), smooth(.25, .55, lm));
    // a neck of high ground joining the castle knoll to the hillside behind it, which the causeway follows
    { const [ax, az] = hlCL(0, 0), [bx, bz] = hlCL(190, -180), dx = bx - ax, dz = bz - az, t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d < 260) h = -hlSmin(-h, -(HLC.hk - 6 + 20 * t) * (1 - smooth(40, 250, d)), 30); }
    // shallow water and wet flats a few metres deeper, so lochans and sea lochs read dark, not as foam
    return h - 6 * (1 - smooth(-3, 9, h));
  },
  color(x, z, h, s, c, res) {
    if (h < 1.5) return c.copy(HL.shingle);
    mix(c, HL.grass, HL.grass2, fbm(x * .003, z * .003) * 1.4 - .2);
    // moorland above the in-bye: dun grass, with heather and bracken in a patchwork on the 120-650 m slopes
    if (h > 30) mix(c, c, HL.moor, smooth(30, 200, h) * (.35 + .55 * fbm(x * .0035 - 7, z * .0035 + 1, 2)));
    if (h > 60) { const n1 = fbm(x * .0062 + 9, z * .0062, 3), n2 = fbm(x * .0017 - 4, z * .0017 + 2, 2), band = smooth(60, 200, h) * (1 - smooth(560, 760, h));
      mix(c, c, HL.heather, smooth(.5, .62, n1 + (n2 - .5) * .25) * band * .75);
      mix(c, c, HL.bracken, smooth(.56, .44, n1) * smooth(.46, .6, n2) * band * .7); }
    if (h < 60 && s < .08) mix(c, c, HL.bog, .4);
    if (hlNearV(x, z, 300) && h < 120 && s < .3) mix(c, c, HL.inbye, .4);
    // scree aprons under the crags, grey rock on the steep faces, bare stone on the high tops
    if (s > .26 && h > 200) mix(c, c, HL.scree, smooth(.26, .42, s) * smooth(.4, .6, fbm(x * .004 - 6, z * .004 + 3, 2)) * .8);
    if (s > .16 && h > 40) mix(c, c, HL.rock, smooth(.16, .5, s) * smooth(.45, .62, fbm(x * .007 + 2, z * .007 - 8, 2) + s * .4) * .85); // grey crag patches breaking the slopes
    if (h > 650) mix(c, c, HL.rock2, smooth(650, 900, h) * .6);
    // the high tops: mid-grey scree and boulder fields, with old snow only in the gullies and on the top 150 m or so
    if (h > 820) { const nb = fbm(x * .012 + 3, z * .012 - 1, 2); mix(c, c, nb > .5 ? HL.scree2 : HL.scree3, smooth(820, 1000, h) * (.6 + .35 * Math.abs(nb - .5) * 2));
      const gully = smooth(.6, .72, fbm(x * .0045 - 9, z * .02 + 4, 3)) * smooth(1000, 1120, h);
      mix(c, c, HL.snow, Math.max(smooth(1200, 1300, h) * .9, gully * .75) * (1 - smooth(.8, 1.2, s))); }
    if (hlNearC(x, z, -120)) mix(c, c, HL.rock, .35);
    else if (hlPlant(x, z) > .3 && h > 8 && h < 460 && s < .6) mix(c, c, HL.forest, .8 * smooth(.3, .6, hlPlant(x, z)));
    else if (hlForest(x, z) > .58 && h > 8 && h < 360 && s < .55 && !hlNearV(x, z, 100) && Math.abs(Math.abs(z) - 11200) + Math.abs(x) * .5 > 2200) mix(c, c, HL.forest, (res ? .72 : .85) * smooth(.58, .64, hlForest(x, z))); // (lighter under the sharp texture's canopy shading)
    return c;
  },
  // forest canopy for the baked ground texture (world.js TerrainTex): where color() paints the open woods (the
  // plantations are closed masses of cones already; the canopy under them comes from the trees themselves)
  canopy(x, z, h, s) {
    if (hlNearC(x, z, -120) || h < 8 || hlPlant(x, z) > .3) return 0;
    const fo = hlForest(x, z); if (fo > .58 && h < 360 && s < .55 && !hlNearV(x, z, 100) && Math.abs(Math.abs(z) - 11200) + Math.abs(x) * .5 > 2200) return smooth(.58, .70, fo); // (feathered wider than the paint: no dark rims)
    return 0;
  },
  tree(x, z, h, s, r) {
    if (h < 3 || hlNearC(x, z, 40)) return null;
    if (h < 360 && s < .55 && hlForest(x, z) > .58 && !hlNearV(x, z, 100)) return r() < .9 ? { type: 'cone', s: 7 + r() * 5, c: r() < .5 ? 0x1c3222 : 0x24402a } : null;
    // Caledonian pine and birch along the loch shores and up the glens
    if (h < 260 && s < .5) { const [d] = hlLoch(x, z);
      if (d > 10 && d < 320 && r() < .32) return r() < .45 ? { type: 'cone', s: 9 + r() * 5, c: r() < .5 ? 0x2a3e2a : 0x34482e } : { type: 'blob', s: 7 + r() * 5, c: r() < .5 ? 0x5e7034 : 0x6a7638 }; }
    if (h < 220 && s < .4 && r() < .045) return r() < .6 ? { type: 'blob', s: 6 + r() * 5, c: 0x60702f } : { type: 'cone', s: 8 + r() * 4, c: 0x2c4430 };
    return null;
  },
  treeCount: 15000, terrTex: true,
  build(W) {
    const f = field('highland'), P = f.P, E = f.east, r = rng(941);
    const HG = (x, z) => hlGround(W, x, z);
    W.castleAt = [HLC.x, HLC.z];
    const roofs = []; // instanced slate gables: [x, y, z, len, rise, wid, rot, colour]
    const SLATE = 0x3c3f45, SLATE2 = 0x4a4c50;
    // ---------- cottages, terraces and bothies ----------
    // a whitewashed or harled cottage under dark slate, a chimney at each gable; on its own plinth down to the lowest corner
    const cottage = (x, z, rot, len, wid, st, col, roof = SLATE, mat = 'building') => {
      const c = Math.cos(rot), s = Math.sin(rot), g = Math.min(HG(x + c * len / 2, z - s * len / 2), HG(x - c * len / 2, z + s * len / 2), HG(x, z)), top = g + st * 3.1 + .6;
      W.add('box', mat, x, (g - 2 + top) / 2, z, len, top - g + 2, wid, rot, col, false);
      roofs.push([x, top, z, len + .5, wid * .55, wid + .7, rot, roof]);
      for (const e of [-1, 1]) W.add('box', 'stone', x + c * e * (len / 2 - .6), top + wid * .5, z - s * e * (len / 2 - .6), 1.2, 2.4, 2.4, rot, 0x6e6860, false);
      return top;
    };
    const WHITE = [0xe2ded2, 0xd8d2c2, 0xcfc8b6, 0xe6e2da], STONEC = [0x8a857a, 0x7e7a70, 0x9a948a, 0xb8b2a4];
    const contour = (x, z) => { const e = 30, gx = W.height(x + e, z) - W.height(x - e, z), gz = W.height(x, z + e) - W.height(x, z - e); return Math.atan2(gz, -gx) + Math.PI / 2; };
    let nCot = 0;
    const okLand = (x, z, sl = .22) => { const g = W.height(x, z); return g > 3.5 && g < 300 && W.slopeAt(x, z) < sl && !W.onPad(x, z, 60) && !hlNearC(x, z, 30); };
    const occ = new Set(), oc = 12, ok2 = (x, z, rot, len, wid, mark) => { // a 12 m occupancy grid so rows never overlap
      const c = Math.cos(rot), s = Math.sin(rot), keys = [];
      for (let a = -len / 2; a <= len / 2 + .1; a += 6) for (const b of [-wid / 2, 0, wid / 2]) keys.push(Math.floor((x + c * a + s * b) / oc) * 100003 + Math.floor((z - s * a + c * b) / oc));
      if (!mark) return !keys.some(k => occ.has(k)); keys.forEach(k => occ.add(k)); return true; };
    // Fort William: a shore road along Loch Linnhe and a high street above it, both lined with terraces facing the street,
    // lanes climbing between them, a kirk tower on the high street and a pier; villas scattered on the slope above
    const streetRow = (pts, side, off, dep, st, gapP = .12, hMax = 110, wallW = .62) => {
      if (pts.length < 2) return 0;
      const cum = [0]; for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
      const Lt = cum[cum.length - 1]; let n = 0, k = 1;
      const at = u => { while (k < cum.length - 1 && cum[k] < u) k++; const A = pts[k - 1], B = pts[k], sl = cum[k] - cum[k - 1] || 1, t = (u - cum[k - 1]) / sl; return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, (B[0] - A[0]) / sl, (B[1] - A[1]) / sl]; };
      for (let u = 2; u < Lt - 12;) {
        const len = 13 + r() * 12, [x, z, dx, dz] = at(u + len / 2), rot = Math.atan2(-dz, dx), s = Math.sin(rot), c = Math.cos(rot), mx = x + s * side * (off + dep / 2), mz = z + c * side * (off + dep / 2);
        u += len + (r() < gapP ? 6 + r() * 10 : .4);
        if (!okLand(mx, mz, .46) || W.height(mx, mz) > hMax || !ok2(mx, mz, rot, len, dep)) continue; ok2(mx, mz, rot, len, dep, true);
        const wl = r() < wallW ? STONEC[Math.floor(r() * 4)] : WHITE[Math.floor(r() * 4)];
        cottage(mx, mz, rot, len, dep, st + (r() < .3 ? 1 : 0), wl, ROOFS[Math.floor(r() * ROOFS.length)]); n++;
      }
      return n;
    };
    const ROOFS = [SLATE, SLATE, SLATE, SLATE2, 0x55585c, 0x6a5c52];
    W.hlTown = {};
    { const [tx, tz] = HLV[0], cl = hlSpline(HLL.linnhe.slice(0, 7).map(p => [p[0], p[1]]), 40).filter(([x, z]) => Math.hypot(x - tx, z - tz) < 1250);
      const shore = [], high = [];
      cl.forEach(([x, z], i) => {
        const a = cl[Math.max(0, i - 1)], b = cl[Math.min(cl.length - 1, i + 1)], dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let nx = (b[1] - a[1]) / dl, nz = -(b[0] - a[0]) / dl;
        if (nx * (tx - x) + nz * (tz - z) < 0) { nx = -nx; nz = -nz; }
        let t = 150; while (t < 700 && W.height(x + nx * t, z + nz * t) < 4) t += 8;
        if (t >= 700 || Math.hypot(x + nx * t - tx, z + nz * t - tz) > 1150) return;
        shore.push([x + nx * (t + 24), z + nz * (t + 24)]); high.push([x + nx * (t + 100), z + nz * (t + 100)]);
      });
      const sm = P => P.map((p, i) => { let sx = 0, sz = 0, w = 0; for (let k = -2; k <= 2; k++) { const q = P[Math.min(P.length - 1, Math.max(0, i + k))]; sx += q[0]; sz += q[1]; w++; } return [sx / w, sz / w]; });
      const SR = hlSpline(sm(shore), 12), HS = hlSpline(sm(high), 12);
      for (const run of hlRuns(SR, ([x, z]) => W.height(x, z) > 1.5 && !W.onPad(x, z, 10))) hlRibbon(W, run.map(([x, z]) => [x, HG(x, z) + .45, z]), 8, 0x5a5856);
      for (const run of hlRuns(HS, ([x, z]) => W.height(x, z) > 1.5 && W.height(x, z) < 150)) hlRibbon(W, run.map(([x, z]) => [x, HG(x, z) + .45, z]), 9, 0x5a5856);
      const n1 = streetRow(SR, 1, 6, 11, 2, .1, 140), n2 = streetRow(HS, 1, 7, 12, 2, .06, 140), n3 = streetRow(HS, -1, 7, 12, 2, .06, 140); let nT = n1 + n2 + n3;
      // lanes climbing from the shore road through the high street and up the slope
      for (let k = 6; k < Math.min(SR.length, HS.length) - 4; k += 16) {
        const [sx, sz] = SR[Math.min(SR.length - 1, Math.round(k * SR.length / HS.length))], [hx, hz] = HS[k], ux = hx - sx, uz = hz - sz, ul = Math.hypot(ux, uz) || 1;
        const lane = [[sx, sz], [hx, hz], [hx + ux / ul * 260, hz + uz / ul * 260]].map(p => p), LS = hlSpline(lane, 10).filter(([x, z]) => W.height(x, z) > 2 && W.height(x, z) < 130);
        if (LS.length < 4) continue; hlRibbon(W, LS.map(([x, z]) => [x, HG(x, z) + .4, z]), 6, 0x5e5c58);
        nT += streetRow(LS.slice(Math.floor(LS.length * .55)), 1, 5, 10, 2, .25) + streetRow(LS.slice(Math.floor(LS.length * .55)), -1, 5, 10, 2, .25);
      }
      // the kirk with its tower on the high street, and the pier into the loch
      const km = HS[Math.floor(HS.length * .45)], kn = HS[Math.floor(HS.length * .45) + 2], kr = Math.atan2(-(kn[1] - km[1]), kn[0] - km[0]);
      W.hlTown.kirk = [km[0] + Math.sin(kr) * -26, km[1] + Math.cos(kr) * -26, kr];
      const pm = SR[Math.floor(SR.length * .35)], pn = SR[Math.floor(SR.length * .35) + 2], pdx = pn[0] - pm[0], pdz = pn[1] - pm[1], pl = Math.hypot(pdx, pdz) || 1;
      let ox = -pdz / pl, oz = pdx / pl; if (W.height(pm[0] + ox * 60, pm[1] + oz * 60) > W.height(pm[0] - ox * 60, pm[1] - oz * 60)) { ox = -ox; oz = -oz; }
      const pr = Math.atan2(ox, oz);
      W.add('box', 'stone', pm[0] + ox * 90, 1.2, pm[1] + oz * 90, 9, 5, 150, pr, 0x6e6a62);
      for (let k = 0; k < 8; k++) W.add('box', 'stone', pm[0] + ox * (30 + k * 18), -2, pm[1] + oz * (30 + k * 18), 10.5, 6, 1.4, pr, 0x4a4640, false);
      W.add('box', 'building', pm[0] + ox * 150, 4.5, pm[1] + oz * 150, 12, 6, 9, pr, 0xd0c8b8); roofs.push([pm[0] + ox * 150, 7.5, pm[1] + oz * 150, 9.6, 2.6, 12.6, pr + Math.PI / 2, SLATE]);
      W.hlTown.pier = [Math.round(pm[0] + ox * 90), Math.round(pm[1] + oz * 90)]; W.hlTown.terraces = nT; nCot += nT;
      // villas and cottages on the slope above the high street
      for (let t = 0, placed = 0; t < 2400 && placed < 110; t++) {
        const a = r() * 6.283, d = 1100 * Math.sqrt(r()), x = tx + Math.cos(a) * d, z = tz + Math.sin(a) * d;
        if (!okLand(x, z) || W.height(x, z) > 140 || W.height(x, z) < 25) continue;
        const rot = contour(x, z) + (r() - .5) * .15; if (!ok2(x, z, rot, 16, 9)) continue; ok2(x, z, rot, 16, 9, true);
        cottage(x, z, rot, 11 + r() * 6, 8, 2, r() < .5 ? WHITE[Math.floor(r() * 4)] : STONEC[Math.floor(r() * 4)], ROOFS[Math.floor(r() * ROOFS.length)]); placed++; nCot++;
      }
    }
    // the villages: houses strung along the A830 and the canal, not a grid; crofts and the hamlet scattered
    const A830 = [[3400, -11300], [2500, -11500], [1500, -11600], [1000, -11200], [500, -10600], [100, -9700], [-150, -8800], [-450, -8000], [-900, -7400], [-1600, -6700], [-2200, -5700], [-2700, -4700], [-3200, -3900], [-3700, -3550], [-4100, -3000]];
    const A830S = hlSpline(A830, 12);
    for (const [vx, vz, R, n, kind] of HLV.slice(1)) {
      let placed = 0;
      if (kind === 'village') {
        let seg = A830S.filter(([x, z]) => Math.hypot(x - vx, z - vz) < R);
        if (seg.length < 6) { const a = contour(vx, vz); seg = hlSpline([[vx - Math.cos(a) * R, vz + Math.sin(a) * R], [vx + 40 * Math.sin(a), vz + 40 * Math.cos(a)], [vx + Math.cos(a) * R, vz - Math.sin(a) * R]], 12); // a lane along the shore
          for (const run of hlRuns(seg, ([x, z]) => W.height(x, z) > 2)) hlRibbon(W, run.map(([x, z]) => [x, HG(x, z) + .4, z]), 5, 0x5e5c58); }
        for (const side of [1, -1]) placed += streetRow(seg, side, 10 + r() * 4, 9, 1.6, vx < 1460 ? .45 : .7, 90, .5);
        if (vx < 1460) placed += streetRow(seg.map(([x, z]) => [x, z]), 1, 48, 8, 1.6, .55, 90, .5); // Banavie: a short row along the canal bank
      }
      for (let t = 0; t < n * 14 && placed < n; t++) {
        const a = r() * 6.283, d = R * Math.sqrt(r()) * .9, x = vx + Math.cos(a) * d, z = vz + Math.sin(a) * d;
        if (!okLand(x, z) || W.height(x, z) > 90) continue;
        const rot = contour(x, z) + (r() - .5) * .1;
        if (!ok2(x, z, rot, 18, 7)) continue; ok2(x, z, rot, 18, 7, true); cottage(x, z, rot, 12 + r() * 8, 6.5, kind === 'hamlet' || r() < .25 ? 2 : 1.4, WHITE[Math.floor(r() * 4)]); placed++;
      }
      nCot += placed;
    }
    // crofts scattered along the glens and the loch shores, and bothies or ruined shielings up the empty glens
    for (let t = 0; t < 9000 && nCot < 900; t++) {
      const x = (r() - .5) * 28000, z = (r() - .5) * 28000; if (!okLand(x, z, .18) || W.height(x, z) > 140 || hlNearV(x, z, 200)) continue;
      const [d] = hlLoch(x, z); if (d > 1200 && r() < .75) continue;
      const rot = contour(x, z) + (r() - .5) * .3; if (!ok2(x, z, rot, 16, 7)) continue; ok2(x, z, rot, 16, 7, true); cottage(x, z, rot, 11 + r() * 6, 6.2, 1.4, WHITE[Math.floor(r() * 4)]); nCot++;
    }
    const bothies = [];
    for (let t = 0; t < 6000 && bothies.length < 16; t++) {
      const x = (r() - .5) * 26000, z = (r() - .5) * 26000, g = W.height(x, z);
      if (g < 60 || g > 420 || W.slopeAt(x, z) > .16 || W.onPad(x, z, 200) || hlNearV(x, z, 900) || hlNearC(x, z, 400) || bothies.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 1800)) continue;
      bothies.push([x, z]);
      const rot = contour(x, z), ruin = bothies.length % 3 === 0;
      if (ruin) { // roofless gable walls
        const c = Math.cos(rot), s = Math.sin(rot);
        for (const e of [-1, 1]) { W.add('box', 'stone', x + c * e * 6, g + 2, z - s * e * 6, 1, 5, 6, rot, 0x77736a, false); W.add('box', 'stone', x + s * e * 3, g + 1.3, z + c * e * 3, 12, 2.6, .9, rot, 0x77736a, false); }
      } else cottage(x, z, rot, 10, 6, 1.3, r() < .5 ? 0x9a948a : 0xd8d2c4, SLATE, 'stone');
      // a sheepfold: a ring of drystone wall beside it
      const fx = x + 40 * Math.cos(rot + 1.2), fz = z - 40 * Math.sin(rot + 1.2);
      for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283, px = fx + Math.cos(a) * 14, pz = fz + Math.sin(a) * 14; W.add('box', 'stone', px, W.height(px, pz) + .3, pz, 9.5, 1.4, .9, -a + Math.PI / 2, 0x6c6860, false); }
    }
    W.hlStats = { cottages: nCot, bothies: bothies.length };
    // churches: Fort William (a spired kirk on the shore street), Corpach, and Glenfinnan's on its knoll
    const kirk = (x, z, rot, spire = true, tall = false) => {
      const g = Math.min(W.height(x, z), W.height(x + Math.cos(rot) * 16, z - Math.sin(rot) * 16), W.height(x - Math.cos(rot) * 13, z + Math.sin(rot) * 13)) - 1, c = Math.cos(rot), s = Math.sin(rot);
      if (tall) { const tx = x + c * 15, tz = z - s * 15; W.add('box', 'stone', tx, g + 22, tz, 7, 44, 7, rot, 0x7a766c); W.add('pyr', 'stone', tx, g + 44 + 9, tz, 7.4, 18, 7.4, rot, SLATE); }
      W.add('box', 'stone', x, g + 5, z, 26, 14, 12, rot, 0x8a857a); roofs.push([x, g + 12, z, 26, 7, 12.6, rot, SLATE]);
      for (let k = -2; k <= 2; k++) W.add('box', 'stone', x + c * k * 5, g + 7, z - s * k * 5, 1.2, 5, 12.3, rot, 0x2e3036, false); // lancets
      const tx = x + c * 15, tz = z - s * 15;
      W.add('box', 'stone', tx, g + 12, tz, 6, 28, 6, rot, 0x7e7a70);
      if (spire) W.add('pyr', 'stone', tx, g + 26 + 7, tz, 6.2, 14, 6.2, rot, SLATE);
      else for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) W.add('box', 'stone', tx + c * a * 2.6 + s * b * 2.6, g + 27, tz - s * a * 2.6 + c * b * 2.6, 1, 2, 1, rot, 0x7e7a70, false);
    };
    { const findL = (x0, z0, R) => { for (let k = 0; k < 200; k++) { const a = k * 2.4, d = Math.sqrt(k) * R / 14, x = x0 + Math.cos(a) * d, z = z0 + Math.sin(a) * d; if (okLand(x, z, .12)) return [x, z]; } return [x0, z0]; };
      if (W.hlTown.kirk) kirk(...W.hlTown.kirk, true, true); else { const k1 = findL(3000, -11850, 500); kirk(k1[0], k1[1], contour(...k1)); }
      const k2 = findL(1300, -11700, 300); kirk(k2[0], k2[1], contour(...k2), false);
      const k3 = findL(-4250, -2750, 260); kirk(k3[0], k3[1], contour(...k3)); }

    // ---------- the castle: an original baronial tower-house castle grown out of the crag ----------
    // Plan (u along the shore toward Glenfinnan, v toward the loch): a rock crag rises about 26 m from a knoll; on it the
    // upper ward's harled curtain with drum towers, the L-plan tower house at the back, a chapel and a lodging range; the
    // gatehouse faces up the loch with a causeway down to the glen road; the lower ward's walls step down the loch face
    // to a water tower above the shore.
    { const top = HLC.hc, face = HLC.face, S = HLC.S, L = (u, v) => hlCL(u * S, v * S), Y = y => top + y * S;
      // grey harl and stone with darker dressings, so it reads as stone under the cool sky
      const HARL = 0x72716c, HARL2 = 0x64635e, DRESS = 0x4e4c48, DARK = 0x24262c, LIT = 0xffc27a, MAROON = 0x6a1a26, GOLD = 0xc8a040;
      const gmin = (x, z, rr) => Math.min(HG(x, z), HG(x + rr, z), HG(x - rr, z), HG(x, z + rr), HG(x, z - rr));
      const corbels = [];
      const corbel = (x, y, z, rad, h) => { const g = new THREE.ConeGeometry(rad, h, 10, 1, true); g.rotateX(Math.PI); g.translate(x, y - h / 2, z); corbels.push(g); };
      // the crag: a rock mass grown out of the knoll under the upper ward, smooth-shaded in the hill's own rock colours,
      // with ledges, moss and grass on its upper faces and its foot fading into the turf
      const ward = [[-56, -50], [0, -60], [48, -50], [66, 0], [52, 42], [8, 56], [-56, 32]];
      { const rr = rng(91), dense = [];
        ward.forEach(([u0, v0], i) => { const [u1, v1] = ward[(i + 1) % ward.length], n = Math.ceil(Math.hypot(u1 - u0, v1 - v0) * S / 9); for (let k = 0; k < n; k++) dense.push([u0 + (u1 - u0) * k / n, v0 + (v1 - v0) * k / n]); });
        const cu = ward.reduce((s, p) => s + p[0], 0) / ward.length, cv = ward.reduce((s, p) => s + p[1], 0) / ward.length;
        const T = [0, .05, .14, .27, .42, .58, .76, .9, 1], NR = T.length, n = dense.length, jit = dense.map(() => [rr() * 2 - 1, rr() * 2 - 1, rr()]);
        const pos = [], col = [], idx = [], [ccx, ccz] = L(cu, cv), prevY = new Float32Array(n).fill(top - .4);
        // where the ground under a column stands near the crag top (the landward neck), the column has no drop to show: its
        // ledges and jitter fade out and it tucks under the turf, never rising above the ring inside it (no folded facets)
        const drop = dense.map(([u, v]) => { const du = u - cu, dv = v - cv, l = Math.hypot(du, dv) || 1; let m = 1e9; for (const o of [6, 18, 34]) { const [x, z] = L(u + du / l * o, v + dv / l * o); m = Math.min(m, top - HG(x, z)); } return m; });
        for (let j = 0; j < NR; j++) dense.forEach(([u, v], i) => {
          const du = u - cu, dv = v - cv, l = Math.hypot(du, dv) || 1, t = T[j], sm = (jit[(i + 1) % n][2] + jit[i][2] + jit[(i + n - 1) % n][2]) / 3;
          const dk = smooth(8, 45, [-4, -3, -2, -1, 0, 1, 2, 3, 4].reduce((s, o) => s + drop[(i + o + n) % n] * (5 - Math.abs(o)), 0) / 25), flat = 1 - dk;
          const out = 3 + t * (16 + 16 * sm) * (1 - .75 * flat) + (j ? (jit[(i + j) % n][0] * 3.2 + Math.sin(i * .9 + j * 1.7) * 2) * dk : 0), [x, z] = L(u + du / l * out, v + dv / l * out), g = HG(x, z) - 3;
          let y = lerp(top - .4, g, Math.pow(t, .7));
          if (j && j < NR - 1) y += (jit[(i + 2 * j) % n][1] * 4 + (j % 2 ? 4 : -3)) * dk; // ledges: alternate rings stand proud and sink back
          if (j) { y = Math.min(y, prevY[i] - .3 - 2 * flat, top - .4 - 1.5 * j); y = lerp(y, Math.min(y, g - 1 - j), smooth(.15, .6, flat)); }
          prevY[i] = y; pos.push(x, y, z);
        });
        pos.push(ccx, top - .4, ccz);
        for (let j = 0; j + 1 < NR; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n, c = (j + 1) * n + i, d = (j + 1) * n + (i + 1) % n; idx.push(a, c, b, b, c, d); }
        for (let i = 0; i < n; i++) idx.push(NR * n, i, (i + 1) % n);
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
        { const N = g.attributes.normal; let sd = 0; for (let i = 2 * n; i < 3 * n; i++) sd += N.getX(i) * (pos[i * 3] - ccx) + N.getZ(i) * (pos[i * 3 + 2] - ccz);
          if (sd < 0) { for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); } }
        const N = g.attributes.normal, cR = new THREE.Color(0x5a5955), cR2 = new THREE.Color(0x3e3d3b), cM = new THREE.Color(0x46562f), cG = HL.grass, cc = new THREE.Color();
        for (let k = 0; k < N.count; k++) { const j = Math.floor(k / n), x = pos[k * 3], z = pos[k * 3 + 2];
          cc.copy(cR).lerp(cR2, smooth(.3, .7, fbm(x * .06, z * .06 + pos[k * 3 + 1] * .1, 2)) * .9 + (j % 2) * .1);
          cc.lerp(cM, smooth(.55, .85, N.getY(k)) * .85); // moss and turf on the ledges
          if (j >= NR - 2) cc.lerp(cG, j === NR - 1 ? .85 : .4); // the foot fades into the knoll's turf
          col.push(cc.r, cc.g, cc.b); }
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        W.mats.hlCrag ??= Object.assign(W.mats.stone.clone(), { side: THREE.DoubleSide });
        W.geo(g, 'hlCrag', 0xffffff);
        W.collider({ type: 'cyl', x: ccx, y: top - 20, z: ccz, hx: 62 * S, hy: 20, hz: 62 * S, rot: 0 });
      }
      // a block of harled wall from inside the rock to the eaves
      const block = (u, v, lu, lv, h, col = HARL, rot = 0, collide = true) => {
        const [x, z] = L(u, v);
        W.add('box', 'stone', x, top + h * S / 2 - 3, z, lu * S, h * S + 6, lv * S, face + rot, col, false);
        if (collide) W.collider({ type: 'box', x, y: top + h * S / 2, z, hx: lu * S / 2, hy: h * S / 2 + 2, hz: lv * S / 2, rot: face + rot });
        return [x, z];
      };
      // slate gable roof along the block with crow-stepped gable ends standing proud of it, a chimney on each
      const crowRoof = (u, v, lu, lv, h, rot = 0) => {
        const [x, z] = L(u, v), a = face + rot, c = Math.cos(a), s = Math.sin(a), LU = lu * S, LV = lv * S, rise = LV * .75, n = 5;
        roofs.push([x, Y(h), z, LU - 1.6 * S, rise, LV + .8 * S, a, SLATE]);
        for (const e of [-1, 1]) {
          const ex = x + c * e * (LU / 2 - .6 * S), ez = z - s * e * (LU / 2 - .6 * S);
          for (let k = 0; k < n; k++) W.add('box', 'stone', ex, Y(h) + (k + .5) * rise / n, ez, 1.2 * S, rise / n + .05, LV + .4 * S - k * (LV / n), a, HARL2, false);
          W.add('box', 'stone', ex, Y(h) + rise + 1.8 * S, ez, 1.6 * S, 3.6 * S, 2.8 * S, a, DRESS, false);
        }
      };
      // corbelled bartizan (pepper-pot turret) hung on a corner at the eaves (y absolute, rad already scaled)
      const bartizan = (x, y, z, rad) => {
        corbel(x, y, z, rad, 3.4 * S);
        W.add('cylLo', 'stone', x, y + 3 * S, z, rad * 2, 6 * S, rad * 2, 0, HARL2, false);
        W.add('cone', 'stone', x, y + 6 * S + rad * 1.6, z, rad * 2.5, rad * 3.2, rad * 2.5, 0, SLATE, false);
        W.add('box', 'stone', x, y + 3.2 * S, z, rad * 2.05, 1 * S, .5, face, DARK, false);
      };
      const win = (u, v, y, rot, lit, big = 1) => { const [x, z] = L(u, v); W.add('box', lit ? 'emis' : 'stone', x, Y(y), z, 1.5 * big * S, 2.4 * big * S, 1.5 * big * S, face + rot, lit ? LIT : DARK, false); };
      // round drum tower: harled, a battered plinth where it meets the ground, a corbelled parapet with merlons or a slate cone
      const drum = (u, v, rad, h, cone, onRock = true) => {
        const [x, z] = L(u, v), R = rad * S, Hh = h * S, g = onRock ? top - 6 : gmin(x, z, R) - 3, T = onRock ? top : Math.min(top, g + 11 * S); // T: the tower's own floor
        W.add('cyl', 'stone', x, (g + T + Hh) / 2, z, R * 2, T + Hh - g, R * 2, 0, HARL, false);
        W.collider({ type: 'cyl', x, y: (g + T + Hh) / 2, z, hx: R, hy: (T + Hh - g) / 2 + 2, hz: R, rot: 0 });
        if (!onRock) W.add('cylLo', 'stone', x, g + 5 * S, z, R * 2.35, 10 * S, R * 2.35, 0, DRESS, false);
        corbel(x, T + Hh + 1.8 * S, z, R + .9 * S, 2.2 * S);
        W.add('cylLo', 'stone', x, T + Hh + 2.4 * S, z, R * 2 + 1.8 * S, 1.4 * S, R * 2 + 1.8 * S, 0, DRESS, false);
        if (cone) W.add('cone', 'stone', x, T + Hh + 3 * S + R * 1.2, z, R * 2.3, R * 2.4, R * 2.3, 0, SLATE, false);
        else for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; W.add('box', 'stone', x + Math.cos(a) * (R + .5 * S), T + Hh + 4 * S, z + Math.sin(a) * (R + .5 * S), 1.8 * S, 2 * S, 1 * S, -a, HARL2, false); }
        for (let k = 0; k < 3; k++) { const a = face + k * 2.1 + 1; W.add('box', k ? 'stone' : 'emis', x + Math.sin(a) * (R + .1), T + Hh * (.35 + k * .2), z + Math.cos(a) * (R + .1), 1.1 * S, 2 * S, 1.1 * S, a, k ? DARK : LIT, false); }
        return [x, z];
      };
      // curtain wall from (u0, v0) to (u1, v1): stepped sections that follow the rock, a battered plinth, a crenellated wall walk
      const curtain = (u0, v0, u1, v1, h = 7, onRock = true) => {
        const [x0, z0] = L(u0, v0), [x1, z1] = L(u1, v1), len = Math.hypot(x1 - x0, z1 - z0), rot = Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2, n = Math.max(1, Math.round(len / 12));
        let lo = 1e9, hi = -1e9;
        for (let k = 0; k < n; k++) {
          const t = (k + .5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, g = onRock ? top - 6 : gmin(x, z, 4 * S) - 2, wt = (onRock ? top : Math.min(top, g + 8 * S)) + h * S, sl = len / n + .4;
          const ci = Math.abs(Math.round(x * 7.3 + z * 3.1)) % 4; // a slight harl tint per section
          W.add('box', 'stone', x, (g + wt) / 2, z, sl, wt - g, 3 * S, rot, [HARL2, 0x6a6964, 0x5e5d58, 0x686660][ci], false);
          if (!onRock) W.add('box', 'stone', x, g + 4 * S, z, sl, 8 * S, 4.8 * S, rot, DRESS, false);
          // a string course, the corbelled parapet with its shadow line, and a slit window in every other section
          W.add('box', 'stone', x, wt - h * S * .55, z, sl, .5 * S, 3 * S + .9, rot, DRESS, false);
          W.add('box', 'stone', x, wt - .45 * S, z, sl, .9 * S, 3 * S + 1.6, rot, DRESS, false);
          W.add('box', 'stone', x, wt - 1.25 * S, z, sl, .5 * S, 3 * S + 1.0, rot, 0x34353a, false);
          if (k % 2 === 0) W.add('box', 'stone', x, wt - h * S * .3, z, .55 * S, 2.6 * S, 3 * S + .3, rot, DARK, false);
          for (let m = 0; m < 3; m++) { const tm = t + (m - 1) / 3 / n; W.add('box', 'stone', x0 + (x1 - x0) * tm, wt + S, z0 + (z1 - z0) * tm, 1.6 * S, 2 * S, 3.2 * S, rot, HARL2, false); }
          lo = Math.min(lo, g); hi = Math.max(hi, wt);
        }
        W.collider({ type: 'box', x: (x0 + x1) / 2, y: (lo + hi) / 2, z: (z0 + z1) / 2, hx: len / 2, hy: (hi - lo) / 2, hz: 2 * S, rot });
      };
      // the tower house: an L-plan keep (main block and a taller stair wing with a cap-house), on the landward side
      block(-14, -22, 30, 16, 33); crowRoof(-14, -22, 30, 16, 33);
      block(4, -11, 14, 14, 40);
      { const [x, z] = L(4, -11); W.add('box', 'stone', x, Y(40.5), z, 15 * S, S, 15 * S, face, DRESS, false);
        for (let k = 0; k < 16; k++) { const t = k / 16 * 4, sd = Math.floor(t), f = t - sd, du = [[-1, -1 + 2 * f], [-1 + 2 * f, 1], [1, 1 - 2 * f], [1 - 2 * f, -1]][sd], [px, pz] = L(4 + du[0] * 7, -11 + du[1] * 7); W.add('box', 'stone', px, Y(42), pz, 1.4 * S, 2.2 * S, 1.4 * S, face, HARL2, false); } }
      block(1, -13, 7, 6, 46, HARL2, 0, false); crowRoof(1, -13, 7, 6, 46); // the cap-house on the stair wing's roof
      for (const [du, dv] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { if (du > 0 && dv > 0) continue; const [x, z] = L(-14 + du * 15.6, -22 + dv * 8.6); bartizan(x, Y(33), z, 2.4 * S); }
      for (const [du, dv] of [[1, 1], [1, -1], [-1, 1]]) { const [x, z] = L(4 + du * 7.6, -11 + dv * 7.6); bartizan(x, Y(40), z, 2 * S); }
      for (let k = 0; k < 4; k++) for (const lv of [11, 18, 24]) win(-26 + k * 7 + (lv % 3), -22 + 8.1, lv, 0, lv === 11 && k % 2 === 0);
      for (let k = 0; k < 3; k++) win(4 + 7.1, -15 + k * 4, 13 + k * 7, Math.PI / 2, k === 1);
      for (let k = 0; k < 3; k++) win(-24 + k * 7, -22 - 8.1, 15 + k * 4, 0, false);
      // the lodging range along the loch-side wall, and the chapel
      block(-16, 38, 44, 11, 12, HARL, 0, true); crowRoof(-16, 38, 44, 11, 12);
      for (let k = 0; k < 6; k++) win(-34 + k * 7, 38 + 5.6, 6 + (k % 2) * 4, 0, k % 3 === 1);
      { block(30, -30, 24, 10, 11, HARL2); crowRoof(30, -30, 24, 10, 11);
        for (let k = -1; k <= 1; k++) { const [x, z] = L(30 + k * 6, -30 + 5.1); W.add('box', k ? 'stone' : 'emis', x, Y(5.5), z, 1.1 * S, 5 * S, 1.1 * S, face, k ? DARK : LIT, false); }
        const [bx, bz] = L(30 - 12.6, -30); W.add('box', 'stone', bx, Y(23), bz, 1.4 * S, 6 * S, 4 * S, face, DRESS, false); roofs.push([bx, Y(26), bz, 1.8 * S, 2 * S, 4.6 * S, face, SLATE]); // bellcote
        const [lx, lz] = L(30 + 12.2, -30); W.add('box', 'stone', lx, Y(6.5), lz, .8 * S, 8 * S, 1.6 * S, face, DARK, false); } // the lancet in the east gable
      // the upper ward's curtain on the crag edge, drum towers at the angles (corbelled parapets and slate cones, mixed)
      ward.forEach(([u0, v0], i) => { const [u1, v1] = ward[(i + 1) % ward.length]; curtain(u0, v0, u1, v1); });
      ward.forEach(([u, v], i) => { if (i !== 3) drum(u, v, i % 3 === 0 ? 7 : 5.5, [14, 11, 16, 0, 13, 10, 18][i], i === 0 || i === 4); });
      // the lower ward: its curtain steps down the crag toward the loch to a water tower above the shore
      curtain(52, 42, 60, 104, 8, false); curtain(8, 56, -10, 112, 8, false); curtain(60, 104, 22, 130, 8, false); curtain(22, 130, -10, 112, 8, false);
      drum(60, 104, 6, 12, false, false); drum(-10, 112, 5, 10, false, false); drum(22, 130, 7.5, 16, true, false);
      // the gatehouse facing up the loch: twin drums, the dark gate arch, a wall walk and two bartizans
      { block(66, 0, 10, 15, 16, HARL, 0, true);
        drum(70, -10, 5, 19, false); drum(70, 10, 5, 19, false);
        const [ax, az] = L(71.2, 0); W.add('box', 'stone', ax, Y(4), az, .8 * S, 8 * S, 5 * S, face, DARK, false);
        for (let k = 0; k < 5; k++) { const [mx, mz] = L(71, -6 + k * 3); W.add('box', 'stone', mx, Y(17), mz, 1.2 * S, 2 * S, 1.6 * S, face, HARL2, false); }
        // banners: maroon with an original gold device (a bar and a lozenge)
        const banner = (x, y, z) => { W.add('box', 'metal', x, y + 5 * S, z, .4 * S, 10 * S, .4 * S, 0, 0x2a2a2a, false);
          const a = face, ox = Math.cos(a) * 2.6 * S, oz = -Math.sin(a) * 2.6 * S;
          W.add('box', 'cloth', x + ox, y + 7.6 * S, z + oz, 5 * S, 3.6 * S, .25, a, MAROON, false);
          W.add('box', 'cloth', x + ox, y + 7.6 * S, z + oz, 5.1 * S, .5 * S, .3, a, GOLD, false);
          W.add('box', 'cloth', x + ox, y + 7.6 * S, z + oz, 1.4 * S, 1.4 * S, .32, a + .785, GOLD, false); };
        const [b1x, b1z] = L(70, -10), [b2x, b2z] = L(70, 10), [b3x, b3z] = L(1, -13), [b4x, b4z] = L(22, 130);
        banner(b1x, Y(19 + 3 + 7), b1z); banner(b2x, Y(19 + 3 + 7), b2z); banner(b3x, Y(46 + 5.5), b3z); banner(b4x, Math.min(top, gmin(b4x, b4z, 7.5 * S) - 3 + 11 * S) + (16 + 3 + 4.5) * S, b4z);
        // the causeway: a stone ramp from the gate down to the glen, then the road along the shore to Glenfinnan
        // a stone causeway on arched piers falling from the gate to the glen
        const ramp = hlSpline([L(76, 0), L(96, -30), L(98, -70), L(104, -100)], 9), RL = ramp.length - 1; let rd0 = 0;
        const ry = ramp.map(([x, z], k) => { if (k) rd0 += Math.hypot(x - ramp[k - 1][0], z - ramp[k - 1][1]); return Math.max(HG(x, z) + .5, top + .3 - rd0 * .3); }); // falls at about 1 in 3 until it meets the ground
        // spans of about 15 m: an arched span where the deck stands high, solid masonry where it is low
        const cparts = []; let k0 = 0;
        const ext = (sh, depth, off, rt, mx, mz) => { const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 8 }); g.translate(0, 0, off - depth / 2); g.rotateY(rt); g.translate(mx, 0, mz); cparts.push(g); };
        for (let k = 1; k <= RL; k++) {
          const [ax, az] = ramp[k0], [bx, bz] = ramp[k], ch0 = Math.hypot(bx - ax, bz - az); if (ch0 < 11 && k < RL) continue;
          const ch = ch0 + 1.2, mx = (ax + bx) / 2, mz = (az + bz) / 2, rt = Math.atan2(bx - ax, bz - az) - Math.PI / 2, ya = ry[k0], yb = ry[k], gm = Math.min(HG(ax, az), HG(bx, bz), HG(mx, mz)) - 3, ro = (ch0 - 5.5) / 2, spring = Math.min(ya, yb) - 2.4 - ro;
          const arch = spring - gm > 3, sh = new THREE.Shape(); // the deck slopes from ya to yb across the span
          if (arch) { sh.moveTo(-ch / 2, gm); sh.lineTo(-ro, gm); sh.lineTo(-ro, spring); sh.absarc(0, spring, ro, Math.PI, 0, true); sh.lineTo(ro, gm); sh.lineTo(ch / 2, gm); sh.lineTo(ch / 2, yb); sh.lineTo(-ch / 2, ya); sh.closePath(); }
          else { sh.moveTo(-ch / 2, gm); sh.lineTo(ch / 2, gm); sh.lineTo(ch / 2, yb); sh.lineTo(-ch / 2, ya); sh.closePath(); }
          ext(sh, 5 * S, 0, rt, mx, mz);
          const pp = new THREE.Shape(); pp.moveTo(-ch / 2, ya - .2); pp.lineTo(ch / 2, yb - .2); pp.lineTo(ch / 2, yb + 1.3); pp.lineTo(-ch / 2, ya + 1.3); pp.closePath(); // parapets
          for (const sd of [-1, 1]) ext(pp, .8, sd * (2.5 * S - .4), rt, mx, mz);
          k0 = k;
        }
        W.geo(mergeGeometries(cparts.map(g => { const h = g.index ? g.toNonIndexed() : g; for (const a of Object.keys(h.attributes)) if (a !== 'position') h.deleteAttribute(a); return h; })), 'stone', HARL2);
        const road = hlSpline([L(104, -100), hlCL(300, -260), hlCL(440, -200), [-4100, -2640], [-4000, -2860]], 14).map(([x, z]) => [x, HG(x, z) + .5, z]);
        hlRibbon(W, road, 6, 0x7a7264);
      }
      for (const g of corbels) W.geo(g, 'stone', DRESS);
      // outworks: a ruined tower house and two watch towers on the knolls round the castle, as in the concept art's layered castles
      { const spots = [];
        const cand = [];
        for (let k = 0; k < 900; k++) {
          const a = k * 2.39996, d = 480 + (k % 37) / 37 * 700, x = HLC.x + Math.sin(a) * d, z = HLC.z + Math.cos(a) * d, g = W.height(x, z);
          if (g < 50 || g > 420 || W.slopeAt(x, z) > .32 || hlLoch(x, z)[0] < 60 || hlNearV(x, z, 60)) continue;
          let rel = 0; for (const [dx, dz] of [[90, 0], [-90, 0], [0, 90], [0, -90]]) rel += g - W.height(x + dx, z + dz); // knolls: higher than the ground round them
          cand.push([x, z, g, rel]);
        }
        cand.sort((a, b) => b[3] - a[3]);
        for (const q of cand) if (spots.length < 3 && !spots.some(([sx, sz]) => Math.hypot(sx - q[0], sz - q[1]) < 450)) spots.push(q);
        spots.forEach(([x, z, g0], i) => {
          const rot = face + i * .7, c = Math.cos(rot), s = Math.sin(rot), g = gmin(x, z, 7) - 2, ruin = i === 0, w = ruin ? 13 : 9, h = ruin ? 22 : 17;
          if (ruin) { // roofless tower house: four walls of uneven height and a broken curtain stub
            for (const [ox, oz, lx, lz, hh] of [[-w / 2, 0, 1.6, w, h], [w / 2, 0, 1.6, w, h * .7], [0, -w / 2, w, 1.6, h * .85], [0, w / 2, w, 1.6, h * .55]])
              W.add('box', 'stone', x + c * ox + s * oz, g + hh / 2, z - s * ox + c * oz, lx, hh, lz, rot, i % 2 ? HARL2 : 0x6e6b64, false);
            for (let k = 0; k < 3; k++) W.add('box', 'stone', x + c * (w / 2 + 8 + k * 9), g + 2.5 - k * .6, z - s * (w / 2 + 8 + k * 9), 9, 5 - k, 1.6, rot, 0x6e6b64, false);
            for (let k = 0; k < 2; k++) W.add('box', 'stone', x + s * (w / 2 + .1), g + 7 + k * 6, z + c * (w / 2 + .1), 1, 2.4, .6, rot, DARK, false);
          } else { // a square watch tower with a corbelled, crenellated parapet and a cap-house
            W.add('box', 'stone', x, g + h / 2, z, w, h, w, rot, HARL, false);
            W.add('box', 'stone', x, g + h + .5, z, w + 1.6, 1, w + 1.6, rot, DRESS, false);
            for (let k = 0; k < 12; k++) { const t = k / 12 * 4, sd = Math.floor(t), f = t - sd, du = [[-1, -1 + 2 * f], [-1 + 2 * f, 1], [1, 1 - 2 * f], [1 - 2 * f, -1]][sd], hw = w / 2 + .5; W.add('box', 'stone', x + c * du[0] * hw + s * du[1] * hw, g + h + 1.8, z - s * du[0] * hw + c * du[1] * hw, 1.3, 1.8, 1.3, rot, HARL2, false); }
            W.add('box', 'stone', x - c * 1.5, g + h + 3, z + s * 1.5, 4, 5, 4, rot, HARL2, false); roofs.push([x - c * 1.5, g + h + 5.5, z + s * 1.5, 4.4, 2.6, 4.6, rot, SLATE]);
            for (let k = 0; k < 3; k++) W.add('box', k === 1 ? 'emis' : 'stone', x + s * (w / 2 + .05), g + 4 + k * 4.5, z + c * (w / 2 + .05), 1, 2, .5, rot, k === 1 ? LIT : DARK, false);
            W.add('box', 'stone', x + c * (w / 2 + 3), g + 1.8, z - s * (w / 2 + 3), 6, 3.6, 1.4, rot, 0x6e6b64, false);
          }
          W.collider({ type: 'box', x, y: g + h / 2, z, hx: w / 2, hy: h / 2, hz: w / 2, rot });
        });
        W.hlOutworks = spots.map(([x, z]) => [Math.round(x), Math.round(z)]);
      }
    }

    // ---------- the Glenfinnan Monument at the head of the loch: a round tower, a parapet and the figure on top ----------
    { const [x, z] = P.monument, g = Math.max(2, W.height(x, z));
      W.add('cyl', 'stone', x, g + 4, z, 9.5, 8, 9.5, 0, 0x8a857a); // the base
      W.add('cyl', 'stone', x, g + 13, z, 7, 18, 7, 0, 0x9a948a);
      W.add('cylLo', 'stone', x, g + 22.5, z, 8.6, 1.6, 8.6, 0, 0x7a746a, false);
      for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; W.add('box', 'stone', x + Math.cos(a) * 4, g + 24, z + Math.sin(a) * 4, 1.2, 1.6, .6, -a, 0x7a746a, false); }
      W.add('cylLo', 'stone', x, g + 24.5, z, 1.6, 2.4, 1.6, 0, 0x5a5a5a, false); W.add('cylLo', 'stone', x, g + 27, z, 1.2, 2.8, 1.2, 0, 0x4a4a4a, false); W.add('sphere', 'stone', x, g + 28.9, z, 1, 1, 1, 0, 0x4a4a4a, false);
      // the visitor centre: a long low building with a turf-green roof on the flat behind the monument
      let vs = null; for (let k = 1; k < 200 && !vs; k++) { const a = k * 2.4, d = 120 + Math.sqrt(k) * 30, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (okLand(px, pz, .08)) vs = [px, pz]; }
      if (vs) { const [vx, vz] = vs, vr = contour(vx, vz), c = Math.cos(vr), s = Math.sin(vr), vg = Math.min(HG(vx, vz), HG(vx + c * 20, vz - s * 20), HG(vx - c * 20, vz + s * 20)) - 1;
        W.add('box', 'stone', vx, vg + 3, vz, 40, 6, 14, vr, 0x9a9282); roofs.push([vx, vg + 6, vz, 41, 2.4, 15, vr, 0x4e5a3a]); }
    }

    // ---------- the West Highland line: Corpach - Loch Eil - the Glenfinnan Viaduct - the station - Lochailort ----------
    { const TR = { east: [[1352, -11500], [916, -11416], [775, -11348], [7, -10372], [-281, -9560], [-303, -9096], [-434, -8711], [-482, -8181], [-852, -7768], [-999, -7449], [-1312, -7010], [-1385, -6841], [-1797, -6500],
        [-2362, -5902], [-2511, -5827], [-2808, -5774], [-2819, -5593], [-2627, -5276], [-2627, -5127], [-2705, -4961], [-2829, -4815], [-3278, -4494], [-3305, -4367], [-3137, -3970], [-3137, -3831], [-3312, -3561], [-3598, -3350]],
        west: [[-4130, -2970], [-4390, -2468], [-4686, -1888], [-4810, -972], [-4885, -726], [-5232, -421], [-5643, 312], [-5893, 917], [-6160, 1414], [-6713, 2248], [-6850, 2881], [-6687, 3143], [-6700, 3518]] };
      // the viaduct: 21 semicircular arches on a curve of about 240 m radius across the Finnan, concave toward the loch
      const V = [-3925, -3295], fl = [.64, .77], R = 240, N = 21, span = 18.2, half = N * span / 2 / R;
      const C = [V[0] + fl[0] * R, V[1] + fl[1] * R], a0 = Math.atan2(-fl[0], -fl[1]);
      const arcAt = a => [C[0] + Math.sin(a) * R, C[1] + Math.cos(a) * R];
      const A0 = arcAt(a0 - half), A1 = arcAt(a0 + half), dEast = p => Math.hypot(p[0] + 2600, p[1] + 3950), sg = dEast(A0) < dEast(A1) ? 1 : -1; // walk east -> west
      const angs = []; for (let k = 0; k <= N; k++) angs.push(a0 - sg * half + sg * 2 * half * k / N);
      let gmin = 1e9; for (const a of angs) gmin = Math.min(gmin, HG(...arcAt(a)));
      const deck = Math.max(gmin + 31, Math.max(HG(...A0), HG(...A1)) + 13), CON = 0x64625e, CON2 = 0x585652; // grey mass concrete
      const parts = [];
      for (let k = 0; k < N; k++) {
        const p0 = arcAt(angs[k]), p1 = arcAt(angs[k + 1]), mx = (p0[0] + p1[0]) / 2, mz = (p0[1] + p1[1]) / 2, ch = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), rot = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]) - Math.PI / 2;
        const gm = Math.min(HG(...p0), HG(...p1), HG(mx, mz)) - 3, ro = (ch - 3.2) / 2, spring = deck - 2.6 - ro;
        const sh = new THREE.Shape();
        if (spring - gm > 4) { sh.moveTo(-ch / 2, spring); sh.lineTo(-ro, spring); sh.absarc(0, spring, ro, Math.PI, 0, true); sh.lineTo(ch / 2, spring); sh.lineTo(ch / 2, deck); sh.lineTo(-ch / 2, deck); sh.closePath(); }
        else { sh.moveTo(-ch / 2, gm); sh.lineTo(ch / 2, gm); sh.lineTo(ch / 2, deck); sh.lineTo(-ch / 2, deck); sh.closePath(); }
        const g = new THREE.ExtrudeGeometry(sh, { depth: 6.4, bevelEnabled: false, curveSegments: 10 }); g.translate(0, 0, -3.2); g.rotateY(rot); g.translate(mx, 0, mz); parts.push(g);
        // parapets
        const nx = Math.sin(rot), nz = Math.cos(rot); // the box's local z after the turn
        for (const sd of [-1, 1]) W.add('box', 'stone', mx + nx * sd * 3.1, deck + .6, mz + nz * sd * 3.1, ch + .2, 1.3, .45, rot, CON2, false);
      }
      // tapered piers from the ground to the springing
      for (let k = 0; k <= N; k++) {
        const [x, z] = arcAt(angs[k]), g = HG(x, z) - 3, h = deck - 2.6 - (span - 3.2) / 2 - g; if (h < 3) continue;
        const pg = new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2 * 1.0, 1, 4, 1); pg.rotateY(Math.PI / 4);
        const tp = 1 - Math.min(.35, h / 140); // a slight batter: wider at the foot
        pg.scale(1, h, 1); const pos = pg.attributes.position; for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / h + .5, s = 1 + (1 - y) * (1 / tp - 1); pos.setX(i, pos.getX(i) * 3.4 * s); pos.setZ(i, pos.getZ(i) * 6.6 * s); }
        const rot = Math.atan2(...(() => { const a = arcAt(angs[Math.min(N, k + 1)]), b = arcAt(angs[Math.max(0, k - 1)]); return [a[0] - b[0], a[1] - b[1]]; })()) - Math.PI / 2;
        pg.rotateY(rot); pg.translate(x, g + h / 2, z); parts.push(pg);
      }
      W.geo(mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g).map(g => { for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k); return g; })), 'stone', CON);
      W.collider({ type: 'box', x: V[0], y: (gmin + deck) / 2, z: V[1], hx: 150, hy: (deck - gmin) / 2, hz: 8, rot: Math.atan2(fl[0], fl[1]) + Math.PI / 2 });
      // the whole line as one path: Corpach -> east approach -> viaduct -> west approach -> station -> Lochailort
      const arcPts = angs.map(a => arcAt(a));
      const eastS = hlSpline(TR.east, 20), westS = hlSpline(TR.west, 20);
      const line = [...eastS.map(p => [...p, 0]), ...hlSpline(arcPts, 9).map(p => [...p, 1]), ...westS.map(p => [...p, 0])];
      // heights: on the deck across the viaduct, easing to the ground over 300 m at each end (an embankment), else just above the ground
      const iv = line.map(p => p[2]), on = [];
      let d0 = 0; const dist = line.map((p, i) => i ? (d0 += Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1])) : 0);
      const vi0 = iv.indexOf(1), vi1 = iv.lastIndexOf(1);
      const track = line.map(([x, z, onV], i) => {
        const g = HG(x, z) + .5; if (onV) return [x, deck + .3, z];
        const dd = i < vi0 ? dist[vi0] - dist[i] : dist[i] - dist[vi1], t = smooth(0, 320, dd);
        return [x, Math.max(g, lerp(deck + .3, g, t)), z];
      });
      // drop crude kinks where the spline meets the viaduct: keep the path monotone
      for (const run of hlRuns(track, ([x, y, z]) => y > deck - 1 || W.height(x, z) > 1.5)) { // not across open water
        hlRibbon(W, run.map(([x, y, z]) => [x, y - .15, z]), 3.6, 0x56663c, 'stone', k => 3 + Math.max(0, run[k][1] - HG(run[k][0], run[k][2])) * 1.6); // the embankment, grassed over, its banks at about 1 in 1.6
        hlRibbon(W, run, 3.2, 0x8a8070, 'stone'); // a narrow ballast bed in grey-brown
        for (const o of [-.72, .72]) hlRibbon(W, run.map(([x, y, z]) => [x, y + .16, z]), .28, 0x3a3430, 'metal', 0, o);
        hlRibbon(W, run.map(([x, y, z]) => [x, y + .08, z]), 2, 0x6a5c4e, 'stone'); } // the sleepers' dark band between the rails
      // Glenfinnan station: a platform, the station building and a signal box, about 900 m west of the viaduct
      { let k = vi1; while (k < track.length - 1 && dist[k] - dist[vi1] < 900) k++;
        const [x, y, z] = track[k], [x2, , z2] = track[Math.min(track.length - 1, k + 3)], rot = Math.atan2(x2 - x, z2 - z) - Math.PI / 2, nx = Math.sin(rot), nz = Math.cos(rot);
        for (const [o, ln] of [[5, 110], [-5, 80]]) { const px = x + nx * o, pz = z + nz * o, g = Math.min(HG(px, pz), HG(px + Math.cos(rot) * ln / 2, pz - Math.sin(rot) * ln / 2), HG(px - Math.cos(rot) * ln / 2, pz + Math.sin(rot) * ln / 2)) - 2; W.add('box', 'stone', px, (g + y + .6) / 2, pz, ln, y + .6 - g, 5, rot, 0x8a8478, false); }
        W.add('box', 'building', x + nx * 12, y + 2.5, z + nz * 12, 18, 6, 8, rot, 0xd8d0c0); roofs.push([x + nx * 12, y + 5.5, z + nz * 12, 19, 3, 9, rot, SLATE]);
        const sx = x + Math.cos(rot) * 50 + nx * -10, sz = z - Math.sin(rot) * 50 + nz * -10; W.add('box', 'building', sx, y + 3, sz, 6, 6, 4, rot, 0x8a3a2a); roofs.push([sx, y + 6, sz, 6.6, 2, 4.6, rot, SLATE]);
        W.hlStation = [Math.round(x), Math.round(z)]; }
      W.hlViaduct = [V[0], V[1], Math.round(deck)];
      // the train: a black engine and tender, six maroon coaches, a white plume; it runs west over the viaduct and comes round again
      { const i0 = Math.max(0, vi0 - 140), i1 = Math.min(track.length - 1, vi1 + 110), path = track.slice(i0, i1 + 1), cum = [0];
        for (let k = 1; k < path.length; k++) cum.push(cum[k - 1] + Math.hypot(path[k][0] - path[k - 1][0], path[k][2] - path[k - 1][2]));
        const TL = cum[cum.length - 1];
        const at = s => { s = Math.max(0, Math.min(TL - .01, s)); let k = 1; while (k < cum.length - 1 && cum[k] < s) k++; const t = (s - cum[k - 1]) / (cum[k] - cum[k - 1] || 1), A = path[k - 1], B = path[k]; return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t, Math.atan2(B[0] - A[0], B[2] - A[2])]; };
        const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: .6, metalness: .2 });
        const loco = new THREE.Group(), boiler = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 9, 12), mat(0x161616)); boiler.rotation.x = Math.PI / 2; boiler.position.set(0, 2.6, 1); loco.add(boiler);
        const cab = new THREE.Mesh(new THREE.BoxGeometry(3, 3.6, 3), mat(0x161616)); cab.position.set(0, 2.8, -4.5); loco.add(cab);
        const fr = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1, 13), mat(0x7a1a1a)); fr.position.set(0, 1.1, -.5); loco.add(fr);
        const chim = new THREE.Mesh(new THREE.CylinderGeometry(.5, .6, 1.6, 8), mat(0x111111)); chim.position.set(0, 4.3, 4.4); loco.add(chim);
        const tender = new THREE.Mesh(new THREE.BoxGeometry(2.9, 3, 7), mat(0x161616));
        const cars = [[loco, 14], [tender, 8]];
        for (let k = 0; k < 6; k++) { const g = new THREE.Group(), b = new THREE.Mesh(new THREE.BoxGeometry(2.9, 3.4, 19), mat(0x5e1620)); b.position.y = 2.4; g.add(b); const rf = new THREE.Mesh(new THREE.BoxGeometry(2.7, .5, 19), mat(0x3a3a3a)); rf.position.y = 4.3; g.add(rf); cars.push([g, 20]); }
        tender.position.y = 0; const tg = new THREE.Group(); tender.position.y = 2.1; tg.add(tender); cars[1][0] = tg;
        for (const [m] of cars) W.scene.add(m);
        // the steam: soft round sprites that swell, rise and thin out behind the chimney
        const stex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const cx = cv.getContext('2d'), gr = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
          gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.45, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
        const puffs = []; for (let k = 0; k < 12; k++) { const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: stex, color: 0xe8eaec, transparent: true, opacity: .4, depthWrite: false, fog: true })); W.scene.add(p); puffs.push(p); }
        const spd = 17, gap = 30, ph0 = cum[vi0 - i0] + 330; // the first crossing comes soon after the start
        W.animate((dt, t) => {
          const cyc = TL + 900, s0 = (t * spd + ph0) % cyc - 200; // the head; the train enters at the east end, leaves at the west end, then comes round again
          let off = 0;
          for (const [m, len] of cars) { const s = s0 - off - len / 2, vis = s > 1 && s < TL - 1; m.visible = vis; if (vis) { const [x, y, z, a] = at(s); m.position.set(x, y, z); m.rotation.y = a; } off += len + 1; }
          puffs.forEach((p, k) => { const age = (t * .5 + k / puffs.length) % 1, s = s0 - 4 - age * gap * 1.4; p.visible = s > 1 && s < TL - 1; if (!p.visible) return; const [x, y, z] = at(s); p.position.set(x, y + 6 + age * 22, z); p.scale.setScalar(5 + age * 22); p.material.opacity = .42 * (1 - age) * Math.min(1, age * 8); });
        });
      }
    }

    // ---------- the Finnan: a narrow river ribbon down the glen under the viaduct to the loch head ----------
    { const fp = hlSpline(FINNAN().map(([x, z]) => [x, z]), 15);
      let lastY = 1e9; const pts = fp.map(([x, z]) => { const y = Math.min(lastY, HG(x, z) + .7); lastY = y; return [x, Math.max(.5, y), z]; });
      const wm = new THREE.MeshStandardMaterial({ color: 0x2a3e48, roughness: .25, metalness: .1, normalMap: rippleNormals(), normalScale: new THREE.Vector2(.3, .3) });
      W.mats.hlRiver = wm; hlRibbon(W, pts, 16, 0x2a3e48, 'hlRiver'); }

    // ---------- Neptune's Staircase: the flight of eight locks on the canal at Banavie ----------
    { let best = null; for (let k = 0; k < 400; k++) { const a = k * 2.4, d = Math.sqrt(k) * 40, x = 1300 + Math.cos(a) * d, z = -10900 + Math.sin(a) * d; if (!okLand(x, z, .2) || W.onPad(x, z, 200) || hlNearV(x, z, -250)) continue; const sc = -Math.abs(W.height(x, z) - 25); if (!best || sc > best[2]) best = [x, z, sc]; }
      if (best) { const [x0, z0] = best, e = 40, gx = W.height(x0 + e, z0) - W.height(x0 - e, z0), gz = W.height(x0, z0 + e) - W.height(x0, z0 - e), up = Math.atan2(gx, gz), ux = Math.sin(up), uz = Math.cos(up), g0 = W.height(x0 - ux * 160, z0 - uz * 160);
        for (let k = 0; k < 8; k++) { const x = x0 + ux * (k - 4) * 38, z = z0 + uz * (k - 4) * 38, y = g0 + k * 2.6;
          W.add('box', 'stone', x, (Math.min(W.height(x, z), y) - 3 + y + .8) / 2, z, 16, y + .8 - Math.min(W.height(x, z), y) + 3, 40, up, 0x8a857a, false);
          W.add('box', 'stone', x, y + .82, z, 9, .2, 34, up, 0x2c4450, false);
          W.add('box', 'metal', x, y + 1.4, z + 0, 10, 1.2, .6, up, 0x2a2a2a, false); }
        W.hlLocks = [Math.round(x0), Math.round(z0)]; } }

    // ---------- the airfields: Nissen huts, a fuel shed, a fence line, stone dykes and the road to the village ----------
    for (const [bz, vil] of [[-11200, [1450, -10750]], [11200, [-1900, 10200]]]) {
      const sgn = Math.sign(bz);
      for (let k = 0; k < 8; k++) { // Nissen huts: big corrugated silver-grey half-barrels in two rows, with dark end walls
        const x = (k < 4 ? -1 : 1) * (585 + (k % 2) * 34), z = bz - sgn * 260 + (Math.floor(k / 2) % 2) * 70, g = W.height(x, z);
        const hg = new THREE.CylinderGeometry(9, 9, 42, 16, 1, false, 0, Math.PI); hg.rotateZ(Math.PI / 2); hg.rotateY(Math.PI / 2); hg.translate(x, g - .5, z); W.geo(hg, 'stone', 0xa4a8ac);
        for (const e of [-1, 1]) W.add('box', 'stone', x, g + 3.4, z + e * 21, 17.6, 7.2, .6, 0, 0x4e5052, false);
      }
      for (const sx of [-1, 1]) { // a big arched hangar each side and a two-storey watch office with a glazed top
        const x = sx * 700, z = bz - sgn * 60, g = W.height(x, z), hg = new THREE.CylinderGeometry(20, 20, 60, 20, 1, false, 0, Math.PI); hg.rotateX(Math.PI / 2); hg.rotateZ(Math.PI / 2); hg.translate(x, g - 1, z); W.geo(hg, 'stone', 0x9a9ea2);
        W.add('box', 'stone', x - sx * 30.5, g + 9, z, .8, 18, 36, 0, 0x3e4042, false);
        if (sx > 0) { const ox = 640, oz = bz + sgn * 120, og = W.height(ox, oz); W.add('box', 'building', ox, og + 4, oz, 18, 8, 14, 0, 0xd8d4c8); W.add('box', 'glass', ox, og + 9.5, oz, 8, 3, 8, 0, 0x6a7a86); W.add('box', 'stone', ox, og + 11.2, oz, 9, .5, 9, 0, 0x3a3c3e, false); }
      }
      for (let k = 0; k < 2; k++) { const x = k ? 640 : -640, z = bz + sgn * 250, g = W.height(x, z); W.add('box', 'stone', x, g + 4, z, 40, 8, 22, 0, 0x8e8c86); roofs.push([x, g + 8, z, 41, 3.4, 23, 0, 0x9a9ea2]); }
      for (let z = bz - 1100; z <= bz + 1100; z += 14) for (const x of [-540, 540]) { const g = W.height(x, z); W.add('box', 'metal', x, g + .9, z, .25, 1.8, .25, 0, 0x4a4640, false); if ((z - bz) % 28 === 0) W.add('box', 'metal', x, g + 1.3, z + 7, .1, .1, 14, 0, 0x5a5650, false); }
      for (const run of hlRuns(hlSpline([[sgn < 0 ? 520 : -520, bz], [(sgn < 0 ? 520 : -520) * 1.3 + (vil[0] - 0) * .3, bz + (vil[1] - bz) * .5], vil], 15), ([x, z]) => !W.onPad(x, z, 10) && W.height(x, z) > 2))
        hlRibbon(W, run.map(([x, z]) => [x, HG(x, z) + .45, z]), 7, 0x6e6a62);
    }
    // the A830 along the shore from Fort William to Corpach, Glenfinnan and the castle road
    { const rd = hlSpline(A830, 20)
      for (const run of hlRuns(rd, ([x, z]) => W.height(x, z) > 1.5 && !W.onPad(x, z, 10) && !hlNearC(x, z, 20))) hlRibbon(W, run.map(([x, z]) => [x, HG(x, z) + .45, z]), 7, 0x5e5c58); }
    instGeo(W, prism, 'stone', roofs);

    // ---------- forest: conifer plantations as closed masses of crowns, clumped ----------
    { const tr = rng(907), cols = [0x2e4834, 0x345038, 0x3a5840]; let nT = 0;
      for (let t = 0; t < 60000 && nT < 22000; t++) {
        const x0 = (tr() - .5) * 28000, z0 = (tr() - .5) * 28000, h0 = W.height(x0, z0);
        if (h0 < 8 || h0 > 360 || hlForest(x0, z0) < .6 || W.slopeAt(x0, z0) > .55 || W.onPad(x0, z0, 100) || hlNearV(x0, z0, 120) || hlNearC(x0, z0, 80)) continue;
        const nC = 7 + Math.floor(tr() * 7), a0 = tr() * 6.28, sp = 8 + tr() * 3;
        for (let j = 0; j < nC; j++) { const rr = sp * Math.sqrt(j + .3) * .9, a = a0 + j * 2.4, x = x0 + Math.cos(a) * rr + (tr() - .5) * 3, z = z0 + Math.sin(a) * rr + (tr() - .5) * 3, h = W.height(x, z), s = 9 + tr() * 5, tall = s * 2.3;
          if (h < 5) continue; W.add('pineL', 'tree', x, h + tall / 2 - 2, z, s, tall, s, tr() * 6.28, cols[Math.floor(tr() * 3)], false); nT++; }
      }
      // the woods where the cameras look: closed plantation blocks and pine on the glen sides round the viaduct and the castle
      let nP = 0;
      for (let t = 0; t < 90000 && nP < 17000; t++) {
        const [px, pz, pr] = HLP[Math.floor(tr() * HLP.length)], a = tr() * 6.283, d = pr * Math.sqrt(tr()), x0 = px + Math.cos(a) * d, z0 = pz + Math.sin(a) * d, h0 = W.height(x0, z0);
        if (h0 < 8 || h0 > 460 || hlPlant(x0, z0) < .32 || W.slopeAt(x0, z0) > .6 || W.onPad(x0, z0, 100) || hlNearV(x0, z0, 60) || hlNearC(x0, z0, 10) || hlLoch(x0, z0)[0] < 25) continue;
        const nC = 6 + Math.floor(tr() * 6), a0 = tr() * 6.28, sp = 7.5 + tr() * 2.5;
        for (let j = 0; j < nC; j++) { const rr = sp * Math.sqrt(j + .3) * .9, aa = a0 + j * 2.4, x = x0 + Math.cos(aa) * rr + (tr() - .5) * 3, z = z0 + Math.sin(aa) * rr + (tr() - .5) * 3, h = W.height(x, z), sc = 9 + tr() * 6, tall = sc * 2.3;
          if (h < 5) continue; W.add('pineL', 'tree', x, h + tall / 2 - 2, z, sc, tall, sc, tr() * 6.28, cols[Math.floor(tr() * 3)], false); nP++; }
      }
      W.hlStats.crowns = nT + nP; }

    // ---------- rock: grey outcrops and crag bands on the steep slopes, so the hills stop reading as smooth domes ----------
    { const rk = rng(4471), RC = [0x6a6864, 0x625f5a, 0x726f6a, 0x5a5854].map(c => new THREE.Color(c)); let nR = 0;
      const base = new THREE.IcosahedronGeometry(1, 0), bp = base.attributes.position, parts = [], up = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3(), qt = new THREE.Quaternion(), m4 = new THREE.Matrix4(), cc = new THREE.Color();
      for (let t = 0; t < 160000 && nR < 4200; t++) {
        const x0 = (rk() - .5) * 29000, z0 = (rk() - .5) * 29000, s0 = W.slopeAt(x0, z0), h0 = W.height(x0, z0);
        if (s0 < .3 || h0 < 40 || W.onPad(x0, z0, 150) || hlNearV(x0, z0, 50) || hlNearC(x0, z0, 1170)) continue; // none within 1.5 km of the castle (its close framings)
        // a band of 3-6 angular slabs along the contour, tilted to lie in the slope
        const rot = contour(x0, z0), c = Math.cos(rot), sn = Math.sin(rot), nb = 3 + Math.floor(rk() * 4), big = .7 + rk() * .9;
        for (let j = 0; j < nb; j++) { const o = (j - nb / 2) * 22 * big + (rk() - .5) * 8, x = x0 + c * o, z = z0 - sn * o, h = HG(x, z), e = 6;
          nrm.set(HG(x - e, z) - HG(x + e, z), 2 * e, HG(x, z - e) - HG(x, z + e)).normalize(); qt.setFromUnitVectors(up, nrm);
          const sx = (9 + rk() * 9) * big, sy = (3 + rk() * 4) * big, sz = (5 + rk() * 5) * big, g = base.clone(), p = g.attributes.position;
          for (let i = 0; i < p.count; i++) { const k = Math.round(bp.getX(i) * 7 + bp.getY(i) * 13 + bp.getZ(i) * 29), jj = .75 + (Math.sin(k * 12.9898 + nR) * 43758.5453 % 1 + 1) % 1 * .5; p.setXYZ(i, bp.getX(i) * sx * jj, Math.max(-.3, bp.getY(i)) * sy * jj, bp.getZ(i) * sz * jj); }
          g.rotateY(rot + (rk() - .5) * .6); g.applyQuaternion(qt); g.translate(x, h - sy * .15, z);
          // seat it in the ground: the underside goes 4 m into the drawn terrain and the top keeps clear of it, so a slab that
          // spans a fold of the 100 m terrain grid never stands proud as a thin shard or sinks into a bead
          for (let i = 0; i < p.count; i++) { const gx = p.getX(i), gz = p.getZ(i), gy = HG(gx, gz); p.setY(i, bp.getY(i) <= 0 ? gy - 4 : Math.max(p.getY(i), gy + sy * .35)); }
          cc.copy(RC[Math.floor(rk() * 4)]); const col = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) col.set([cc.r, cc.g, cc.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
          g.deleteAttribute('normal'); g.deleteAttribute('uv'); parts.push(g); nR++; }
      }
      const mg = mergeGeometries(parts); mg.computeVertexNormals(); W.geo(mg, 'rock', 0xffffff);
      W.hlStats.rocks = nR; }

    // ---------- hill fog: cloud wrapped round the summit of Ben Nevis (no fog sheets on the lochs: from the air they read as ice) ----------
    { const mr = rng(5150);
      // hill fog: a cap hugging the summit of Ben Nevis, and thin wisps on the next highest tops
      const tops = [];
      for (let x = -14500; x <= 14500; x += 500) for (let z = -14500; z <= 14500; z += 500) { const h = W.height(x, z); if (h < 700) continue; let pk = true; for (const [dx, dz] of [[500, 0], [-500, 0], [0, 500], [0, -500], [400, 400], [-400, -400], [400, -400], [-400, 400]]) if (W.height(x + dx, z + dz) > h) { pk = false; break; } if (pk) tops.push([x, z, h]); }
      tops.sort((a, b) => b[2] - a[2]);
      const caps = [], [bnx, bnz] = P.bennevis; let bh = 0, bx = bnx, bzz = bnz;
      for (let k = 0; k < 60; k++) { const x = bnx + (mr() - .5) * 900, z = bnz + (mr() - .5) * 900, h = W.height(x, z); if (h > bh) { bh = h; bx = x; bzz = z; } }
      for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283 + mr() * .4, rr = 140 + mr() * 300, w = 260 + mr() * 180; caps.push([bx + Math.cos(a) * rr, bh - 90 + mr() * 100, bzz + Math.sin(a) * rr, w, w * (.6 + mr() * .2), .26]); }
      for (let k = 0; k < 3; k++) caps.push([bx + (mr() - .5) * 120, bh + 10 + k * 25, bzz + (mr() - .5) * 120, 300 + mr() * 100, 170 + mr() * 50, .3]);
      W.mist(caps, { lit: 0xe6eaee, shade: 0xa0aab6, pulse: .04, rate: .1, drift: .015, near: 300 });
      W.hlStats.mist = caps.length;
    }
    riverBoats(W, { pts: HLL.shiel.slice(1, 14) }, 5, 38, 'skiff');
  },
};
function TRW() { return [[-4390, -2468], [-4686, -1888], [-4810, -972], [-5232, -421], [-5643, 312], [-5893, 917], [-6160, 1414]]; }

export const REAL_STAGES = [
  { id: 'kashmir', name: 'Kashmir · Line of Control', place: 'Jhelum valley, Srinagar to Muzaffarabad · real terrain at 1:5.7',
    blurb: 'Real Himalayan ground: the Vale of Kashmir with Dal and Wular lakes, the Jhelum gorge past Baramulla and Uri, the Haji Pir heights and the fenced Line of Control with posts on both sides. Srinagar AFS against Muzaffarabad.',
    sectors: ['Sector 1 Pir Panjal', 'Sector 2 Haji Pir', 'Sector 3 Uri gorge', 'Sector 4 Tithwal', 'Sector 5 Kazinag'], swatch: ['#1d4fa8', '#cfe0f2', '#6f9a46'], real: true },
  { id: 'kandahar', name: 'Kandahar', place: 'Arghandab valley, Afghanistan · real terrain at 1:2',
    blurb: 'Kandahar Airfield, Highway 1 and the old city with the Shrine of the Cloak, the rock ridges of Chehel Zina, and the Arghandab green zone of orchards, vineyards and walled qalats.',
    sectors: ['Sector 1 Panjwai', 'Sector 2 Green zone', 'Sector 3 Old city', 'Sector 4 Baba Wali', 'Sector 5 Tarnak'], swatch: ['#2a62b8', '#e0d8c8', '#c4a274'], real: true },
  { id: 'london', name: 'London 1940', place: 'Thames, the Blitz · real terrain at 1:2',
    blurb: 'Dusk over the burning docks: barrage balloons on their cables, searchlights, St Paul\'s dome in the smoke, Parliament and Big Ben, and Tower Bridge to fly under. Biggin Hill against North Weald.',
    sectors: ['Sector 1 Westminster', 'Sector 2 The City', 'Sector 3 Isle of Dogs', 'Sector 4 Royal Docks', 'Sector 5 Dagenham'], swatch: ['#141c36', '#c8643a', '#5a5048'], real: true },
  { id: 'berlin', name: 'Berlin', place: 'The divided city · real terrain at 1:1.1',
    blurb: 'The Wall and its death strip cut the city in two. Thread the Fernsehturm, the Brandenburg Gate and the Reichstag, the wartime flak towers, Tempelhof\'s great arc and the Havel lakes. Schönefeld against Tegel.',
    sectors: ['Sector 1 Spandau', 'Sector 2 Tiergarten', 'Sector 3 Mitte', 'Sector 4 Kreuzberg', 'Sector 5 Treptow'], swatch: ['#34507a', '#c8d0d8', '#8a8278'], real: true },
  { id: 'highland', name: 'Highland Castle', place: 'Loch Shiel and Glenfinnan, Scotland · real terrain at 1:1.9',
    blurb: 'An original Scottish baronial castle on a crag above Loch Shiel, its harled tower house and curtain walls stepping down to the water; the curved Glenfinnan Viaduct with a steam train crossing, the monument at the head of the loch, pinewoods and mist in the glens, and Ben Nevis over Fort William and the sea lochs.',
    sectors: ['Sector 1 Loch Eil', 'Sector 2 Viaduct', 'Sector 3 Castle crag', 'Sector 4 Glen Finnan pinewood', 'Sector 5 Loch Shiel'], swatch: ['#34466a', '#c8c4bc', '#1c3222'], real: true },
];
export const REAL_DEFS = { kashmir, kandahar, london, berlin, highland };
