// Battle environment engine: sky, water, terrain heightfield, instanced landmarks, colliders and
// animated scenery. Each stage (see stages.js) supplies its palette, terrain and a builder.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STAGE_DEFS, STAGES } from './stages.js?v=134';
import { toonOn } from './materials.js?v=134';
import { Q } from './quality.js?v=134';
import { isReal, weatherOf, Rain } from './real.js?v=134';

export { STAGES };
export const SUN_DIR = new THREE.Vector3(-0.45, 0.42, -0.78).normalize();
export const SECTORS = [-8000, -4000, 0, 4000, 8000].map((x, i) => new THREE.Vector3(x, 0, (i % 2 ? 900 : -900)));
export const EXT = 16000;
const GN = 321, GS = (2 * EXT) / (GN - 1);

// Ground detail the 100 m heightfield can't carry: world-space noise at several scales (fields of tone,
// patches, grain), rock strata and streaks on steep faces, darker gullies, and a sparkle of snow and sand
// at grazing light. Pure shader work, so it costs no geometry and reads at low level and from altitude.
function terrainDetail(mat, strata = 1, dt = {}, wetG = 0) {
  const TT = mat.userData.tt = { uTT: { value: null }, uTTOn: { value: 0 } };
  mat.onBeforeCompile = sh => {
    sh.uniforms.uReal = { value: isReal() ? 1 : 0 }; sh.uniforms.uWetG = { value: wetG }; // realistic look: wet ground, with puddles on the flats that mirror the sky
    sh.uniforms.uStrata = { value: strata }; // per-stage strength of the rock strata and fall-line streaks (pal.strata, default 1)
    // per-stage extras (pal.detail), all 0 by default so other stages render exactly as before:
    // canopy: tree-clump dapple on green slopes; rockCell: soft ledge banding on steep rock
    sh.uniforms.uCanopy = { value: dt.canopy ?? 0 }; sh.uniforms.uRockCell = { value: dt.rockCell ?? 0 };
    // baked ground texture (TerrainTex): shared uniform objects so World.update can switch it per quality preset
    sh.uniforms.uTT = TT.uTT; sh.uniforms.uTTOn = TT.uTTOn;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz; vWn = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWp; varying vec3 vWn; uniform float uStrata, uCanopy, uRockCell, uWetG, uReal, uTTOn; uniform sampler2D uTT; float gPud = 0.0;
float th(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float tn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(th(i), th(i + vec2(1, 0)), f.x), mix(th(i + vec2(0, 1)), th(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 ttBump = vec3(0.0);
{
  vec2 q = vWp.xz; float d = length(vWp - cameraPosition);
  // baked ground texture (25 m texels from the stage's own color(), alpha = forest canopy from its tree()) in place of
  // the 100 m vertex colours, once the tile round the fragment is baked (before that it holds the vertex colours)
  float tCan = 0.0, fwq = 0.0; // (fwq: metres per pixel, taken here in uniform control flow, and only when the texture is on)
  if (uTTOn > 0.5) { vec4 tt = texture2D(uTT, q / ${(2 * EXT).toFixed(1)} + 0.5); diffuseColor.rgb = tt.rgb; tCan = tt.a; fwq = max(fwidth(q.x), fwidth(q.y)); }
  float big = tn(q * .0021) * .55 + tn(q * .0067) * .45;                 // fields of tone, a few hundred metres
  float mid = tn(q * .031) * .6 + tn(q * .083) * .4;                     // patches and scrub
  float fine = tn(q * .37) * .5 + tn(q * 1.3) * .5;                      // grain, only up close
  float slope = 1.0 - clamp(vWn.y, 0.0, 1.0);
  float steep = smoothstep(.28, .55, slope);
  float strata = smoothstep(.2, .8, .5 + .5 * sin(vWp.y * .09 + tn(q * .004) * 9.0));       // rock bands following the height
  float streak = tn(vec2(q.x * .05 + q.y * .05, vWp.y * .011));          // fall-line streaks on cliffs
  float wet = water(vWp.y);
  float k = mix(.86, 1.12, big) * mix(.9, 1.08, mid) * mix(1.0, mix(.93, 1.06, fine), 1.0 - smoothstep(300.0, 1500.0, d));
  // grass: blade grain, clumps and dry patches on green, gentle ground, strongest up close
  // (canopy stages only) dark green ground is forest floor: it gets crowns, not grass blades or dry patches
  float fdark = uCanopy * smoothstep(.0, .02, diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * (1.0 - smoothstep(.05, .075, dot(diffuseColor.rgb, vec3(.333))));
  // forest canopy (baked texture only): ragged at the edges, a broken roof of crowns up close, clumps and gaps further out
  float can = 0.0;
  if (tCan > 0.004) {
    float near = 1.0 - smoothstep(1.5, 4.5, fwq); // crowns fade to their mean tone beyond ~1.5-4.5 m a pixel
    can = smoothstep(.3, .62, tCan + (tn(q * .045 + 2.0) - .5) * .5 + (tn(q * .16) - .5) * .22);
    float kc = mix(.94, 1.09, tn(q * .021 + 7.0)) * mix(.95, 1.05, tn(q * .0065 - 3.0)); // clumps and glades, ~50 m and ~150 m
    // crown groups ~15 m, so woods keep a stippled texture at range instead of a flat dark stain (gone under ~1 px / 24 m)
    float grp = tn(q * .07 + 1.0) * .6 + tn(q * .17 - 2.0) * .4;
    kc *= mix(1.0, mix(.86, 1.1, smoothstep(.2, .8, grp)), (1.0 - smoothstep(6.0, 24.0, fwq)) * (1.0 - near * .5));
    vec3 hue = vec3(1.0);
    if (near > 0.0 && can > 0.0) { // crowns, 5-10 m lumps of smooth value noise (no cells, so no outlines or paving),
      // lit through the normal by their own slope (two offset taps), each lump a little yellower or bluer
      float n0 = tn(q * .13) * .65 + tn(q * .31 + 5.0) * .35;
      float nx = tn((q + vec2(1.5, 0.0)) * .13) * .65 + tn((q + vec2(1.5, 0.0)) * .31 + 5.0) * .35;
      float nz = tn((q + vec2(0.0, 1.5)) * .13) * .65 + tn((q + vec2(0.0, 1.5)) * .31 + 5.0) * .35;
      float lump = smoothstep(.22, .72, n0);
      kc *= mix(1.0, mix(.9, 1.08, lump) * mix(.96, 1.05, tn(q * .7)), near);
      hue = mix(vec3(1.0), mix(vec3(.97, 1.0, 1.04), vec3(1.05, 1.03, .92), tn(q * .11 + 3.0)), lump * near);
      ttBump = vec3(n0 - nx, 0.0, n0 - nz) * 2.6 * near * can;
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * kc * hue, can);
  }
  fdark = max(fdark, can);
  float grassy = smoothstep(.01, .06, diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * (1.0 - steep) * (1.0 - fdark);
  float nearG = 1.0 - smoothstep(80.0, 900.0, d);
  float blades = tn(q * vec2(7.0, 1.6)) * .5 + tn(q.yx * vec2(6.1, 1.8) + 7.0) * .5;
  k *= mix(1.0, mix(.8, 1.12, blades) * mix(.9, 1.07, tn(q * .45)), grassy * nearG);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.14, 1.06, .74), grassy * smoothstep(.6, .78, tn(q * .011)) * .45);
  // strata and streaks only on rock: not on grassy or snowy steep ground (they banded green and white slopes)
  float rocky = (1.0 - smoothstep(.01, .05, diffuseColor.g - max(diffuseColor.r, diffuseColor.b))) * (1.0 - smoothstep(.72, .85, dot(diffuseColor.rgb, vec3(.333))));
  k *= mix(1.0, mix(.94, 1.05, strata) * mix(.84, 1.04, streak), steep * rocky * uStrata * (1.0 - .75 * uReal));
  if (uReal > 0.5) { // broken rock faces: cracks and weathering that follow the cliff instead of a regular band
    vec2 rq = vec2((q.x + q.y) + tn(q * .013) * 60.0, vWp.y * 1.4); float rk = tn(rq * .019) * .4 + tn(rq * .061 + 3.0) * .3 + tn(rq * .19) * .2 + tn(rq * .7) * .1 * (1.0 - smoothstep(300.0, 1200.0, d));
    k *= mix(1.0, mix(.55, 1.3, smoothstep(.2, .8, rk)), steep * rocky);
  }
  if (uCanopy > 0.0) { // green slopes: clumps of crowns and gaps at 15-40 m, which the 100 m vertex colours can't carry
    float green = smoothstep(.0, .04, diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * smoothstep(.06, .22, slope);
    float cl = tn(q * .045) * .55 + tn(q * .11) * .45;
    k *= mix(1.0, mix(.84, 1.1, cl) * mix(1.0, .86, smoothstep(.6, .75, tn(q * .07 + 3.0))), green * uCanopy);
    // forest floor: a mottle of crowns and shadow at 4-11 m (smooth value noise, no outlines), calmed with distance
    float crown = mix(.7, 1.12, tn(q * .09 + 11.0) * .6 + tn(q * .23 - 4.0) * .4);
    k *= mix(1.0, mix(crown, .9, smoothstep(700.0, 2600.0, d)), fdark * (1.0 - can));
  }
  if (uRockCell > 0.0) { // steep rock: soft ledges (smooth value noise stretched 6:1 along the face, stepping with height), +-5% tone, no joints or outlines
    float along = (q.x + q.y * .6) / 90.0 + tn(q * .0035) * 2.0;
    float ledge = tn(vec2(along, vWp.y / 14.0)) * .7 + tn(vec2(along * 2.3 + 5.0, vWp.y / 7.0)) * .3;
    k *= mix(1.0, .95 + .1 * ledge, rocky * smoothstep(.35, .5, slope) * (1.0 - smoothstep(.5, .66, dot(diffuseColor.rgb, vec3(.333)))) * uRockCell);
  }
  diffuseColor.rgb *= k * mix(1.0, .82, wet);
  // snow on high, gentle ground stays bright
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95, .97, 1.0), smoothstep(.82, .9, dot(diffuseColor.rgb, vec3(.333))) * (1.0 - steep) * .35);
  if (uWetG > 0.0) {
    float dry = smoothstep(.6, .8, dot(diffuseColor.rgb, vec3(.333))); // snow
    float pn = tn(q * .034) * .5 + tn(q * .13) * .33 + tn(q * .6) * .17;
    gPud = smoothstep(.61, .72, pn) * (1.0 - smoothstep(.012, .05, slope)) * (1.0 - smoothstep(700.0, 2600.0, d)) * uWetG * (1.0 - dry);
    diffuseColor.rgb *= mix(1.0, .88, uWetG * (1.0 - dry)) * mix(1.0, .45, gPud);
  }
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, .8, uWetG), .16, gPud);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (uTTOn > 0.5) normal = normalize(normal + (viewMatrix * vec4(ttBump, 0.0)).xyz);\nnormal = normalize(mix(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, gPud));');
    sh.fragmentShader = sh.fragmentShader.replace('varying vec3 vWp; varying vec3 vWn;', 'varying vec3 vWp; varying vec3 vWn;\nfloat water(float y){ return 1.0 - smoothstep(-2.0, 6.0, y); }');
  };
  mat.customProgramCacheKey = () => 'terrainDetail';
}

// Baked ground texture: the stage's own color() sampled every 25 m (16x the vertex grid) into one RGBA map over the
// whole 32 km, so thin features (banks, field edges, strips, lanes) stay sharp instead of smearing across 100 m
// triangles. Alpha carries the forest canopy: where the stage's tree() would plant dense forest (asked with a fixed
// draw), the shader paints a roof of crowns with ragged edges and clumps, so woods read as canopy, not lone cones.
// Built from the vertex colours at load (no extra build time), then refined tile by tile, nearest the camera first,
// within a small per-frame budget (World.update). Switch: Q.terrTex (quality.js, off on 'low': vertex colours as
// before), the stage def flag terrTex: true (realmaps.js) and the URL override ?terrtex=0 / 1.
const SRGB8 = (() => { const t = new Uint8Array(4097); for (let i = 0; i <= 4096; i++) { const v = i / 4096; t[i] = Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055)); } return t; })();
const toS = v => SRGB8[v <= 0 ? 0 : v >= 1 ? 4096 : (v * 4096) | 0];
const LIN8 = (() => { const t = new Float32Array(256); for (let i = 0; i < 256; i++) { const v = i / 255; t[i] = v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); } return t; })();
// URL override for testing and rollback: ?terrtex=0 forces it off on every stage, ?terrtex=1 on (still only on stages that opt in)
const TT_URL = (() => { try { const v = new URLSearchParams(location.search).get('terrtex'); return v === null ? null : v !== '0'; } catch { return null; } })();
let liveTT = null; // the one in use: Battle.dispose frees geometry only, so the next World frees its GPU texture
class TerrainTex {
  constructor(W, N = 1280, T = 64) {
    if (liveTT && liveTT.W !== W) { liveTT.tex.dispose(); liveTT.data = null; }
    liveTT = this;
    this.W = W; this.N = N; this.T = T; this.nt = N / T; this.ts = 2 * EXT / N;
    const d = this.data = new Uint8Array(N * N * 4), C = W.gcol;
    // start from the vertex colours (bilinear, as the triangles drew them)
    for (let j = 0; j < N; j++) {
      const fz = ((j + .5) * this.ts) / GS, j0 = Math.min(GN - 2, fz | 0), v = fz - j0;
      for (let i = 0; i < N; i++) {
        const fx = ((i + .5) * this.ts) / GS, i0 = Math.min(GN - 2, fx | 0), u = fx - i0, a = (j0 * GN + i0) * 3, b = a + 3, c = a + GN * 3, e = c + 3, o = (j * N + i) * 4;
        for (let k = 0; k < 3; k++) d[o + k] = toS((C[a + k] * (1 - u) + C[b + k] * u) * (1 - v) + (C[c + k] * (1 - u) + C[e + k] * u) * v);
        d[o + 3] = 0;
      }
    }
    // canopy where the trees actually stand (every pine / broadleaf instance, including the stages' own clumps and
    // plantations): crown area per texel, counted only where crowns crowd together (lone trees keep their lawn)
    { const cov = new Float32Array(N * N), P = W.treePts, A = 1 / (this.ts * this.ts), sp = this.splat = new Uint8Array(N * N);
      for (let k = 0; k < P.length; k += 3) {
        const fx = (P[k] + EXT) / this.ts - .5, fz = (P[k + 1] + EXT) / this.ts - .5, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
        if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) continue;
        const a = Math.PI * (P[k + 2] * .6) ** 2 * A, o = j * N + i;
        cov[o] += a * (1 - u) * (1 - v); cov[o + 1] += a * u * (1 - v); cov[o + N] += a * (1 - u) * v; cov[o + N + 1] += a * u * v;
      }
      for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { // 3 x 3 mean (75 m) 6-20 % cover -> canopy
        const o = j * N + i, c = (cov[o - N - 1] + cov[o - N] + cov[o - N + 1] + cov[o - 1] + cov[o] + cov[o + 1] + cov[o + N - 1] + cov[o + N] + cov[o + N + 1]) / 9;
        sp[o] = Math.round(255 * smooth(.06, .2, c) * smooth(0, .06, cov[o])); d[o * 4 + 3] = sp[o]; // (and only on texels with crowns)
      } }
    const t = this.tex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = Q.name === 'high' ? 4 : 1; t.needsUpdate = true; // (anisotropic taps cost fill on Medium)
    this.tiles = []; for (let j = 0; j < this.nt; j++) for (let i = 0; i < this.nt; i++) this.tiles.push({ i, j, x: -EXT + (i + .5) * T * this.ts, z: -EXT + (j + .5) * T * this.ts, done: false });
    this.left = this.tiles.length; this.cur = null; this.row = 0; this.ready = []; this.last = 0; this.bakeMs = 0;
    this.c = new THREE.Color(); this.tc = new THREE.Color(); this.r5 = () => .5;
  }
  get done() { return this.left === 0 && !this.cur; }
  // the baked colour at (x, z) (linear), or null where its tile isn't baked yet
  colorAt(x, z, out) {
    const N = this.N, i = Math.floor((x + EXT) / this.ts), j = Math.floor((z + EXT) / this.ts);
    if (i < 0 || j < 0 || i >= N || j >= N || !this.tiles[((j / this.T) | 0) * this.nt + ((i / this.T) | 0)].done) return null;
    const o = (j * N + i) * 4, d = this.data; return out.setRGB(LIN8[d[o]], LIN8[d[o + 1]], LIN8[d[o + 2]]);
  }
  // one row of the current tile: the stage colour at each texel (bilinear height, smooth vertex-normal slope, as the
  // mesh shows them), and where tree() plants forest, the canopy flag plus a pull toward the trees' own green
  bakeRow() {
    const { W, N, T, ts, c, tc, r5 } = this, D = W.def, t = this.cur, j = this.row, H = W.gny;
    const z = -EXT + (t.j * T + j + .5) * ts, fz = (z + EXT) / GS, j0 = Math.min(GN - 2, Math.floor(fz)), v = fz - j0;
    for (let i = 0; i < T; i++) {
      const x = -EXT + (t.i * T + i + .5) * ts, fx = (x + EXT) / GS, i0 = Math.min(GN - 2, Math.floor(fx)), u = fx - i0, k = j0 * GN + i0;
      const h = W.height(x, z), ny = (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + GN] * (1 - u) + H[k + GN + 1] * u) * v;
      D.color(x, z, h, 1 - ny, c, ts); // (ts: metres per texel, for stages that draw thin features only when sharp)
      let a = this.splat[(t.j * T + j) * N + t.i * T + i];
      // canopy only on green ground: not over snow, pale ground, bracken, rock or town
      const bright = (1 - smooth(.3, .5, .2126 * c.r + .7152 * c.g + .0722 * c.b)) * smooth(-.004, .012, c.g - Math.max(c.r, c.b));
      if (D.canopy) { const k = D.canopy(x, z, h, 1 - ny); if (k > 0) a = Math.max(a, Math.round(k * 255)); } // stage's own canopy mask
      else if (D.tree && h > 2 && bright > 0) { const o = D.tree(x, z, h, W.slopeAt(x, z), r5); if (o) { a = 255; c.lerp(tc.set(o.c), .3 * bright); } }
      a = Math.round(a * bright);
      const d = this.data, p = ((t.j * T + j) * N + t.i * T + i) * 4;
      d[p] = toS(c.r); d[p + 1] = toS(c.g); d[p + 2] = toS(c.b); d[p + 3] = a;
    }
    if (++this.row === T) { t.done = true; this.ready.push(t); this.cur = null; }
  }
  next(cam) {
    if (!this.left) return null;
    let best = null, bd = Infinity; const cp = cam.position, f = this._f ??= new THREE.Vector3(); cam.getWorldDirection(f);
    for (const t of this.tiles) if (!t.done && t !== this.cur) {
      const dx = t.x - cp.x, dz = t.z - cp.z, dd = Math.hypot(dx, dz), ahead = (dx * f.x + dz * f.z) / (dd || 1);
      const s = Math.max(0, dd - 1200) * (ahead > .3 ? 1 : ahead > -.3 ? 1.6 : 3); // in view first, then to the sides, then behind
      if (s < bd) { bd = s; best = t; }
    }
    this.left--; this.row = 0; return best;
  }
  // bake within the frame budget (Q.bakeMs, 2 ms on Medium; 12 ms while paused), then upload the finished tiles,
  // batched (at most ~4 uploads a second, each one sub-image per tile plus one mipmap rebuild)
  step(cam, paused) {
    const now = performance.now();
    if (this.done && !this.ready.length) return;
    const B = paused ? 12 : Q.bakeMs ?? 2;
    while (performance.now() - now < B) { if (!this.cur && !(this.cur = this.next(cam))) break; this.bakeRow(); }
    this.bakeMs += performance.now() - now;
    if (this.done) this.W.def.release?.(); // (the stage's bake-time caches are no longer needed)
    if (this.ready.length && (paused || this.done || now - this.last > 250)) { this.last = now; this.upload(); }
  }
  upload() {
    const R = this.W.renderer, T = this.T, t = this.tex;
    if (!R || t.version === 0 || !R.properties.get(t).__webglTexture) { t.needsUpdate = true; this.ready.length = 0; return; } // not on the GPU yet: a full upload
    const src = this._src ??= { isDataTexture: true, image: { width: T, height: T, data: null } }, pos = this._p ??= new THREE.Vector2();
    t.generateMipmaps = false;
    for (let k = 0; k < this.ready.length; k++) {
      const tl = this.ready[k], N = this.N, sub = this._sub ??= new Uint8Array(T * T * 4);
      for (let j = 0; j < T; j++) sub.set(this.data.subarray(((tl.j * T + j) * N + tl.i * T) * 4, ((tl.j * T + j) * N + tl.i * T + T) * 4), j * T * 4);
      src.image.data = sub; if (k === this.ready.length - 1) t.generateMipmaps = true;
      R.copyTextureToTexture(pos.set(tl.i * T, tl.j * T), src, t);
    }
    t.generateMipmaps = true; this.ready.length = 0;
  }
  // bake everything now (tools and tests)
  finish(cam) { while (!this.done) { if (!this.cur) this.cur = this.next(cam); this.bakeRow(); } this.ready.length = 0; this.tex.needsUpdate = true; this.W.def.release?.(); }
}

// ---------- shapes ----------
const SHAPES = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  cyl: () => new THREE.CylinderGeometry(.5, .5, 1, 14),
  cylLo: () => new THREE.CylinderGeometry(.5, .5, 1, 8),
  pyr: () => new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4),
  cone: () => new THREE.ConeGeometry(.5, 1, 10),
  coneT: () => new THREE.ConeGeometry(.5, 1, 10, 1, true), // trees: the base sits 2 m under the ground, so no cap
  coneL: () => new THREE.ConeGeometry(.5, 1, 6, 1, true), // cheap 6-sided open cone for dense filler forest (12 triangles)
  sphere: () => new THREE.SphereGeometry(.5, 16, 12),
  blob: () => new THREE.IcosahedronGeometry(.5, 1),
  stoneL: () => new THREE.IcosahedronGeometry(.5, 0), // loose rocks
  coneB: () => treeGeo('broadL'), // a light broadleaf crown for the extra trees
  pine: () => treeGeo('pine'), broad: () => treeGeo('broad'),
  pineL: () => treeGeo('pineL'), // a lighter pine (three 6-sided open tiers, 36 triangles) for stages with very many trees (stage def: pineShape: 'pineL')
};
// Trees in a unit box (height 1 centred on 0, ~1 wide; the base sits 2 m under the ground), with vertex
// shade: a short trunk, then tiers of boughs (conifers) or clustered crowns (broadleaf), darker inside and
// lower down and lit at the tips. Times the instance colour, so each stage keeps its own greens.
function treeGeo(kind) {
  const parts = [], r = rng(kind === 'broad' ? 9 : 5);
  const add = (g, x, y, z, shade) => { g = g.index ? g.toNonIndexed() : g; g.translate(x, y, z); g.userData.shade = shade; parts.push(g); };
  if (kind === 'pineL') {
    [[.5, .5, -.18], [.37, .42, .08], [.22, .32, .3]].forEach(([rad, h, y]) => add(new THREE.ConeGeometry(rad, h, 6, 1, true), 0, y, 0, 'leaf'));
  } else if (kind === 'broadL') {
    [[0, .14, 0, .34], [.17, -.04, .1, .26], [-.16, -.02, -.1, .27]].forEach(([x, y, z, rad]) => add(new THREE.IcosahedronGeometry(rad, 0), x, y, z, 'leaf'));
    add(new THREE.CylinderGeometry(.04, .065, .42, 5, 1, true), 0, -.29, 0, 'trunk');
  } else if (kind === 'pine') {
    add(new THREE.CylinderGeometry(.035, .05, .3, 6), 0, -.35, 0, 'trunk');
    [[.5, .42, -.14], [.4, .38, .08], [.29, .32, .28], [.16, .24, .4]].forEach(([rad, h, y]) => add(new THREE.ConeGeometry(rad, h, 9, 1), 0, y, 0, 'leaf'));
  } else {
    add(new THREE.CylinderGeometry(.04, .065, .42, 6), 0, -.29, 0, 'trunk');
    [[0, .2, 0, .3], [.18, .06, .09, .23], [-.17, .07, -.08, .24], [.05, .08, -.19, .21], [-.06, .33, .07, .19], [.12, .28, -.05, .17]]
      .forEach(([x, y, z, rad]) => add(new THREE.IcosahedronGeometry(rad, 1), x, y, z, 'leaf'));
  }
  for (const g of parts) {
    const P = g.attributes.position, col = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      let k;
      if (g.userData.shade === 'trunk') k = [.42, .33, .26];
      else { const y = P.getY(i), out = Math.hypot(P.getX(i), P.getZ(i)); const v = (.62 + .3 * (y + .5) + .35 * out) * (.9 + .2 * r()); k = [v * .96, v, v * .9]; }
      col[i * 3] = k[0]; col[i * 3 + 1] = k[1]; col[i * 3 + 2] = k[2];
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(a)) g.deleteAttribute(a);
  }
  return mergeGeometries(parts);
}
// Grass tufts round the camera when it is low: three crossed blades each, placed on a jittered grid in
// the cells near the camera where the ground is green and gentle, re-dealt as the camera moves. Render only.
class GrassField {
  constructor(world, scene) {
    this.w = world; this.N = 16000; this.R = 140; this.cell = 20; this.key = '';
    const blades = [];
    for (let k = 0; k < 7; k++) { // thin blades leaning out from the centre of the tuft
      const g = new THREE.BufferGeometry(), a = k * 2.4, c = Math.cos(a), sn = Math.sin(a), ox = c * .18, oz = sn * .18, w = .07, h = .7 + (k % 3) * .17, lean = .35 + (k % 2) * .25;
      g.setAttribute('position', new THREE.Float32BufferAttribute([ox - sn * w, 0, oz + c * w, ox + sn * w, 0, oz - c * w, ox + c * lean, h, oz + sn * lean], 3)); g.computeVertexNormals();
      g.setAttribute('color', new THREE.Float32BufferAttribute([.55, .6, .5, .55, .6, .5, 1.1, 1.15, .95], 3)); blades.push(g);
    }
    const geo = mergeGeometries(blades); geo.computeVertexNormals();
    // normals straight up: blades are lit like the ground they stand on (no dark backs)
    const Nn = geo.attributes.normal; for (let i = 0; i < Nn.count; i++) Nn.setXYZ(i, 0, 1, 0);
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
    this.im = new THREE.InstancedMesh(geo, this.mat, this.N); this.im.count = 0; this.im.frustumCulled = false;
    this.im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.N * 3), 3);
    scene.add(this.im);
  }
  update(cam) {
    const W = this.w, x0 = cam.position.x, z0 = cam.position.z, agl = cam.position.y - W.height(x0, z0);
    if (agl > 260) { this.im.visible = false; return; }
    this.im.visible = true;
    const C = this.cell, key = Math.round(x0 / C) + ',' + Math.round(z0 / C);
    if (key === this.key) return; this.key = key;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), col = new THREE.Color(), tint = new THREE.Color();
    const gx = Math.round(x0 / C), gz = Math.round(z0 / C), n = Math.ceil(this.R / C), per = Math.floor(this.N / ((2 * n + 1) ** 2 * .8));
    let i = 0;
    for (let cj = -n; cj <= n && i < this.N; cj++) for (let ci = -n; ci <= n && i < this.N; ci++) {
      if (ci * ci + cj * cj > n * n) continue;
      const cx = (gx + ci) * C, cz = (gz + cj) * C;
      const gc = W.groundColor(cx, cz, col); if (!gc || col.g < col.r * 1.02 || col.g < col.b * 1.05 || W.slopeAt(cx, cz) > .25 || W.height(cx, cz) < 3) continue;
      if (W.pads.length && W.onPad(cx, cz, 20)) continue;
      let h = (Math.imul(gx + ci, 73856093) ^ Math.imul(gz + cj, 19349663)) >>> 0;
      const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0) / 4294967296);
      for (let k = 0; k < per && i < this.N; k++) {
        const x = cx + (rnd() - .5) * C, z = cz + (rnd() - .5) * C, y = W.height(x, z) - .05, s = .8 + rnd() * 1.1;
        q.setFromAxisAngle(Y, rnd() * 6.28); m4.compose(v.set(x, y, z), q, sc.set(s * .9, s * (.7 + rnd() * .6), s * .9));
        this.im.setMatrixAt(i, m4); this.im.setColorAt(i, tint.copy(col).multiplyScalar(.95 + rnd() * .3)); i++;
      }
    }
    this.im.count = i; this.im.instanceMatrix.needsUpdate = true; this.im.instanceColor.needsUpdate = true;
  }
}

// Realistic look: thousands of instanced bushes (stones and dry scrub in the deserts) out to 900 m, so low flying has
// something to rush past. The ground is a grid of cells that wraps round the camera: only the cells that come into range
// are filled and uploaded. No colliders. Render only.
const DRY = new Set(['giza', 'petra', 'kandahar']);
class ScrubField {
  constructor(world, scene) {
    this.w = world; this.C = 110; this.S = 17; this.per = Q.name === 'high' ? 30 : 14; this.keys = new Array(this.S * this.S).fill(''); this.dry = DRY.has(world.stage.id);
    const N = this.S * this.S * this.per, geo = this.dry ? new THREE.IcosahedronGeometry(.5, 0) : treeGeo('broadL');
    const mat = new THREE.MeshStandardMaterial({ roughness: .95, vertexColors: !this.dry, flatShading: this.dry });
    mat.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { float sd = distance((instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, cameraPosition); transformed *= 1.0 - smoothstep(620.0, 880.0, sd); } // grows in with distance, no popping`); };
    mat.customProgramCacheKey = () => 'scrub' + this.dry;
    this.im = new THREE.InstancedMesh(geo, mat, N); this.im.frustumCulled = false; this.im.instanceMatrix.array.fill(0); this.im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); scene.add(this.im);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); this.c = new THREE.Color(); this.Y = new THREE.Vector3(0, 1, 0);
  }
  update(cam) {
    const W = this.w, { C, S, per, im } = this, h = (S - 1) / 2, x0 = cam.position.x, z0 = cam.position.z;
    im.visible = cam.position.y - W.height(x0, z0) < 850; if (!im.visible) return;
    const gx = Math.round(x0 / C), gz = Math.round(z0 / C), mod = a => ((a % S) + S) % S; let any = false;
    for (let j = gz - h; j <= gz + h; j++) for (let i = gx - h; i <= gx + h; i++) {
      const slot = mod(i) * S + mod(j), key = i + ',' + j; if (this.keys[slot] === key) continue;
      this.keys[slot] = key; any = true; this.fill(slot * per, i, j);
      im.instanceMatrix.addUpdateRange(slot * per * 16, per * 16); im.instanceColor.addUpdateRange(slot * per * 3, per * 3);
    }
    if (any) { im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; }
  }
  fill(at, ci, cj) {
    const W = this.w, C = this.C, col = this.c; let h = (Math.imul(ci, 73856093) ^ Math.imul(cj, 19349663) ^ 0x5bd1) >>> 0;
    const rnd = () => ((h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 4294967296);
    const clump = vnoise(ci * .45, cj * .45); // open ground here, thickets there
    for (let k = 0; k < this.per; k++) {
      const x = (ci + rnd() - .5) * C, z = (cj + rnd() - .5) * C, y = W.height(x, z), r = rnd(), r2 = rnd(), a = rnd() * 6.28; let ok = y > 2.5 && rnd() < .25 + clump && W.groundColor(x, z, col);
      ok = ok && (this.dry || (col.g > col.r * 1.03 && col.g > col.b * 1.05)) && W.slopeAt(x, z) < .8 && !W.pads.some(P => Math.abs(x - P.x) < P.hx + 15 && Math.abs(z - P.z) < P.hz + 15) && W.obstacle(x, z) < y + 1;
      if (!ok) { this.m.makeScale(0, 0, 0); this.im.setMatrixAt(at + k, this.m); continue; }
      const s = this.dry ? .5 + r * r * r * 4 : 1.3 + r * r * 4.2;
      this.m.compose(this.v.set(x, y + s * (this.dry ? .1 : .3), z), this.q.setFromAxisAngle(this.Y, a), this.s.set(s * (1 + r2 * .5), s * (this.dry ? .6 : .85), s));
      this.im.setMatrixAt(at + k, this.m); this.im.setColorAt(at + k, col.multiplyScalar(this.dry ? .6 + r2 * .35 : .75 + r2 * .55));
    }
  }
}

// Shape with one or more arched openings, extruded. Base at y=0, centred on x, depth along z.
export function gateGeo(w, h, d, holes, segs = 10) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.lineTo(-w / 2, 0);
  for (const o of holes) {
    const p = new THREE.Path(), r = o.w / 2, top = o.h - r, b = o.y ?? 0;
    p.moveTo(o.cx - r, b); p.lineTo(o.cx - r, top);
    if (o.pointed) { p.quadraticCurveTo(o.cx - r, o.h - r * .1, o.cx, o.h + r * .15); p.quadraticCurveTo(o.cx + r, o.h - r * .1, o.cx + r, top); }
    else p.absarc(o.cx, top, r, Math.PI, 0, true);
    p.lineTo(o.cx + r, b); p.lineTo(o.cx - r, b);
    s.holes.push(p);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: segs });
  g.translate(0, 0, -d / 2);
  return g;
}

// ---------- materials ----------
// pal.winDay: how dark the windows read by day (default .68); pal.winStyle 1: storey bands kept far away, cool-tinted
// panes and 3.5 m mullions on glass (default 0 keeps the original look exactly)
function windowShader(m, night, pal = {}, glass = false) {
  m.userData.uNight = { value: night };
  const uDay = { value: pal.winDay ?? .68 }, uStyle = { value: pal.winStyle ?? 0 }, uGlass = { value: glass ? 1 : 0 }, uLit = { value: pal.winLit ?? .5 };
  m.onBeforeCompile = sh => {
    sh.uniforms.uNight = m.userData.uNight; sh.uniforms.uWinDay = uDay; sh.uniforms.uWinStyle = uStyle; sh.uniforms.uGlass = uGlass; sh.uniforms.uWinLit = uLit;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wq = vec4(transformed, 1.0); mat3 nm = mat3(modelMatrix);
        #ifdef USE_INSTANCING
          wq = instanceMatrix * wq; nm = nm * mat3(instanceMatrix);
        #endif
        vWP = (modelMatrix * wq).xyz; vWN = normalize(nm * objectNormal);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform float uNight; uniform float uWinDay; uniform float uWinStyle; uniform float uGlass; uniform float uWinLit;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 an = abs(vWN);
        if (an.y < 0.5) {
          float u = an.x > an.z ? vWP.z : vWP.x;
          vec2 g = vec2(u / mix(7.0, mix(7.0, 3.5, uGlass), uWinStyle), vWP.y / 4.6);
          vec2 f = fract(g), id = floor(g);
          float fw = max(fwidth(g.x), fwidth(g.y));
          float win = step(0.16, f.x) * step(f.x, 0.84) * step(0.2, f.y) * step(f.y, 0.86);
          float far = mix(smoothstep(0.1, 0.3, fw), smoothstep(0.25, 0.6, fw), uWinStyle);
          float rnd = fract(sin(dot(id + floor(vWP.xz / 40.0) * 7.0, vec2(12.9898, 78.233))) * 43758.5453);
          float lit = mix(win * step(1.0 - uWinLit, rnd), 0.32 * uWinLit, far); // pal.winLit: share of windows lit at night (default .5)
          float band = step(0.2, f.y) * step(f.y, 0.86) * 0.72; // the storeys as stripes when the windows blur
          win = mix(win, mix(0.5, mix(band, 0.5, smoothstep(0.35, 0.7, fwidth(g.y))), uWinStyle), far);
          diffuseColor.rgb *= mix(1.0, uWinDay, win);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.38, 0.46), win * 0.45 * uWinStyle * (1.0 - uNight));
          // mostly warm interiors, some cool office light; far away the blend of both
          vec3 wc = mix(vec3(1.0, 0.74, 0.4), vec3(0.62, 0.8, 1.0), mix(step(0.82, rnd), 0.3, far));
          totalEmissiveRadiance += lit * uNight * wc * 0.8;
        }`);
  };
  m.customProgramCacheKey = () => 'win';
  return m;
}
function makeMats(night, pal = {}, wet = 0) {
  const std = o => { const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .85, metalness: 0, ...o }); m.roughness = lerp(m.roughness, m.roughness * .5, wet); return m; }; // (wet stages: rain-slick walls and stone)
  return {
    stone: std({ roughness: .92 }),
    rock: std({ roughness: 1, flatShading: true }),
    building: windowShader(std({ roughness: .6, metalness: .15 }), night, pal),
    glass: windowShader(std({ roughness: .22, metalness: .55, envMapIntensity: 1.2 }), night, pal, true),
    metal: std({ roughness: .4, metalness: .7 }),
    gold: std({ roughness: .3, metalness: 1, color: 0xffd27a }),
    leaf: std({ roughness: .95 }),
    tree: std({ roughness: .95, vertexColors: true }),
    cloth: std({ roughness: .8, side: THREE.DoubleSide }),
    emis: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    blink: new THREE.MeshBasicMaterial({ color: 0xff3030 }),
  };
}

import { fbm, ridged, smooth, lerp, rng, hash, vnoise } from './noise.js?v=134';
export { fbm, ridged, smooth, lerp, rng, hash, vnoise };

export class World {
  // opts.pads: flat areas (airbases): {x, z, hx, hz, blend}. Terrain is levelled there and scenery kept off.
  constructor(scene, stageId = 'giza', opts = {}) {
    this.scene = scene; this.pads = opts.pads || []; this.renderer = opts.renderer || null;
    if (liveTT) { liveTT.tex.dispose(); liveTT.data = null; liveTT = null; } // (the last battle's baked ground texture)
    for (const k in STAGE_DEFS) STAGE_DEFS[k].release?.(); // stage-module caches that hold the last battle's World
    this.def = STAGE_DEFS[stageId] || STAGE_DEFS.giza;
    this.stage = STAGES.find(s => s.id === stageId) || STAGES[0];
    const P = this.pal = this.def.pal;
    SUN_DIR.set(...P.sun).normalize();
    this.real = isReal(); this.wx = weatherOf(this.stage.id);
    this.mats = makeMats(P.night || 0, P, this.wx.wet);
    this.batches = new Map(); this.culled = []; this.treePts = [];
    this.colliders = []; this.grid = new Map(); this.dyn = [];
    this.anims = [];
    this.t = 0;
    scene.fog = new THREE.FogExp2(new THREE.Color(P.fog), P.fogD ?? 0.000022);
    this.sky();
    this.lights();
    this.terrain();
    this.ocean();
    this.def.build(this);
    if (this.real && Q.extra) this.dress(); // (after the stage, so nothing grows through a building)
    this.flush();
    this.clouds();
    this.beacons();
    if (this.wx.rain) this.rain = new Rain(scene, this.wx.rain);
  }

  // ---------- lighting and sky ----------
  lights() {
    const P = this.pal;
    const sun = new THREE.DirectionalLight(new THREE.Color(P.sunCol), (P.sunInt ?? 2.3) * .74);
    sun.position.copy(SUN_DIR).multiplyScalar(1000);
    this.scene.add(sun, sun.target); this.sun = sun;
    this.scene.add(new THREE.HemisphereLight(new THREE.Color(P.hemiSky), new THREE.Color(P.hemiGround), (P.hemiInt ?? .9) * .7));
  }
  sky() {
    const P = this.pal, col = h => new THREE.Color(h);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uSun: { value: SUN_DIR }, uZen: { value: col(P.zen) }, uMid: { value: col(P.mid) }, uHor: { value: col(P.hor) }, uHorSun: { value: col(P.horSun) }, uLow: { value: col(P.fog) }, uToon: toonOn, uBand: { value: P.skyBand ?? 1 }, uHalo: { value: P.sunHalo ?? 1 } },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p.xyww; }',
      fragmentShader: `uniform vec3 uSun, uZen, uMid, uHor, uHorSun, uLow; uniform float uToon, uBand, uHalo; varying vec3 vD;
        #ifdef ENVMAP
          uniform vec3 uGround;
        #endif
        #if defined(DECK) || defined(CIRRUS)
          float dhash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float dnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(dhash(i), dhash(i + vec2(1.0, 0.0)), f.x), mix(dhash(i + vec2(0.0, 1.0)), dhash(i + vec2(1.0, 1.0)), f.x), f.y); }
          float dfbm(vec2 q){ float n = 0.0, a = 0.52; mat2 R = mat2(1.6, 1.2, -1.2, 1.6); for (int i = 0; i < 5; i++) { n += a * dnoise(q); q = R * q + 7.3; a *= 0.48; } return n; }
        #endif
        #ifdef DECK
          uniform vec4 uDeck; uniform vec3 uDeckLit, uDeckShade;
        #endif
        vec3 grad(float h, float sa){
          vec3 hor = mix(uHor, uHorSun, pow(sa, 3.0) * (1.0 - smoothstep(0.0, 0.35, h)));
          vec3 c = h > 0.0 ? mix(hor, uMid, smoothstep(0.0, 0.28, h)) : mix(hor, uLow, smoothstep(0.0, -0.08, h));
          return mix(c, uZen, smoothstep(0.28, 0.95, h));
        }
        void main(){
          float h = vD.y;
          float sa = max(dot(normalize(vD.xz), normalize(uSun.xz)), 0.0);
          vec3 c = grad(h, sa);
          float sd = max(dot(vD, uSun), 0.0);
          if (uToon > 0.5) {
            // painted sky: flat value bands with soft edges and a stepped sun halo instead of a Gaussian
            float hn = normalize(vD).y, hk = max(hn, 0.0) * 9.0;
            float hb = (floor(hk) + smoothstep(0.8, 1.0, fract(hk)) + 0.5) / 9.0;
            c = mix(c, grad(h > 0.0 ? hb : h, sa), 0.55 * uBand);
            float sn = max(dot(normalize(vD), uSun), 0.0);
            c += uHorSun * (smoothstep(0.955, 0.958, sn) * 0.08 + smoothstep(0.985, 0.9865, sn) * 0.1) * uHalo + uHorSun * pow(sn, 12.0) * 0.12 + vec3(1.0) * smoothstep(0.9972, 0.9976, sn) * 0.3 * uHalo + vec3(1.0) * smoothstep(0.9993, 0.9995, sn) * 5.0;
            c += uHorSun * (pow(sn, 6.0) * 0.1 + pow(sn, 60.0) * 0.12) * (1.0 - uHalo); // pal.sunHalo 0: a smooth glow in place of the stepped rings
          } else
          c += uHorSun * pow(sd, 12.0) * 0.25 + vec3(1.0) * pow(sd, 400.0) * 3.0 + vec3(1.0) * smoothstep(0.9993, 0.9996, sd) * 5.0;
          #ifdef CIRRUS
            // realistic look: thin high cloud, combed along the wind and lit from the sun's side
            if (h > 0.0) {
              vec2 q = vD.xz / (h + 0.16); vec2 qs = vec2(q.x * .55 + q.y * .3, q.y * 1.5 - q.x * .4);
              float n = dfbm(qs * .9 + dfbm(q * .6) * 1.1), n2 = dfbm(qs * .9 + dfbm(q * .6) * 1.1 + normalize(uSun.xz) * .12);
              float cv = smoothstep(.42, .82, n) * smoothstep(.02, .22, h);
              vec3 cl = mix(mix(uMid, uHor, .75), uHor * 1.12 + uHorSun * .16, clamp(.55 + (n - n2) * 3.0, 0.0, 1.0)) + uHorSun * pow(sd, 10.0) * .5;
              c = mix(c, cl, cv * .62);
            }
          #endif
          #ifdef DECK
            // pal.skyDeck: an overcast deck painted on the dome (a noise field on a plane overhead, seen in perspective), with
            // breaks where the clear sky shows through, shaded by a second sample toward the sun so the masses have form
            if (h > -0.02) {
              vec2 q = vD.xz / (max(h, 0.0) + 0.12) * uDeck.z, ds = normalize(uSun.xz) * 0.22;
              float n = dfbm(q), n2 = dfbm(q + ds);
              float cov = smoothstep(uDeck.x - 0.07, uDeck.x + 0.07, n + 0.1 * (1.0 - smoothstep(0.0, 0.3, h)));
              float th = smoothstep(uDeck.x, uDeck.x + 0.3, n), li = clamp(0.5 + (n2 - n) * 4.0, 0.0, 1.0);
              vec3 cl = mix(uDeckShade, uDeckLit, li * (1.0 - 0.6 * th * uDeck.w));
              cl += uHorSun * pow(sd, 8.0) * 0.4 * (1.0 - th);
              cl = mix(cl, uHor, 0.7 * (1.0 - smoothstep(0.0, 0.18, h))); // into the haze at the horizon
              c = mix(c, cl, cov * smoothstep(-0.02, 0.03, h));
            }
          #endif
          #ifdef ENVMAP
            c = mix(c, uGround, smoothstep(0.01, -0.06, h));
          #endif
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const deck = P.skyDeck ?? (Q.name === 'low' ? null : this.wx.deck);
    if (!deck && this.real && Q.name !== 'low' && !((P.night ?? 0) > .8)) mat.defines = { CIRRUS: 1 };
    if (deck) { const D = deck; // pal.skyDeck { cover, scale, lit, shade, dark }: none by default (the shader is unchanged)
      mat.defines = { DECK: 1 };
      Object.assign(mat.uniforms, { uDeck: { value: new THREE.Vector4(D.cover ?? .45, 0, D.scale ?? 1.4, D.dark ?? 1) }, uDeckLit: { value: col(D.lit ?? 0x9aa2ae) }, uDeckShade: { value: col(D.shade ?? 0x4a5262) } }); }
    const m = new THREE.Mesh(new THREE.SphereGeometry(50000, 32, 16), mat);
    m.frustumCulled = false; m.renderOrder = -10;
    this.skyMesh = m; this.scene.add(m);
  }

  // ---------- terrain ----------
  terrain() {
    const D = this.def, H = this.hgrid = new Float32Array(GN * GN);
    for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
      const x = -EXT + i * GS, z = -EXT + j * GS;
      let h = D.height(x, z);
      const e = Math.max(Math.abs(x), Math.abs(z));
      if (D.landRim) { const R = D.landRim === true ? 1300 : D.landRim; h = lerp(h, Math.max(h, R * .38 + ridged(x * .0005, z * .0005, 4) * R), smooth(EXT - 2600, EXT - 300, e)); } // inland: ringed by hills, not sea
      else h = lerp(h, Math.min(h, -60), smooth(EXT - 1800, EXT - 200, e));
      for (const P of this.pads) { // airbase: level ground at the pad height, blended into the terrain round it
        P.h ??= Math.max(25, D.height(P.x, P.z));
        const dx = Math.max(0, Math.abs(x - P.x) - P.hx), dz = Math.max(0, Math.abs(z - P.z) - P.hz);
        h = lerp(P.h, h, smooth(0, P.blend, Math.hypot(dx, dz)));
        if (P.app) { // approach corridor: no hill reaches above ~2.3 deg from the runway end for 7 km out
          const d = (z - P.z) * P.app - P.hz;
          if (d > -P.blend && d < 9000) {
            const lw = 1 - smooth(320, 900, Math.abs(x - P.x)); // ease the ground to the runway height over ~4 km
            h = lerp(h, lerp(P.h, h, smooth(200, 4500, d)), lw);
            h = Math.min(h, P.h + Math.max(0, d) * .04 + Math.max(0, Math.abs(x - P.x) - 320) * .35 + Math.max(0, d - 7000) * .3);
          }
        }
      }
      H[j * GN + i] = h;
    }
    const g = new THREE.PlaneGeometry(2 * EXT, 2 * EXT, GN - 1, GN - 1);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const i = Math.round((p.getX(k) + EXT) / GS), j = Math.round((p.getZ(k) + EXT) / GS);
      p.setY(k, H[j * GN + i]);
    }
    g.computeVertexNormals();
    const n = g.attributes.normal, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), z = p.getZ(k), h = p.getY(k), slope = 1 - n.getY(k);
      D.color(x, z, h, slope, c);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
      { const i = Math.round((x + EXT) / GS), j = Math.round((z + EXT) / GS), q = (j * GN + i) * 3; (this.gcol ??= new Float32Array(GN * GN * 3)); this.gcol[q] = c.r; this.gcol[q + 1] = c.g; this.gcol[q + 2] = c.b; }
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    { const ny = this.gny = new Float32Array(GN * GN); for (let k = 0; k < p.count; k++) ny[Math.round((p.getZ(k) + EXT) / GS) * GN + Math.round((p.getX(k) + EXT) / GS)] = n.getY(k); }
    this.mapPix = this.mapPixels(p, n, col);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, metalness: 0 });
    terrainDetail(mat, this.pal.strata ?? 1, this.pal.detail, this.wx.wet);
    this.terrainMat = mat;
    // stage def terrTex: true opts in to the baked ground texture (off on the 'low' preset; see TerrainTex)
    // (made on the first frame that wants it, so 'low' never allocates it and the build time is unchanged)
    this.terrainChunks(g, mat);
    // trees
    if (D.tree) {
      const r = rng(77), list = { cone: [], blob: [] };
      const max = D.treeCount ?? 6000;
      for (let t = 0; t < max * 6 && list.cone.length + list.blob.length < max; t++) {
        const x = (r() - .5) * 2 * (EXT - 2000), z = (r() - .5) * 2 * (EXT - 2000), h = this.height(x, z);
        const sl = this.slopeAt(x, z);
        const o = D.tree(x, z, h, sl, r);
        if (o) list[o.type].push([x, h, z, o.s, o.c]);
      }
      const r2 = rng(78);
      for (const type of ['cone', 'blob']) for (const [x, h, z, s, cc] of list[type]) {
        const tall = type === 'cone' ? s * 2.6 : s * 1.1;
        this.add(type === 'cone' ? (D.pineShape ?? 'pine') : 'broad', 'tree', x, h + tall / 2 - 2, z, s, tall, s, r2() * 6.28, cc, false);
      }
    }
  }
  // Realistic look: thousands more instanced trees (light shapes, same rules and colours as the stage's own) and loose
  // rocks. Own random stream and no colliders, so the stage itself, the AI and online matches are unchanged.
  dress() {
    const D = this.def, r = rng(4177), R = 2 * (EXT - 2000), gc = new THREE.Color();
    if (D.tree) for (let t = 0, n = 0, max = Math.min(16000, (D.treeCount ?? 6000) * Q.extra); t < max * 6 && n < max; t++) {
      const x = (r() - .5) * R, z = (r() - .5) * R, h = this.height(x, z), o = D.tree(x, z, h, this.slopeAt(x, z), r);
      if (!o || this.obstacle(x, z) > h + 1) continue; n++;
      const s = o.s * (.55 + r() * .4), tall = o.type === 'cone' ? s * 2.6 : s * 1.1;
      this.add(o.type === 'cone' ? 'pineL' : 'coneB', 'tree', x, h + tall / 2 - 2, z, s, tall, s, r() * 6.28, o.c, false);
    }
    for (let t = 0, n = 0, max = 5000 * Q.extra; t < max * 5 && n < max; t++) {
      const x = (r() - .5) * R, z = (r() - .5) * R, h = this.height(x, z), sl = this.slopeAt(x, z);
      if (h < 2 || sl < .12 || r() > .25 + sl || !this.groundColor(x, z, gc) || this.obstacle(x, z) > h + 1) continue; n++;
      const s = 1.2 + r() * r() * 7;
      this.add('stoneL', 'rock', x, h + s * .12, z, s * (.9 + r() * .7), s * (.5 + r() * .5), s, r() * 6.28, gc.multiplyScalar(.7 + r() * .35).getHex(), false);
    }
    for (const [k, far] of [['pineL|tree', 7000], ['coneB|tree', 7000], ['stoneL|rock', 2600]]) { const b = this.batches.get(k); if (b && !(k === 'pineL|tree' && D.pineShape === 'pineL')) b.far = far; }
  }
  // The heightfield is drawn as TC × TC chunks so the renderer can frustum-cull them. Each chunk has three
  // resolutions (every vertex, every 2nd, every 4th); the coarser ones are only used on Medium / Low for
  // distant chunks (update()). Every level carries a skirt (edge walls hanging down, both windings) that
  // hides the cracks where chunks of different resolution meet.
  terrainChunks(g, mat) {
    const TC = 8, CS = (GN - 1) / TC, P = g.attributes.position.array, Nn = g.attributes.normal.array, Cc = g.attributes.color.array;
    const skirt = 160;
    this.chunks = [];
    for (let cj = 0; cj < TC; cj++) for (let ci = 0; ci < TC; ci++) {
      const levels = [1, 2, 4].map(step => {
        const n = CS / step + 1, pos = [], nrm = [], col = [], idx = [];
        const put = (i, j, dy) => { const k = (cj * CS + j * step) * GN + ci * CS + i * step; pos.push(P[k * 3], P[k * 3 + 1] - dy, P[k * 3 + 2]); nrm.push(Nn[k * 3], Nn[k * 3 + 1], Nn[k * 3 + 2]); col.push(Cc[k * 3], Cc[k * 3 + 1], Cc[k * 3 + 2]); };
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) put(i, j, 0);
        for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx.push(a, c, b, b, c, d); }
        // skirt: walk the border, one dropped copy per border vertex, quads in both windings
        const ring = [];
        for (let i = 0; i < n; i++) ring.push([i, 0]);
        for (let j = 1; j < n; j++) ring.push([n - 1, j]);
        for (let i = n - 2; i >= 0; i--) ring.push([i, n - 1]);
        for (let j = n - 2; j > 0; j--) ring.push([0, j]);
        const s0 = pos.length / 3;
        for (const [i, j] of ring) put(i, j, skirt);
        for (let r = 0; r < ring.length; r++) {
          const r2 = (r + 1) % ring.length, a = ring[r][1] * n + ring[r][0], b = ring[r2][1] * n + ring[r2][0], c = s0 + r, d = s0 + r2;
          idx.push(a, c, b, b, c, d, a, b, c, b, d, c);
        }
        const cg = new THREE.BufferGeometry();
        cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        cg.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
        cg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        cg.setIndex(idx); cg.computeBoundingSphere();
        const m = new THREE.Mesh(cg, mat); m.visible = step === 1;
        this.scene.add(m);
        return m;
      });
      this.chunks.push({ levels, c: levels[0].geometry.boundingSphere.center.clone(), lvl: 0 });
    }
    g.dispose();
    this.terrainMesh = this.chunks[0].levels[0]; // (kept for callers that only want the material)
  }
  // Top-down map image (GN x GN RGBA, row j = world z, column i = world x): the terrain's own ground
  // colours, hill-shaded from the north-west, water tinted by depth, plus faint contour lines.
  mapPixels(p, n, col) {
    const px = new Uint8ClampedArray(GN * GN * 4), W = this.pal.water || {}, H = this.hgrid;
    const deep = new THREE.Color(W.deep ?? 0x0d4f7a), shal = new THREE.Color(W.shallow ?? 0x2bb3b0), c = new THREE.Color();
    const L = new THREE.Vector3(.55, .75, .4).normalize(), srgb = v => 255 * Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.2);
    for (let k = 0; k < p.count; k++) {
      const i = Math.round((p.getX(k) + EXT) / GS), j = Math.round((p.getZ(k) + EXT) / GS), h = H[j * GN + i];
      let sh = .55 + .75 * Math.max(0, n.getX(k) * L.x + n.getY(k) * L.y + n.getZ(k) * L.z);
      if (h < 0) { c.copy(shal).lerp(deep, Math.min(1, -h / 50)); sh = 1; }
      else c.setRGB(col[k * 3], col[k * 3 + 1], col[k * 3 + 2]);
      // contour every 100 m
      const hn = [H[j * GN + Math.min(GN - 1, i + 1)], H[Math.min(GN - 1, j + 1) * GN + i]];
      if (h > 0 && hn.some(v => Math.floor(v / 100) !== Math.floor(h / 100))) sh *= .82;
      const o = (j * GN + i) * 4;
      px[o] = srgb(c.r * sh); px[o + 1] = srgb(c.g * sh); px[o + 2] = srgb(c.b * sh); px[o + 3] = 255;
    }
    return { px, n: GN, gs: GS, ext: EXT };
  }
  height(x, z) {
    const fx = (x + EXT) / GS, fz = (z + EXT) / GS;
    if (fx < 0 || fz < 0 || fx >= GN - 1 || fz >= GN - 1) return -60;
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, H = this.hgrid;
    const a = H[j * GN + i], b = H[j * GN + i + 1], c = H[(j + 1) * GN + i], d = H[(j + 1) * GN + i + 1];
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }
  // the ground's paint at (x, z): the nearest heightfield vertex colour (for the grass)
  groundColor(x, z, out) {
    if (this.ttex && this.ttOn) { const c = this.ttex.colorAt(x, z, out); if (c) return c; }
    if (!this.gcol) return null;
    const i = Math.round((x + EXT) / GS), j = Math.round((z + EXT) / GS);
    if (i < 0 || j < 0 || i >= GN || j >= GN) return null;
    const q = (j * GN + i) * 3; return out.setRGB(this.gcol[q], this.gcol[q + 1], this.gcol[q + 2]);
  }
  slopeAt(x, z) {
    const e = 60, dx = this.height(x + e, z) - this.height(x - e, z), dz = this.height(x, z + e) - this.height(x, z - e);
    return Math.hypot(dx, dz) / (2 * e);
  }

  // ---------- instanced scenery ----------
  // shape at centre (x,y,z) with size (sx,sy,sz), turned rotY around the vertical axis.
  onPad(x, z, m = 0) { return this.pads.some(P => Math.abs(x - P.x) < P.hx + m && Math.abs(z - P.z) < P.hz + m) || this.inApproach(x, z, m); }
  inApproach(x, z, m = 0) { return this.pads.some(P => { if (!P.app) return false; const d = (z - P.z) * P.app - P.hz; return d > -m && d < 7000 && Math.abs(x - P.x) < 320 + m; }); }
  add(shape, mat, x, y, z, sx, sy, sz, rotY = 0, color = 0xffffff, collide = true) {
    if (this.pads.length && this.onPad(x, z, Math.max(sx, sz) / 2 + 30)) return; // keep scenery off the airbases
    if (mat === 'tree' && (shape === 'pineL' || shape === 'pine' || shape === 'broad')) this.treePts.push(x, z, sx); // (canopy layer, TerrainTex)
    const key = shape + '|' + mat;
    let b = this.batches.get(key);
    if (!b) this.batches.set(key, b = { shape, mat, items: [] });
    b.items.push([x, y, z, sx, sy, sz, rotY, color]);
    if (collide) {
      const type = shape === 'pyr' ? 'pyr' : shape === 'cone' ? 'cone' : shape === 'sphere' || shape === 'blob' ? 'sphere' : shape.startsWith('cyl') ? 'cyl' : 'box';
      this.collider({ type, x, y, z, hx: sx / 2, hy: sy / 2, hz: sz / 2, rot: rotY });
    }
  }
  // free-form geometry (already in world space)
  geo(g, mat, color = 0xffffff) {
    const key = 'geo|' + mat + '|' + color;
    let b = this.batches.get(key);
    if (!b) this.batches.set(key, b = { geo: [], mat, color });
    b.geo.push(g.index ? g.toNonIndexed() : g);
  }
  flush() {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), Y = new THREE.Vector3(0, 1, 0);
    for (const b of this.batches.values()) {
      if (b.geo) {
        const hasCol = b.geo.every(x => x.attributes.color);
        const g = mergeGeometries(b.geo.map(x => { for (const k of Object.keys(x.attributes)) if (k !== 'position' && k !== 'normal' && !(hasCol && k === 'color')) x.deleteAttribute(k); return x; }), false);
        if (!g) continue;
        if (!g.attributes.normal) g.computeVertexNormals();
        const mat = this.mats[b.mat].clone();
        if (b.mat === 'building' || b.mat === 'glass') windowShader(mat, this.pal.night || 0, this.pal, b.mat === 'glass');
        if (hasCol) mat.vertexColors = true; else mat.color.set(b.color);
        this.scene.add(new THREE.Mesh(g, mat));
        continue;
      }
      const geo = SHAPES[b.shape]();
      const im = new THREE.InstancedMesh(geo, this.mats[b.mat], b.items.length);
      if (b.items.length > 64) b.items = this.cells(im, b.items);
      im.userData.far = b.far ?? Infinity;
      b.items.forEach((it, i) => {
        q.setFromAxisAngle(Y, it[6]);
        m4.compose(v.set(it[0], it[1], it[2]), q, s.set(it[3], it[4], it[5]));
        im.setMatrixAt(i, m4);
        im.setColorAt(i, c.set(it[7]));
      });
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      this.scene.add(im);
      if (im.userData.cells) {
        // keep the full sorted instance data; update() copies the visible cells to the front each change
        im.userData.allM = im.instanceMatrix.array.slice(); im.userData.allC = im.instanceColor?.array.slice();
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceColor?.setUsage(THREE.DynamicDrawUsage);
        im.frustumCulled = false; this.culled.push(im);
      }
    }
    this.batches.clear();
  }
  // Large instanced batches (trees, houses, rocks...) are sorted into CELL-metre cells so update() can draw
  // only the cells in view and, per preset, drop props beyond Q.cull × their size (sub-pixel at that range).
  cells(im, items) {
    const CELL = 1500, map = new Map();
    for (const it of items) { const k = Math.floor(it[0] / CELL) * 1000 + Math.floor(it[2] / CELL); (map.get(k) ?? map.set(k, []).get(k)).push(it); }
    const out = [], cells = [];
    for (const list of map.values()) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity, sz = 0;
      for (const it of list) {
        const r = Math.max(it[3], it[4], it[5]) * .75;
        x0 = Math.min(x0, it[0] - r); x1 = Math.max(x1, it[0] + r); y0 = Math.min(y0, it[1] - r); y1 = Math.max(y1, it[1] + r); z0 = Math.min(z0, it[2] - r); z1 = Math.max(z1, it[2] + r);
        sz = Math.max(sz, it[3], it[4], it[5]);
      }
      const c = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      cells.push({ s: new THREE.Sphere(c, Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2), size: sz, start: out.length, n: list.length });
      out.push(...list);
    }
    im.userData.cells = cells; im.userData.sig = -1;
    return out;
  }
  cull(cam) {
    cam.updateMatrixWorld();
    const F = this._fr ??= new THREE.Frustum(), M = this._pm ??= new THREE.Matrix4(), S = this._sp ??= new THREE.Sphere(), cp = cam.position;
    F.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const im of this.culled) {
      const U = im.userData; let sig = 0, n = 0;
      const vis = U.vis ??= [];
      vis.length = 0;
      for (let i = 0; i < U.cells.length; i++) {
        const c = U.cells[i];
        S.center.copy(c.s.center); S.radius = c.s.radius + 150; // margin: fewer re-uploads while turning
        if (!F.intersectsSphere(S) || cp.distanceTo(c.s.center) - c.s.radius > Math.min(U.far, Q.cull * c.size)) continue;
        vis.push(c); sig = (Math.imul(sig, 31) + i + 1) | 0;
      }
      sig = (Math.imul(sig, 31) + vis.length) | 0;
      if (sig === U.sig) continue;
      U.sig = sig;
      const A = im.instanceMatrix.array, C = im.instanceColor?.array;
      for (const c of vis) {
        A.set(U.allM.subarray(c.start * 16, (c.start + c.n) * 16), n * 16);
        if (C) C.set(U.allC.subarray(c.start * 3, (c.start + c.n) * 3), n * 3);
        n += c.n;
      }
      im.count = n;
      im.instanceMatrix.clearUpdateRanges(); im.instanceMatrix.addUpdateRange(0, n * 16); im.instanceMatrix.needsUpdate = true;
      if (C) { im.instanceColor.clearUpdateRanges(); im.instanceColor.addUpdateRange(0, n * 3); im.instanceColor.needsUpdate = true; }
    }
    // terrain: on Medium / Low, distant chunks use a coarser mesh
    for (const ch of this.chunks) {
      const d = cp.distanceTo(ch.c), want = !Q.terrainLod ? 0 : d < 6500 ? 0 : d < 12000 ? 1 : 2;
      if (want !== ch.lvl) { ch.levels[ch.lvl].visible = false; ch.levels[want].visible = true; ch.lvl = want; }
    }
  }

  // ---------- colliders ----------
  collider(c) {
    const r = Math.max(c.hx, c.hz) * (c.rot ? 1.42 : 1) + 2;
    c.top = c.y + c.hy;
    c.x0 = c.x - r; c.x1 = c.x + r; c.z0 = c.z - r; c.z1 = c.z + r;
    this.colliders.push(c);
    const C = 400;
    for (let gx = Math.floor(c.x0 / C); gx <= Math.floor(c.x1 / C); gx++) for (let gz = Math.floor(c.z0 / C); gz <= Math.floor(c.z1 / C); gz++) {
      const k = gx * 100003 + gz; let l = this.grid.get(k); if (!l) this.grid.set(k, l = []); l.push(c);
    }
  }
  inside(c, x, y, z) {
    if (c.type === 'sphere') { const dx = x - c.x, dy = y - c.y, dz = z - c.z; return dx * dx + dy * dy + dz * dz < c.hx * c.hx; }
    let dx = x - c.x, dz = z - c.z;
    const dy = y - c.y;
    if (dy < -c.hy || dy > c.hy) return false;
    if (c.rot) { const cs = Math.cos(c.rot), sn = Math.sin(c.rot); const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs; dx = lx; dz = lz; }
    if (c.type === 'box') return Math.abs(dx) < c.hx && Math.abs(dz) < c.hz;
    if (c.type === 'cyl') return (dx * dx) / (c.hx * c.hx) + (dz * dz) / (c.hz * c.hz) < 1;
    const f = 1 - (dy + c.hy) / (2 * c.hy); // 1 at base, 0 at tip
    if (c.type === 'cone') return (dx * dx + dz * dz) < (c.hx * f) * (c.hx * f);
    if (c.type === 'pyr') return Math.abs(dx) < c.hx * f && Math.abs(dz) < c.hz * f;
    if (c.type === 'ring') { const q = Math.sqrt((dx / c.hx) ** 2 + (dz / c.hz) ** 2); return q < 1 && q > c.inner; }
    return false;
  }
  // Would a point be inside a building, monument or moving obstacle?
  collide(p) {
    const l = this.grid.get(Math.floor(p.x / 400) * 100003 + Math.floor(p.z / 400));
    if (l) for (const c of l) if (p.y < c.top + 1 && this.inside(c, p.x, p.y, p.z)) return true;
    for (const c of this.dyn) if (this.inside(c, p.x, p.y, p.z)) return true;
    return false;
  }
  // Highest solid surface at (x,z): terrain or any obstacle footprint. Used by the AI to avoid crashing.
  obstacle(x, z) {
    let h = this.height(x, z);
    const l = this.grid.get(Math.floor(x / 400) * 100003 + Math.floor(z / 400));
    if (l) for (const c of l) if (c.top > h && x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) h = c.top;
    for (const c of this.dyn) if (Math.abs(x - c.x) < c.hx + 60 && Math.abs(z - c.z) < c.hx + 60) h = Math.max(h, c.y + c.hx);
    return h;
  }
  // moving obstacle: returns the collider object to update each frame
  moving(r) { const c = { type: 'sphere', x: 0, y: -9999, z: 0, hx: r }; this.dyn.push(c); return c; }
  animate(fn) { this.anims.push(fn); }

  // ---------- water ----------
  ocean() {
    const P = this.pal, W = P.water;
    const N = 512, data = new Uint8Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const h = this.height(-EXT + (i + .5) / N * 2 * EXT, -EXT + (j + .5) / N * 2 * EXT);
      data[j * N + i] = Math.max(0, Math.min(255, Math.round((h + 80) / 100 * 255)));
    }
    const tex = new THREE.DataTexture(data, N, N, THREE.RedFormat, THREE.UnsignedByteType);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
    const col = h => new THREE.Color(h);
    const mat = new THREE.ShaderMaterial({
      fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uT: { value: 0 }, uSun: { value: SUN_DIR }, uCam: { value: new THREE.Vector3() }, uDepth: { value: null }, uExt: { value: EXT },
        uFoamK: { value: W.foam ?? 1 }, uFZ: { value: Array.from({ length: 8 }, (_, i) => new THREE.Vector3(...(W.foamZones?.[i] ?? [0, 0, 0]))) },
        uDeep: { value: col(W.deep) }, uShallow: { value: col(W.shallow) }, uSky: { value: col(W.sky) }, uSunCol: { value: col(P.sunCol) },
        uReal: { value: this.real ? 1 : 0 }, uZen: { value: col(P.zen) }, uMid: { value: col(P.mid) }, uHor: { value: col(P.hor) }, uHorSun: { value: col(P.horSun) },
      }]),
      vertexShader: `varying vec3 vW;
        #include <fog_pars_vertex>
        void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: `uniform float uT, uExt, uFoamK; uniform vec3 uSun, uCam, uDeep, uShallow, uSky, uSunCol; uniform vec3 uFZ[8]; uniform float uReal; uniform vec3 uZen, uMid, uHor, uHorSun; uniform sampler2D uDepth; varying vec3 vW;
        #include <fog_pars_fragment>
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
        float waves(vec2 p){ float a=0.; a += n2(p*0.004 + vec2(uT*0.02,uT*0.01)); a += n2(p*0.013 - vec2(uT*0.05,0.))*0.5; a += n2(p*0.05 + vec2(0.,uT*0.12))*0.25; a += n2(p*0.17 + vec2(uT*0.3,uT*0.2))*0.12; return a; }
        void main(){
          vec2 p = vW.xz; float e = 2.0;
          float hc = waves(p); vec3 n = normalize(vec3(waves(p - vec2(e,0.)) - hc, 0.45, waves(p - vec2(0.,e)) - hc));
          float dc = distance(uCam, vW);
          if (uReal > 0.5) { // chop near the camera, calmer (no sparkle) far away
            float nk = 1.0 - smoothstep(60.0, 420.0, dc); vec2 q = p * 0.75 + vec2(uT * 1.1, -uT * 0.7);
            float a0 = n2(q) + n2(q * 2.3 + uT) * 0.5; n.xz += nk * 0.16 * vec2(a0 - n2(q + vec2(0.35, 0.0)) - n2((q + vec2(0.35, 0.0)) * 2.3 + uT) * 0.5, a0 - n2(q + vec2(0.0, 0.35)) - n2((q + vec2(0.0, 0.35)) * 2.3 + uT) * 0.5);
            n = normalize(mix(n, vec3(0.0, 1.0, 0.0), 0.25 + 0.6 * smoothstep(300.0, 6000.0, dc)));
          }
          vec3 v = normalize(uCam - vW);
          float fr = mix(0.03 + 0.6 * pow(1.0 - max(dot(n, v), 0.0), 5.0), 0.02 + 0.85 * pow(1.0 - max(dot(n, v), 0.0), 5.0), uReal);
          vec2 uv = (p + uExt) / (2.0 * uExt);
          float ground = (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) ? texture2D(uDepth, uv).r * 100.0 - 80.0 : -80.0;
          float depth = max(-ground, 0.0);
          float sh = 1.0 - smoothstep(2.0, 45.0, depth);
          vec3 c = mix(uDeep, uShallow, sh);
          vec3 r = reflect(-v, n);
          vec3 sky = uSky;
          if (uReal > 0.5) { // mirror the sky itself: horizon haze low down, zenith on the wave faces, the warm side toward the sun
            float rh = max(r.y, 0.0), rs = max(dot(normalize(r.xz + 1e-5), normalize(uSun.xz)), 0.0);
            sky = mix(mix(mix(uHor, uHorSun, pow(rs, 3.0) * (1.0 - smoothstep(0.0, 0.35, rh))), uMid, smoothstep(0.0, 0.28, rh)), uZen, smoothstep(0.28, 0.95, rh));
            c *= 0.8;
          }
          c = mix(c, sky, fr);
          c += uSunCol * pow(max(dot(r, uSun), 0.), mix(240., 420., uReal)) * mix(2.0, 5.0, uReal);
          float foam = (1.0 - smoothstep(0.0, 4.0, depth)) * (0.55 + 0.45 * sin(depth * 2.5 - uT * 2.0 + n2(p * 0.05) * 6.0));
          float fk = uFoamK; // per-stage foam amount (pal.water.foam), full white water inside foamZones [x, z, r]
          for (int i = 0; i < 8; i++) if (uFZ[i].z > 0.0) fk = max(fk, 1.0 - smoothstep(uFZ[i].z * .6, uFZ[i].z, length(p - uFZ[i].xy)));
          c = mix(c, vec3(0.95, 0.98, 1.0), clamp(foam, 0.0, 1.0) * 0.6 * fk);
          gl_FragColor = vec4(c, 1.0);
          #include <fog_fragment>
        }`,
    });
    mat.uniforms.uDepth.value = tex;
    const sz = this.def.landRim ? 2 * EXT : 120000; // inland stages: water only inside the map (rivers and lakes)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz, 1, 1), mat);
    m.rotation.x = -Math.PI / 2;
    this.oceanMat = mat; this.scene.add(m);
  }

  // ---------- clouds: world-upright billboards, kept high and sparse so the fight stays readable ----------
  clouds() {
    const P = this.pal, CL = P.cloud;
    const tex = cloudTexture(CL.edgeFade);
    const r = rng(5);
    const list = [];
    const at = CL.at ?? []; // CL.at: extra clusters placed at [x, z] (after the random ones, so the random draw is unchanged)
    for (let c = 0; c < CL.n + at.length; c++) {
      const cx = c < CL.n ? (r() - .5) * 32000 : at[c - CL.n][0] + (r() - .5) * 600, cz = c < CL.n ? (r() - .5) * 28000 : at[c - CL.n][1] + (r() - .5) * 600, cy = CL.alt + r() * (CL.spread ?? 1400);
      const puffs = c < CL.n ? 5 + Math.floor(r() * 7) : Math.max(2, Math.round((5 + Math.floor(r() * 7)) * (CL.atK ?? 1))), size = 450 + r() * 550, fl = CL.flat ?? 1; // CL.spread: altitude range; CL.flat: puff height factor (sheets of stratus below 1)
      for (let i = 0; i < puffs; i++) {
        const sc = size * (0.8 + r() * .9);
        list.push([cx + (r() - .5) * size * 2.2 / Math.sqrt(fl), cy + (r() - .3) * size * .5 * fl, cz + (r() - .5) * size * 1.6 / Math.sqrt(fl), sc * 1.4 / Math.sqrt(fl), sc * fl, .9 + r() * .1]);
      }
    }
    if (CL.mist) for (let i = 0; i < CL.mist; i++) { const sc = 800 + r() * 900; list.push([(r() - .5) * 30000, 120 + r() * 160, (r() - .5) * 28000, sc * 2.8, sc * .35, .9]); }
    if (CL.clear) for (let i = list.length - 1; i >= 0; i--) if (CL.clear.some(([x, z, rr]) => Math.hypot(list[i][0] - x, list[i][2] - z) < rr)) list.splice(i, 1); // CL.clear: [x, z, r] kept free of puffs (none by default)
    if (!list.length) return;
    const g = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1);
    g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
    const ip = new Float32Array(list.length * 3), is = new Float32Array(list.length * 2), ish = new Float32Array(list.length);
    list.forEach((c, i) => { ip.set(c.slice(0, 3), i * 3); is.set([c[3], c[4]], i * 2); ish[i] = c[5]; });
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(ip, 3));
    g.setAttribute('iScale', new THREE.InstancedBufferAttribute(is, 2));
    g.setAttribute('iShade', new THREE.InstancedBufferAttribute(ish, 1));
    // CL.under: clouds lit from below (fires): undersides go from CL.lit to CL.under near the CL.glow points [x, z, r], tops CL.shade
    const iw = new Float32Array(list.length);
    if (CL.under) list.forEach((c, i) => { let w = 0; for (const [gx, gz, gr, gk = 1] of CL.glow ?? []) w = Math.max(w, gk * (1 - smooth(gr * .35, gr, Math.hypot(c[0] - gx, c[2] - gz)))); iw[i] = w; });
    g.setAttribute('iWarm', new THREE.InstancedBufferAttribute(iw, 1));
    g.instanceCount = g.userData.n = list.length;
    const mat = new THREE.ShaderMaterial({
      fog: true, transparent: true, depthWrite: false,
      uniforms: { ...THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uMap: { value: tex }, uLit: { value: new THREE.Color(CL.lit) }, uShade: { value: new THREE.Color(CL.shade) }, uUnder: { value: new THREE.Color(CL.under ?? 0) }, uCel: { value: CL.toon ?? 1 } }]), uToon: toonOn },
      vertexShader: `attribute vec3 iPos; attribute vec2 iScale; attribute float iShade; attribute float iWarm; varying vec2 vUv; varying float vShade; varying float vNear; varying float vFar; varying float vWarm;
        #include <fog_pars_vertex>
        void main(){
          vUv = uv; vShade = iShade; vWarm = iWarm;
          vec3 toCam = cameraPosition - iPos; float d = length(toCam); toCam /= d;
          vec3 right = normalize(cross(vec3(0.0,1.0,0.0), toCam) + vec3(1e-4,0.0,0.0));
          vec3 up = normalize(cross(toCam, right));
          vec3 wp = iPos + right * position.x * iScale.x + up * position.y * iScale.y;
          vNear = smoothstep(iScale.y * 0.3, iScale.y * 1.4, d);
          vFar = smoothstep(iScale.y * 3.0, iScale.y * 7.0, d);
          vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D uMap; uniform vec3 uLit, uShade, uUnder; uniform float uToon, uCel; varying vec2 vUv; varying float vShade; varying float vNear; varying float vFar; varying float vWarm;
        float ch(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float cn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ch(i), ch(i + vec2(1, 0)), f.x), mix(ch(i + vec2(0, 1)), ch(i + vec2(1, 1)), f.x), f.y); }
        #include <fog_pars_fragment>
        void main(){ vec4 t = texture2D(uMap, vUv);
          vec3 L0 = uShade, L1 = uLit;
          vec3 c = mix(L0, L1, smoothstep(0.55, 1.0, t.r)) * vShade;
          float a = t.a * 0.85;
          if (uToon > 0.5 && vFar > 0.0) {
            // cel cloud (eases back to soft when the camera is inside or right next to a puff)
            // three flat tones, a cool violet shade, a darker wash at the edge and a harder silhouette
            vec3 c0 = c; float a0 = a;
            float band = t.r < 0.6 ? 0.0 : (t.r < 0.8 ? 0.55 : 1.0);
            c = mix(L0 * vec3(0.9, 0.9, 1.06), L1, band) * vShade;
            float rim = smoothstep(0.1, 0.2, t.a) - smoothstep(0.22, 0.4, t.a);
            c = mix(c, uShade * vec3(0.7, 0.7, 0.84), rim * 0.55);
            a = smoothstep(0.08, 0.28, t.a) * 0.92;
            c = mix(c0, c, vFar * uCel); a = mix(a0, a, vFar * uCel); // CL.toon: share of the cel look (default 1)
          }
          if (uToon < 0.5) { // realistic look: ragged, eroded edges and lumpy shading in place of smooth discs
            vec2 q = vUv * 5.0 + vShade * 97.0; float nz = cn(q) * 0.5 + cn(q * 2.2 + 5.0) * 0.3 + cn(q * 4.7) * 0.2;
            a = smoothstep(0.34, 0.95, t.a + (nz - 0.5) * 0.95) * 0.8; c *= mix(0.84, 1.1, nz);
          }
          #ifdef UNDER
            // lit from below (fires): the lower part of each puff takes the under colour near the glow points, a grey-blue elsewhere
            // driven by the puff's own thinness (t.r) and faded over its lower third: no horizontal cut, no flat band
            float ub = (1.0 - smoothstep(0.45, 0.95, t.r)) * (1.0 - smoothstep(0.25, 0.7, vUv.y)) * smoothstep(0.12, 0.45, t.a); // not on the thin outer fringe
            c = mix(c, mix(uLit * 1.1, uUnder, vWarm) * vShade, ub * (0.12 + 0.23 * vWarm));
          #endif
          gl_FragColor = vec4(c, a * vNear);
          #include <fog_fragment>
        }`,
    });
    if (CL.under) mat.defines = { UNDER: 1 };
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false;
    this.scene.add(m); this.cloudGroup = m;
  }

  // ---------- waterfalls: foam ribbons that scroll along a stream/cliff profile (all falls in one draw call) ----------
  // falls: [{ pts: [[x,y,z], ...] ordered downstream, w: width, side: [sx, sz] unit vector across the ribbon }]
  // opts: { water, foam } colours. Flow runs slowly on flat stretches and fast where the profile drops.
  waterfalls(falls, o = {}) {
    const pos = [], att = [], idx = [];
    let vb = 0;
    for (const f of falls) {
      const P = f.pts, n = P.length;
      if (n < 2) continue;
      let tt = 0;
      for (let i = 0; i < n; i++) {
        const p = P[i], a = P[Math.max(i - 1, 0)], b = P[Math.min(i + 1, n - 1)];
        const steep = Math.min(1, Math.abs(b[1] - a[1]) / (Math.hypot(b[0] - a[0], b[2] - a[2]) + 1) / 1.2);
        if (i) { const q = P[i - 1]; tt += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / (5 + steep * 30); }
        const hw = f.w / 2 * (1 + steep * .35 + (i / (n - 1)) * .25);
        for (const s of [-1, 1]) { pos.push(p[0] + f.side[0] * hw * s, p[1], p[2] + f.side[1] * hw * s); att.push(s * .5 + .5, tt, steep, i / (n - 1)); }
        if (i) idx.push(vb - 2, vb, vb - 1, vb - 1, vb, vb + 1);
        vb += 2;
      }
    }
    if (!vb) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aF', new THREE.Float32BufferAttribute(att, 4));
    g.setIndex(idx); g.computeBoundingSphere();
    const mat = new THREE.ShaderMaterial({
      fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uT: { value: 0 }, uWater: { value: new THREE.Color(o.water ?? 0x6f93a8) }, uFoam: { value: new THREE.Color(o.foam ?? 0xeef4f8) } }]),
      vertexShader: `attribute vec4 aF; varying vec4 vF;
        #include <fog_pars_vertex>
        void main(){ vF = aF; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: `uniform float uT; uniform vec3 uWater, uFoam; varying vec4 vF;
        #include <fog_pars_fragment>
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
        void main(){
          float u = vF.x, y = (vF.y - uT) * 2.2, st = vF.z;
          float s = n2(vec2(u * 7.0, y)) * 0.6 + n2(vec2(u * 19.0 + 3.0, y * 2.7)) * 0.4;
          float edge = smoothstep(0.0, 0.2, u) * smoothstep(1.0, 0.8, u);
          float foam = smoothstep(0.3, 0.75, s);
          vec3 c = mix(uWater, uFoam, mix(foam * 0.45, 0.45 + foam * 0.55, st));
          c = mix(c, uFoam, smoothstep(0.88, 1.0, vF.w) * 0.7);
          float a = edge * mix(0.8, 0.55 + 0.45 * s, st) * smoothstep(0.0, 0.05, vF.w) * (1.0 - smoothstep(0.97, 1.0, vF.w) * 0.7);
          gl_FragColor = vec4(c, a);
          #include <fog_fragment>
        }`,
    });
    const m = new THREE.Mesh(g, mat);
    this.scene.add(m);
    this.anims.push((dt, t) => { mat.uniforms.uT.value = t; });
    return m;
  }

  // ---------- low mist / spray: soft camera-facing puffs that drift and breathe (one draw call per call) ----------
  // list: [[x, y, z, width, height, alpha], ...]; opts: { lit, shade, pulse (0..1 size breathing), rate, drift, flat }
  // flat: true lays the puffs horizontally (width × height on the ground plane) as fog sheets seen from above
  mist(list, o = {}) {
    if (!list.length) return null;
    const tex = this._mistTex ??= mistTexture();
    const g = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1);
    g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
    const ip = new Float32Array(list.length * 3), is = new Float32Array(list.length * 2), ia = new Float32Array(list.length);
    list.forEach((c, i) => { ip.set([c[0], c[1], c[2]], i * 3); is.set([c[3], c[4]], i * 2); ia[i] = c[5] ?? .8; });
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(ip, 3));
    g.setAttribute('iScale', new THREE.InstancedBufferAttribute(is, 2));
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(ia, 1));
    g.instanceCount = list.length;
    const mat = new THREE.ShaderMaterial({
      fog: true, transparent: true, depthWrite: false,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uMap: { value: tex }, uT: { value: 0 }, uLit: { value: new THREE.Color(o.lit ?? 0xe8eef4) }, uShade: { value: new THREE.Color(o.shade ?? 0xaab6c4) },
        uPulse: { value: o.pulse ?? .06 }, uRate: { value: o.rate ?? .25 }, uDrift: { value: o.drift ?? .08 }, uNearD: { value: o.near ?? 0 },
      }]),
      vertexShader: `attribute vec3 iPos; attribute vec2 iScale; attribute float iA; uniform float uT, uPulse, uRate, uDrift, uNearD; varying vec2 vUv; varying float vA;
        #include <fog_pars_vertex>
        void main(){
          vUv = uv;
          float ph = fract(sin(dot(iPos.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;
          float k = sin(uT * uRate + ph);
          vec2 sc = iScale * (1.0 + uPulse * k);
          vec3 c = iPos + vec3(sin(uT * 0.031 + ph), 0.0, cos(uT * 0.027 + ph)) * iScale.x * uDrift;
          vec3 toCam = cameraPosition - c; float d = length(toCam); toCam /= d;
          vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam) + vec3(1e-4, 0.0, 0.0));
          vec3 up = normalize(cross(toCam, right));
          #ifdef FLAT
            float ca = cos(ph), sa = sin(ph);
            vec3 wp = c + vec3(position.x * sc.x * ca - position.y * sc.y * sa, 0.0, position.x * sc.x * sa + position.y * sc.y * ca);
            vA = iA * (1.0 - uPulse * 0.8 * (k * 0.5 + 0.5)) * smoothstep(0.02, 0.3, abs(toCam.y)) * smoothstep(40.0, 400.0, d);
          #else
            vec3 wp = c + right * position.x * sc.x + up * position.y * sc.y;
            vA = iA * (1.0 - uPulse * 0.8 * (k * 0.5 + 0.5)) * smoothstep(sc.y * 0.25, sc.y * 1.3, d);
          #endif
          #ifdef NEARF
            vA *= smoothstep(uNearD * 0.3, uNearD, d); // opts.near: fades out within this distance of the camera
          #endif
          vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D uMap; uniform vec3 uLit, uShade; varying vec2 vUv; varying float vA;
        #include <fog_pars_fragment>
        void main(){ vec4 t = texture2D(uMap, vUv); vec3 c = mix(uShade, uLit, smoothstep(0.5, 1.0, t.r));
          gl_FragColor = vec4(c, t.a * vA);
          #include <fog_fragment>
        }`,
    });
    if (o.flat) { mat.defines = { FLAT: 1 }; mat.side = THREE.DoubleSide; }
    if (o.near) mat.defines = { ...(mat.defines || {}), NEARF: 1 };
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false;
    this.scene.add(m);
    this.anims.push((dt, t) => { mat.uniforms.uT.value = t; });
    return m;
  }

  // ---------- sector beacons: light pillars coloured by who holds the sector ----------
  beacons() {
    this.beaconMats = SECTORS.map(s => {
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uCol: { value: new THREE.Color(0xffffff) }, uT: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: 'uniform vec3 uCol; uniform float uT; varying vec2 vUv; void main(){ float a = vUv.y * 0.5 * (0.75 + 0.25 * sin(uT * 2.0 + vUv.y * 20.0)); gl_FragColor = vec4(uCol * a, a); }',
      });
      const y0 = Math.max(0, this.height(s.x, s.z));
      const pil = new THREE.Mesh(new THREE.CylinderGeometry(26, 40, 3200, 16, 1, true), mat);
      pil.position.set(s.x, y0 + 1600, s.z);
      // capture-zone ring
      const rmat = mat.clone(); rmat.uniforms = mat.uniforms;
      rmat.fragmentShader = 'uniform vec3 uCol; uniform float uT; varying vec2 vUv; void main(){ gl_FragColor = vec4(uCol * 0.35, 0.35); }';
      const ring = new THREE.Mesh(new THREE.RingGeometry(2740, 2800, 128).rotateX(-Math.PI / 2), rmat);
      ring.position.set(s.x, y0 + 12, s.z);
      this.scene.add(pil, ring);
      (this.beaconObjs ??= []).push([pil, ring]);
      return mat;
    });
  }
  // move a beacon (pillar + ring) to a new ground point, e.g. for mode objectives on the centre line
  placeBeacon(i, x, z) {
    const o = this.beaconObjs?.[i]; if (!o) return;
    const y0 = Math.max(0, this.height(x, z));
    o[0].position.set(x, y0 + 1600, z); o[1].position.set(x, y0 + 12, z);
  }
  setSectorOwn(own, show) {
    if (!this.beaconMats) return;
    if (show) this.beaconObjs?.forEach((o, i) => { const v = !!show(i); o[0].visible = o[1].visible = v; });
    const blue = new THREE.Color(0x4fd2ff), red = new THREE.Color(0xff5a5a), white = new THREE.Color(0xd8e2ea);
    own.forEach((o, i) => { const u = this.beaconMats[i].uniforms; u.uCol.value.copy(white).lerp(o >= 0 ? blue : red, Math.min(1, Math.abs(o))); u.uT.value = this.t; });
  }

  update(dt, cam) {
    this.t += dt;
    if (this.def.terrTex) {
      const on = this.ttOn = TT_URL ?? !!Q.terrTex, U = this.terrainMat.userData.tt;
      if (on && !this.ttex) this.ttex = new TerrainTex(this);
      U.uTTOn.value = on ? 1 : 0; U.uTT.value = on ? this.ttex.tex : null;
      if (on) this.ttex.step(cam, dt === 0); // (paused, e.g. the briefing before the fight: bake faster)
    }
    this.oceanMat.uniforms.uT.value += dt;
    this.oceanMat.uniforms.uCam.value.copy(cam.position);
    this.skyMesh.position.copy(cam.position);
    for (const f of this.anims) f(dt, this.t, cam);
    this.cull(cam); this.rain?.update(dt, cam, this.pal.cloud.alt);
    if (this.gcol && Q.name !== 'low') { (this.grass ??= new GrassField(this, this.scene)).update(cam); if (this.real && Q.extra) (this.scrub ??= new ScrubField(this, this.scene)).update(cam); }
    if (this.cloudGroup) { const g = this.cloudGroup.geometry; g.instanceCount = Q.name === 'low' ? Math.ceil(g.userData.n * .6) : g.userData.n; }
  }
}

// soft round puff with fully transparent edges (no flat cloud base), for mist and spray
function mistTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = rng(23);
  for (let i = 0; i < 14; i++) {
    const x = 64 + (r() - .5) * 44, y = 64 + (r() - .5) * 26, rr = 18 + r() * 22;
    const gr = g.createRadialGradient(x, y, 0, x, y, rr);
    gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(.5, 'rgba(240,240,240,.3)'); gr.addColorStop(1, 'rgba(230,230,230,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function cloudTexture(edgeFade = 0) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const r = rng(11);
  for (let i = 0; i < 26; i++) {
    const x = 128 + (r() - .5) * 120, y = 140 + (r() - .5) * 60, rr = 30 + r() * 60;
    const gr = g.createRadialGradient(x, y - rr * .3, 0, x, y, rr);
    gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(.6, 'rgba(235,235,235,.55)'); gr.addColorStop(1, 'rgba(220,220,220,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill();
  }
  const sh = g.createLinearGradient(0, 110, 0, 220); sh.addColorStop(0, 'rgba(110,110,110,0)'); sh.addColorStop(1, 'rgba(110,110,110,.6)');
  g.globalCompositeOperation = 'source-atop'; g.fillStyle = sh; g.fillRect(0, 0, 256, 256);
  if (edgeFade) { // pal.cloud.edgeFade: a soft border mask, so puffs clipped at the texture border leave no straight seam
    g.globalCompositeOperation = 'destination-in';
    for (const [x0, y0, x1, y1] of [[0, 0, 256, 0], [0, 0, 0, 256]]) { const m = g.createLinearGradient(x0, y0, x1, y1);
      m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(.14, 'rgba(0,0,0,1)'); m.addColorStop(.86, 'rgba(0,0,0,1)'); m.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = m; g.fillRect(0, 0, 256, 256); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
