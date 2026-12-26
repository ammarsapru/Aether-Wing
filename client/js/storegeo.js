// Store (missile, bomb, rocket pod) geometry for each real weapon in arsenal.js, nose along +Z, centred.
// Returns [material, geometry] pieces. Materials: store (body), fin, dome (seeker window), bandY / bandB
// (warhead / motor bands), dark, olive (bomb body). models.js hangs them on pylons, fx.js flies them.
import * as THREE from 'three';
import { lathe, box, cyl } from './geo.js?v=106';
import { ARSENAL } from './arsenal.js?v=106';

const TYPE_DIM = { ir: [2.9, .08], radar: [3.6, .11], lr: [3.9, .17], rkt: [2.0, .21], bomb: [2.3, .17], gbu: [2.9, .17], agm: [2.5, .15] };

// four fins (cruciform, rotated by rot) of span s (from the body surface), root chord c, tip chord ct, at z
function fins(r, s, c, ct, z, rot = Math.PI / 4, t = .012) {
  const out = [];
  for (let k = 0; k < 4; k++) {
    const sh = new THREE.Shape([new THREE.Vector2(-c / 2, 0), new THREE.Vector2(c / 2, 0), new THREE.Vector2(-c / 2 + ct, s), new THREE.Vector2(-c / 2, s)].map(v => v));
    const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false });
    g.translate(0, 0, -t / 2); g.rotateY(-Math.PI / 2); // shape x → z (chord), shape y → y (span)
    g.translate(0, r * .9, z); g.rotateZ(k * Math.PI / 2 + rot);
    out.push(g);
  }
  return out;
}
const band = (r, z, w = .06) => cyl(r * 1.012, r * 1.012, w, 14).translate(0, 0, z);
const toZ = g => g; // lathe() already builds along +Z (geo.js)

export function storeParts(id, type) {
  const W = ARSENAL[id], t = W?.type ?? type, L = W?.look ?? {};
  const [len, r] = W ? [W.len, W.r] : TYPE_DIM[t] ?? [3.6, .11];
  const P = [];
  if (t === 'rkt') {
    if (W?.rail) { // WWII rocket on a zero-length rail: bare rocket
      P.push(['dark', toZ(lathe([[.001, len * .5], [r * .8, len * .42], [r, len * .3], [r, -len * .5]], 10))]);
      for (const f of fins(r, r * 2.4, len * .2, len * .2, -len * .4, 0)) P.push(['fin', f]);
      return P;
    }
    P.push(['olive', toZ(lathe([[r * .45, len * .5], [r, len * .4], [r, -len * .44], [r * .75, -len * .5]], 14))]);
    for (let k = 0; k < 7; k++) { const a = k / 6 * Math.PI * 2; P.push(['dark', cyl(.035, .035, .05, 6).translate(k ? Math.cos(a) * r * .55 : 0, k ? Math.sin(a) * r * .55 : 0, len * .5)]); }
    P.push(['bandY', band(r, -len * .2, .08)]);
    return P;
  }
  if (t === 'bomb' || t === 'gbu') {
    const fab = L.fab, ww2 = L.ww2;
    const body = ww2 ? [[.001, len * .5], [r * .7, len * .38], [r, len * .2], [r, -len * .1], [r * .5, -len * .4], [r * .4, -len * .5]]
      : fab ? [[.001, len * .5], [r * .8, len * .38], [r, len * .22], [r, -len * .18], [r * .55, -len * .4], [r * .5, -len * .5]]
        : [[.001, len * .5], [r * .55, len * .4], [r, len * .2], [r, -len * .2], [r * .45, -len * .42], [r * .4, -len * .5]];
    P.push(['olive', toZ(lathe(body, 14))]);
    P.push(['bandY', band(r, len * .3, .05)]); P.push(['bandY', band(r, len * .24, .05)]);
    if (ww2) for (let k = 0; k < 4; k++) P.push(['fin', box(.01, r * 2.3, len * .22).translate(0, 0, -len * .42).rotateZ(k * Math.PI / 2)]);
    else if (L.kit === 'jdam') { // GPS tail kit and fuselage strakes
      P.push(['store', cyl(r * .5, r * .75, len * .2, 12).translate(0, 0, -len * .42)]);
      for (const f of fins(r * .55, r * 1.5, len * .14, len * .1, -len * .44, Math.PI / 4)) P.push(['fin', f]);
      for (let k = 0; k < 4; k++) P.push(['store', box(.02, r * .35, len * .32).translate(0, r * 1.05, len * .02).rotateZ(k * Math.PI / 2 + Math.PI / 4)]);
    } else if (L.kit === 'sdb') { // slim glide bomb with folded wings on its back
      P.push(['store', box(r * 1.6, .025, len * .55).translate(0, r * 1.02, 0)]);
      for (const f of fins(r * .6, r * 1.2, len * .12, len * .08, -len * .44, Math.PI / 4)) P.push(['fin', f]);
    } else {
      for (const f of fins(r * .5, r * 1.5, len * .18, len * .12, -len * .4)) P.push(['fin', f]);
    }
    if (L.kit === 'laser') { // seeker head with canards
      P.push(['store', cyl(r * .35, r * .55, len * .14, 12).translate(0, 0, len * .55)]);
      P.push(['dome', new THREE.SphereGeometry(r * .36, 10, 8).translate(0, 0, len * .62)]);
      for (const f of fins(r * .45, r * 1.1, len * .1, len * .05, len * .5, 0)) P.push(['fin', f]);
    }
    return P;
  }
  // missiles (AAM and AGM)
  const dome = L.nose === 'dome' || t === 'ir' || W?.seek === 'ir';
  const nose = dome ? [[.001, len * .5], [r * .7, len * .485], [r, len * .45]] : [[.001, len * .5], [r * .45, len * .44], [r * .85, len * .36], [r, len * .3]];
  P.push(['store', toZ(lathe([...nose, [r, -len * .5], [r * .85, -len * .5 - .02]], 14))]);
  if (dome) P.push(['dome', new THREE.SphereGeometry(r * .72, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).translate(0, 0, len * .465)]);
  P.push(['bandY', band(r, len * .22)]); P.push(['bandB', band(r, -len * .05, .05)]);
  // tail
  const tl = L.tail ?? 'big';
  if (tl === 'grid') { // lattice fins: a frame with cross bars
    for (let k = 0; k < 4; k++) {
      const rot = k * Math.PI / 2 + Math.PI / 4, h = r * 2.2, w = len * .07;
      for (const [x0, y0, bw, bh] of [[0, h / 2, .012, h], [0, h, w, .012], [0, .02, w, .012], [w / 2, h / 2, .012, h], [-w / 2, h / 2, .012, h]])
        P.push(['fin', box(.015, bh === .012 ? .012 : bh, bw === .012 ? .012 : bw).translate(0, r + y0, -len * .47 + x0).rotateZ(rot)]);
      for (let j = 1; j < 4; j++) P.push(['fin', box(.008, .008, w).translate(0, r + h * j / 4, -len * .47).rotateZ(rot)]);
    }
  } else {
    const sp = tl === 'small' ? r * 1.2 : tl === 'clip' ? r * 1.9 : tl === 'roll' ? r * 2.6 : r * 2.4;
    const c = len * (tl === 'small' ? .1 : .15);
    for (const f of fins(r, sp, c, tl === 'clip' ? c * .55 : c * .35, -len * .42)) P.push(['fin', f]);
    if (tl === 'roll') for (let k = 0; k < 4; k++) P.push(['dark', cyl(r * .35, r * .35, .02, 10).rotateY(Math.PI / 2).translate(0, r + sp * .85, -len * .44).rotateZ(k * Math.PI / 2 + Math.PI / 4)]); // rollerons
  }
  // mid-body wings
  const md = L.mid ?? (t === 'agm' ? 'big' : 'none');
  if (md === 'big') for (const f of fins(r, r * 3.2, len * .24, len * .02, -len * .02)) P.push(['fin', f]);
  else if (md === 'clip') for (const f of fins(r, r * 1.7, len * .14, len * .08, -len * .02)) P.push(['fin', f]);
  else if (md === 'butterfly') for (const f of fins(r, r * 2.6, len * .12, len * .16, len * .02)) P.push(['fin', f]); // wider at the tip
  if (L.strake) for (let k = 0; k < 4; k++) P.push(['fin', box(.012, r * .55, len * .55).translate(0, r * 1.15, -len * .08).rotateZ(k * Math.PI / 2 + Math.PI / 4)]);
  if (L.can) for (const f of fins(r, r * (L.can === 2 ? 1.6 : 1.1), len * .07, .01, len * .3, Math.PI / 4)) P.push(['fin', f]);
  if (L.intake) for (const sx of [1, -1]) P.push(['store', box(r * .55, r * .45, len * .3).translate(sx * r * .55, -r * .9, -len * .12)]);
  return P;
}
export const STORE_COLORS = { store: 0xe2e4e6, fin: 0xb8bcc1, dome: 0x2a2f38, bandY: 0xd9a514, bandB: 0x6e4b2a, dark: 0x2b2f33, olive: 0x6b7454 };
export const storeDims = (id, type) => { const W = ARSENAL[id]; return W ? [W.len, W.r] : TYPE_DIM[W?.type ?? type] ?? [3.6, .11]; };
