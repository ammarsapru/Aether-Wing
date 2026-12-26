// Aircraft level of detail (render side only; reads plain plane state, writes nothing back).
//   near : the full battle model (merged materials, ink hull, decals, moving-part rig, props)
//   mid  : simplified airframe, one shared vertex-colour material, instanced per type + team
//   far  : very low-poly airframe, instanced per type + team
// On High the mid / far sets also draw an instanced ink hull (anime style), since at a distance the
// outline is most of what a plane looks like; Medium / Low drop it.
// The level is picked from the plane's on-screen length in CSS px (Q.lodNear / Q.lodMid) with 15%
// hysteresis, so a plane hovering at a threshold does not flicker between levels. Engine flames stay on
// near and mid planes; far planes keep only a lit afterburner (not on Low). Planes outside the view
// frustum draw nothing at all (instances are culled here; the per-plane flame has no bounds of its own).
import * as THREE from 'three';
import { lodMaterial } from './models.js?v=119';
import { inkMaterial } from './materials.js?v=119';
import { Q } from './quality.js?v=119';
import { view } from './view.js?v=119';

const HYST = .85;
export class PlaneLOD {
  constructor(scene) {
    this.scene = scene; this.sets = new Map();
    this.frustum = new THREE.Frustum(); this.pm = new THREE.Matrix4(); this.m = new THREE.Matrix4();
    this.sphere = new THREE.Sphere(); this.one = new THREE.Vector3(1, 1, 1);
    this.stats = { near: 0, mid: 0, far: 0, off: 0 };
  }
  // one InstancedMesh per type + team and level, created on first use (at most 40 instances each)
  set(p, lvl) {
    const ud = p.mesh.userData, key = ud.lodKey + lvl;
    let s = this.sets.get(key);
    if (!s) {
      const im = new THREE.InstancedMesh(ud.lod[lvl], lodMaterial(), 40);
      im.frustumCulled = false; im.count = 0; im.userData.shared = true;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // ink hull: shares the instance matrices
      const ink = new THREE.InstancedMesh(ud.lod[lvl + 'Ink'], instancedInk(ud.lod.ink), 40);
      ink.instanceMatrix = im.instanceMatrix; ink.frustumCulled = false; ink.count = 0; ink.userData.shared = true; ink.userData.ink = true;
      this.scene.add(im, ink);
      this.sets.set(key, s = { im, ink, n: 0 });
    }
    return s;
  }
  update(planes, cam) {
    cam.updateMatrixWorld();
    this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.pm);
    for (const s of this.sets.values()) s.n = 0;
    const st = this.stats; st.near = st.mid = st.far = st.off = 0;
    const k = view.h / 2 / Math.tan(cam.fov * Math.PI / 360), cp = cam.position;
    for (const p of planes) {
      const ud = p.mesh.userData, len = p.info.length || 12;
      if (!ud.lod) continue;
      this.sphere.center.copy(p.pos); this.sphere.radius = len * .75;
      const shown = p.mesh.visible, inView = shown && this.frustum.intersectsSphere(this.sphere);
      let lvl = p._lod ?? 0;
      if (shown) {
        const px = len * k / Math.max(1, cp.distanceTo(p.pos));
        const up = px >= Q.lodNear ? 0 : px >= Q.lodMid ? 1 : 2; // level without hysteresis
        if (up < lvl) lvl = up; // more detail: switch at once
        else if (up > lvl) lvl = px < (lvl === 0 ? Q.lodNear : Q.lodMid) * HYST ? up : lvl;
      }
      p._lod = lvl;
      const near = lvl === 0;
      for (const o of ud.lodParts) o.visible = near;
      if (!near && ud.rig) ud.rig.mesh.visible = ud.rig.ink.visible = false;
      if (p.flame) {
        const lit = p.flame.userData.ab > .05;
        p.flame.visible = inView && (lvl < 2 || (lit && Q.name !== 'low'));
      }
      if (!shown || !inView) { st.off++; continue; }
      if (near) { st.near++; continue; }
      const s = this.set(p, lvl === 1 ? 'mid' : 'far');
      this.m.compose(p.pos, p.q, this.one);
      s.im.setMatrixAt(s.n++, this.m);
      lvl === 1 ? st.mid++ : st.far++;
    }
    for (const s of this.sets.values()) {
      if (s.im.count !== s.n || s.n) { s.im.count = s.ink.count = s.n; s.im.instanceMatrix.needsUpdate = true; }
      s.im.visible = s.n > 0; s.ink.visible = s.n > 0 && Q.lodInk;
    }
  }
}

// the inverted-hull ink material with instancing (one per team colour)
const _ink = new Map();
function instancedInk(color) {
  const key = new THREE.Color(color).getHexString();
  let m = _ink.get(key);
  if (!m) {
    m = inkMaterial(color);
    m.vertexShader = m.vertexShader
      .replace('vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);', 'vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);')
      .replace('vec3 n = normalize(normalMatrix * normal);', 'vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * normal);');
    if (!m.vertexShader.includes('instanceMatrix * vec4')) console.warn('instanced ink patch did not apply');
    _ink.set(key, m);
  }
  return m;
}
