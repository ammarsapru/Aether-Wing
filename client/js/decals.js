// Painted markings: one shared 1024x512 white-ink atlas, tinted per decal by
// vertex colour, projected onto the airframe surfaces with DecalGeometry.
// All emblems are original designs (no national insignia or real unit marks).
import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';

const AW = 1024, AH = 1536; // rows below 1024: grey low-visibility copies of the national marks
const GLYPHS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-/.';
const cells = {};
let _atlas;

function drawAtlas() {
  const c = document.createElement('canvas'); c.width = AW; c.height = AH;
  const g = c.getContext('2d');
  g.clearRect(0, 0, AW, AH);
  g.fillStyle = '#fff'; g.strokeStyle = '#fff';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const cell = (name, x, y, w, h) => { cells[name] = { u0: x / AW, v0: 1 - (y + h) / AH, u1: (x + w) / AW, v1: 1 - y / AH, aspect: w / h }; };
  // Row 0-1: stencil glyphs, 32 x 64 px each (with a 2px gutter for mip bleed)
  g.font = 'bold 56px "Arial Narrow", "Roboto Condensed", Arial, sans-serif';
  [...GLYPHS].forEach((ch, i) => {
    const x = (i % 32) * 32, y = Math.floor(i / 32) * 64;
    g.save(); g.translate(x + 16, y + 34); g.scale('MW'.includes(ch) ? .56 : .78, 1); g.fillText(ch, 0, 0); g.restore();
    // stencil bridges: thin horizontal cut through the middle of round letters
    if ('0689ABDOPQR'.includes(ch)) { g.save(); g.globalCompositeOperation = 'destination-out'; g.fillRect(x + 6, y + 32, 20, 2.5); g.restore(); }
    cell('g' + ch, x + 2, y + 4, 28, 58);
  });
  // Row 2: stencil words, 256 x 64
  const word = (name, txt, i, arrow = 0) => {
    const x = i * 256, y = 128;
    g.save(); g.font = 'bold 40px "Arial Narrow", Arial, sans-serif';
    g.translate(x + 128 + arrow * 18, y + 34); g.scale(.82, 1); g.fillText(txt, 0, 0); g.restore();
    if (arrow) { // arrow pointing to the release handle
      const ax = arrow > 0 ? x + 18 : x + 238, d = arrow > 0 ? 1 : -1;
      g.beginPath(); g.moveTo(ax, y + 32); g.lineTo(ax + d * 22, y + 18); g.lineTo(ax + d * 22, y + 26); g.lineTo(ax + d * 38, y + 26);
      g.lineTo(ax + d * 38, y + 38); g.lineTo(ax + d * 22, y + 38); g.lineTo(ax + d * 22, y + 46); g.closePath(); g.fill();
    }
    g.lineWidth = 3; g.strokeRect(x + 6, y + 8, 244, 50);
    cell(name, x + 3, y + 4, 250, 58);
  };
  word('RESCUE', 'RESCUE', 0, 1);
  word('NOSTEP', 'NO STEP', 1);
  word('DANGER', 'DANGER', 2);
  word('NOPUSH', 'NO PUSH', 3);
  // Row 3: 128 x 128 symbols
  const sym = (name, i, fn) => { const x = i * 128, y = 192; g.save(); g.translate(x, y); fn(); g.restore(); cell(name, x + 2, y + 2, 124, 124); };
  // winged chevron emblem (original): ring, chevron, swept wings
  sym('emblem', 0, () => {
    g.lineWidth = 9; g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(64, 26); g.lineTo(96, 84); g.lineTo(64, 68); g.lineTo(32, 84); g.closePath(); g.fill();
    for (const d of [1, -1]) { g.beginPath(); g.moveTo(64 + d * 14, 70); g.lineTo(64 + d * 62, 58); g.lineTo(64 + d * 58, 70); g.lineTo(64 + d * 20, 80); g.closePath(); g.fill(); }
    g.beginPath(); g.arc(64, 96, 6, 0, Math.PI * 2); g.fill();
  });
  // ejection seat warning triangle
  sym('eject', 1, () => {
    g.lineWidth = 10; g.lineJoin = 'round'; g.beginPath(); g.moveTo(64, 12); g.lineTo(118, 110); g.lineTo(10, 110); g.closePath(); g.stroke();
    g.fillRect(56, 50, 16, 40); g.fillRect(46, 84, 36, 10); g.beginPath(); g.arc(64, 42, 8, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(64, 20); g.lineTo(78, 36); g.lineTo(50, 36); g.closePath(); g.fill();
  });
  // intake danger chevron
  sym('chevron', 2, () => {
    g.beginPath(); g.moveTo(8, 20); g.lineTo(64, 76); g.lineTo(120, 20); g.lineTo(120, 52); g.lineTo(64, 108); g.lineTo(8, 52); g.closePath(); g.fill();
  });
  // squadron stripes: three diagonal bars
  sym('stripes', 3, () => {
    for (let k = 0; k < 3; k++) { g.beginPath(); const o = k * 40; g.moveTo(o, 128); g.lineTo(o + 24, 128); g.lineTo(o + 64, 0); g.lineTo(o + 40, 0); g.closePath(); g.fill(); }
  });
  // checker band
  sym('checker', 4, () => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2 === 0) g.fillRect(i * 32, j * 32, 32, 32); });
  // lightning bolt flash
  sym('bolt', 5, () => {
    g.beginPath(); g.moveTo(4, 70); g.lineTo(70, 44); g.lineTo(60, 62); g.lineTo(124, 40); g.lineTo(58, 90); g.lineTo(66, 70); g.closePath(); g.fill();
  });
  // low-vis emblem: outline only
  sym('emblemLo', 6, () => {
    g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(64, 26); g.lineTo(96, 84); g.lineTo(64, 68); g.lineTo(32, 84); g.closePath(); g.stroke();
    for (const d of [1, -1]) { g.beginPath(); g.moveTo(64 + d * 14, 70); g.lineTo(64 + d * 62, 58); g.lineTo(64 + d * 58, 70); g.lineTo(64 + d * 20, 80); g.closePath(); g.stroke(); }
  });
  // walkway corner / refuel marker: open square with a dot
  sym('mark', 7, () => { g.lineWidth = 10; g.strokeRect(14, 14, 100, 100); g.beginPath(); g.arc(64, 64, 18, 0, Math.PI * 2); g.fill(); });
  // Row 4: long fin band with chevrons, 512 x 64; and a plain bar 256 x 32
  { const x = 0, y = 320; g.fillRect(x + 4, y + 8, 504, 10); g.fillRect(x + 4, y + 46, 504, 10);
    for (let k = 0; k < 9; k++) { const o = x + 14 + k * 56; g.beginPath(); g.moveTo(o, y + 22); g.lineTo(o + 22, y + 22); g.lineTo(o + 36, y + 32); g.lineTo(o + 22, y + 42); g.lineTo(o, y + 42); g.lineTo(o + 14, y + 32); g.closePath(); g.fill(); }
    cell('band', x + 2, y + 4, 508, 56); }
  { const x = 512, y = 330; g.fillRect(x, y, 256, 24); cell('bar', x + 4, y + 4, 248, 16); }
  // Row 5: livery insignia (livery.js), 128 x 128, all original designs
  const sym5 = (name, i, fn) => { const x = i * 128, y = 384; g.save(); g.translate(x, y); fn(); g.restore(); cell(name, x + 2, y + 2, 124, 124); };
  sym5('star4', 0, () => { // four-point compass star in a ring
    g.lineWidth = 8; g.beginPath(); g.arc(64, 64, 50, 0, Math.PI * 2); g.stroke();
    g.beginPath(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 - Math.PI / 2, r = k % 2 ? 14 : 44; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.closePath(); g.fill();
  });
  sym5('trident', 1, () => { // trident over a wave
    g.fillRect(58, 30, 12, 66);
    for (const x of [30, 64, 98]) { g.beginPath(); g.moveTo(x, 10); g.lineTo(x + 10, 32); g.lineTo(x - 10, 32); g.closePath(); g.fill(); }
    g.fillRect(26, 30, 10, 26); g.fillRect(92, 30, 10, 26); g.fillRect(26, 50, 76, 10);
    g.lineWidth = 9; g.beginPath(); g.moveTo(8, 110); for (let k = 0; k <= 8; k++) g.quadraticCurveTo(8 + k * 14 + 7, k % 2 ? 98 : 122, 8 + (k + 1) * 14, 110); g.stroke();
  });
  sym5('skull', 2, () => { // skull on swept wings
    for (const d of [1, -1]) { g.beginPath(); g.moveTo(64 + d * 22, 62); g.lineTo(64 + d * 62, 40); g.lineTo(64 + d * 58, 56); g.lineTo(64 + d * 62, 62); g.lineTo(64 + d * 56, 74); g.lineTo(64 + d * 26, 80); g.closePath(); g.fill(); }
    g.beginPath(); g.arc(64, 54, 28, Math.PI, 0); g.lineTo(92, 74); g.lineTo(80, 80); g.lineTo(80, 100); g.lineTo(48, 100); g.lineTo(48, 80); g.lineTo(36, 74); g.closePath(); g.fill();
    g.save(); g.globalCompositeOperation = 'destination-out';
    for (const x of [52, 76]) { g.beginPath(); g.arc(x, 62, 8, 0, Math.PI * 2); g.fill(); }
    g.beginPath(); g.moveTo(64, 72); g.lineTo(70, 82); g.lineTo(58, 82); g.closePath(); g.fill();
    for (const x of [56, 64, 72]) g.fillRect(x - 1.5, 88, 3, 12);
    g.restore();
  });
  sym5('firebird', 3, () => { // rising bird of flame
    g.beginPath(); g.moveTo(64, 8); g.quadraticCurveTo(74, 34, 70, 52); g.quadraticCurveTo(96, 30, 122, 24); g.quadraticCurveTo(100, 50, 84, 64);
    g.quadraticCurveTo(104, 66, 116, 58); g.quadraticCurveTo(102, 84, 74, 84); g.lineTo(84, 120); g.lineTo(64, 98); g.lineTo(44, 120); g.lineTo(54, 84);
    g.quadraticCurveTo(26, 84, 12, 58); g.quadraticCurveTo(24, 66, 44, 64); g.quadraticCurveTo(28, 50, 6, 24); g.quadraticCurveTo(32, 30, 58, 52); g.quadraticCurveTo(54, 34, 64, 8); g.closePath(); g.fill();
  });
  { // nose art: shark mouth (open end to the right (+u), the corner of the mouth to the left) and its teeth
    const x = 640, y = 384, W = 192, H = 96;
    const mouth = () => { g.beginPath(); g.moveTo(x + 6, y + 50); g.quadraticCurveTo(x + 70, y - 6, x + 188, y + 10); g.quadraticCurveTo(x + 150, y + 48, x + 188, y + 88); g.quadraticCurveTo(x + 70, y + 104, x + 6, y + 50); g.closePath(); };
    mouth(); g.fill(); cell('shark', x + 2, y + 2, W - 4, H - 4);
    const qb = (p0, c, p1, t) => [(1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0], (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1]];
    const ox = x + 192; g.beginPath();
    for (let k = 1; k < 10; k++) { // upper jaw teeth point down, lower jaw teeth point up
      const t = k / 10, [ux, uy] = qb([6, 50], [70, -6], [188, 10], t), [lx, ly] = qb([188, 88], [70, 104], [6, 50], 1 - t), s = 4 + 5 * t;
      g.moveTo(ox + ux - s, y + uy - 1); g.lineTo(ox + ux + s, y + uy - 1); g.lineTo(ox + ux, y + uy + s * 2.2); g.closePath();
      g.moveTo(ox + lx - s, y + ly + 1); g.lineTo(ox + lx + s, y + ly + 1); g.lineTo(ox + lx, y + ly - s * 2.2); g.closePath();
    }
    g.fill(); cell('teeth', ox + 2, y + 2, W - 4, H - 4);
  }
  // Row 6: national markings, drawn in their own colours (stamped with a white tint so the texture shows)
  const nat = (name, i, fn) => { const x = i * 128, y = 512; g.save(); g.translate(x, y); fn(); g.restore(); cell(name, x + 2, y + 2, 124, 124); };
  const disc = (r, col) => { g.fillStyle = col; g.beginPath(); g.arc(64, 64, r, 0, Math.PI * 2); g.fill(); };
  const star = (cx, cy, R, r, col, rot = -Math.PI / 2) => { g.fillStyle = col; g.beginPath(); for (let k = 0; k < 10; k++) { const a = rot + k * Math.PI / 5, q = k % 2 ? r : R; g.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } g.closePath(); g.fill(); };
  const rings = cols => cols.forEach(([r, c]) => disc(r, c));
  nat('nat_us', 0, () => { // star and bar
    g.fillStyle = '#fff'; g.fillRect(4, 44, 120, 40); g.fillStyle = '#1c2f6b'; g.fillRect(2, 42, 124, 4); g.fillRect(2, 82, 124, 4); g.fillRect(2, 42, 4, 44); g.fillRect(122, 42, 4, 44);
    g.fillStyle = '#b22234'; g.fillRect(6, 59, 116, 10);
    disc(36, '#1c2f6b'); star(64, 64, 33, 13, '#fff'); });
  nat('nat_ru', 1, () => { star(64, 66, 62, 25, '#d52b1e'); star(64, 66, 58, 23, '#1d3f9a'); star(64, 66, 52, 21, '#fff'); star(64, 66, 44, 17, '#d52b1e'); });
  nat('nat_cn', 2, () => { // PLAAF: star and side bars, both edged in yellow, with 八一 in the star
    g.fillStyle = '#ffd400'; g.fillRect(2, 60, 124, 22); g.fillStyle = '#d52b1e'; g.fillRect(5, 63, 118, 16);
    star(64, 68, 46, 18.4, '#ffd400'); star(64, 68, 40, 16, '#d52b1e');
    g.fillStyle = '#ffd400'; g.font = 'bold 22px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('\u516b\u4e00', 64, 72); });
  nat('nat_fr', 3, () => rings([[60, '#d52b1e'], [40, '#fff'], [20, '#1d3f9a']]));
  nat('nat_uk', 4, () => rings([[60, '#1d3f9a'], [40, '#fff'], [20, '#d52b1e']]));
  nat('nat_in', 5, () => rings([[60, '#ff9933'], [40, '#fff'], [20, '#138808']]));
  nat('nat_jp', 6, () => rings([[60, '#fff'], [48, '#bc002d']]));
  nat('nat_se', 7, () => { // three crowns on blue
    disc(60, '#fecc02'); disc(53, '#1d3f9a');
    const crown = (cx, cy, w) => { g.fillStyle = '#fecc02'; g.beginPath(); g.moveTo(cx - w, cy + w * .5); g.lineTo(cx - w, cy - w * .3); g.lineTo(cx - w * .5, cy); g.lineTo(cx, cy - w * .6); g.lineTo(cx + w * .5, cy); g.lineTo(cx + w, cy - w * .3); g.lineTo(cx + w, cy + w * .5); g.closePath(); g.fill(); };
    crown(45, 48, 14); crown(83, 48, 14); crown(64, 84, 14); });
  // Pakistan roundel in the free row-5 cell
  { g.save(); g.translate(512, 384); rings([[60, '#01411c'], [30, '#fff']]); g.restore(); cell('nat_pk', 514, 386, 124, 124); }
  // Row 7: national flags for the fin, 112 x 76 each
  const flag = (name, i, fn) => { const x = i * 112 + 4, y = 644, W = 104, H = 70; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, W, H); g.clip(); fn(W, H); g.restore(); cell(name, x + 1, y + 1, W - 2, H - 2); };
  const hband = (cols) => (W, H) => cols.forEach((c, k) => { g.fillStyle = c; g.fillRect(0, k * H / cols.length, W, H / cols.length + .5); });
  const vband = (cols) => (W, H) => cols.forEach((c, k) => { g.fillStyle = c; g.fillRect(k * W / cols.length, 0, W / cols.length + .5, H); });
  flag('flag_us', 0, (W, H) => { g.translate(W, 0); g.scale(-1, 1); // canton toward the leading edge for (let k = 0; k < 13; k++) { g.fillStyle = k % 2 ? '#fff' : '#b22234'; g.fillRect(0, k * H / 13, W, H / 13 + .5); }
    g.fillStyle = '#3c3b6e'; g.fillRect(0, 0, W * .42, H * 7 / 13); g.fillStyle = '#fff';
    for (let r = 0; r < 5; r++) for (let c2 = 0; c2 < 6; c2++) { g.beginPath(); g.arc(4 + c2 * 7, 4 + r * 7, 1.6, 0, Math.PI * 2); g.fill(); } });
  flag('flag_ru', 1, hband(['#fff', '#0039a6', '#d52b1e']));
  flag('flag_cn', 2, (W, H) => { // PLAAF fins carry the star, not the flag
    star(W / 2, H / 2 + 3, 34, 13.6, '#ffd400'); star(W / 2, H / 2 + 3, 29, 11.6, '#d52b1e');
    g.fillStyle = '#ffd400'; g.font = 'bold 16px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('\u516b\u4e00', W / 2, H / 2 + 5); });
  flag('flag_fr', 3, vband(['#ef4135', '#fff', '#0055a4'])); // cell x=0 is the fin's trailing edge: blue leads
  flag('flag_uk', 4, vband(['#1d3f9a', '#fff', '#c8102e'])); // RAF fin flash, red leading
  { const x = 4 * 112 + 4, y = 644; g.clearRect(x, y, 104, 70); // the RAF flash is a narrow upright block, not a flag
    ['#1d3f9a', '#fff', '#c8102e'].forEach((c2, k) => { g.fillStyle = c2; g.fillRect(x + k * 14, y, 14.5, 70); }); cell('flag_uk', x + 1, y + 1, 40, 68); }
  flag('flag_se', 5, (W, H) => { g.fillStyle = '#006aa7'; g.fillRect(0, 0, W, H); g.fillStyle = '#fecc02'; g.fillRect(W * .31, 0, W * .12, H); g.fillRect(0, H * .41, W, H * .18); });
  flag('flag_in', 6, vband(['#ff9933', '#fff', '#138808'])); // IAF fin flash, green leading
  flag('flag_jp', 7, (W, H) => { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#bc002d'; g.beginPath(); g.arc(W / 2, H / 2, H * .3, 0, Math.PI * 2); g.fill(); });
  flag('flag_pk', 8, (W, H) => { // PAF fin flash: the national flag, white hoist band toward the leading edge
    g.fillStyle = '#01411c'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; g.fillRect(0, 0, W * .25, H);
    const cx = W * .625, cy = H * .5; // crescent and star centred in the green, horns toward the fly (trailing edge)
    g.fillStyle = '#fff'; g.beginPath(); g.arc(cx - H * .04, cy, H * .3, 0, Math.PI * 2); g.fill(); g.fillStyle = '#01411c'; g.beginPath(); g.arc(cx + H * .04, cy - H * .06, H * .25, 0, Math.PI * 2); g.fill();
    star(cx + H * .14, cy - H * .2, H * .1, H * .04, '#fff', -.6); });
  // Row 8: more national markings (y 768); row 9: their flags (y 904)
  const nat2 = (name, i, fn) => { const x = i * 128, y = 768; g.save(); g.translate(x, y); fn(); g.restore(); cell(name, x + 2, y + 2, 124, 124); };
  nat2('nat_de', 0, () => { // Luftwaffe Eisernes Kreuz: flared black cross edged in white
    const pate = (r0, w0, w1, R, col) => { g.fillStyle = col; g.beginPath();
      for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, c = Math.cos(a), sn = Math.sin(a), P = (u, v) => g.lineTo(64 + c * u - sn * v, 64 + sn * u + c * v);
        P(r0, -w0); P(R, -w1); P(R, w1); P(r0, w0); }
      g.closePath(); g.fill(); };
    pate(0, 14, 30, 61, '#fff'); pate(0, 9, 24, 55, '#111'); });
  nat2('nat_tr', 1, () => { disc(60, '#e30a17'); disc(42, '#fff'); disc(26, '#e30a17'); });
  const flag2 = (name, i, fn) => { const x = i * 112 + 4, y = 904, W = 104, H = 70; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, W, H); g.clip(); fn(W, H); g.restore(); cell(name, x + 1, y + 1, W - 2, H - 2); };
  nat2('nat_su', 2, () => { star(64, 66, 62, 25, '#d52b1e'); star(64, 66, 56, 22.4, '#fff'); star(64, 66, 48, 19.2, '#d52b1e'); }); // Soviet star
  nat2('nat_dew', 3, () => { // WWII Balkenkreuz: straight black cross with white flanks
    g.fillStyle = '#fff'; g.fillRect(44, 4, 40, 120); g.fillRect(4, 44, 120, 40);
    g.fillStyle = '#111'; g.fillRect(54, 4, 20, 120); g.fillRect(4, 54, 120, 20); });
  nat2('nat_usw', 4, () => { // 1943 star and bar, no red stripe
    g.fillStyle = '#1c2f6b'; g.fillRect(2, 44, 124, 40); g.fillStyle = '#fff'; g.fillRect(6, 48, 116, 32);
    disc(38, '#1c2f6b'); star(64, 64, 35, 14, '#fff'); });
  nat2('nat_ukw', 5, () => rings([[60, '#fecc02'], [54, '#1d3f9a'], [27, '#fff'], [21, '#c8102e']])); // RAF Type C1
  nat2('nat_ir', 6, () => rings([[60, '#239f40'], [40, '#fff'], [20, '#da0000']])); // IRIAF roundel: green, white, red
  flag2('flag_de', 0, hband(['#111', '#dd0000', '#ffce00']));
  flag2('flag_tr', 1, (W, H) => { g.fillStyle = '#e30a17'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; g.beginPath(); g.arc(W * .38, H * .5, H * .25, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#e30a17'; g.beginPath(); g.arc(W * .42, H * .5, H * .2, 0, Math.PI * 2); g.fill(); star(W * .6, H * .5, H * .12, H * .05, '#fff', 0); });
  flag2('flag_su', 2, (W, H) => { star(W / 2, H / 2 + 3, 34, 13.6, '#d52b1e'); star(W / 2, H / 2 + 3, 30, 12, '#fff'); star(W / 2, H / 2 + 3, 25, 10, '#d52b1e'); });
  flag2('flag_dew', 3, () => {}); // WWII German fins stay plain here
  flag2('flag_usw', 4, () => {});
  flag2('flag_ir', 6, hband(['#239f40', '#fff', '#da0000'])); // IRIAF fin flash: the tricolour, green on top
  flag2('flag_ukw', 5, (W, H) => { g.fillStyle = '#1d3f9a'; g.fillRect(0, 0, W * 11 / 24, H); g.fillStyle = '#fff'; g.fillRect(W * 11 / 24, 0, W * 2 / 24, H); g.fillStyle = '#c8102e'; g.fillRect(W * 13 / 24, 0, W, H); });
  // Rows from y 1024: low-visibility copies of every national mark and flag, one grey that is light where
  // the original is light. Stamped tinted with a darker shade of the skin they read tone-on-tone, like
  // the grey insignia real air forces use on combat jets.
  { let x = 0, y = 1024, rowH = 0;
    for (const n of Object.keys(cells).filter(k => /^(nat_|flag_)/.test(k))) {
      const C = cells[n], sx = Math.round(C.u0 * AW) - 2, sy = Math.round((1 - C.v1) * AH) - 2, w = Math.round((C.u1 - C.u0) * AW) + 4, h = Math.round((C.v1 - C.v0) * AH) + 4;
      if (x + w > AW) { x = 0; y += rowH; rowH = 0; }
      if (y + h > AH) break;
      const img = g.getImageData(sx, sy, w, h), d = img.data;
      for (let i = 0; i < d.length; i += 4) { const l = (.3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2]) / 255, v = Math.round(255 * (.42 + .58 * l)); d[i] = d[i + 1] = d[i + 2] = v; }
      g.putImageData(img, x, y); cell('lv_' + n, x + 2, y + 2, w - 4, h - 4);
      x += w; rowH = Math.max(rowH, h);
    }
  }
  g.fillStyle = '#fff';
  _atlas = new THREE.CanvasTexture(c);
  _atlas.colorSpace = THREE.SRGBColorSpace;
  _atlas.anisotropy = 4;
  return _atlas;
}

export function decalAtlas() { return _atlas ?? drawAtlas(); }

export function decalMaterial() {
  const m = new THREE.MeshStandardMaterial({
    map: decalAtlas(), vertexColors: true, alphaTest: 0.45, metalness: 0.25, roughness: 0.6,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  return m;
}

// ---------- projection ----------
const _rc = new THREE.Raycaster();
const _dummyMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const _m4 = new THREE.Matrix4(), _e = new THREE.Euler();
const v3 = () => new THREE.Vector3();

function hitSurface(mesh, origin, dir) {
  _rc.set(origin, dir); _rc.far = 50;
  const h = _rc.intersectObject(mesh, false)[0];
  if (!h) return null;
  const n = h.face.normal.clone();
  if (n.dot(dir) > 0) n.negate();
  return { p: h.point, n };
}

// Drop triangles that face away from the projector (the far side of thin fins/wings).
function keepFacing(g, n) {
  const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
  if (!P || !P.count) return null;
  const p = [], q = [], u = [];
  for (let t = 0; t < P.count; t += 3) {
    let d = 0;
    for (let k = 0; k < 3; k++) d += N.getX(t + k) * n.x + N.getY(t + k) * n.y + N.getZ(t + k) * n.z;
    if (d / 3 < 0.25) continue;
    for (let k = 0; k < 3; k++) { const i = t + k; p.push(P.getX(i), P.getY(i), P.getZ(i)); q.push(N.getX(i), N.getY(i), N.getZ(i)); u.push(U.getX(i), U.getY(i)); }
  }
  g.dispose();
  if (!p.length) return null;
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  o.setAttribute('normal', new THREE.Float32BufferAttribute(q, 3));
  o.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
  return o;
}

// Projects atlas cell `name` onto `target` (geometry or mesh) where a ray from
// `origin` along `dir` meets it. `up` sets the image's up direction on the surface.
export class Stamper {
  constructor(B) { this.B = B; this.targets = new Map(); }
  mesh(geo) {
    let m = this.targets.get(geo);
    if (!m) { if (!geo.boundingSphere) geo.computeBoundingSphere(); m = new THREE.Mesh(geo, _dummyMat); this.targets.set(geo, m); }
    return m;
  }
  stamp(geo, name, origin, dir, up, h, color, { w, depth = 0.35, rot = 0, flip = false } = {}) {
    const c = cells[name] ?? (decalAtlas(), cells[name]);
    if (!c) return null;
    const mesh = this.mesh(geo);
    const hit = hitSurface(mesh, origin, dir.clone().normalize());
    if (!hit) return null;
    const n = hit.n, u = up.clone().addScaledVector(n, -n.dot(up)).normalize();
    if (rot) u.applyAxisAngle(n, rot);
    const r = v3().crossVectors(u, n).normalize();
    _m4.makeBasis(r, u, n); _e.setFromRotationMatrix(_m4);
    const ww = w ?? h * c.aspect;
    const g = keepFacing(new DecalGeometry(mesh, hit.p, _e, v3().set(ww, h, depth)), n);
    if (!g) return null;
    const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      pos.setXYZ(i, pos.getX(i) + nor.getX(i) * .012, pos.getY(i) + nor.getY(i) * .012, pos.getZ(i) + nor.getZ(i) * .012);
      uv.setXY(i, c.u0 + (flip ? 1 - uv.getX(i) : uv.getX(i)) * (c.u1 - c.u0), c.v0 + uv.getY(i) * (c.v1 - c.v0));
      col[i * 3] = color.r; col[i * 3 + 1] = color.g; col[i * 3 + 2] = color.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.B.add('decal', g);
    return { p: hit.p, n, r, u };
  }
  // Text string, one glyph per projection so it wraps around curved skin.
  text(geo, str, origin, dir, up, h, color, { spacing = .58, align = 0 } = {}) {
    dir = dir.clone().normalize();
    const n = dir.clone().negate();
    const u = up.clone().addScaledVector(n, -n.dot(up)).normalize();
    const r = v3().crossVectors(u, n).normalize();
    const adv = h * spacing, len = str.length;
    const start = -(len - 1) / 2 * adv + align * (len - 1) / 2 * adv;
    [...str].forEach((ch, i) => {
      if (ch === ' ') return;
      const o = origin.clone().addScaledVector(r, start + i * adv);
      this.stamp(geo, 'g' + ch, o, dir, up, h, color, { w: h * .5 });
    });
  }
}
