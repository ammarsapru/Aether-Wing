// Stage catalogue: stylised historic places with super-tall towers, arches to thread, and animated
// scenery (balloons, airships, boats, lanterns, searchlights). Landmarks are generic, original
// low-poly interpretations of public-domain history; no real brands or logos.
import * as THREE from 'three';
import { fbm, ridged, smooth, lerp, rng, hash } from './noise.js?v=108';
import { REAL_STAGES, REAL_DEFS } from './realmaps.js?v=108.1';

export const STAGES = [
  { id: 'valley', name: 'Castle Valley', place: 'Highland river gorge, storm front', blurb: 'A misty river gorge under a storm sky: thread the arches of three stone viaducts, skim the waterfalls and circle the island keep below a spired citadel.',
    sectors: ['Sector 1 Ruined Gate', 'Sector 2 Island Keep', 'Sector 3 High Viaduct', 'Sector 4 The Falls', 'Sector 5 Citadel'], swatch: ['#26304a', '#b2bfcd', '#58803c'] },
  { id: 'giza', name: 'Desert of the Pharaohs', place: 'Nile valley, Egypt', blurb: 'Weave between the great pyramids, temple colonnades and obelisks, with a glass skyline on the river and hot-air balloons drifting through the fight.',
    sectors: ['Sector 1 Obelisk Field', 'Sector 2 Nile Bend', 'Sector 3 Plateau', 'Sector 4 Temple Avenue', 'Sector 5 Dunes'], swatch: ['#1f5bc4', '#bfdcf2', '#e8cf98'] },
  { id: 'rome', name: 'The Eternal City', place: 'Tiber valley, Italy', blurb: 'Thread the aqueduct arches and triumphal gates, dive into the amphitheatre and dodge an airship circling the hills in golden afternoon light.',
    sectors: ['Sector 1 Campagna', 'Sector 2 Aqueduct', 'Sector 3 Forum', 'Sector 4 Triumph Gate', 'Sector 5 Coast Road'], swatch: ['#2459b3', '#ffd7a8', '#86b04f'] },
  { id: 'wall', name: 'Dragon Wall Ridges', place: 'Northern mountains, China', blurb: 'A stone wall rides the ridgelines, karst pillars rise from the valley and a megacity of thousand-metre towers glows while lanterns float up.',
    sectors: ['Sector 1 Watchtower', 'Sector 2 River Gate', 'Sector 3 Pass', 'Sector 4 Pillar Forest', 'Sector 5 Terraces'], swatch: ['#2c62b8', '#d7e6f2', '#4f9a45'] },
  { id: 'harbor', name: 'Harbour Metropolis', place: 'Island city, golden hour', blurb: 'A canyon of art-deco skyscrapers, two suspension bridges to fly under, a torch-bearing statue, sweeping searchlights and an airship at the mast.',
    sectors: ['Sector 1 West Shore', 'Sector 2 North Bridge', 'Sector 3 Midtown', 'Sector 4 East River', 'Sector 5 Docks'], swatch: ['#22408a', '#ffb27a', '#8d8f93'] },
  { id: 'petra', name: 'Rose City Canyons', place: 'Desert canyons, Jordan', blurb: 'A winding sandstone canyon links every sector. Carved temple facades, natural rock arches and stone pillars make a true canyon run.',
    sectors: ['Sector 1 Siq', 'Sector 2 Treasury', 'Sector 3 High Place', 'Sector 4 Monastery', 'Sector 5 Wadi'], swatch: ['#1c50ad', '#c4dcf0', '#c8694a'] },
  { id: 'fjord', name: 'Northern Fjords', place: 'Fjord coast, midnight sun', blurb: 'Sheer fjord walls under a sun that never sets: waterfalls, red fishing cabins, a stave church on the bluff and two cable-stayed bridges to fly under.',
    sectors: ['Sector 1 Skerries', 'Sector 2 Church Bluff', 'Sector 3 Narrows', 'Sector 4 Falls Basin', 'Sector 5 Fjord Mouth'], swatch: ['#2a4a7a', '#e8d2bc', '#5f7a4a'] },
  { id: 'volcano', name: 'Fire Islands', place: 'Tropical volcanic archipelago', blurb: 'Two smoking volcanoes pour lava toward turquoise lagoons; weave round sea stacks, jungle peaks and a ruined stepped temple.',
    sectors: ['Sector 1 West Lagoon', 'Sector 2 Ash Reef', 'Sector 3 Atoll', 'Sector 4 Stacks', 'Sector 5 East Lagoon'], swatch: ['#1858b8', '#2ac0c4', '#ff5a14'] },
  { id: 'neon', name: 'Neon Skyline', place: 'River megacity at night', blurb: 'A night fight through glowing canyons of towers: neon blades, ringed megatowers, lit bridges over the river and searchlights sweeping the sky.',
    sectors: ['Sector 1 Docklands', 'Sector 2 Old Town', 'Sector 3 River Bend', 'Sector 4 Downtown', 'Sector 5 Arcology'], swatch: ['#10163a', '#ff3fa4', '#2ff3ff'] },
  ...REAL_STAGES, // real-world theatres (realmaps.js): always open, listed first in the stage picker
];

const SECT = [-8000, -4000, 0, 4000, 8000].map((x, i) => [x, i % 2 ? 900 : -900]);
const nearSector = (x, z, r) => SECT.some(([sx, sz]) => (x - sx) ** 2 + (z - sz) ** 2 < r * r);
const H = h => new THREE.Color(h);
// ---------- grand terrain: mountain ranges and dune seas shared by the stages ----------
const sectD = (x, z) => { let d = 1e9; for (const [sx, sz] of SECT) d = Math.min(d, Math.hypot(x - sx, z - sz)); return d; };
// 1 away from the fights and the airbases (z = +-11200 on x = 0), 0 on them
// and low along the spawn lanes (each sector's x, from the fight out to the spawn points at z = +-7500..9000)
const laneK = (x, z) => { let d = 1e9; for (const [sx] of SECT) d = Math.min(d, Math.abs(x - sx)); const az = Math.abs(z); return lerp(1, smooth(450, 1500, d) * .85 + .15 * smooth(800, 1900, d), smooth(1800, 3000, az) * (1 - smooth(9400, 10600, az))); };
const openK = (x, z, r0 = 1400, r1 = 3200) => smooth(r0, r1, sectD(x, z)) * laneK(x, z) * smooth(1800, 4200, Math.min(Math.hypot(x, z - 11200), Math.hypot(x, z + 11200)));
// a band toward the map's edges (0 in the middle, 1 from r1 out), faded again just inside the coast
const rimK = (x, z, r0, r1) => { const e = Math.max(Math.abs(x), Math.abs(z)); return smooth(r0, r1, e) * (1 - smooth(14600, 15700, e) * .7); };
// sharp ridged peaks with long spurs: amp is the highest summit above the base
function massif(x, z, amp, sd = 0) {
  const r = ridged(x * .00021 + sd, z * .00021 - sd, 6);
  return Math.pow(r, 1.7) * amp * (.65 + .55 * fbm(x * .00009 - sd, z * .00009 + sd, 2)) + fbm(x * .0013 + sd, z * .0013, 3) * amp * .05;
}
// star-dune sea: crests across the wind with a gentle windward slope and a steep slip face, crossed by a
// second, weaker set, all on slow swells; amp is the tallest crest
function dunes(x, z, amp, sd = 0) {
  const w = fbm(x * .00035 + sd, z * .00035, 3) * 3.2;
  const ridge = (u) => { const f = u - Math.floor(u); return f < .78 ? Math.pow(f / .78, 1.6) : Math.pow((1 - f) / .22, .8); };
  const a = ridge(x * .0009 + z * .00035 + w), b = ridge(z * .0011 - x * .0003 + w * .7 + sd);
  const swell = .45 + .75 * fbm(x * .00012 + sd, z * .00012 - sd, 3);
  return (a * .72 + b * .28) * amp * swell;
}

const tmp = new THREE.Color(), tmp2 = new THREE.Color();
const mix = (c, a, b, t) => c.copy(a).lerp(b, Math.min(1, Math.max(0, t)));

// ---------- reusable builders ----------
function gateGeo(w, h, d, holes, segs = 10) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.lineTo(-w / 2, 0);
  for (const o of holes) {
    const p = new THREE.Path(), r = o.w / 2, top = o.h - r, b = o.y ?? 0;
    p.moveTo(o.cx - r, b); p.lineTo(o.cx + r, b); p.lineTo(o.cx + r, top);
    if (o.pointed) { p.quadraticCurveTo(o.cx + r, o.h - r * .15, o.cx, o.h + r * .2); p.quadraticCurveTo(o.cx - r, o.h - r * .15, o.cx - r, top); }
    else p.absarc(o.cx, top, r, 0, Math.PI, false);
    p.lineTo(o.cx - r, b);
    s.holes.push(p);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: segs });
  g.translate(0, 0, -d / 2);
  return g;
}
const rotXZ = (lx, lz, r) => [lx * Math.cos(r) + lz * Math.sin(r), -lx * Math.sin(r) + lz * Math.cos(r)];

// Arch / gate you can fly through. Opening ow × oh. Adds geometry and colliders (piers + attic).
function arch(W, x, z, rot, w, h, d, ow, oh, mat, color, y0 = null, opt = {}) {
  const base = y0 ?? W.height(x, z) - 4;
  const g = gateGeo(w, h, d, [{ cx: 0, w: ow, h: oh, pointed: opt.pointed }]);
  if (opt.jitter) jitter(g, opt.jitter, opt.colorFn);
  g.rotateY(rot); g.translate(x, base, z);
  W.geo(g, mat, color);
  const pw = (w - ow) / 2;
  for (const s of [1, -1]) {
    const [ox, oz] = rotXZ(s * (ow / 2 + pw / 2), 0, rot);
    W.collider({ type: 'box', x: x + ox, y: base + h / 2, z: z + oz, hx: pw / 2, hy: h / 2, hz: d / 2, rot });
  }
  W.collider({ type: 'box', x, y: base + (oh + h) / 2, z, hx: ow / 2, hy: (h - oh) / 2, hz: d / 2, rot });
  return base;
}
// deterministic displacement for rock geometry, plus vertex colours
function jitter(g, amt, colorFn) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i, x + (fbm(y * .02 + 3, z * .02) - .5) * amt, y + (fbm(x * .02, z * .02 + 7) - .5) * amt * .5, z + (fbm(x * .02 + 9, y * .02) - .5) * amt);
  }
  if (colorFn) {
    const col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { colorFn(p.getY(i), c); col.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  g.computeVertexNormals();
}

// Skyscraper with setbacks, optional crown and spire. Returns the roof height.
function tower(W, x, z, w, d, h, o = {}) {
  const g = o.base ?? W.height(x, z);
  const mat = o.glass ? 'glass' : 'building', rot = o.rot || 0, shape = o.round ? 'cyl' : 'box';
  let y = g - 6, cw = w, cd = d;
  const fr = h > 520 ? [.52, .3, .18] : h > 220 ? [.66, .34] : [1];
  fr.forEach((f, k) => {
    const th = h * f;
    W.add(shape, mat, x, y + th / 2, z, cw, th, cd, rot, o.color ?? 0xb8b2a6);
    if (k > 0 || fr.length === 1) W.add(shape, 'stone', x, y + th + 2, z, cw * 1.04, 4, cd * 1.04, rot, o.trim ?? 0x6c6e74, false);
    y += th; cw *= o.taper ?? .76; cd *= o.taper ?? .76;
  });
  if (o.crown) { W.add('pyr', 'gold', x, y + cw * .6, z, cw * 1.05, cw * 1.2, cd * 1.05, rot, 0xffffff); y += cw * 1.2; }
  if (h > 430 || o.spire) { const sh = o.spireH ?? Math.max(60, h * .14); W.add('cylLo', 'metal', x, y + sh / 2, z, 5, sh, 5, 0, 0xdadfe6); y += sh; }
  if (h > 300) W.add('sphere', 'blink', x, y + 4, z, 9, 9, 9, 0, 0xffffff, false);
  return y;
}

const BALLOON_COLS = [[0xe94f37, 0xffd23f], [0x3bceac, 0x0e7c7b], [0x7b2cbf, 0xffd166], [0xef476f, 0xffffff], [0x118ab2, 0xf4a261], [0x06d6a0, 0x073b4c]];
function balloons(W, n, cx, cz, R, y0, y1, seed) {
  const r = rng(seed);
  const env = new THREE.SphereGeometry(1, 16, 12); env.scale(1, 1.18, 1);
  const p = env.attributes.position;
  for (let k = 0; k < n; k++) {
    const pal = BALLOON_COLS[k % BALLOON_COLS.length].map(h => new THREE.Color(h));
    const g = env.clone(), col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)); const c = pal[Math.floor((a + Math.PI) / (Math.PI / 4)) % 2]; col.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const grp = new THREE.Group();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 }));
    m.scale.setScalar(34); grp.add(m);
    const basket = new THREE.Mesh(new THREE.BoxGeometry(10, 8, 10), new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: .9 }));
    basket.position.y = -52; grp.add(basket);
    const flame = new THREE.Mesh(new THREE.SphereGeometry(3, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb040 }));
    flame.position.y = -42; grp.add(flame);
    W.scene.add(grp);
    const coll = W.moving(38);
    const a0 = r() * Math.PI * 2, rr = R * (.25 + r() * .75), yb = y0 + r() * (y1 - y0), w = (r() - .5) * .01, ph = r() * 6;
    W.animate((dt, t) => {
      const a = a0 + t * w;
      grp.position.set(cx + Math.cos(a) * rr, yb + Math.sin(t * .25 + ph) * 50, cz + Math.sin(a) * rr);
      grp.rotation.y = t * .05 + ph;
      flame.visible = Math.sin(t * 1.7 + ph) > .2;
      coll.x = grp.position.x; coll.y = grp.position.y; coll.z = grp.position.z;
    });
  }
}
function airship(W, cx, cz, y, R, speed, color = 0xd9dde3) {
  const grp = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 16), new THREE.MeshStandardMaterial({ color, roughness: .45, metalness: .3 }));
  hull.scale.set(36, 36, 170); grp.add(hull);
  const finMat = new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: .6 });
  for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(new THREE.BoxGeometry(2, 48, 46), finMat); f.position.set(0, 0, -140); f.rotation.z = k * Math.PI / 2; f.translateY(36); grp.add(f); }
  const band = new THREE.Mesh(new THREE.CylinderGeometry(36.5, 36.5, 14, 28, 1, true).rotateX(Math.PI / 2), finMat); band.position.z = 60; grp.add(band);
  const gond = new THREE.Mesh(new THREE.BoxGeometry(14, 10, 50), new THREE.MeshStandardMaterial({ color: 0x33363c })); gond.position.set(0, -38, 30); grp.add(gond);
  const light = new THREE.Mesh(new THREE.SphereGeometry(3, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3030 })); light.position.set(0, 0, -172); grp.add(light);
  W.scene.add(grp);
  const cs = [W.moving(40), W.moving(40), W.moving(40)];
  W.animate((dt, t) => {
    const a = t * speed / R;
    grp.position.set(cx + Math.cos(a) * R, y + Math.sin(t * .2) * 20, cz + Math.sin(a) * R);
    grp.rotation.y = -a + Math.PI;
    light.visible = Math.sin(t * 4) > 0;
    const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(grp.quaternion);
    cs.forEach((c, i) => { c.x = grp.position.x + dir.x * (i - 1) * 110; c.y = grp.position.y; c.z = grp.position.z + dir.z * (i - 1) * 110; });
  });
}
function boats(W, n, path, seed, sail = true) {
  const r = rng(seed);
  const hullM = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: .8 }), sailM = new THREE.MeshStandardMaterial({ color: 0xf5efe0, roughness: .9, side: THREE.DoubleSide });
  const shipM = new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: .6, metalness: .3 }), deckM = new THREE.MeshStandardMaterial({ color: 0xd8d8d8 });
  const wakeM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .35, depthWrite: false });
  for (let k = 0; k < n; k++) {
    const g = new THREE.Group();
    if (sail) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 34), hullM); h.position.y = 2; g.add(h);
      const s = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 6, -12), new THREE.Vector3(0, 52, 8), new THREE.Vector3(0, 6, 14)]), sailM); s.geometry.computeVertexNormals(); g.add(s);
    } else {
      const h = new THREE.Mesh(new THREE.BoxGeometry(26, 12, 150), shipM); h.position.y = 5; g.add(h);
      const b = new THREE.Mesh(new THREE.BoxGeometry(18, 16, 30), deckM); b.position.set(0, 18, -45); g.add(b);
      const st = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 18, 8), new THREE.MeshStandardMaterial({ color: 0xc0392b })); st.position.set(0, 32, -45); g.add(st);
    }
    const wake = new THREE.Mesh(new THREE.PlaneGeometry(sail ? 14 : 34, sail ? 90 : 320).rotateX(-Math.PI / 2), wakeM); wake.position.set(0, .6, sail ? -60 : -230); g.add(wake);
    W.scene.add(g);
    const u0 = r(), sp = (sail ? .006 : .004) * (.6 + r() * .6) * (r() < .5 ? 1 : -1), off = (r() - .5) * 80;
    W.animate((dt, t) => {
      let u = (u0 + t * sp) % 1; if (u < 0) u += 1;
      const [x, z] = path(u, off), [x2, z2] = path((u + .001 * Math.sign(sp)) % 1, off);
      g.position.set(x, 0, z); g.rotation.y = Math.atan2(x2 - x, z2 - z); g.rotation.z = Math.sin(t + u0 * 9) * .03;
    });
  }
}
function lanterns(W, n, pts, seed) {
  const r = rng(seed);
  const im = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffa43a }), n);
  const st = []; for (let i = 0; i < n; i++) { const [px, pz] = pts[i % pts.length]; st.push({ x: px + (r() - .5) * 1600, z: pz + (r() - .5) * 1600, y: r() * 900, s: 5 + r() * 4, v: 6 + r() * 6 }); }
  const m4 = new THREE.Matrix4();
  W.scene.add(im);
  W.animate((dt, t) => {
    st.forEach((l, i) => {
      l.y += l.v * dt; if (l.y > 1100) l.y = W.height(l.x, l.z) + 20;
      m4.makeScale(l.s, l.s * 1.3, l.s); m4.setPosition(l.x + Math.sin(t * .3 + i) * 20, Math.max(l.y, 10), l.z);
      im.setMatrixAt(i, m4);
    });
    im.instanceMatrix.needsUpdate = true;
  });
}
function searchlights(W, list) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xfff2c8, transparent: true, opacity: .1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const geo = new THREE.ConeGeometry(70, 1400, 16, 1, true); geo.translate(0, -700, 0); geo.rotateX(Math.PI);
  list.forEach(([x, y, z], i) => {
    const piv = new THREE.Group(); piv.position.set(x, y, z);
    const m = new THREE.Mesh(geo, mat); piv.add(m); W.scene.add(piv);
    W.animate((dt, t) => { piv.rotation.set(.35 + Math.sin(t * .3 + i) * .25, t * .25 + i * 1.3, 0, 'YXZ'); });
  });
}
// natural or carved pillar with displaced sides
function pillar(W, x, z, r, h, colorFn, cap = null, seed = 1) {
  const g = new THREE.CylinderGeometry(r * .72, r, h, 11, Math.max(3, Math.round(h / 60)));
  g.translate(0, h / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
    const k = 1 + (fbm(Math.atan2(pz, px) * 1.5 + seed, py * .01) - .5) * .5;
    p.setXYZ(i, px * k, py, pz * k);
  }
  const ni = g.toNonIndexed();
  const q = ni.attributes.position, col = new Float32Array(q.count * 3), c = new THREE.Color();
  for (let i = 0; i < q.count; i++) { colorFn(q.getY(i), c, q.getY(i) / h); col.set([c.r, c.g, c.b], i * 3); }
  ni.setAttribute('color', new THREE.BufferAttribute(col, 3));
  ni.computeVertexNormals();
  const base = W.height(x, z) - 10;
  ni.translate(x, base, z);
  W.geo(ni, 'rock');
  W.collider({ type: 'cyl', x, y: base + h / 2, z, hx: r * .85, hy: h / 2, hz: r * .85, rot: 0 });
  if (cap) W.add('blob', 'leaf', x, base + h + r * .15, z, r * 1.5, r * .5, r * 1.5, 0, cap, false);
  return base + h;
}
function obelisk(W, x, z, h, color = 0xe2c48c) {
  const b = W.height(x, z), w = h * .085;
  W.add('box', 'stone', x, b + 8, z, w * 2.2, 16, w * 2.2, 0, 0xcdb07a);
  W.add('box', 'stone', x, b + 16 + h * .46, z, w, h * .92, w, 0, color);
  W.add('pyr', 'gold', x, b + 16 + h * .92 + w * .45, z, w, w * .9, w, 0, 0xffffff);
}
function riverPath(fn) { return (u, off) => { const z = -14500 + u * 29000; return [fn(z) + off, z]; }; }

// ====================================================================================
// STAGE 1: GIZA
// ====================================================================================
const GZ = { sand: H(0xdcb06c), sand2: H(0xc8934f), dune: H(0xe8c27f), rock: H(0xa06b3e), crest: H(0xf3d9a2), mtn: H(0x9a5a3a), mtn2: H(0x6e3f2c), green: H(0x4f9a35), green2: H(0x7fb33e), field: H(0xc4a04a), mud: H(0x8c7448) };
const nile = z => -2600 + 1400 * Math.sin(z * .00021) + 500 * Math.sin(z * .00063 + 1.3);
const PYR = [[2400, -3000, 330, 430], [1700, -3700, 300, 405], [1150, -4300, 165, 215], [2980, -2950, 55, 70], [2980, -3150, 55, 70], [2980, -3350, 55, 70]];
const giza = {
  pal: {
    sun: [-.35, .62, -.7], sunCol: 0xfff4e2, sunInt: 2.5, hemiSky: 0xbfdcff, hemiGround: 0xc9a56e, hemiInt: .9,
    zen: 0x1f5bc4, mid: 0x4f93e0, hor: 0xbfdcf2, horSun: 0xffecd0, fog: 0xc9dcec, fogD: .000017,
    water: { deep: 0x0d4f7a, shallow: 0x2bb3b0, sky: 0x9ccbf0 }, cloud: { n: 12, alt: 2900, lit: 0xffffff, shade: 0xaabcd4 }, night: 0, exposure: .95,
  },
  height(x, z) {
    let h = 30 + fbm(x * .00025, z * .00025) * 150;
    const dw = fbm(x * .0003 + 5, z * .0003) * 2;
    h += Math.pow(1 - Math.abs(Math.sin(x * .0016 + dw + z * .0004)), 3) * 55 * smooth(.3, .6, fbm(x * .0002, z * .0002 + 9));
    const d = Math.abs(x - nile(z));
    h = lerp(8 + fbm(x * .002, z * .002) * 6, h, smooth(500, 1700, d));
    if (d < 200) h = lerp(-16, h, smooth(120, 200, d));
    const pd = Math.hypot(x - 2000, z - 3400 * -1);
    h = lerp(45, h, smooth(1500, 2400, pd));
    // grand desert: a sea of tall dunes beyond the valley, the red mountains of the eastern desert on the rim
    const open = openK(x, z) * smooth(1500, 3200, d) * smooth(2400, 4200, pd);
    h += dunes(x, z, 260, 3) * open;
    h += massif(x, z, 3200, 11) * rimK(x, z, 5500, 10000) * open;
    return h;
  },
  color(x, z, h, s, c) {
    const d = Math.abs(x - nile(z));
    if (h < 2) return mix(c, GZ.mud, GZ.sand2, h / 2 + .5);
    if (d < 1300 && h < 26) {
      const k = hash(Math.floor(x / 170), Math.floor(z / 130));
      c.copy(k < .45 ? GZ.green : k < .8 ? GZ.green2 : GZ.field);
      return mix(c, c, GZ.sand, smooth(900, 1300, d));
    }
    mix(c, GZ.sand2, GZ.dune, fbm(x * .004, z * .004) * 1.4 - .2 + (1 - s) * .3);
    if (h > 120 && h < 520 && s < .25) mix(c, c, GZ.crest, smooth(.06, .02, s) * .6);       // pale dune crests and flanks
    if (h > 420) mix(c, c, GZ.mtn, smooth(420, 700, h) * smooth(.12, .3, s + (h > 900 ? .2 : 0)));
    if (s > .3) mix(c, c, GZ.rock, (s - .3) * 3);
    if (h > 1500) mix(c, c, GZ.mtn2, smooth(1500, 2100, h) * .7);
  },
  tree(x, z, h, s, r) {
    const d = Math.abs(x - nile(z));
    if (d > 210 && d < 900 && h < 26 && r() < .7) return { type: 'blob', s: 22 + r() * 14, c: r() < .5 ? 0x2f6b2a : 0x3f7d33 };
    return null;
  },
  treeCount: 3500,
  build(W) {
    // pyramids with gilded capstones
    for (const [x, z, hw, h] of PYR) {
      const b = W.height(x, z) - 6;
      W.add('pyr', 'stone', x, b + h / 2, z, hw * 2, h, hw * 2, 0, 0xe2bf82);
      W.add('pyr', 'gold', x, b + h * .955, z, hw * .19, h * .09, hw * .19, 0, 0xffffff, false);
    }
    // sphinx
    { const x = 2050, z = -1950, b = W.height(x, z) - 4, c = 0xd5b583;
      W.add('box', 'stone', x, b + 30, z - 20, 70, 60, 230, 0, c);
      W.add('box', 'stone', x - 22, b + 9, z + 120, 22, 18, 80, 0, c); W.add('box', 'stone', x + 22, b + 9, z + 120, 22, 18, 80, 0, c);
      W.add('box', 'stone', x, b + 80, z + 70, 42, 50, 40, 0, c);
      W.add('pyr', 'stone', x, b + 96, z + 62, 64, 40, 50, 0, 0x3b6fb6, false);
    }
    // temple avenue: two colonnades with lintels and pylon gates
    { const x0 = 4600;
      for (let k = 0; k < 22; k++) {
        const z = -500 + k * 130;
        for (const sx of [-1, 1]) { const b = W.height(x0 + sx * 80, z); W.add('cyl', 'stone', x0 + sx * 80, b + 75, z, 26, 150, 26, 0, 0xdcc394); W.add('cyl', 'stone', x0 + sx * 80, b + 154, z, 36, 10, 36, 0, 0xc9a86f, false); }
        if (k % 3 === 0) { const b = W.height(x0, z); W.add('box', 'stone', x0, b + 166, z, 200, 22, 30, 0, 0xd3b680); }
      }
      for (const z of [-720, 2500]) for (const sx of [-1, 1]) { const b = W.height(x0 + sx * 150, z); W.add('box', 'stone', x0 + sx * 150, b + 125, z, 160, 250, 60, 0, 0xe1c896); }
      obelisk(W, x0 - 120, -900, 230); obelisk(W, x0 + 120, -900, 230);
    }
    // obelisk field around sector 1
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; obelisk(W, -8000 + Math.cos(a) * 900, -900 + Math.sin(a) * 900, 220 + (k % 2) * 80); }
    // glass skyline on the east bank
    { const r = rng(3);
      for (let k = 0; k < 46; k++) {
        const z = 2200 + r() * 3400, x = nile(z) + 380 + r() * 1300;
        if (nearSector(x, z, 900)) continue;
        const tall = k < 4;
        const h = tall ? 760 + r() * 260 : 90 + Math.pow(r(), 1.6) * 420;
        tower(W, x, z, 50 + r() * 50, 50 + r() * 50, h, { glass: r() < .6, color: [0x7fb2d6, 0xc9d6df, 0xd9c7a5, 0x9fc1c9][k % 4], round: k % 7 === 3, crown: tall && k % 2 === 0 });
      }
    }
    balloons(W, 16, 1200, -2200, 4200, 350, 1250, 4);
    boats(W, 12, riverPath(nile), 9, true);
  },
};

// ====================================================================================
// STAGE 2: ROME
// ====================================================================================
const RM = { grass: H(0x79a944), olive: H(0x5f8f3a), wheat: H(0xbfae55), city: H(0xc9a27a), city2: H(0xb88a62), sand: H(0xe6d3a3), rock: H(0x9d8f7a), forest: H(0x3b5f2e), snow: H(0xf2f5f8) };
const tiber = z => 600 + 900 * Math.sin(z * .00028 + .5) + 300 * Math.sin(z * .0009);
const ROMA = [-1000, 1600];
const rome = {
  pal: {
    sun: [.55, .4, -.62], sunCol: 0xffe4bc, sunInt: 2.45, hemiSky: 0xc6dcf5, hemiGround: 0x8a7a55, hemiInt: .9,
    zen: 0x2459b3, mid: 0x6a9fe0, hor: 0xcfe0f0, horSun: 0xffd7a8, fog: 0xcfdbe7, fogD: .00002,
    water: { deep: 0x0b4a78, shallow: 0x2aa6a8, sky: 0xa8cdf0 }, cloud: { n: 20, alt: 2800, lit: 0xfff4e6, shade: 0xa2b3ca }, night: 0, exposure: .95,
  },
  height(x, z) {
    let h = 50 + fbm(x * .0003, z * .0003) * 220 + ridged(x * .0005, z * .0005, 3) * 120;
    const dc = Math.hypot(x - ROMA[0], z - ROMA[1]);
    h = lerp(40 + fbm(x * .002, z * .002) * 40, h, smooth(2600, 4200, dc));
    for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2; const hx = ROMA[0] + Math.cos(a) * 1500, hz = ROMA[1] + Math.sin(a) * 1300; h += 70 * Math.exp(-((x - hx) ** 2 + (z - hz) ** 2) / (420 * 420)); }
    const d = Math.abs(x - tiber(z));
    if (d < 230) h = lerp(-14, h, smooth(150, 230, d)); else h = lerp(Math.min(h, 22), h, smooth(230, 700, d));
    // the Apennines: a snow-capped range round the campagna, clear of the city and the coast
    h += massif(x, z, 3400, 5) * openK(x, z) * smooth(4000, 7000, dc) * rimK(x, z, 4500, 9500) * (1 - smooth(-7500, -10000, z));
    h = lerp(h, -40, smooth(-10500, -12800, z));
    return h;
  },
  color(x, z, h, s, c) {
    if (h < 3) return c.copy(RM.sand);
    const dc = Math.hypot(x - ROMA[0], z - ROMA[1]);
    if (dc < 3000) { mix(c, RM.city, RM.city2, hash(Math.floor(x / 90), Math.floor(z / 90))); return mix(c, c, RM.grass, smooth(2400, 3000, dc)); }
    const k = hash(Math.floor(x / 320 + fbm(x * .001, z * .001) * 2), Math.floor(z / 260));
    c.copy(k < .5 ? RM.grass : k < .75 ? RM.olive : RM.wheat);
    if (h > 500) mix(c, c, RM.forest, smooth(500, 800, h));
    if (h > 1300) mix(c, c, RM.rock, smooth(1300, 1700, h));
    if (s > .35) mix(c, c, RM.rock, (s - .35) * 3);
    if (h > 1900) mix(c, c, RM.snow, smooth(1900, 2200, h) * (1 - smooth(.45, .7, s)));
  },
  tree(x, z, h, s, r) {
    if (h < 5 || h > 1600 || s > .4) return null;
    const dc = Math.hypot(x - ROMA[0], z - ROMA[1]);
    if (dc < 2600) return r() < .25 ? { type: 'blob', s: 26, c: 0x3d6b2e } : null;
    if (r() < .5) return { type: 'cone', s: 10 + r() * 6, c: 0x2c5a2a };
    return r() < .3 ? { type: 'blob', s: 20 + r() * 10, c: 0x4f7d34 } : null;
  },
  treeCount: 6000,
  build(W) {
    // amphitheatre: arcaded ellipse with a broken section and seating bowl
    { const cx = -1300, cz = 1900, rx = 330, rz = 270, wall = 46, hh = 190, b = W.height(cx, cz) - 4, N = 76, c = 0xd8c39a;
      for (let i = 0; i < N; i++) {
        const a = i / N * Math.PI * 2, broken = a > 2.3 && a < 3.3;
        const x = cx + Math.cos(a) * (rx - wall / 2), z = cz + Math.sin(a) * (rz - wall / 2);
        const rot = Math.atan2(Math.cos(a) * rz, -Math.sin(a) * rx); // tangent
        const top = broken ? hh * .72 : hh;
        W.add('box', 'stone', x, b + top / 2, z, 12, top, wall, rot, c, false);
        const a2 = (i + .5) / N * Math.PI * 2, x2 = cx + Math.cos(a2) * (rx - wall / 2), z2 = cz + Math.sin(a2) * (rz - wall / 2);
        const seg = 2 * Math.PI * Math.sqrt((rx * rx + rz * rz) / 2) / N + 2;
        for (const y of [47, 95, 142]) if (!(broken && y > 140)) W.add('box', 'stone', x2, b + y, z2, seg, 9, wall, rot, 0xcdb68a, false);
        if (!broken) W.add('box', 'stone', x2, b + 166, z2, seg, 48, wall * .8, rot, 0xd2bd93, false);
      }
      W.collider({ type: 'ring', x: cx, y: b + hh / 2, z: cz, hx: rx, hy: hh / 2, hz: rz, inner: (rx - wall) / rx, rot: 0 });
      const bowl = new THREE.CylinderGeometry(rx - wall, rx * .52, 110, 48, 1, true); bowl.scale(1, 1, rz / rx); bowl.translate(cx, b + 55, cz);
      W.geo(bowl, 'stone', 0xb9a27a);
      W.collider({ type: 'ring', x: cx, y: b + 50, z: cz, hx: rx - wall, hy: 50, hz: rz - wall * rz / rx, inner: .55, rot: 0 });
      W.add('cyl', 'stone', cx, b + 3, cz, 2 * (rx - wall), 6, 2 * (rz - wall), 0, 0xe7d2a0, false);
    }
    // aqueduct: two-tier arcade crossing the countryside into the city
    { const pts = [[-12800, 5600], [-9600, 4400], [-6600, 3000], [-3600, 1500]], top = 175, span = 84;
      for (let s = 0; s < pts.length - 1; s++) {
        const [ax, az] = pts[s], [bx, bz] = pts[s + 1], L = Math.hypot(bx - ax, bz - az), n = Math.floor(L / span), rot = Math.atan2(bx - ax, bz - az) + Math.PI / 2;
        for (let i = 0; i < n; i++) {
          const f = (i + .5) / n, x = ax + (bx - ax) * f, z = az + (bz - az) * f;
          const g = Math.min(W.height(x, z), 120) - 6;
          const sp = L / n;
          const low = gateGeo(sp, 105 - g, 22, [{ cx: 0, w: sp * .7, h: (105 - g) * .82 }]); low.rotateY(rot); low.translate(x, g, z); W.geo(low, 'stone', 0xd8c7a3);
          const up = gateGeo(sp, top - 105, 18, [{ cx: 0, w: sp * .62, h: (top - 105) * .78 }]); up.rotateY(rot); up.translate(x, 105, z); W.geo(up, 'stone', 0xd8c7a3);
          const [ox, oz] = rotXZ(sp / 2, 0, rot);
          W.collider({ type: 'box', x: x + ox, y: (g + top) / 2, z: z + oz, hx: sp * .16, hy: (top - g) / 2, hz: 12, rot });
          W.collider({ type: 'box', x, y: 100, z, hx: sp / 2, hy: 10, hz: 12, rot });
          W.collider({ type: 'box', x, y: top - 10, z, hx: sp / 2, hy: 12, hz: 10, rot });
        }
      }
    }
    // triumphal gates, oriented so the north-south lanes fly straight through
    for (const [x, z] of [[-3600, 2300], [4200, 2100], [300, -2300], [8000, -2400]]) {
      const b = arch(W, x, z, 0, 330, 330, 90, 140, 235, 'stone', 0xefe6d2);
      W.add('box', 'gold', x, b + 345, z, 140, 30, 40, 0, 0xffffff, false);
      for (const sx of [-1, 1]) for (const fz of [-1, 1]) W.add('cyl', 'stone', x + sx * 120, b + 120, z + fz * 48, 16, 240, 16, 0, 0xe2d6bd, false);
    }
    // domed temple with portico
    { const x = 200, z = 2700, b = W.height(x, z) - 3;
      W.add('cyl', 'stone', x, b + 50, z, 230, 100, 230, 0, 0xd9cdb2);
      W.add('sphere', 'stone', x, b + 100, z, 228, 200, 228, 0, 0xcfc4ad);
      W.add('box', 'stone', x, b + 45, z - 160, 150, 90, 80, 0, 0xe4d8bf);
      W.add('pyr', 'stone', x, b + 105, z - 160, 160, 30, 90, 0, 0xd7c9ad, false);
      for (let k = 0; k < 8; k++) W.add('cyl', 'stone', x - 63 + k * 18, b + 40, z - 205, 10, 80, 10, 0, 0xf0e6d0, false);
    }
    // tiled-roof city blocks
    { const r = rng(21);
      for (let k = 0; k < 520; k++) {
        const a = r() * Math.PI * 2, d = 400 + Math.sqrt(r()) * 2300, x = ROMA[0] + Math.cos(a) * d, z = ROMA[1] + Math.sin(a) * d;
        if (Math.abs(x - tiber(z)) < 260 || Math.hypot(x + 1300, z - 1900) < 420 || Math.hypot(x - 200, z - 2700) < 260) continue;
        const w = 30 + r() * 40, dd = 30 + r() * 40, h = 18 + r() * 34, b = W.height(x, z), rot = r() * .3;
        W.add('box', 'stone', x, b + h / 2 - 3, z, w, h, dd, rot, [0xe8d8bc, 0xd9b48a, 0xf0e3c8, 0xc98e66][k % 4], false);
        W.add('pyr', 'stone', x, b + h + 6, z, w * 1.05, 14, dd * 1.05, rot, 0xb5523a, false);
      }
    }
    // modern district on the eastern hills
    { const r = rng(8);
      for (let k = 0; k < 26; k++) {
        const x = 4600 + (r() - .5) * 2400, z = 4400 + (r() - .5) * 2000;
        if (nearSector(x, z, 800)) continue;
        tower(W, x, z, 50 + r() * 40, 50 + r() * 40, k < 3 ? 820 + r() * 160 : 140 + r() * 420, { glass: r() < .5, color: [0xe8e2d6, 0x9fc3d9, 0xcfc6b5][k % 3] });
      }
    }
    airship(W, -1000, 1600, 720, 2600, 28);
    balloons(W, 8, 2500, -1000, 5000, 400, 1200, 13);
    boats(W, 8, riverPath(tiber), 17, true);
  },
};

// ====================================================================================
// STAGE 3: GREAT WALL
// ====================================================================================
const GW = { field: H(0x86c95a), field2: H(0xa6d46b), forest: H(0x3f7f3a), forest2: H(0x2f6b33), rock: H(0x8a9080), meadow: H(0xa6b86a), sand: H(0xd8cfa0), snow: H(0xf0f4f8) };
const valleyZ = x => -900 * Math.cos(Math.PI * x / 4000) + 250 * Math.sin(x * .0009);
const CITY3 = [-4600, 4300], KARST = [5600, -2600];
const wallN = x => 3500 + 1300 * Math.sin(x * .00035 + 1);
const wallS = x => -4300 + 1000 * Math.sin(x * .0004 + 2);
const wall = {
  pal: {
    sun: [-.6, .48, .55], sunCol: 0xfff1dc, sunInt: 2.4, hemiSky: 0xcfe3f5, hemiGround: 0x4f7a45, hemiInt: .95,
    zen: 0x2c62b8, mid: 0x7aa9e0, hor: 0xd7e6f2, horSun: 0xffeccc, fog: 0xd2e1ec, fogD: .000024,
    water: { deep: 0x1b5a6e, shallow: 0x3fa89a, sky: 0xb6d4ea }, cloud: { n: 16, alt: 2900, mist: 36, lit: 0xffffff, shade: 0xb1c2d6 }, night: .25, exposure: .95,
  },
  height(x, z) {
    const r = ridged(x * .00042, z * .00042);
    let h = 90 + Math.pow(r, 1.5) * 1650 + fbm(x * .001, z * .001) * 140;
    h += massif(x, z, 2400, 2) * rimK(x, z, 7000, 12000) * openK(x, z);
    h *= lerp(1, .55, smooth(5600, 7600, Math.abs(z)));
    const d = Math.abs(z - valleyZ(x));
    h = lerp(40 + fbm(x * .002, z * .002) * 25, h, smooth(650, 2300, d));
    if (d < 160) h = lerp(-12, h, smooth(90, 160, d));
    const dc = Math.hypot(x - CITY3[0], z - CITY3[1]); h = lerp(36, h, smooth(1700, 2700, dc));
    const dk = Math.hypot(x - KARST[0], z - KARST[1]); h = lerp(30 + fbm(x * .003, z * .003) * 30, h, smooth(2200, 3400, dk));
    return h;
  },
  color(x, z, h, s, c) {
    if (h < 2) return c.copy(GW.sand);
    if (h < 90 && s < .25) { mix(c, GW.field, GW.field2, .5 + .5 * Math.sin(h * .7 + fbm(x * .003, z * .003) * 6)); return c; }
    mix(c, GW.forest, GW.forest2, fbm(x * .003, z * .003));
    if (h > 700) mix(c, c, GW.meadow, (h - 700) / 400);
    if (s > .45) mix(c, c, GW.rock, (s - .45) * 2.5);
    if (h > 1250) mix(c, c, GW.snow, (h - 1250) / 200);
  },
  tree(x, z, h, s, r) {
    if (h < 60 || h > 1000 || s > .55) return null;
    return r() < .8 ? { type: 'cone', s: 12 + r() * 8, c: r() < .5 ? 0x24572a : 0x2f6b30 } : { type: 'blob', s: 22, c: 0x3d7b35 };
  },
  treeCount: 9000,
  build(W) {
    // walls riding the ridgelines, with watchtowers
    for (const fn of [wallN, wallS]) {
      let px = -13500, pz = fn(px), ph = W.height(px, pz);
      for (let i = 1; i <= 230; i++) {
        const x = -13500 + i * 117, z = fn(x), h = W.height(x, z);
        const mx = (x + px) / 2, mz = (z + pz) / 2, L = Math.hypot(x - px, z - pz), rot = Math.atan2(x - px, z - pz);
        const lo = Math.min(h, ph) - 14, hi = Math.max(h, ph) + 30;
        if (Math.max(h, ph) > 4) {
          W.add('box', 'stone', mx, (lo + hi + 16) / 2, mz, 34, hi + 16 - lo, L + 2, rot, 0xd2c3a2);
          W.add('box', 'stone', mx, hi + 20, mz, 38, 9, L + 2, rot, 0x6e6353, false);
          if (i % 5 === 0) { W.add('box', 'stone', x, h + 44, z, 70, 96, 70, rot, 0xdccfae); W.add('pyr', 'stone', x, h + 110, z, 86, 40, 86, rot, 0x8e2f24, false); }
        }
        px = x; pz = z; ph = h;
      }
    }
    // karst pillar forest
    { const r = rng(31), rockCol = (y, c, f) => mix(c, tmp.set(0x8e9488), tmp2.set(0x6f7a6a), (Math.sin(y * .08) * .5 + .5) * .6 + f * .3);
      for (let k = 0; k < 60; k++) {
        const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 3000, x = KARST[0] + Math.cos(a) * d, z = KARST[1] + Math.sin(a) * d;
        if (nearSector(x, z, 750)) continue;
        pillar(W, x, z, 55 + r() * 90, 320 + r() * 680, rockCol, 0x356e33, k);
      }
    }
    // pagodas
    for (const [x, z] of [[-1800, -2600], [2200, 2600], [-8800, 2400], [9200, 2000], [-4400, 2600]]) {
      const b = W.height(x, z) - 4;
      for (let k = 0; k < 9; k++) {
        const w = 70 - k * 6, y = b + k * 24;
        W.add('box', 'stone', x, y + 10, z, w, 20, w, 0, 0xb33a2a);
        W.add('pyr', 'stone', x, y + 24, z, w * 1.45, 10, w * 1.45, 0, 0x2f5d5a, false);
      }
      W.add('cylLo', 'gold', x, b + 236, z, 6, 40, 6, 0, 0xffffff, false);
    }
    // megacity basin
    { const r = rng(41);
      tower(W, CITY3[0], CITY3[1], 110, 110, 1080, { glass: true, color: 0x8fb8d8, crown: false, spireH: 120, taper: .8 });
      for (let k = 0; k < 60; k++) {
        const a = r() * Math.PI * 2, d = 220 + Math.sqrt(r()) * 1600, x = CITY3[0] + Math.cos(a) * d, z = CITY3[1] + Math.sin(a) * d;
        const h = k < 6 ? 620 + r() * 300 : 110 + Math.pow(r(), 1.4) * 480;
        tower(W, x, z, 45 + r() * 55, 45 + r() * 55, h, { glass: r() < .65, color: [0x9fc8e0, 0xd7dde2, 0xb8c9b0, 0x6f9ec2][k % 4], round: k % 6 === 1 });
      }
    }
    lanterns(W, 220, SECT, 51);
    boats(W, 10, u => { const x = -14500 + u * 29000; return [x, valleyZ(x)]; }, 61, true);
  },
};

// ====================================================================================
// STAGE 4: HARBOUR METROPOLIS
// ====================================================================================
const HB = { street: H(0x7e8188), park: H(0x6fae4f), park2: H(0x5b9a43), sub: H(0x9a9184), sub2: H(0x7f9a5f), sand: H(0xd9cba5), dock: H(0x6d6a66), forest: H(0x3e6a3a), rock: H(0x7d7a76), snow: H(0xeef2f5) };
const islandX = z => 300 * Math.sin(z * .0004);
const harbor = {
  pal: {
    sun: [.78, .22, -.45], sunCol: 0xffcf98, sunInt: 2.6, hemiSky: 0xa9bde4, hemiGround: 0x545a6b, hemiInt: 1.05,
    zen: 0x22408a, mid: 0x5a7ec4, hor: 0xbdcbe2, horSun: 0xffb27a, fog: 0xbfc8dc, fogD: .00002,
    water: { deep: 0x0d2f55, shallow: 0x2f7d8c, sky: 0x9db4d8 }, cloud: { n: 18, alt: 2700, lit: 0xffdcbc, shade: 0x7f8aab }, night: .75, exposure: 1.0,
  },
  height(x, z) {
    const dx = x - islandX(z);
    const di = Math.max(Math.abs(dx) - 1300, Math.abs(z - 500) - 5000);
    let h = -40;
    if (di < 140) h = lerp(14 + fbm(x * .002, z * .002) * 8, -40, smooth(0, 140, di));
    const shore = 3300 + 300 * Math.sin(z * .0003);
    for (const s of [-1, 1]) {
      const dm = shore - s * x; // >0 means water side
      const land = 24 + fbm(x * .0006, z * .0006) * 140 + massif(x, z, 2300, 9) * smooth(4200, 7000, s * x) * openK(x, z);
      if (dm < 140 && z > -5800) h = Math.max(h, lerp(land, -40, smooth(-60, 140, dm)) - Math.max(0, -z - 5200) * .3);
    }
    const dsI = Math.hypot(x + 2600, z + 6600); if (dsI < 300) h = Math.max(h, lerp(14, -40, smooth(180, 300, dsI)));
    return h;
  },
  color(x, z, h, s, c) {
    if (h < 3) return c.copy(HB.sand);
    const onIsland = Math.abs(x - islandX(z)) < 1450 && Math.abs(z - 500) < 5100;
    if (onIsland) { if (Math.abs(x - islandX(z)) < 500 && z > 1500 && z < 3200) return mix(c, HB.park, HB.park2, fbm(x * .01, z * .01)); return c.copy(HB.street); }
    if (z < -4200 && z > -5900) return c.copy(HB.dock);
    mix(c, HB.sub, HB.sub2, fbm(x * .002, z * .002) * 1.4 - .2);
    if (h > 220) mix(c, c, HB.forest, smooth(220, 450, h));
    if (s > .4 || h > 1100) mix(c, c, HB.rock, Math.max(smooth(.4, .6, s), smooth(1100, 1400, h)));
    if (h > 1450) mix(c, c, HB.snow, smooth(1450, 1650, h) * (1 - smooth(.5, .75, s)));
  },
  tree(x, z, h, s, r) {
    const ix = x - islandX(z);
    if (Math.abs(ix) < 480 && z > 1550 && z < 3150) return r() < .9 ? { type: 'blob', s: 16 + r() * 8, c: 0x3c7a33 } : null;
    if (Math.abs(x) > 3600 && h > 5 && h < 1250 && s < .5 && r() < .3) return { type: 'blob', s: 18, c: 0x4a7f3a };
    return null;
  },
  treeCount: 4000,
  build(W) {
    // island grid of art-deco and glass towers
    const r = rng(71);
    for (let z = -4300; z < 5300; z += 190) for (let ix = -1150; ix <= 1150; ix += 175) {
      const x = islandX(z) + ix;
      if (Math.abs(ix) < 520 && z > 1500 && z < 3200) continue;
      if (r() < .12 || W.height(x, z) < 4) continue;
      const peak = 680 * Math.exp(-((z + 3300) ** 2) / (900 * 900) - ix * ix / (700 * 700)) + 760 * Math.exp(-((z - 600) ** 2) / (1100 * 1100) - ix * ix / (800 * 800));
      const h = 40 + fbm(x * .004, z * .004) * 160 + peak * (.75 + r() * .7);
      const glass = r() < .35;
      tower(W, x, z, 90 + r() * 50, 90 + r() * 50, h, { glass, color: glass ? [0x6f98bf, 0x8fb0c8][Math.floor(r() * 2)] : [0xc2b59e, 0x9a5c48, 0xb7ad9f, 0x8e8478, 0xd9cdb8][Math.floor(r() * 5)], crown: !glass && h > 520 && r() < .5, taper: glass ? .85 : .74 });
    }
    // mainland low-rise
    for (let k = 0; k < 700; k++) {
      const s = r() < .5 ? -1 : 1, x = s * (3700 + r() * 7000), z = -5000 + r() * 12000;
      if (nearSector(x, z, 380) || W.height(x, z) < 4) continue;
      const h = 20 + Math.pow(r(), 2) * (Math.abs(x) < 5200 ? 260 : 80);
      tower(W, x, z, 50 + r() * 50, 50 + r() * 50, h, { color: [0xc9bfae, 0xa5705a, 0xb5b0a8][k % 3] });
    }
    // suspension bridges
    for (const [z, side] of [[-2600, -1], [-1200, 1]]) {
      const xi = islandX(z) + side * 1300, xm = side * 3300, L = Math.abs(xm - xi), cxm = (xi + xm) / 2;
      const towers = [cxm - side * L * .3, cxm + side * L * .3], deck = 70, th = 330;
      W.add('box', 'metal', cxm, deck, z, L + 200, 10, 46, 0, 0x5a5e66);
      for (const tx of towers) {
        const g = gateGeo(120, th, 34, [{ cx: 0, w: 60, h: th * .58, pointed: true, y: deck - 8 }], 6);
        g.rotateY(Math.PI / 2); g.translate(tx, 0, z); W.geo(g, 'stone', 0xb9a98e);
        for (const s2 of [-1, 1]) W.collider({ type: 'box', x: tx, y: th / 2, z: z + s2 * 45, hx: 18, hy: th / 2, hz: 15, rot: 0 });
        W.collider({ type: 'box', x: tx, y: th * .8, z, hx: 18, hy: th * .2, hz: 60, rot: 0 });
        W.add('sphere', 'blink', tx, th, z, 8, 8, 8, 0, 0xffffff, false);
      }
      W.collider({ type: 'box', x: cxm, y: deck, z, hx: (L + 200) / 2, hy: 8, hz: 23, rot: 0 });
      // main cables and hangers
      for (const s2 of [-1, 1]) {
        const pts = [];
        const xs = [xi - side * 60, towers[0], (towers[0] + towers[1]) / 2, towers[1], xm + side * 60];
        const ys = [deck + 4, th - 6, deck + 22, th - 6, deck + 4];
        for (let k = 0; k < xs.length; k++) pts.push(new THREE.Vector3(xs[k], ys[k], z + s2 * 20));
        const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
        W.geo(new THREE.TubeGeometry(curve, 80, 2.4, 5, false), 'metal', 0x8a8f99);
        for (let u = .02; u < 1; u += .012) { const p = curve.getPoint(u); if (p.y - deck > 10) W.add('cylLo', 'metal', p.x, (p.y + deck) / 2, p.z, 1.2, p.y - deck, 1.2, 0, 0x8a8f99, false); }
      }
    }
    // the torch statue on its star fort
    { const x = -2600, z = -6600, b = W.height(x, z) - 2, cu = 0x6fb7a0;
      W.add('box', 'stone', x, b + 14, z, 200, 28, 200, Math.PI / 4, 0xb9a98e);
      W.add('box', 'stone', x, b + 70, z, 70, 100, 70, 0, 0xc9bca4);
      W.add('cyl', 'stone', x, b + 195, z, 46, 150, 40, 0, cu);
      W.add('cone', 'stone', x, b + 290, z, 40, 70, 40, 0, cu, false);
      W.add('sphere', 'stone', x, b + 300, z, 26, 30, 26, 0, cu);
      W.add('cylLo', 'stone', x + 16, b + 330, z, 9, 70, 9, 0, cu, false);
      W.add('cone', 'gold', x + 16, b + 372, z, 18, 18, 18, 0, 0xffffff, false);
      W.add('sphere', 'emis', x + 16, b + 388, z, 16, 22, 16, 0, 0xffc061, false);
      for (let k = 0; k < 7; k++) { const a = -Math.PI / 2 + (k - 3) * .35; W.add('cone', 'stone', x + Math.cos(a) * 18, b + 320, z + Math.sin(a) * 18, 5, 18, 5, 0, cu, false); }
    }
    // dock cranes that swing
    { const cranes = [];
      for (let k = 0; k < 6; k++) {
        const x = 4200 + k * 420, z = -5200 + (k % 2) * 120, b = Math.max(0, W.height(x, z));
        W.add('box', 'metal', x, b + 60, z, 30, 120, 30, 0, 0xd35400);
        const piv = new THREE.Group(); piv.position.set(x, b + 124, z);
        const boom = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 170), new THREE.MeshStandardMaterial({ color: 0xe67e22, metalness: .4, roughness: .5 })); boom.position.z = 60; piv.add(boom);
        W.scene.add(piv); cranes.push(piv);
      }
      W.animate((dt, t) => cranes.forEach((p, i) => { p.rotation.y = Math.sin(t * .15 + i) * 1.2; }));
    }
    boats(W, 7, (u, off) => { const a = u * Math.PI * 2; return [Math.cos(a) * 2200 + off, -7200 + Math.sin(a) * 900]; }, 81, false);
    boats(W, 6, (u, off) => [-2300 + off, -12000 + u * 16000], 82, false);
    searchlights(W, [[0, 420, -3200], [300, 380, 700], [-400, 300, 4200], [700, 260, -1800], [-600, 340, 300]]);
    airship(W, 0, 600, 1150, 1300, 30, 0xcfd4dc);
    W.animate((dt, t) => { const k = Math.sin(t * 3) > .55 ? 1 : .15; W.mats.blink.color.setRGB(1 * k, .12 * k, .12 * k); });
  },
};

// ====================================================================================
// STAGE 5: PETRA
// ====================================================================================
const PT = { r1: H(0xb8502f), r2: H(0xd9804f), r3: H(0x8e3a26), r4: H(0xe6a271), sand: H(0xdcae72), top: H(0xcf905d), scrub: H(0x7d8c4b) };
const canyonZ = x => -900 * Math.cos(Math.PI * x / 4000) + 250 * Math.sin(x * .0011);
const strata = (h, c) => {
  const b = Math.sin(h * .085) * .5 + .5, b2 = Math.sin(h * .031 + 1) * .5 + .5;
  mix(c, PT.r1, PT.r2, b); mix(c, c, b2 > .7 ? PT.r4 : PT.r3, Math.abs(b2 - .5) * .9);
  return c;
};
const petra = {
  pal: {
    sun: [.32, .62, .72], sunCol: 0xfff0dc, sunInt: 2.5, hemiSky: 0xbcd6f5, hemiGround: 0xa85a3c, hemiInt: .9,
    zen: 0x1c50ad, mid: 0x4a8ee0, hor: 0xc4dcf0, horSun: 0xffe6c4, fog: 0xd8dde4, fogD: .000017,
    water: { deep: 0x0c4a6e, shallow: 0x2aa3a8, sky: 0x9ccbf0 }, cloud: { n: 9, alt: 3000, lit: 0xffffff, shade: 0xb6c0d0 }, night: 0, exposure: .95,
  },
  height(x, z) {
    let h = 380 + fbm(x * .0004, z * .0004) * 200 + massif(x, z, 2000, 7) * rimK(x, z, 5500, 10500) * openK(x, z);
    const t = h / 60; h = (Math.floor(t) + smooth(.72, 1, t - Math.floor(t))) * 60;
    const fl = 55 + fbm(x * .003, z * .003) * 25;
    // main canyon linking all sectors
    const w = 230 + fbm(x * .001, 3) * 120, d = Math.abs(z - canyonZ(x));
    let k = smooth(w, w + 150, d);
    // side canyons toward the spawns and slot canyons between sectors
    for (const [sx] of SECT) { const ds = Math.abs(x - sx - 500 * Math.sin(z * .0006)); if (Math.abs(z) > 600) k = Math.min(k, smooth(260, 420, ds)); }
    for (const sx of [-6000, -2000, 2000, 6000]) { const ds = Math.abs(x - sx - 300 * Math.sin(z * .0011)); k = Math.min(k, smooth(110, 190, ds)); }
    for (const [sx, sz] of SECT) k = Math.min(k, smooth(950, 1450, Math.hypot(x - sx, z - sz)));
    h = lerp(fl, h, k);
    return h;
  },
  color(x, z, h, s, c) {
    if (h < 2) return c.copy(PT.sand);
    if (h < 95 && s < .3) { c.copy(PT.sand); if (hash(Math.floor(x / 60), Math.floor(z / 60)) > .9) c.lerp(PT.scrub, .6); return c; }
    strata(h, c);
    if (s < .12) mix(c, c, PT.top, .55);
  },
  tree(x, z, h, s, r) { return h < 95 && s < .2 && r() < .08 ? { type: 'blob', s: 10 + r() * 6, c: 0x6f7f45 } : null; },
  treeCount: 1500,
  build(W) {
    const rockCol = (y, c) => strata(y, c);
    // natural arches spanning the main canyon between sectors
    for (const x of [-6000, -2000, 2000, 6000, -10200, 10200]) {
      const z = canyonZ(x), dz = canyonZ(x + 10) - z, rot = Math.atan2(10, dz);
      arch(W, x, z, rot, 760, 430, 130, 470, 330, 'rock', 0xffffff, 40, { jitter: 28, colorFn: rockCol });
    }
    // carved temple facades in the sector basins
    SECT.forEach(([sx, sz], i) => {
      const side = i % 2 ? 1 : -1, x = sx + 300, z = sz + side * 1120, b = W.height(x, z - side * 300) - 4, rot = side > 0 ? Math.PI : 0, c = 0xe0a07a;
      const L = (lx, lz) => { const [a, bb] = rotXZ(lx, lz, rot); return [x + a, z + bb]; };
      let [px, pz] = L(0, -10); W.add('box', 'stone', px, b + 130, pz, 230, 260, 40, rot, c);
      for (let k = 0; k < 6; k++) { const [cx, cz] = L(-95 + k * 38, 18); W.add('cyl', 'stone', cx, b + 55, cz, 14, 110, 14, 0, 0xf0b892, false); }
      [px, pz] = L(0, 18); W.add('box', 'stone', px, b + 118, pz, 220, 16, 22, rot, 0xd8946c, false);
      [px, pz] = L(0, 22); W.add('pyr', 'stone', px, b + 140, pz, 160, 30, 20, rot, 0xd8946c, false);
      [px, pz] = L(0, 20); W.add('cyl', 'stone', px, b + 200, pz, 50, 90, 50, 0, 0xf0b892);
      W.add('cone', 'stone', px, b + 262, pz, 60, 34, 60, 0, 0xd8946c, false);
      W.add('cylLo', 'gold', px, b + 290, pz, 10, 22, 10, 0, 0xffffff, false);
    });
    // rock pillars and buttes in the basins
    { const r = rng(91);
      for (let k = 0; k < 70; k++) {
        const [sx, sz] = SECT[k % 5], a = r() * Math.PI * 2, d = 450 + r() * 900;
        pillar(W, sx + Math.cos(a) * d, sz + Math.sin(a) * d, 30 + r() * 60, 140 + r() * 260, (y, c) => strata(y, c), null, k);
      }
    }
    balloons(W, 14, 0, -500, 7500, 320, 900, 97);
  },
};

// ====================================================================================
// STAGE 1: CASTLE VALLEY (stormy river gorge: viaducts, waterfalls, castles and a gothic citadel)
// ====================================================================================
const CV = { grass: H(0x56784a), grass2: H(0x6a8a52), moss: H(0x4a6a40), forest: H(0x26402e), rock: H(0x878a8d), rock2: H(0xa6a8a9), dark: H(0x5e6267), bank: H(0x7c7f74), snow: H(0xe9eff6), scree: H(0x989a94) };
const vRiver = x => -900 * Math.cos(Math.PI * x / 4000) + 240 * Math.sin(x * .00093 + .6) + 110 * Math.sin(x * .0024 + 2.1);
const V_ISLE = [-5300, vRiver(-5300)];
const V_CIT = [10500, 2500];
const V_SIDE = [[-10200, 1], [-7300, -1], [-3100, 1], [-500, -1], [2900, -1], [5600, 1], [8300, -1]]; // tributary gorges [x, bank]
const vBasin = (x, z) => { let b = 0; for (const [sx, sz] of SECT) b = Math.max(b, 1 - smooth(900, 2600, Math.hypot(x - sx, z - sz))); return b; };
const vIsleW = x => 1 - smooth(450, 950, Math.abs(x - V_ISLE[0]));
const vHalf = x => lerp(430, 1050, vBasin(x, vRiver(x))) + fbm(x * .0007, 4.2) * 260 + vIsleW(x) * 260;
const vRiverW = x => 115 + fbm(x * .0012, 9) * 80 + vIsleW(x) * 380;
const vForest = (x, z) => fbm(x * .0011 + 11, z * .0011 - 4);
// across-valley unit vector at x (pointing to +z bank) and along-valley tangent
const vAcross = x => { const dz = (vRiver(x + 20) - vRiver(x - 20)) / 40, l = Math.hypot(1, dz); return [-dz / l, 1 / l, 1 / l, dz / l]; };
// a point on one bank: side ±1, at distance d from the river centre line
const vBank = (x, side, d) => { const [nx, nz] = vAcross(x); return [x + side * nx * d, vRiver(x) + side * nz * d]; };
const vEdge = (x, side, back = 0) => vBank(x, side, vHalf(x) + 560 + back);
// landmark spots (pure functions of the terrain formula, so trees can avoid them before build)
const V_GATE = vEdge(-9200, -1, 320);
const V_CASTLES = [[...vEdge(-6900, 1, 230), 1.6, 170, true], [...vEdge(2500, 1, 170), .3, 230, true], [...vEdge(5300, -1, 230), -.5, 150, false], [...vEdge(-2900, -1, 260), .9, 130, false], [...vEdge(8600, 1, 260), .2, 140, false]];
const V_NOTREE = [[...V_GATE, 520], [...V_CIT, 760], ...V_CASTLES.map(c => [c[0], c[1], 330])];

const valley = {
  pal: {
    sun: [-.28, .5, .82], sunCol: 0xdfe8f4, sunInt: 2.2, hemiSky: 0x9fb2cc, hemiGround: 0x3d4a3e, hemiInt: 1.05,
    zen: 0x1f2840, mid: 0x4a5a76, hor: 0x9eadc0, horSun: 0xe2eaf4, fog: 0x8392a8, fogD: .000025,
    water: { deep: 0x1a3548, shallow: 0x3c6c7e, sky: 0x8c9fb4 }, cloud: { n: 46, alt: 2450, lit: 0xa9b4c4, shade: 0x2c3646 }, night: .4, exposure: .98,
  },
  height(x, z) {
    const rz = vRiver(x), d = Math.abs(z - rz), wi = vIsleW(x), half = vHalf(x);
    let P = 360 + fbm(x * .00045 + 3, z * .00045) * 260 + ridged(x * .0009, z * .0009, 4) * 300;
    { const t = P / 110, f = t - Math.floor(t); P = lerp(P, (Math.floor(t) + smooth(.5, .95, f)) * 110, .75); } // rock bands
    // side gorges cutting into the plateau
    for (const [gx, gs] of V_SIDE) if ((z - rz) * gs > 0) { const dg = Math.abs(x - gx - 260 * Math.sin(z * .0011 + gx)); if (dg < 330) P = lerp(P * .3 + 40, P, Math.max(smooth(140, 330, dg), smooth(4200, 5200, Math.abs(z - rz)))); }
    P = lerp(P, 650 + fbm(x * .003, z * .003) * 24, 1 - smooth(1000, 1800, Math.hypot(x - V_CIT[0], z - V_CIT[1])));
    const rim = Math.max(smooth(9600, 12600, Math.abs(z)), smooth(10900, 13600, Math.abs(x)));
    P += rim * (250 + Math.pow(ridged(x * .00028 + 7, z * .00028, 5), 1.3) * 2700);
    // stepped cliff walls: a mossy ledge part-way up, then the cliff to the forested plateau
    const k = smooth(half, half + 200, d) * .58 + smooth(half + 340, half + 540, d) * .42;
    let h = lerp(14 + fbm(x * .002, z * .002) * 36, P, k);
    const rw = vRiverW(x);
    if (d < rw + 90) h = lerp(-16, h, smooth(rw, rw + 90, d));
    if (wi > 0) { const di = Math.hypot((x - V_ISLE[0]) / 1.5, z - rz); if (di < 300) h = Math.max(h, lerp(30, -16, smooth(200, 300, di))); }
    return h;
  },
  color(x, z, h, s, c) {
    if (h < 1.5) return mix(c, CV.bank, CV.scree, fbm(x * .01, z * .01));
    const n = fbm(x * .004, z * .004);
    if (s > .3) {
      mix(c, CV.rock, CV.rock2, Math.sin(h * .06 + n * 4) * .5 + .5);
      mix(c, c, CV.dark, fbm(x * .012, z * .012) * .5);
      if (s < .45) mix(c, c, CV.moss, (.45 - s) * 4);
    } else if (h < 120) {
      const k = hash(Math.floor(x / 210 + n * 2), Math.floor(z / 170));
      c.copy(k < .55 ? CV.grass : CV.grass2);
      if (s > .22) mix(c, c, CV.rock, (s - .22) * 2.5);
    } else {
      mix(c, CV.grass, CV.moss, n * 1.4 - .2);
      mix(c, c, CV.forest, smooth(.42, .56, vForest(x, z)));
      if (s > .16) mix(c, c, CV.rock, (s - .16) * 4);
    }
    if (h > 1250) mix(c, c, CV.snow, smooth(1250, 1650, h + (n - .5) * 300) * (s > .75 ? .55 : 1));
    else if (h > 1000) mix(c, c, CV.scree, (h - 1000) / 400);
    return c;
  },
  tree(x, z, h, s, r) {
    if (h < 22 || h > 1250 || s > .33) return null;
    for (const [px, pz, pr] of V_NOTREE) if ((x - px) ** 2 + (z - pz) ** 2 < pr * pr) return null;
    const f = vForest(x, z);
    if (f > .5 || (f > .44 && r() < .5) || (h < 120 && r() < .08) || r() < .025) return { type: 'cone', s: 13 + r() * 10, c: [0x1b3527, 0x21412c, 0x2a4d31][Math.floor(r() * 3)] };
    return r() < .04 ? { type: 'blob', s: 18 + r() * 6, c: 0x3a5a33 } : null;
  },
  treeCount: 12000,
  build(W) {
    const F = vFlags(), mistV = [], mistF = [];
    const STONE = 0xaaa79f, SLATE = 0x47505c;
    // ---- viaducts across the gorge (two-tier arcades you can thread) ----
    for (const [x, o] of [[-1900, { span: 175 }], [1150, { span: 190, gate: true }], [6300, { span: 170, gate: true }]]) vViaduct(W, F, x, o, STONE);
    // ---- the ruined gate on the southern bluff above sector 1 ----
    vRuinedGate(W, F, V_GATE[0], V_GATE[1], STONE);
    // ---- island castle in the split river ----
    vIsleCastle(W, F, STONE, SLATE);
    // ---- walled castles and keeps along the cliff tops ----
    for (const [x, z, rot, keepH, round] of V_CASTLES) vCastle(W, F, x, z, { rot, keepH, round, s: 230 }, STONE, SLATE);
    // lone watchtowers on bluffs
    for (const [x, side, back] of [[-11200, 1, 120], [-4300, -1, 150], [-600, 1, 220], [3900, -1, 160], [7600, 1, 120], [-7600, 1, 600], [500, -1, 700]]) {
      const [tx, tz] = vEdge(x, side, back);
      vTower(W, F, tx, tz, 26, 120 + (x & 7) * 6, { roof: true, slate: SLATE, color: STONE });
    }
    // ---- the gothic citadel on the high plateau at the eastern end ----
    vCitadel(W, F, STONE, SLATE);
    // ---- waterfalls pouring off the cliffs (and off the citadel plateau) ----
    const falls = [];
    for (const [x, side, w] of [[-6500, -1, 70], [-2350, -1, 60], [-1500, 1, 55], [3250, 1, 95], [4300, -1, 120], [4850, 1, 80], [5900, 1, 65], [6750, -1, 70], [10150, 1, 100], [10850, 1, 75], [-10400, 1, 60]]) {
      const f = vFall(W, x, side, w);
      if (!f) continue;
      falls.push(f);
      const [bx, by, bz] = f.pts[f.pts.length - 1], r = rng(x | 0);
      for (let k = 0; k < 7; k++) { const sy = 120 + r() * 100; mistF.push([bx + (r() - .5) * w * 2, by + sy * .45 + r() * 60, bz + (r() - .5) * w * 2, 160 + r() * 160 + w, sy, .85]); }
    }
    W.waterfalls(falls, { water: 0x56809a, foam: 0xf0f5f9 });
    W.mist(mistF, { lit: 0xf4f7fa, shade: 0xc4ced8, pulse: .22, rate: 1.1, drift: .03 });
    // ---- low fog banks filling the gorge: flat sheets seen from above plus a few soft standing banks ----
    { const r = rng(404), flat = [];
      for (let x = -14500; x <= 14500; x += 300) {
        const hf = vHalf(x);
        if (r() < .75) { const [mx, mz] = vBank(x + (r() - .5) * 200, r() < .5 ? -1 : 1, r() * hf * .3), sx = hf * (1.3 + r() * .5); flat.push([mx, 90 + r() * 150, mz, sx, sx * (.5 + r() * .3), .3 + r() * .25]); }
        if (r() < .3) { const [mx, mz] = vBank(x, r() < .5 ? -1 : 1, r() * hf * .4), sx = Math.min(hf * 1.2, 500 + r() * 500); mistV.push([mx, 80 + r() * 120, mz, sx, sx * (.3 + r() * .1), .22 + r() * .15]); }
        if (r() < .12) { const side = r() < .5 ? -1 : 1, [mx, mz] = vBank(x, side, hf + 420 + r() * 120); mistV.push([mx, W.height(mx, mz) + 30 + r() * 60, mz, 300 + r() * 200, 90 + r() * 50, .25]); }
      }
      W.mist(flat, { lit: 0xe4eaf0, shade: 0xb4c0cc, pulse: .04, rate: .15, drift: .06, flat: true });
      W.mist(mistV, { lit: 0xdfe6ee, shade: 0x9aa7b6, pulse: .05, rate: .2, drift: .05 });
    }
    // ---- storm-light shafts through the cloud gaps ----
    vGodRays(W, [[-2500, 600, 420, 5200], [1800, -1500, 300, 5000], [6800, 1600, 520, 5600], [-7800, 2400, 360, 5000], [9800, -400, 280, 5200]]);
    F.build(W);
  },
};

// ---------- castle valley builders ----------
// banners and pennants merged into one waving cloth mesh
function vFlags() {
  const pos = [], col = [], wav = [], idx = [];
  const red = new THREE.Color(0x8c1d24), gold = new THREE.Color(0xc9a24c), dark = new THREE.Color(0x5e1218);
  let seed = 0;
  const sheet = (pt, nu, nv, wt, dir, cf) => {
    const b = pos.length / 3, ph = (seed++ * 1.7) % 6.28;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, p = pt(u, v), c = cf(u, v), [w, a] = wt(u, v);
      pos.push(p[0], p[1], p[2]); col.push(c.r, c.g, c.b); wav.push(dir[0], dir[1], w, a + ph);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = b + j * (nu + 1) + i; idx.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2); }
  };
  return {
    // banner hanging flat on a wall that faces (fx,fz); top edge centred at (x,y,z)
    hang(x, y, z, fx, fz, w, h) {
      const tx = -fz, tz = fx, ox = x + fx * 2.5, oz = z + fz * 2.5;
      sheet((u, v) => [ox + tx * (u - .5) * w, y - v * h + (v > .85 ? (1 - Math.abs(u - .5) * 2) * h * .16 * (v - .85) / .15 : 0), oz + tz * (u - .5) * w], 4, 10,
        (u, v) => [v * v * Math.min(6, h * .05), v * 3.2], [fx, fz],
        (u, v) => u < .1 || u > .9 || v < .06 ? gold : Math.abs(u - .5) < .12 && v > .25 && v < .6 ? gold : red);
    },
    // pennant streaming from a pole top at (x,y,z) toward angle ang
    pennant(x, y, z, len, h, ang) {
      const dx = Math.cos(ang), dz = Math.sin(ang);
      sheet((u, v) => [x + dx * len * u, y - v * h * (1 - u * .6), z + dz * len * u], 10, 2,
        (u, v) => [u * len * .14, u * 7], [-dz, dx], (u, v) => v < .2 ? gold : red);
    },
    build(W) {
      if (!pos.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('aWave', new THREE.Float32BufferAttribute(wav, 4));
      g.setIndex(idx); g.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide, emissive: 0x2a0508 });
      const uT = { value: 0 };
      mat.onBeforeCompile = sh => {
        sh.uniforms.uT = uT;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aWave; uniform float uT;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.xz += aWave.xy * aWave.z * (sin(uT * 3.1 - aWave.w) + 0.35 * sin(uT * 5.3 - aWave.w * 1.7));');
      };
      const m = new THREE.Mesh(g, mat);
      W.scene.add(m);
      W.animate((dt, t) => { uT.value = t; });
    },
  };
}
const V_WIND = .35;
// round stone tower with crenellations, optional slate cone roof and pennant. Returns the top height.
function vTower(W, F, x, z, r, h, o = {}) {
  const b = o.base ?? Math.min(W.height(x, z), W.height(x + r, z), W.height(x - r, z), W.height(x, z + r), W.height(x, z - r)) - 8;
  const mat = o.lit ? 'building' : 'stone';
  W.add('cyl', mat, x, b + h / 2, z, r * 2, h, r * 2, 0, o.color ?? 0xaaa79f);
  W.add('cyl', 'stone', x, b + h + 5, z, r * 2.25, 12, r * 2.25, 0, 0x9c9990, false);
  const nm = Math.max(6, Math.round(r / 4));
  if (!o.roof) for (let k = 0; k < nm; k++) { const a = k / nm * Math.PI * 2; W.add('box', 'stone', x + Math.cos(a) * r * 1.05, b + h + 15, z + Math.sin(a) * r * 1.05, r * .38, 10, r * .3, -a, 0x9c9990, false); }
  let top = b + h + 12;
  if (o.roof) { W.add('cone', 'stone', x, top + r * 1.3, z, r * 2.5, r * 2.6, r * 2.5, 0, o.slate ?? 0x47505c); top += r * 2.6; }
  if (o.flag !== false) { W.add('cylLo', 'metal', x, top + 18, z, 2, 36, 2, 0, 0x55585e, false); F.pennant(x, top + 35, z, r * 1.6 + 14, Math.max(8, r * .5), V_WIND); }
  return top;
}
// walled castle: curtain walls, corner towers, gatehouse and a keep
function vCastle(W, F, x, z, o, STONE, SLATE) {
  const s = o.s ?? 230, rot = o.rot ?? 0, wh = 48, hs = s / 2;
  const P = (lx, lz) => { const [a, c] = rotXZ(lx, lz, rot); return [x + a, z + c]; };
  const corners = [[-hs, -hs], [hs, -hs], [hs, hs], [-hs, hs]].map(([a, c]) => P(a, c));
  const b = Math.min(...corners.map(([a, c]) => W.height(a, c)), W.height(x, z)) - 6;
  for (let k = 0; k < 4; k++) {
    const [ax, az] = corners[k], [bx, bz] = corners[(k + 1) % 4], mx = (ax + bx) / 2, mz = (az + bz) / 2, ang = Math.atan2(bx - ax, bz - az) + Math.PI / 2;
    const g = Math.min(W.height(ax, az), W.height(bx, bz)) - 30, top = b + wh;
    W.add('box', 'stone', mx, (g + top) / 2, mz, s, top - g, 14, ang, STONE);
    for (let i = 0; i < 12; i++) { const f = (i + .5) / 12; W.add('box', 'stone', ax + (bx - ax) * f, top + 5, az + (bz - az) * f, 8, 10, 15, ang, 0x9c9990, false); }
  }
  corners.forEach(([cx, cz]) => vTower(W, F, cx, cz, 22, wh + 34, { roof: true, slate: SLATE, color: STONE, base: b, flag: false }));
  // gatehouse with a banner
  { const [gx, gz] = P(0, hs), [fx, fz] = rotXZ(0, 1, rot);
    W.add('box', 'stone', gx, b + 40, gz, 60, 80, 34, rot, STONE);
    W.add('pyr', 'stone', gx, b + 96, gz, 66, 32, 40, rot, SLATE, false);
    F.hang(gx + fx * 17, b + 70, gz + fz * 17, fx, fz, 18, 46);
  }
  // keep
  if (o.round) {
    vTower(W, F, x, z, 40, o.keepH, { base: b, lit: true, color: 0xb3b0a8 });
    vTower(W, F, x + 28, z + 26, 14, o.keepH + 36, { base: b, roof: true, slate: SLATE, color: STONE, flag: false });
  } else {
    W.add('box', 'building', x, b + o.keepH / 2, z, 80, o.keepH, 70, rot, 0xb3b0a8);
    W.add('pyr', 'stone', x, b + o.keepH + 22, z, 86, 44, 76, rot, SLATE, false);
    for (const [lx, lz] of [[-40, -35], [40, -35], [40, 35], [-40, 35]]) { const [tx, tz] = P(lx, lz); vTower(W, F, tx, tz, 10, o.keepH + 20, { base: b, roof: true, slate: SLATE, color: STONE, flag: false }); }
    W.add('cylLo', 'metal', x, b + o.keepH + 70, z, 2, 50, 2, 0, 0x55585e, false); F.pennant(x, b + o.keepH + 94, z, 46, 14, V_WIND);
  }
  const [fx, fz] = rotXZ(0, 1, rot), [kx, kz] = P(0, 41);
  F.hang(kx + fx * (o.round ? 0 : 0), b + o.keepH - 14, kz, fx, fz, 24, 70);
  // inner hall
  { const [hx, hz] = P(-60, -55); W.add('box', 'building', hx, b + 22, hz, 90, 44, 50, rot, 0xa9a59c); W.add('pyr', 'stone', hx, b + 58, hz, 96, 28, 56, rot, SLATE, false); }
}
// island castle in the split river
function vIsleCastle(W, F, STONE, SLATE) {
  const [cx, cz] = V_ISLE, b = W.height(cx, cz) - 4, rx = 255, rz = 165, N = 14, wh = 52;
  const pts = []; for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2 + .2; pts.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]); }
  for (let i = 0; i < N; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % N], L = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bx - ax, bz - az) + Math.PI / 2;
    W.add('box', 'stone', (ax + bx) / 2, b + wh / 2 - 6, (az + bz) / 2, L + 6, wh + 12, 14, ang, STONE);
    for (let k = 0; k < 6; k++) { const f = (k + .5) / 6; W.add('box', 'stone', ax + (bx - ax) * f, b + wh + 2, az + (bz - az) * f, 8, 10, 15, ang, 0x9c9990, false); }
    if (i % 2 === 0) vTower(W, F, ax, az, 20, wh + 40, { base: b - 6, roof: true, slate: SLATE, color: STONE, flag: i % 4 === 0 });
  }
  // great round keep (lit windows) with a turret
  vTower(W, F, cx + 30, cz - 10, 50, 230, { base: b - 6, lit: true, color: 0xb6b2a8 });
  vTower(W, F, cx + 62, cz + 22, 15, 262, { base: b - 6, roof: true, slate: SLATE, color: STONE, flag: false });
  F.hang(cx + 30, b + 200, cz - 10 + 51, 0, 1, 30, 90);
  F.hang(cx + 30, b + 200, cz - 10 - 51, 0, -1, 30, 90);
  // halls and a quay
  W.add('box', 'building', cx - 120, b + 26, cz + 20, 120, 52, 60, .1, 0xaaa69c); W.add('pyr', 'stone', cx - 120, b + 66, cz + 20, 126, 30, 66, .1, SLATE, false);
  W.add('box', 'building', cx - 40, b + 22, cz - 90, 80, 44, 46, -.2, 0xaaa69c); W.add('pyr', 'stone', cx - 40, b + 56, cz - 90, 86, 26, 52, -.2, SLATE, false);
  W.add('box', 'stone', cx - 330, 3, cz + 20, 120, 8, 40, 0, 0x6e5d4a, false);
}
// two-tier arcaded viaduct spanning the gorge at x0, square to the river
function vViaduct(W, F, x0, o, COL) {
  const rz = vRiver(x0), [nx, nz, tx, tz] = vAcross(x0), half = vHalf(x0);
  const hA = W.height(x0 - nx * (half + 650), rz - nz * (half + 650)), hB = W.height(x0 + nx * (half + 650), rz + nz * (half + 650));
  const deck = o.deck ?? Math.max(260, Math.min(hA, hB) - 45);
  const reach = s => { let d = 100; while (d < 3200 && W.height(x0 + s * nx * d, rz + s * nz * d) < deck - 8) d += 20; return d + 60; };
  const dA = reach(-1), dB = reach(1), L = dA + dB, ax = x0 - nx * dA, az = rz - nz * dA;
  const n = Math.max(3, Math.round(L / (o.span ?? 175))), sp = L / n, rot = Math.atan2(-nz, nx), depth = 30;
  const at = f => [ax + nx * L * f, az + nz * L * f];
  const gAt = i => { const [x1, z1] = at(i / n), [x2, z2] = at((i + 1) / n), [x, z] = at((i + .5) / n); return Math.min(W.height(x, z), W.height(x1, z1), W.height(x2, z2)) - 12; };
  for (let i = 0; i < n; i++) {
    const [x, z] = at((i + .5) / n), [x1, z1] = at(i / n), g = gAt(i), Hh = deck - g;
    const pier = (px, pz, y0, y1, hw) => W.collider({ type: 'box', x: px, y: (y0 + y1) / 2, z: pz, hx: hw, hy: (y1 - y0) / 2, hz: depth / 2 + 2, rot });
    const place = (geo, y) => { geo.rotateY(rot); geo.translate(x, y, z); W.geo(geo, 'stone', COL); };
    if (Hh < 50) { // abutment on land
      W.add('box', 'stone', x, (g + deck) / 2 - 10, z, sp + 2, Hh + 20, depth, rot, COL);
    } else if (Hh > 240) {
      const upH = Math.max(100, Hh * .36), M = deck - upH, lh = M - g, ow = sp * .64, uw = sp * .5;
      place(gateGeo(sp, lh, depth + 6, [{ cx: 0, w: ow, h: lh - 24 }]), g);
      place(gateGeo(sp, upH, depth, [{ cx: 0, w: uw, h: upH - 24 }]), M);
      W.add('box', 'stone', x, M + 3, z, sp + 1, 8, depth + 14, rot, 0x9c9990, false);
      pier(x1, z1, g, M, (sp - ow) / 2); pier(x1, z1, M, deck, (sp - uw) / 2);
      if (i === n - 1) { const [x2, z2] = at(1); pier(x2, z2, g, M, (sp - ow) / 2); pier(x2, z2, M, deck, (sp - uw) / 2); }
      W.collider({ type: 'box', x, y: (g + lh - 24 - ow * .2 + M) / 2, z, hx: sp / 2, hy: (M - (g + lh - 24 - ow * .2)) / 2, hz: depth / 2 + 3, rot });
      W.collider({ type: 'box', x, y: (M + upH - 24 - uw * .2 + deck) / 2, z, hx: sp / 2, hy: (deck - (M + upH - 24 - uw * .2)) / 2, hz: depth / 2 + 2, rot });
    } else {
      const ow = sp * .62, oh = Hh - 26;
      place(gateGeo(sp, Hh, depth, [{ cx: 0, w: ow, h: oh }]), g);
      pier(x1, z1, g, deck, (sp - ow) / 2);
      if (i === n - 1) { const [x2, z2] = at(1); pier(x2, z2, g, deck, (sp - ow) / 2); }
      W.collider({ type: 'box', x, y: (g + oh - ow * .2 + deck) / 2, z, hx: sp / 2, hy: (deck - (g + oh - ow * .2)) / 2, hz: depth / 2 + 2, rot });
    }
  }
  // deck, parapets and merlons
  W.add('box', 'stone', x0 + nx * (dB - dA) / 2, deck + 4, rz + nz * (dB - dA) / 2, L, 8, depth + 8, rot, 0x8f8c85, false);
  W.collider({ type: 'box', x: x0 + nx * (dB - dA) / 2, y: deck + 6, z: rz + nz * (dB - dA) / 2, hx: L / 2, hy: 12, hz: depth / 2 + 4, rot });
  for (let d = 8; d < L; d += 15) for (const s of [-1, 1]) { const [px, pz] = at(d / L); W.add('box', 'stone', px + tx * s * (depth / 2 + 2), deck + 13, pz + tz * s * (depth / 2 + 2), 7, 10, 4, rot, 0x9c9990, false); }
  // gatehouse towers over the middle pier
  if (o.gate) {
    const i = Math.round(n / 2), [px, pz] = at(i / n);
    for (const s of [-1, 1]) {
      const qx = px + tx * s * (depth / 2 + 14), qz = pz + tz * s * (depth / 2 + 14);
      W.add('box', 'stone', qx, deck + 45, qz, 40, 110, 28, rot, COL);
      W.add('pyr', 'stone', qx, deck + 120, qz, 46, 40, 34, rot, 0x47505c, false);
      W.add('cylLo', 'metal', qx, deck + 160, qz, 2, 44, 2, 0, 0x55585e, false); F.pennant(qx, deck + 180, qz, 40, 12, V_WIND);
      F.hang(qx + tx * s * 15, deck + 85, qz + tz * s * 15, tx * s, tz * s, 22, 60);
    }
  }
  return deck;
}
// a broken top edge for ruined masonry
function vRuinGeo(w, h, d, holes, seed) {
  const r = rng(seed), s = new THREE.Shape(), N = 16;
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0);
  let cx = w / 2;
  for (let i = 0; i < N; i++) {
    const edge = i < 2 || i > N - 3;
    const y = h * (edge ? .62 + r() * .25 : r() < .2 ? .64 + r() * .1 : .84 + r() * .16);
    s.lineTo(cx, y); cx -= w / N; s.lineTo(cx, y);
  }
  s.lineTo(-w / 2, 0);
  for (const o of holes) {
    const p = new THREE.Path(), rr = o.w / 2, top = o.h - rr;
    p.moveTo(o.cx - rr, 0); p.lineTo(o.cx - rr, top); p.absarc(o.cx, top, rr, Math.PI, 0, true); p.lineTo(o.cx + rr, 0); p.lineTo(o.cx - rr, 0);
    s.holes.push(p);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 10 });
  g.translate(0, 0, -d / 2);
  return g;
}
function vRuinedGate(W, F, x, z, COL) {
  const [, , tx, tz] = vAcross(-9200), rot = Math.atan2(-tz, tx); // wall runs along the valley, arches face the river
  const b = Math.min(W.height(x, z), W.height(x - 260, z), W.height(x + 260, z)) - 10, w = 560, h = 300, d = 46;
  const holes = [{ cx: 0, w: 140, h: 175 }, { cx: -175, w: 80, h: 125 }, { cx: 175, w: 80, h: 125 }];
  const g = vRuinGeo(w, h, d, holes, 7); g.rotateY(rot); g.translate(x, b, z); W.geo(g, 'stone', COL);
  // colliders: piers between the openings, lintels above them
  const solid = [[-280, -215], [-135, -70], [70, 135], [215, 280]];
  for (const [a, c] of solid) { const [ox, oz] = rotXZ((a + c) / 2, 0, rot); W.collider({ type: 'box', x: x + ox, y: b + h * .4, z: z + oz, hx: (c - a) / 2, hy: h * .4, hz: d / 2, rot }); }
  for (const o of holes) { const y0 = b + o.h - o.w * .2, y1 = b + h * .8, [ox, oz] = rotXZ(o.cx, 0, rot); W.collider({ type: 'box', x: x + ox, y: (y0 + y1) / 2, z: z + oz, hx: o.w / 2, hy: (y1 - y0) / 2, hz: d / 2, rot }); }
  // banners on the valley face and on the back
  const [fx, fz] = rotXZ(0, 1, rot);
  for (const s of [-1, 1]) for (const lx of [-245, 245, -102, 102]) { const [ox, oz] = rotXZ(lx, s * (d / 2), rot); F.hang(x + ox, b + 225, z + oz, fx * s, fz * s, lx * lx > 20000 ? 34 : 26, lx * lx > 20000 ? 120 : 80); }
  // flanking ruined towers and broken curtain walls
  const r = rng(17);
  for (const s of [-1, 1]) {
    const [ox, oz] = rotXZ(s * 330, 0, rot);
    vTower(W, F, x + ox, z + oz, 42, s > 0 ? 190 : 250, { base: b, color: COL });
    for (let k = 0; k < 3; k++) {
      const [wx, wz] = rotXZ(s * (480 + k * 190), (r() - .5) * 60, rot), px = x + wx, pz = z + wz, gb = W.height(px, pz) - 12, wh = 70 + r() * 70;
      const seg = vRuinGeo(170, wh, 22, k === 1 ? [{ cx: 0, w: 46, h: wh * .55 }] : [], 30 + k + (s > 0 ? 5 : 0)); seg.rotateY(rot + (r() - .5) * .3); seg.translate(px, gb, pz); W.geo(seg, 'stone', COL);
      W.collider({ type: 'box', x: px, y: gb + wh * .4, z: pz, hx: 85, hy: wh * .4, hz: 12, rot });
      if (k === 1) vTower(W, F, px + Math.cos(rot) * s * 95, pz - Math.sin(rot) * s * 95, 24, wh + 50, { base: gb, color: COL });
    }
  }
  // tall banner poles beside the arch
  for (const s of [-1, 1]) { const [ox, oz] = rotXZ(s * 120, 70, rot), px = x + ox, pz = z + oz, gb = W.height(px, pz); W.add('cylLo', 'metal', px, gb + 90, pz, 3, 180, 3, 0, 0x4a4d52, false); F.pennant(px, gb + 178, pz, 70, 22, V_WIND); }
  // rubble
  for (let k = 0; k < 40; k++) { const [ox, oz] = rotXZ((r() - .5) * 1000, (r() - .5) * 200, rot), px = x + ox, pz = z + oz, s2 = 6 + r() * 16; W.add('box', 'stone', px, W.height(px, pz) + s2 * .3, pz, s2 * 1.4, s2, s2, r() * 3, 0x8e8b84, false); }
}
function vCitadel(W, F, STONE, SLATE) {
  const [cx, cz] = V_CIT, b = W.height(cx, cz) - 6, rot = .12, LIT = 0xc4bfb3, K = 1.45;
  const P = (lx, lz) => { const [a, c] = rotXZ(lx * K, lz * K, rot); return [cx + a, cz + c]; };
  const [fx, fz] = rotXZ(0, -1, rot); // the facade faces the river (south)
  // outer curtain wall with drum towers
  const hx = 420, hz = 300, wh = 60;
  const cs = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]];
  for (let k = 0; k < 4; k++) {
    const [a1, c1] = cs[k], [a2, c2] = cs[(k + 1) % 4], [ax, az] = P(a1, c1), [bx, bz] = P(a2, c2), L = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bx - ax, bz - az) + Math.PI / 2;
    W.add('box', 'stone', (ax + bx) / 2, b + wh / 2 - 15, (az + bz) / 2, L, wh + 30, 18, ang, STONE);
    const nm = Math.round(L / 20);
    for (let i = 0; i < nm; i++) { const f = (i + .5) / nm; W.add('box', 'stone', ax + (bx - ax) * f, b + wh + 5, az + (bz - az) * f, 9, 10, 19, ang, 0x9c9990, false); }
    for (const f of [0, .5]) { const tx = ax + (bx - ax) * f, tz = az + (bz - az) * f; vTower(W, F, tx, tz, 34, wh + 70, { base: b, roof: true, slate: SLATE, color: STONE, flag: f === 0 }); }
  }
  // gatehouse in the river-facing wall
  { const [gx, gz] = P(0, -hz); for (const s2 of [-1, 1]) { const [ox, oz] = rotXZ(s2 * 50, 0, rot); vTower(W, F, gx + ox, gz + oz, 26, wh + 90, { base: b, roof: true, slate: SLATE, color: STONE, flag: false }); }
    F.hang(gx + fx * 10, b + wh + 40, gz + fz * 10, fx, fz, 30, 90); }
  // raised inner ward
  { const [px, pz] = P(0, 30); W.add('box', 'stone', px, b + 25, pz, 560 * K, 54, 400 * K, rot, 0x9a978f); }
  const b2 = b + 52;
  // great hall with a pointed-arch facade
  { const [px, pz] = P(0, 40);
    W.add('box', 'building', px, b2 + 85, pz, 320 * K, 170, 110 * K, rot, LIT);
    W.add('pyr', 'stone', px, b2 + 210, pz, 328 * K, 80, 118 * K, rot, SLATE, false);
    const fac = gateGeo(290, 230, 16, [-90, 0, 90].map(c => ({ cx: c, w: 50, h: c ? 150 : 195, pointed: true })), 6);
    fac.rotateY(rot); const [qx, qz] = P(0, -18); fac.translate(qx, b2, qz); W.geo(fac, 'stone', STONE);
    for (const lx of [-125, -62, 62, 125]) { const [hx2, hz2] = P(lx, -26); F.hang(hx2, b2 + 160, hz2, fx, fz, 34, 120); }
  }
  // the great tower and its crown of spires
  { const [px, pz] = P(0, 120), th = 330, tw = 120;
    W.add('box', 'building', px, b2 + th / 2, pz, tw, th, tw, rot, LIT);
    W.add('box', 'stone', px, b2 + th + 6, pz, tw + 14, 12, tw + 14, rot, 0x9c9990, false);
    for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const [ox, oz] = rotXZ(lx * tw / 2, lz * tw / 2, rot), tx = px + ox, tz = pz + oz; W.add('cylLo', 'stone', tx, b2 + th + 34, tz, 26, 68, 26, 0, STONE, false); W.add('cone', 'stone', tx, b2 + th + 108, tz, 30, 80, 30, 0, SLATE, false); }
    W.add('pyr', 'stone', px, b2 + th + 100, pz, 86, 200, 86, rot + Math.PI / 4, SLATE);
    W.add('cylLo', 'gold', px, b2 + th + 220, pz, 4, 40, 4, 0, 0xffffff, false);
    for (const [lx, lz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { const [ox, oz] = rotXZ(lx * (tw / 2 + 1), lz * (tw / 2 + 1), rot), [dx, dz] = rotXZ(lx, lz, rot); F.hang(px + ox, b2 + th - 24, pz + oz, dx, dz, 38, 150); }
  }
  // ring of slender gothic spires
  { const r = rng(55);
    for (let k = 0; k < 16; k++) {
      const a = k / 16 * Math.PI * 2 + .2, rr = 200 + (k % 3) * 40, [tx, tz] = P(Math.cos(a) * rr * 1.25, 60 + Math.sin(a) * rr * .8);
      const h = 150 + r() * 190 + (k % 4 === 0 ? 80 : 0), rad = 16 + r() * 10;
      W.add('cyl', k % 2 ? 'building' : 'stone', tx, b2 + h / 2, tz, rad * 2, h, rad * 2, 0, LIT);
      W.add('cylLo', 'stone', tx, b2 + h + 4, tz, rad * 2.3, 8, rad * 2.3, 0, 0x9c9990, false);
      W.add('cone', 'stone', tx, b2 + h + 8 + rad * 2.5, tz, rad * 2.3, rad * 5, rad * 2.3, 0, SLATE);
      if (k % 3 === 0) { W.add('cylLo', 'metal', tx, b2 + h + rad * 5 + 22, tz, 2, 30, 2, 0, 0x55585e, false); F.pennant(tx, b2 + h + rad * 5 + 36, tz, 40, 12, V_WIND); }
    }
  }
  // chapel with a tall flèche
  { const [px, pz] = P(-190, 150); W.add('box', 'building', px, b2 + 60, pz, 100, 120, 210, rot, LIT); W.add('pyr', 'stone', px, b2 + 150, pz, 106, 60, 216, rot, SLATE, false); W.add('cone', 'stone', px, b2 + 230, pz, 20, 160, 20, 0, SLATE); }
}
// waterfall ribbon: a stream crossing the plateau to the cliff lip, then down the cliff into the river
function vFall(W, x, side, w) {
  const [nx, nz, tx, tz] = vAcross(x), half = vHalf(x), rw = vRiverW(x), rz = vRiver(x);
  const pts = []; let ledge = null;
  for (let d = half + 560 + 260; d > rw - 40; d -= 18) {
    const px = x + side * nx * d, pz = rz + side * nz * d, h = W.height(px, pz);
    const sl = Math.abs(W.height(px + side * nx * 25, pz + side * nz * 25) - W.height(px - side * nx * 25, pz - side * nz * 25)) / 50;
    const off = 4 + Math.min(1, sl) * 14, pull = Math.min(1, sl) * 18; // hang off the face, not inside it
    const y = Math.max(.6, h + off);
    pts.push([px - side * nx * pull, y, pz - side * nz * pull]);
    if (!ledge && d < half + 340 && d > half + 200) ledge = [px, y, pz];
    if (h < -4) break;
  }
  if (pts.length < 6) return null;
  return { pts, w, side: [tx, tz], ledge };
}
function vGodRays(W, list) {
  const sd = new THREE.Vector3(...W.pal.sun).normalize(), Y = new THREE.Vector3(0, 1, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uT: { value: 0 }, uCol: { value: new THREE.Color(0xc8d6ea) } },
    vertexShader: `varying vec2 vUv; varying vec3 vN, vW; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vN = mat3(modelMatrix) * normal; vW = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform vec3 uCol; uniform float uT; varying vec2 vUv; varying vec3 vN, vW; void main(){
      vec3 tc = cameraPosition - vW; float d = length(tc);
      float vF = abs(dot(normalize(vN), tc / d)) * smoothstep(2000.0, 5000.0, d);
      float a = pow(vF, 2.5) * smoothstep(0.0, 0.45, vUv.y) * smoothstep(1.0, 0.75, vUv.y) * (0.7 + 0.3 * sin(uT * 0.35 + vUv.x * 18.85)) * 0.06;
      gl_FragColor = vec4(uCol, a); }`,
  });
  const ms = [];
  for (const [x, z, r, len] of list) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.2, r * 2, len, 24, 1, true), mat);
    m.quaternion.setFromUnitVectors(Y, sd);
    m.position.set(x, 0, z).addScaledVector(sd, len / 2);
    W.scene.add(m); ms.push(m);
  }
  W.animate((dt, t) => { mat.uniforms.uT.value = t; });
}


// ====================================================================================
// STAGE 7: NORTHERN FJORDS (midnight sun: sheer fjord walls, waterfalls, a stave church, a bridge to fly under)
// ====================================================================================
const NF = { snow: H(0xeef3f8), rock: H(0x6f7479), rock2: H(0x8c9196), moss: H(0x5f7a4a), grass: H(0x76924f), heath: H(0x8a7a52), shingle: H(0x5b5a56), forest: H(0x2f4a32) };
const fjZ = x => -900 * Math.cos(Math.PI * x / 4000) + 260 * Math.sin(x * .0007 + 1.3);
const fjBasin = (x, z) => { let b = 0; for (const [sx, sz] of SECT) b = Math.max(b, 1 - smooth(900, 2600, Math.hypot(x - sx, z - sz))); return b; };
const fjHalf = x => 620 + 720 * fjBasin(x, fjZ(x)) + fbm(x * .0008, 5.5) * 260;
const fjBRIDGES = [-6000, 2000];
const fjord = {
  pal: {
    sun: [.62, .16, -.77], sunCol: 0xffd2a0, sunInt: 2.5, hemiSky: 0xa8c0e0, hemiGround: 0x3c4a50, hemiInt: 1.0,
    zen: 0x23407c, mid: 0x6b8fc8, hor: 0xe8d2bc, horSun: 0xffc488, fog: 0xbcc6d6, fogD: .00002,
    water: { deep: 0x0a2836, shallow: 0x1d5866, sky: 0xaac2de }, cloud: { n: 22, alt: 2300, lit: 0xffe0c0, shade: 0x6c7890 }, night: .15, exposure: 1.0,
  },
  height(x, z) {
    const d = Math.abs(z - fjZ(x)), half = fjHalf(x);
    let k = smooth(half, half + 420, d);
    // side fjords out along the spawn lanes, and narrow sounds between the sectors
    for (const [sx] of SECT) { const dl = Math.abs(x - sx - 240 * Math.sin(z * .0009 + sx)); if (Math.abs(z) > 1400) k = Math.min(k, smooth(330, 640, dl)); }
    for (const sx of [-10000, -6000, -2000, 2000, 6000, 10000]) { const dl = Math.abs(x - sx - 160 * Math.sin(z * .0014)); if (Math.abs(z - fjZ(x)) < 4200) k = Math.min(k, smooth(120, 260, dl) * .8 + .2); }
    let P = 560 + fbm(x * .0005, z * .0005) * 420 + ridged(x * .0011 + 2, z * .0011, 4) * 280 + massif(x, z, 2300, 4) * rimK(x, z, 6500, 11500);
    { const t = P / 140, f = t - Math.floor(t); P = lerp(P, (Math.floor(t) + smooth(.55, .95, f)) * 140, .55); } // glacial benches
    P *= lerp(.45, 1, laneK(x, z));
    let h = lerp(-45, P, k);
    // skerries: low rocky islets in the open water
    const sk = fbm(x * .004 + 9, z * .004 - 3); if (k < .3 && sk > .7) h = Math.max(h, (sk - .7) * 520 - 30);
    return h;
  },
  color(x, z, h, s, c) {
    if (h < 6) return c.copy(NF.shingle);
    if (s > .55) return mix(c, NF.rock, NF.rock2, fbm(x * .004, h * .01));
    if (h > 1050 || (h > 760 && s < .25)) return mix(c, NF.rock2, NF.snow, smooth(760, 1150, h) * (1 - smooth(.35, .55, s)) + .25);
    mix(c, NF.grass, NF.moss, fbm(x * .002, z * .002) * 1.5 - .2);
    if (h > 450) mix(c, c, NF.heath, smooth(450, 700, h));
    if (s > .3) mix(c, c, NF.rock, smooth(.3, .55, s));
  },
  tree(x, z, h, s, r) { return h > 8 && h < 520 && s < .32 && r() < .55 ? { type: 'cone', s: 9 + r() * 6, c: [0x2b4630, 0x34533a, 0x263f2b][Math.floor(r() * 3)] } : null; },
  treeCount: 4500,
  build(W) {
    const r = rng(131);
    // waterfalls down the fjord walls: a white ribbon and a spray cloud at the foot
    for (let k = 0; k < 18; k++) {
      const x = -10500 + k * 1230 + (r() - .5) * 300, side = k % 2 ? 1 : -1, half = fjHalf(x);
      if (nearSector(x, fjZ(x), 1200)) continue;
      const zt = fjZ(x) + side * (half + 430), zb = fjZ(x) + side * (half + 20), top = W.height(x, zt);
      if (top < 300 || W.height(x, zb) > 40 || [.25, .5, .75].some(q => W.height(x, zt + (zb - zt) * q) > top * (1.02 - q * .55))) continue; // only straight down a steep wall
      // a ribbon that hugs the wall from the rim to the water (a strip of quads 3 m proud of the rock)
      const N = 14, ww = 22 + r() * 22, pos = [];
      for (let t = 0; t < N; t++) for (const q of [t, t + 1]) { const zq = zt + (zb - zt) * q / N, yq = Math.max(0, W.height(x, zq)) + 3 - side * 0; pos.push(x - ww / 2, yq, zq - side * 3, x + ww / 2, yq, zq - side * 3); }
      const ix = []; for (let t = 0; t < N; t++) { const a = t * 4; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2, a, a + 2, a + 1, a + 1, a + 2, a + 3); } // both faces
      const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setIndex(ix); rg.computeVertexNormals();
      W.geo(rg, 'emis', 0xe8f4ff);
      W.add('blob', 'cloth', x, 18, zb - side * 30, 120, 50, 90, 0, 0xf2f6fa, false);
    }
    // red fishing cabins on stilts along the shore
    for (let k = 0, n = 0; k < 2600 && n < 160; k++) {
      const x = (r() - .5) * 26000, side = r() < .5 ? -1 : 1, z = fjZ(x) + side * (fjHalf(x) + 30 + r() * 120), h = W.height(x, z);
      if (h < 3 || h > 22 || nearSector(x, z, 500)) continue;
      n++; const rot = r() * .4, col = [0x9b2a22, 0xa8341f, 0xe2c36a, 0xf2efe6][Math.floor(r() * 4)];
      W.add('box', 'building', x, h + 9, z, 26, 18, 16, rot, col);
      W.add('pyr', 'stone', x, h + 23, z, 22, 10, 13, rot, 0x2b2b2e, false);
    }
    // stave churches on bluffs above two basins: stacked dark-tarred roofs and dragon-head spires
    for (const [sx, sz, side] of [[-4000, 900, 1], [4000, 900, -1]]) {
      const x = sx + 260, z = sz + side * 1500, b = W.height(x, z) - 2;
      for (let t = 0; t < 4; t++) {
        const w = 70 - t * 15, y = b + 20 + t * 30;
        W.add('box', 'stone', x, y, z, w, 26, w, .3, 0x4a2c1a);
        W.add('pyr', 'stone', x, y + 24, z, w * 1.25, 24, w * 1.25, .3, 0x2a1a10, false);
      }
      W.add('cone', 'stone', x, b + 170, z, 18, 60, 18, 0, 0x2a1a10);
      W.add('cylLo', 'gold', x, b + 206, z, 3, 14, 3, 0, 0xffffff, false);
    }
    // lighthouses at the fjord mouths
    for (const x of [-12600, 12600]) {
      const z = fjZ(x) + 900, b = Math.max(4, W.height(x, z));
      W.add('cyl', 'stone', x, b + 45, z, 22, 90, 22, 0, 0xf4f4f0);
      W.add('cyl', 'stone', x, b + 60, z, 23, 14, 23, 0, 0xc0392b, false);
      W.add('cyl', 'glass', x, b + 98, z, 16, 16, 16, 0, 0xfff2c0, false);
      W.add('sphere', 'blink', x, b + 112, z, 9, 9, 9, 0, 0xffffff, false);
    }
    // two cable-stayed bridges across the fjord: fly under the decks or between the stays
    for (const bx of fjBRIDGES) {
      const zc = fjZ(bx), half = fjHalf(bx) + 260, deck = 120, th = 420;
      W.add('box', 'metal', bx, deck, zc, 34, 10, half * 2 + 300, 0, 0x5e636b);
      W.collider({ type: 'box', x: bx, y: deck, z: zc, hx: 17, hy: 8, hz: half + 150, rot: 0 });
      for (const s of [-1, 1]) {
        const tz = zc + s * half * .55;
        const g = gateGeo(110, th, 30, [{ cx: 0, w: 56, h: deck + 90, y: 0 }], 4); g.translate(bx, -40, tz); W.geo(g, 'stone', 0xb9bec4); // portal: the deck runs through it
        for (const lx of [-41, 41]) W.collider({ type: 'box', x: bx + lx, y: th / 2 - 40, z: tz, hx: 14, hy: th / 2, hz: 15, rot: 0 });
        W.collider({ type: 'box', x: bx, y: deck + 90 + (th - deck - 130) / 2, z: tz, hx: 55, hy: (th - deck - 130) / 2, hz: 15, rot: 0 });
        W.add('sphere', 'blink', bx, th - 36, tz, 8, 8, 8, 0, 0xffffff, false);
        // fan of stays from the tower top to the deck on both sides
        const stays = [];
        for (const dir of [-1, 1]) for (let q = 1; q <= 5; q++) {
          const dz = dir * q * half * .085, a = new THREE.Vector3(bx, th - 60, tz), e = new THREE.Vector3(bx, deck + 5, tz + dz * 1.6);
          stays.push(new THREE.TubeGeometry(new THREE.LineCurve3(a, e), 1, 1.6, 4));
        }
        for (const sg of stays) W.geo(sg, 'metal', 0xdfe4ea);
      }
    }
    // cruise ships and ferries along the fjord, sailboats near the shore
    const fjPath = (u, off) => { const x = -13500 + u * 27000; return [x, fjZ(x) + off]; };
    boats(W, 4, fjPath, 133, false);
    boats(W, 10, (u, off) => fjPath(u, off * 4 + 260), 134, true);
  },
};

// ====================================================================================
// STAGE 8: FIRE ISLANDS (tropical volcanic archipelago: two smoking cones, lava, lagoons and sea stacks)
// ====================================================================================
const FI = { sand: H(0xe8d6a8), wet: H(0xc8b088), jungle: H(0x2f6b2a), jungle2: H(0x3f8a34), basalt: H(0x2b2628), ash: H(0x6a6460), scorch: H(0x4a2a20), reef: H(0x6fd1c4) };
const FI_VOLC = [[-11600, 3400, 2100], [11600, -3800, 1700]]; // off to the flanks, clear of the fights and the spawn lanes
const FI_ISLES = (() => { const r = rng(211), out = []; for (let k = 0; k < 46; k++) { const x = (r() - .5) * 26000, z = (r() - .5) * 26000; if (Math.min(...SECT.map(([sx, sz]) => Math.hypot(x - sx, z - sz))) < 1500 || FI_VOLC.some(([vx, vz]) => Math.hypot(x - vx, z - vz) < 4000) || Math.hypot(x, Math.abs(z) - 11200) < 2400) continue; out.push([x, z, 500 + r() * 1300, 120 + r() * 520]); } return out; })();
const volcano = {
  pal: {
    sun: [-.55, .3, .78], sunCol: 0xffd9a8, sunInt: 2.7, hemiSky: 0x9fd0f0, hemiGround: 0x4a5a3c, hemiInt: 1.05,
    zen: 0x1858b8, mid: 0x48a0e0, hor: 0xd2ecf4, horSun: 0xffd0a0, fog: 0xc8e0ea, fogD: .000017,
    water: { deep: 0x0b4f7a, shallow: 0x2ac0c4, sky: 0xa8d8f0 }, cloud: { n: 26, alt: 2600, lit: 0xffffff, shade: 0xa8b8cc }, night: 0, exposure: 1.0,
  },
  height(x, z) {
    let h = -45;
    // a lagoon atoll round every sector: a broken reef ring with a low wooded islet
    for (const [sx, sz] of SECT) {
      const d = Math.hypot(x - sx, z - sz), a = Math.atan2(z - sz, x - sx);
      const ring = 1 - smooth(60, 200, Math.abs(d - 1300 - 120 * Math.sin(a * 3 + sx)));
      if (ring > 0 && Math.sin(a * 5 + sx * .001) > -.35) h = Math.max(h, lerp(-45, 8 + fbm(x * .01, z * .01) * 14, ring));
      const isl = 1 - smooth(0, 360, Math.hypot(x - sx - 520, z - sz + 300));
      if (isl > 0) h = Math.max(h, lerp(-45, 70, isl ** .6));
    }
    // jungle islands
    for (const [ix, iz, R, pk] of FI_ISLES) {
      const d = Math.hypot(x - ix, z - iz) / (R * (.8 + .35 * fbm(x * .0012, z * .0012)));
      if (d < 1.15) h = Math.max(h, lerp(-45, pk * Math.pow(Math.max(0, 1 - d), 1.3) + 10, smooth(1.15, .85, d)) + ridged(x * .003, z * .003, 3) * pk * .25 * Math.max(0, 1 - d));
    }
    // the volcanoes: a concave cone with a crater, gullied by ridged noise
    for (const [vx, vz, pk] of FI_VOLC) {
      const d = Math.hypot(x - vx, z - vz), R = pk * 1.7;
      if (d < R * 1.1) {
        let v = pk * Math.pow(Math.max(0, 1 - d / R), 1.6) + ridged(x * .002, z * .002, 4) * 160 * Math.max(0, 1 - d / R);
        const cr = pk * .16; if (d < cr) v -= (cr - d) * 1.1;
        h = Math.max(h, lerp(-45, v, smooth(R * 1.1, R * .9, d)));
      }
    }
    return h;
  },
  color(x, z, h, s, c) {
    if (h < -8) return c.copy(FI.reef);
    if (h < 7) return c.copy(h < 2 ? FI.wet : FI.sand);
    let vd = 1e9, vp = 1; for (const [vx, vz, pk] of FI_VOLC) { const d = Math.hypot(x - vx, z - vz) / (pk * 1.7); if (d < vd) { vd = d; vp = pk; } }
    if (vd < .62) return mix(c, FI.basalt, vd < .2 ? FI.scorch : FI.ash, vd < .2 ? .7 : fbm(x * .003, z * .003));
    mix(c, FI.jungle, FI.jungle2, fbm(x * .003, z * .003) * 1.5 - .2);
    if (vd < .9) mix(c, c, FI.basalt, smooth(.9, .62, vd));
    if (s > .45) mix(c, c, FI.basalt, smooth(.45, .7, s));
  },
  tree(x, z, h, s, r) { return h > 6 && h < 700 && s < .4 && r() < .7 ? { type: 'blob', s: 12 + r() * 9, c: [0x2c7a2a, 0x3c8f30, 0x24662a][Math.floor(r() * 3)] } : null; },
  treeCount: 5000,
  build(W) {
    const r = rng(219);
    for (const [vx, vz, pk] of FI_VOLC) {
      const top = W.height(vx + pk * .16, vz);
      // lava lake in the crater and glowing flows down the flanks
      W.add('cyl', 'emis', vx, W.height(vx, vz) + 12, vz, pk * .26, 6, pk * .26, 0, 0xff5a14, false);
      for (let f = 0; f < 5; f++) {
        const a = f * 1.3 + .4; let px = vx + Math.cos(a) * pk * .2, pz = vz + Math.sin(a) * pk * .2;
        for (let st = 0; st < 26; st++) {
          const y = W.height(px, pz); if (y < 4) break;
          W.add('blob', 'emis', px, y + 3, pz, 38 - st * .8, 8, 38 - st * .8, 0, st < 8 ? 0xff6a1a : 0xd8400c, false);
          // walk downhill
          let bx = 0, bz = 0, best = y; for (let q = 0; q < 8; q++) { const qa = q * Math.PI / 4, tx = px + Math.cos(qa) * 70, tz = pz + Math.sin(qa) * 70, ty = W.height(tx, tz); if (ty < best) { best = ty; bx = tx - px; bz = tz - pz; } }
          if (!bx && !bz) break; px += bx; pz += bz;
        }
      }
      // ash plume drifting downwind
      for (let k = 0; k < 30; k++) { const y = top + 120 + k * 75 + r() * 60, s = 180 + k * 38 + r() * 120, lean = k * k * 2.2; W.add('blob', 'cloth', vx + lean + (r() - .5) * s * .5, y, vz + lean * .4 + (r() - .5) * s * .5, s, s * (.55 + r() * .3), s * (.8 + r() * .4), r() * 6, [0x7a7470, 0x8c8680, 0x6c6662, 0x969088][Math.floor(r() * 4)], false); }
      W.collider({ type: 'cone', x: vx, y: pk / 2, z: vz, hx: pk * 1.3, hy: pk / 2, hz: pk * 1.3, rot: 0 });
    }
    // sea stacks round the sector lagoons
    SECT.forEach(([sx, sz], i) => {
      for (let k = 0; k < 9; k++) { const a = k * .7 + i, d = 700 + r() * 500; pillar(W, sx + Math.cos(a) * d, sz + Math.sin(a) * d, 30 + r() * 40, 120 + r() * 220, (y, c) => mix(c, FI.basalt, FI.ash, y / 400), 0x2f7a2c, i * 9 + k); }
      // overwater bungalows on a curving pier in each lagoon
      for (let k = 0; k < 12; k++) { const a = -1.2 + k * .2, x = sx + Math.cos(a) * 900, z = sz + Math.sin(a) * 900; W.add('box', 'building', x, 9, z, 18, 10, 18, a, 0xe8dcc0); W.add('pyr', 'stone', x, 18, z, 22, 10, 22, a + .78, 0x8a6a3a, false); }
    });
    // a ruined stepped temple on the biggest jungle island
    { const [ix, iz, R] = FI_ISLES.reduce((a, b) => (b[3] > a[3] ? b : a)); const b = W.height(ix, iz) - 4;
      for (let t = 0; t < 6; t++) W.add('box', 'stone', ix, b + 12 + t * 22, iz, 180 - t * 26, 22, 180 - t * 26, 0, 0x8f8a74);
      W.add('box', 'stone', ix, b + 160, iz, 34, 30, 34, 0, 0x7a7562); }
    boats(W, 12, (u, off) => { const a = u * Math.PI * 2; return [Math.cos(a) * 9000 + off, Math.sin(a) * 4600 + off]; }, 223, true);
    balloons(W, 6, 0, 0, 7000, 400, 900, 227);
  },
};

// ====================================================================================
// STAGE 9: NEON SKYLINE (night megacity on a river: glowing canyons of towers, signs and searchlights)
// ====================================================================================
const NC = { street: H(0x2a2c36), street2: H(0x343744), park: H(0x1f3a2a), bank: H(0x3a3c44), hill: H(0x232a24), rock: H(0x3c3e44), snow: H(0xb8c0d4) };
const ncRiver = x => -900 * Math.cos(Math.PI * x / 4000) + 180 * Math.sin(x * .0009);
const NEON = [0xff3fa4, 0x2ff3ff, 0x9a5cff, 0xffb02e, 0x3dff8a, 0xff4040];
const neon = {
  pal: {
    sun: [-.35, .5, .6], sunCol: 0x8ea4ff, sunInt: .6, hemiSky: 0x2c3866, hemiGround: 0x1c1428, hemiInt: .8,
    zen: 0x04061a, mid: 0x10163a, hor: 0x3a2a5e, horSun: 0x6c4a90, fog: 0x1e1a3c, fogD: .000028,
    water: { deep: 0x050a1c, shallow: 0x142458, sky: 0x2c3264 }, cloud: { n: 12, alt: 2800, lit: 0x5a5890, shade: 0x181830 }, night: 1, exposure: 1.1,
  },
  height(x, z) {
    const d = Math.abs(z - ncRiver(x)), w = 170 + fbm(x * .001, 2) * 60;
    let h = 14 + fbm(x * .0008, z * .0008) * 30;
    h = lerp(-30, h, smooth(w, w + 60, d));
    h += massif(x, z, 1500, 21) * rimK(x, z, 9000, 12500);
    return h;
  },
  color(x, z, h, s, c) {
    if (h < 3) return c.copy(NC.bank);
    if (h > 200) return mix(c, NC.hill, h > 1100 ? NC.snow : NC.rock, smooth(200, 600, h) * .6 + smooth(1100, 1300, h) * .4);
    const gx = Math.abs(((x % 190) + 190) % 190 - 95), gz = Math.abs(((z % 190) + 190) % 190 - 95);
    return c.copy(gx > 80 || gz > 80 ? NC.street2 : NC.street);
  },
  tree(x, z, h, s, r) { return h > 200 && h < 900 && s < .45 && r() < .35 ? { type: 'cone', s: 12, c: 0x1c3324 } : null; },
  treeCount: 1500,
  build(W) {
    const r = rng(301);
    // the city: a grid of towers, tallest in two downtown clusters, kept lower round the sector fights
    for (let x = -11000; x <= 11000; x += 190) for (let z = -9800; z <= 9800; z += 190) {
      if (r() < .3) continue;
      const jx = x + (r() - .5) * 40, jz = z + (r() - .5) * 40;
      if (W.height(jx, jz) < 6 || W.height(jx, jz) > 120) continue;
      const near = Math.min(...SECT.map(([sx, sz]) => Math.hypot(jx - sx, jz - sz)));
      if (near < 420 || Math.abs(jz - ncRiver(jx)) < 280) continue;
      const peak = 900 * Math.exp(-((jx + 2000) ** 2 + (jz - 3600) ** 2) / (1800 * 1800)) + 780 * Math.exp(-((jx - 6000) ** 2 + (jz + 3400) ** 2) / (1600 * 1600));
      const h = (40 + Math.pow(r(), 2.2) * 260 + peak * (.6 + r() * .6)) * smooth(420, 1400, near) + 30;
      const glass = r() < .45, w = 70 + r() * 60, dd = 70 + r() * 60;
      const top = tower(W, jx, jz, w, dd, h, { glass, color: glass ? [0x2a3a5a, 0x3a2a5a, 0x1c3c4c][Math.floor(r() * 3)] : [0x4a4652, 0x5a5662, 0x3e3a46][Math.floor(r() * 3)], spire: h > 380 && r() < .4 });
      // neon: vertical sign blades and glowing crowns
      if (h > 70 && r() < .6) { const c = NEON[Math.floor(r() * NEON.length)], side = r() < .5 ? 1 : -1, bh = Math.min(200, h * .45); W.add('box', 'emis', jx + side * (w / 2 + 3), W.height(jx, jz) + 20 + bh / 2 + r() * h * .2, jz, 4, bh, 30, 0, c, false); }
      if (h > 50 && r() < .25) W.add('box', 'emis', jx, W.height(jx, jz) + 14, jz + (dd / 2 + 2) * (r() < .5 ? 1 : -1), w * .9, 6, 2, 0, NEON[Math.floor(r() * NEON.length)], false); // street-level awning strip
      if (h > 220 && r() < .5) W.add('box', 'emis', jx, top - 2, jz, w * .55, 4, dd * .55, 0, NEON[Math.floor(r() * NEON.length)], false);
    }
    // two megatowers with ring decks to fly round
    for (const [x, z, h] of [[-2000, 3600, 1150], [6000, -3400, 980]]) {
      const top = tower(W, x, z, 150, 150, h, { glass: true, color: 0x24304c, spire: true, spireH: 160 });
      for (let k = 1; k <= 3; k++) { const y = W.height(x, z) + h * k / 4; W.add('cyl', 'emis', x, y, z, 210, 5, 210, 0, NEON[k], false); }
      W.add('sphere', 'blink', x, top + 6, z, 12, 12, 12, 0, 0xffffff, false);
    }
    // glowing river bridges
    for (const bx of [-10000, -6000, -2000, 2000, 6000, 10000]) {
      const z = ncRiver(bx), dz = ncRiver(bx + 10) - z, rot = Math.atan2(10, dz) - Math.PI / 2;
      W.add('box', 'metal', bx, 40, z, 40, 8, 640, rot, 0x3a3e4a);
      W.add('box', 'emis', bx, 46, z, 42, 2, 640, rot, NEON[(bx / 4000 + 10) % NEON.length | 0], false);
      W.collider({ type: 'box', x: bx, y: 40, z, hx: 20, hy: 6, hz: 320, rot });
    }
    searchlights(W, SECT.map(([sx, sz], i) => [sx + 600, 30, sz + (i % 2 ? -600 : 600)]));
    airship(W, 2000, 0, 900, 4200, 60, 0x2a2a3a);
    airship(W, -5000, -2000, 700, 3000, -45, 0x3a2a4a);
    boats(W, 8, (u, off) => { const x = -13000 + u * 26000; return [x, ncRiver(x) + off * .8]; }, 307, false);
  },
};

export const STAGE_DEFS = { valley, giza, rome, wall, harbor, petra, fjord, volcano, neon, ...REAL_DEFS };
