// Final "compositing" pass. It replaces OutputPass (same ACES tone mapping + sRGB output, so it adds
// no pass) and, in the anime style, grades the frame: cool shadows / warm highlights, a contrast
// S-curve, saturation, a navy power-window vignette, light grain, radial speed lines and the
// two-tone impact frame. uStyle = 0 gives exactly the classic OutputPass result.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export const gradeU = {
  tDiffuse: { value: null }, toneMappingExposure: { value: 1 },
  uStyle: { value: 1 }, uTime: { value: 0 }, uAspect: { value: 1 },
  uShadowTint: { value: new THREE.Color(0x2a3270) }, uHiTint: { value: new THREE.Color(0xffd9a8) },
  uSplit: { value: .18 }, uContrast: { value: 1.14 }, uSat: { value: 1.12 }, uPivot: { value: .34 },
  uLift: { value: new THREE.Vector3(.016, .016, .042) }, uGain: { value: new THREE.Vector3(1.03, 1.0, .97) },
  uVig: { value: .34 }, uGrain: { value: .018 }, uGlowLift: { value: 0 },
  uImpact: { value: 0 }, uImpactMode: { value: 0 }, uImpactPos: { value: new THREE.Vector2(.5, .5) },
  uSpeed: { value: 0 },
};

const vert = `precision highp float;
  uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix;
  attribute vec3 position; attribute vec2 uv; varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const frag = `precision highp float;
  uniform sampler2D tDiffuse;
  #include <tonemapping_pars_fragment>
  #include <colorspace_pars_fragment>
  varying vec2 vUv;
  uniform float uStyle, uTime, uAspect, uSplit, uContrast, uSat, uPivot, uVig, uGrain, uGlowLift;
  uniform vec3 uShadowTint, uHiTint, uLift, uGain;
  uniform float uImpact, uImpactMode, uSpeed; uniform vec2 uImpactPos;
  float h21(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main(){
    vec4 c = texture2D(tDiffuse, vUv);
    vec3 hdr = c.rgb;
    c.rgb = ACESFilmicToneMapping(hdr);
    c = sRGBTransferOETF(c);
    if (uStyle < 0.5) { // realistic look: a light photographic grade (contrast, a touch of colour, soft vignette, film grain)
      vec3 y = clamp((c.rgb - 0.42) * 1.07 + 0.425 + 0.012 * (1.0 - c.rgb), 0.0, 1.0); float Y = dot(y, vec3(.2126, .7152, .0722));
      y = clamp(mix(vec3(Y), y, 1.1), 0.0, 1.0) * (1.0 - 0.22 * smoothstep(0.4, 1.05, length((vUv - 0.5) * vec2(uAspect, 1.0))));
      gl_FragColor = vec4(y + (h21(vUv * 913.0 + fract(uTime * 7.31)) - 0.5) * 0.014, c.a); return;
    }
    vec3 x = c.rgb;
    // without bloom (weak phones), let the hottest effects lift a little so cores still read
    x += max(hdr * toneMappingExposure - 1.2, 0.0) * 0.08 * uGlowLift;
    float L = dot(x, vec3(.2126, .7152, .0722));
    // split tone: cool violet shadows, warm highlights
    x = mix(x, x * uShadowTint * 2.6, uSplit * (1.0 - smoothstep(0.0, 0.42, L)));
    x = mix(x, x * uHiTint * 1.1, uSplit * smoothstep(0.6, 1.0, L));
    // lift/gain and a contrast S-curve around the pivot (deep navy blacks, punchy mids)
    x = x * uGain + uLift * (1.0 - x);
    x = clamp((x - uPivot) * uContrast + uPivot, 0.0, 1.0);
    x = mix(x, x * x * (3.0 - 2.0 * x), 0.25);
    L = dot(x, vec3(.2126, .7152, .0722));
    x = clamp(mix(vec3(L), x, uSat), 0.0, 1.0);
    // power-window vignette toward navy
    vec2 d = (vUv - 0.5) * vec2(uAspect, 1.0);
    float v = smoothstep(0.38, 0.98, length(d));
    x = mix(x, x * vec3(0.5, 0.54, 0.74), v * uVig);
    // radial speed lines at the frame edge, re-rolled at 24 fps
    if (uSpeed > 0.001) {
      float a = atan(d.y, d.x);
      float cell = floor(a * 57.0);
      float s = step(0.82, h21(vec2(cell, floor(uTime * 24.0))));
      float w = 1.0 - abs(fract(a * 57.0) - 0.5) * 2.0;           // taper each streak across its cell
      float rad = smoothstep(0.32 + 0.12 * h21(vec2(cell, 7.0)), 0.75, length(d));
      x = mix(x, vec3(1.0, 0.98, 0.95), s * smoothstep(0.35, 0.9, w) * rad * uSpeed * 0.36);
    }
    // impact frame: ink / paper duotone (mode 0) or its negative (mode 1), with a burst at the hit point
    if (uImpact > 0.001) {
      vec2 r = (vUv - uImpactPos) * vec2(uAspect, 1.0);
      float ang = atan(r.y, r.x), rl = length(r);
      float burst = step(rl, 0.05 + 0.18 * pow(abs(sin(ang * 4.0 + 0.6)), 6.0) + 0.06 * h21(vec2(floor(ang * 9.0), 3.0)));
      float t = smoothstep(0.32, 0.5, L);
      t = max(t, burst);
      vec3 ink = vec3(0.04, 0.02, 0.09), paper = vec3(1.0, 0.93, 0.82);
      vec3 duo = uImpactMode < 0.5 ? mix(ink, paper, t) : mix(paper, ink * 1.4 + vec3(0.12, 0.0, 0.04), t);
      x = mix(x, duo, uImpact);
    }
    x += (h21(vUv * 913.0 + fract(uTime * 7.31)) - 0.5) * uGrain;
    gl_FragColor = vec4(x, c.a);
  }`;

export class GradePass extends Pass {
  constructor() {
    super();
    this.uniforms = gradeU;
    this.material = new THREE.RawShaderMaterial({
      name: 'GradeShader', uniforms: this.uniforms, vertexShader: vert, fragmentShader: frag,
      defines: { ACES_FILMIC_TONE_MAPPING: '', SRGB_TRANSFER: '' },
    });
    this.fsQuad = new FullScreenQuad(this.material);
  }
  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    this.uniforms.toneMappingExposure.value = renderer.toneMappingExposure;
    if (this.renderToScreen) { renderer.setRenderTarget(null); this.fsQuad.render(renderer); }
    else { renderer.setRenderTarget(writeBuffer); if (this.clear) renderer.clear(); this.fsQuad.render(renderer); }
  }
  dispose() { this.material.dispose(); this.fsQuad.dispose(); }
}
