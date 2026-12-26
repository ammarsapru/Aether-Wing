import { view, pt, local } from './view.js?v=120';
// Hangar scene: turntable, lighting, and the part assembly animations.
import * as THREE from 'three';
import { buildPart, liveryMaterials } from './models.js?v=120';
import { resolveLivery, liveryKey } from './livery.js?v=120';
import { rigSetOpen, rigSetBay, rigSetSweep } from './anim.js?v=120';
import { holoMaterial, softTexture, repaint } from './materials.js?v=120';
import { byId, slotsFor } from './data.js?v=120';
import { sfx } from './audio.js?v=120';
import { buildBay, BAYS, HALL } from './hangarbay.js?v=120';

const ease = {
  outBack: t => { const c = 1.9; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; },
  outCubic: t => 1 - (1 - t) ** 3,
  inCubic: t => t * t * t,
  inOut: t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2,
};

// Where each part comes from when it is attached
const ENTRY = {
  core: new THREE.Vector3(0, 6, 0),
  engine: new THREE.Vector3(0, 1.5, 9),
  wings: new THREE.Vector3(0, 7, 0),
  airframe: new THREE.Vector3(0, 3, -9),
  armament: new THREE.Vector3(0, -4, 2),
  avionics: new THREE.Vector3(0, 6, 4),
  propeller: new THREE.Vector3(0, 0, 10), nozzle: new THREE.Vector3(0, 1, -10),
  armor: new THREE.Vector3(0, 6, -2), fuel: new THREE.Vector3(0, -6, 0),
  guns: new THREE.Vector3(6, 0, 3), gun: new THREE.Vector3(5, 2, 4), ordnance: new THREE.Vector3(0, -5, 3), missiles: new THREE.Vector3(0, -5, 2),
  sight: new THREE.Vector3(0, 5, 3), radar: new THREE.Vector3(0, 2, 10), sensors: new THREE.Vector3(3, 5, 5), cm: new THREE.Vector3(0, -5, -6),
};
const FOCUS = {
  core: new THREE.Vector3(0, .3, 0), engine: new THREE.Vector3(0, 0, .8), wings: new THREE.Vector3(0, 0, 0),
  airframe: new THREE.Vector3(0, .5, -.8), armament: new THREE.Vector3(0, -.5, .2), avionics: new THREE.Vector3(0, .6, .5),
  propeller: new THREE.Vector3(0, 0, 1.6), nozzle: new THREE.Vector3(0, 0, -2.4), armor: new THREE.Vector3(0, .4, -.2), fuel: new THREE.Vector3(0, -.6, 0),
  guns: new THREE.Vector3(0, -.2, .6), gun: new THREE.Vector3(0, .3, 1.2), ordnance: new THREE.Vector3(0, -.5, .2), missiles: new THREE.Vector3(0, -.4, -.2),
  sight: new THREE.Vector3(0, .6, .3), radar: new THREE.Vector3(0, .2, 1.8), sensors: new THREE.Vector3(0, .4, 1.4), cm: new THREE.Vector3(0, -.4, -1.6),
};

function envScene() {
  const s = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(40, 16, 40), new THREE.MeshBasicMaterial({ color: 0x1a1f26, side: THREE.BackSide }));
  room.position.y = 6; s.add(room);
  const lm = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.5, 2.8) });
  for (let i = -2; i <= 2; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.2, .2, 26), lm); b.position.set(i * 6, 13.8, 0); s.add(b); }
  const warm = new THREE.Mesh(new THREE.BoxGeometry(30, 6, .2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, .8, .5) }));
  warm.position.set(0, 5, -19.8); s.add(warm);
  const cool = new THREE.Mesh(new THREE.BoxGeometry(.2, 8, 30), new THREE.MeshBasicMaterial({ color: new THREE.Color(.25, .6, 1.1) }));
  cool.position.set(19.8, 5, 0); s.add(cool);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: 0x2a2f36 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -1.9; s.add(floor);
  return s;
}

function floorTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#23272d'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? 255 : 0},${Math.random() < .5 ? 255 : 0},255,${Math.random() * .03})`; g.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2); }
  g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 3;
  for (let i = 0; i <= 1024; i += 128) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 1024); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(1024, i); g.stroke(); }
  // oil stains
  for (let i = 0; i < 14; i++) {
    const x = Math.random() * 1024, y = Math.random() * 1024, r = 20 + Math.random() * 70;
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6); t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function hazardTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#e0b020'; g.fillRect(0, 0, 512, 32);
  g.fillStyle = '#111';
  for (let x = -32; x < 544; x += 32) { g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 16, 32); g.lineTo(x + 32, 0); g.lineTo(x + 16, 0); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.repeat.set(8, 1); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Hangar {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x10151b);
    this.scene.fog = new THREE.Fog(0x1a222c, 70, 210);
    const pm = new THREE.PMREMGenerator(renderer);
    this.env = pm.fromScene(envScene(), 0.04).texture;
    this.scene.environment = this.env;
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
    this.intro = 3.2; // opening shot: the whole hall, then in to the jet
    this.orbit = { yaw: .5, pitch: 0.28, dist: 62, target: new THREE.Vector3(0, .2, 0), tYaw: -2.3, tPitch: .22, tDist: 25, tTarget: new THREE.Vector3(0, .2, 0), idle: 0 };
    this.anims = [];
    this.parts = {};
    this.slot = null;
    this.shake = 0;
    this.build();
    this.bindInput();
  }

  build() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xb4c8e0, 0x2a2218, 1.1));
    const key = new THREE.SpotLight(0xfff1dd, 260, 70, 0.6, 0.6, 1.5);
    key.position.set(8, 16, 10); key.castShadow = true; key.shadow.mapSize.setScalar(2048); key.shadow.bias = -0.0002; key.shadow.normalBias = 0.02;
    s.add(key); s.add(key.target);
    const rimL = new THREE.SpotLight(0x5fc8ff, 160, 60, 0.6, 0.8, 1.5); rimL.position.set(-12, 8, -10); s.add(rimL); s.add(rimL.target);
    const warm = new THREE.PointLight(0xffa860, 30, 30, 1.8); warm.position.set(6, 3, -10); s.add(warm);
    this.flash = new THREE.PointLight(0x7fe0ff, 0, 18, 2); this.flash.position.set(0, 2, 0); s.add(this.flash);

    this.bay = buildBay(s); // the giant hangar hall around the pad
    // turntable
    const tt = new THREE.Group(); this.turntable = tt; tt.position.y = -2;
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(9, 9.3, .3, 96), new THREE.MeshStandardMaterial({ color: 0x2b3138, metalness: .8, roughness: .3 }));
    plat.position.y = .15; plat.receiveShadow = true; tt.add(plat);
    const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(.2, 1.0, 1.7) });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(9.05, .05, 8, 128), ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = .31; tt.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(6.2, .025, 8, 128), ringMat); ring2.rotation.x = Math.PI / 2; ring2.position.y = .31; tt.add(ring2);
    for (let i = 0; i < 24; i++) {
      const tick = new THREE.Mesh(new THREE.BoxGeometry(.06, .02, .5), ringMat);
      const a = i / 24 * Math.PI * 2; tick.position.set(Math.cos(a) * 7.6, .31, Math.sin(a) * 7.6); tick.rotation.y = -a; tt.add(tick);
    }
    s.add(tt);
    const hz = new THREE.Mesh(new THREE.RingGeometry(10.2, 10.8, 128), new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: .6 }));
    hz.rotation.x = -Math.PI / 2; hz.position.y = -1.99; s.add(hz);

    // dust motes
    const n = 400, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - .5) * 30; pos[i * 3 + 1] = Math.random() * 14 - 2; pos[i * 3 + 2] = (Math.random() - .5) * 30; }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ size: .05, map: softTexture(), color: 0xcfe6ff, transparent: true, opacity: .5, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.add(this.dust);

    // spark particles for attach impacts
    const SN = 600;
    this.sparkData = { n: SN, pos: new Float32Array(SN * 3), vel: new Float32Array(SN * 3), life: new Float32Array(SN), col: new Float32Array(SN * 3), next: 0 };
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.sparkData.pos, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(this.sparkData.col, 3));
    this.sparks = new THREE.Points(sg, new THREE.PointsMaterial({ size: .09, map: softTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.sparks.frustumCulled = false;
    s.add(this.sparks);
    this.ringFx = [];

    this.holder = new THREE.Group(); // aircraft holder (rotates with turntable)
    tt.add(this.holder);
  }

  bindInput() {
    const el = this.renderer.domElement;
    const pts = new Map();
    let pinch = 0;
    this._down = e => { if (!this.active) return; pts.set(e.pointerId, pt(e)); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); } };
    this._move = e => {
      if (!this.active || !pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId);
      const q = pt(e), dx = q.x - prev.x, dy = q.y - prev.y;
      pts.set(e.pointerId, q);
      if (pts.size >= 2) {
        const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) this.orbit.tDist = THREE.MathUtils.clamp(this.orbit.tDist * pinch / d, 9, 70);
        pinch = d;
      } else {
        this.orbit.tYaw -= dx * 0.006; this.orbit.tPitch = THREE.MathUtils.clamp(this.orbit.tPitch + dy * 0.004, -0.05, 1.1);
      }
      this.orbit.idle = 0;
    };
    this._up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; };
    this._wheel = e => { if (!this.active) return; this.orbit.tDist = THREE.MathUtils.clamp(this.orbit.tDist + e.deltaY * 0.015, 9, 70); };
    el.addEventListener('pointerdown', this._down);
    window.addEventListener('pointermove', this._move);
    window.addEventListener('pointerup', this._up);
    window.addEventListener('pointercancel', this._up);
    el.addEventListener('wheel', this._wheel, { passive: true });
  }

  // Build and run the full assembly sequence
  setAircraft(id, parts, { assemble = true, sound = false } = {}) {
    this.id = id; this.tiers = { ...parts };
    for (const k in this.parts) this.holder.remove(this.parts[k]);
    this.parts = {};
    this.anims = this.anims.filter(a => a.keep);
    const ac = byId(id);
    this.scale = ac.era === 'jet' ? 0.8 : 1.25;
    this.holder.scale.setScalar(this.scale);
    this.holder.position.y = 2 + (ac.era === 'jet' ? 1.6 : 1.9);
    const order = ['core', ...slotsFor(ac).map(sl => sl.id)];
    order.forEach((slot, i) => {
      const g = this.makePart(slot, parts);
      this.parts[slot] = g;
      this.holder.add(g);
      if (assemble) this.attach(g, slot, 0.15 + i * 0.2, sound);
    });
    { // stand it on its wheels on the turntable (the gear, built down, is the lowest part of the core)
      let lo = Infinity; this.parts.core.traverse(o => { if (o.isMesh && o.userData.rig) { o.geometry.computeBoundingBox(); lo = Math.min(lo, o.geometry.boundingBox.min.y); } });
      this.restY = Number.isFinite(lo) ? .31 - lo * this.scale : 3.6; this.holder.position.y = this.restY;
    }
    this.baseDist = ac.era === 'jet' ? 30 : 25; this.orbit.tDist = this.baseDist;
  }

  // Liveries by aircraft id (livery.js); set before setAircraft / setParked.
  setLiveries(map) { this.liveries = map ?? {}; }
  // Live colour preview while a picker is dragged: recolour the shown jet without rebuilding it.
  repaintLive(livery) {
    const { paint } = resolveLivery(byId(this.id), livery);
    for (const k in this.parts) { const m = this.parts[k].userData.mats; if (m) repaint(m, paint); }
  }

  // The rest of your fleet, parked in the bays round the hall (static, built once per change).
  setParked(list) {
    const key = list.map(p => p.id + liveryKey(this.liveries?.[p.id])).join(',');
    if (key === this._parkKey) return; this._parkKey = key;
    if (this.parked) { this.scene.remove(this.parked); this.parked.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); }
    this.parked = new THREE.Group();
    list.slice(0, BAYS.length).forEach(({ id, parts }, i) => {
      const ac = byId(id), mats = liveryMaterials(ac, this.liveries?.[id]), g = new THREE.Group();
      for (const k in mats) mats[k].envMapIntensity = k === 'glass' ? 1.6 : 0.7;
      for (const slot of ['core', ...slotsFor(ac).map(sl => sl.id)]) g.add(buildPart(id, parts, slot, mats).group);
      let lo = Infinity; g.children[0].traverse(o => { if (o.isMesh && o.userData.rig) { o.geometry.computeBoundingBox(); lo = Math.min(lo, o.geometry.boundingBox.min.y); } });
      const sc = ac.era === 'jet' ? .8 : 1.0, [x, z, h] = BAYS[i];
      g.scale.setScalar(sc); g.position.set(x, -2 - (Number.isFinite(lo) ? lo : -1.5) * sc, z); g.rotation.y = h;
      g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
      this.parked.add(g);
    });
    this.scene.add(this.parked);
  }

  makePart(slot, parts) {
    const ac = byId(this.id);
    const mats = liveryMaterials(ac, this.liveries?.[this.id]);
    for (const k in mats) mats[k].envMapIntensity = k === 'glass' ? 1.6 : 0.7;
    const { group, info } = buildPart(this.id, parts, slot, mats);
    group.userData.mats = mats; group.userData.slot = slot;
    if (slot === 'propeller') { this.props = info.props; this.info = info; }
    if (slot === 'core') this.info = info;
    if (slot === 'missiles' && info.anim?.slots && this.info?.anim) this.info.anim.slots = info.anim.slots; // bay jets: open the bays when the missile stack is selected
    group.traverse(o => { if (o.isMesh && !o.userData.disc) { o.castShadow = true; o.receiveShadow = true; } });
    return group;
  }

  // Animate a part flying in: hologram -> travel -> snap -> sparks
  attach(g, slot, delay = 0, sound = false) {
    const from = ENTRY[slot].clone().divideScalar(this.scale);
    const holo = holoMaterial(slot === 'core' ? 0x7fe0ff : 0x4fd2ff);
    const ghosts = [];
    g.traverse(o => { if (o.isMesh && !o.userData.disc) { const m = new THREE.Mesh(o.geometry, holo); m.userData.ghost = true; ghosts.push([o, m]); } });
    for (const [o, m] of ghosts) o.add(m);
    const setOpacity = a => g.traverse(o => {
      if (!o.isMesh || o.userData.ghost || o.userData.disc) return;
      const m = o.material;
      if (m.userData.baseOpacity === undefined) m.userData.baseOpacity = m.opacity;
      const want = a < 1;
      if (m.transparent !== (want || m.userData.baseOpacity < 1)) { m.transparent = want || m.userData.baseOpacity < 1; m.needsUpdate = true; }
      m.opacity = m.userData.baseOpacity * a; m.depthWrite = a > .5 || m.userData.baseOpacity < 1 ? m.depthWrite : false;
    });
    g.position.copy(from); setOpacity(0); g.visible = delay <= 0;
    const D1 = 0.55, D2 = 0.6, D3 = 0.5;
    this.anims.push({
      t: -delay, dur: D1 + D2 + D3,
      step: (t) => {
        if (t < 0) return;
        g.visible = true;
        holo.uniforms.uT.value = t;
        if (t < D1) { // materialise at entry point
          const f = t / D1;
          g.position.copy(from); g.scale.setScalar(0.7 + .3 * ease.outCubic(f));
          holo.uniforms.uFade.value = f;
          setOpacity(0);
          g.rotation.y = (1 - f) * .4;
        } else if (t < D1 + D2) { // travel
          const f = (t - D1) / D2, e = ease.outBack(f);
          g.position.copy(from).multiplyScalar(1 - e);
          g.scale.setScalar(1); g.rotation.y = 0;
          setOpacity(ease.inCubic(f));
          holo.uniforms.uFade.value = 1 - f * .6;
        } else { // snap
          const f = (t - D1 - D2) / D3;
          if (!g.userData.snapped) { g.userData.snapped = true; this.impact(slot, sound); g.position.set(0, 0, 0); setOpacity(1); }
          holo.uniforms.uFade.value = (1 - f) * .4;
          const mats = g.userData.mats;
          for (const k in mats) if (mats[k].userData.uniforms) mats[k].userData.uniforms.uGlow.value = (1 - f) * 1.2;
        }
      },
      done: () => {
        for (const [o, m] of ghosts) o.remove(m);
        setOpacity(1); g.position.set(0, 0, 0);
        g.traverse(o => { if (o.isMesh && o.material.userData.baseOpacity === 1) { o.material.transparent = false; o.material.depthWrite = true; o.material.needsUpdate = true; } });
        g.userData.snapped = false;
        holo.dispose();
        if (this.slot === slot) this.highlight(slot);
      },
    });
  }

  detach(g, slot) {
    const to = ENTRY[slot].clone().divideScalar(this.scale).multiplyScalar(0.8);
    g.traverse(o => { if (o.isMesh) { o.material.transparent = true; o.material.needsUpdate = true; } });
    this.anims.push({
      t: 0, dur: 0.45,
      step: t => {
        const f = ease.inCubic(t / 0.45);
        g.position.copy(to).multiplyScalar(f);
        g.traverse(o => { if (o.isMesh && !o.userData.disc) o.material.opacity = 1 - f; });
      },
      done: () => { this.holder.remove(g); },
    });
  }

  impact(slot, sound) {
    if (sound) sfx('seat');
    this.shake = .25;
    this.flash.intensity = 120;
    const p = FOCUS[slot].clone().multiplyScalar(this.scale * 2).add(this.holder.position).add(new THREE.Vector3(0, -2, 0));
    this.flash.position.copy(p).add(new THREE.Vector3(0, 1.5, 0));
    const sd = this.sparkData;
    for (let i = 0; i < 70; i++) {
      const k = sd.next = (sd.next + 1) % sd.n;
      const local = new THREE.Vector3((Math.random() - .5) * 3, (Math.random() - .5) * 1, (Math.random() - .5) * 3);
      sd.pos.set([p.x + local.x, p.y + local.y, p.z + local.z], k * 3);
      const v = new THREE.Vector3((Math.random() - .5), Math.random() * .8 + .2, (Math.random() - .5)).normalize().multiplyScalar(3 + Math.random() * 6);
      sd.vel.set([v.x, v.y, v.z], k * 3);
      sd.life[k] = .5 + Math.random() * .6;
      const hot = Math.random();
      sd.col.set(hot < .5 ? [2.5, 1.6, .5] : [.6, 1.8, 2.6], k * 3);
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(.5, 2, 3), transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    ring.rotation.x = -Math.PI / 2; ring.position.copy(p); ring.userData.t = 0;
    this.scene.add(ring); this.ringFx.push(ring);
  }

  // Swap a part to a new tier with the full detach/attach sequence. sound: the player is changing the part
  // (assembling a jet that was picked or bought, and putting a preview back, are silent)
  swap(slot, tiers, sound = false) {
    const old = this.parts[slot];
    this.tiers = { ...tiers };
    if (old) this.detach(old, slot);
    const g = this.makePart(slot, tiers);
    this.parts[slot] = g;
    this.holder.add(g);
    this.attach(g, slot, 0.3, sound);
  }

  highlight(slot) {
    this.slot = slot;
    for (const k in this.parts) {
      const mats = this.parts[k].userData.mats;
      for (const m in mats) if (mats[m].userData.uniforms) mats[m].userData.uniforms.uGlow.value = 0;
    }
    if (slot) {
      const f = FOCUS[slot];
      this.orbit.tTarget.set(f.x, f.y, f.z);
      this.orbit.idle = 0;
      this.orbit.tDist = (this.baseDist || 25) * .72;
    } else { this.orbit.tTarget.set(0, .2, 0); this.orbit.tDist = this.baseDist || 25; }
  }

  resize(w, h) { const a = w / h; this.camera.aspect = a; this.camera.fov = a < 1 ? Math.min(62, 38 * Math.pow(1 / a, .6)) : 38; this.camera.updateProjectionMatrix(); }

  update(dt, time) {
    const o = this.orbit;
    o.idle += dt;
    if (o.idle > 3 && !this.slot) o.tYaw += dt * 0.12;
    const ik = this.intro > 0 ? .7 : 1; if (this.intro > 0) this.intro -= dt;
    o.yaw += (o.tYaw - o.yaw) * Math.min(1, dt * 5 * ik);
    o.pitch += (o.tPitch - o.pitch) * Math.min(1, dt * 5 * ik * ik);
    o.dist += (o.tDist - o.dist) * Math.min(1, dt * 4 * ik * ik * ik);
    o.target.lerp(o.tTarget, Math.min(1, dt * 4));
    const narrow = Math.min(1.35, Math.max(1, 0.9 / this.camera.aspect)); // portrait phones need more distance
    const tgt = o.target.clone().multiplyScalar(this.scale || 1).add(new THREE.Vector3(0, this.holder.position.y - 2 - (this.camera.aspect < 1 ? 2.2 : 0), 0));
    const cp = new THREE.Vector3(Math.sin(o.yaw) * Math.cos(o.pitch), Math.sin(o.pitch), Math.cos(o.yaw) * Math.cos(o.pitch)).multiplyScalar(o.dist * narrow).add(tgt);
    if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt); cp.x += (Math.random() - .5) * this.shake * .6; cp.y += (Math.random() - .5) * this.shake * .6; }
    // stay inside the hall: under the vault, off the walls
    cp.x = THREE.MathUtils.clamp(cp.x, -HALL.x + 3, HALL.x - 3); cp.z = THREE.MathUtils.clamp(cp.z, HALL.z0 + 3, HALL.z1 + 20);
    const roofY = -2 + HALL.wall + (HALL.crown - HALL.wall) * (1 - (cp.x / HALL.x) ** 2) - 3;
    cp.y = THREE.MathUtils.clamp(cp.y, -1.2, roofY);
    this.camera.position.copy(cp);
    this.camera.lookAt(tgt);

    // the aircraft stands on its wheels on the pad
    if (this.restY != null) this.holder.position.y = this.restY;
    this.bay.update(dt);
    if (this.props) for (const p of this.props) {
      p.rotation.z += dt * 2.2;
      p.traverse(c => { if (c.userData.disc) c.material.opacity = 0; });
    }
    // variable nozzle preview: the petals / flaps cycle open-closed while the engine or nozzle is selected
    if (this.parts.nozzle) rigSetOpen(this.parts.nozzle, this.slot === 'nozzle' || this.slot === 'engine' ? .5 - .5 * Math.cos(time * 1.8) : 0, this.info);
    // internal bays: closed (stores hidden) unless the missile stack is selected, then the bays cycle open
    // swing wings: a slow spread-sweep cycle on display, quicker while the wings slot is selected
    if (this.parts.wings && this.info?.anim?.sweep) { const k = this.slot === 'wings' ? 1.2 : .45; rigSetSweep(this.parts.wings, Math.min(1, Math.max(0, .5 - .62 * Math.cos(time * k))), this.info); }
    if (this.parts.missiles && this.info?.anim?.slots) { // the doors live on the core, the stores on the missiles part
      // the loadout screen holds them open; picking the missiles part cycles them
      const t = this.bayOpen ? 1 : this.slot === 'missiles' ? Math.min(1, 1.25 * (.5 - .5 * Math.cos(time * 1.1))) : 0;
      const f = this._bayF = this.bayOpen ? Math.min(1, (this._bayF ?? 0) + dt * .8) : t;
      rigSetBay(this.parts.missiles, f, this.info); if (this.parts.core) rigSetBay(this.parts.core, f, this.info);
    }
    // selected part pulse
    if (this.slot && this.parts[this.slot]) {
      const mats = this.parts[this.slot].userData.mats;
      const busy = this.anims.some(a => a.t < a.dur && !a.keep);
      if (!busy) for (const m in mats) if (mats[m].userData.uniforms) mats[m].userData.uniforms.uGlow.value = .35 + Math.sin(time * 4) * .25;
    }

    for (const a of this.anims) { a.t += dt; a.step(Math.min(a.t, a.dur)); if (a.t >= a.dur && !a.fin) { a.fin = true; a.done?.(); } }
    this.anims = this.anims.filter(a => !a.fin);

    this.flash.intensity *= Math.pow(0.02, dt);
    const sd = this.sparkData;
    for (let i = 0; i < sd.n; i++) {
      if (sd.life[i] <= 0) { sd.pos[i * 3 + 1] = -999; continue; }
      sd.life[i] -= dt;
      sd.vel[i * 3 + 1] -= 9.8 * dt;
      for (let j = 0; j < 3; j++) sd.pos[i * 3 + j] += sd.vel[i * 3 + j] * dt;
      if (sd.pos[i * 3 + 1] < -1.7) { sd.pos[i * 3 + 1] = -1.7; sd.vel[i * 3 + 1] *= -.35; }
      const f = Math.max(sd.life[i], 0);
      sd.col[i * 3] *= .985; sd.col[i * 3 + 1] *= .975; sd.col[i * 3 + 2] *= .97;
      if (f <= 0) sd.pos[i * 3 + 1] = -999;
    }
    this.sparks.geometry.attributes.position.needsUpdate = true;
    this.sparks.geometry.attributes.color.needsUpdate = true;
    for (const r of this.ringFx) {
      r.userData.t += dt; const f = r.userData.t / .6;
      r.scale.setScalar(1 + f * 7); r.material.opacity = Math.max(0, 1 - f);
      if (f >= 1) { this.scene.remove(r); r.geometry.dispose(); r.material.dispose(); }
    }
    this.ringFx = this.ringFx.filter(r => r.userData.t < .6);
    this.dust.rotation.y += dt * .01;
  }
}


