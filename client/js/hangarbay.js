// The giant hangar around the display pad: a barrel-vault hall with steel arch trusses, skylights, a squadron
// banner on the back wall, open doors onto a bright apron, painted floor markings, ground equipment, and four
// parking bays where the rest of your fleet stands. Render-only scenery (no game logic).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { softTexture } from './materials.js?v=113';

// Hall dimensions (metres; the floor is at y = -2, the display pad at the origin)
export const HALL = { x: 46, z0: -62, z1: 52, wall: 12, crown: 27 };
// Parking bays for the rest of the fleet: [x, z, heading]
export const BAYS = [[-35, -24, Math.PI / 2], [35, -24, -Math.PI / 2], [-35, 16, Math.PI / 2], [35, 16, -Math.PI / 2]];

const Y0 = -2;
function canvasTex(w, h, draw, rep = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]);
  return t;
}
// arch of the roof: circle through the wall tops and the crown
function archGeo() {
  const { x, wall, crown } = HALL, yw = Y0 + wall, yc = Y0 + crown;
  const cy = (x * x + yw * yw - yc * yc) / (2 * (yw - yc)), R = yc - cy, th = Math.asin(x / R);
  return { cy, R, th };
}
const archPt = (a, r, A) => new THREE.Vector3(r * Math.sin(a), A.cy + r * Math.cos(a), 0);
// a strip of the vault between angles a0..a1, from z0 to z1, facing inward
function vault(a0, a1, z0, z1, r, n = 48) {
  const A = archGeo(), pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + (a1 - a0) * i / n, p = archPt(a, r, A);
    pos.push(p.x, p.y, z0, p.x, p.y, z1); uv.push(i / n, 0, i / n, 1);
    if (i < n) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function rod(a, b, r, seg = 6) { // cylinder from a to b
  const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), seg, 1);
  g.translate(0, d.length() / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate(a.x, a.y, a.z);
  return g;
}
const bx = (w, h, d, x, y, z, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y, z); return g; };
const cy = (r0, r1, h, x, y, z, seg = 14, rx = 0, rz = 0) => { const g = new THREE.CylinderGeometry(r0, r1, h, seg); if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); g.translate(x, y, z); return g; };

export function buildBay(scene) {
  const G = new THREE.Group(); G.name = 'bay';
  const A = archGeo(), { x: HX, z0: Z0, z1: Z1, wall } = HALL, D = Z1 - Z0;
  const add = (geos, mat, shadow = false) => { const m = new THREE.Mesh(mergeGeometries(geos.map(g => g.index ? g.toNonIndexed() : g)), mat); m.receiveShadow = shadow; G.add(m); return m; };

  // --- materials
  const corrugated = canvasTex(256, 256, (g, w, h) => {
    for (let x = 0; x < w; x++) { const v = 150 + 40 * Math.sin(x / w * Math.PI * 16); g.fillStyle = `rgb(${v},${v + 6},${v + 14})`; g.fillRect(x, 0, 1, h); }
    g.fillStyle = 'rgba(0,0,0,.35)'; for (let y = 0; y < h; y += 64) g.fillRect(0, y, w, 2);
    for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * .03})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 6); }
  }, [40, 6]);
  const roofMat = new THREE.MeshStandardMaterial({ map: corrugated, color: 0x6f7a88, metalness: .35, roughness: .65, side: THREE.DoubleSide, emissive: 0x262d36 });
  roofMat.emissiveMap = corrugated;
  const wallMat = new THREE.MeshStandardMaterial({ map: corrugated.clone(), color: 0x7d8896, metalness: .3, roughness: .75, side: THREE.DoubleSide, emissive: 0x2a313a });
  wallMat.emissiveMap = wallMat.map;
  wallMat.map.repeat.set(30, 2); wallMat.map.needsUpdate = true;
  const steel = new THREE.MeshStandardMaterial({ color: 0x3a4350, metalness: .8, roughness: .45 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xe0b020, metalness: .2, roughness: .55 });
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.7, 3.0) });

  // --- floor: polished concrete, painted taxi line, bay boxes and a squadron roundel
  const conc = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#5a6068'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26000; i++) { const v = 70 + Math.random() * 40; g.fillStyle = `rgba(${v},${v + 4},${v + 8},${Math.random() * .25})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.strokeStyle = 'rgba(20,22,26,.7)'; g.lineWidth = 3;
    for (let i = 0; i <= w; i += 256) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
    for (let i = 0; i < 40; i++) { const x = Math.random() * w, y = Math.random() * h, r = 15 + Math.random() * 80; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(10,10,12,.28)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
  }, [HX * 2 / 16, D / 16]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, D), new THREE.MeshStandardMaterial({ map: conc, color: 0x9aa2ac, metalness: .25, roughness: .32, envMapIntensity: .8 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, Y0 - .005, (Z0 + Z1) / 2); floor.receiveShadow = true; G.add(floor);
  const paint = new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: .5, metalness: .1, polygonOffset: true, polygonOffsetFactor: -2 });
  const white = new THREE.MeshStandardMaterial({ color: 0xdfe4ea, roughness: .5, metalness: .1, polygonOffset: true, polygonOffsetFactor: -2 });
  const strip = (w, l, x, z, ry = 0) => { const g = new THREE.PlaneGeometry(w, l); g.rotateX(-Math.PI / 2); if (ry) g.rotateY(ry); g.translate(x, Y0 + .01, z); return g; };
  add([strip(.4, Z1 - 12, 0, (Z1 + 12) / 2), strip(.4, 12, 0, Z0 + 10)], paint); // taxi line from the doors through the pad
  const boxes = [];
  for (const [x, z] of BAYS) {
    const w = 22, l = 26;
    boxes.push(strip(.3, l, x - w / 2, z), strip(.3, l, x + w / 2, z), strip(w, .3, x, z - l / 2), strip(w, .3, x, z + l / 2));
    boxes.push(strip(.3, 14, x + Math.sign(-x) * 2, z, 0), strip(.3, 14, x, z, Math.PI / 2)); // stand cross
  }
  add(boxes, white);
  const roundel = canvasTex(512, 512, (g, w) => {
    g.clearRect(0, 0, w, w); g.translate(w / 2, w / 2);
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 14; g.beginPath(); g.arc(0, 0, 230, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(79,210,255,.85)'; g.beginPath(); g.moveTo(0, -170); g.lineTo(150, 110); g.lineTo(0, 50); g.lineTo(-150, 110); g.closePath(); g.fill();
    g.font = 'bold 54px "Chakra Petch", sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText('AETHERWING', 0, 200);
  });
  roundel.wrapS = roundel.wrapT = THREE.ClampToEdgeWrapping; roundel.repeat.set(1, 1);
  const rd = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshStandardMaterial({ map: roundel, transparent: true, roughness: .5, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }));
  rd.rotation.x = -Math.PI / 2; rd.position.set(0, Y0 + .012, Z0 + 18); G.add(rd);

  // --- walls (side walls to the springing line, back wall up into the vault)
  const back = new THREE.Shape(); back.moveTo(-HX, Y0);
  back.lineTo(HX, Y0); for (let i = 0; i <= 32; i++) { const a = A.th - 2 * A.th * i / 32, p = archPt(a, A.R, A); back.lineTo(p.x, p.y); }
  const bw = new THREE.ShapeGeometry(back); bw.translate(0, 0, Z0);
  const sideL = bx(.3, wall, D, -HX, Y0 + wall / 2, (Z0 + Z1) / 2), sideR = bx(.3, wall, D, HX, Y0 + wall / 2, (Z0 + Z1) / 2);
  { const m = new THREE.Mesh(mergeGeometries([bw.toNonIndexed(), sideL.toNonIndexed(), sideR.toNonIndexed()]), wallMat); m.receiveShadow = true; G.add(m); }
  // front gable above the door opening
  const gable = new THREE.Shape(); gable.moveTo(-HX, Y0 + 22); gable.lineTo(HX, Y0 + 22);
  for (let i = 0; i <= 32; i++) { const a = A.th - 2 * A.th * i / 32, p = archPt(a, A.R, A); gable.lineTo(p.x, Math.max(p.y, Y0 + 22)); }
  const gg = new THREE.ShapeGeometry(gable); gg.translate(0, 0, Z1);
  add([gg], new THREE.MeshStandardMaterial({ map: corrugated, color: 0x7a8492, metalness: .45, roughness: .7, side: THREE.DoubleSide }));
  // the vault, with skylight bands
  const roof = new THREE.Mesh(vault(-A.th, A.th, Z0, Z1, A.R), roofMat); G.add(roof);
  const sk = [];
  for (const a of [-.55, -.2, .2, .55]) sk.push(vault(a * A.th - .012, a * A.th + .012, Z0 + 4, Z1 - 4, A.R - .15, 2));
  add(sk, glow);

  // --- steel arch trusses every 9.5 m, wall columns, purlins, a catwalk round the back
  const tr = [];
  for (let z = Z0 + 4; z <= Z1 - 2; z += 9.5) {
    const n = 26, P = (a, r) => archPt(a, r, A).setZ(z);
    for (let i = 0; i < n; i++) {
      const a0 = -A.th + 2 * A.th * i / n, a1 = -A.th + 2 * A.th * (i + 1) / n;
      tr.push(rod(P(a0, A.R - .4), P(a1, A.R - .4), .16), rod(P(a0, A.R - 2.0), P(a1, A.R - 2.0), .14));
      tr.push(rod(P(a0, A.R - .4), P(a1, A.R - 2.0), .07), rod(P(a1, A.R - 2.0), P(a1, A.R - .4), .07));
    }
    for (const sx of [-1, 1]) {
      const top = P(sx * A.th, A.R - .4);
      tr.push(bx(1.0, top.y - Y0, 1.0, sx * (HX - .9), (top.y + Y0) / 2, z));
    }
  }
  for (const a of [-.8, -.4, 0, .4, .8]) { const p = archPt(a * A.th, A.R - .3, A); tr.push(rod(new THREE.Vector3(p.x, p.y, Z0), new THREE.Vector3(p.x, p.y, Z1), .12)); }
  add(tr, steel);
  const cw = [], cwy = Y0 + 7;
  cw.push(bx(HX * 2 - 2, .15, 2.4, 0, cwy, Z0 + 1.4));
  for (let x = -HX + 2; x <= HX - 2; x += 2) cw.push(bx(.06, 1.1, .06, x, cwy + .6, Z0 + 2.55));
  cw.push(bx(HX * 2 - 4, .08, .08, 0, cwy + 1.15, Z0 + 2.55), bx(HX * 2 - 4, .06, .06, 0, cwy + .6, Z0 + 2.55));
  for (let x = -HX + 6; x <= HX - 6; x += 12) cw.push(bx(.25, 7, .25, x, Y0 + 3.5, Z0 + 2.5));
  add(cw, yellow);
  // high-bay lamps under the trusses
  const lamps = [], shades = [];
  for (let z = Z0 + 8.75; z <= Z1 - 8; z += 9.5) for (const x of [-24, -8, 8, 24]) {
    const y = Math.min(A.cy + Math.sqrt(A.R * A.R - x * x) - 4.5, Y0 + 23);
    lamps.push(cy(.9, .9, .06, x, y - .5, z, 16)); shades.push(cy(.4, 1.0, .9, x, y, z, 16), cy(.04, .04, 3, x, y + 1.8, z, 5));
  }
  add(lamps, glow); add(shades, steel);

  // --- squadron banner on the back wall
  const ban = canvasTex(1024, 384, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#0d2a44'); gr.addColorStop(.5, '#16507a'); gr.addColorStop(1, '#0d2a44');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffc42e'; g.fillRect(0, 18, w, 10); g.fillRect(0, h - 28, w, 10);
    g.fillStyle = 'rgba(79,210,255,.9)'; g.beginPath(); g.moveTo(170, 80); g.lineTo(260, 290); g.lineTo(170, 240); g.lineTo(80, 290); g.closePath(); g.fill();
    g.font = 'italic bold 120px "Chakra Petch", sans-serif'; g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText('AETHERWING', 320, 170);
    g.font = '600 40px "Chakra Petch", sans-serif'; g.fillStyle = '#9fd8ff'; g.fillText('1ST COMPOSITE SQUADRON · HANGAR ONE', 326, 270);
  });
  ban.wrapS = ban.wrapT = THREE.ClampToEdgeWrapping; ban.repeat.set(1, 1);
  const bm = new THREE.Mesh(new THREE.PlaneGeometry(40, 15), new THREE.MeshStandardMaterial({ map: ban, roughness: .8, emissive: 0xffffff, emissiveMap: ban, emissiveIntensity: .35 }));
  bm.position.set(0, Y0 + 15.5, Z0 + .3); G.add(bm);
  for (const sx of [-1, 1]) { // hanging flags
    const fl = canvasTex(128, 256, (g, w, h) => { g.fillStyle = sx < 0 ? '#1565c0' : '#c62828'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(0, h * .45, w, h * .1); g.fillRect(w * .45, 0, w * .1, h * .45); });
    fl.wrapS = fl.wrapT = THREE.ClampToEdgeWrapping; fl.repeat.set(1, 1);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(5, 10), new THREE.MeshStandardMaterial({ map: fl, side: THREE.DoubleSide, roughness: .9 }));
    f.position.set(sx * 30, Y0 + 17, Z0 + 10); f.rotation.y = Math.PI / 2; G.add(f);
  }

  // --- the doors: open onto a bright apron, panels stacked at the sides
  const sk2 = canvasTex(1024, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#6fb2ea'); gr.addColorStop(.55, '#cfe6f6'); gr.addColorStop(.62, '#e8eef0'); gr.addColorStop(1, '#9aa3a6');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#7f95a8'; g.beginPath(); g.moveTo(0, h * .6);
    for (let x = 0; x <= w; x += 32) g.lineTo(x, h * (.56 - .05 * Math.abs(Math.sin(x * .011)) - .04 * Math.abs(Math.sin(x * .029))));
    g.lineTo(w, h * .62); g.lineTo(0, h * .62); g.fill();
    for (let i = 0; i < 12; i++) { g.fillStyle = 'rgba(255,255,255,.55)'; const x = Math.random() * w, y = h * (.08 + Math.random() * .3); g.beginPath(); g.ellipse(x, y, 60 + Math.random() * 90, 12 + Math.random() * 10, 0, 0, Math.PI * 2); g.fill(); }
  });
  sk2.wrapS = sk2.wrapT = THREE.ClampToEdgeWrapping; sk2.repeat.set(1, 1);
  const out = new THREE.Mesh(new THREE.PlaneGeometry(220, 80), new THREE.MeshBasicMaterial({ map: sk2, color: new THREE.Color(1.1, 1.1, 1.12), fog: false }));
  out.position.set(0, Y0 + 28, Z1 + 70); out.rotation.y = Math.PI; G.add(out);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(220, 70), new THREE.MeshBasicMaterial({ color: new THREE.Color(.78, .8, .82), fog: false }));
  apron.rotation.x = -Math.PI / 2; apron.position.set(0, Y0 - .02, Z1 + 35); G.add(apron);
  const doors = [];
  for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) doors.push(bx(9, 22, .5, sx * (HX - 4.5 - k * .2), Y0 + 11, Z1 + .4 + k * .6));
  const dm = add(doors, new THREE.MeshStandardMaterial({ map: wallMat.map, color: 0x8a96a6, metalness: .5, roughness: .6 }));
  void dm;
  add([bx(HX * 2, 1.2, 1.2, 0, Y0 + 22.6, Z1), bx(.6, .3, D, -HX + .8, Y0 + .15, (Z0 + Z1) / 2), bx(.6, .3, D, HX - .8, Y0 + .15, (Z0 + Z1) / 2)], yellow);

  // --- ground equipment: tool chests, crates, a tug, a fuel bowser, missile trolleys, ladders, extinguishers
  const red = new THREE.MeshStandardMaterial({ color: 0xb3261e, metalness: .4, roughness: .45 });
  const olive = new THREE.MeshStandardMaterial({ color: 0x55613f, metalness: .3, roughness: .7 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: .85 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: .8 });
  const gR = [], gO = [], gW = [], gD = [], gY = [];
  const chest = (x, z, ry) => { gR.push(bx(1.4, 1.1, .7, x, Y0 + .65, z, ry), bx(1.4, .35, .7, x, Y0 + 1.4, z, ry)); gD.push(cy(.08, .08, .1, x, Y0 + .05, z, 8)); };
  const crate = (x, z, s = 1.2, ry = 0, st = 1) => { for (let i = 0; i < st; i++) gW.push(bx(s, s * .8, s, x, Y0 + s * .4 + i * s * .8, z, ry + i * .2)); };
  const trolley = (x, z, ry) => {
    gY.push(bx(3.2, .2, 1.1, x, Y0 + .6, z, ry));
    for (const o of [-.3, .3]) { const g = cy(.17, .17, 3.0, 0, 0, 0, 12, Math.PI / 2); g.rotateY(ry + Math.PI / 2); g.translate(x + Math.sin(ry) * o, Y0 + .9, z + Math.cos(ry) * o); gO.push(g); }
    for (const [u, v] of [[-1.3, -.45], [1.3, -.45], [-1.3, .45], [1.3, .45]]) { const c = Math.cos(ry), s = Math.sin(ry); gD.push(cy(.22, .22, .15, x + u * c + v * s, Y0 + .22, z - u * s + v * c, 10, 0, Math.PI / 2)); }
  };
  const tug = (x, z, ry) => {
    gY.push(bx(2.2, 1.0, 3.4, x, Y0 + .9, z, ry), bx(1.8, .9, 1.2, x - Math.sin(ry) * .8, Y0 + 1.85, z - Math.cos(ry) * .8, ry));
    for (const [u, v] of [[-1, -1.1], [1, -1.1], [-1, 1.1], [1, 1.1]]) { const c = Math.cos(ry), s = Math.sin(ry); gD.push(cy(.45, .45, .4, x + u * c + v * s, Y0 + .45, z - u * s + v * c, 14, 0, Math.PI / 2)); }
  };
  const bowser = (x, z, ry) => {
    const g = cy(1.1, 1.1, 5.5, 0, 0, 0, 18, Math.PI / 2); g.rotateY(ry); g.translate(x, Y0 + 1.8, z); gO.push(g, bx(2.2, .4, 6.4, x, Y0 + .7, z, ry));
    for (const v of [-2.2, 2.2]) for (const u of [-1, 1]) { const c = Math.cos(ry), s = Math.sin(ry); gD.push(cy(.5, .5, .4, x + u * c + v * s, Y0 + .5, z - u * s + v * c, 14, 0, Math.PI / 2)); }
  };
  const ladder = (x, z, ry) => { const c = Math.cos(ry), s = Math.sin(ry); for (const u of [-.4, .4]) gY.push(rod(new THREE.Vector3(x + u * c, Y0, z - u * s), new THREE.Vector3(x + u * c + s * 1.2, Y0 + 3.2, z - u * s + c * 1.2), .05)); for (let k = 1; k < 8; k++) gY.push(rod(new THREE.Vector3(x - .4 * c + s * .15 * k, Y0 + .4 * k, z + .4 * s + c * .15 * k), new THREE.Vector3(x + .4 * c + s * .15 * k, Y0 + .4 * k, z - .4 * s + c * .15 * k), .03)); };
  chest(-17, -40, .2); chest(-15.5, -41, -.1); chest(18, -42, 0); crate(-26, -52, 1.4, .3, 2); crate(-23.5, -53, 1.2, -.2, 1); crate(24, -50, 1.6, .1, 3); crate(27, -52, 1.2, .5, 1);
  trolley(-14, 24, .4); trolley(15, -38, -.3); tug(19, 34, -.5); bowser(-22, 38, .3); ladder(-30, -8, Math.PI / 2); ladder(30, 26, -Math.PI / 2);
  for (const [x, z] of [[-HX + 1, -30], [HX - 1, 0], [-HX + 1, 30], [HX - 1, -45]]) { gR.push(cy(.15, .15, .7, x, Y0 + .35, z, 10)); gD.push(cy(.05, .05, .15, x, Y0 + .75, z, 6)); }
  add(gR, red); add(gO, olive); add(gW, wood); add(gD, dark); add(gY, yellow);
  G.traverse(o => { if (o.isMesh && o.material !== glow) o.castShadow = false; });

  // light: daylight pouring in through the doors and a cool fill from the skylights (no extra shadow maps)
  const sun = new THREE.DirectionalLight(0xfff0dc, 1.7); sun.position.set(20, 40, Z1 + 80); sun.target.position.set(0, Y0, 0); G.add(sun, sun.target);
  const sky2 = new THREE.DirectionalLight(0xbfd8ff, .6); sky2.position.set(-10, 60, -10); G.add(sky2);

  // dust drifting in the door light
  const n = 900, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - .5) * HX * 1.8; pos[i * 3 + 1] = Y0 + Math.random() * 20; pos[i * 3 + 2] = Z0 + Math.random() * D; }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(dg, new THREE.PointsMaterial({ size: .09, map: softTexture(), color: 0xfff0d8, transparent: true, opacity: .35, depthWrite: false, blending: THREE.AdditiveBlending }));
  G.add(dust);

  scene.add(G);
  return { group: G, update(dt) { dust.rotation.y += dt * .004; dust.position.y = Math.sin(performance.now() * .0002) * .4; } };
}
