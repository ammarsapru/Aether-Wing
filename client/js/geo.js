// Procedural geometry helpers. All aircraft are built in root space:
// +Z forward, +Y up, +X is the pilot's left.
import * as THREE from 'three';

// Make a closed mesh face outward (positive signed volume).
export function orient(g) {
  const p = g.attributes.position.array, ix = g.index.array;
  let v = 0;
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  if (v < 0) {
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
    g.index.needsUpdate = true;
  }
  g.computeVertexNormals();
  return g;
}

// Optional free-form station: pts = half profile [[x, y], ...] (x >= 0) from the top
// centre round to the bottom centre; it is sampled by a ray from (0, cy) at the
// ring angle (outermost hit), so it mixes with superellipse stations. full: pts is a
// whole closed loop round (0, cy) instead of a mirrored half; ps scales it about (0, cy).
function profAt(pts, c, s, cy, full = false, sc = 1) {
  const dx = full ? c : Math.abs(c), dy = s, n = pts.length;
  let best = -1;
  for (let k = 0; k < (full ? n : n - 1); k++) {
    const [ax, ay] = pts[k], [bx, by] = pts[(k + 1) % n], ex = bx - ax, ey = by - ay;
    const den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) continue;
    const wx = ax, wy = ay - cy;
    const t = (wx * ey - wy * ex) / den, u = (wx * dy - wy * dx) / den;
    if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6 && t > best) best = t;
  }
  if (best < 0) best = 0.01;
  best *= sc;
  if (full) return [best * dx, cy + best * dy];
  return [Math.sign(c || 1) * best * dx * (c === 0 ? 0 : 1), cy + best * dy];
}
// Superellipse loft along Z. stations: [{z, w, ht, hb, y, n, x}]
export function loft(stations, R = 22) {
  const pos = [], idx = [];
  for (const st of stations) {
    // n: superellipse exponent; nx/ny split it per axis (ny < 1.5 gives a sharp
    // side chine with a rounded top), nxb/nyb override the lower half.
    const n = st.n ?? 2.2, y0 = st.y ?? 0, x0 = st.x ?? 0;
    for (let i = 0; i < R; i++) {
      const a = (i / R) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a), lo = s < 0;
      const nx = (lo ? st.nxb : null) ?? st.nx ?? n, ny = (lo ? st.nyb : null) ?? st.ny ?? n;
      if (st.pts) { const q = profAt(st.pts, c, s, st.cy ?? 0, st.full, st.ps ?? 1); pos.push(x0 + q[0], y0 + q[1], st.z); continue; }
      const ex = Math.sign(c) * Math.pow(Math.abs(c), 2 / nx);
      const ey = Math.sign(s) * Math.pow(Math.abs(s), 2 / ny);
      pos.push(x0 + st.w * ex, y0 + (s >= 0 ? st.ht : st.hb) * ey, st.z);
    }
  }
  for (let k = 0; k < stations.length - 1; k++) {
    for (let i = 0; i < R; i++) {
      const a = k * R + i, b = k * R + (i + 1) % R, c = (k + 1) * R + i, d = (k + 1) * R + (i + 1) % R;
      idx.push(a, c, b, b, c, d);
    }
  }
  // caps
  const capAt = (k, flip) => {
    const st = stations[k];
    const ci = pos.length / 3;
    pos.push(st.x ?? 0, st.y ?? 0, st.z);
    for (let i = 0; i < R; i++) {
      const a = k * R + i, b = k * R + (i + 1) % R;
      flip ? idx.push(ci, a, b) : idx.push(ci, b, a);
    }
  };
  capAt(0, true);
  capAt(stations.length - 1, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return orient(g);
}

function nacaT(x) {
  return 5 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
}

// Lifting surface along +X span. secs: [{s, le, chord, t, y}]
export function wing(secs, N = 10) {
  const pos = [], idx = [];
  const xs = [];
  for (let i = 0; i <= N; i++) xs.push((1 - Math.cos(Math.PI * i / N)) / 2);
  const ring = 2 * N;
  for (const sc of secs) {
    const th = sc.t * sc.chord, y0 = sc.y ?? 0;
    for (let i = 0; i <= N; i++) pos.push(sc.s, y0 + nacaT(xs[i]) * th * (sc.camber ?? 1), sc.le - xs[i] * sc.chord);
    for (let i = N - 1; i >= 1; i--) pos.push(sc.s, y0 - nacaT(xs[i]) * th, sc.le - xs[i] * sc.chord);
  }
  for (let k = 0; k < secs.length - 1; k++) {
    for (let i = 0; i < ring; i++) {
      const a = k * ring + i, b = k * ring + (i + 1) % ring, c = (k + 1) * ring + i, d = (k + 1) * ring + (i + 1) % ring;
      idx.push(a, b, c, b, d, c);
    }
  }
  const capAt = (k, flip) => {
    const sc = secs[k], ci = pos.length / 3;
    pos.push(sc.s, sc.y ?? 0, sc.le - sc.chord * 0.4);
    for (let i = 0; i < ring; i++) {
      const a = k * ring + i, b = k * ring + (i + 1) % ring;
      flip ? idx.push(ci, b, a) : idx.push(ci, a, b);
    }
  };
  capAt(0, false);
  capAt(secs.length - 1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return orient(g);
}

// Tapered panel helper: root/tip with linear interpolation and n sections
export function taper({ s0, s1, le0, le1, c0, c1, t0 = 0.12, t1 = 0.09, dihedral = 0, y = 0, n = 4, round = 0 }) {
  const secs = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const s = s0 + (s1 - s0) * f;
    secs.push({ s, le: le0 + (le1 - le0) * f, chord: c0 + (c1 - c0) * f, t: t0 + (t1 - t0) * f, y: y + (s - s0) * Math.tan(dihedral) });
  }
  if (round > 0) { // rounded tip
    const last = secs[secs.length - 1];
    for (let k = 1; k <= 3; k++) {
      const f = k / 3, ang = f * Math.PI / 2;
      const sh = Math.cos(ang) * 0.85 + 0.15;
      secs.push({ s: last.s + round * Math.sin(ang), le: last.le - last.chord * (1 - sh) * 0.35, chord: last.chord * sh, t: last.t, y: last.y + round * Math.sin(ang) * Math.tan(dihedral) });
    }
  }
  return wing(secs);
}

// Mirror across X (left <-> right), fixing winding.
export function mirror(g) {
  const m = g.clone();
  m.scale(-1, 1, 1);
  return orient(m);
}

export function both(g) { return [g, mirror(g)]; }

// Body of revolution along Z from profile [[r, z], ...] (z ascending)
export function lathe(profile, seg = 20) {
  const pts = profile.map(([r, z]) => new THREE.Vector2(Math.max(r, 0.0001), z));
  const g = new THREE.LatheGeometry(pts, seg);
  g.rotateX(Math.PI / 2); // profile y -> +z
  g.deleteAttribute('uv');
  return orient(g);
}

export function cyl(r0, r1, len, seg = 12, open = false) {
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, open);
  g.rotateX(Math.PI / 2); // axis along Z, r1 at +Z
  return g;
}

// Move every vertex through fn(v: Vector3) (in place), then refresh normals.
export function warp(g, fn) {
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v); p.setXYZ(i, v.x, v.y, v.z); }
  p.needsUpdate = true; g.computeVertexNormals();
  return g;
}

export function box(w, h, d) { return new THREE.BoxGeometry(w, h, d); }

export function at(g, x, y, z, rx = 0, ry = 0, rz = 0) {
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

// Missile: body along Z, nose at +Z
export function missileGeo(len = 3, r = 0.09) {
  const parts = [];
  parts.push(lathe([[0.001, len * 0.5], [r * 0.6, len * 0.44], [r, len * 0.36], [r, -len * 0.5], [r * 0.85, -len * 0.5 - 0.02]], 10));
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    const fin = box(0.01, r * 3.2, len * 0.14);
    fin.translate(0, r * 1.6, -len * 0.42);
    fin.rotateZ(a);
    parts.push(fin);
    const can = box(0.01, r * 2.2, len * 0.08);
    can.translate(0, r * 1.1, len * 0.22);
    can.rotateZ(a);
    parts.push(can);
  }
  return parts;
}
