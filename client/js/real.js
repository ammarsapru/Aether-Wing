// Realistic look (Settings: Anime style off). Everything here is render side only: nothing changes game logic.
//   WEATHER       : which stages are wet, rainy or overcast
//   wetU          : how wet the aircraft are (shared by every skin material)
//   bakeSky       : the stage's own sky, sun, clouds and ground colour baked into an HDR environment map
//   wetSurface    : wet paving, puddles that mirror the sky, rain ripples
//   Rain          : rain streaks, moved entirely in the vertex shader
//   LampStreaks   : reflections of the runway lamps on wet paving
//   MotionBlurPass: camera motion blur from the depth buffer; nearby aircraft are blurred by their own motion
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { toonOn } from './materials.js?v=133';
import { Q } from './quality.js?v=133';

// Safety net for every lit surface: the scene is drawn to half-float targets (largest value 65504). A sun glint on a very
// smooth surface can pass that and become infinity, and bloom then smears it into a black box. Cap it, and drop NaN.
// CLEAN is used here, by the motion blur, by bloom's first step and by the final grade, so no bad pixel can spread.
export const CLEAN = `float cln(float x){ return x >= 0.0 ? (x < 60.0 ? x : 60.0) : 0.0; } vec3 clean(vec3 c){ return vec3(cln(c.r), cln(c.g), cln(c.b)); }`;
THREE.ShaderChunk.common += '\n' + CLEAN + '\n';
THREE.ShaderChunk.opaque_fragment += '\ngl_FragColor.rgb = clean(gl_FragColor.rgb);\n';
export function guardBloom(bloom) {
  const m = bloom.materialHighPassFilter, a = m.fragmentShader; m.fragmentShader = a.replace('void main()', CLEAN + '\nvoid main()').replace(/(vec4 texel = texture2D\( ?tDiffuse, vUv ?\);)/, '$1 texel.rgb = clean(texel.rgb);');
  if (!m.fragmentShader.includes('clean(texel')) console.error('bloom guard not applied'); m.needsUpdate = true;
}

export const isReal = () => toonOn.value < .5;
export const wetU = { value: 0 };
// wet: 0..1 ground and airframe wetness, rain: 0..1 density, deck: cloud deck painted on the sky dome
export const WEATHER = {
  valley: { wet: 1, rain: 1, deck: { cover: .36, scale: .8, lit: 0x9aa6b6, shade: 0x2c3544, dark: 1 } },
  highland: { wet: .85, rain: .55 },
  neon: { wet: 1, rain: .8 },
  london: { wet: .7, rain: 0 },
  fjord: { wet: .35, rain: 0 },
};
export const weatherOf = id => (isReal() && WEATHER[id]) || { wet: 0, rain: 0 };

// ---------- sky lighting ----------
export function bakeSky(renderer, world) {
  const pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene(), sky = world.skyMesh.clone();
  sky.position.set(0, 0, 0);
  if (isReal()) {
    // the lower half of the map is the stage's ground (or sea), so bellies pick up its colour
    const g = new THREE.Color(0, 0, 0), c = world.gcol, H = world.hgrid; let n = 0, sea = 0;
    if (c) for (let i = 0; i < H.length; i += 37) { if (H[i] < 0) { sea++; continue; } g.r += c[i * 3]; g.g += c[i * 3 + 1]; g.b += c[i * 3 + 2]; n++; }
    if (n) g.multiplyScalar(1 / n);
    const P = world.pal; g.lerp(new THREE.Color(P.water?.deep ?? 0x1a3548), sea / Math.max(1, sea + n));
    g.multiplyScalar(.35 + .65 * Math.min(1, (P.sunInt ?? 2.3) * .4)).lerp(new THREE.Color(P.fog), .22);
    const m = sky.material = sky.material.clone();
    Object.assign(m.uniforms, { uSun: world.skyMesh.material.uniforms.uSun, uToon: toonOn, uGround: { value: g } });
    m.defines = { ...(m.defines ?? {}), ENVMAP: 1 };
  }
  s.add(sky);
  const t = pm.fromScene(s, 0, .1, 100000).texture; pm.dispose();
  return t;
}

// ---------- wet paving ----------
export function wetSurface(mat, wet) {
  if (!wet) return mat;
  const uT = mat.userData.uT = { value: 0 };
  mat.onBeforeCompile = sh => {
    sh.uniforms.uWetG = { value: wet }; sh.uniforms.uT = uT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWp; uniform float uWetG, uT; float gPud = 0.0;
float wh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wh(i), wh(i + vec2(1, 0)), f.x), mix(wh(i + vec2(0, 1)), wh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec2 q = vWp.xz; float n = wn(q * .055) * .55 + wn(q * .21) * .3 + wn(q * .9) * .15;
  gPud = smoothstep(.5, .6, n) * uWetG; diffuseColor.rgb *= mix(1.0, .5, uWetG) * mix(.92, 1.06, wn(q * 2.3)) * mix(1.0, .6, gPud); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, .34, uWetG), .16, gPud);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ // rain rings on the standing water, near the camera
  vec2 c = vWp.xz * 1.6, id = floor(c), f = fract(c) - .5; float r = wh(id), t = fract(uT * 1.3 + r), l = length(f);
  float ring = sin((l - t * .5) * 50.0) * smoothstep(.07, .0, abs(l - t * .5)) * (1.0 - t) * gPud * (1.0 - smoothstep(20.0, 70.0, length(vViewPosition)));
  normal = normalize(normal + mat3(viewMatrix) * vec3(f.x, 0.0, f.y) / max(l, .05) * ring * .22); }`);
  };
  mat.customProgramCacheKey = () => 'wetSurface';
  return mat;
}

// ---------- rain ----------
export class Rain {
  constructor(scene, k) {
    this.k = k; this.v = new THREE.Vector3(); this.last = null;
    const n = 7000, box = 70, p = new Float32Array(n * 6), e = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const a = [Math.random() * box, Math.random() * box, Math.random() * box]; p.set(a, i * 6); p.set(a, i * 6 + 3); e[i * 2 + 1] = 1; }
    const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(e, 1));
    this.n = n;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uOff: { value: new THREE.Vector3() }, uRel: { value: new THREE.Vector3() }, uA: { value: .3 }, uCol: { value: new THREE.Color(.62, .7, .8) } },
      vertexShader: `attribute float aEnd; uniform vec3 uOff, uRel; varying float vA;
        void main(){ vec3 q = mod(position + uOff, 70.0) - 35.0; float d = length(q); vA = (1.0 - smoothstep(16.0, 34.0, d)) * smoothstep(4.0, 10.0, d) * (1.0 - .8 * aEnd);
          gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + q + uRel * aEnd, 1.0); }`,
      fragmentShader: 'uniform float uA; uniform vec3 uCol; varying float vA; void main(){ gl_FragColor = vec4(uCol, vA * uA); }',
    });
    this.mesh = new THREE.LineSegments(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; scene.add(this.mesh);
    this.off = new THREE.Vector3();
  }
  update(dt, cam, top) {
    const f = 1 - THREE.MathUtils.smoothstep(cam.position.y, top - 350, top); // no rain above the clouds
    this.mesh.visible = f > .02 && Q.name !== 'low'; if (!this.last) this.last = cam.position.clone();
    const U = this.mat.uniforms, d = this.v.copy(cam.position).sub(this.last); this.last.copy(cam.position);
    if (d.length() > 60) d.set(0, 0, 0); // camera cut
    this.off.x += 5 * dt - d.x; this.off.y += -11 * dt - d.y; this.off.z += 3 * dt - d.z;
    for (const k of 'xyz') this.off[k] = ((this.off[k] % 70) + 70) % 70;
    U.uOff.value.copy(this.off); U.uA.value = .24 * f;
    if (dt > 0) U.uRel.value.set(-5, 11, -3).addScaledVector(d, 1 / dt).multiplyScalar(1 / 70).clampLength(.15, 1.5);
    this.geo.setDrawRange(0, 2 * Math.floor(this.n * this.k * (Q.name === 'high' ? 1 : .5)));
  }
}

// ---------- runway lamp reflections ----------
// lamps: [[x, y, z, THREE.Color], ...] local to the base. One quad each, lying on the paving from the lamp toward the viewer.
export function lampStreaks(lamps, wet) {
  const g = new THREE.InstancedBufferGeometry(), b = new THREE.PlaneGeometry(1, 1); g.index = b.index; g.setAttribute('position', b.attributes.position);
  const p = new Float32Array(lamps.length * 3), c = new Float32Array(lamps.length * 3);
  lamps.forEach((l, i) => { p.set([l[0], l[1], l[2]], i * 3); c.set([l[3].r, l[3].g, l[3].b], i * 3); });
  g.setAttribute('iPos', new THREE.InstancedBufferAttribute(p, 3)); g.setAttribute('iCol', new THREE.InstancedBufferAttribute(c, 3)); g.instanceCount = lamps.length;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uK: { value: wet } },
    vertexShader: `attribute vec3 iPos, iCol; varying vec3 vC; varying vec2 vU;
      void main(){ vec3 w = (modelMatrix * vec4(iPos, 1.0)).xyz, t = cameraPosition - w; float D = length(t.xz); vec2 d = t.xz / max(D, .01);
        float h = max(t.y, .5), L = min(D * .8, 3.0 + 1.6 * D / (h + 1.0)); vU = vec2(position.x * 2.0, position.y + .5); vC = iCol * (1.0 - smoothstep(900.0, 2600.0, D)) * (.25 + .75 * smoothstep(12.0, 60.0, D));
        w.xz += d * vU.y * L + vec2(-d.y, d.x) * position.x * (1.0 + D * .004); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: 'uniform float uK; varying vec3 vC; varying vec2 vU; void main(){ float a = exp(-vU.x * vU.x * 5.0) * smoothstep(0.0, .05, vU.y) * pow(1.0 - vU.y, 1.8); gl_FragColor = vec4(vC * a * uK * .85, 1.0); }',
  }));
  m.frustumCulled = false; m.renderOrder = 1; return m;
}

// ---------- motion blur ----------
const NS = 4; // aircraft that keep their own motion
export class MotionBlurPass extends Pass {
  constructor() {
    super();
    this.prevView = new THREE.Matrix4(); this.prevProj = new THREE.Matrix4(); this.prevPos = new THREE.Vector3(); this.has = false; this.cam = null;
    this.mat = new THREE.ShaderMaterial({
      defines: { TAPS: 10 }, depthTest: false, depthWrite: false,
      uniforms: { tC: { value: null }, tD: { value: null }, uIP: { value: new THREE.Matrix4() }, uRe: { value: new THREE.Matrix4() }, uShut: { value: 0 }, uPix: { value: new THREE.Vector2() },
        uS: { value: Array.from({ length: NS }, () => new THREE.Vector4(0, 0, 0, 0)) }, uV: { value: Array.from({ length: NS }, () => new THREE.Vector3()) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `${CLEAN} uniform sampler2D tC, tD; uniform mat4 uIP, uRe; uniform float uShut; uniform vec2 uPix; uniform vec4 uS[${NS}]; uniform vec3 uV[${NS}]; varying vec2 vUv;
        vec3 vpos(vec2 u){ vec4 p = uIP * vec4(vec3(u, texture2D(tD, u).r) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
        void main(){
          vec4 c0 = texture2D(tC, vUv); c0.rgb = clean(c0.rgb); vec3 p = vpos(vUv), q = p;
          bool own = distance(p, uS[0].xyz) < uS[0].w;
          for (int i = 0; i < ${NS}; i++) if (distance(p, uS[i].xyz) < uS[i].w) { q = p - uV[i]; break; } // this pixel is an aircraft: take off its own motion
          vec4 o = uRe * vec4(q, 1.0); if (o.w <= 0.0) { gl_FragColor = c0; return; }
          vec2 v = (vUv - (o.xy / o.w * .5 + .5)) * uShut; float l = length(v); v *= min(1.0, .045 / max(l, 1e-6));
          if (length(v / uPix) < .75) { gl_FragColor = c0; return; }
          float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
          vec3 s = c0.rgb; float w = 1.0;
          for (int i = 0; i < TAPS; i++) { vec2 u = vUv + v * ((float(i) + .5 + j) / float(TAPS) - .5); if (u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0) continue;
            if (!own && distance(vpos(u), uS[0].xyz) < uS[0].w) continue; // the followed jet does not smear into the background
            s += min(clean(texture2D(tC, u).rgb), vec3(12.0)); w += 1.0; }
          gl_FragColor = vec4(s / w, c0.a);
        }`,
    });
    this.fsQuad = new FullScreenQuad(this.mat);
    this.still = matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  }
  // called once a frame before composer.render; battle null = no blur
  prepare(battle, dt) {
    this.enabled = false;
    if (!battle || !isReal() || !Q.mblur || this.still || !(dt > 0) || battle.paused) { this.has = false; return; }
    const cam = battle.camera, U = this.mat.uniforms; cam.updateMatrixWorld();
    const P = battle.specTarget ?? battle.player, moved = cam.position.distanceTo(this.prevPos);
    if (this.has && moved < 25 + 900 * dt) {
      this.enabled = true;
      if (this.mat.defines.TAPS !== Q.mblur) { this.mat.defines.TAPS = Q.mblur; this.mat.needsUpdate = true; }
      U.uIP.value.copy(cam.projectionMatrixInverse);
      U.uRe.value.copy(cam.matrixWorld).premultiply(this.prevView).premultiply(this.prevProj);
      U.uShut.value = Math.min(1, 1 / 110 / dt); // a 1/110 s shutter whatever the frame rate
      const near = battle.planes.filter(p => p !== P && p.mesh.visible).sort((a, b) => a.pos.distanceToSquared(cam.position) - b.pos.distanceToSquared(cam.position)).slice(0, NS - 1);
      [P, ...near].forEach((p, i) => { const v = U.uV.value[i], s = U.uS.value[i], l = p.info.length || 12;
        const o = p._mbPos; if (o) v.copy(p.pos).sub(o).transformDirection(cam.matrixWorldInverse).multiplyScalar(p.pos.distanceTo(o)); else v.set(0, 0, 0);
        const c = this._c ??= new THREE.Vector3(); c.copy(p.pos).applyMatrix4(cam.matrixWorldInverse); s.set(c.x, c.y, c.z, p.mesh.visible ? l * .72 : 0); });
      for (let i = near.length + 1; i < NS; i++) U.uS.value[i].w = 0;
    }
    for (const p of battle.planes) (p._mbPos ??= new THREE.Vector3()).copy(p.pos);
    this.prevView.copy(cam.matrixWorldInverse); this.prevProj.copy(cam.projectionMatrix); this.prevPos.copy(cam.position); this.has = true;
  }
  render(renderer, writeBuffer, readBuffer) {
    const U = this.mat.uniforms; U.tC.value = readBuffer.texture; U.tD.value = readBuffer.depthTexture; U.uPix.value.set(1 / readBuffer.width, 1 / readBuffer.height);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.fsQuad.render(renderer);
  }
  dispose() { this.mat.dispose(); this.fsQuad.dispose(); }
}
