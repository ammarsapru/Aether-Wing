// Real-world stages: Kashmir, Kandahar, London and Berlin. The ground is real elevation data (geodata.js,
// built by tools/maps/build_maps.py) with rivers traced along the real valley floors; cities, landmarks and
// defences are placed at their real positions in the stage frame. Buildings keep their real size; the land is
// compressed (each stage lists its scale) so a whole theatre fits the 32 km battle area.
import * as THREE from 'three';
import { fbm, ridged, smooth, lerp, rng, hash } from './noise.js?v=101';
import { GEO } from './geodata.js?v=101';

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
function riverBoats(W, river, n, seed, kind = 'barge') {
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
      g.position.set(x, .2, z); g.rotation.y = Math.atan2(x2 - x, z2 - z);
    });
  }
}
// a bridge across the river nearest (x, z): deck, piers and optional towers
function bridge(W, f, x, z, o = {}) {
  const [, w, s] = f.riverT(x, z); if (!s) return null;
  const dx = s[2] - s[0], dz = s[3] - s[1], l = Math.hypot(dx, dz) || 1, t = clamp01(((x - s[0]) * dx + (z - s[1]) * dz) / (l * l));
  const cx = s[0] + dx * t, cz = s[1] + dz * t, rot = Math.atan2(dx, dz) + Math.PI / 2; // deck runs across the flow
  const L = w + 2 * (o.ramp ?? 90), deck = o.deck ?? 12, col = o.color ?? 0x8a8278;
  W.add('box', 'stone', cx, deck, cz, o.width ?? 22, 3, L, rot - Math.PI / 2, col);
  const n = o.piers ?? Math.max(2, Math.round(w / 45));
  for (let k = 1; k < n; k++) { const u = (k / n - .5) * w, px = cx + Math.sin(rot) * u, pz = cz + Math.cos(rot) * u; W.add('box', 'stone', px, deck / 2 - 4, pz, (o.width ?? 22) * 1.1, deck + 8, 7, rot - Math.PI / 2, col); }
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
const KS = { paddy: H(0x6f9a3a), paddy2: H(0x8aa446), mustard: H(0xb8b048), chinar: H(0x9a6a3a), meadow: H(0x6f9a46), forest: H(0x2c4a2c), forest2: H(0x3a5a34),
  rock: H(0x7a7468), rock2: H(0x9a948a), snow: H(0xf4f7fb), scree: H(0x8a8478), town: H(0x8e8276), road: H(0x5a5550) };
const kashmir = {
  pal: {
    sun: [.5, .55, -.65], sunCol: 0xfff1dc, sunInt: 2.5, hemiSky: 0xb8d2f0, hemiGround: 0x5c6a48, hemiInt: 1,
    zen: 0x1d4fa8, mid: 0x5d8fd6, hor: 0xcfe0f2, horSun: 0xffe6c4, fog: 0xc4d4e6, fogD: .000016,
    water: { deep: 0x1c5a6a, shallow: 0x4fa0a0, sky: 0xa9cbe8 }, cloud: { n: 26, alt: 2600, lit: 0xffffff, shade: 0xa4b4c8, mist: 14 }, night: 0, exposure: .98,
  },
  base: { style: 'modern', names: ['Srinagar Air Force Station', 'Muzaffarabad'] }, landRim: true,
  height(x, z) {
    const f = field('kashmir');
    let h = f.h(x, z);
    const rough = smooth(40, 400, h);
    h += (ridged(x * .0014, z * .0014, 5) - .42) * 150 * rough * smooth(150, 900, h) + (fbm(x * .006, z * .006, 3) - .5) * 18 * rough;
    return carve(f, x, z, h, { bank: 220 });
  },
  color(x, z, h, s, c) {
    if (h < 1.5) return c.copy(KS.road);
    const f = field('kashmir'), u = f.urban(x, z);
    if (h < 90 && s < .14) { // valley floor: paddies, mustard and saffron strips, chinar groves
      const k = hash(Math.floor(x / 95 + z / 260), Math.floor(z / 70 - x / 300));
      c.copy(k < .5 ? KS.paddy : k < .8 ? KS.paddy2 : k < .9 ? KS.meadow : k < .96 ? KS.mustard : KS.chinar);
      mix(c, c, KS.paddy2, fbm(x * .0015, z * .0015) - .3);
      if (u > .25) mix(c, c, KS.town, smooth(.25, .6, u) * .85);
      return mix(c, c, KS.forest2, smooth(60, 90, h));
    }
    const snowLine = 860 + fbm(x * .0007, z * .0007) * 240;
    mix(c, KS.forest, KS.forest2, fbm(x * .004, z * .004));
    if (h > 650) mix(c, c, KS.meadow, smooth(650, 820, h));
    if (s > .45) mix(c, c, KS.rock, smooth(.45, .8, s));
    if (h > 700) mix(c, c, KS.rock2, smooth(700, 900, h) * .8);
    if (h > snowLine - 120) mix(c, c, KS.snow, smooth(snowLine - 120, snowLine, h) * (1 - smooth(.9, 1.3, s)));
    return c;
  },
  tree(x, z, h, s, r) {
    if (h > 120 && h < 760 && s < .7 && r() < .75) return { type: 'cone', s: 13 + r() * 8, c: r() < .5 ? 0x24402a : 0x2e4c30 };
    if (h > 4 && h < 60 && s < .12 && r() < .12) return { type: 'blob', s: 16 + r() * 10, c: r() < .6 ? 0xb0521e : 0x6a8a32 }; // chinar and poplar groves
    return null;
  },
  treeCount: 11000,
  build(W) {
    const f = field('kashmir'), P = f.P, E = f.east, r = rng(901);
    // towns: pitched tin roofs (green, red, grey) over brick and timber
    const roofs = [0x3f6a4a, 0x8a3a2e, 0x6d737a, 0x4a5f78], walls = [0xb7a58c, 0x9a7a5c, 0xc8b8a0, 0x8a6a52];
    let n = 0;
    for (let a = -15000; a <= 15000; a += 70) for (let b = -15000; b <= 15000; b += 70) {
      const x = a + (r() - .5) * 30, z = b + (r() - .5) * 30, u = f.urban(x, z), rural = .018;
      if (r() > Math.max(u * .8, rural)) continue;
      const g = W.height(x, z); if (g < 3 || g > 140 || W.slopeAt(x, z) > .18) continue;
      if (f.riverT(x, z)[0] < 25) continue;
      const w = 12 + r() * 10, d = 9 + r() * 6, hh = 6 + r() * (u > .5 ? 9 : 4), rot = E + Math.floor(r() * 4) * Math.PI / 2 + (r() - .5) * .3, k = Math.floor(r() * 4);
      W.add('box', 'building', x, g + hh / 2 - 2, z, w, hh + 4, d, rot, walls[k], false);
      gable(W, x, g + hh, z, w * 1.1, d * 1.15, 3 + r() * 2, rot, roofs[Math.floor(r() * 4)]);
      if (++n > 9000) break;
    }
    // Dal Lake houseboats and shikaras
    { const [lx, lz, rx, rz, a] = f.G.lakes[0];
      for (let k = 0; k < 60; k++) {
        const t = r() * Math.PI * 2, q = .82 + r() * .12, u = Math.cos(t) * rx * q, v = Math.sin(t) * rz * q, c = Math.cos(a), s = Math.sin(a);
        const x = lx + u * c + v * s, z = lz - u * s + v * c;
        if (W.height(x, z) > -1) continue;
        W.add('box', 'stone', x, 2.2, z, 5, 4, 26, t, 0x7a5232, false); gable(W, x, 4.2, z, 24, 5.5, 2.4, t + Math.PI / 2, 0x5a3a24);
      }
    }
    // Hari Parbat fort on its hill, Shankaracharya temple on Takht-e-Sulaiman
    { const [x, z] = P.harip, g = W.height(x, z);
      for (let k = 0; k < 4; k++) { const a = E + k * Math.PI / 2; W.add('box', 'stone', x + Math.cos(a) * 60, g + 8, z - Math.sin(a) * 60, 120, 16, 6, a + Math.PI / 2, 0xb8a888); W.add('cyl', 'stone', x + Math.cos(a + .785) * 85, g + 11, z - Math.sin(a + .785) * 85, 14, 22, 14, 0, 0xa89878); }
      W.add('box', 'stone', x, g + 12, z, 30, 24, 22, E, 0xc0b090);
    }
    { const [x, z] = P.shankar, g = W.height(x, z);
      W.add('cyl', 'stone', x, g + 6, z, 26, 12, 26, 0, 0x9a8a78); W.add('cone', 'stone', x, g + 22, z, 16, 22, 16, 0, 0x7a6a5a);
    }
    // Jhelum bridges (kadals) in Srinagar, and the bridges at Baramulla, Uri and Muzaffarabad
    { const [sx, sz] = P.srinagar;
      const near = f.segs.filter(s => s[5] === 'Jhelum' && Math.hypot(s[0] - sx, s[1] - sz) < 1500);
      near.forEach((s, i) => { if (i % 2 === 0) bridge(W, f, s[0], s[1], { deck: 9, ramp: 30, width: 12, piers: 3, color: 0x8a7a68 }); });
      for (const k of ['baramulla', 'uri', 'muzaffarabad', 'chakothi']) bridge(W, f, P[k][0], P[k][1], { deck: 14, ramp: 40, width: 12, piers: 3, color: 0x7a7470 });
    }
    // The Line of Control: a double fence along the line with posts on the heights, each side's flag
    { const L = f.G.loc, posts = [];
      for (let k = 0; k + 1 < L.length; k++) {
        const [ax, az] = L[k], [bx, bz] = L[k + 1], len = Math.hypot(bx - ax, bz - az), rot = Math.atan2(bx - ax, bz - az);
        for (let d = 0; d < len; d += 60) {
          const x = ax + (bx - ax) * d / len, z = az + (bz - az) * d / len, g = W.height(x, z);
          if (g < 2) continue;
          for (const o of [-6, 6]) W.add('cylLo', 'metal', x + Math.cos(rot) * o, g + 2.5, z - Math.sin(rot) * o, .5, 5, .5, 0, 0x6a6a62, false);
          W.add('box', 'metal', x, g + 4.2, z, 1, .3, 60, rot, 0x8a8a80, false);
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
    // Uri: the hydro dam and its barrage; Haji Pir and Gulmarg huts
    { const [x, z] = P.uri; bridge(W, f, x + 900, z - 500, { deck: 18, ramp: 20, width: 30, piers: 5, color: 0x9a948a }); }
    { const [x, z] = P.gulmarg; for (let k = 0; k < 14; k++) { const a = k * 2.4, px = x + Math.cos(a) * (80 + k * 30), pz = z + Math.sin(a) * (80 + k * 30), g = W.height(px, pz); W.add('box', 'building', px, g + 4, pz, 14, 8, 10, a, 0x8a5a3a, false); gable(W, px, g + 8, pz, 15, 11, 4, a, 0x3f6a4a); } }
    // Muzaffarabad: the red fort on the Neelum
    { const [x, z] = P.muzaffarabad, g = W.height(x + 260, z + 160);
      for (let k = 0; k < 4; k++) { const a = E + k * Math.PI / 2; W.add('box', 'stone', x + 260 + Math.cos(a) * 45, g + 7, z + 160 - Math.sin(a) * 45, 90, 14, 6, a + Math.PI / 2, 0x9a4a38); }
    }
    // artillery and radar on the ridges behind each side, and a mosque dome in each big town
    for (const k of ['srinagar', 'baramulla', 'muzaffarabad']) { const [x, z] = P[k], g = W.height(x + 120, z + 80); W.add('box', 'stone', x + 120, g + 8, z + 80, 30, 16, 30, E, 0xe8e4dc); W.add('sphere', 'stone', x + 120, g + 20, z + 80, 22, 20, 22, 0, 0xeaeaea); W.add('cylLo', 'stone', x + 140, g + 24, z + 100, 4, 48, 4, 0, 0xeaeaea); }
    riverBoats(W, f.G.rivers[0], 10, 33, 'skiff');
  },
};

// ====================================================================================
// KANDAHAR · the city, the Arghandab green zone and the airfield
// ====================================================================================
const KD = { sand: H(0xd2b88c), sand2: H(0xc4a274), dust: H(0xe0cba0), rock: H(0x8a6e56), rock2: H(0x6a5444), green: H(0x5a7a32), green2: H(0x8a8a48), vine: H(0x748a46),
  mud: H(0xb89a70), city: H(0xb49870), road: H(0x55504a), wadi: H(0xc8b490) };
const kandahar = {
  pal: {
    sun: [-.45, .68, -.5], sunCol: 0xfff0d6, sunInt: 2.7, hemiSky: 0xc6d8ee, hemiGround: 0xb8966a, hemiInt: .95,
    zen: 0x2a62b8, mid: 0x6a9ad6, hor: 0xe0d8c8, horSun: 0xfff0d8, fog: 0xd8cdb8, fogD: .000019,
    water: { deep: 0x4a5a48, shallow: 0x7a8a68, sky: 0xb8c8d8 }, cloud: { n: 5, alt: 3200, lit: 0xffffff, shade: 0xc8c0b0 }, night: 0, exposure: .97,
  },
  base: { style: 'fob', names: ['Kandahar Airfield', 'Arghandab strip'] }, landRim: true,
  height(x, z) {
    const f = field('kandahar');
    let h = f.h(x, z);
    const rock = smooth(30, 140, h);
    h += (ridged(x * .0022, z * .0022, 4) - .4) * 60 * rock * rock;
    // wadis and low dunes on the open desert
    h += (fbm(x * .0018, z * .0018, 3) - .5) * 18 * (1 - rock) + Math.pow(Math.abs(Math.sin(x * .0011 + z * .0006 + fbm(x * .0004, z * .0004) * 3)), 6) * 16 * (1 - rock) * smooth(.3, .6, fbm(x * .0002 + 7, z * .0002));
    return carve(f, x, z, h, { bank: 140 });
  },
  color(x, z, h, s, c) {
    const f = field('kandahar');
    if (h < 1.5) return c.copy(KD.mud);
    const [t] = f.riverT(x, z), u = f.urban(x, z);
    // irrigated green zone along the rivers: orchards, vineyards, wheat
    const gz = (1 - smooth(500, 1400, t + (fbm(x * .002, z * .002) - .5) * 600)) * (1 - smooth(40, 90, h));
    mix(c, KD.sand, KD.sand2, fbm(x * .003, z * .003) * 1.3 - .1);
    if (s > .2 || h > 60) mix(c, c, KD.rock, smooth(.2, .5, s) + smooth(60, 160, h) * .6);
    if (h > 200) mix(c, c, KD.rock2, smooth(200, 400, h) * .6);
    if (gz > 0) { const k = hash(Math.floor(x / 60 + z / 200), Math.floor(z / 45)); mix(c, c, k < .45 ? KD.green : k < .8 ? KD.vine : KD.green2, gz * (.85 + .15 * k)); }
    if (u > .2) mix(c, c, KD.city, smooth(.2, .5, u) * .9);
    const [rd] = f.lineD(ROADS_KD(), x, z); if (rd < 14) mix(c, c, KD.road, 1 - smooth(9, 14, rd));
    return c;
  },
  tree(x, z, h, s, r) {
    const [t] = field('kandahar').riverT(x, z);
    if (t > 0 && t < 1100 && h < 40 && r() < .9) return { type: 'blob', s: 7 + r() * 6, c: r() < .5 ? 0x4a6e2a : 0x5f7f34 };
    return null;
  },
  treeCount: 9000,
  build(W) {
    const f = field('kandahar'), P = f.P, E = f.east, r = rng(911);
    // mud-brick compounds: walled courtyards with flat roofs and domed rooms, dense in the city
    const mud = [0xc4a478, 0xb8966a, 0xceb088, 0xa88a62];
    let n = 0;
    for (let a = -15000; a <= 15000; a += 60) for (let b = -15000; b <= 15000; b += 60) {
      const x = a + (r() - .5) * 20, z = b + (r() - .5) * 20, u = f.urban(x, z), [t] = f.riverT(x, z);
      const rural = t > 60 && t < 1500 ? .045 : .004;
      if (r() > Math.max(u * .85, rural)) continue;
      const g = W.height(x, z); if (g < 3 || W.slopeAt(x, z) > .15) continue;
      const rot = E + (u > .4 ? 0 : (r() - .5) * .6), col = mud[Math.floor(r() * 4)], cw = 24 + r() * 16;
      const hh = 4 + r() * (u > .6 ? 6 : 2);
      W.add('box', 'stone', x, g + hh / 2 - 1, z, cw * .55, hh + 2, cw * .4, rot, col, false);
      if (r() < .3) W.add('sphere', 'stone', x, g + hh, z, cw * .25, cw * .2, cw * .25, 0, col, false);
      if (u < .7) { // compound walls (two sides drawn, the rest is the house)
        const c = Math.cos(rot), s = Math.sin(rot);
        W.add('box', 'stone', x + c * cw * .5, g + 1.2, z - s * cw * .5, 1.4, 3.4, cw, rot, col, false);
        W.add('box', 'stone', x - s * cw * .5, g + 1.2, z - c * cw * .5, cw, 3.4, 1.4, rot, col, false);
      }
      if (++n > 9000) break;
    }
    // qalats: square mud forts with corner towers in the green zone
    for (let k = 0; k < 60; k++) {
      const s = f.segs[Math.floor(r() * f.segs.length)], off = (r() < .5 ? -1 : 1) * (250 + r() * 900), dx = s[2] - s[0], dz = s[3] - s[1], l = Math.hypot(dx, dz) || 1;
      const x = s[0] - dz / l * off, z = s[1] + dx / l * off, g = W.height(x, z); if (g < 3 || W.slopeAt(x, z) > .15) continue;
      const q = 34 + r() * 20, rot = r() * Math.PI, c = Math.cos(rot), sn = Math.sin(rot);
      for (let e = 0; e < 4; e++) { const a = rot + e * Math.PI / 2; W.add('box', 'stone', x + Math.sin(a) * q / 2, g + 3.5, z + Math.cos(a) * q / 2, q, 7, 2.2, a, 0xb89468, false); }
      for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) W.add('cyl', 'stone', x + (u * c + v * sn) * q / 2, g + 5, z + (-u * sn + v * c) * q / 2, 7, 10, 7, 0, 0xb08c60, false);
      // grape-drying huts (kishmish khana) beside it
      W.add('box', 'stone', x + c * (q + 20), g + 4, z - sn * (q + 20), 9, 8, 30, rot, 0xc0a074, false);
    }
    // the Shrine of the Cloak and Ahmad Shah Durrani's mausoleum: turquoise domes and minarets; the old citadel
    { const [x, z] = P.kherqa, g = W.height(x, z);
      W.add('box', 'stone', x, g + 9, z, 44, 18, 44, E, 0xe8e0d0); W.add('cyl', 'stone', x, g + 22, z, 28, 10, 28, 0, 0x2aa0b8); W.add('sphere', 'stone', x, g + 32, z, 30, 30, 30, 0, 0x2ab0c8);
      W.add('cone', 'gold', x, g + 51, z, 3, 10, 3, 0, 0xffffff, false);
      for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) W.add('cylLo', 'stone', x + u * 30, g + 22, z + v * 30, 4, 44, 4, 0, 0xe4dccc);
      const x2 = x - 60, g2 = W.height(x2, z - 40);
      W.add('cyl', 'stone', x2, g2 + 10, z - 40, 34, 20, 34, 0, 0xe8e0d0); W.add('sphere', 'stone', x2, g2 + 26, z - 40, 26, 30, 26, 0, 0x2f8fc0);
    }
    { const [x, z] = P.arg, g = W.height(x, z), q = 300;
      for (let e = 0; e < 4; e++) { const a = E + e * Math.PI / 2; W.add('box', 'stone', x + Math.sin(a) * q / 2, g + 8, z + Math.cos(a) * q / 2, q, 16, 6, a, 0xa88a60); W.add('cyl', 'stone', x + Math.sin(a + .785) * q * .707, g + 11, z + Math.cos(a + .785) * q * .707, 18, 22, 18, 0, 0xa08458); }
    }
    // Chehel Zina: the forty steps cut up the ridge to the inscription
    { const [x, z] = P.chehelzina; for (let k = 0; k < 40; k++) { const px = x + k * 2.2, g = W.height(px, z); W.add('box', 'stone', px, g + .5, z, 2.4, 1, 6, 0, 0x8a7058, false); } }
    // Highway 1: a raised road with its traffic
    { const R = ROADS_KD();
      for (let k = 0; k + 1 < R.length; k++) { const [ax, az] = R[k], [bx, bz] = R[k + 1], L = Math.hypot(bx - ax, bz - az);
        for (let d = 0; d < L; d += 260) { const x = ax + (bx - ax) * d / L, z = az + (bz - az) * d / L, g = W.height(x, z); if (g > 1 && r() < .5) W.add('box', 'metal', x + (r() - .5) * 8, g + 1.6, z, 3, 3, 8, Math.atan2(bx - ax, bz - az), [0xe8e0d0, 0x2a6ab0, 0xc8402a, 0xd8b020][Math.floor(r() * 4)], false); }
      }
    }
    // the Arghandab bridge and the Dahla dam
    bridge(W, f, P.arghandab[0], P.arghandab[1], { deck: 10, ramp: 40, width: 14, piers: 4, color: 0x9a8a72 });
    { const [x, z] = P.dahla; bridge(W, f, x, z, { deck: 30, ramp: 10, width: 40, piers: 8, color: 0xa09a8a }); }
    // a few burning compounds
    fires(W, Array.from({ length: 6 }, () => { const x = P.city[0] + (r() - .5) * 6000, z = P.city[1] + (r() - .5) * 6000; return [x, W.height(x, z) + 2, z, 6 + r() * 4]; }), { puffs: 6, lit: 0x5a5048, shade: 0x2a2624 });
    riverBoats(W, f.G.rivers[0], 4, 34, 'skiff');
  },
};
let _roadsKd = null;
function ROADS_KD() { // Highway 1 from the east edge past the airfield, through the city and out west
  if (_roadsKd) return _roadsKd;
  const P = field('kandahar').P;
  return _roadsKd = [P.hwy_e, [P.kaf[0] - 1200, P.kaf[1] + 900], [P.city[0] - 400, P.city[1] - 600], P.city, [P.city[0] + 900, P.city[1] + 400], P.hwy_w];
}

// ====================================================================================
// LONDON · the Blitz, 1940: docks burning, barrage balloons, searchlights and the dome of St Paul's
// ====================================================================================
const LD = { brick: H(0x7a5a4a), brick2: H(0x6a5048), slate: H(0x4a4a50), street: H(0x3a3a3e), park: H(0x3e6a34), park2: H(0x4f7a3c), field: H(0x6a8a44), field2: H(0x8a9a50),
  wood: H(0x2e4a2a), chalk: H(0x9aa070), mud: H(0x5a5248), dock: H(0x4a4644), ash: H(0x3a3432) };
const londonBasins = () => {
  const P = field('london').P, E = field('london').east, a = E;
  const [wx, wz] = P.westindia, [rx, rz] = P.royaldocks, [sx, sz] = P.surrey;
  const c = Math.cos(a + Math.PI / 2), s = Math.sin(a + Math.PI / 2);
  return [[wx, wz, 450, 30, a], [wx + c * 80, wz - s * 80, 450, 30, a], [wx - c * 80, wz + s * 80, 380, 25, a], // West India Docks
    [rx, rz, 720, 50, a], [rx + c * 220, rz - s * 220, 640, 45, a], // Royal Victoria and Royal Albert
    [sx, sz, 260, 60, a + .4], [sx + 150, sz + 80, 180, 50, a + .4]]; // Surrey Commercial
};
let _ldB = null;
const london = {
  pal: {
    sun: [.62, .12, .78], sunCol: 0xff9a5a, sunInt: 1.5, hemiSky: 0x5a5a7a, hemiGround: 0x3a2a24, hemiInt: .85,
    zen: 0x141c36, mid: 0x3a3456, hor: 0xc8643a, horSun: 0xff8a3a, fog: 0x5a4a4a, fogD: .000028,
    water: { deep: 0x1a2028, shallow: 0x3a3a38, sky: 0x8a5a4a }, cloud: { n: 30, alt: 2300, lit: 0xc88a6a, shade: 0x2a2a36 }, night: .55, exposure: 1.05,
  },
  base: { style: 'ww2', names: ['RAF Biggin Hill', 'RAF North Weald'] },
  height(x, z) {
    const f = field('london');
    let h = f.h(x, z) + (fbm(x * .004, z * .004, 3) - .5) * 6;
    return carve(f, x, z, h, { bank: 90, quay: 4, basins: _ldB ??= londonBasins() });
  },
  color(x, z, h, s, c) {
    const f = field('london');
    if (h < 1.5) return c.copy(LD.mud);
    const u = f.urban(x, z);
    // open country on the hills: fields, hedges and woods (Epping Forest, the North Downs)
    const k = hash(Math.floor(x / 140 + z / 400), Math.floor(z / 110 - x / 500));
    c.copy(k < .35 ? LD.field : k < .6 ? LD.field2 : k < .8 ? LD.park2 : LD.wood);
    if (u > .15) { // streets of brick terraces with slate roofs, and the parks
      const g = Math.abs(((x + z * .3) % 120 + 120) % 120 - 60) > 52 || Math.abs(((z - x * .3) % 90 + 90) % 90 - 45) > 39;
      const park = fbm(x * .0012 + 4, z * .0012) > .66;
      tmp.copy(park ? LD.park : g ? LD.street : (hash(Math.floor(x / 40), Math.floor(z / 40)) < .5 ? LD.slate : LD.brick2));
      mix(c, c, tmp, smooth(.15, .45, u));
    }
    const [t] = f.riverT(x, z); if (t < 60) mix(c, c, LD.dock, 1 - smooth(10, 60, t));
    return c;
  },
  tree(x, z, h, s, r) {
    const f = field('london'), u = f.urban(x, z);
    if (u < .3 && h > 30 && fbm(x * .0011, z * .0011) > .52 && r() < .8) return { type: 'blob', s: 14 + r() * 8, c: r() < .5 ? 0x2e4a26 : 0x3a5a2e };
    if (u > .3 && fbm(x * .0012 + 4, z * .0012) > .68 && r() < .5) return { type: 'blob', s: 12 + r() * 6, c: 0x3a5a2e };
    return null;
  },
  treeCount: 7000,
  build(W) {
    const f = field('london'), P = f.P, E = f.east, NS = E + Math.PI / 2, r = rng(921), burning = [];
    // terraces, warehouses and the City: brick rows with slate gables, offices taller near St Paul's
    let n = 0;
    const [spx, spz] = P.stpauls;
    for (let a = -15000; a <= 15000; a += 64) for (let b = -15000; b <= 15000; b += 64) {
      const x = a + (r() - .5) * 16, z = b + (r() - .5) * 16, u = f.urban(x, z);
      if (r() > u * .95) continue;
      const g = W.height(x, z); if (g < 3 || W.slopeAt(x, z) > .2) continue;
      const [t] = f.riverT(x, z); if (t < 20) continue;
      const city = 1 - smooth(600, 2600, Math.hypot(x - spx, z - spz)), dock = t < 500 ? 1 : 0;
      const rot = (fbm(x * .0007, z * .0007) - .5) * 2.4 + E;
      if (dock && r() < .6) { // riverside warehouse
        const hh = 14 + r() * 14; W.add('box', 'building', x, g + hh / 2 - 2, z, 60, hh + 4, 30, rot, 0x6a4a3a, hh > 22); gable(W, x, g + hh, z, 60, 30, 5, rot, 0x3a3a3e);
        if (r() < .16) burning.push([x, g + hh, z, 12 + r() * 10]);
      } else if (city > .2 && r() < city) { // City offices and churches
        const hh = 16 + r() * 18 + city * 10; W.add('box', 'building', x, g + hh / 2 - 2, z, 30 + r() * 20, hh + 4, 24 + r() * 14, rot, [0xb8ab94, 0xa89a84, 0x8a7e70][Math.floor(r() * 3)], hh > 22);
        if (r() < .06) { W.add('box', 'stone', x + 14, g + 28, z, 7, 56, 7, rot, 0xc8bca4); W.add('pyr', 'stone', x + 14, g + 62, z, 7, 14, 7, rot, 0x6a6a68, false); }
      } else { // a terrace: a long brick row with a slate gable roof and chimney stacks
        const len = 40 + r() * 30, hh = 8 + r() * 4;
        W.add('box', 'building', x, g + hh / 2 - 2, z, len, hh + 4, 11, rot, [0x7a5444, 0x8a6250, 0x6a4a3e, 0x9a8a78][Math.floor(r() * 4)], false);
        gable(W, x, g + hh, z, len, 12, 3.2, rot, 0x3e4048);
      }
      if (r() < .006 * u) burning.push([x, g + 10, z, 9 + r() * 8]);
      if (++n > 11000) break;
    }
    // St Paul's Cathedral: nave and transepts, drum, dome, lantern and the two west towers
    { const [x, z] = P.stpauls, g = W.height(x, z), C = 0xd8d0bc;
      W.add('box', 'stone', x, g + 15, z, 150, 30, 36, E, C); W.add('box', 'stone', x, g + 15, z, 36, 30, 76, E, C);
      W.add('cyl', 'stone', x, g + 42, z, 48, 26, 48, 0, C); W.add('sphere', 'stone', x, g + 62, z, 46, 50, 46, 0, 0x8a9a92);
      W.add('cyl', 'stone', x, g + 90, z, 9, 12, 9, 0, C); W.add('cone', 'gold', x, g + 102, z, 6, 12, 6, 0, 0xffffff, false);
      for (const s of [-1, 1]) { const tx = x - Math.cos(E) * 68 + Math.sin(E) * s * 14, tz = z + Math.sin(E) * 68 + Math.cos(E) * s * 14; W.add('box', 'stone', tx, g + 32, tz, 12, 64, 12, E, C); W.add('pyr', 'stone', tx, g + 70, tz, 9, 12, 9, E, 0x8a9a92, false); }
      W.collider({ type: 'sphere', x, y: g + 62, z, hx: 24, hy: 24, hz: 24, rot: 0 });
    }
    // Houses of Parliament with Victoria Tower and the clock tower (Big Ben) on the river
    { const [x, z] = P.parliament, g = W.height(x + 40, z), C = 0xc8b48a;
      W.add('box', 'building', x + 40, g + 12, z, 30, 24, 260, NS, C);
      const [vx, vz] = [x + 40 - Math.sin(NS) * 120, z - Math.cos(NS) * 120]; W.add('box', 'stone', vx, g + 50, vz, 24, 100, 24, NS, C); W.add('pyr', 'stone', vx, g + 106, vz, 14, 12, 14, NS, 0x4a4a4a, false);
      const [bx, bz] = P.bigben, gb = W.height(bx, bz);
      W.add('box', 'stone', bx, gb + 30, bz, 12, 60, 12, NS, C);
      W.add('box', 'stone', bx, gb + 68, bz, 14, 16, 14, NS, C);
      for (let k = 0; k < 4; k++) { const a = NS + k * Math.PI / 2; W.add('cyl', 'emis', bx + Math.sin(a) * 7.2, gb + 68, bz + Math.cos(a) * 7.2, 9, .4, 9, 0, 0xfff0c0, false); }
      W.add('pyr', 'stone', bx, gb + 86, bz, 13, 20, 13, NS, 0x3e4a48);
      W.add('cylLo', 'gold', bx, gb + 98, bz, 1.2, 6, 1.2, 0, 0xffffff, false);
    }
    // Tower Bridge: two Gothic towers on piers, the high walkways and the bascule deck
    { const b = bridge(W, f, P.towerbridge[0], P.towerbridge[1], { deck: 11, ramp: 120, width: 20, piers: 2, color: 0x6a7a8a });
      if (b) { const { cx, cz, rot, w } = b, c = Math.sin(rot), s = Math.cos(rot);
        for (const k of [-1, 1]) {
          const tx = cx + c * k * w * .22, tz = cz + s * k * w * .22;
          W.add('box', 'stone', tx, 33, tz, 18, 66, 22, rot, 0xc8c0b0);
          for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) W.add('pyr', 'stone', tx + (u * s + v * c) * 0 + Math.cos(rot) * u * 8 + c * v * 9, 72, tz - Math.sin(rot) * u * 8 + s * v * 9, 5, 12, 5, rot, 0x4a5a5e, false);
          W.add('pyr', 'stone', tx, 74, tz, 12, 14, 12, rot, 0x4a5a5e, false);
        }
        for (const o of [-5, 5]) W.add('box', 'metal', cx + Math.cos(rot) * o, 44, cz - Math.sin(rot) * o, 3, 5, w * .44, rot, 0x5a7a9a);
        W.collider({ type: 'box', x: cx, y: 44, z: cz, hx: 8, hy: 3, hz: w * .22, rot });
      }
    }
    for (const k of ['londonbridge', 'blackfriars', 'westminsterbr']) bridge(W, f, P[k][0], P[k][1], { deck: 10, ramp: 40, width: 24, piers: 5, color: 0x9a948a });
    // the Tower of London: the White Tower inside its curtain wall
    { const [x, z] = P.tower, g = W.height(x, z);
      W.add('box', 'stone', x, g + 15, z, 36, 30, 32, E, 0xe0dcd0);
      for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) W.add('cyl', 'stone', x + Math.cos(E) * u * 18 + Math.sin(E) * v * 16, g + 20, z - Math.sin(E) * u * 18 + Math.cos(E) * v * 16, 9, 40, 9, 0, 0xe0dcd0, false);
      for (let e = 0; e < 4; e++) { const a = E + e * Math.PI / 2; W.add('box', 'stone', x + Math.sin(a) * 100, g + 6, z + Math.cos(a) * 100, 200, 12, 5, a, 0xb8b0a0, false); }
    }
    // Battersea Power Station: brick hall and four white chimneys
    { const [x, z] = P.battersea, g = W.height(x, z);
      W.add('box', 'building', x, g + 25, z, 160, 50, 100, E, 0x8a5a44);
      for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) W.add('cyl', 'stone', x + Math.cos(E) * u * 76 + Math.sin(E) * v * 46, g + 50 + 50, z - Math.sin(E) * u * 76 + Math.cos(E) * v * 46, 8, 100, 8, 0, 0xeae6dc);
    }
    // the docks: cranes along the quays, ships at berth; gasholders at Beckton
    { const cranes = [];
      for (const [bx, bz, hx, hz, a] of _ldB ?? londonBasins()) for (let k = -hx + 40; k < hx; k += 90) {
        const c = Math.cos(a), s = Math.sin(a), x = bx + c * k + s * (hz + 12), z = bz - s * k + c * (hz + 12), g = Math.max(0, W.height(x, z));
        W.add('box', 'metal', x, g + 12, z, 6, 24, 6, a, 0x4a4440);
        const piv = new THREE.Group(); piv.position.set(x, g + 26, z);
        const boom = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.5, 40), new THREE.MeshStandardMaterial({ color: 0x5a4a40, roughness: .7 })); boom.position.z = 14; piv.add(boom); W.scene.add(piv); cranes.push(piv);
        if (r() < .4) W.add('box', 'metal', bx + c * k + s * (hz - 14), 4, bz - s * k + c * (hz - 14), 70, 10, 13, a, 0x3a3e44, false);
      }
      W.animate((dt, t) => cranes.forEach((p, i) => { p.rotation.y = Math.sin(t * .1 + i * 1.3) * 1.4 + i; }));
      for (const [bx, bz] of _ldB ?? londonBasins()) if (r() < .7) burning.push([bx + (r() - .5) * 300, 18, bz + (r() - .5) * 200, 12 + r() * 10]);
    }
    { const [x, z] = P.beckton; for (let k = 0; k < 5; k++) { const gx = x + (k % 3) * 90, gz = z + Math.floor(k / 3) * 90, g = W.height(gx, gz); W.add('cyl', 'metal', gx, g + 25, gz, 70, 50, 70, 0, 0x5a5048); W.add('cyl', 'metal', gx, g + 52, gz, 74, 3, 74, 0, 0x3a3430, false); } }
    // Alexandra Palace and its television mast
    { const [x, z] = P.allypally, g = W.height(x, z); W.add('box', 'building', x, g + 14, z, 260, 28, 40, E, 0xb8a890); W.add('box', 'metal', x + 60, g + 28 + 40, z, 6, 80, 6, E, 0x6a6a6a); W.add('sphere', 'blink', x + 60, g + 112, z, 4, 4, 4, 0, 0xffffff, false); }
    // anti-aircraft guns in Hyde Park
    { const [x, z] = P.hydepark; for (let k = 0; k < 6; k++) { const gx = x + (k % 3) * 40 - 40, gz = z + Math.floor(k / 3) * 40, g = W.height(gx, gz); W.add('cyl', 'stone', gx, g + 1, gz, 14, 2, 14, 0, 0x6a6a5a, false); W.add('cylLo', 'metal', gx, g + 4, gz + 3, 1, 9, 1, 0, 0x2a2a2a, false); } }
    // barrage balloons on their cables over the City, the docks and the river
    { const geo = new THREE.SphereGeometry(1, 14, 10); geo.scale(1, 1, 2.2);
      const fin = new THREE.BoxGeometry(.1, 1, 1.2), mat = new THREE.MeshStandardMaterial({ color: 0xa8a8a0, roughness: .6, metalness: .2 }), cab = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
      const pts = [P.stpauls, P.westindia, P.royaldocks, P.towerbridge, P.parliament, P.surrey, P.greenwich, P.woolwich, P.beckton, P.victoriapark];
      for (let k = 0; k < 64; k++) {
        const [px, pz] = pts[k % pts.length], x = px + (r() - .5) * 3200, z = pz + (r() - .5) * 3200, g = Math.max(0, W.height(x, z)), y = g + 300 + r() * 600;
        if (nearSector(x, z, 600)) continue;
        const grp = new THREE.Group(); grp.position.set(x, y, z);
        const b = new THREE.Mesh(geo, mat); b.scale.setScalar(9); grp.add(b);
        for (let e = 0; e < 3; e++) { const fm = new THREE.Mesh(fin, mat); fm.scale.setScalar(9); fm.position.z = -18; fm.rotation.z = e * 2.094; fm.position.x = Math.sin(e * 2.094) * 6; fm.position.y = Math.cos(e * 2.094) * 6; grp.add(fm); }
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(.25, .25, y - g, 4), cab); cable.position.y = -(y - g) / 2; grp.add(cable);
        W.scene.add(grp); W.collider({ type: 'sphere', x, y, z, hx: 14, hy: 14, hz: 14, rot: 0 });
        const ph = r() * 6; W.animate((dt, t) => { grp.rotation.y = Math.sin(t * .05 + ph) * .6 + ph; b.position.y = Math.sin(t * .4 + ph) * 2; });
      }
    }
    // searchlights sweep the sky from the parks and the river banks
    searchlights(W, Array.from({ length: 22 }, (_, k) => { const [px, pz] = [P.hydepark, P.regents, P.victoriapark, P.greenwich, P.woolwich, P.beckton, P.epping, P.allypally][k % 8]; const x = px + (r() - .5) * 1600, z = pz + (r() - .5) * 1600; return [x, Math.max(0, W.height(x, z)) + 3, z]; }), 0xe8f0ff);
    fires(W, burning, { puffs: 7, lit: 0x7a4a34, shade: 0x1a1414 });
    riverBoats(W, f.G.rivers[0], 18, 35, 'barge');
  },
};
const tmp = new THREE.Color();

// ====================================================================================
// BERLIN · the divided city: the Wall, the Brandenburg Gate, the TV tower and Tempelhof
// ====================================================================================
const BL = { street: H(0x5a5c60), roofW: H(0x8a6a5a), roofE: H(0x7a7a7a), park: H(0x4a7a3a), pine: H(0x2f4a2c), field: H(0x8a9a5a), field2: H(0xa8a86a), sand: H(0xc8b890),
  strip: H(0xd8ccaa), mud: H(0x5a6058) };
const berlin = {
  pal: {
    sun: [-.45, .38, .8], sunCol: 0xffe6cc, sunInt: 1.9, hemiSky: 0x8a9ab0, hemiGround: 0x3e423c, hemiInt: .9,
    zen: 0x2c4268, mid: 0x5a6e8e, hor: 0xaab2bc, horSun: 0xf0d0b0, fog: 0x8e96a2, fogD: .000026,
    water: { deep: 0x1e3040, shallow: 0x3e5a62, sky: 0x8a98a8 }, cloud: { n: 46, alt: 2000, lit: 0xd8dce2, shade: 0x5a6270 }, night: .1, exposure: .9,
  },
  base: { style: 'modern', names: ['Schönefeld', 'Tegel'] }, landRim: 160,
  height(x, z) {
    const f = field('berlin');
    return carve(f, x, z, f.h(x, z) + (fbm(x * .003, z * .003, 3) - .5) * 5, { bank: 60, quay: 3 });
  },
  color(x, z, h, s, c) {
    const f = field('berlin');
    if (h < 1.5) return c.copy(BL.mud);
    const u = f.urban(x, z), [wd, side] = f.lineD(f.G.wall, x, z);
    const k = hash(Math.floor(x / 160 + z / 500), Math.floor(z / 120));
    c.copy(fbm(x * .0009 + 2, z * .0009) > .55 ? BL.pine : k < .5 ? BL.field : BL.field2);
    if (u > .15) {
      const g = Math.abs(((x * .8 + z * .6) % 140 + 140) % 140 - 70) > 60 || Math.abs(((z * .8 - x * .6) % 140 + 140) % 140 - 70) > 60;
      const park = fbm(x * .0013 + 9, z * .0013) > .68;
      tmp.copy(park ? BL.park : g ? BL.street : side > 0 ? BL.roofE : BL.roofW);
      mix(c, c, tmp, smooth(.15, .45, u));
    }
    if (wd < 60) mix(c, c, BL.strip, 1 - smooth(35, 60, wd)); // the death strip
    return c;
  },
  tree(x, z, h, s, r) {
    const f = field('berlin'), u = f.urban(x, z);
    if (fbm(x * .0009 + 2, z * .0009) > .55 && r() < .9 && f.lineD(f.G.wall, x, z)[0] > 70) return { type: 'cone', s: 11 + r() * 6, c: r() < .5 ? 0x2a4226 : 0x34502e };
    if (u > .2 && fbm(x * .0013 + 9, z * .0013) > .68 && r() < .6) return { type: 'blob', s: 13 + r() * 6, c: 0x3e6430 };
    return null;
  },
  treeCount: 9000,
  build(W) {
    const f = field('berlin'), P = f.P, E = f.east, NS = E + Math.PI / 2, r = rng(931), wall = f.G.wall;
    // the city: Altbau blocks round courtyards in the west, Plattenbau slabs in the east, kept off the strip
    let n = 0;
    const blk = 112, ca = Math.cos(E), sa = Math.sin(E);
    for (let a = -15600; a <= 15600; a += blk) for (let b = -15600; b <= 15600; b += blk) {
      const x = a * ca + b * sa, z = -a * sa + b * ca, u = f.urban(x, z);
      if (Math.abs(x) > 15200 || Math.abs(z) > 15200 || r() > u * 1.05) continue;
      const g = W.height(x, z); if (g < 3 || W.slopeAt(x, z) > .2) continue;
      const [t] = f.riverT(x, z); if (t < 30 || f.lake(x, z) > .15) continue;
      const [wd, side] = f.lineD(wall, x, z); if (wd < 90) continue;
      if (side > 0 && r() < .45) { // east: prefabricated slabs
        const hh = 30 + r() * 36, rot = E + (r() < .5 ? 0 : Math.PI / 2);
        W.add('box', 'building', x, g + hh / 2 - 2, z, 90, hh + 4, 14, rot, [0xa8a49a, 0xb8b0a0, 0x9a9ca0][Math.floor(r() * 3)], true);
      } else { // a perimeter block: four wings round a courtyard
        const hh = 18 + r() * 5, q = blk - 16, col = side > 0 ? [0x8a8074, 0x7a746c][Math.floor(r() * 2)] : [0xa8987e, 0x988a74, 0xb0a28a, 0x8a7c6a][Math.floor(r() * 4)];
        for (let e = 0; e < 4; e++) { if (r() < .05) continue; const ang = E + e * Math.PI / 2, wx = x + Math.sin(ang) * (q / 2 - 10), wz = z + Math.cos(ang) * (q / 2 - 10); W.add('box', 'building', wx, g + hh / 2 - 2, wz, q, hh + 4, 20, ang, col, false); gable(W, wx, g + hh, wz, q, 21, 6, ang, side > 0 ? 0x5a5a5c : 0x7a4a3c); }
      }
      if (++n > 7000) break;
    }
    // the Wall: concrete segments, the inner wall, lamp posts and watchtowers along the strip
    for (let k = 0; k + 1 < wall.length; k++) {
      const [ax, az] = wall[k], [bx, bz] = wall[k + 1], L = Math.hypot(bx - ax, bz - az), rot = Math.atan2(bx - ax, bz - az), nx = Math.cos(rot), nz = -Math.sin(rot);
      for (let d = 0; d < L; d += 24) {
        const x = ax + (bx - ax) * d / L, z = az + (bz - az) * d / L, g = W.height(x, z); if (g < 1.5) continue;
        W.add('box', 'stone', x - nx * 22, g + 1.8, z - nz * 22, 1.2, 3.6, 24.4, rot, 0xd8d4c8, false);
        W.add('box', 'stone', x + nx * 22, g + 1.5, z + nz * 22, 1, 3, 24.4, rot, 0xc8c4b8, false);
        if (d % 240 < 24) W.add('cylLo', 'metal', x, g + 6, z, .4, 12, .4, 0, 0x6a6a6a, false);
        if (d % 720 < 24) { W.add('cyl', 'stone', x + nx * 10, g + 7, z + nz * 10, 3.2, 14, 3.2, 0, 0xd0ccc0); W.add('box', 'glass', x + nx * 10, g + 15, z + nz * 10, 5, 3, 5, rot, 0x4a5a6a, false); }
      }
    }
    // Brandenburg Gate with the Quadriga, the Reichstag and its dome, the Victory Column in the Tiergarten
    { const [x, z] = P.brandenburg, g = W.height(x, z), C = 0xd8ccb0;
      for (let k = 0; k < 6; k++) W.add('cyl', 'stone', x + Math.cos(NS) * (k - 2.5) * 11, g + 10, z - Math.sin(NS) * (k - 2.5) * 11, 3, 20, 3, 0, C);
      W.add('box', 'stone', x, g + 23, z, 66, 6, 12, NS, C); W.add('box', 'stone', x, g + 28, z, 30, 4, 8, NS, C);
      W.add('box', 'metal', x, g + 33, z, 8, 6, 5, NS, 0x4a7a6a, false);
    }
    { const [x, z] = P.reichstag, g = W.height(x, z), C = 0xc8bca0;
      W.add('box', 'building', x, g + 18, z, 137, 36, 97, NS, C);
      for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) W.add('box', 'stone', x + Math.cos(NS) * u * 62 + Math.sin(NS) * v * 42, g + 24, z - Math.sin(NS) * u * 62 + Math.cos(NS) * v * 42, 16, 48, 16, NS, C);
      W.add('sphere', 'glass', x, g + 36, z, 40, 46, 40, 0, 0x9ab8c8);
    }
    { const [x, z] = P.siegessaeule, g = W.height(x, z); W.add('cyl', 'stone', x, g + 4, z, 30, 8, 30, 0, 0xb8a888); W.add('cyl', 'stone', x, g + 36, z, 7, 58, 7, 0, 0xc8b898); W.add('cone', 'gold', x, g + 68, z, 5, 10, 5, 0, 0xffffff, false); }
    // the Fernsehturm: concrete shaft, the steel sphere and the antenna; the Berliner Dom
    { const [x, z] = P.tvtower, g = W.height(x, z);
      W.add('cone', 'stone', x, g + 15, z, 30, 30, 30, 0, 0xd8d8d0);
      W.add('cyl', 'stone', x, g + 105, z, 13, 210, 13, 0, 0xe0e0d8);
      W.add('sphere', 'metal', x, g + 213, z, 32, 32, 32, 0, 0xb8bcc4);
      W.add('cylLo', 'stone', x, g + 240, z, 6, 26, 6, 0, 0xe0e0d8);
      W.add('cylLo', 'metal', x, g + 300, z, 2.5, 100, 2.5, 0, 0xc84030);
      W.add('sphere', 'blink', x, g + 352, z, 4, 4, 4, 0, 0xffffff, false);
    }
    { const [x, z] = P.dom, g = W.height(x, z); W.add('box', 'stone', x, g + 18, z, 90, 36, 70, E, 0xb8ae98); W.add('sphere', 'metal', x, g + 52, z, 36, 44, 36, 0, 0x4a7a6a); W.add('cyl', 'stone', x, g + 40, z, 30, 8, 30, 0, 0xb8ae98); }
    // Flak towers: the great concrete gun towers with a turret at each corner
    for (const k of ['flak_zoo', 'flak_humboldt', 'flak_fhain']) {
      const [x, z] = P[k], g = W.height(x, z);
      W.add('box', 'stone', x, g + 20, z, 70, 40, 70, E, 0x7a7a74);
      for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const tx = x + Math.cos(E) * u * 30 + Math.sin(E) * v * 30, tz = z - Math.sin(E) * u * 30 + Math.cos(E) * v * 30; W.add('cyl', 'stone', tx, g + 44, tz, 16, 8, 16, 0, 0x6a6a64); W.add('cylLo', 'metal', tx, g + 50, tz + 4, 1.4, 4, 9, 0, 0x2a2a2a, false); }
    }
    // Tempelhof: the quarter-mile arc of the terminal and its field (no strip: a museum piece)
    { const [cx, cz] = P.thf_field, [tx, tz] = P.tempelhof, R = Math.hypot(tx - cx, tz - cz) * 1.05, a0 = Math.atan2(tx - cx, tz - cz);
      for (let k = -9; k <= 9; k++) { const a = a0 + k * .055, x = cx + Math.sin(a) * R, z = cz + Math.cos(a) * R, g = W.height(x, z); W.add('box', 'building', x, g + 12, z, R * .056, 24, 50, a + Math.PI / 2, 0xc8bca8); }
    }
    // Teufelsberg: the listening station's radar domes; the Funkturm; the Olympic stadium
    { const [x, z] = P.teufelsberg, g = W.height(x, z); W.add('box', 'building', x, g + 12, z, 60, 24, 30, E, 0xc8c8c4); for (const [u, h] of [[0, 52], [-28, 34], [28, 34]]) W.add('sphere', 'stone', x + Math.cos(E) * u, g + h, z - Math.sin(E) * u, 24, 24, 24, 0, 0xf0f0ec); W.add('cyl', 'stone', x, g + 36, z, 10, 24, 10, 0, 0xc8c8c4); }
    { const [x, z] = P.funkturm, g = W.height(x, z); W.add('pyr', 'metal', x, g + 60, z, 20, 120, 20, E, 0x8a6a4a); W.add('cylLo', 'metal', x, g + 135, z, 2, 30, 2, 0, 0x8a6a4a); W.add('sphere', 'blink', x, g + 150, z, 3, 3, 3, 0, 0xffffff, false); }
    { const [x, z] = P.olympia, g = W.height(x, z); for (let k = 0; k < 20; k++) { const a = k / 20 * Math.PI * 2; W.add('box', 'stone', x + Math.cos(a) * 140, g + 8, z + Math.sin(a) * 100, 46, 16, 10, -a + Math.PI / 2, 0xc8c0a8, false); } }
    // Karl-Marx-Allee: the long wedding-cake blocks down the avenue toward the TV tower
    { const [x, z] = P.karlmarx; for (let k = -6; k <= 6; k++) for (const s of [-1, 1]) { const px = x + Math.cos(E) * k * 140 + Math.sin(E) * s * 55, pz = z - Math.sin(E) * k * 140 + Math.cos(E) * s * 55, g = W.height(px, pz); W.add('box', 'building', px, g + 18, pz, 120, 36, 20, E, 0xe0d8c8, true); } }
    // the Oberbaum bridge with its twin towers, and Spree bridges in the centre
    { const b = bridge(W, f, P.oberbaum[0], P.oberbaum[1], { deck: 8, ramp: 40, width: 26, piers: 6, color: 0x9a4a38 });
      if (b) for (const k of [-1, 1]) { const tx = b.cx + Math.sin(b.rot) * k * b.w * .1, tz = b.cz + Math.cos(b.rot) * k * b.w * .1; W.add('box', 'stone', tx, 16, tz, 8, 32, 8, b.rot, 0x9a4a38); W.add('pyr', 'stone', tx, 36, tz, 8, 8, 8, b.rot, 0x3a5a4a, false); } }
    f.segs.filter(s => s[5] === 'Spree' && f.urban(s[0], s[1]) > .4).forEach((s, i) => { if (i % 3 === 0) bridge(W, f, s[0], s[1], { deck: 7, ramp: 20, width: 20, piers: 3, color: 0x8a8a84 }); });
    searchlights(W, wall.filter((_, i) => i % 2).map(([x, z]) => [x, Math.max(0, W.height(x, z)) + 14, z]), 0xfff6e0);
    riverBoats(W, f.G.rivers[0], 10, 36, 'barge');
    riverBoats(W, f.G.rivers[1], 8, 37, 'barge');
  },
};

// ====================================================================================
// HIGHLAND CASTLE · Loch Shiel at Glenfinnan: an original wizard-school castle on the crag, the real viaduct
// with its steam train, the monument at the head of the loch, and Ben Nevis over the sea lochs
// ====================================================================================
const HL = { grass: H(0x6a8a44), grass2: H(0x7f9450), heather: H(0x7a5a66), bracken: H(0x8a6a3a), rock: H(0x6e6e6a), rock2: H(0x8a8a84), bog: H(0x5a6a44),
  snow: H(0xeef2f6), shingle: H(0x6a645a), forest: H(0x24402c) };
const hlForest = (x, z) => fbm(x * .0011 + 5, z * .0011 - 3);
const highland = {
  pal: {
    sun: [.7, .2, .55], sunCol: 0xffc488, sunInt: 2.1, hemiSky: 0x8ea4c8, hemiGround: 0x4a4a3a, hemiInt: .95,
    zen: 0x263a6a, mid: 0x5a74a8, hor: 0xe8c8a8, horSun: 0xffb070, fog: 0x9aa4b4, fogD: .000024,
    water: { deep: 0x18303e, shallow: 0x36586a, sky: 0x9aaac0 }, cloud: { n: 40, alt: 2100, lit: 0xffe0c4, shade: 0x5a6478 }, night: .4, exposure: 1,
  },
  base: { style: 'ww2', names: ['Banavie strip', 'Acharacle strip'] },
  height(x, z) {
    const f = field('highland');
    let h = f.h(x, z);
    const rough = smooth(20, 300, h);
    h += (ridged(x * .002, z * .002, 4) - .45) * 50 * rough + (fbm(x * .007, z * .007, 3) - .5) * 10 * rough;
    return carve(f, x, z, h, { bank: 120 });
  },
  color(x, z, h, s, c) {
    if (h < 1.5) return c.copy(HL.shingle);
    mix(c, HL.grass, HL.grass2, fbm(x * .003, z * .003) * 1.4 - .2);
    if (h > 120) mix(c, c, fbm(x * .002 + 9, z * .002) > .5 ? HL.heather : HL.bracken, smooth(120, 320, h) * .7);
    if (h < 60 && s < .08) mix(c, c, HL.bog, .4);
    if (s > .35) mix(c, c, HL.rock, smooth(.35, .7, s));
    if (h > 650) mix(c, c, HL.rock2, smooth(650, 900, h) * .8);
    if (h > 1080) mix(c, c, HL.snow, smooth(1080, 1200, h) * (1 - smooth(.8, 1.2, s)));
    if (hlForest(x, z) > .56 && h > 5 && h < 420) mix(c, c, HL.forest, .7);
    return c;
  },
  tree(x, z, h, s, r) {
    if (h > 4 && h < 420 && s < .65 && hlForest(x, z) > .56 && r() < .95) return { type: 'cone', s: 10 + r() * 7, c: r() < .5 ? 0x1e3624 : 0x28422c };
    if (h > 4 && h < 200 && s < .4 && r() < .06) return { type: 'blob', s: 8 + r() * 5, c: 0x6a8a3a };
    return null;
  },
  treeCount: 12000,
  build(W) {
    const f = field('highland'), P = f.P, E = f.east, r = rng(941);
    // cottages: whitewashed walls under dark slate
    let n = 0;
    for (let a = -15000; a <= 15000; a += 80) for (let b = -15000; b <= 15000; b += 80) {
      const x = a + (r() - .5) * 30, z = b + (r() - .5) * 30, u = f.urban(x, z);
      if (r() > Math.max(u * .6, .0015)) continue;
      const g = W.height(x, z); if (g < 3 || g > 250 || W.slopeAt(x, z) > .2) continue;
      const rot = E + (r() - .5) * .8, len = 14 + r() * 10;
      W.add('box', 'building', x, g + 2.5, z, len, 9, 7, rot, 0xe8e4da, false); gable(W, x, g + 7, z, len + .6, 7.6, 3.4, rot, 0x3a3e46);
      if (++n > 1500) break;
    }
    // the castle: find the crag above the loch near the chosen spot
    let best = null;
    for (let k = 0; k < 400; k++) {
      const a = k * 2.399, d = Math.sqrt(k) * 45, x = P.castle[0] + Math.cos(a) * d, z = P.castle[1] + Math.sin(a) * d, g = W.height(x, z), [t] = f.riverT(x, z);
      if (t < 120 || t > 700 || g < 40) continue;
      const sc = g - t * .15 - W.slopeAt(x, z) * 300;
      if (!best || sc > best[2]) best = [x, z, sc];
    }
    const [cx, cz] = best ?? P.castle, cg = W.height(cx, cz); W.castleAt = [cx, cz];
    // face the castle toward the loch
    const [, , seg] = f.riverT(cx, cz), face = seg ? Math.atan2((seg[0] + seg[2]) / 2 - cx, (seg[1] + seg[3]) / 2 - cz) : E;
    const L = (u, v) => [cx + Math.sin(face) * v + Math.cos(face) * u, cz + Math.cos(face) * v - Math.sin(face) * u]; // u across, v toward the loch
    const STONE = 0x9a948a, STONE2 = 0x8a8478, SLATE = 0x3a4252, WIN = 0xffd27a;
    // a stone platform levels the crag
    W.add('box', 'stone', cx, cg - 20, cz, 330, 44, 300, face, 0x7a766e);
    const top = cg + 2;
    const towerR = (u, v, rad, h, roof = 1.3) => {
      const [x, z] = L(u, v);
      W.add('cyl', 'stone', x, top + h / 2, z, rad * 2, h, rad * 2, 0, STONE);
      W.add('cyl', 'stone', x, top + h + 1.5, z, rad * 2.3, 3, rad * 2.3, 0, STONE2, false);
      W.add('cone', 'stone', x, top + h + 3 + rad * roof * 1.2, z, rad * 2.4, rad * roof * 2.4, rad * 2.4, 0, SLATE);
      for (let k = 0; k < Math.floor(h / 14); k++) { const a = face + k * 1.7; W.add('box', 'emis', x + Math.sin(a) * (rad + .2), top + 10 + k * 12, z + Math.cos(a) * (rad + .2), 1.6, 3.4, 1.6, a, WIN, false); }
      return [x, z];
    };
    const towerS = (u, v, w, h) => {
      const [x, z] = L(u, v);
      W.add('box', 'stone', x, top + h / 2, z, w, h, w, face, STONE);
      W.add('pyr', 'stone', x, top + h + w * .6, z, w * 1.05, w * 1.2, w * 1.05, face, SLATE);
      for (let k = 0; k < Math.floor(h / 12); k++) W.add('box', 'emis', x + Math.sin(face) * (w / 2 + .2), top + 8 + k * 11, z + Math.cos(face) * (w / 2 + .2), 2, 4, .4, face, WIN, false);
    };
    const wall = (u0, v0, u1, v1, h = 16) => {
      const [x0, z0] = L(u0, v0), [x1, z1] = L(u1, v1), len = Math.hypot(x1 - x0, z1 - z0), rot = Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2;
      W.add('box', 'stone', (x0 + x1) / 2, top + h / 2, (z0 + z1) / 2, len, h, 4, rot, STONE2);
      for (let d = 2; d < len; d += 4) { const t = d / len; W.add('box', 'stone', x0 + (x1 - x0) * t, top + h + 1, z0 + (z1 - z0) * t, 2, 2, 4.4, rot, STONE2, false); }
    };
    const hall = (u, v, len, wid, h, rot = 0) => {
      const [x, z] = L(u, v), a = face + rot;
      W.add('box', 'building', x, top + h / 2, z, len, h, wid, a, STONE);
      gable(W, x, top + h, z, len, wid + 1, wid * .7, a, SLATE);
      for (let k = -len / 2 + 6; k < len / 2 - 3; k += 7) for (const s of [-1, 1]) W.add('box', 'emis', x + Math.cos(a) * k + Math.sin(a) * s * (wid / 2 + .2), top + h * .55, z - Math.sin(a) * k + Math.cos(a) * s * (wid / 2 + .2), 2.2, h * .5, .4, a, WIN, false);
    };
    // great hall facing the loch, the main keep, the tall astronomy tower, wings round two courtyards
    hall(0, 40, 90, 30, 26);
    hall(-70, -10, 70, 22, 22, Math.PI / 2); hall(70, -10, 70, 22, 22, Math.PI / 2);
    hall(0, -60, 110, 22, 20);
    towerS(0, 0, 26, 64);
    towerR(-95, 75, 9, 72, 1.6); towerR(95, 75, 9, 60, 1.5); towerR(-110, -80, 11, 54); towerR(110, -80, 11, 50);
    towerR(30, 95, 6, 46, 1.8); towerR(-30, 95, 6, 50, 1.8); towerR(-50, -110, 7, 44); towerR(60, -112, 8, 40);
    towerR(140, 20, 10, 118, 1.7); // the tall tower on the flank
    towerS(-135, 10, 16, 58); towerS(0, 120, 12, 38);
    wall(-95, 75, -30, 95); wall(30, 95, 95, 75); wall(-110, -80, -50, -110); wall(60, -112, 110, -80); wall(95, 75, 110, -80, 14); wall(-95, 75, -110, -80, 14);
    // a long covered bridge from the tall tower across the ravine, and the boathouse steps down to the loch
    { const [x0, z0] = L(150, 20), [x1, z1] = L(330, -40), len = Math.hypot(x1 - x0, z1 - z0), rot = Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2, mid = [(x0 + x1) / 2, (z0 + z1) / 2];
      W.add('box', 'stone', mid[0], top + 20, mid[1], len, 3, 7, rot, 0x6a5038); gable(W, mid[0], top + 26, mid[1], len, 8, 4, rot, 0x4a3a2a);
      for (let d = 15; d < len; d += 30) { const t = d / len, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, g = W.height(x, z); W.add('box', 'stone', x, (g + top + 20) / 2, z, 5, top + 20 - g, 5, rot, 0x6a5038); }
      const [sx, sz] = L(330, -40); for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2, x = sx + Math.cos(a) * 16, z = sz + Math.sin(a) * 16, g = W.height(x, z); W.add('box', 'stone', x, g + 3, z, 2.4, 7, 1.6, a, 0x8a8478); } // stone circle
    }
    { const [bx, bz] = L(0, 160), [, , sg] = f.riverT(bx, bz);
      let ex = bx, ez = bz; for (let k = 0; k < 40; k++) { if (W.height(ex, ez) < 2) break; ex += Math.sin(face) * 12; ez += Math.cos(face) * 12; }
      W.add('box', 'building', ex, 5, ez, 20, 10, 26, face, 0x6a5848); gable(W, ex, 10, ez, 20, 27, 6, face, SLATE);
      for (let k = 0; k < 20; k++) { const t = k / 20, x = cx + (ex - cx) * t, z = cz + (ez - cz) * t; W.add('box', 'stone', x, W.height(x, z) + .6, z, 6, 1.2, 4, face, 0x7a766e, false); }
    }
    // lanterns drifting up over the towers
    { const im = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffc860 }), 120), st = [], m4 = new THREE.Matrix4();
      for (let i = 0; i < 120; i++) st.push({ x: cx + (r() - .5) * 600, z: cz + (r() - .5) * 600, y: top + r() * 300, v: 3 + r() * 4, s: 1.2 + r() });
      W.scene.add(im);
      W.animate((dt, t) => { st.forEach((l, i) => { l.y += l.v * dt; if (l.y > top + 420) l.y = top + 20; m4.makeScale(l.s, l.s * 1.3, l.s).setPosition(l.x + Math.sin(t * .3 + i) * 12, l.y, l.z + Math.cos(t * .27 + i) * 12); im.setMatrixAt(i, m4); }); im.instanceMatrix.needsUpdate = true; });
    }
    // the Glenfinnan Monument at the head of the loch
    { const [x, z] = P.monument, g = Math.max(1, W.height(x, z)); W.add('cyl', 'stone', x, g + 9, z, 6, 18, 6, 0, 0x8a8478); W.add('cyl', 'stone', x, g + 19, z, 7.4, 2, 7.4, 0, 0x7a746a, false); W.add('cylLo', 'stone', x, g + 22, z, 1.6, 4, 1.6, 0, 0x5a5a5a, false); }
    // the Glenfinnan Viaduct: a curve of concrete arches over the Finnan, and a steam train running across it
    { const [vx, vz] = P.viaduct, R = 230, span = 1.15, a0 = E + Math.PI / 2, ctr = [vx - Math.sin(a0) * R, vz - Math.cos(a0) * R];
      const deckY = Math.max(W.height(vx, vz), 4) + 32, N = 21, path = [];
      for (let k = 0; k <= N; k++) {
        const a = a0 - span / 2 + span * k / N, x = ctr[0] + Math.sin(a) * R, z = ctr[1] + Math.cos(a) * R, g = W.height(x, z);
        if (deckY - g > 2) W.add('box', 'stone', x, (g + deckY) / 2 - 1, z, 4, deckY - g, 7, a, 0xc8c2b4);
        if (k < N) { const a2 = a + span / N / 2, mx = ctr[0] + Math.sin(a2) * R, mz = ctr[1] + Math.cos(a2) * R; W.add('box', 'stone', mx, deckY - 1, mz, 7.5, 3, R * span / N + 1, a2 + Math.PI / 2, 0xc8c2b4); W.add('box', 'stone', mx, deckY - 5.5, mz, 7.2, 6, R * span / N * .35, a2 + Math.PI / 2, 0xc0baac, false); }
      }
      // track: on along the hillside a little past each end, then back
      for (let k = -12; k <= 32; k++) { const a = a0 - span / 2 + span * k / 21, x = ctr[0] + Math.sin(a) * R, z = ctr[1] + Math.cos(a) * R; path.push([x, Math.max(deckY, W.height(x, z) + 2), z, a]); }
      W.collider({ type: 'box', x: vx, y: deckY - 6, z: vz, hx: 6, hy: 8, hz: 6, rot: 0 });
      const train = [], mk = (col, len, h) => { const m = new THREE.Mesh(new THREE.BoxGeometry(3, h, len), new THREE.MeshStandardMaterial({ color: col, roughness: .6 })); W.scene.add(m); return m; };
      train.push(mk(0x1a1a1a, 14, 4.2)); for (let k = 0; k < 6; k++) train.push(mk(0x6a1e1e, 18, 3.8));
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(.6, .6, 2, 8), new THREE.MeshStandardMaterial({ color: 0x111111 })); train[0].add(stack); stack.position.set(0, 3, 4.5);
      const puffs = []; for (let k = 0; k < 10; k++) { const p = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color: 0xf0f0f0, transparent: true, opacity: .6, depthWrite: false })); W.scene.add(p); puffs.push(p); }
      const at = u => { const q = Math.max(0, Math.min(path.length - 1.001, u)), i = Math.floor(q), t = q - i, A = path[i], B = path[i + 1]; return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t, Math.atan2(B[0] - A[0], B[2] - A[2])]; };
      W.animate((dt, t) => {
        const ph = (t * .012) % 2, u = (ph < 1 ? ph : 2 - ph) * (path.length - 1), dir = ph < 1 ? 1 : -1;
        train.forEach((m, k) => { const [x, y, z, a] = at(u - dir * k * .75); m.position.set(x, y + 2.2, z); m.rotation.y = a + (dir < 0 ? Math.PI : 0); });
        puffs.forEach((p, k) => { const age = ((t * .8 + k / 10) % 1), [x, y, z] = at(u - dir * age * 1.5); p.position.set(x, y + 6 + age * 18, z); p.scale.setScalar(1.5 + age * 6); p.material.opacity = .55 * (1 - age); });
      });
    }
    riverBoats(W, f.G.rivers[0], 6, 38, 'skiff');
  },
};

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
    blurb: 'An original wizard-school castle of spires and lit windows on a crag above Loch Shiel, lanterns rising over its towers, the curving Glenfinnan Viaduct with a steam train crossing, the monument at the head of the loch, dark pine forest and Ben Nevis over the sea lochs.',
    sectors: ['Sector 1 Loch Eil', 'Sector 2 Viaduct', 'Sector 3 Castle crag', 'Sector 4 Dark forest', 'Sector 5 Loch Shiel'], swatch: ['#263a6a', '#e8c8a8', '#24402c'], real: true },
];
export const REAL_DEFS = { kashmir, kandahar, london, berlin, highland };
