// Graphics quality presets (render side only: nothing here may change game logic).
// Every module reads the live preset from Q, so switching in Settings applies without a reload
// (terrain / scenery culling picks it up on the next frame, plane LOD thresholds immediately).
//   dprCap / dprMin : device-pixel-ratio cap and the floor the adaptive scaler (dynScale) may reach
//   msaa            : samples of the HDR scene target (0 = off)
//   bloom           : UnrealBloom pass (the grade lifts hot cores a little when it is off)
//   shadows         : hangar shadow map (battles never use shadows)
//   particles       : share of cosmetic particles that are emitted (pools are also capped by it)
//   lodNear/lodMid  : on-screen aircraft length in px above which the full (near) / simplified (mid)
//                     model is drawn; below lodMid the far low-poly instanced model is used
//   terrainLod      : distant terrain chunks drawn at half / quarter resolution
//   cull            : scenery props are dropped beyond cull × their size (m) from the camera
//   ptLight         : explosion point light (one extra light in every lit shader)
//   lodInk          : anime ink outline on mid / far aircraft too (instanced; near planes always have it)
//   mblur           : motion blur samples in the realistic look (0 = off)
//   extra           : extra instanced trees and rocks in the realistic look, × the stage's tree count
//   terrTex / bakeMs: baked 25 m ground texture with forest canopy on stages that opt in (world.js TerrainTex), and
//                     its per-frame bake budget in ms while it refines; off on low (100 m vertex colours)
import * as THREE from 'three';

export const PRESETS = {
  high: { name: 'high', dprCap: 2, dprMin: 1, msaa: 4, bloom: true, shadows: true, particles: 1, lodNear: 40, lodMid: 10, terrainLod: false, cull: 900, ptLight: true, lodInk: true, mblur: 10, extra: 1.6, terrTex: true, bakeMs: 3 },
  medium: { name: 'medium', dprCap: 1.5, dprMin: 1, msaa: 2, bloom: true, shadows: true, particles: .7, lodNear: 60, lodMid: 14, terrainLod: true, cull: 500, ptLight: true, lodInk: false, mblur: 6, extra: .6, terrTex: true, bakeMs: 2 },
  low: { name: 'low', dprCap: 1, dprMin: .7, msaa: 0, bloom: false, shadows: false, particles: .4, lodNear: 90, lodMid: 20, terrainLod: true, cull: 300, ptLight: false, lodInk: false, mblur: 0, extra: 0, terrTex: false, bakeMs: 0 },
};
export const Q = { ...PRESETS.high };
export function setQuality(name) { Object.assign(Q, PRESETS[name] || PRESETS.high); return Q; }

// First-launch device probe: GPU string heuristics plus a short fill-rate test (~0.1 s).
export function probeQuality(renderer) {
  const gl = renderer.getContext();
  let gpu = '';
  try { const ext = gl.getExtension('WEBGL_debug_renderer_info'); gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch { }
  const touch = matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window;
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  let score = touch ? 1 : 2; // 0 low, 1 medium, 2 high
  if (/swiftshader|llvmpipe|software|microsoft basic/i.test(gpu)) score = 0;
  else if (/mali-[gt][0-9]{1,2}\b|mali-4|adreno \(tm\) [2-5][0-9]{2}|adreno \(tm\) 6[0-3][0-9]|powervr|sgx|videocore/i.test(gpu)) score = 0;
  else if (/intel/i.test(gpu) && !/arc|iris xe/i.test(gpu)) score = Math.min(score, 1);
  if (mem <= 2 || cores <= 2) score = 0;
  // fill test: a fullscreen shader into a 512² target, synced with readPixels
  let ms = 0;
  try { ms = fillTest(renderer); } catch { }
  if (ms > 40) score = 0; else if (ms > 14) score = Math.min(score, 1);
  return { quality: ['low', 'medium', 'high'][score], gpu, ms: +ms.toFixed(1), touch };
}
function fillTest(renderer) {
  const rt = new THREE.WebGLRenderTarget(512, 512);
  const mat = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 } }, vertexShader: 'void main(){ gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }',
    fragmentShader: 'uniform float t; void main(){ vec2 p = gl_FragCoord.xy / 512.0; float a = 0.0; for (int i = 0; i < 24; i++) a += sin(p.x * float(i) + t) * cos(p.y * float(i) - t); gl_FragColor = vec4(a, p, 1.0); }',
  });
  const scene = new THREE.Scene(), cam = new THREE.Camera(), q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  q.frustumCulled = false; scene.add(q);
  const gl = renderer.getContext(), px = new Uint8Array(4 * 4), prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt); renderer.render(scene, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // warm-up / compile
  const t0 = performance.now();
  for (let i = 0; i < 6; i++) { mat.uniforms.t.value = i; renderer.render(scene, cam); }
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const ms = (performance.now() - t0) / 6;
  renderer.setRenderTarget(prev); rt.dispose(); mat.dispose(); q.geometry.dispose();
  return ms;
}
