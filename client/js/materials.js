import * as THREE from 'three';
// PAF flag livery (skin pattern 15), measured on a top-view photo of the Team Thunder JF-17 (model metres, z forward):
// crescent: outer centre z and radius, inner radius, inner centre shifted forward by sOff; star: centre, outer radius, tilt;
// radome grey ahead of z.
export const FLAG = { cz: -1.57, R1: 1.93, R2: 1.76, sOff: .335, sx: 0, sz: .05, sr: .76, tilt: .5, radome: 5.8 };
const flagUniforms = () => ({ uFlagC: { value: new THREE.Vector4(0, FLAG.cz, FLAG.R1, FLAG.R2) }, uFlagS: { value: new THREE.Vector4(FLAG.sx, FLAG.sz, FLAG.sr, FLAG.sOff) }, uFlagT: { value: FLAG.tilt }, uFlagR: { value: FLAG.radome } });
import { decalMaterial } from './decals.js?v=134';
import { Q } from './quality.js?v=134';
import { wetU } from './real.js?v=134';
import { PAINT_GLSL, paintTexture, emptyPaintTexture } from './paint.js?v=134';

// ---------- anime style switch ----------
// One shared uniform drives every cel-shaded material (0 = classic PBR look, 1 = anime), so the
// Settings toggle flips the look instantly without recompiling. Ink hulls are shown/hidden with it.
export const toonOn = { value: 1 };
const inkMats = new Set();
// Outline width in device pixels and the drawing-buffer size, shared by every ink hull.
export const inkU = { uRes: { value: new THREE.Vector2(1, 1) }, uPx: { value: 1.6 } };
export function setStyle(on) {
  toonOn.value = on ? 1 : 0;
  for (const m of inkMats) m.visible = !!on;
}
const TOON_SHADE = new THREE.Color(0.26, 0.25, 0.46); // cool violet shadow band (multiplies the sun colour)
// r160 RE_Direct_Physical: swap the Lambert term for a hard two-band ramp with a coloured shadow.
const TOON_LIGHTS = THREE.ShaderChunk.lights_physical_pars_fragment.replace('vec3 irradiance = dotNL * directLight.color;',
  `float tnl = dot( geometryNormal, directLight.direction );
	float tb = smoothstep( 0.06, 0.12, tnl );
	float tb2 = smoothstep( 0.62, 0.68, tnl );
	vec3 tIrr = directLight.color * mix( uShadeTint, vec3( 0.5 + 0.15 * tb2 ), tb );
	vec3 irradiance = mix( dotNL * directLight.color, tIrr, uToon );`)
  // cel specular: a thin hard streak (blade glint) instead of a soft GGX lobe
  .replace('reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );',
  `vec3 tH = normalize( directLight.direction + geometryViewDir );
	float tSp = smoothstep( 0.982, 0.988, saturate( dot( geometryNormal, tH ) ) ) * tb;
	reflectedLight.directSpecular += mix( irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material ), directLight.color * tSp * 0.55, uToon );`);
if (!TOON_LIGHTS.includes('tSp')) console.warn('toon lighting patch did not apply');
// Shared toon lighting for any MeshStandardMaterial: banded diffuse, hard specular streak, clean metal.
function toonPatch(sh, uniforms, chip = '') {
  Object.assign(sh.uniforms, uniforms);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <lights_physical_pars_fragment>', TOON_LIGHTS)
    .replace('#include <common>', '#include <common>\nuniform float uToon; uniform vec3 uShadeTint;')
    .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
metalnessFactor = mix( metalnessFactor, min( metalnessFactor, 0.3 ), uToon );
${chip}`)
    .replace('#include <aomap_fragment>', `{
  // cel look: weaker environment reflections, cooler and flatter ambient
  reflectedLight.indirectSpecular *= 1.0 - 0.45 * uToon;
  reflectedLight.indirectDiffuse *= mix( vec3( 1.0 ), vec3( 0.86, 0.9, 1.12 ), uToon );
}
#include <aomap_fragment>`);
}
function toonUniforms() { return { uToon: toonOn, uShadeTint: { value: TOON_SHADE } }; }

// Painted skin with procedural panel lines, rivets, grime and an anime rim light.
export function skinMaterial(color, { metal = 0.4, rough = 0.5, panel = 1, rim = 0x9fd8ff, rimStr = 0.35, coat = 0.7 } = {}) {
  // realistic look: a clear lacquer layer over the paint (MeshPhysicalMaterial; not on Low)
  const m = coat && Q.name !== 'low' ? new THREE.MeshPhysicalMaterial({ color, metalness: metal, roughness: rough, clearcoat: coat, clearcoatRoughness: .14 })
    : new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough });
  m.userData.rim = new THREE.Color(rim);
  m.userData.uniforms = { uRim: { value: m.userData.rim }, uRimStr: { value: rimStr }, uPanel: { value: panel }, uGlow: { value: 0 }, uGlowCol: { value: new THREE.Color(0x4fd2ff) },
    uSoot: { value: 0 }, uCamo: { value: 0 }, uC2: { value: new THREE.Color(color) }, uBelly: { value: new THREE.Color(color) }, uBellyOn: { value: 0 }, uBox: { value: new THREE.Vector4(-8, 8, 3, 6) },
    uPaint: { value: emptyPaintTexture() }, uPaintN: { value: 0 }, ...flagUniforms(), ...toonUniforms(), uWet: wetU };
  m.onBeforeCompile = sh => {
    toonPatch(sh, m.userData.uniforms, 'metalnessFactor = mix(metalnessFactor, .85, gChip);');
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying vec3 vObjN; attribute float aPart; attribute vec2 aPC; varying float vPart; varying vec2 vPC;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vObjN = objectNormal; vPart = aPart; vPC = aPC;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vObj; varying vec3 vObjN; uniform vec3 uRim; uniform float uRimStr; uniform float uPanel; uniform float uGlow; uniform vec3 uGlowCol;
uniform float uWet; float gChip = 0.0, gBead = 0.0;
uniform float uSoot; uniform float uCamo; uniform vec4 uFlagC; uniform vec4 uFlagS; uniform float uFlagT; uniform float uFlagR; uniform vec3 uC2; uniform vec3 uBelly; uniform float uBellyOn; uniform vec4 uBox; // box: tail z, nose z, top y, half-span
float hsh(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
// signed distance to a polygon (iq): negative inside
float sdPoly8(vec2 P, vec2 V[8]){ float dd = dot(P - V[0], P - V[0]), sg = 1.0;
  for (int i = 0, k = 7; i < 8; k = i, i++) { vec2 e = V[k] - V[i], w = P - V[i], b = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    dd = min(dd, dot(b, b)); bvec3 c = bvec3(P.y >= V[i].y, P.y < V[k].y, e.x * w.y > e.y * w.x); if (all(c) || all(not(c))) sg = -sg; }
  return sg * sqrt(dd); }
// the JF-17's lightning bolt along the nose side (side view: z back, y up, model metres)
float sdBolt(vec2 P){ vec2 V[8] = vec2[8](vec2(5.0, .035), vec2(4.8, .07), vec2(3.36, .14), vec2(3.36, .21), vec2(1.56, .46), vec2(3.56, .33), vec2(3.56, .06), vec2(4.8, .0)); return sdPoly8(P, V); }
// five-point star (iq), outer radius r, inner ratio rf, one point along +y
float sdStar5(vec2 p, float r, float rf){ const vec2 k1 = vec2(.809016994375, -.587785252292), k2 = vec2(-k1.x, k1.y);
  p.x = abs(p.x); p -= 2.0 * max(dot(k1, p), 0.0) * k1; p -= 2.0 * max(dot(k2, p), 0.0) * k2; p.x = abs(p.x); p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0); float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y); }
float fillAA(float sd){ float aa = max(fwidth(sd), 1e-4); return 1.0 - smoothstep(-aa, aa, sd); }
float vnoise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hsh(i),hsh(i+vec3(1,0,0)),f.x),mix(hsh(i+vec3(0,1,0)),hsh(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hsh(i+vec3(0,0,1)),hsh(i+vec3(1,0,1)),f.x),mix(hsh(i+vec3(0,1,1)),hsh(i+vec3(1,1,1)),f.x),f.y),f.z); }
varying float vPart; varying vec2 vPC;
${PAINT_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
// livery (livery.js): camouflage pattern in the model's own space, then a lighter or darker belly
vec3 tint0 = vec3(1.0); // vertex tint (rig pieces of other materials); not diffuseColor / diffuse, which breaks on dark paints
#ifdef USE_COLOR
tint0 = vColor.rgb;
#endif
if (uCamo > .5 || uBellyOn > .5) {
  float own = 1.0;
#ifdef USE_COLOR
  own = step(length(vColor.rgb - vec3(1.0)), .02); // rig pieces tinted to another material keep their colour
#endif
  vec3 q = vObj; float cm = 0.0;
  float L = max(1.0, uBox.y - uBox.x), t = (q.z - uBox.x) / L, ax = abs(q.x), hi = step(uBox.z * .62, q.y);
  float xGrey = 0.0, xGold = 0.0; // extra paint for the flag livery: grey radome, gold bolt
  if (uCamo > 14.5) { // Pakistan flag livery (PAF JF-17 'Team Thunder'), measured from a top-view photo: a thin white crescent
    // centred behind the wing roots, its back over the rear fuselage near the fin and its horns on both wing roots pointing
    // forward; the white star on the spine behind the canopy, tilted like the flag's; grey radome; the nose-side bolt in gold.
    vec2 P = vec2(q.x, q.z);
    float crs = max(length(P - uFlagC.xy) - uFlagC.z, uFlagC.w - length(P - uFlagC.xy - vec2(0.0, uFlagS.w)));
    vec2 sp = P - uFlagS.xy; float ca = cos(uFlagT), sa = sin(uFlagT); sp = vec2(ca * sp.x - sa * sp.y, sa * sp.x + ca * sp.y);
    float st = sdStar5(sp, uFlagS.z, .4);
    cm = fillAA(min(crs, st)) * smoothstep(.22, .4, normalize(vObjN).y);
    xGold = fillAA(sdBolt(vec2(q.z, q.y))) * step(.35, abs(normalize(vObjN).x)) * step(.3, ax);
  }
  else if (uCamo > 13.5) { // JF-17 "thunder": the grey lightning bolt along the nose side below the cockpit, traced from photos
    // as one polygon in side view; filled by signed distance with a one-pixel antialiased edge so it stays crisp at every range.
    cm = fillAA(sdBolt(vec2(q.z, q.y))) * step(.35, abs(normalize(vObjN).x)) * step(.3, ax);
  }
  else if (uCamo > 12.5) cm = step(.3, normalize(vObjN).y) * step(ax, uBox.w * .15);                                        // dark spine (fuselage top)
  else if (uCamo > 11.5) cm = mod(floor(q.x * 1.4) + floor(q.y * 1.4) + floor(q.z * 1.4), 2.0) * max(step(t, .17), hi);      // checkered tail
  else if (uCamo > 10.5) { float v = (t - .5) * L + ax * 1.1; cm = max(step(abs(v), L * .045), step(abs(v + L * .13), L * .025)); } // chevrons
  else if (uCamo > 9.5) cm = step(normalize(vObjN).y, -.12);                                                          // two-tone split
  else if (uCamo > 8.5) cm = step(uBox.w * .3, ax) * step(.55, fract(ax / max(.5, uBox.w * .22)));                    // wing stripes
  else if (uCamo > 7.5) cm = step(.86, t);                                                                            // nose band
  else if (uCamo > 6.5) cm = max(step(t, .16), hi);                                                                   // tail band
  else if (uCamo > 5.5) cm = step(.62, fract((t * L + ax * .9) / (L * .2)));                                          // diagonal display stripes
  else if (uCamo > 4.5) cm = smoothstep(.55, .62, sin(q.z * 1.9 + abs(q.x) * .6 + vnoise(q * .5) * 6.0));                // tiger stripes
  else if (uCamo > 3.5) cm = smoothstep(.2, .28, sin(q.z * .55 + abs(q.x) * .35 + vnoise(q * .25) * 5.0));           // wave
  else if (uCamo > 2.5) { vec3 d = floor(q * 3.0) / 3.0; cm = step(.53, vnoise(d * .4) * .65 + vnoise(d * 1.1) * .35); } // digital
  else if (uCamo > 1.5) cm = smoothstep(.52, .55, vnoise(q * .38) * .65 + vnoise(q * .95) * .35);                     // woodland blotches
  else if (uCamo > .5) {                                                                                               // splinter
    vec3 a = vec3(q.x * .8 + q.z * .6, q.y, q.z * .8 - q.x * .6), b = vec3(q.x * .45 - q.z * .9, q.y * 1.3, q.z * .45 + q.x * .9);
    cm = step(.5, fract(hsh(floor(a * .32)) + hsh(floor(b * .42 + 3.1))));
  }
  vec3 col = mix(diffuseColor.rgb, uC2 * tint0, cm * own);
  float bl = smoothstep(-.2, -.6, normalize(vObjN).y) * uBellyOn * own;
  diffuseColor.rgb = mix(col, uBelly * tint0, bl);
  if (xGrey + xGold > 0.0) { diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5, .53, .56) * tint0, xGrey * own); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .64, .2) * tint0, xGold * own); }
}
// layered paint job (paint.js): bands, stripes and panels placed on each part of the airframe
if (uPaintN > .5) diffuseColor.rgb = paintLayers(diffuseColor.rgb, tint0, vObj, vObjN, vPart, vPC, uBox);
{
  vec3 q = vObj;
  // panels: rows of skin panels staggered from one lengthwise band to the next, like a real airframe
  float bandX = floor(q.x * 0.55 + 0.31), zoff = hsh(vec3(bandX, 3.1, 0.0)) * 0.5;
  float lz = abs(fract(q.z * 0.62 + 0.13 + zoff) - 0.5);
  float lx = abs(fract(q.x * 0.55 + 0.31) - 0.5);
  float ly = abs(fract(q.y * 0.9 + 0.2) - 0.5);
  float w = 0.012;
  float line = 1.0 - smoothstep(0.5 - w*2.0, 0.5 - w, max(lz, max(lx * step(0.25, abs(q.x)), ly * 0.0)));
  float seam = smoothstep(0.5 - w*1.4, 0.5 - w*0.4, lz) + smoothstep(0.5 - w*1.4, 0.5 - w*0.4, lx) * step(0.6, abs(q.x));
  vec2 rv = fract(vec2(q.z * 0.62 + 0.13, q.x * 0.55 + 0.31) * vec2(1.0, 1.0));
  float riv = step(0.47, abs(rv.x - 0.5)) * step(0.5, fract(q.x * 9.0 + q.y * 9.0)) * 0.5;
  float grime = vnoise(q * 1.7) * 0.6 + vnoise(q * 6.0) * 0.4;
  // anime: crisper, darker ink-like panel seams and a much cleaner surface
  float seamT = mix(clamp(seam, 0.0, 1.0), step(0.5, seam), uToon);
  float shade = 1.0 - uPanel * ((0.32 + 0.12 * uToon) * seamT + 0.06 * riv * (1.0 - 0.5 * uToon) + 0.12 * grime * (1.0 - 0.7 * uToon));
  // each panel a slightly different shade (touch-up paint, sun-faded panels), a few clearly fresher
  vec3 cellId = vec3(bandX, floor(q.y * 0.9 + 0.2), floor(q.z * 0.62 + 0.13 + zoff));
  float tone = (hsh(cellId) - 0.5) * 0.1 + (step(0.9, hsh(cellId + 7.3)) - step(hsh(cellId + 2.1), 0.06)) * 0.045;
  // fastener rows: dotted lines running beside the panel seams
  float fz = step(0.5 - w * 5.5, lz) * (1.0 - step(0.5 - w * 3.0, lz)) * step(0.55, fract(q.x * 11.0 + q.y * 11.0));
  float fx = step(0.5 - w * 5.5, lx) * (1.0 - step(0.5 - w * 3.0, lx)) * step(0.55, fract(q.z * 11.0)) * step(0.6, abs(q.x));
  // exhaust soot toward the tail, streaked lengthwise
  float tz = (q.z - uBox.x) / max(1.0, uBox.y - uBox.x);
  float soot = uSoot * smoothstep(0.2, 0.0, tz) * (0.55 + 0.45 * vnoise(vec3(q.x * 6.0, q.y * 6.0, q.z * 0.6)));
  shade *= 1.0 + uPanel * tone * (1.0 - 0.6 * uToon);
  shade -= uPanel * 0.07 * max(fz, fx) * (1.0 - 0.6 * uToon);
  shade *= 1.0 - 0.3 * soot * (1.0 - 0.5 * uToon);
  diffuseColor.rgb *= shade;
  if (uToon < 0.5) { // realistic look: paint chipped to bare metal along the panel edges and fasteners; standing water
    float px = length(fwidth(q)), near = 1.0 - smoothstep(0.015, 0.07, px);
    if (near > 0.0) {
      float edge = max(smoothstep(0.42, 0.5, lz), smoothstep(0.42, 0.5, lx) * step(0.6, abs(q.x)));
      float cn = vnoise(q * 17.0) * .6 + vnoise(q * 43.0) * .4, worn = vnoise(q * .9 + 4.0);
      gChip = smoothstep(.0, .05, cn - mix(.86, .6, edge * smoothstep(.35, .7, worn))) * near * min(uPanel, 1.0);
      gBead = uWet * near * smoothstep(.6, .72, vnoise(vec3(q.x * 30.0, q.y * 30.0, q.z * 9.0))) ;
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.56, .57, .58), gChip) * (1.0 - .22 * uWet);
  }
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor + (vnoise(vObj * 4.0) - 0.5) * 0.25 * uPanel * (1.0 - uToon), 0.04, 1.0);
roughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.45), uToon);
roughnessFactor = mix(roughnessFactor, .38, gChip);
roughnessFactor = mix(roughnessFactor, min(roughnessFactor, .24), uWet * (1.0 - uToon));`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
  material.clearcoat = mix(material.clearcoat, 1.0, uWet) * (1.0 - uToon) * (1.0 - gChip);
  material.clearcoatRoughness = clamp(mix(material.clearcoatRoughness, .17, uWet) + gBead * .3, .16, 1.0);
#endif`)
      .replace('#include <opaque_fragment>', `{
  float ndv = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
  float fr = pow(1.0 - ndv, 3.0);
  // anime: a hard rim band, strongest on the sun side
  float rimT = smoothstep(0.66, 0.71, 1.0 - ndv);
  float sunSide = 1.0;
#if NUM_DIR_LIGHTS > 0
  sunSide = 0.3 + 0.7 * smoothstep(-0.15, 0.25, dot(normal, directionalLights[0].direction));
#endif
  outgoingLight += uRim * mix(fr, rimT * sunSide * 1.5, uToon) * uRimStr;
  outgoingLight += uGlowCol * uGlow * (0.35 + fr * 1.5);
}
#include <opaque_fragment>`);
  };
  return m;
}

export function makeMaterials(paint, teamColor) {
  const trim = teamColor ?? paint.trim;
  const mats = {
    skin: skinMaterial(paint.base, { metal: paint.metal, rough: paint.rough }),
    trim: skinMaterial(trim, { metal: 0.3, rough: 0.45 }),
    accent: skinMaterial(paint.accent, { metal: 0.3, rough: 0.4, panel: 0.4 }),
    metal: skinMaterial(0x3a3f45, { metal: 0.9, rough: 0.35, panel: 0.5, coat: 0 }),
    radome: skinMaterial(paint.radome != null ? new THREE.Color(paint.radome) : new THREE.Color(paint.base).multiplyScalar(0.94), { metal: 0.1, rough: 0.62, panel: 0 }),
    radomeD: skinMaterial(0x3b4148, { metal: 0.2, rough: 0.55, panel: 0 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 1, roughness: 0.15 }),
    // weapon stores (storegeo.js)
    store: skinMaterial(0xe2e4e6, { metal: 0.25, rough: 0.45, panel: 0 }),
    fin: skinMaterial(0xb8bcc1, { metal: 0.35, rough: 0.45, panel: 0 }),
    dome: new THREE.MeshStandardMaterial({ color: 0x2a2f38, metalness: 0.9, roughness: 0.1 }),
    bandY: skinMaterial(0xd9a514, { metal: 0.2, rough: 0.5, panel: 0 }),
    bandB: skinMaterial(0x6e4b2a, { metal: 0.2, rough: 0.5, panel: 0 }),
    olive: skinMaterial(0x6b7454, { metal: 0.25, rough: 0.6, panel: 0 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x0d0f12, metalness: 0.2, roughness: 0.8 }),
    brakeIn: new THREE.MeshStandardMaterial({ color: 0x9e2b25, metalness: 0.2, roughness: 0.6 }), // speedbrake panels: red, as their insides are on most jets (only the rig reads its colour)
    glass: new THREE.MeshStandardMaterial({ color: paint.glass ?? 0x1a2a38, metalness: 0.95, roughness: 0.04, transparent: true, opacity: 0.72, envMapIntensity: 2.2 }),
    hot: new THREE.MeshStandardMaterial({ color: 0x1a0904, emissive: 0xc0401a, emissiveIntensity: .45, roughness: 0.6 }), // turbine face: a dull ember, the plume fx carries the afterburner
    navR: new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.3, 0.3) }),
    navG: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 4, 0.6) }),
    navW: new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 4, 4) }),
    team: new THREE.MeshBasicMaterial({ color: new THREE.Color(teamColor ?? paint.glow ?? paint.accent).multiplyScalar(2.2) }),
    decal: toonDecal(decalMaterial()),
    propDisc: new THREE.MeshBasicMaterial({ map: propDiscTexture(), transparent: true, depthWrite: false, opacity: 0.0, side: THREE.DoubleSide }),
  };
  for (const k in mats) mats[k].name = k;
  // the painted materials share the skin's airframe box and paint layers
  const su = mats.skin.userData.uniforms;
  for (const k of PAINTED) if (k !== 'skin') Object.assign(mats[k].userData.uniforms, { uBox: su.uBox, uSoot: su.uSoot, uPaint: su.uPaint, uPaintN: su.uPaintN });
  applyCamo(mats, paint);
  // marking palette (baked into decal vertex colours at build time)
  mats.decal.userData.team = new THREE.Color(teamColor ?? paint.glow ?? paint.accent);
  mats.decal.userData.skin = new THREE.Color(paint.base);
  mats.decal.userData.teamGiven = teamColor != null;
  return mats;
}

const PAINTED = ['skin', 'radome', 'trim', 'accent'];
// Livery camouflage, belly and paint layers on the skin material (colours from livery.js resolveLivery).
export function applyCamo(mats, paint) {
  const u = mats.skin.userData.uniforms;
  const P = paintTexture(paint.layers);
  u.uPaint.value = P.tex; u.uPaintN.value = P.n; mats.skin.userData.paintComp = P.comp;
  u.uCamo.value = paint.camo ?? 0; u.uC2.value.set(paint.c2 ?? paint.base);
  u.uBellyOn.value = paint.belly != null && paint.camo !== 10 ? 1 : 0; u.uBelly.value.set(paint.belly ?? paint.base);
}
// Live repaint in the hangar (no rebuild): skin, radome, trim and accent colours plus the camo uniforms.
export function repaint(mats, paint) {
  mats.skin.color.set(paint.base); if (paint.radome != null) mats.radome.color.set(paint.radome); else mats.radome.color.set(paint.base).multiplyScalar(.94);
  mats.trim.color.set(paint.trim); mats.accent.color.set(paint.accent);
  if (mats.rig) mats.rig.color.copy(mats.skin.color);
  applyCamo(mats, paint);
}

// Painted markings get the same banded light as the skin underneath them.
function toonDecal(m) {
  const u = toonUniforms();
  m.onBeforeCompile = sh => toonPatch(sh, u);
  m.customProgramCacheKey = () => 'toonDecal';
  return m;
}

// Inverted-hull ink outline: back faces pushed out along smoothed normals by a constant number of
// screen pixels (thinner with distance), in a dark tinted ink rather than black. Fogged like the world.
export function inkMaterial(baseColor) {
  const ink = new THREE.Color(baseColor).multiplyScalar(.22).lerp(new THREE.Color(0x0b0d24), .55);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uInk: { value: ink } }]),
    vertexShader: `uniform float uPx; uniform vec2 uRes;
      #include <fog_pars_vertex>
      void main(){
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vec4 clip = projectionMatrix * mvPosition;
        vec3 n = normalize(normalMatrix * normal);
        vec2 o = (projectionMatrix * vec4(n, 0.0)).xy * uRes;
        float l = length(o);
        o = l > 1e-5 ? o / l : vec2(0.0);
        float px = uPx * clamp(70.0 / max(-mvPosition.z, 1.0), 0.45, 1.0);
        clip.xy += o * px * 2.0 / uRes * clip.w;
        gl_Position = clip;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform vec3 uInk;
      #include <fog_pars_fragment>
      void main(){ gl_FragColor = vec4(uInk, 1.0);
        #include <fog_fragment>
      }`,
  });
  m.uniforms.uRes = inkU.uRes; m.uniforms.uPx = inkU.uPx;
  m.name = 'ink'; m.visible = toonOn.value > 0;
  inkMats.add(m);
  return m;
}

let _disc;
function propDiscTexture() {
  if (_disc) return _disc;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 6, 64, 64, 63);
  gr.addColorStop(0, 'rgba(40,40,40,0.0)');
  gr.addColorStop(0.2, 'rgba(40,40,40,0.35)');
  gr.addColorStop(0.85, 'rgba(60,60,60,0.25)');
  gr.addColorStop(0.92, 'rgba(240,200,40,0.5)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  _disc = new THREE.CanvasTexture(c);
  _disc.colorSpace = THREE.SRGBColorSpace;
  return _disc;
}

// Soft round sprite texture used by particles and glows
let _soft;
export function softTexture() {
  if (_soft) return _soft;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.6)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  _soft = new THREE.CanvasTexture(c);
  return _soft;
}

// Hologram material used while a part materialises in the hangar
export function holoMaterial(color = 0x4fd2ff) {
  return new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uCol: { value: new THREE.Color(color) }, uFade: { value: 1 } },
    vertexShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV;
      void main(){ vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uT; uniform vec3 uCol; uniform float uFade; varying vec3 vP; varying vec3 vN; varying vec3 vV;
      void main(){
        float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
        float scan = smoothstep(0.0, 0.08, fract(vP.y * 6.0 - uT * 3.0)) * 0.4 + 0.6;
        float grid = max(step(0.94, fract(vP.z * 4.0)), step(0.94, fract(vP.x * 4.0)));
        float a = (0.15 + fr * 0.9 + grid * 0.5) * scan * uFade;
        gl_FragColor = vec4(uCol * (1.5 + grid), a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}
