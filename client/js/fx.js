import { view, pt, local } from './view.js?v=134';
// In-flight effects: particles, tracers, flames, explosions.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { softTexture, toonOn } from './materials.js?v=134';
import { missileGeo } from './geo.js?v=134';
import { storeParts, STORE_COLORS } from './storegeo.js?v=134';
import { animateRig, rigBayStart } from './anim.js?v=134';
import { Q } from './quality.js?v=134';
// missile motor ignition (all styles): flash size/grow (m, m/s) and life (s), smoke puff count and size (m)
const XAX = new THREE.Vector3(1, 0, 0);
const IGN = { size: 1.6, grow: 5, life: .1, puffs: 3, puff: .8 }, TRAIL_RAMP = 1.6; // trail: thin at launch, full after (1 - .1) / RAMP s

// GPU particles: a particle is written once, when it is emitted (start point, velocity, birth time, drag, gravity,
// colours). Its whole flight is then worked out in the vertex shader, so live particles cost the CPU nothing.
const pSim = `attribute vec3 aVel; attribute vec2 aT; attribute vec4 aM; attribute vec4 aC0; attribute vec4 aC1; uniform float uNow; uniform float uScale; varying vec4 vCol; varying float vSeed;
  vec3 simPos(float t){ // closed form of dv/dt = -drag v - gravity (drag 0: plain ballistics)
    float k = aM.z; if (k < 1e-3) return position + aVel * t - vec3(0.0, .5 * aM.w * t * t, 0.0);
    float e = (1.0 - exp(-k * t)) / k; return position + aVel * e - vec3(0.0, aM.w * (t - e) / k, 0.0); }`;
const pVert = `${pSim}
  void main(){ vSeed = fract(position.x * 7.31 + aT.x * 91.7); float t = uNow - aT.x, f = t / max(aT.y, 1e-4); if (t < 0.0 || f >= 1.0) { gl_Position = vec4(2.,2.,2.,1.); gl_PointSize = 0.0; return; }
    vCol = mix(aC0, aC1, f); vec4 mv = modelViewMatrix * vec4(simPos(t),1.); gl_PointSize = min((aM.x + aM.y * t) * uScale / -mv.z, 900.0); gl_Position = projectionMatrix * mv; if (vCol.a <= 0.001) gl_Position = vec4(2.,2.,2.,1.); }`;
const pFrag = `uniform sampler2D uMap; varying vec4 vCol; void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(vCol.rgb, vCol.a * t.a); }`;
// Spray: each particle is a torn sheet of fine droplets (noise eats into the soft disc), not a round puff.
const mFrag = `uniform sampler2D uMap; varying vec4 vCol; varying float vSeed;
  float mh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float mn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mh(i), mh(i + vec2(1, 0)), f.x), mix(mh(i + vec2(0, 1)), mh(i + vec2(1, 1)), f.x), f.y); }
  void main(){ vec2 u = gl_PointCoord - .5; float an = vSeed * 6.283, cs = cos(an), sn = sin(an); vec2 q = mat2(cs, sn, -sn, cs) * u * vec2(1.0) + vSeed * 53.0;
    float n = mn(q * 5.0) * .5 + mn(q * 13.0) * .3 + mn(q * 31.0) * .2, r = 1.0 - smoothstep(.08, .5, length(u));
    float a = smoothstep(.5, .95, n * .75 + r * .55) * r; if (a < .01) discard; gl_FragColor = vec4(vCol.rgb * (.82 + .3 * n), vCol.a * a); }`;

// Toon "ink" puffs (anime style): opaque, hard-edged, two flat tones, a dark hue-shifted rim at the
// eroding edge and a white-hot core while hot. Alpha is an erosion threshold, not opacity, so puffs
// break up instead of fading; colour/erosion step at 12 fps ("on twos") while positions stay smooth.
const tVert = `${pSim} attribute float aHot; varying float vHeat;
  void main(){ float t = uNow - aT.x, life = max(aT.y, 1e-4); if (t < 0.0 || t >= life) { gl_Position = vec4(2.,2.,2.,1.); gl_PointSize = 0.0; return; }
  float fq = min(1.0, floor(t * 12.0) / 12.0 / life); // colour and erosion step on twos (12 fps) while motion stays smooth
  vCol = vec4(mix(aC0.rgb, aC1.rgb, min(1.0, floor(fq * 4.0 + .5) / 4.0)), mix(aC0.a, aC1.a, pow(fq, .6))); vHeat = aHot * max(0.0, 1.0 - fq * 4.0);
  vec4 mvPosition = modelViewMatrix * vec4(simPos(t),1.); vec4 mv = mvPosition; gl_PointSize = min((aM.x + aM.y * t) * uScale / -mv.z, 700.0); gl_Position = projectionMatrix * mv; if (vCol.a <= 0.001) gl_Position = vec4(2.,2.,2.,1.);
  #include <fog_vertex>
  }`;
const tFrag = `uniform sampler2D uMap; varying vec4 vCol; varying float vHeat;
  #include <fog_pars_fragment>
  void main(){
    vec2 pc = gl_PointCoord;
    float n = texture2D(uMap, pc).a;
    float cut = 0.05 + (1.0 - vCol.a) * 0.95;
    if (n < cut) discard;
    float rim = smoothstep(cut, cut + 0.07, n);
    float tone = step(0.52, n * 0.75 + 0.4 * (1.0 - pc.y));
    vec3 body = mix(vCol.rgb * vec3(0.55, 0.55, 0.68), vCol.rgb, tone);
    float core = step(0.8 - vHeat * 0.25, n) * step(0.04, vHeat);
    body = mix(body, vec3(3.2, 2.9, 2.4), core);
    vec3 line = vCol.rgb * 0.16 + vec3(0.035, 0.01, 0.06);
    gl_FragColor = vec4(mix(line, body, rim), 1.0);
    #include <fog_fragment>
  }`;
let _puff;
function puffTexture() {
  if (_puff) return _puff;
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = x / N - .5, dy = y / N - .5, r = Math.hypot(dx, dy) * 2;
    const n = .5 + .25 * Math.sin(x * .21 + Math.sin(y * .13) * 3) + .25 * Math.sin(y * .27 + Math.sin(x * .17) * 2.5);
    const v = Math.max(0, (1 - r * r) * (.62 + .38 * n));
    const i = (y * N + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = Math.min(255, v * 290);
  }
  g.putImageData(img, 0, 0); _puff = new THREE.CanvasTexture(c);
  return _puff;
}

class Particles {
  constructor(scene, n, additive, toon = false, frag = pFrag) {
    this.n = n; this.i = -1; this.used = 0; this.acc = 0; this.now = 0; this.until = -1; this.fresh = 0;
    const g = new THREE.BufferGeometry(), at = (k, w) => { const a = new THREE.BufferAttribute(new Float32Array(n * w), w).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a.array; };
    this.p = at('position', 3); this.v = at('aVel', 3); this.t = at('aT', 2); this.m = at('aM', 4); this.c0 = at('aC0', 4); this.c1 = at('aC1', 4);
    this.hot = toon ? at('aHot', 1) : null;
    const uniforms = { uMap: { value: toon ? puffTexture() : softTexture() }, uScale: { value: 600 }, uNow: { value: 0 } };
    this.mat = toon ? new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, uniforms]), vertexShader: '#include <fog_pars_vertex>\n' + tVert, fragmentShader: tFrag, fog: true,
    }) : new THREE.ShaderMaterial({ uniforms, vertexShader: pVert, fragmentShader: frag, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    scene.add(this.points);
  }
  emit(p, v, { life = 1, size = 5, grow = 0, drag = 0, grav = 0, c0 = [1, 1, 1, 1], c1 = [1, 1, 1, 0], hot = 0 }) {
    // quality preset: keep only Q.particles of the emissions (deterministic thinning, no random draws)
    if (Q.particles < 1) { this.acc += Q.particles; if (this.acc < 1) return; this.acc -= 1; }
    const i = this.i = (this.i + 1) % this.n; this.used = Math.max(this.used, i + 1); this.fresh++;
    this.p[i * 3] = p.x; this.p[i * 3 + 1] = p.y; this.p[i * 3 + 2] = p.z;
    this.v[i * 3] = v.x; this.v[i * 3 + 1] = v.y; this.v[i * 3 + 2] = v.z;
    this.t[i * 2] = this.now; this.t[i * 2 + 1] = life;
    this.m[i * 4] = size; this.m[i * 4 + 1] = grow; this.m[i * 4 + 2] = drag; this.m[i * 4 + 3] = grav;
    this.c0.set(c0, i * 4); this.c1.set(c1, i * 4); if (this.hot) this.hot[i] = hot ? 1 : 0;
    this.until = Math.max(this.until, this.now + life);
  }
  // Only the particles emitted since the last frame are uploaded.
  update(dt) {
    this.now += dt; this.mat.uniforms.uNow.value = this.now;
    this.points.visible = this.now < this.until;
    const g = this.points.geometry; g.setDrawRange(0, this.used);
    if (!this.fresh) return;
    const k = Math.min(this.fresh, this.n), a = this.i - k + 1; this.fresh = 0;
    for (const at of Object.values(g.attributes)) {
      const w = at.itemSize;
      if (a >= 0) at.addUpdateRange(a * w, k * w); else { at.addUpdateRange((a + this.n) * w, -a * w); at.addUpdateRange(0, (this.i + 1) * w); } // (the ring wrapped)
      at.needsUpdate = true;
    }
  }
  get live() { let c = 0; for (let i = 0; i < this.used; i++) if (this.now - this.t[i * 2] < this.t[i * 2 + 1]) c++; return c; }
}

const clamp01 = x => Math.max(0, Math.min(1, x));
// Engine exhaust: one mesh + one material per aircraft holding every plume
// (outer cone, inner core), a camera-facing glow card and the hot turbine-face
// disc for each nozzle. Shells: 0 outer, 1 core, 2 glow card, 3 turbine face.
const flameVert = `attribute float aShell; attribute vec3 aCtr; attribute float aR;
  uniform float uLen; uniform float uAB; uniform float uThr; uniform float uOpen; uniform float uPop;
  varying vec2 vU; varying float vShell; varying float vFace;
  void main(){
    vU = uv; vShell = aShell; vFace = 1.0;
    vec4 mv;
    if (aShell < 1.5) {
      vec3 p = position;
      p.z = aCtr.z + (p.z - aCtr.z) * uLen;
      p.xy = aCtr.xy + (p.xy - aCtr.xy) * (0.8 + 0.16 * uOpen + 0.12 * uAB + 0.1 * uPop);
      mv = modelViewMatrix * vec4(p, 1.0);
      vFace = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
    } else if (aShell < 2.5) {
      mv = modelViewMatrix * vec4(aCtr, 1.0);
      float s = aR * (1.5 + 2.8 * uAB + 1.6 * uPop) * (0.45 + 0.55 * uThr);
      mv.xyz += normalize(-mv.xyz) * aR * 1.2; // pull toward the viewer so the nozzle lip doesn't clip it
      mv.xy += uv * s;
    } else if (aShell > 3.5) { // nozzle liner: flares out with the petals
      vec3 p = position;
      p.xy = aCtr.xy + (p.xy - aCtr.xy) * (1.0 + 0.26 * uOpen * uv.y);
      mv = modelViewMatrix * vec4(p, 1.0);
    } else {
      mv = modelViewMatrix * vec4(position, 1.0);
    }
    gl_Position = projectionMatrix * mv;
  }`;
const flameFrag = `uniform float uT; uniform float uThr; uniform float uAB; uniform float uSeed; uniform vec3 uCol; uniform vec3 uCore; uniform float uKnot;
  uniform float uHeat; uniform float uPop; uniform float uToon;
  varying vec2 vU; varying float vShell; varying float vFace;
  float band3(float x){ return x > 0.62 ? 1.0 : x > 0.32 ? 0.6 : x > 0.1 ? 0.28 : 0.0; }
  void main(){
    bool toon = uToon > 0.5;
    float tq = toon ? floor(uT * 12.0) / 12.0 : uT; // anime: flicker on twos
    float heat = clamp(uHeat, 0.0, 1.5);
    if (vShell > 3.5) { // heat-tinted nozzle liner: glows with throttle, lingers after the burner cuts
      float g = (1.0 - vU.y * 0.65) * heat * heat * (0.92 + 0.08 * sin(tq * 41.0 + uSeed + vU.x * 6.28));
      vec3 c = mix(vec3(1.0, 0.3, 0.07), mix(uCol, uCore, 0.55) * 1.25, clamp(uAB, 0.0, 1.0));
      if (toon) { g = band3(g); c = mix(c, vec3(1.25, 1.18, 1.05), step(0.99, g) * uAB); }
      gl_FragColor = vec4(c * g * (toon ? 1.2 : 0.75), g * 0.5); return;
    }
    if (vShell > 2.5) { // glowing turbine face
      float r = length(vU);
      float a = (1.0 - smoothstep(0.15, 1.0, r)) * (0.25 + 0.75 * min(heat, 1.0)) * (0.9 + 0.1 * sin(tq * 37.0 + uSeed));
      if (toon) a = band3(a);
      vec3 c = mix(vec3(1.0, 0.32, 0.06), uCore * 1.2, uAB * 0.55 * (1.0 - r));
      gl_FragColor = vec4(c * 1.4 * a, a * 0.5); return;
    }
    if (vShell > 1.5) { // glow card; flares on afterburner light-up
      float d = dot(vU, vU);
      float k = (0.08 + 0.3 * uAB + 0.9 * uPop) * (0.3 + 0.7 * uThr);
      float a = exp(-d * 5.0) * k;
      if (toon) a = (step(d, 0.05) * 0.5 + step(d, 0.14) * 0.3) * k;
      gl_FragColor = vec4(mix(mix(uCol, uCore, 0.35), vec3(1.2, 1.15, 1.1), uPop * 0.6) * a, 0.0); return;
    }
    float along = vU.y;
    float body = pow(vFace, 1.5);
    float n = sin(along * 23.0 - tq * 47.0 + vU.x * 18.85 + uSeed) * sin(along * 13.0 - tq * 29.0 + vU.x * 31.4 + uSeed * 1.7);
    float flick = 0.8 + 0.2 * n;
    float fade = 1.0 - smoothstep(0.04 + 0.22 * uAB, 1.0, along);
    // standing shock diamonds (Mach discs) close to the nozzle, only in afterburner
    float knots = pow(1.0 - abs(fract(along * 9.0 - 0.15) - 0.5) * 2.0, 8.0) * smoothstep(0.03, 0.09, along) * (1.0 - smoothstep(0.3, 0.62, along)) * pow(vFace, 3.0) * uKnot;
    if (toon) { // flat banded plume: white core, burner tone, darker rim, hard white shock discs
      float S = body * fade * flick * (vShell > 0.5 ? 1.3 : 1.0) + uPop * 0.35 * (1.0 - along);
      float K = clamp((0.22 + 0.78 * uAB) * (0.4 + 0.6 * uThr) + uPop * 0.6, 0.0, 1.0);
      vec3 rim = uCol * vec3(0.8, 0.5, 0.6), mid = mix(uCol, uCore, 0.2) * 1.2, wc = vec3(1.3, 1.25, 1.15);
      vec3 c; float ab;
      if (S > 0.66) { c = vShell > 0.5 ? wc : mid; ab = 0.95; }
      else if (S > 0.34) { c = mid; ab = 0.78; }
      else if (S > 0.12) { c = rim; ab = 0.5; }
      else discard;
      float kb = step(0.35, pow(knots, 0.5)) * step(0.5, uAB);
      c = mix(c, wc, kb); ab = max(ab, kb * 0.95);
      float at = ab * K;
      gl_FragColor = vec4(c * at, at * 0.92); return;
    }
    // blue-white cone right at the nozzle, saturated flame colour behind it, redder cooling tail
    vec3 hot = uCol * vec3(1.0, 0.82, 0.62) + vec3(0.0, 0.08, 0.05);
    vec3 col = mix(uCore * 0.85, hot, smoothstep(0.0, 0.1 + 0.08 * uAB, along));
    col = mix(col, uCol * vec3(1.0, 0.62, 0.55), smoothstep(0.3, 0.85, along));
    float a = body * fade * flick * (0.18 + 0.62 * uAB) * (0.35 + 0.65 * uThr);
    if (vShell > 0.5) { a *= 1.15; col = mix(col, vec3(1.0, 0.86, 0.6), 0.35); }
    col += mix(uCol, uCore, 0.5) * knots * 1.3 * uAB;
    a += knots * uAB * 0.7;
    a += uPop * 0.5 * body * (1.0 - along); col = mix(col, uCore * 1.2, uPop * 0.5);
    a = clamp(a, 0.0, 1.0);
    // premultiplied: part additive glow, part occluding so the plume keeps its colour against a bright sky
    gl_FragColor = vec4(col * a, a * 0.9);
  }`;
const FLAME_COLS = [[1, .55, .2], [1, .42, .35], [.55, .5, 1.1]], FLAME_CORES = [[.6, .8, 1], [.8, .85, 1], [.85, .95, 1.2]];
// eng: the type's engine signature (traits.js) tints the tier colours and scales the shock diamonds
function flameMaterial(tier, eng = null) {
  const col = new THREE.Color(...FLAME_COLS[tier] ?? FLAME_COLS[0]), core = new THREE.Color(...FLAME_CORES[tier] ?? FLAME_CORES[0]);
  if (eng) { col.lerp(new THREE.Color(...eng.tint), tier === 2 ? .35 : .7); core.lerp(new THREE.Color(...eng.core), tier === 2 ? .3 : .6); }
  return new THREE.ShaderMaterial({
    uniforms: { uKnot: { value: eng?.knots ?? 1 }, uT: { value: 0 }, uThr: { value: .5 }, uAB: { value: 0 }, uLen: { value: .5 }, uSeed: { value: Math.random() * 6.28 },
      uOpen: { value: 0 }, uHeat: { value: .3 }, uPop: { value: 0 }, uToon: toonOn,
      uCol: { value: col }, uCore: { value: core } },
    vertexShader: flameVert, fragmentShader: flameFrag,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}
function tagged(geo, shell, ctr, r) {
  const n = geo.attributes.position.count;
  geo.setAttribute('aShell', new THREE.BufferAttribute(new Float32Array(n).fill(shell), 1));
  const c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[i * 3] = ctr.x; c[i * 3 + 1] = ctr.y; c[i * 3 + 2] = ctr.z; }
  geo.setAttribute('aCtr', new THREE.BufferAttribute(c, 3));
  geo.setAttribute('aR', new THREE.BufferAttribute(new Float32Array(n).fill(r), 1));
  return geo.index ? geo.toNonIndexed() : geo;
}
// plume cone starting at nozzle exit `pos`, uv.y = distance along / outer length
function plume(pos, r, len, scale, flat, segs) {
  const g = new THREE.CylinderGeometry(r * .12 * scale, r * .95 * scale, len * scale, segs, 1, true);
  g.rotateX(-Math.PI / 2); g.translate(0, 0, -len * scale / 2);
  if (flat) g.scale(1.35, .42, 1);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setY(i, -p.getZ(i) / len);
  g.translate(pos.x, pos.y, pos.z);
  return g;
}
function glowCard(pos, r) {
  const g = new THREE.PlaneGeometry(2, 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 - 1, uv.getY(i) * 2 - 1);
  return tagged(g, 2, pos, r);
}
function faceDisc(face, r, flat) {
  const g = flat ? new THREE.PlaneGeometry(r * 2, r * 1, 1, 1) : new THREE.CircleGeometry(r, 18);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 - 1, uv.getY(i) * 2 - 1);
  g.rotateY(Math.PI); g.translate(face.x, face.y, face.z - .015);
  return tagged(g, 3, face, r);
}

// inner liner from the turbine face to the nozzle exit; uv.y = 0 at the face, 1 at the exit
function liner(nz) {
  const L = nz.face.z - nz.pos.z, g = new THREE.CylinderGeometry(nz.r * .95, nz.fr * 1.0, L, 16, 1, true);
  g.rotateX(-Math.PI / 2); g.translate(nz.pos.x, nz.pos.y, nz.face.z - L / 2 - .02);
  const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setY(i, (nz.face.z - p.getZ(i)) / L);
  return tagged(g, 4, nz.pos, nz.r);
}

// ---------- brush-ribbon trails (anime style) ----------
// Every trail lives in one ring-buffer pool drawn with a single draw call. Each slot is a camera-facing
// strip, u = age along the trail (0 head .. 1 tail), v = across. The fragment shader cuts a dry-brush
// shape out of a canvas texture (scrolled on twos), erodes it toward the tail, and paints two flat team
// tones with a dark ink rim and a short white-hot head.
let _brush;
function brushTexture() {
  if (_brush) return _brush;
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 90; i++) {
    const y = 4 + r() * 56, w = .8 + r() * 2.6, x0 = r() * 30, x1 = 200 + r() * 56;
    g.strokeStyle = `rgba(255,255,255,${.4 + r() * .6})`; g.lineWidth = w;
    g.beginPath(); g.moveTo(x0, y);
    for (let x = x0; x < x1; x += 16) g.lineTo(x, y + (r() - .5) * 2);
    g.stroke();
  }
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 50; i++) g.fillRect(60 + r() * 196, r() * 64, 8 + r() * 30, 1 + r() * 2);
  _brush = new THREE.CanvasTexture(c); _brush.wrapS = THREE.RepeatWrapping;
  return _brush;
}
const ribVert = `attribute vec2 aux; varying vec2 vUv; varying vec2 vAux; varying float vZ;
  #include <fog_pars_vertex>
  void main(){ vUv = uv; vAux = aux; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); vZ = -mvPosition.z; gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
  }`;
const ribFrag = `uniform sampler2D uBrush; uniform float uT; varying vec2 vUv; varying vec2 vAux; varying float vZ;
  #include <fog_pars_fragment>
  void main(){
    float age = vUv.x;
    float tq = floor(uT * 12.0) / 12.0;
    float b = texture2D(uBrush, vec2(age * 1.3 - tq * 0.7, vUv.y)).a;
    float edge = 1.0 - abs(vUv.y * 2.0 - 1.0);
    float m = b * (0.4 + 0.6 * edge) + 0.3 * edge;
    // erodes toward the tail, as the trail dies, and right in front of the camera
    float cut = 0.12 + age * 0.8 + (1.0 - vAux.y) * 0.6 + (1.0 - smoothstep(3.0, 22.0, vZ)) * 0.9;
    if (m < cut) discard;
    float k = vAux.x;
    vec3 A = k < 0.5 ? vec3(0.62, 0.98, 1.2) : (k < 1.5 ? vec3(0.42, 0.74, 1.05) : vec3(1.15, 0.6, 0.16));
    vec3 B = k < 0.5 ? vec3(0.08, 0.42, 0.95) : (k < 1.5 ? vec3(0.07, 0.22, 0.66) : vec3(0.82, 0.1, 0.08));
    vec3 c = edge > 0.55 ? A : B;
    c = mix(c, vec3(2.2, 2.2, 2.1), step(age, 0.05) * step(0.4, edge));
    c = mix(B * 0.18 + vec3(0.02, 0.01, 0.05), c, smoothstep(cut, cut + 0.07, m));
    gl_FragColor = vec4(c, 1.0);
    #include <fog_fragment>
  }`;
class RibbonPool {
  constructor(scene, slots = 24, pts = 24, life = .65) {
    this.S = slots; this.N = pts; this.life = life;
    const V = slots * pts * 2;
    this.pos = new Float32Array(V * 3); this.uv = new Float32Array(V * 2); this.aux = new Float32Array(V * 2);
    const idx = [];
    for (let s = 0; s < slots; s++) for (let i = 0; i < pts - 1; i++) { const a = (s * pts + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aux', new THREE.BufferAttribute(this.aux, 2).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uBrush: { value: brushTexture() }, uT: { value: 0 } }]),
      vertexShader: ribVert, fragmentShader: ribFrag, fog: true, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.slots = Array.from({ length: slots }, () => ({ key: null, n: 0, head: 0, p: new Float32Array(pts * 3), t: new Float32Array(pts), pal: 0, w: 1, emit: false, fade: 1, lastPush: -1, clean: false, life }));
    this.byKey = new Map();
    this.now = 0; this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._c = new THREE.Vector3(); this._side = new THREE.Vector3();
  }
  // Called every frame per wingtip: grows the trail while `emit`, otherwise lets it erode away.
  feed(key, p, emit, pal, w, life = this.life) {
    let s = this.byKey.get(key);
    if (!s) {
      if (!emit) return;
      s = this.slots.find(x => x.key === null); if (!s) return;
      s.key = key; s.n = 0; s.head = 0; s.lastPush = -1; this.byKey.set(key, s);
    }
    s.emit = emit; s.pal = pal; s.w = w; s.life = life;
    if (!emit) return;
    s.fade = 1;
    const N = this.N;
    if (s.n === 0 || this.now - s.lastPush >= 1 / 30) {
      s.head = (s.head + 1) % N; s.n = Math.min(N, s.n + 1); s.lastPush = this.now;
      s.t[s.head] = this.now;
    }
    s.p[s.head * 3] = p.x; s.p[s.head * 3 + 1] = p.y; s.p[s.head * 3 + 2] = p.z;
  }
  update(dt, cam) {
    this.now += dt; this.mat.uniforms.uT.value = this.now;
    const N = this.N, pos = this.pos, uv = this.uv, aux = this.aux, A = this._a, B = this._b, C = this._c, side = this._side;
    for (let si = 0; si < this.S; si++) {
      const s = this.slots[si], base = si * N * 2;
      if (s.key !== null && s.n > 0 && this.now - s.t[s.head] > s.life) { this.byKey.delete(s.key); s.key = null; s.n = 0; }
      if (s.key === null) {
        if (!s.clean) { pos.fill(0, base * 3, (base + N * 2) * 3); aux.fill(0, base * 2, (base + N * 2) * 2); s.clean = true; }
        continue;
      }
      s.clean = false;
      if (!s.emit) s.fade = Math.max(0, s.fade - dt / .5);
      let last = 0;
      for (let i = 0; i < N; i++) {
        const k = (s.head - i + N) % N, v = base + i * 2;
        const valid = i < s.n;
        const age = valid ? Math.min(1, (this.now - s.t[k]) / s.life) : 1;
        if (!valid || age >= 1) {
          // collapse the unused tail onto the last live point (zero-area triangles)
          const lv = base + last * 2;
          for (const o of [0, 1]) { pos[(v + o) * 3] = pos[lv * 3]; pos[(v + o) * 3 + 1] = pos[lv * 3 + 1]; pos[(v + o) * 3 + 2] = pos[lv * 3 + 2]; aux[(v + o) * 2 + 1] = 0; }
          continue;
        }
        last = i;
        A.set(s.p[k * 3], s.p[k * 3 + 1], s.p[k * 3 + 2]);
        // tangent = newer neighbour - older neighbour; side faces the camera
        const kn = i > 0 ? (k + 1) % N : k, ko = i + 1 < s.n ? (k - 1 + N) % N : k;
        B.set(s.p[kn * 3] - s.p[ko * 3], s.p[kn * 3 + 1] - s.p[ko * 3 + 1], s.p[kn * 3 + 2] - s.p[ko * 3 + 2]);
        C.copy(cam.position).sub(A);
        const l = B.lengthSq() > 1e-8 ? side.crossVectors(B, C).length() : 0;
        if (l > 1e-6) side.multiplyScalar(1 / l); else if (i === 0) side.set(0, 1, 0);
        const w = s.w * (.3 + .7 * Math.min(1, age * 7)) * Math.pow(1 - age, .7);
        pos[v * 3] = A.x + side.x * w; pos[v * 3 + 1] = A.y + side.y * w; pos[v * 3 + 2] = A.z + side.z * w;
        pos[v * 3 + 3] = A.x - side.x * w; pos[v * 3 + 4] = A.y - side.y * w; pos[v * 3 + 5] = A.z - side.z * w;
        uv[v * 2] = uv[v * 2 + 2] = age; uv[v * 2 + 1] = 0; uv[v * 2 + 3] = 1;
        aux[v * 2] = aux[v * 2 + 2] = s.pal; aux[v * 2 + 1] = aux[v * 2 + 3] = s.fade;
      }
    }
    const a = this.mesh.geometry.attributes;
    a.position.needsUpdate = a.uv.needsUpdate = a.aux.needsUpdate = true;
  }
}

export class FX {
  constructor(scene, { anime = false } = {}) {
    this.scene = scene; this.anime = anime;
    this.smoke = new Particles(scene, 24000, false);
    this.glow = new Particles(scene, 16000, true);
    this.mist = new Particles(scene, 12000, false, false, mFrag); // spray and dust (realistic look)
    if (anime) {
      this.toon = new Particles(scene, 2500, false, true);
      this.ribbons = new RibbonPool(scene);
      this.ringGeo = new THREE.RingGeometry(.86, 1, 48);
    }
    // tracers
    this.maxTr = 1600;
    const tg = new THREE.BoxGeometry(.25, .25, 1); tg.translate(0, 0, -.5);
    this.tracerMesh = new THREE.InstancedMesh(tg, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.2, .8), transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false }), this.maxTr);
    this.tracerMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.tracerMesh.frustumCulled = false;
    this.tracerMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.maxTr * 3).fill(1), 3);
    scene.add(this.tracerMesh);
    // the player's tracer rounds: a solid coloured streak (additive light washes out to white against the sky)
    this.glowMesh = new THREE.InstancedMesh(tg, new THREE.MeshBasicMaterial({ transparent: true, opacity: .9, depthWrite: false }), 200);
    this.glowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.glowMesh.frustumCulled = false; this.glowMesh.visible = false;
    this.glowMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(200 * 3).fill(1), 3);
    scene.add(this.glowMesh);
    this.light = new THREE.PointLight(0xffa040, 0, 1500, 1.4);
    if (Q.ptLight) scene.add(this.light); // (Low: one light fewer in every lit shader)
    this.shockwaves = [];
    this.shockGeo = new THREE.SphereGeometry(1, 20, 12);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
  }

  flameFor(nozzles, tier = 0, eng = null) {
    const geos = [];
    for (const nz of nozzles) {
      const len = nz.r * 10;
      geos.push(tagged(plume(nz.pos, nz.r, len, 1, nz.flat, 14), 0, nz.pos, nz.r));
      geos.push(tagged(plume(nz.pos, nz.r, len, .55, nz.flat, 10), 1, nz.pos, nz.r));
      geos.push(glowCard(nz.pos.clone().add(new THREE.Vector3(0, 0, -nz.r * .4)), nz.r));
      if (nz.face) geos.push(faceDisc(nz.face, nz.fr ?? nz.r, nz.flat));
      if (nz.face && !nz.flat) geos.push(liner(nz));
    }
    for (const g of geos) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'aShell', 'aCtr', 'aR'].includes(k)) g.deleteAttribute(k);
    const mat = flameMaterial(tier, eng);
    const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
    mesh.frustumCulled = false; mesh.renderOrder = 4;
    const g = new THREE.Group(); g.add(mesh);
    g.userData = { mats: [mat], nozzles, thr: .5, ab: 0, trail: 0, jet: true, heat: .3, pop: 0, abOn: 0, lit: false, eng, smk: 0 };
    return g;
  }

  // Short flickering flames at piston-engine exhaust stacks.
  stackFlames(stacks = [], tier = 0) {
    if (!stacks.length) return null;
    const geos = stacks.map(p => tagged(plume(p, .05, .5, 1, false, 6), 1, p, .05));
    for (const g of geos) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'aShell', 'aCtr', 'aR'].includes(k)) g.deleteAttribute(k);
    const mat = flameMaterial(tier >= 2 ? 1 : 0);
    const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
    mesh.frustumCulled = false; mesh.renderOrder = 4;
    const g = new THREE.Group(); g.add(mesh);
    g.userData = { mats: [mat], stacks, thr: .5, ab: 0, trail: 0, jet: false };
    return g;
  }

  // Per-frame exhaust: smooth throttle/afterburner response, contrails, prop puffs.
  updateFlame(p, dt, time) {
    const F = p.flame, u = F.userData, U = u.mats[0].uniforms;
    const boost = !!p.boosting, brake = !!(p.ctl && p.ctl.brake);
    const tThr = !p.alive ? 0 : boost ? 1 : brake ? .2 : .55 + .25 * Math.max(0, 1 - p.speed / (p.stats.speed || 1));
    u.thr += (tThr - u.thr) * Math.min(1, dt * 3);
    let len;
    if (u.jet) {
      // Staged afterburner: the nozzle starts opening at once (anim.js), ~80 ms later the burner lights
      // with a pop, the plume grows over ~0.3 s with a slight overshoot and flickers; on release it
      // shrinks over ~0.45 s while the nozzle liner / turbine face stay hot and fade over a few seconds.
      const noAB = u.eng?.noAB;
      if (boost) { u.abOn += dt; if (u.abOn >= .08 && !u.lit) { u.lit = true; if (!noAB) { u.pop = 1; this.abPop(p); } } }
      else { u.abOn = 0; u.lit = false; }
      u.ab = u.lit ? Math.min(1, u.ab + dt / .3) : Math.max(0, u.ab - dt / .45);
      u.pop = Math.max(0, u.pop - dt / .18);
      const hT = .25 + u.thr * .4 + u.ab * .85;
      u.heat += (hT - u.heat) * Math.min(1, dt * (hT > u.heat ? 5 : .55));
      const x = u.ab - 1, abL = u.lit ? 1 + 2.70158 * x * x * x + 1.70158 * x * x : u.ab * u.ab * (3 - 2 * u.ab);
      U.uAB.value = u.ab * u.ab * (3 - 2 * u.ab) * (noAB ? .3 : 1); U.uPop.value = u.pop; U.uHeat.value = u.heat;
      U.uOpen.value = p.mesh.userData.rig?.st.open ?? U.uAB.value;
      const sd = U.uSeed.value;
      len = (.3 + .3 * u.thr + (noAB ? .25 : .8) * abL + .3 * u.pop + .04 * Math.sin(time * 23 + sd) + u.ab * (.05 * Math.sin(time * 31 + sd * 2) + .03 * Math.sin(time * 57 + sd))) * (u.eng?.len ?? 1);
    } else {
      u.ab += ((boost ? 1 : 0) - u.ab) * Math.min(1, dt * (boost ? 6 : 3.5));
      U.uAB.value = u.ab;
      len = .35 + .5 * u.thr + .4 * u.ab + .25 * Math.sin(time * 41 + U.uSeed.value);
    }
    U.uT.value = time; U.uThr.value = u.thr; U.uLen.value = len;
    if (!p.alive) return;
    const q = p.q, P = p.pos, V = this._v;
    if (u.jet) {
      // contrails above ~2.4 km, and faint exhaust smoke when pulling hard
      const g = Math.abs(p.rates?.p ?? 0) / (p.stats.turn || 1);
      const want = Math.max(Math.min(1, Math.max(0, (P.y - 2400) / 900)), g > .7 ? (g - .7) * 1.5 : 0);
      if (want > .02) {
        u.trail += dt * (p.isPlayer ? 24 : 12);
        while (u.trail >= 1) {
          u.trail -= 1;
          for (const nz of u.nozzles) {
            V.copy(nz.pos).applyQuaternion(q).add(P);
            this.smoke.emit(V, this._s.copy(p.vel).multiplyScalar(.04), { life: 1.6 + want * 1.4, size: nz.r * 2.2, grow: 5 + want * 4, drag: .6, c0: [.92, .95, 1, .32 * want], c1: [1, 1, 1, 0] });
          }
        }
      } else u.trail = 0;
      // the engine's own smoke at dry power (J79, RD-33, early turbojets); the burner burns it off
      const hv = u.eng?.heavySmoke, smoke = (u.eng?.smoke ?? 0) * clamp01((u.thr - (hv ? .25 : .45)) / .4) * (1 - (u.eng?.noAB ? 0 : u.ab * (hv ? .6 : 1)));
      if (smoke > .03 && this.near(P, hv ? 6000 : 3500)) {
        u.smk += dt * (p.isPlayer ? 16 : 7) * (hv ? 1.6 : 1);
        while (u.smk >= 1) {
          u.smk -= 1;
          for (const nz of u.nozzles) {
            V.copy(nz.pos).applyQuaternion(q).add(P);
            this.smoke.emit(V, this._s.copy(p.vel).multiplyScalar(.1), hv ? { life: 4 + smoke * 3, size: nz.r * 1.8, grow: 4 + smoke * 3, drag: .7, c0: [.16, .15, .14, .5 * smoke], c1: [.38, .38, .39, 0] }
              : { life: 2.2 + smoke * 1.6, size: nz.r * 1.7, grow: 3 + smoke * 3, drag: .8, c0: [.22, .21, .2, .3 * smoke], c1: [.42, .42, .43, 0] });
          }
        }
      } else u.smk = 0;
    } else {
      // piston engine: occasional dark puffs, more under boost
      u.trail += dt * (boost ? 14 : 4);
      while (u.trail >= 1) {
        u.trail -= 1;
        const s = u.stacks[Math.floor(Math.random() * u.stacks.length)];
        V.copy(s).applyQuaternion(q).add(P);
        this.smoke.emit(V, this._s.copy(p.vel).multiplyScalar(.15), { life: .5 + Math.random() * .4, size: .7, grow: 3.5, drag: 1.5, c0: [.18, .18, .19, boost ? .45 : .25], c1: [.4, .4, .42, 0] });
      }
    }
  }

  near(pos, d) { return !this._cam || this._cam.distanceToSquared(pos) < d * d; }
  liveCount() { return this.smoke.live + this.glow.live + this.mist.live + (this.toon?.live ?? 0); }
  // explosions far from the camera (a few px across): the flash and a quarter of the debris / smoke
  farK(p) { return this.near(p, 4500) ? 1 : .25; }

  // Afterburner light-up: a white flash and a short ring of sparks at each nozzle.
  abPop(p) {
    if (!p.alive || !this.near(p.pos, 900)) return;
    const V = this._v, S = this._s, nzs = p.flame.userData.nozzles;
    for (const nz of nzs) {
      V.copy(nz.pos).applyQuaternion(p.q).add(p.pos);
      this.glow.emit(V, S.copy(p.vel), { life: .1, size: nz.r * 5, grow: nz.r * 14, c0: [3.2, 3, 2.8, 1], c1: [2.4, 1.4, .6, 0] });
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2;
        S.set(Math.cos(a) * 12, Math.sin(a) * 12, -25).applyQuaternion(p.q).addScaledVector(p.vel, .85);
        this.glow.emit(V, S, { life: .18, size: nz.r * 3, drag: 4, c0: [3, 2.2, 1.2, 1], c1: [2, .7, .2, 0] });
      }
    }
  }

  // Per plane, every frame (render side): drain the plane's game events (p.ev) into effects and drive
  // the moving parts. Full animation only for the player and planes near the camera.
  planeFx(p, dt) {
    this._dt = dt;
    const near = this.near(p.pos, 2500);
    if (p.ev && p.ev.length) {
      for (const e of p.ev) {
        if (e.type === 'bay') rigBayStart(p, e); // internal bay: doors open now, the missile is released later ('launch')
        else if (e.type === 'launch') { if (near) this.launchFx(p, e); }
        else if (e.type === 'cm' && near) this.cmFx(p, e);
        else if (e.type === 'cmb' && near) this.cmBurstFx(p, e);
        else if (e.type === 'wreck' && this.near(p.pos, 5000)) this.wreckFx(p, e);
      }
      p.ev.length = 0;
    }
    const rig = p.mesh.userData.rig;
    if (rig) rig.mesh.visible = rig.ink.visible = p.isPlayer || this.near(p.pos, 2200); // a couple of px past this: skip 2 draws
    if (p.alive) animateRig(p, dt, p.isPlayer || this.near(p.pos, 900));
  }
  worldOf(p, local, out) { return out.copy(local).applyQuaternion(p.q).add(p.pos); }
  // Weapon release at the rail / bay. Rail launches light at once (missileFx), a missile pushed clear by a
  // bay or rack ejector gets a small grey puff and (radar missiles) lights after its drop; rockets a muzzle flash.
  launchFx(p, e) {
    const pyl = p.info.pylons[e.slot] ?? p.info.pylons[0]; if (!pyl) return;
    const V = this.worldOf(p, pyl, new THREE.Vector3()), S = this._s, R = Math.random;
    const ej = e.kind === 'MR' || e.kind === 'AG' || p.info.bays?.[e.slot] === 'main';
    if (ej) {
      const B = this._v2 ??= new THREE.Vector3(), dt = this._dt || 0; // (emitted one step back: update() advances them once more this frame)
      for (let i = 0; i < 3; i++) { S.set((R() - .5) * 4, -5 - R() * 4, (R() - .5) * 3).applyQuaternion(p.q).addScaledVector(p.vel, .97); this.ink(B.copy(V).addScaledVector(S, -dt), S, { life: .4 + R() * .25, size: 1.0, grow: 2.2, drag: .8, c0: [.82, .84, .88, .45], c1: [.9, .9, .92, 0] }); }
    } else if (e.kind === 'RKT') {
      this.glow.emit(V, S.copy(p.vel), { life: .09, size: 9, grow: 30, c0: [4, 3.2, 2, 1], c1: [3, 1.2, .3, 0] });
      for (let i = 0; i < 6; i++) { S.set((R() - .5) * 10, (R() - .5) * 10, -20 - R() * 20).applyQuaternion(p.q).addScaledVector(p.vel, .9); this.ink(V, S, { life: .8 + R() * .5, size: 1.8, grow: 5, drag: 2, c0: [.5, .5, .52, .6], c1: [.75, .75, .78, 0] }); }
    }
  }
  // Flares / chaff from the dispensers: ejection pops, a glittering chaff cloud (props: the smoke screen).
  cmFx(p, e) {
    const V = new THREE.Vector3(), S = this._s, R = Math.random;
    const disp = p.info.dispensers?.length ? p.info.dispensers : [V.set(0, -.3, -(p.info.length || 10) * .3).clone()];
    for (const d of disp.slice(0, 4)) {
      this.worldOf(p, d, V);
      this.glow.emit(V, S.copy(p.vel).multiplyScalar(.9), { life: .08, size: 4, c0: [4, 3.5, 2.6, 1], c1: [3, 1.5, .4, 0] });
      this.ink(V, S.set(0, -6, 0).applyQuaternion(p.q).addScaledVector(p.vel, .85), { life: .6, size: 1.6, grow: 4, drag: 2, c0: [.9, .9, .92, .5], c1: [.95, .95, .97, 0] });
    }
    this.worldOf(p, disp[0], V);
    (this.chaff ??= []).push({ pos: V.clone(), vel: S.set(0, -6, 0).applyQuaternion(p.q).addScaledVector(p.vel, .3).clone(), t: 0, life: e.jet ? 1.3 : 1.8, n: e.jet ? 9 : 14 });
    if (!e.jet) { // prop: chaff and smoke screen
      for (let i = 0; i < 40; i++) this.smoke.emit(p.pos, V.randomDirection().multiplyScalar(25).addScaledVector(p.vel, .2), { life: 3, size: 14, grow: 18, drag: 1, c0: [.85, .87, .9, .7], c1: [.9, .9, .92, 0] });
    }
  }
  // One burst of a jet's dispenser program: a cartridge pop at each dispenser that fired, a puff of
  // ejection smoke and the chaff bundles, which blow open into a glittering cloud and stall in the airflow.
  cmBurstFx(p, e) {
    const V = new THREE.Vector3(), S = this._s, E = new THREE.Vector3(), R = Math.random;
    const disp = p.info.dispensers?.length ? p.info.dispensers : [new THREE.Vector3(0, -.4, -(p.info.length || 12) * .3)];
    const up = e.dir === 'up', side = e.dir === 'side';
    e.sides.forEach((sx, i) => {
      const d = disp[(e.n * e.sides.length + i) % disp.length];
      V.copy(d); if (up) V.y = Math.abs(d.y) * .9;
      this.worldOf(p, V, V);
      E.set(up ? sx * .45 : side ? sx : sx * .3, up ? 1 : side ? -.35 : -1, -.2).normalize().applyQuaternion(p.q);
      this.glow.emit(V, S.copy(p.vel).addScaledVector(E, 8), { life: .07, size: 3.2, grow: 14, c0: [4, 3.6, 2.8, 1], c1: [3, 1.4, .3, 0] });
      this.ink(V, S.copy(p.vel).multiplyScalar(.82).addScaledVector(E, 10), { life: .5 + R() * .2, size: 1.1, grow: 3.5, drag: 2.5, c0: [.88, .88, .9, .5], c1: [.95, .95, .97, 0] });
      if (i < e.chaff) (this.chaff ??= []).push({ pos: V.clone(), vel: S.copy(p.vel).addScaledVector(E, 18).clone(), t: 0, life: 2.4 + R() * .6, n: 7, rad: 0 });
    });
  }
  // Chaff: the bundle's speed bleeds off fast (light dipoles, huge drag), the cloud blooms then slowly settles.
  updateChaff(dt) {
    if (!this.chaff?.length) return;
    const V = this._v, S = this._s, R = Math.random;
    for (const c of this.chaff) {
      c.t += dt; c.vel.multiplyScalar(Math.exp(-dt * 3.2)); c.vel.y += (-2.2 - c.vel.y) * Math.min(1, dt * 2); c.pos.addScaledVector(c.vel, dt);
      const rad = (c.rad ?? 0) + 1.2 + 9 * (1 - Math.exp(-c.t * 2.2)), k = 1 - c.t / c.life;
      for (let i = 0; i < c.n; i++) {
        V.randomDirection().multiplyScalar(rad * Math.cbrt(R())).add(c.pos);
        const b = 1.4 + R() * 1.8;
        this.glow.emit(V, S.copy(c.vel), { life: .04 + R() * .09, size: (.3 + R() * .55) * (.45 + .55 * k), c0: [b, b, b * 1.12, 1], c1: [b * .6, b * .62, b * .7, 0] });
      }
    }
    this.chaff = this.chaff.filter(c => c.t < c.life);
  }
  // Burning flares (game objects: pos/vel/life/max/t): ignition flash, a white-hot magnesium core that flickers,
  // then dims and reddens as it burns out; a smoke trail that thins with it.
  flareFx(flares, dt) {
    const ZERO = this._s.set(0, 0, 0), m = this._fl ??= new WeakMap();
    for (const f of flares) {
      if (!this.near(f.pos, 5000)) continue;
      const t = f.t ?? 1, max = f.max ?? 2.5, left = f.life / max;
      const ign = t < .06 ? .35 : Math.min(1, .35 + (t - .06) / .18 * .65); // pellet lights, then flares up
      const out = Math.min(1, left / .3), k = ign * out, fl = .7 + .6 * Math.random(), red = 1 - out;
      this.glow.emit(f.pos, ZERO, { life: .06, size: (2.4 + 2.6 * fl) * k, c0: [4, 3.8 - red * 1.6, 3.4 - red * 2.6, 1], c1: [3.5, 2 - red, .8 - red * .6, 0] });
      this.glow.emit(f.pos, ZERO, { life: .06, size: (7 + 3 * fl) * k, c0: [1.5, .95 - red * .3, .45 - red * .3, .55], c1: [1.2, .5, .15, 0] });
      let acc = (m.get(f) ?? 0) + dt;
      while (acc >= 1 / 30) {
        acc -= 1 / 30;
        if (k < .15) continue;
        if (this.anime && this.near(f.pos, 2500)) this.toon.emit(f.pos, this._v.set(0, 2, 0), { life: 1.1, size: 2.6 * k, grow: 5, drag: .8, hot: 1, c0: [1, .97, .92, 1], c1: [.78, .8, .9, 0] });
        else this.smoke.emit(f.pos, this._v.set(0, 2, 0), { life: 1.8, size: 3.5 * k, grow: 7, c0: [1, 1, 1, .55 * k], c1: [1, 1, 1, 0] });
      }
      m.set(f, acc);
    }
  }
  // Missile smoke trail for one logic step (prev -> m.pos): thick while the motor burns, a thin fading wisp
  // after burnout. The first ~0.4 s of burn start thin and small so the launch does not blot out the jet.
  missileTrail(m, prev, motor, cd) {
    const K = m.kind;
    if (K?.noTrail || !(cd < 7000 && (motor || cd < 3500)) || (K && m.t < K.drop)) return; // nothing before the motor lights (bombs: never)
    const V = this._tv ??= new THREE.Vector3(), S = this._ts ??= new THREE.Vector3();
    const seg = prev.distanceTo(m.pos);
    const n = motor ? Math.min(4, Math.max(1, Math.ceil(seg / 9))) : 1;
    const ign = Math.min(1, .1 + Math.max(0, m.t - (K?.drop ?? 0)) * TRAIL_RAMP);
    const lo = K?.low ? .3 : 1; // low-smoke motor: faint, thin trail // plume/trail swell over the first ~0.55 s of burn
    for (let i = 0; i < n; i++) {
      V.copy(prev).lerp(m.pos, (i + 1) / n);
      if (motor) this.smoke.emit(V, S.randomDirection().multiplyScalar(2), { life: m.rocket ? 1.4 : 3.4, size: (m.rocket ? 4 : 5.5) * ign, grow: (m.rocket ? 6 : 8) * ign * ign, drag: .5, c0: [1, 1, 1, (.12 + .63 * ign * ign) * lo], c1: [.86, .89, .93, 0] });
      else this.smoke.emit(V, S.set(0, 1, 0), { life: 1.2, size: 3, grow: 4, drag: .5, c0: [.95, .96, 1, .25], c1: [.9, .92, .95, 0] });
    }
    if (motor) this.glow.emit(m.pos, S.set(0, 0, 0), { life: .06, size: (m.rocket ? 6 : 9) * ign * ign, c0: [3, 2.4, 1.4, 1], c1: [3, 1, .2, 0] });
  }
  // In-flight weapon bodies: one instanced draw per type (IR, radar, long-range, rockets, bombs, guided
  // bombs, AGMs), each with its own release motion, plus the motor-ignition flash/puff.
  //   IR: lights on the rail, snaps into the airflow, rolls slowly (rollerons).
  //   Radar / long-range / AGM: pushed clear level, nose sagging, then the motor lights and it pitches into its path.
  //   Bombs: fall away level, then nose over into the fall with a damped fin wobble.
  //   Guided bombs: the same drop, then the canards bite: tracks its path with small steering corrections.
  missileFx(missiles, dt) {
    if (!this.wpnMesh) {
      this.wpnMesh = {}; this._mr = new WeakMap(); this._mq = new THREE.Quaternion(); this._mq2 = new THREE.Quaternion(); this._mq3 = new THREE.Quaternion(); this._me = new THREE.Euler();
      this.wpnMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .3, roughness: .5 });
    }
    // one instanced mesh per real store (storegeo.js), built the first time one flies; vertex-coloured parts
    const meshFor = (key, wid, type) => {
      let mesh = this.wpnMesh[key]; if (mesh) return mesh;
      const C = new THREE.Color(), parts = storeParts(wid, type).map(([mat, g]) => {
        g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); if (!g.attributes.normal) g.computeVertexNormals();
        C.set(STORE_COLORS[mat] ?? 0xcccccc); const n = g.attributes.position.count, col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { col[i * 3] = C.r; col[i * 3 + 1] = C.g; col[i * 3 + 2] = C.b; }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
      });
      mesh = new THREE.InstancedMesh(mergeGeometries(parts), this.wpnMat, type === 'rkt' ? 64 : 32);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0; mesh.userData.cap = type === 'rkt' ? 64 : 32;
      this.scene.add(mesh); return this.wpnMesh[key] = mesh;
    };
    const V = this._v, S = this._s, Q = this._mq, Q2 = this._mq2, Q3 = this._mq3, E = this._me, M = this._m, R = Math.random, FWD = this._fwd ??= new THREE.Vector3(0, 0, 1);
    const cnt = {}; for (const k in this.wpnMesh) cnt[k] = 0;
    for (const m of missiles) {
      const K = m.kind;
      let r = this._mr.get(m);
      if (!r) {
        const type = m.rocket ? 'rkt' : K?.ag ? K.ag : K?.cls === 'SR' ? 'ir' : K?.cls === 'LR' || K?.name === 'SAM' ? 'lr' : 'radar', wid = m.wid ?? K?.wid;
        r = { key: wid ?? type, wid, q: (m.owner?.q && !m.owner.isUnit ? m.owner.q : null)?.clone() ?? null, lit: false, type, ph: R() * 6.28 };
        this._mr.set(m, r);
      }
      const motor = m.motor ?? (m.rocket ? m.t < .45 : K && m.t >= K.drop && m.t < K.drop + K.burn);
      if (motor && !r.lit) {
        r.lit = true; r.litT = m.t;
        if (this.near(m.pos, 2500)) { // motor ignition: a small, short hot flash (~0.1 s) and a thin wisp of smoke
          const B = this._v2 ??= new THREE.Vector3(); // particles move with the missile: emit one step back (update() advances them this frame)
          this.glow.emit(B.copy(m.pos).addScaledVector(m.vel, -dt), S.copy(m.vel), { life: IGN.life, size: m.rocket ? 1.8 : IGN.size, grow: IGN.grow, c0: [3.2, 2.7, 1.9, 1], c1: [2.6, 1.1, .3, 0] });
          for (let i = 0; i < IGN.puffs; i++) { S.randomDirection().multiplyScalar(2.5).addScaledVector(m.vel, .7); this.ink(B.copy(m.pos).addScaledVector(S, -dt), S, { life: .45 + R() * .3, size: IGN.puff, grow: 1.6, drag: 1.5, c0: [.95, .95, .97, .5], c1: [.88, .9, .93, 0] }); }
        }
      }
      if (!this.near(m.pos, r.type === 'rkt' ? 900 : 1800)) continue;
      const mesh = meshFor(r.key, r.wid, r.type); cnt[r.key] ??= 0;
      if (cnt[r.key] >= mesh.userData.cap) continue;
      const sp = m.vel.length(), t = m.t;
      if (sp > 1) Q2.setFromUnitVectors(FWD, V.copy(m.vel).divideScalar(sp)); else Q2.copy(r.q ?? Q.identity());
      const q0 = r.q ?? Q2;
      switch (r.type) {
        case 'rkt': Q.copy(Q2).multiply(Q3.setFromAxisAngle(FWD, t * 22)); break;
        case 'ir': Q.copy(q0).slerp(Q2, Math.min(1, t / .3)).multiply(Q3.setFromAxisAngle(FWD, t * 6 + r.ph)); break;
        case 'radar': case 'lr': case 'agm': {
          const drop = K?.drop ?? 0, sag = (r.type === 'lr' ? .16 : .1) * Math.min(1, t / Math.max(drop, .05));
          Q.copy(q0).multiply(Q3.setFromAxisAngle(XAX, sag)); // nose sags while it falls clear
          if (r.lit || t > drop) Q.slerp(Q2, Math.min(1, (t - (r.litT ?? drop)) / (r.type === 'agm' ? .5 : .35)));
          break;
        }
        case 'bomb': case 'gbu': {
          const guided = r.type === 'gbu' && t > (K?.drop ?? 1e9);
          const s = guided ? Math.min(1, .3 + (t - K.drop) * 2.5) : 1 - Math.exp(-t * 1.4);
          Q.copy(q0).slerp(Q2, s);
          const wob = .14 * Math.exp(-t / .9) * Math.sin(t * 9 + r.ph); // fins catch the air: damped pitch/yaw wobble
          E.set(wob, wob * .6 * Math.cos(t * 7), guided ? .0 : t * .35);
          if (guided) { E.x += .03 * Math.sin(t * 13 + r.ph); E.y += .035 * Math.sin(t * 17); } // canard steering corrections
          Q.multiply(Q3.setFromEuler(E));
          break;
        }
      }
      M.compose(m.pos, Q, S.set(1, 1, 1));
      mesh.setMatrixAt(cnt[r.key]++, M);
    }
    for (const k in this.wpnMesh) { const mesh = this.wpnMesh[k], c = cnt[k] || 0; mesh.count = c; mesh.visible = c > 0; if (c) mesh.instanceMatrix.needsUpdate = true; }
  }

  tracers(bullets, camPos) {
    let n = 0, g = 0;
    const m = this._m, q = this._q, s = this._s;
    const fwd = new THREE.Vector3(0, 0, 1);
    for (const b of bullets) {
      if (n >= this.maxTr) break;
      this._v.copy(b.vel).normalize();
      q.setFromUnitVectors(fwd, this._v);
      const d = b.pos.distanceTo(camPos);
      const w = Math.max(1, d / 300);
      if (b.glow && g < 200) {
        const gw = b.w * Math.max(1, d / 130); s.set(gw, gw, b.len); m.compose(b.pos, q, s);
        this.glowMesh.setMatrixAt(g, m); this.glowMesh.instanceColor.setXYZ(g++, b.col[0], b.col[1], b.col[2]);
      }
      const cw = b.glow ? b.w * .35 : b.w; // (a tracer keeps a thin hot core)
      s.set(w * cw, w * cw, b.glow ? b.len * .6 : b.len);
      m.compose(b.pos, q, s);
      this.tracerMesh.setMatrixAt(n, m);
      this.tracerMesh.instanceColor.setXYZ(n, b.col[0], b.col[1], b.col[2]);
      n++;
    }
    this.glowMesh.count = g; this.glowMesh.visible = g > 0;
    if (g) { this.glowMesh.instanceMatrix.needsUpdate = true; this.glowMesh.instanceColor.needsUpdate = true; }
    this.tracerMesh.count = n; this.tracerMesh.visible = n > 0; // (an empty instanced draw is still a draw call)
    this.tracerMesh.instanceMatrix.needsUpdate = true;
    this.tracerMesh.instanceColor.needsUpdate = true;
  }

  muzzle(p, v, k = 1) {
    this.glow.emit(p, v, { life: .05, size: 6 * k, c0: [3, 2.2, 1, 1], c1: [2, 1, .3, 0] });
  }

  // Smoke that becomes hard-edged ink puffs in the anime style.
  ink(p, v, o) { if (this.anime) this.toon.emit(p, v, { ...o, size: o.size * .8, c0: [o.c0[0], o.c0[1], o.c0[2], 1], c1: [o.c1[0], o.c1[1], o.c1[2], 0] }); else this.smoke.emit(p, v, o); }

  // Anime explosion: a white-hot flash card, a crown of banded toon fire that holds (high drag),
  // charcoal ink smoke that erodes, gold sparks, a few additive cores (the only part that blooms)
  // and a hard-edged flat ring. About 45% fewer particles than the classic burst.
  explosionToon(p, v, big) {
    const V = new THREE.Vector3(), R = Math.random, k = this.farK(p);
    const nFire = Math.round(16 * big * k), nSmoke = Math.round(12 * big * k), nSpark = Math.round(16 * big * k), nCore = Math.max(1, Math.round(8 * big * k));
    for (let i = 0; i < nFire; i++) {
      V.randomDirection().multiplyScalar(25 + R() * 55 * big).addScaledVector(v, .5);
      this.toon.emit(p, V, { life: .55 + R() * .45, size: 12 * big + R() * 12 * big, grow: 26 * big, drag: 3.5, hot: 1, c0: [1, .8, .28, 1], c1: [.62, .07, .09, 0] });
    }
    for (let i = 0; i < nSmoke; i++) {
      V.randomDirection().multiplyScalar(10 + R() * 35).addScaledVector(v, .4);
      this.toon.emit(p, V, { life: 1.8 + R() * 1.6, size: 9 * big + R() * 5, grow: 9, drag: 1.3, grav: -2, c0: [.17, .14, .19, 1], c1: [.34, .34, .4, 0] });
    }
    for (let i = 0; i < nSpark; i++) {
      V.randomDirection().multiplyScalar(60 + R() * 90).addScaledVector(v, .6);
      this.glow.emit(p, V, { life: .8 + R() * .7, size: 2.6, drag: .6, grav: 30, c0: [3.2, 2.3, .7, 1], c1: [1.2, .4, .08, 0] });
    }
    for (let i = 0; i < nCore; i++) {
      V.randomDirection().multiplyScalar(8 + R() * 20 * big).addScaledVector(v, .5);
      this.glow.emit(p, V, { life: .22 + R() * .2, size: 10 * big + R() * 10, grow: 30 * big, drag: 3, c0: [4, 3.5, 2.6, 1], c1: [2.2, .8, .2, 0] });
    }
    this.glow.emit(p, v.clone().multiplyScalar(.3), { life: .1, size: 120 * big, grow: 240, c0: [4.5, 4.2, 3.8, 1], c1: [3, 2, 1, .2] });
    const sw = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.5, 1.15), transparent: true, opacity: .8, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    sw.position.copy(p); sw.userData = { t: 0, big, ring: true }; this.scene.add(sw); this.shockwaves.push(sw);
    this.light.position.copy(p); this.light.intensity = 4e5 * big;
  }

  explosion(p, v, big = 1) {
    if (this.anime) return this.explosionToon(p, v, big);
    const V = new THREE.Vector3(), k = this.farK(p);
    for (let i = 0; i < 40 * big * k; i++) {
      V.randomDirection().multiplyScalar(20 + Math.random() * 60 * big).addScaledVector(v, .5);
      this.glow.emit(p, V, { life: .5 + Math.random() * .6, size: 18 * big + Math.random() * 20, grow: 40 * big, drag: 2.5, c0: [3, 1.8, .6, 1], c1: [1.2, .25, .05, 0] });
    }
    for (let i = 0; i < 30 * big * k; i++) {
      V.randomDirection().multiplyScalar(10 + Math.random() * 40).addScaledVector(v, .4);
      this.smoke.emit(p, V, { life: 2.5 + Math.random() * 2.5, size: 20 * big, grow: 22, drag: 1.2, grav: -2, c0: [.18, .16, .15, .85], c1: [.45, .45, .47, 0] });
    }
    for (let i = 0; i < 26 * big * k; i++) { // debris with burning trails
      V.randomDirection().multiplyScalar(60 + Math.random() * 90).addScaledVector(v, .6);
      this.glow.emit(p, V, { life: 1 + Math.random(), size: 3, drag: .6, grav: 30, c0: [3, 2, 1, 1], c1: [1, .3, .1, 0] });
    }
    this.glow.emit(p, v.clone().multiplyScalar(.3), { life: .25, size: 140 * big, grow: 200, c0: [4, 3.5, 3, 1], c1: [2, 1, .4, 0] });
    const sw = new THREE.Mesh(this.shockGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.3, 1.1), transparent: true, opacity: .5, depthWrite: false, blending: THREE.AdditiveBlending }));
    sw.position.copy(p); sw.userData = { t: 0, big }; this.scene.add(sw); this.shockwaves.push(sw);
    this.light.position.copy(p); this.light.intensity = 4e5 * big;
  }

  // ---------- wrecks ----------
  // Kill: a torn-off wing tumbles away from the side that lost it; a breakup is handled by debris() on explode.
  wreckFx(p, e) {
    if (e.mode !== 'wing') return;
    const tip = p.info.wingtips?.find(w => Math.sign(w.x) === e.side) ?? new THREE.Vector3(e.side * 5, 0, -1);
    const span = Math.abs(tip.x) * .75, chord = Math.max(1.5, (p.info.length || 12) * .2);
    const pos = this.worldOf(p, new THREE.Vector3(tip.x * .55, 0, tip.z * .5), new THREE.Vector3());
    const vel = new THREE.Vector3(e.side * 14, 6, -10).applyQuaternion(p.q).add(p.vel);
    this.addDebris(pos, vel, p.q, [span, .18, chord], 0x8d939b, 2.2, .0025, true);
  }
  // Chunks of a jet flung out by a breakup or an impact: plates and boxes that tumble, slow in the air,
  // fall, trail fire and smoke, and burst into dust when they hit the ground.
  debris(p, n, ground) {
    const R = Math.random, L = p.info.length || 12, base = p.vel.clone().multiplyScalar(ground ? .1 : .6);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(25 + R() * (ground ? 35 : 55)).add(base);
      if (ground) v.y = Math.abs(v.y) + 15;
      const big = i === 0 && !ground, sz = big ? [L * .2, L * .12, L * .45] : [L * (.04 + R() * .1), L * (.02 + R() * .04), L * (.05 + R() * .14)];
      this.addDebris(p.pos.clone(), v, p.q, sz, i % 3 ? 0x3b3f45 : 0x7d838b, big ? 1.5 : 4 + R() * 6, big ? .0015 : .004 + R() * .006, R() < .6);
    }
  }
  addDebris(pos, vel, q, [w, h, d], col, spin, cd, burn) {
    this.debrisMats ??= new Map(); this.debrisGeo ??= new THREE.BoxGeometry(1, 1, 1);
    if (!this.debrisMats.has(col)) this.debrisMats.set(col, new THREE.MeshStandardMaterial({ color: col, metalness: .4, roughness: .6 }));
    if ((this.debrisList ??= []).length > 48) { const o = this.debrisList.shift(); this.scene.remove(o.mesh); }
    const mesh = new THREE.Mesh(this.debrisGeo, this.debrisMats.get(col));
    mesh.scale.set(w, h, d); mesh.position.copy(pos); mesh.quaternion.copy(q);
    this.scene.add(mesh);
    const w3 = new THREE.Vector3().randomDirection().multiplyScalar(spin);
    this.debrisList.push({ mesh, vel: vel.clone(), w: w3, cd, burn, t: 0, life: 14 });
  }
  updateDebris(dt) {
    if (!this.debrisList?.length) return;
    const S = this._s, R = Math.random, Q = this._q;
    for (const o of this.debrisList) {
      o.t += dt; const m = o.mesh, sp = o.vel.length();
      o.vel.multiplyScalar(1 / (1 + o.cd * sp * dt)); o.vel.y -= 18 * dt;
      m.position.addScaledVector(o.vel, dt);
      const wl = o.w.length(); if (wl > 1e-3) { Q.setFromAxisAngle(S.copy(o.w).divideScalar(wl), wl * dt); m.quaternion.premultiply(Q); }
      if (o.burn && o.t < 6 && this.near(m.position, 4000)) {
        this.glow.emit(m.position, S.copy(o.vel).multiplyScalar(.2), { life: .3, size: 4 + 3 * R(), grow: 6, c0: [3, 1.5, .5, 1], c1: [1, .25, 0, 0] });
        if (R() < .6) this.ink(m.position, S.randomDirection().multiplyScalar(2), { life: 2, size: 3, grow: 7, c0: [.14, .14, .15, .7], c1: [.45, .45, .47, 0] });
      }
      const gh = this.groundH ? this.groundH(m.position.x, m.position.z) : -1e9;
      if (m.position.y < gh + .5) {
        o.life = 0;
        if (this.near(m.position, 4000)) {
          for (let i = 0; i < 4; i++) this.ink(m.position, S.randomDirection().multiplyScalar(8).setY(4 + R() * 8), { life: 2.2, size: 4, grow: 6, drag: 1.5, c0: [.55, .5, .42, .7], c1: [.7, .66, .6, 0] });
          if (o.burn) this.glow.emit(m.position, S.set(0, 6, 0), { life: .4, size: 10, grow: 14, c0: [3, 1.6, .5, 1], c1: [1, .2, 0, 0] });
        }
      }
      if (o.t > o.life) o.life = 0;
      if (o.life <= 0) this.scene.remove(m);
    }
    this.debrisList = this.debrisList.filter(o => o.life > 0);
  }
  // Where a jet hit the ground: a fire that dies down under a rising, wind-leaning smoke column.
  crashSite(pos) {
    (this.sites ??= []).push({ pos: pos.clone(), t: 0, life: 16 });
    if (this.sites.length > 6) this.sites.shift();
  }
  updateSites(dt) {
    if (!this.sites?.length) return;
    const S = this._s, V = this._v, R = Math.random;
    for (const c of this.sites) {
      c.t += dt; if (!this.near(c.pos, 7000)) continue;
      const k = 1 - c.t / c.life;
      if (R() < dt * 14 * k) this.smoke.emit(V.copy(c.pos).add(S.set((R() - .5) * 8, 0, (R() - .5) * 8)), S.set(3 + R() * 2, 14 + R() * 8, 1), { life: 7, size: 12, grow: 9, drag: .2, c0: [.12, .11, .11, .75 * k], c1: [.42, .42, .44, 0] });
      if (c.t < 7 && R() < dt * 20) this.glow.emit(V.copy(c.pos).add(S.set((R() - .5) * 10, R() * 2, (R() - .5) * 10)), S.set(0, 8 + R() * 6, 0), { life: .5, size: 7 + R() * 6, grow: 6, c0: [3, 1.5, .4, 1], c1: [1, .2, 0, 0] });
    }
    this.sites = this.sites.filter(c => c.t < c.life);
  }

  hit(p, v) {
    const V = new THREE.Vector3();
    for (let i = 0; i < 6; i++) { V.randomDirection().multiplyScalar(30).addScaledVector(v, .8); this.glow.emit(p, V, { life: .25, size: 2.5, c0: [3, 2.6, 1.5, 1], c1: [2, .8, .2, 0] }); }
    this.glow.emit(p, v, { life: .08, size: 10, c0: [3, 3, 2, 1], c1: [2, 1, .3, 0] });
  }

  update(dt, cam) {
    this._cam = cam.position;
    this.updateChaff(dt); this.updateDebris(dt); this.updateSites(dt);
    this.smoke.mat.uniforms.uScale.value = this.glow.mat.uniforms.uScale.value = view.h / (2 * Math.tan(cam.fov * Math.PI / 360));
    this.smoke.update(dt); this.glow.update(dt); this.mist.mat.uniforms.uScale.value = this.glow.mat.uniforms.uScale.value; this.mist.update(dt);
    if (this.anime) { this.toon.mat.uniforms.uScale.value = this.glow.mat.uniforms.uScale.value; this.toon.update(dt); this.ribbons.update(dt, cam); }
    this.light.intensity *= Math.pow(0.001, dt);
    for (const s of this.shockwaves) {
      s.userData.t += dt; const f = s.userData.t / .7;
      if (s.userData.ring) { // flat camera-facing ring: ease-out growth, opacity stepped on twos
        const fq = Math.min(1, Math.floor(s.userData.t * 12) / 12 / .7);
        s.quaternion.copy(cam.quaternion); s.scale.setScalar(4 + (1 - (1 - f) ** 3) * 75 * s.userData.big); s.material.opacity = .8 * (1 - fq);
        if (f >= 1) { this.scene.remove(s); s.material.dispose(); }
        continue;
      }
      s.scale.setScalar(5 + f * 160 * s.userData.big); s.material.opacity = .45 * (1 - f) ** 2;
      if (f >= 1) { this.scene.remove(s); s.material.dispose(); }
    }
    this.shockwaves = this.shockwaves.filter(s => s.userData.t < .7);
  }
}
