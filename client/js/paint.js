// Layered paint jobs. A livery may carry `layers`: an ordered list of painted areas laid over the base
// colour, each one a colour on some parts of the airframe (fuselage, wings, fins...), cut out by up to
// four bands in airframe coordinates and optionally filled with a pattern (checkers, tiger stripes...).
// Later layers paint over earlier ones. This is how the air-show liveries (airshow.js) place every
// stripe, band, panel and pinstripe where the real jet has it.
//
// Coordinates a band can use (all symmetric left/right unless noted):
//   t   fore-aft fraction of the whole airframe: 0 at the tail end, 1 at the nose tip
//   s   |x| / half-span: 0 on the centreline, 1 at the wing tip
//   z   metres along the body (+ forward), ax = |x| metres, y = metres up, x = signed (+ = port)
//   u,v the part's own coordinates:
//         fuselage / nose : u = height on the body at that station (0 belly .. 1 spine), v = x / half-width (-1..1)
//         wing, stab, canard: u = span fraction from root to tip, v = chord fraction (0 leading edge .. 1 trailing)
//         fin             : u = height fraction root..tip, v = chord fraction (0 leading edge .. 1 trailing)
//         ventral fin     : u = depth fraction root..tip, v = chord fraction
//   tt, uu, vv, ss squares of t, u, v, s (for curved sweeps)
// A band is [expr, lo, hi, period?, soft?]: expr is a linear mix of the coordinates, e.g. 't', 'u',
// 't+.4s' (a chevron pointing forward), 'y-.2z'. With a period the band repeats (lo/hi then are fractions
// of the period). Shorthand keys t, s, z, ax, y, x, u, v: [lo, hi] each add a plain band.
//
// Layer: { c: 0xRRGGBB, on: 'fus wing', side: 'top', a: alpha, k: pattern, p: [pattern params], w: [bands], t: [lo, hi], ... }
//   on:   fus nose wing fin stab canard ventral eng spinner tip (prop blade tips) | 'all' (default: all painted
//         surfaces except eng, spinner, tip)
//   side: top / bottom (by surface facing), port / stbd (by side of the centreline); combine with spaces
//   k:    solid (default), checker [cell m], tiger [scale, width, angle], blotch [scale, cover], splinter
//         [scale, cover, seed], digital [cell m, cover], spots [scale, size], wave [scale, cover], mottle [scale, cover]
import * as THREE from 'three';

export const REG = { none: 0, fus: 1, nose: 2, wing: 3, fin: 4, stab: 5, canard: 6, eng: 7, ventral: 8, spinner: 9, tip: 10 };
const ALL = ['fus', 'nose', 'wing', 'fin', 'stab', 'canard', 'ventral'];
const FACE = { top: 1, bottom: 2, port: 4, stbd: 8 };
export const KIND = { solid: 0, checker: 1, tiger: 2, blotch: 3, splinter: 4, digital: 5, spots: 6, wave: 7, mottle: 8 };
// feature slots: F0 = (t, s, u, v), F1 = (z, ax, y, x), F2 = (tt, uu, vv, ss)
const FEAT = { t: 0, s: 1, u: 2, v: 3, z: 4, ax: 5, y: 6, x: 7, tt: 8, uu: 9, vv: 10, ss: 11 };
export const MAXL = 32, MAXC = 4, TW = 3 + MAXC * 4; // texels per layer row

// 't+.4s-2z' -> 12 coefficients
function parseExpr(e) {
  const k = new Float32Array(12);
  const re = /([+-]?)\s*(\d*\.?\d*(?:e-?\d+)?)\s*\*?\s*(tt|uu|vv|ss|ax|[tsuvzyx])/g;
  let m, n = 0;
  for (const tok of e.replace(/\s+/g, '').matchAll(re)) {
    m = tok; n++;
    const c = (m[1] === '-' ? -1 : 1) * (m[2] === '' ? 1 : parseFloat(m[2]));
    k[FEAT[m[3]]] += c;
  }
  if (!n) throw new Error('paint: bad band ' + e);
  return k;
}
function regionMask(on) {
  const list = !on ? ALL : on === 'all' ? [...ALL, 'eng', 'spinner', 'tip'] : on.split(/\s+/);
  let m = 0; for (const r of list) { if (REG[r] == null) throw new Error('paint: unknown part ' + r); m |= 1 << REG[r]; }
  return m;
}
function faceMask(side) {
  if (!side) return 15;
  let v = 0, h = 0;
  for (const w of side.split(/\s+/)) { const f = FACE[w]; if (f == null) throw new Error('paint: unknown side ' + w); if (f <= 2) v |= f; else h |= f; }
  return (v || 3) | (h || 12);
}
// One layer -> its bands as { k: coefficients, lo, hi, per, soft }.
function bands(L) {
  const out = [];
  for (const key of ['t', 's', 'z', 'ax', 'y', 'x', 'u', 'v']) if (L[key]) out.push({ k: parseExpr(key), lo: L[key][0], hi: L[key][1], per: 0, soft: 0 });
  for (const w of L.w ?? []) out.push({ k: parseExpr(w[0]), lo: w[1], hi: w[2], per: w[3] ?? 0, soft: w[4] ?? 0 });
  if (out.length > MAXC) throw new Error('paint: more than ' + MAXC + ' bands in a layer');
  return out;
}
// Compiled form shared by the shader texture and the CPU evaluator (LOD vertex colours).
export function compileLayers(layers) {
  return (layers ?? []).slice(0, MAXL).map(L => ({
    col: new THREE.Color(L.c), a: L.a ?? 1, reg: regionMask(L.on), face: faceMask(L.side),
    kind: KIND[L.k ?? 'solid'], p: [...(L.p ?? []), 0, 0, 0, 0].slice(0, 4), bands: bands(L),
  }));
}

// ---------- shader side ----------
const _tex = new Map();
let _empty;
export function emptyPaintTexture() {
  if (!_empty) { _empty = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType); _empty.needsUpdate = true; }
  return _empty;
}
// Layer table as a float texture: one row per layer, TW texels per row.
export function paintTexture(layers) {
  if (!layers?.length) return { tex: emptyPaintTexture(), n: 0, comp: [] };
  const key = JSON.stringify(layers);
  let r = _tex.get(key);
  if (r) return r;
  const comp = compileLayers(layers), n = comp.length, d = new Float32Array(TW * n * 4);
  comp.forEach((L, i) => {
    const o = i * TW * 4;
    d.set([L.col.r, L.col.g, L.col.b, L.a], o);
    d.set([L.reg, L.face, L.kind, L.bands.length], o + 4);
    d.set(L.p, o + 8);
    L.bands.forEach((b, j) => {
      const q = o + 12 + j * 16;
      d.set(b.k.subarray(0, 4), q); d.set(b.k.subarray(4, 8), q + 4); d.set(b.k.subarray(8, 12), q + 8);
      d.set([b.lo, b.hi, b.per, b.soft], q + 12);
    });
  });
  const tex = new THREE.DataTexture(d, TW, n, THREE.RGBAFormat, THREE.FloatType);
  tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.needsUpdate = true;
  r = { tex, n, comp };
  _tex.set(key, r);
  return r;
}

// GLSL: noise helpers come from the skin shader (hsh, vnoise). Inputs: q = object-space position,
// qn = object normal, part / pc = varyings, box = uBox. Paints over `col` (already tinted).
export const PAINT_GLSL = `
uniform sampler2D uPaint; uniform float uPaintN;
float pPat(int kind, vec4 p, vec3 q){
  if (kind == 1) { float c = max(p.x, .05); return mod(floor(q.z / c) + floor(q.y / c) + floor(abs(q.x) / c), 2.0); }
  if (kind == 2) { float a = p.z; vec3 r = vec3(abs(q.x), q.y, q.z); float d = r.z * cos(a) + r.y * sin(a);
    float w = sin(d * p.x + abs(q.x) * .7 + vnoise(q * .45) * 4.5 + vnoise(q * 1.6) * 1.2);
    return smoothstep(1.0 - 2.0 * p.y - .04, 1.0 - 2.0 * p.y + .04, w); }
  if (kind == 3) return smoothstep(p.y - .03, p.y + .03, vnoise(q * p.x) * .65 + vnoise(q * p.x * 2.5) * .35);
  if (kind == 4) { vec3 a = vec3(q.x * .8 + q.z * .6, q.y, q.z * .8 - q.x * .6), b = vec3(q.x * .45 - q.z * .9, q.y * 1.3, q.z * .45 + q.x * .9);
    return step(1.0 - p.y, fract(hsh(floor(a * p.x + p.z)) + hsh(floor(b * p.x * 1.3 + 3.1 + p.z)))); }
  if (kind == 5) { vec3 d = floor(q / max(p.x, .05)); return step(1.0 - p.y, vnoise(d * .35) * .65 + vnoise(d * 1.1) * .35); }
  if (kind == 6) { vec3 g = q * p.x, i = floor(g); float m = 9.0;
    for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int c = -1; c <= 1; c++) {
      vec3 o = vec3(float(a), float(b), float(c)); vec3 j = i + o;
      vec3 r = vec3(hsh(j), hsh(j + 17.1), hsh(j + 31.7)); m = min(m, length(g - j - r) * (0.8 + 0.5 * hsh(j + 5.3))); }
    return 1.0 - smoothstep(p.y - .05, p.y + .05, m); }
  if (kind == 7) return smoothstep(p.y - .04, p.y + .04, sin(q.z * p.x + abs(q.x) * .35 + vnoise(q * .25) * 5.0) * .5 + .5);
  if (kind == 8) return smoothstep(p.y - .015, p.y + .015, vnoise(q * p.x) * .55 + vnoise(q * p.x * 2.7) * .3 + vnoise(q * p.x * 7.0) * .15);
  return 1.0;
}
vec3 paintLayers(vec3 col, vec3 tint, vec3 q, vec3 qn, float part, vec2 pc, vec4 box){
  float L = max(1.0, box.y - box.x), t = (q.z - box.x) / L, ax = abs(q.x), s = ax / max(.5, box.w);
  vec4 F0 = vec4(t, s, pc.x, pc.y), F1 = vec4(q.z, ax, q.y, q.x), F2 = vec4(t * t, pc.x * pc.x, pc.y * pc.y, s * s);
  vec4 X0 = dFdx(F0), X1 = dFdx(F1), X2 = dFdx(F2), Y0 = dFdy(F0), Y1 = dFdy(F1), Y2 = dFdy(F2); // signed, so curved bands keep crisp edges
  int reg = int(part + .5);
  float ny = normalize(qn).y, up = smoothstep(-.1, .1, ny);
  for (int i = 0; i < ${MAXL}; i++) {
    if (float(i) >= uPaintN) break;
    vec4 h1 = texelFetch(uPaint, ivec2(1, i), 0);
    if (((int(h1.x + .5) >> reg) & 1) == 0) continue;
    int fm = int(h1.y + .5);
    float cov = 1.0;
    if ((fm & 3) != 3) cov *= (fm & 1) != 0 ? up : 1.0 - up;
    if ((fm & 12) != 12) cov *= (fm & 4) != 0 ? step(0.0, q.x) : 1.0 - step(0.0, q.x);
    int nb = int(h1.w + .5);
    for (int j = 0; j < ${MAXC}; j++) {
      if (j >= nb) break;
      vec4 a = texelFetch(uPaint, ivec2(3 + j * 4, i), 0), b = texelFetch(uPaint, ivec2(4 + j * 4, i), 0);
      vec4 c = texelFetch(uPaint, ivec2(5 + j * 4, i), 0), r = texelFetch(uPaint, ivec2(6 + j * 4, i), 0);
      float val = dot(a, F0) + dot(b, F1) + dot(c, F2);
      float e = abs(dot(a, X0) + dot(b, X1) + dot(c, X2)) + abs(dot(a, Y0) + dot(b, Y1) + dot(c, Y2));
      if (r.z > 0.0) { val = fract(val / r.z); e /= r.z; }
      e = max(r.w, e * .75 + 1e-4);
      cov *= smoothstep(r.x - e, r.x + e, val) * (1.0 - smoothstep(r.y - e, r.y + e, val));
    }
    if (cov <= 0.0) continue;
    int kind = int(h1.z + .5);
    if (kind != 0) cov *= pPat(kind, texelFetch(uPaint, ivec2(2, i), 0), q);
    vec4 c0 = texelFetch(uPaint, ivec2(0, i), 0);
    col = mix(col, c0.rgb * tint, clamp(cov * c0.a, 0.0, 1.0));
  }
  return col;
}
`;

// ---------- CPU side (LOD vertex colours) ----------
const fract = x => x - Math.floor(x);
const hsh = (x, y, z) => fract(Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453);
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function vnoise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const h = (a, b, c) => hsh(ix + a, iy + b, iz + c), l = (a, b, t) => a + (b - a) * t;
  return l(l(l(h(0, 0, 0), h(1, 0, 0), fx), l(h(0, 1, 0), h(1, 1, 0), fx), fy), l(l(h(0, 0, 1), h(1, 0, 1), fx), l(h(0, 1, 1), h(1, 1, 1), fx), fy), fz);
}
function pattern(kind, p, x, y, z) {
  const ax = Math.abs(x);
  switch (kind) {
    case 1: { const c = Math.max(p[0], .05); return ((Math.floor(z / c) + Math.floor(y / c) + Math.floor(ax / c)) % 2 + 2) % 2; }
    case 2: { const d = z * Math.cos(p[2]) + y * Math.sin(p[2]); const w = Math.sin(d * p[0] + ax * .7 + vnoise(x * .45, y * .45, z * .45) * 4.5 + vnoise(x * 1.6, y * 1.6, z * 1.6) * 1.2); return w > 1 - 2 * p[1] ? 1 : 0; }
    case 3: return vnoise(x * p[0], y * p[0], z * p[0]) * .65 + vnoise(x * p[0] * 2.5, y * p[0] * 2.5, z * p[0] * 2.5) * .35 > p[1] ? 1 : 0;
    case 5: { const c = Math.max(p[0], .05), a = Math.floor(x / c), b = Math.floor(y / c), d = Math.floor(z / c); return vnoise(a * .35, b * .35, d * .35) * .65 + vnoise(a * 1.1, b * 1.1, d * 1.1) * .35 > 1 - p[1] ? 1 : 0; }
    case 8: return vnoise(x * p[0], y * p[0], z * p[0]) * .55 + vnoise(x * p[0] * 2.7, y * p[0] * 2.7, z * p[0] * 2.7) * .3 + vnoise(x * p[0] * 7, y * p[0] * 7, z * p[0] * 7) * .15 > p[1] ? 1 : 0;
    case 0: return 1;
    default: return .5; // fine patterns read as a blend at LOD distances
  }
}
// Paint colour (THREE.Color, modified in place) of one point; base = the colour before layers.
export function paintAt(comp, box, out, x, y, z, ny, part, u, v) {
  if (!comp.length || !part) return out;
  const L = Math.max(1, box.y - box.x), t = (z - box.x) / L, ax = Math.abs(x), s = ax / Math.max(.5, box.w);
  const F = [t, s, u, v, z, ax, y, x, t * t, u * u, v * v, s * s], up = sm(-.1, .1, ny);
  for (const Lr of comp) {
    if (!((Lr.reg >> part) & 1)) continue;
    let cov = 1;
    if ((Lr.face & 3) !== 3) cov *= Lr.face & 1 ? up : 1 - up;
    if ((Lr.face & 12) !== 12) cov *= Lr.face & 4 ? (x >= 0 ? 1 : 0) : (x < 0 ? 1 : 0);
    for (const b of Lr.bands) {
      let val = 0; for (let i = 0; i < 12; i++) val += b.k[i] * F[i];
      if (b.per > 0) val = fract(val / b.per);
      if (val < b.lo || val > b.hi) { cov = 0; break; }
    }
    if (cov <= 0) continue;
    if (Lr.kind) cov *= pattern(Lr.kind, Lr.p, x, y, z);
    const k = Math.min(1, cov * Lr.a);
    out.r += (Lr.col.r - out.r) * k; out.g += (Lr.col.g - out.g) * k; out.b += (Lr.col.b - out.b) * k;
  }
  return out;
}

// ---------- airframe tagging ----------
// Every mesh of a built part group gets aPart (which part of the airframe each vertex is on) and aPC (that
// part's own u, v). Unpainted materials and stores get 0, so they never take a layer. Every mesh is
// tagged so geometries still merge (battleModel, LOD).
const PAINTED = new Set(['skin', 'radome', 'trim', 'accent', 'rig']);
const RIG_REG = { 2: 5, 3: 5, 4: 4, 5: 4, 6: 6, 7: 3, 8: 3, 9: 1, 10: 1, 27: 1, 28: 1, 29: 3, 0: 7, 1: 7 }; // anim.js RIG part -> region
const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();

function regionOf(slot, mat, era, x, y, z, nx, ny, ctx) {
  if (mat === 'radome') return REG.nose;
  switch (slot) {
    case 'core': return mat === 'skin' ? REG.fus : 0;
    case 'radar': return mat === 'skin' ? REG.nose : 0;
    case 'engine': return mat === 'skin' ? (era === 'jet' ? REG.eng : REG.fus) : 0;
    case 'nozzle': return mat === 'skin' ? REG.eng : 0;
    case 'wings': return mat === 'skin' || mat === 'trim' || mat === 'accent' ? REG.wing : 0;
    case 'propeller': return mat === 'trim' || mat === 'accent' ? (Math.hypot(x, y) < ctx.hubR ? REG.spinner : REG.tip) : 0;
    case 'airframe': {
      if (mat !== 'skin' && mat !== 'trim') return 0;
      if (Math.abs(ny) < .6) return y < ctx.axisY - .05 ? REG.ventral : REG.fin;
      return era === 'jet' || Math.abs(x) > .25 || y < ctx.stabY + .25 ? (era === 'jet' ? REG.fin : REG.stab) : REG.fin;
    }
    default: return 0;
  }
}

// part-local coordinates from per-bin extents
function bins(list, key, lo, hi, n, val) {
  const mn = new Float32Array(n).fill(Infinity), mx = new Float32Array(n).fill(-Infinity), w = (hi - lo) / n || 1;
  for (const p of list) { const b = Math.min(n - 1, Math.max(0, Math.floor((p[key] - lo) / w))); const q = val(p); if (q < mn[b]) mn[b] = q; if (q > mx[b]) mx[b] = q; }
  // empty bins borrow from the nearest filled one
  for (let i = 0; i < n; i++) if (mn[i] === Infinity) { for (let d = 1; d < n; d++) { const j = [i - d, i + d].find(k => k >= 0 && k < n && mn[k] !== Infinity); if (j != null) { mn[i] = mn[j]; mx[i] = mx[j]; break; } } }
  return { at: k => { const b = Math.min(n - 1, Math.max(0, Math.floor((k - lo) / w))); return [mn[b], mx[b]]; } };
}

export function tagPaint(group, slot, era) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const meshes = [];
  group.traverse(o => { if (o.isMesh && o.geometry?.attributes.position) meshes.push(o); });
  // pass 1: positions, normals and regions of every painted vertex
  const recs = [];
  const ctx = { axisY: 0, stabY: 0, hubR: 0 };
  if (slot === 'propeller') { // spinner = the hub on the axis; blade tip pieces are out at the blade radius
    let rmax = 0; for (const o of meshes) { if (o.material?.name !== 'accent' && o.material?.name !== 'trim') continue; _m.multiplyMatrices(inv, o.matrixWorld); const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i).applyMatrix4(_m); rmax = Math.max(rmax, Math.hypot(_v.x, _v.y)); } }
    ctx.hubR = rmax * .45;
  }
  if (slot === 'airframe') { // stab plane height: the flat (up-facing) skin well out from the centreline
    const ys = [];
    for (const o of meshes) { if (o.material?.name !== 'skin') continue; _m.multiplyMatrices(inv, o.matrixWorld); _nm.getNormalMatrix(_m); const p = o.geometry.attributes.position, nn = o.geometry.attributes.normal; if (!nn) continue;
      for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i).applyMatrix4(_m); _n.fromBufferAttribute(nn, i).applyMatrix3(_nm).normalize(); if (Math.abs(_n.y) > .8 && Math.abs(_v.x) > .5) ys.push(_v.y); } }
    ys.sort((a, b) => a - b); ctx.stabY = ys.length ? ys[ys.length >> 1] : 0;
    ctx.axisY = 0;
  }
  for (const o of meshes) {
    const g = o.geometry, pa = g.attributes.position, na = g.attributes.normal, n = pa.count;
    const mat = o.material?.name ?? o.userData.mat, isRig = o.userData.rig || mat === 'rig';
    const part = new Float32Array(n), pc = new Float32Array(n * 2);
    g.setAttribute('aPart', new THREE.BufferAttribute(part, 1));
    g.setAttribute('aPC', new THREE.BufferAttribute(pc, 2));
    if (!PAINTED.has(mat) || !na) continue;
    _m.multiplyMatrices(inv, o.matrixWorld); _nm.getNormalMatrix(_m);
    const rA = g.attributes.aRigA, col = g.attributes.color;
    for (let i = 0; i < n; i++) {
      _v.fromBufferAttribute(pa, i).applyMatrix4(_m); _n.fromBufferAttribute(na, i).applyMatrix3(_nm).normalize();
      let r;
      if (isRig) {
        const own = !col || (Math.abs(col.getX(i) - 1) + Math.abs(col.getY(i) - 1) + Math.abs(col.getZ(i) - 1) < .05);
        const k = rA ? Math.round(rA.getW(i)) : -1;
        r = own ? (RIG_REG[k] ?? 0) : 0;
        if (r === REG.eng && slot !== 'nozzle' && slot !== 'engine') r = 0;
        if (r === REG.fin && Math.abs(_n.y) >= .6 && slot === 'airframe' && era !== 'jet') r = REG.stab;
      } else r = regionOf(slot, mat, era, _v.x, _v.y, _v.z, _n.x, _n.y, ctx);
      if (r) recs.push({ part, pc, i, r, x: _v.x, y: _v.y, z: _v.z, ax: Math.abs(_v.x) });
    }
  }
  // pass 2: part coordinates per region
  const by = {};
  for (const p of recs) (by[p.r] ??= []).push(p);
  for (const k in by) {
    const L = by[k], r = +k;
    const ext = key => { let a = Infinity, b = -Infinity; for (const p of L) { if (p[key] < a) a = p[key]; if (p[key] > b) b = p[key]; } return [a, b]; };
    let set;
    if (r === REG.fus || r === REG.nose || r === REG.eng || r === REG.spinner) {
      const [z0, z1] = ext('z'), nb = Math.max(4, Math.min(160, Math.round((z1 - z0) / .15)));
      const hy = bins(L, 'z', z0, z1 + 1e-4, nb, p => p.y), hx = bins(L, 'z', z0, z1 + 1e-4, nb, p => p.ax);
      set = p => { const [a, b] = hy.at(p.z), [, w] = hx.at(p.z); return [(p.y - a) / Math.max(.05, b - a), p.x / Math.max(.05, w)]; };
    } else if (r === REG.wing || r === REG.stab || r === REG.canard || r === REG.tip) {
      const [s0, s1] = ext('ax'), nb = Math.max(4, Math.min(60, Math.round((s1 - s0) / .15)));
      const hz = bins(L, 'ax', s0, s1 + 1e-4, nb, p => p.z);
      set = p => { const [a, b] = hz.at(p.ax); return [(p.ax - s0) / Math.max(.05, s1 - s0), (b - p.z) / Math.max(.05, b - a)]; };
    } else { // fin, ventral: height along the fin
      const [y0, y1] = ext('y'), nb = Math.max(4, Math.min(60, Math.round((y1 - y0) / .1)));
      const hz = bins(L, 'y', y0, y1 + 1e-4, nb, p => p.z);
      set = p => { const [a, b] = hz.at(p.y), h = (p.y - y0) / Math.max(.05, y1 - y0); return [r === REG.ventral ? 1 - h : h, (b - p.z) / Math.max(.05, b - a)]; };
    }
    for (const p of L) { const [u, v] = set(p); p.part[p.i] = r; p.pc[p.i * 2] = Math.min(1.2, Math.max(-1.2, u)); p.pc[p.i * 2 + 1] = Math.min(1.2, Math.max(-1.2, v)); }
  }
  return group;
}
