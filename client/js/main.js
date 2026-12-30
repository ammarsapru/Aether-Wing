import { boardHTML } from './scoreboard.js?v=134';
import * as THREE from 'three';
import { MotionBlurPass, wetU, guardBloom } from './real.js?v=134';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GradePass, gradeU } from './grade.js?v=134';
import { setStyle, inkU } from './materials.js?v=134';
import { Hangar } from './hangar.js?v=134';
import { Battle, makeRoster } from './battle.js?v=134';
import { Net, DEFAULT_SERVER } from './net.js?v=134';
import { AIRCRAFT, TIERS, byId, slotsFor, defaultParts, partPrice, effectiveStats, SQUAD_NAMES, SECTOR_NAMES, CALLSIGNS, GENS, genOf, tierState, UNLOCK_N, matchPool } from './data.js?v=134';
import { ARSENAL, NATIONS, armsOf, armsTier, storesOf } from './arsenal.js?v=134';
import { MODES, modeInfo, TEAM_MAX, cleanSize, sideSize, seatUsed, sizeFixed } from './modes.js?v=134';
import { MISSIONS, missionById, missionOpen } from './campaign.js?v=134';
import { WEAPONS, WEAPON_IDS, EMPTY, pairsFor, canCarry, fixLoad, ammoFor, pickFor, storePer } from './weapons.js?v=134';
import { initAudio, sfx, setMuted, muted } from './audio.js?v=134';
import { STAGES } from './stages.js?v=134';
import { view, updateView } from './view.js?v=134';
import { TouchControls, isTouch } from './touch.js?v=134';
import { ACTIONS, bindsFrom, defaultBinds, codeLabel, mouseCode } from './input.js?v=134';
import { Q, setQuality, probeQuality } from './quality.js?v=134';
import { initMusic } from './music.js?v=134';
import { setVoice } from './voice.js?v=134';
import { MEDALS, medalById, medalImg } from './medals.js?v=134';
import { ratingOf, rankOf, notesOf } from './character.js?v=134';
import { CUSTOM_MAX, PARTS as CX_PARTS, donorJets, canardDonors, newCustomId, registerCustom, cleanCustom } from './custom.js?v=134';
import { useCustomModel } from './models.js?v=134';
import { SCHEMES, CAMO, EMBLEMS, FINS, schemeById, schemeFor, resolveLivery, liveryColors, toCustom, cleanLivery } from './livery.js?v=134';
const music = initMusic();

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- save ----------
// Free play: a separate profile with every aircraft owned, every part at Mk III and every stage open.
// Career progress is kept untouched in its own save; the home-screen button switches between them.
const FREE = (() => { try { return new URLSearchParams(location.search).has('free') || localStorage.getItem('aetherwing-mode') === 'free'; } catch { return false; } })();
const SAVE_KEY = FREE ? 'aetherwing-free-v1' : 'aetherwing-save-v1';
const fresh = () => ({
  tracers: 'mix', tracerCol: 'auto',
  xp: 0, credits: 0, current: 'kestrel', callsign: 'Ace', invert: false, hiq: true, style: false, gfx: 2, stageSel: 'valley', stageMax: 0, matches: 0, wins: 0, kills: 0,
  fleet: { kestrel: newKit('kestrel') }, medals: {},
});
function newKit(id) { const eq = defaultParts(byId(id)), own = {}; for (const k in eq) own[k] = 1; return { eq, own }; }
// Older saves had five broad slots; spread them over the new subsystems.
function migrate(sv) {
  const MAP = { prop: { armament: ['guns', 'ordnance'], airframe: ['armor', 'fuel'], avionics: ['sight', 'radar'], engine: ['propeller'] },
    jet: { armament: ['missiles', 'gun'], airframe: ['fuel'], avionics: ['sensors', 'radar', 'cm'], engine: ['nozzle'] } };
  for (const id in sv.fleet) {
    const ac = byId(id), f = sv.fleet[id];
    if (!ac) { delete sv.fleet[id]; continue; } // a custom jet whose design could not be restored
    for (const [old, news] of Object.entries(MAP[ac.era])) for (const n of news) if (f.eq[n] === undefined && f.eq[old] !== undefined) { f.eq[n] = f.eq[old]; f.own[n] = f.own[old] ?? 1; }
    for (const k in defaultParts(ac)) { f.eq[k] ??= 0; f.own[k] ??= 1; }
    for (const k of ['armament', 'avionics']) { delete f.eq[k]; delete f.own[k]; }
  }
  return sv;
}
// custom jets (custom.js): every saved design is registered before anything looks an aircraft up
const useDesign = d => { const c = cleanCustom(d); if (!c) return null; registerCustom(c); useCustomModel(c); return c; };
let save = fresh();
try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && s.fleet) { s.customs = (s.customs ?? []).map(useDesign).filter(Boolean); save = migrate({ ...fresh(), ...s }); } if (!(save.gfx >= 2)) { save.hiq = true; save.gfx = 2; } } catch { }
save.customs = (save.customs ?? []).map(useDesign).filter(Boolean);
for (const id of Object.keys(save.fleet)) if (!byId(id)) delete save.fleet[id];
if (!byId(save.current)) save.current = 'kestrel';
save.qSel ??= save.hiq === false ? 'medium' : 'auto';
save.modeSel ??= 'sector'; save.size = cleanSize(save.size); save.campaign ??= {}; save.missionSel ??= 'm1'; save.stageSel ??= 'valley'; save.stageMax ??= 0; save.style ??= false; save.sens ??= 1; save.mouseLook ??= true; save.arcade ??= true; save.assist ??= 'reduced'; save.voice ??= true; save.tracers ??= 'mix'; save.tracerCol ??= 'auto'; save.binds = bindsFrom(save.binds);
// War Thunder style mouse aim becomes the default control style (once); Classic stays in Settings
if (!save.wtMig) { save.wtMig = 1; save.ctlMode = 'aim'; save.binds = defaultBinds('aim'); }
save.ctlMode ??= 'aim';
if ((save.wtMig || 0) < 2) { save.wtMig = 2; if (save.ctlMode === 'aim') save.binds = defaultBinds('aim'); } // mouse aim: W/S now pitch, Shift is the afterburner
if (!save.lookMig) { save.lookMig = 1; save.style = false; } // the realistic look arrives switched on once; Settings brings the anime style back
setStyle(save.style);
if (!save.realMig) { save.realMig = 1; if (save.modeSel !== 'mission') save.stageSel = 'kashmir'; } // the real-world theatres arrive selected once
if (!save.valleyMig) { save.valleyMig = 1; if (save.matches > 0 || save.stageMax > 0) save.stageMax = Math.min(STAGES.length - 1, save.stageMax + 1); }
if (FREE) { // everything unlocked, maxed and paid for
  for (const a of AIRCRAFT) { const k = save.fleet[a.id] ??= newKit(a.id); for (const p in k.eq) { if (!save.freeInit) k.eq[p] = 2; k.own[p] = 3; } }
  save.freeInit = 1; save.credits = 9999999; save.stageMax = STAGES.length - 1; save.grant1 = 1;
}
setVoice(save.voice !== false);
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { } };
// One-time grant so every aircraft and part can be bought and flown; Settings › Max credits refills it.
const MAX_CREDITS = 9999999;
if (!save.grant1) { save.credits = Math.max(save.credits, MAX_CREDITS); save.grant1 = 1; persist(); }

// levels: about two matches each at the start (a match is worth ~300-400 XP), slowly growing
const levelOf = xp => { let l = 1, need = 650, acc = 0; while (xp >= acc + need) { acc += need; l++; need = Math.round(need * 1.1); } return { l, into: xp - acc, need }; };
// every PICK_EVERY levels the pilot chooses one new aircraft (free) from a short list
const PICK_EVERY = 2;
const picksEarned = () => Math.floor((levelOf(save.xp).l - 1) / PICK_EVERY);
save.picksUsed ??= picksEarned(); // older saves: no flood of back-dated picks
const picksDue = () => Math.max(0, picksEarned() - save.picksUsed);

// ---------- renderer ----------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// Quality preset (quality.js): probed once on first launch, then Settings › Graphics quality overrides it.
if (!save.qProbe) { try { const r = probeQuality(renderer); save.qProbe = r.quality; save.qProbeInfo = r; } catch { save.qProbe = 'high'; } persist(); }
const qualityName = () => save.qSel === 'auto' ? save.qProbe : save.qSel;
setQuality(qualityName()); save.hiq = Q.name === 'high';
renderer.shadowMap.enabled = Q.shadows;
// Draw-call / triangle counters cover the whole frame (every pass), reset once per frame in frame().
renderer.info.autoReset = false;
// Render into a multisampled HDR target so post-processing keeps MSAA (the canvas antialias flag is ignored once a composer is used).
const msaaRT = new THREE.WebGLRenderTarget(view.w, view.h, { type: THREE.HalfFloatType, samples: renderer.capabilities.isWebGL2 ? Q.msaa : 0 });
const composer = new EffectComposer(renderer, msaaRT);
const rp = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
const bloom = new UnrealBloomPass(new THREE.Vector2(view.w, view.h), 0.45, 0.45, 0.92);
// GradePass replaces OutputPass (tone mapping + sRGB + the anime grade), so the pass count is unchanged on every device.
const grade = new GradePass();
const mblur = new MotionBlurPass(); // realistic look only (real.js)
function depthTargets() { // the blur reads the scene depth
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) if (!!Q.mblur !== !!rt.depthTexture) { rt.dispose(); rt.depthTexture = Q.mblur ? new THREE.DepthTexture(rt.width, rt.height, THREE.UnsignedIntType) : null; }
}
if (renderer.capabilities.isWebGL2) depthTargets();
guardBloom(bloom); // no invalid pixel may reach the glow
composer.addPass(rp); composer.addPass(mblur); composer.addPass(bloom); composer.addPass(grade);
// scene-only counters for the performance overlay (the scene pass is the first draw after the reset)
const sceneInfo = { calls: 0, tris: 0 };
rp.render = function (...a) { RenderPass.prototype.render.apply(this, a); sceneInfo.calls = renderer.info.render.calls; sceneInfo.tris = renderer.info.render.triangles; };
function applyQuality() {
  setQuality(qualityName()); save.hiq = Q.name === 'high';
  const n = renderer.capabilities.isWebGL2 ? Math.min(Q.msaa, renderer.capabilities.maxSamples) : 0;
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) if (rt.samples !== n) { rt.samples = n; rt.dispose(); }
  if (renderer.capabilities.isWebGL2) depthTargets();
  if (mode !== 'battle') renderer.shadowMap.enabled = Q.shadows;
  resize();
}

// Adaptive resolution: start at full sharpness (DPR up to 2), and only drop the render scale if the frame rate actually sags.
let dynScale = 1, fpsAcc = 0, fpsN = 0, fpsT = 0, fpsCool = 0;
function adapt(rawDt) {
  fpsAcc += rawDt; fpsN++; fpsT += rawDt; fpsCool -= rawDt;
  if (fpsT < 1.5) return;
  const fps = fpsN / fpsAcc; fpsAcc = fpsN = fpsT = 0;
  if (fpsCool > 0 || document.hidden) return;
  let next = dynScale;
  if (fps < 45 && dynScale > 0.55) next = Math.max(0.55, dynScale - (fps < 30 ? 0.2 : 0.1));
  // (the pixel ratio is floored at Q.dprMin in resize(), so on 1x screens the scale only bites on Low)
  else if (fps > 57 && dynScale < 1) next = Math.min(1, dynScale + 0.05);
  if (next !== dynScale) { dynScale = next; fpsCool = 2.5; resize(); }
}
function resize() {
  updateView();
  const pr = Math.max(Q.dprMin, Math.min(devicePixelRatio, Q.dprCap) * dynScale);
  renderer.setPixelRatio(pr); renderer.setSize(view.w, view.h, false);
  composer.setPixelRatio(pr); composer.setSize(view.w, view.h);
  inkU.uRes.value.set(Math.round(view.w * pr), Math.round(view.h * pr)); inkU.uPx.value = Math.max(1, 1.35 * pr);
  hangar?.resize(view.w, view.h); battle?.resize(view.w, view.h);
}

let hangar = null, battle = null, mode = 'home';
let ui = { tab: 'parts', slot: null, preview: null, fleetSel: save.current };

function show(id) { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('on', s.id === id); const b = document.getElementById('pickBadge'); if (b) b.style.display = id === 'home' && picksDue() ? '' : 'none'; }

// ---------- home UI ----------
function myAc() { return save.fleet[save.current]; }
function viewingId() { return ui.tab === 'fleet' ? ui.fleetSel : save.current; }
// What the hangar shows for an aircraft: its fitted parts plus the stores on its pylons (jets), and the rest of
// the fleet parked in the bays round the hall.
function showParts(id) {
  const ac = byId(id), f = save.fleet[id], eq = f?.eq ?? defaultParts(ac);
  return ac.era === 'jet' ? { ...eq, load: fixLoad(ac, eq, f?.load), pick: pickFor(ac, eq, f?.pick) } : eq;
}
// Liveries (livery.js) are saved per aircraft; null = the type's factory paint.
function designOf(id) { const a = byId(id); return a?.custom ? a.design : null; }
function liveryOf(id) { return cleanLivery(save.livery?.[id]); }
function setLivery(id, L) { (save.livery ??= {})[id] = L; persist(); }
// sound: only when the player is building their own design; picking or buying a jet assembles it in silence
function showAircraft(id, assemble = true, sound = false) {
  hangar.setLiveries(Object.fromEntries(Object.keys(save.livery ?? {}).map(k => [k, liveryOf(k)])));
  hangar.setAircraft(id, showParts(id), { assemble, sound });
  const others = AIRCRAFT.filter(a => save.fleet[a.id] && a.id !== id).sort((a, b) => (b.id === save.fav) - (a.id === save.fav) || b.price - a.price);
  hangar.setParked(others.slice(0, 4).map(a => ({ id: a.id, parts: showParts(a.id) })));
}
function toggleFav(id) { save.fav = save.fav === id ? null : id; persist(); sfx('click'); toast(save.fav ? `${byId(id).name} is your favourite: it waits in the hangar when you come back` : 'Favourite cleared'); renderLeft(); renderFav(); }
function renderFav() { const b = $('favBtn'); if (!b) return; const id = viewingId(), own = !!save.fleet[id]; b.style.display = own ? '' : 'none'; b.classList.toggle('on', save.fav === id); b.title = save.fav === id ? 'Your favourite (click to clear)' : 'Make this your favourite: it waits in the hangar when you come back'; }

function renderTop() {
  const L = levelOf(save.xp);
  $('lvl').textContent = L.l;
  $('xpfill').style.width = (L.into / L.need * 100).toFixed(1) + '%';
  $('xptext').textContent = `${L.into} / ${L.need} XP`;
  $('credits').textContent = save.credits.toLocaleString();
  $('muteBtn').textContent = muted ? '✕' : '♪';
  $('medalN').textContent = Object.values(save.medals ?? {}).reduce((s, n) => s + n, 0);
  if (!$('medalIco').src) $('medalIco').src = medalImg(medalById('ace'), 20);
}
// ---------- medal case ----------
function openMedals() {
  if (document.getElementById('medalBox')) return;
  const have = save.medals ?? {}, kinds = MEDALS.filter(m => have[m.id]).length;
  const el = document.createElement('div'); el.id = 'medalBox'; el.className = 'pe';
  el.style.cssText = 'position:fixed;inset:0;z-index:70;display:grid;place-items:center;background:rgba(3,6,12,.82)';
  el.innerHTML = `<div class="card panel" style="max-width:920px;width:94vw;padding:18px"><h2 class="title" style="margin:0 0 4px">Medal case</h2>
    <div style="font-size:13px;color:var(--mute);margin-bottom:12px">${kinds} of ${MEDALS.length} medals earned. Each one pops up the moment you earn it in a sortie and adds its XP to the match.</div>
    <div class="medgrid">${MEDALS.map(m => `<div class="medcard ${have[m.id] ? '' : 'no'}"><img src="${medalImg(m, 40)}" alt=""><span><b>${esc(m.name)}</b><small>${esc(m.desc)}</small><i>+${m.xp} XP${have[m.id] ? ` · earned ×${have[m.id]}` : ''}</i></span></div>`).join('')}</div>
    <button class="b" id="medalClose" style="margin-top:12px;background:none;border-color:var(--line)">Close</button></div>`;
  document.body.appendChild(el); sfx('click');
  el.addEventListener('click', e => { if (e.target === el || e.target.id === 'medalClose') { el.remove(); sfx('click'); } });
}

// combat rating (stock performance against every other type) and the type's known strengths and flaws
function characterCard(ac) {
  const r = ratingOf(ac), k = rankOf(ac), N = notesOf(ac);
  const li = (l, c) => l.map(t => `<i class="${c}">${esc(t)}</i>`).join('');
  return `<div class="rate"><b>${r.toFixed(1)}</b><span>Combat rating (stock)<br>${ac.custom ? 'Custom build' : `#${k.n} of ${k.of} in ${esc(genOf(ac).name)}`}</span></div>`
    + (N.pros.length || N.cons.length ? `<div class="tags">${li(N.pros, 'pro')}${li(N.cons, 'con')}</div>` : '');
}
function statRows(ac, parts, previewParts) {
  const s = effectiveStats(ac, parts), p = previewParts ? effectiveStats(ac, previewParts) : null;
  const rows = [
    ['Top speed', s => s.speed * 3.6, 1500, v => Math.round(v) + ''],
    ['Acceleration', s => s.accel, 120, v => Math.round(v) + ''],
    ['Turn rate', s => s.turn, 2.2, v => v.toFixed(2)],
    ['Roll rate', s => s.roll, 6, v => v.toFixed(1)],
    ['Hull', s => s.hp, 240, v => Math.round(v) + ''],
    ['Gun damage', s => s.gun, 40, v => v.toFixed(1)],
    ['Ordnance', s => s.ordnanceCount, 6, v => v + (ac.era === 'jet' ? ' msl' : ' rkt')],
    ['Radar', s => s.radar, 7000, v => (v / 1000).toFixed(1) + 'k'],
    ['Boost time', s => s.boostTime, 20, v => v.toFixed(1) + 's'],
    ['Armour', s => 1 - s.armor, .3, v => Math.round(v * 100) + '%'],
    ['Counter-meas.', s => s.cmCount, 5, v => v + (s.ecm ? '+ECM' : '')],
    ...(ac.era === 'jet' ? [['Lock speed', s => 1 / s.lock, 1.4, v => (1 / v).toFixed(2) + 's'], ['Lock cone', s => s.lockCone, 45, v => v + '°']]
      : [['Lead sight', s => s.pipRange, 1600, v => (v / 1000).toFixed(1) + 'k']]),
  ];
  return rows.map(([n, f, max, fmt]) => {
    const a = f(s), b = p ? f(p) : a;
    const w = Math.min(Math.min(a, b) / max * 100, 100), gw = Math.min(Math.abs(b - a) / max * 100, 100 - w);
    return `<div class="stat"><div>${n}</div><div class="bar"><i style="width:${w.toFixed(1)}%"></i>${b !== a ? `<u style="left:${w.toFixed(1)}%;width:${gw.toFixed(1)}%;background:${b > a ? 'var(--gr)' : 'var(--rd)'}"></u>` : ''}</div><span>${fmt(b)}</span></div>`;
  }).join('');
}

function renderLeft() {
  $('tabParts').classList.toggle('on', ui.tab === 'parts');
  $('tabFleet').classList.toggle('on', ui.tab === 'fleet');
  $('tabPaint').classList.toggle('on', ui.tab === 'paint');
  $('tabLoad').classList.toggle('on', ui.tab === 'load');
  const body = $('leftBody');
  if (ui.tab === 'load') { gsLeft(body); return; }
  if (ui.tab === 'paint') {
    const ac = byId(save.current), L = liveryOf(ac.id), cur = L?.scheme ?? 'factory';
    body.innerHTML = `<div class="sec-h">Paint schemes</div>` + SCHEMES.map(S => {
      const c = liveryColors(ac, S.id === 'custom' ? (cur === 'custom' ? L : toCustom(ac, L)) : { scheme: S.id });
      const sw = [c.base, c.c2, c.belly, c.trim, c.accent].map(v => `<i style="background:${hex(v)}"></i>`).join('');
      return `<button class="scheme ${cur === S.id ? 'on' : ''}" data-scheme="${S.id}"><span class="sw">${sw}</span><span>${esc(S.id === 'airshow' ? schemeFor(ac, 'airshow').name : S.name)}</span></button>`;
    }).join('');
  } else if (ui.tab === 'parts') {
    const ac = byId(save.current), f = myAc();
    let lastG = '';
    body.innerHTML = slotsFor(ac).map(s => {
      const t = f.eq[s.id] ?? 0;
      const head = s.group !== lastG ? `<div class="sec-h">${s.group}</div>` : ''; lastG = s.group;
      return head + `<button class="slot ${ui.slot === s.id ? 'on' : ''}" data-slot="${s.id}"><span class="n">${s.name}</span><span class="t">${TIERS[t]}</span><span class="d">${esc(s.opts[t])}</span><span class="pips">${[0, 1, 2].map(i => `<i class="${i <= t ? 'f' : ''}"></i>`).join('')}</span></button>`;
    }).join('') + (() => {
      const P = pickFor(ac, f.eq, f.pick), names = Object.values(P).map(id => ARSENAL[id].name.split(' (')[0]);
      return `<div class="sec-h">Arsenal</div><button class="slot ${ui.slot === 'msl' ? 'on' : ''}" data-slot="msl"><span class="n">Weapons</span><span class="t">${Object.keys(armsOf(ac).w).length}</span><span class="d">${esc(names.slice(0, 4).join(' · '))}</span></button>`;
    })();
  } else {
    // custom jets first, then the generation ladder: own UNLOCK_N aircraft in a tier to open the next one
    const cx = [...save.customs, ...(ui.draft && !save.customs.some(c => c.id === ui.draft.id) ? [ui.draft] : [])].map(d => byId(d.id)).filter(Boolean);
    const rnd = `<div class="sec-h"><span>Feeling lucky</span></div><div class="r" style="display:flex;gap:6px;margin-bottom:8px"><button class="b" data-rnd="pick" style="flex:1">🎲 Random jet</button><button class="b" data-rnd="make" style="flex:1">🎲 Random custom build</button></div>`;
    const cxHtml = rnd + `<div class="sec-h tierh"><span>Custom jets</span><span class="tc">${save.customs.length} / ${CUSTOM_MAX}</span></div><div class="fleet">` + cx.map(a => {
      const own = !!save.fleet[a.id];
      return `<button class="ac ${ui.fleetSel === a.id ? 'on' : ''}" data-ac="${a.id}"><div class="row"><b>${own ? `<span class="fav ${save.fav === a.id ? 'on' : ''}" data-fav="${a.id}" title="Favourite">${save.fav === a.id ? '★' : '☆'}</span>` : ''}${esc(a.name)}</b><span class="${own ? 'own' : 'p'}">${own ? (a.id === save.current ? 'Flying' : 'Owned') : 'Draft'}</span></div><div class="era">${esc(a.inspired.replace('Custom build: ', ''))}</div></button>`;
    }).join('') + (save.customs.length < CUSTOM_MAX && !(ui.draft && !save.fleet[ui.draft.id]) ? `<button class="ac" data-newcx="1"><div class="row"><b>+ Design a custom jet</b></div><div class="era">Mix the body, wings, tail and canards of jets you own</div></button>` : '') + `</div>`;
    body.innerHTML = cxHtml + tierState(save.fleet).map(T => {
      const list = T.acs.map(a => {
        const own = !!save.fleet[a.id];
        return `<button class="ac ${a.variantOf ? 'variant' : ''} ${ui.fleetSel === a.id ? 'on' : ''} ${!T.open && !own ? 'locked' : ''}" data-ac="${a.id}"><div class="row"><b>${own ? `<span class="fav ${save.fav === a.id ? 'on' : ''}" data-fav="${a.id}" title="Favourite">${save.fav === a.id ? '★' : '☆'}</span>` : ''}${esc(a.name)}</b>${own ? `<span class="own">${a.id === save.current ? 'Flying' : 'Owned'}</span>` : T.open ? `<span class="p">${a.price.toLocaleString()} cr</span>` : '<span class="p">🔒</span>'}</div><div class="era"><b class="rt" title="Combat rating">${ratingOf(a).toFixed(1)}</b>${a.variantOf ? `Variant of the ${esc(byId(a.variantOf).name)}` : `${esc(T.name)} · ${esc(T.blurb)}`}</div></button>`;
      }).join('');
      const head = `<div class="sec-h tierh"><span>${esc(T.name)}</span><span class="tc">${T.open ? `${Math.min(T.owned, T.acs.length)} / ${T.acs.length} owned` : `🔒 Own ${T.req} ${esc(T.from)} aircraft (${T.req - T.need}/${T.req})`}</span></div>`;
      return head + `<div class="fleet">${list}</div>`;
    }).join('') + `<div class="note">Variants (an operator's version or a later block) are listed under their parent. Owning ${UNLOCK_N} in a tier (or all of them, if it has fewer) opens the next.</div>`;
  }
}

function launchHint() {
  const viewing = ui.tab === 'fleet' && ui.fleetSel !== save.current;
  $('hint').innerHTML = viewing ? `You don't own this aircraft yet. Launch Sortie takes it on a test flight with no rewards.` : 'Drag to orbit the aircraft · scroll to zoom · pick a part to inspect and upgrade it';
  $('hint').style.color = viewing ? 'var(--am)' : '';
}

const isSheet = () => { const c = document.documentElement.classList; return c.contains('w760') || c.contains('land'); };
function openSheet(on) { $('right').classList.toggle('open', !!on); }
function renderRight() {
  launchHint();
  const R = $('right');
  queueMicrotask(() => { if (!R.querySelector('.sheetx')) { const x = document.createElement('button'); x.className = 'sheetx'; x.setAttribute('aria-label', 'Close'); x.textContent = '×'; x.onclick = () => { openSheet(false); if (ui.slot) selectSlot(null); }; R.prepend(x); } });
  if (ui.tab === 'fleet' && byId(ui.fleetSel)?.custom) { renderDesigner(R); return; }
  if (ui.tab === 'fleet') {
    const ac = byId(ui.fleetSel), own = save.fleet[ac.id];
    const parts = own ? own.eq : defaultParts(ac);
    R.innerHTML = `<h2 class="title">${esc(ac.name)}</h2><div class="sub">${esc(ac.inspired)}</div>${characterCard(ac)}${statRows(ac, parts)}
      <div class="spec"><div><span>Real-class top speed</span><span>${ac.real.speed}</span></div><div><span>Service ceiling</span><span>${ac.real.ceiling}</span></div><div><span>Guns</span><span>${ac.real.guns}</span></div></div>
      ${own ? (ac.id === save.current ? `<button class="cta alt" disabled>Currently flying</button>` : `<button class="cta" id="flyBtn">Fly this aircraft</button>`)
        : !tierOpen(ac) ? `<button class="cta gold" disabled>🔒 ${esc(genOf(ac).name)} is locked</button><div class="note">${esc(lockNote(ac))}</div><button class="cta" id="testBtn">Test fly in a match (no rewards)</button>`
        : `<button class="cta gold" id="buyAc" ${save.credits < ac.price ? 'disabled' : ''}>Buy for ${ac.price.toLocaleString()} cr</button>${save.credits < ac.price ? `<div class="note">You have ${save.credits.toLocaleString()} cr and need ${(ac.price - save.credits).toLocaleString()} more. Win sorties to earn them, or take it for a test flight.</div>` : ''}<button class="cta" id="testBtn">Test fly in a match (no rewards)</button>`}
      <div class="note">Figures in the bars are game-scaled. Real-class specs are public data for the aircraft type that inspired this design.</div>`;
    $('flyBtn')?.addEventListener('click', () => { save.current = ac.id; persist(); ui.slot = null; refreshHome(); });
    $('buyAc')?.addEventListener('click', () => buyAircraft(ac));
    $('testBtn')?.addEventListener('click', () => { initAudio(); sfx('buy'); startLobby(ac.id); });
    return;
  }
  if (ui.tab === 'paint') { renderPaint(R); return; }
  if (ui.tab === 'load') { gsRight(R); return; }
  const ac = byId(save.current), f = myAc();
  if (!ui.slot) {
    const SL = slotsFor(ac);
    const nextTier = Math.min(...SL.map(s => f.eq[s.id] ?? 0)) + 1;
    let kitCost = 0;
    if (nextTier <= 2) for (const s of SL) for (let t = f.eq[s.id] + 1; t <= nextTier; t++) if (!f.own[s.id] || f.own[s.id] <= t) kitCost += partPrice(ac, t, s.id);
    kitCost = Math.round(kitCost * .85 / 50) * 50;
    R.innerHTML = `<h2 class="title">${esc(ac.name)}</h2><div class="sub">${esc(ac.inspired)}</div>${characterCard(ac)}${statRows(ac, f.eq)}
      ${nextTier <= 2 ? `<button class="cta gold" id="kitBtn" ${save.credits < kitCost ? 'disabled' : ''}>Upgrade whole aircraft to ${TIERS[nextTier]} · ${kitCost.toLocaleString()} cr</button><div class="note">Full kit is 15% cheaper than buying the parts one by one.</div>` : `<div class="note">Every part is at Mk III. This airframe is maxed out.</div>`}
      <div class="note">Pick a part on the left to inspect it. Part upgrades are fitted with an animated swap.</div>`;
    $('kitBtn')?.addEventListener('click', () => buyKit(ac, nextTier, kitCost));
    return;
  }
  if (ui.slot === 'msl') { renderMissiles(R, ac, f); return; }
  const slot = slotsFor(ac).find(s => s.id === ui.slot), cur = f.eq[slot.id] ?? 0;
  const pv = ui.preview ?? cur;
  const pvParts = { ...f.eq, [slot.id]: pv };
  R.innerHTML = `<h2 class="title">${slot.name}</h2><div class="sub">${slot.group} · affects ${slot.fx.toLowerCase()} · ${esc(ac.name)}</div>${statRows(ac, f.eq, pv !== cur ? pvParts : null)}
    <div class="tiers">${[0, 1, 2].map(t => {
    const owned = (f.own[slot.id] ?? 1) > t, price = t ? partPrice(ac, t, slot.id) : 0;
    return `<button class="tier ${t === cur ? 'eq' : ''} ${t === pv && t !== cur ? 'pv' : ''}" data-tier="${t}"><span class="mk">${TIERS[t]}</span><span><div>${esc(slot.opts[t])}</div><div class="ds">${t === cur ? 'Fitted' : owned ? 'Owned · tap to fit' : 'Tap to preview'}</div></span>${owned ? '<span class="ok">✓</span>' : `<span class="pr">${price.toLocaleString()}</span>`}</button>`;
  }).join('')}</div>
    ${pv !== cur ? ((f.own[slot.id] ?? 1) > pv ? `<button class="cta" id="fitBtn">Fit ${TIERS[pv]}</button>` : `<button class="cta gold" id="buyPart" ${save.credits < partPrice(ac, pv, slot.id) ? 'disabled' : ''}>Buy and fit ${TIERS[pv]} · ${partPrice(ac, pv, slot.id).toLocaleString()} cr</button>${save.credits < partPrice(ac, pv, slot.id) ? `<div class="note">You need ${(partPrice(ac, pv, slot.id) - save.credits).toLocaleString()} more credits. Win sorties to earn them.</div>` : ''}`) : ''}
    <button class="cta alt" id="backSlots">Back to aircraft overview</button>`;
  R.querySelectorAll('.tier').forEach(b => b.addEventListener('click', () => {
    const t = +b.dataset.tier;
    sfx('click');
    const owned = (f.own[slot.id] ?? 1) > t;
    if (owned && t !== cur) { fit(slot.id, t); return; }
    ui.preview = t === cur ? null : t;
    hangar.swap(slot.id, { ...f.eq, [slot.id]: t }, true);
    renderRight();
  }));
  $('fitBtn')?.addEventListener('click', () => fit(slot.id, pv));
  $('buyPart')?.addEventListener('click', () => {
    const price = partPrice(ac, pv, slot.id);
    if (save.credits < price) { sfx('deny'); return; }
    save.credits -= price; f.own[slot.id] = Math.max(f.own[slot.id] ?? 1, pv + 1); f.eq[slot.id] = pv; ui.preview = null;
    persist(); sfx('buy'); toast(`${slot.name} ${TIERS[pv]} fitted`); renderAll();
  });
  $('backSlots').addEventListener('click', () => selectSlot(null));
}

// Arsenal: the real stores this aircraft carries, what unlocks them, how they fly and how to beat them.
// The chosen store per weapon type is saved per aircraft (save.fleet[id].pick).
const bar = (v, max = 2) => `<span class="mbar"><i style="width:${Math.round(Math.min(1, v / max) * 100)}%"></i></span>`;
function renderMissiles(R, ac, f) {
  const tier = armsTier(ac, f.eq), P = pickFor(ac, f.eq, f.pick), T = ['Mk I', 'Mk II', 'Mk III'], part = ac.era === 'jet' ? 'missile stack' : 'ordnance';
  const sec = w => {
    const all = storesOf(ac, w); if (!all.length) return '';
    return `<div class="sec-h">${esc(WEAPONS[w].name)}</div>` + all.map(id => {
      const W = ARSENAL[id], need = armsOf(ac).w[id], ok = need <= tier, on = P[w] === id;
      const aam = W.cat === 'aam', ir = aam && (W.type === 'ir' || W.seek === 'ir');
      const specs = aam ? `<div class="mspec">Range ${bar(W.range ?? 1)} Agility ${bar((W.gLim ?? 1) * (W.cone ?? 1), 2.2)} Damage ${bar(W.dmg ?? 1, 1.6)} ${ir ? 'Flare' : 'Chaff'} resist ${bar(1.15 - (ir ? W.flareK ?? 1 : W.chaffK ?? 1), 1)}</div>`
        : `<div class="mspec">Damage ${bar(W.dmg ?? 1, 1.6)} Blast ${bar(W.blast ?? 1, 1.6)} ${W.guide ? `· ${({ laser: 'laser: keep the lock', gps: 'GPS: fire and forget, fixed targets', iir: 'imaging IR: fire and forget', tv: 'TV: fire and forget' })[W.guide]}` : ''}</div>`;
      return `<button class="mopt arsenal ${on ? 'on' : ''}" ${ok ? '' : 'disabled'} data-w="${w}" data-id="${id}"><b>${esc(W.name)}</b> <i>${esc(NATIONS[W.nat] ?? '')}${ok ? '' : ` · 🔒 ${part} ${T[need]}`}</i>${specs}<span class="mnote">${esc(W.note)}${W.counter ? `<br><b>Beat it:</b> ${esc(W.counter)}` : ''}</span></button>`;
    }).join('');
  };
  R.innerHTML = `<h2 class="title">Arsenal</h2><div class="sub">${esc(ac.name)} · the weapons it really carries. Upgrade the ${part} for more pylons (${armsOf(ac).pairs.map(n => n * 2).join(' / ')} stations) and newer weapons. Your pick is used in the loadout.</div>
    ${WEAPON_IDS.map(sec).join('')}
    <button class="cta alt" id="backSlots">Back to aircraft overview</button>`;
  R.querySelectorAll('.arsenal').forEach(b => b.addEventListener('click', () => {
    if (b.disabled) return;
    f.pick = { ...pickFor(ac, f.eq, f.pick), [b.dataset.w]: b.dataset.id }; persist(); sfx('click'); renderLeft(); renderRight();
    if (ac.era === 'jet' && hangar.id === ac.id) hangar.swap('missiles', { ...f.eq, load: fixLoad(ac, f.eq, f.load), pick: pickFor(ac, f.eq, f.pick) }, true); // show the stores on the jet
  }));
  $('backSlots').addEventListener('click', () => selectSlot(null));
}

// ---------- Loadout (gunsmith): every station on the jet, everything that can hang on it ----------
// Pick a station pair on the left; the right shows every store the aircraft really carries for that station
// (locked ones say what opens them), plus an empty pylon. Choices fit live on the model in the hangar.
// Data: load (weapon type per pair) and pick (the real store per type), as used by the match.
const SPEC = id => {
  const W = ARSENAL[id], aam = W.cat === 'aam', ir = aam && (W.type === 'ir' || W.seek === 'ir');
  return aam ? `Range ${bar(W.range ?? 1)} Agility ${bar((W.gLim ?? 1) * (W.cone ?? 1), 2.2)} Damage ${bar(W.dmg ?? 1, 1.6)} ${ir ? 'Flare' : 'Chaff'} resist ${bar(1.15 - (ir ? W.flareK ?? 1 : W.chaffK ?? 1), 1)}`
    : `Damage ${bar(W.dmg ?? 1, 1.6)} Blast ${bar(W.blast ?? 1, 1.6)}`;
};
function gsState() {
  const ac = byId(save.current), f = myAc(), parts = f.eq;
  return { ac, f, parts, load: fixLoad(ac, parts, f.load), P: pickFor(ac, parts, f.pick), n: pairsFor(ac, parts), max: armsOf(ac).pairs[2], tier: armsTier(ac, parts) };
}
const gsName = (w, P) => w === EMPTY ? 'Empty pylon' : (ARSENAL[P[w]]?.name.split(' (')[0] ?? WEAPONS[w].name);
const gsPair = (ac, k) => ac.era !== 'jet' ? `Pair ${k + 1}` : k === 0 ? 'Pair 1 · outer (light stores)' : `Pair ${k + 1} · ${ac.id && byId(ac.id) && armsOf(ac).pairs[2] > 2 && k === 1 ? 'mid' : 'inner'}`;
function gsShow(focusK = null, sound = false) { // fit the current loadout on the hangar model and swing the camera to the stores
  const { ac, f, load, P } = gsState();
  if (hangar.id !== ac.id) return;
  if (ac.era === 'jet') hangar.swap('missiles', { ...f.eq, load, pick: P }, sound); else hangar.swap('ordnance', { ...f.eq, load, pick: P }, sound);
  const o = hangar.orbit; o.tTarget.set(0, -.4, -.2); o.tDist = (hangar.baseDist || 25) * .8; o.tPitch = .06; o.idle = 0;
  if (focusK != null) o.tYaw = focusK % 2 ? -2.3 : 2.3; // look along the wing at the chosen pair
}
function gsSet(k, w, id) {
  const { ac, f, parts, load } = gsState();
  if (!canCarry(ac, w, k, parts).ok) { sfx('deny'); return; }
  load[k] = w; f.load = load;
  if (id) f.pick = { ...pickFor(ac, parts, f.pick), [w]: id };
  persist(); if (net?.room) sendProfile(); sfx('click');
  gsShow(k, true); renderLeft(); renderRight();
}
const PRESETS = [
  ['air', 'Air superiority', k => k === 0 ? ['ir'] : ['radar', 'lr', 'ir']],
  ['multi', 'Multirole', (k, n) => k === 0 ? ['ir'] : k === n - 1 ? ['gbu', 'agm', 'bomb'] : ['radar', 'ir']],
  ['strike', 'Strike', k => k === 0 ? ['ir', 'rkt'] : ['gbu', 'agm', 'bomb', 'rkt']],
  ['cas', 'Close support', k => k === 0 ? ['rkt', 'ir'] : ['rkt', 'bomb', 'agm']],
  ['clean', 'Clean (fast)', k => k === 0 ? ['ir'] : [EMPTY]],
];
function gsPreset(id) {
  const { ac, f, parts, n } = gsState(), fn = PRESETS.find(p => p[0] === id)[2];
  f.load = Array.from({ length: n }, (_, k) => fn(k, n).find(w => canCarry(ac, w, k, parts).ok) ?? (canCarry(ac, 'ir', k, parts).ok ? 'ir' : EMPTY));
  persist(); if (net?.room) sendProfile(); sfx('click'); gsShow(null, true); renderLeft(); renderRight();
}
function gsLeft(body) {
  const { ac, f, load, P, n, max, tier } = gsState();
  const st = load.map((w, k) => { const per = w === EMPTY ? 0 : storePer(w, P);
    return `<button class="slot gs-st ${ui.station === k ? 'on' : ''}" data-station="${k}"><span class="n">${esc(gsPair(ac, k))}</span><span class="d">${esc(gsName(w, P))}${per ? ` × ${per}` : ''}</span></button>`; }).join('')
    + Array.from({ length: Math.max(0, max - n) }, (_, i) => `<button class="slot gs-st" disabled><span class="n">Pair ${n + i + 1}</span><span class="d">🔒 ${ac.era === 'jet' ? 'Missile stack' : 'Ordnance'} ${TIERS[armsOf(ac).pairs.findIndex(c => c > n + i)] ?? 'Mk III'}</span></button>`).join('');
  body.innerHTML = `<div class="sec-h">Presets</div><div class="gs-pre">${PRESETS.map(([id, nm]) => `<button class="slot" data-preset="${id}">${nm}</button>`).join('')}</div>`
    + `<div class="sec-h">Stations · ${n * 2} of ${max * 2}</div>` + st
    + `<div class="sec-h">Parts</div>` + slotsFor(ac).map(s => `<button class="slot" data-gspart="${s.id}"><span class="n">${s.name}</span><span class="t">${TIERS[f.eq[s.id] ?? 0]}</span><span class="d">${esc(s.opts[f.eq[s.id] ?? 0])}</span></button>`).join('');
}
function gsRight(R) {
  const { ac, f, parts, load, P, n, max, tier } = gsState();
  const part = ac.era === 'jet' ? 'missile stack' : 'ordnance', T = TIERS;
  if (ui.station == null || ui.station >= n) { // overview: the current loadout and everything the type can carry
    const { ammo } = ammoFor(load, P);
    const all = WEAPON_IDS.flatMap(w => storesOf(ac, w).map(id => [w, id]));
    R.innerHTML = `<h2 class="title">Loadout</h2><div class="sub">${esc(ac.name)} · ${n * 2} stations fitted (up to ${max * 2} with the ${part} upgrades). Pick a station on the left to change what hangs on it; the jet in the hangar shows every change.</div>
      <table class="gs-sum">${load.map((w, k) => `<tr><td>${esc(gsPair(ac, k))}</td><td><b>${esc(gsName(w, P))}</b></td><td>${w === EMPTY ? '' : `× ${storePer(w, P)}`}</td></tr>`).join('')}</table>
      <div class="note">Carried: ${Object.entries(ammo).map(([w, c]) => `${c} × ${esc(gsName(w, P))}`).join(' · ') || 'nothing'}</div>
      <div class="sec-h">Everything the ${esc(ac.name)} can carry</div>
      <div class="gs-grid">${all.map(([w, id]) => { const need = armsOf(ac).w[id], W = ARSENAL[id];
        return `<div class="gs-card" ${need <= tier ? '' : 'disabled'}><b>${esc(W.name)}</b><i>${esc(WEAPONS[w].name)} · ${esc(NATIONS[W.nat] ?? '')}${need <= tier ? '' : ` · 🔒 ${part} ${T[need]}`}</i><div class="mspec">${SPEC(id)}</div></div>`; }).join('')}</div>`;
    return;
  }
  const k = ui.station, cur = load[k];
  const sec = w => { const ids = storesOf(ac, w); if (!ids.length) return '';
    const c = canCarry(ac, w, k, parts);
    return `<div class="sec-h">${esc(WEAPONS[w].name)}</div><div class="gs-grid">` + ids.map(id => {
      const need = armsOf(ac).w[id], W = ARSENAL[id], ok = c.ok && need <= tier || (k !== 0 || WEAPONS[w].light || ac.era !== 'jet') && need <= tier;
      const why = need > tier ? `🔒 ${part} ${T[need]}` : !c.ok ? c.why : '';
      const on = cur === w && P[w] === id;
      return `<button class="gs-card ${on ? 'on' : ''}" ${why ? 'disabled' : ''} data-gsw="${w}" data-gsid="${id}"><b>${esc(W.name)}</b><i>${esc(NATIONS[W.nat] ?? '')} · ${storePer(w, { [w]: id })} per pair</i><div class="mspec">${SPEC(id)}</div>${why ? `<div class="why">${esc(why)}</div>` : ''}<span class="mnote">${esc(W.note ?? '')}</span></button>`;
    }).join('') + '</div>';
  };
  R.innerHTML = `<h2 class="title">${esc(gsPair(ac, k))}</h2><div class="sub">${esc(ac.name)} · currently <b>${esc(gsName(cur, P))}</b>. A type's model is shared by every pair carrying that type.</div>
    <div class="gs-grid"><button class="gs-card ${cur === EMPTY ? 'on' : ''}" data-gsw="${EMPTY}"><b>Empty pylon</b><i>No stores on this pair</i><div class="mspec">Less weight and drag</div></button></div>
    ${WEAPON_IDS.map(sec).join('')}
    <button class="cta alt" id="gsBack">Back to the loadout overview</button>`;
  R.querySelectorAll('[data-gsw]').forEach(b => b.addEventListener('click', () => { if (!b.disabled) gsSet(k, b.dataset.gsw, b.dataset.gsid); }));
  $('gsBack').addEventListener('click', () => { ui.station = null; sfx('click'); gsShow(); renderLeft(); renderRight(); });
}
$('leftBody').addEventListener('click', e => {
  if (ui.tab !== 'load') return;
  const st = e.target.closest('[data-station]'), pr = e.target.closest('[data-preset]'), pt = e.target.closest('[data-gspart]');
  if (st && !st.disabled) { ui.station = +st.dataset.station; sfx('click'); gsShow(ui.station); renderLeft(); renderRight(); if (isSheet()) openSheet(true); }
  else if (pr) gsPreset(pr.dataset.preset);
  else if (pt) { ui.tab = 'parts'; selectSlot(pt.dataset.gspart); }
});

function fit(slotId, t) {
  const f = myAc();
  f.eq[slotId] = t; ui.preview = null; persist();
  hangar.swap(slotId, f.eq, true);
  renderAll();
}

function tierOpen(ac) { return !!tierState(save.fleet).find(t => t.id === ac.gen)?.open; }
function lockNote(ac) { const T = tierState(save.fleet).find(t => t.id === ac.gen); return T ? `Own ${T.req} ${T.from} aircraft to open ${T.name}. You need ${T.need} more.` : ''; }
function buyAircraft(ac) {
  if (save.credits < ac.price || !tierOpen(ac)) { sfx('deny'); return; }
  const before = tierState(save.fleet).filter(t => t.open).length;
  save.credits -= ac.price;
  save.fleet[ac.id] = newKit(ac.id);
  save.current = ac.id; persist();
  const opened = tierState(save.fleet).filter(t => t.open);
  toast(opened.length > before ? `${ac.name} added · ${opened[opened.length - 1].name} unlocked!` : `${ac.name} added to your fleet`);
  ui.tab = 'parts'; ui.slot = null;
  refreshHome();
}

function buyKit(ac, tier, cost) {
  if (save.credits < cost) { sfx('deny'); return; }
  save.credits -= cost;
  const f = myAc();
  slotsFor(ac).forEach((s, i) => {
    if (f.eq[s.id] < tier) {
      f.own[s.id] = Math.max(f.own[s.id] ?? 1, tier + 1); f.eq[s.id] = tier;
      setTimeout(() => hangar.swap(s.id, { ...f.eq }, true), i * 180);
    }
  });
  persist(); sfx('buy'); toast(`${ac.name} upgraded to ${TIERS[tier]}`);
  renderLeft(); renderRight(); renderTop();
}

function selectSlot(id) {
  // revert any un-bought preview
  if (ui.slot && ui.preview != null) hangar.swap(ui.slot, myAc().eq);
  ui.slot = id; ui.preview = null;
  hangar.highlight(id === 'msl' ? 'missiles' : id);
  if (id === 'msl' && byId(save.current).era === 'jet' && hangar.id === save.current) { const ac = byId(save.current), f = myAc(); hangar.swap('missiles', { ...f.eq, load: fixLoad(ac, f.eq, f.load), pick: pickFor(ac, f.eq, f.pick) }); }
  if (isSheet()) openSheet(!!id);
  sfx('click');
  renderLeft(); renderRight();
}

function renderAll() { if (hangar) hangar.bayOpen = ui.tab === 'load'; renderTop(); renderLeft(); renderRight(); $('acname').textContent = byId(save.current).name.toUpperCase(); renderFav(); }

function refreshHome(assemble = true) {
  const id = viewingId();
  if (hangar.id !== id || assemble) showAircraft(id, assemble);
  hangar.highlight(ui.slot);
  renderAll(); renderPickBadge();
  if (ui.tab === 'fleet') $('acname').textContent = byId(ui.fleetSel).name.toUpperCase();
}

const hex = v => '#' + (v >>> 0).toString(16).padStart(6, '0').slice(-6);
// Paint shop (right panel): your own colours, camouflage, insignia, fin flash, nose art and nose number.
function renderPaint(R) {
  const ac = byId(save.current), L = liveryOf(ac.id) ?? { scheme: 'factory' }, col = liveryColors(ac, L), S = schemeFor(ac, L.scheme);
  const { marks } = resolveLivery(ac, L);
  const camo = L.scheme === 'custom' ? (L.camo ?? 'none') : (S.camo ?? 'none');
  const opt = (list, v) => list.map(o => `<option value="${o.id}" ${o.id === v ? 'selected' : ''}>${esc(o.name)}</option>`).join('');
  R.innerHTML = `<h2 class="title">Paint shop</h2><div class="sub">${esc(ac.name)} · ${esc(S.name)}. Pick a scheme on the left, or set your own colours here. Your livery shows in matches, and other pilots see it online.</div>
    <div class="paint">
      <div class="sec-h">Colours</div><datalist id="palette">${PALETTE.map(c => `<option value="${c}">`).join('')}</datalist>
      <label>Main colour<input type="color" list="palette" data-col="base" value="${hex(col.base)}"></label>
      <label>Camouflage colour<input type="color" list="palette" data-col="c2" value="${hex(col.c2)}"></label>
      <label>Underside<input type="color" list="palette" data-col="belly" value="${hex(col.belly)}"></label>
      <label>Trim<input type="color" list="palette" data-col="trim" value="${hex(col.trim)}"></label>
      <label>Markings and accent<input type="color" list="palette" data-col="accent" value="${hex(col.accent)}"></label>
      <label>Camouflage pattern<select data-k="camo">${opt(CAMO, camo)}</select></label>
      <div class="sec-h">Insignia</div>
      <label>Wing and fuselage emblem<select data-k="emblem">${opt(EMBLEMS, marks.emblem ?? 'emblem')}</select></label>
      <label>Fin flash<select data-k="fin">${opt(FINS, (marks.fin === 'auto' ? null : marks.fin) ?? 'factory')}${marks.fin && marks.fin !== 'auto' ? '' : '<option value="factory" selected>Type default</option>'}</select></label>
      <label>Shark mouth nose art<input type="checkbox" data-k="shark" ${marks.shark ? 'checked' : ''}></label>
      <label>Nose number<input type="text" data-k="modex" maxlength="4" placeholder="auto" value="${esc(L.modex ?? '')}"></label>
      <button class="cta alt" id="paintReset">Back to factory paint</button>
    </div>`;
}
// Preset swatches offered by every colour picker: service greys and greens, sand, navy, display reds,
// blues and golds, and bright anime accents.
const PALETTE = ['#8f99a3', '#6d7884', '#b4bcc4', '#4a5a3c', '#6f7a55', '#55583a', '#c9b38a', '#b8a37a', '#2c3f63', '#1d3f8f', '#6f8fb0', '#a9bfd4',
  '#c8102e', '#e53935', '#ff7043', '#ff9933', '#f2c200', '#c9a227', '#138808', '#01411c', '#f2f2f0', '#17181b', '#55357c', '#e58bb0', '#4fc3f7', '#7ff3ff'];
function paintEdit(k, v, live = false) {
  const ac = byId(save.current); let L = liveryOf(ac.id) ?? { scheme: 'factory' };
  if (['base', 'c2', 'belly', 'trim', 'accent', 'camo'].includes(k) && L.scheme !== 'custom') L = toCustom(ac, L);
  L = { ...L, [k]: v };
  if (k === 'fin' && v === 'factory') delete L.fin;
  if (k === 'modex' && !v) delete L.modex;
  setLivery(ac.id, L);
  if (live) { hangar.repaintLive(liveryOf(ac.id)); return; }
  showAircraft(ac.id, false); renderLeft(); renderRight();
}
$('right').addEventListener('input', e => { const c = e.target.closest('[data-col]'); if (c) paintEdit(c.dataset.col, parseInt(c.value.slice(1), 16), true); });
$('right').addEventListener('change', e => {
  const c = e.target.closest('[data-col]'); if (c) { paintEdit(c.dataset.col, parseInt(c.value.slice(1), 16)); return; }
  const k = e.target.closest('[data-k]'); if (!k) return;
  paintEdit(k.dataset.k, k.type === 'checkbox' ? k.checked : k.value); sfx('click');
});
$('right').addEventListener('click', e => { if (e.target.id === 'paintReset') { setLivery(save.current, null); sfx('click'); showAircraft(save.current, false); renderLeft(); renderRight(); } });

// ---------- custom jet designer (Fleet tab) ----------
const ownedDonors = () => donorJets().filter(a => save.fleet[a.id]);
function designFor(id) { return save.customs.find(c => c.id === id) ?? (ui.draft?.id === id ? ui.draft : null); }
function newDesign() {
  const own = ownedDonors();
  if (!own.length) { toast('Own at least one jet first: its parts are what you build with'); sfx('deny'); return; }
  const cur = byId(save.current), b = cur.era === 'jet' && !cur.custom && save.fleet[cur.id] ? cur.id : own[own.length - 1].id;
  ui.draft = useDesign({ id: newCustomId(), name: 'Custom ' + (save.customs.length + 1), fuselage: b, ...Object.fromEntries(CX_PARTS.map(P => [P.id, b])), canard: null, wingScale: 1, wingShift: 0, tailScale: 1 });
  ui.fleetSel = ui.draft.id; sfx('click'); showAircraft(ui.draft.id, true, true); renderLeft(); renderRight(); renderFav();
  $('acname').textContent = ui.draft.name.toUpperCase();
}
// Random: show any real jet from the hangar list (you can buy or test fly it), or draft a custom jet from
// random parts of jets you own, with random wing and tail shapes
function randomPick() {
  const pool = AIRCRAFT.filter(a => !a.custom && a.id !== ui.fleetSel);
  const a = pool[Math.random() * pool.length | 0];
  ui.fleetSel = a.id; if (save.fleet[a.id]) { save.current = a.id; persist(); }
  showAircraft(a.id); renderLeft(); renderRight(); renderFav(); $('acname').textContent = a.name.toUpperCase();
  document.querySelector(`#leftBody [data-ac="${a.id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
function randomBuild() {
  const own = ownedDonors();
  if (!own.length) { toast('Own at least one jet first: its parts are what you build with'); sfx('deny'); return; }
  if (save.customs.length >= CUSTOM_MAX && !(ui.draft && !save.fleet[ui.draft.id])) { toast(`You have ${CUSTOM_MAX} custom jets: scrap one to draft another`); sfx('deny'); return; }
  const r = list => list[Math.random() * list.length | 0], q = (lo, hi, st) => Math.round((lo + Math.random() * (hi - lo)) / st) * st;
  const cds = canardDonors().filter(a => save.fleet[a.id]), id = ui.draft && !save.fleet[ui.draft.id] ? ui.draft.id : newCustomId();
  ui.draft = useDesign({ id, name: 'Random ' + (save.customs.length + 1), fuselage: r(own).id, ...Object.fromEntries(CX_PARTS.map(P => [P.id, r(own).id])),
    canard: Math.random() < .3 && cds.length ? r(cds).id : Math.random() < .5 ? null : 'none', wingScale: q(.8, 1.25, .05), wingShift: q(-1.5, 1.5, .1), tailScale: q(.8, 1.25, .05) });
  if (!ui.draft) { sfx('deny'); return; }
  ui.fleetSel = ui.draft.id; sfx('click'); showAircraft(ui.draft.id, true, true); renderLeft(); renderRight(); renderFav();
  $('acname').textContent = ui.draft.name.toUpperCase();
}
function renderDesigner(R) {
  const d = designFor(ui.fleetSel); if (!d) return;
  const ac = byId(d.id), own = !!save.fleet[d.id], donors = ownedDonors(), cds = canardDonors().filter(a => save.fleet[a.id]);
  const opt = (v, list) => list.map(a => `<option value="${a.id}" ${a.id === v ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
  const sl = (k, lo, hi, step, v, lab, fmt) => `<label>${lab} <b>${fmt(v)}</b><input type="range" data-dk="${k}" min="${lo}" max="${hi}" step="${step}" value="${v}"></label>`;
  R.innerHTML = `<h2 class="title">Custom jet designer</h2><div class="sub">Mix parts from jets you own: each part is fitted onto the fuselage. Engines set speed and acceleration, the nose sets radar, wings set turn and roll, the tail adds stability. Every missile and bomb fits a custom jet. ${esc(genOf(ac).name)} class.</div>
    <div class="paint">
      <label>Name<input type="text" data-dk="name" maxlength="24" value="${esc(d.name)}"></label>
      <div class="sec-h">Parts</div>
      ${CX_PARTS.map(P => `<label title="${esc(P.note)}">${esc(P.name)}<select data-dk="${P.id}">${opt(d[P.id], donors)}</select></label>`).join('')}
      <label>Canards<select data-dk="canard"><option value="" ${d.canard == null ? 'selected' : ''}>Body's own</option><option value="none" ${d.canard === 'none' ? 'selected' : ''}>None</option>${opt(d.canard, cds)}</select></label>
      <div class="sec-h">Shape</div>
      ${sl('wingScale', .8, 1.25, .05, d.wingScale, 'Wing size', v => Math.round(v * 100) + '%')}
      ${sl('wingShift', -1.5, 1.5, .1, d.wingShift, 'Wing position', v => (v > 0 ? 'fwd ' : v < 0 ? 'aft ' : '') + Math.abs(v).toFixed(1) + ' m')}
      ${sl('tailScale', .8, 1.25, .05, d.tailScale, 'Tail size', v => Math.round(v * 100) + '%')}
    </div>
    ${statRows(ac, own ? save.fleet[d.id].eq : defaultParts(ac))}
    ${own ? (d.id === save.current ? `<button class="cta alt" disabled>Currently flying</button>` : `<button class="cta" id="cxFly">Fly this aircraft</button>`) + `<button class="cta alt" id="cxScrap">${ui.scrap === d.id ? 'Tap again to scrap it for good' : 'Scrap this design'}</button>`
      : `<button class="cta gold" id="cxBuild" ${save.credits < ac.price ? 'disabled' : ''}>Build for ${ac.price.toLocaleString()} cr</button><button class="cta" id="cxTest">Test fly in a match (no rewards)</button><button class="cta alt" id="cxDiscard">Discard draft</button>`}
    <div class="note">Changing the parts of a jet you have built is free. Paint it in the Paint tab once it is built.</div>`;
  $('cxFly')?.addEventListener('click', () => { save.current = d.id; persist(); sfx('click'); refreshHome(false); });
  $('cxBuild')?.addEventListener('click', () => {
    if (save.credits < ac.price || save.customs.length >= CUSTOM_MAX) { sfx('deny'); return; }
    save.credits -= ac.price; save.customs.push(d); save.fleet[d.id] = newKit(d.id); save.current = d.id; ui.draft = null; persist(); sfx('buy');
    toast(`${d.name} built and added to your fleet`); renderAll();
  });
  $('cxTest')?.addEventListener('click', () => { initAudio(); sfx('buy'); startLobby(d.id); });
  $('cxDiscard')?.addEventListener('click', () => { ui.draft = null; ui.fleetSel = save.current; sfx('click'); refreshHome(); });
  $('cxScrap')?.addEventListener('click', () => {
    if (ui.scrap !== d.id) { ui.scrap = d.id; sfx('click'); renderRight(); return; }
    ui.scrap = null; save.customs = save.customs.filter(c => c.id !== d.id); delete save.fleet[d.id]; if (save.livery) delete save.livery[d.id];
    if (save.current === d.id) save.current = ownedDonors()[0]?.id ?? 'kestrel'; if (save.fav === d.id) save.fav = null;
    ui.fleetSel = save.current; persist(); sfx('click'); toast(`${d.name} scrapped`); refreshHome();
  });
}
function designEdit(k, v) {
  const d = designFor(ui.fleetSel); if (!d) return;
  const n = useDesign({ ...d, [k]: ['wingScale', 'wingShift', 'tailScale'].includes(k) ? +v : k === 'canard' ? (v || null) : v });
  if (!n) return;
  const i = save.customs.findIndex(c => c.id === n.id);
  if (i >= 0) { save.customs[i] = n; persist(); } else ui.draft = n;
  if (k !== 'name') showAircraft(n.id, false);
  $('acname').textContent = n.name.toUpperCase(); renderLeft(); renderRight();
}
$('right').addEventListener('change', e => { const k = e.target.closest('[data-dk]'); if (k) { designEdit(k.dataset.dk, k.value); sfx(k.dataset.dk === 'name' ? 'click' : 'seat'); } });
$('right').addEventListener('input', e => { const k = e.target.closest('input[type=range][data-dk]'); if (k) { const b = k.parentElement.querySelector('b'); if (b) b.textContent = k.dataset.dk === 'wingShift' ? ((+k.value > 0 ? 'fwd ' : +k.value < 0 ? 'aft ' : '') + Math.abs(+k.value).toFixed(1) + ' m') : Math.round(k.value * 100) + '%'; } });

let toastT;
function toast(text) {
  let el = document.querySelector('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast panel'; document.body.appendChild(el); }
  el.textContent = text; el.style.opacity = 1;
  clearTimeout(toastT); toastT = setTimeout(() => el.style.opacity = 0, 2200);
}

$('leftBody').addEventListener('click', e => {
  const fv = e.target.closest('[data-fav]'); if (fv) { e.stopPropagation(); toggleFav(fv.dataset.fav); return; }
  if (e.target.closest('[data-newcx]')) { newDesign(); return; }
  const rb = e.target.closest('[data-rnd]'); if (rb) { rb.dataset.rnd === 'pick' ? randomPick() : randomBuild(); return; }
  const sc = e.target.closest('[data-scheme]'); if (sc) { const ac = byId(save.current), L = liveryOf(ac.id) ?? {}, id = sc.dataset.scheme;
    setLivery(ac.id, id === 'custom' ? toCustom(ac, L) : { scheme: id, emblem: L.emblem, fin: L.fin, shark: L.shark, modex: L.modex }); // a preset keeps your insignia choices
    sfx('click'); showAircraft(ac.id, false); renderLeft(); renderRight(); return; }
  const s = e.target.closest('[data-slot]'); if (s) { selectSlot(ui.slot === s.dataset.slot ? null : s.dataset.slot); return; }
  const a = e.target.closest('[data-ac]'); if (a) { ui.fleetSel = a.dataset.ac; if (save.fleet[a.dataset.ac]) { save.current = a.dataset.ac; persist(); } if (isSheet()) openSheet(true); showAircraft(a.dataset.ac); renderLeft(); renderRight(); renderFav(); $('acname').textContent = byId(a.dataset.ac).name.toUpperCase(); }
});
$('tabParts').addEventListener('click', () => { if (ui.tab === 'parts') return; ui.tab = 'parts'; sfx('click'); refreshHome(hangar.id !== save.current); });
$('tabLoad').addEventListener('click', () => { if (ui.tab === 'load') return; if (ui.slot && ui.preview != null) hangar.swap(ui.slot, myAc().eq); ui.tab = 'load'; ui.slot = null; ui.preview = null; ui.station = null; sfx('click'); refreshHome(hangar.id !== save.current); gsShow(); });
$('tabPaint').addEventListener('click', () => { if (ui.tab === 'paint') return; if (ui.slot && ui.preview != null) hangar.swap(ui.slot, myAc().eq); ui.tab = 'paint'; ui.slot = null; ui.preview = null; sfx('click'); hangar.highlight(null); refreshHome(hangar.id !== save.current); });
$('tabFleet').addEventListener('click', () => { if (ui.tab === 'fleet') return; if (ui.slot && ui.preview != null) hangar.swap(ui.slot, myAc().eq); ui.tab = 'fleet'; ui.slot = null; ui.preview = null; ui.fleetSel = save.current; sfx('click'); hangar.highlight(null); renderAll(); });
$('favBtn').addEventListener('click', () => { const id = viewingId(); if (save.fleet[id]) toggleFav(id); });
$('muteBtn').addEventListener('click', () => { initAudio(); setMuted(!muted); renderTop(); });
$('medalBtn').addEventListener('click', openMedals);
$('setBtn').addEventListener('click', () => { $('callsign').value = save.callsign; $('invert').checked = save.invert; $('quality').value = save.qSel; $('perfOn').checked = !!save.perfHud; $('styleOn').checked = save.style; $('sens').value = save.sens; $('mouseLook').checked = save.mouseLook; $('ctlMode').value = save.ctlMode; $('gAssist').checked = !!save.gAssist; $('voiceOn').checked = save.voice !== false; $('tracers').value = save.tracers; $('tracerCol').value = save.tracerCol; $('settings').classList.add('on'); });
$('setClose').addEventListener('click', () => {
  save.callsign = ($('callsign').value.trim() || 'Ace').slice(0, 12); save.invert = $('invert').checked; save.qSel = $('quality').value; save.perfHud = $('perfOn').checked; showPerf(save.perfHud); save.style = $('styleOn').checked; save.sens = +$('sens').value || 1; if ($('ctlMode').value !== save.ctlMode) { save.ctlMode = $('ctlMode').value; save.binds = defaultBinds(save.ctlMode); }
  save.mouseLook = $('mouseLook').checked; save.gAssist = $('gAssist').checked; save.voice = $('voiceOn').checked; save.tracers = $('tracers').value; save.tracerCol = $('tracerCol').value; setVoice(save.voice); setStyle(save.style);
  persist(); $('settings').classList.remove('on'); applyQuality();
});
let resetArm = false;
$('maxCr').addEventListener('click', () => { save.credits = MAX_CREDITS; persist(); sfx('buy'); $('settings').classList.remove('on'); refreshHome(false); toast('Credits set to ' + MAX_CREDITS.toLocaleString()); });
$('resetBtn').addEventListener('click', () => {
  if (!resetArm) { resetArm = true; $('resetBtn').textContent = 'Tap again to wipe all progress'; return; }
  save = fresh(); save.grant1 = 1; save.sens = 1; save.binds = bindsFrom(); persist(); setStyle(save.style); resetArm = false; $('resetBtn').textContent = 'Reset progress'; $('settings').classList.remove('on'); ui = { tab: 'parts', slot: null, preview: null, fleetSel: 'kestrel' }; refreshHome();
});
document.addEventListener('pointerdown', () => initAudio(), { once: true });

// ---------- lobby ----------
$('statsBtn').addEventListener('click', () => { sfx('click'); openSheet(!$('right').classList.contains('open')); });
$('launch').addEventListener('click', () => {
  openSheet(false);
  initAudio(); sfx('buy');
  if (ui.slot && ui.preview != null) hangar.swap(ui.slot, myAc().eq);
  ui.slot = null; ui.preview = null; hangar.highlight(null);
  // Always fly the aircraft shown in the hangar
  const shown = hangar.id || save.current;
  if (save.fleet[shown]) { save.current = shown; persist(); startLobby(); }
  else { toast(`${byId(shown).name} isn't owned yet: launching a test flight (no rewards)`); startLobby(shown); }
});
let testId = null;

// ---------- team sizes ----------
// Aircraft per side, you included (save.size = [Azure, Crimson]); bots fly every seat a person doesn't. The
// same picker sits on the Mode & map screen and in the lobby. Online the room host's numbers count.
const SIZES = [[1, 1], [2, 2], [4, 4], [8, 8], [12, 12], [20, 20], [1, 4], [4, 8]];
const lobbyHost = () => net?.room?.players.find(p => p.id === net.room.host)?.profile;
// the match being set up, as modes.js wants it
function matchSetup() {
  const hp = net?.room ? lobbyHost() : null;
  return hp ? { mode: hp.mode, stage: hp.stage, size: cleanSize(hp.size) } : { mode: net?.room ? onlineMode() : save.modeSel, stage: save.stageSel, mission: save.missionSel, size: save.size };
}
const sizeText = S => `${sideSize(S, 0)}\u00a0v\u00a0${sideSize(S, 1)}`;
function renderSize() {
  const S = matchSetup(), room = net?.room, n = [sideSize(S, 0), sideSize(S, 1)], fixed = sizeFixed(S.mode);
  const people = [0, 1].map(t => room ? room.players.filter(p => p.team === t).length : t ? 0 : 1);
  const off = fixed || (room && !net.isHost) || (mode === 'lobby' && !room && lobbyReady);
  const bots = [0, 1].map(t => Math.max(0, n[t] - people[t])), word = k => `${k} bot${k === 1 ? '' : 's'}`;
  const note = fixed ? (S.mode === 'duel' ? 'One on one is always 1 v 1.' : 'Campaign missions set their own numbers.')
    : room ? `${word(bots[0])} for Azure Wing, ${word(bots[1])} for Crimson Talon.${net.isHost ? '' : ' The host picks the team sizes.'}`
    : `${bots[0] ? `You and ${word(bots[0])}` : 'You alone'} against ${word(bots[1])}.`;
  const step = t => `<div class="szt ${'br'[t]}"><span>${room ? ['Azure Wing', 'Crimson Talon'][t] : ['Your team', 'Enemy team'][t]}</span>
    <button data-szt="${t}" data-d="-1" aria-label="Fewer aircraft" ${off || n[t] <= 1 ? 'disabled' : ''}>−</button><b>${n[t]}</b><button data-szt="${t}" data-d="1" aria-label="More aircraft" ${off || n[t] >= TEAM_MAX ? 'disabled' : ''}>+</button></div>`;
  const html = `<div class="szr">${step(0)}${step(1)}<div class="szp">${SIZES.map(([a, b]) => `<button data-sz="${a},${b}" class="${a === n[0] && b === n[1] ? 'sel' : ''}" ${off ? 'disabled' : ''}>${a} v ${b}</button>`).join('')}</div></div><div class="szn">${note}</div>`;
  for (const id of ['sizeRow', 'lobbySize']) $(id).innerHTML = html;
}
function setSize(s) {
  save.size = cleanSize(s); persist(); sfx('click'); renderSize(); renderStageBtn();
  if (mode !== 'lobby') return;
  if (net?.room) sendProfile(); else fillLobby();
}
for (const id of ['sizeRow', 'lobbySize']) $(id).addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.dataset.sz) { setSize(b.dataset.sz.split(',')); return; }
  const s = [...save.size]; s[+b.dataset.szt] += +b.dataset.d; setSize(s);
});
// Lobby seat grid for both sides, one row per squadron; only the seats that will be flown are shown.
function buildSeats(S, label, text) {
  [['teamB', 'b'], ['teamR', 'r']].forEach(([id, k], t) => {
    $(id).innerHTML = SQUAD_NAMES.map((sq, i) => {
      const seats = [0, 1, 2, 3].filter(m => seatUsed(S, t, i, m));
      return seats.length ? `<div class="sq"><div class="lab"><b>${sq}</b>${label(i)}</div>${seats.map(m => `<div class="seat" data-k="${k}${i}${m}">${text}</div>`).join('')}</div>` : '';
    }).join('');
  });
}

function startLobby(test = null) {
  testId = test; lobbyReady = false; testLoad = null;
  mode = 'lobby'; show('lobby');
  renderLoadout(); fillLobby();
}
let fillT = 0;
function fillLobby() {
  clearInterval(fillT); lobbyFull = false;
  const S = matchSetup(), names = [...CALLSIGNS].sort(() => Math.random() - .5), stage = STAGES[stageIdx(save.stageSel)];
  buildSeats(S, i => stage.sectors[i], 'Open seat'); renderSize();
  const seats = [...document.querySelectorAll('#lobby .seat')];
  const me = document.querySelector('[data-k="b20"]');
  me.textContent = `${save.callsign} (you)`; me.classList.add('in', 'me');
  const others = seats.filter(s => s !== me).sort(() => Math.random() - .5);
  const pool = matchPool(byId(testId || save.current)), M = modeInfo(save.modeSel);
  let i = 0;
  const MS = save.modeSel === 'mission' ? missionById(save.missionSel) : null;
  $('lobbyTitle').textContent = `${MS ? `MISSION ${MISSIONS.indexOf(MS) + 1} · ${MS.title.toUpperCase()}` : `${M.name.toUpperCase()} · ${stage.name.toUpperCase()}`} · ${sizeText(S)}`;
  $('lobbyStatus').textContent = `Matching ${[...new Set(pool.map(a => genOf(a).name))].join(' / ')} pilots…`;
  fillT = setInterval(() => {
    for (let k = 0; k < 2 && i < others.length; k++, i++) {
      others[i].textContent = `${names[i % names.length]} · ${pool[i % pool.length].name}`;
      others[i].classList.add('in'); sfx('hover', .5);
    }
    $('lobbyStatus').textContent = `Lobby ${i + 1} / ${seats.length} · AI pilots filling open seats`;
    if (i >= others.length) {
      clearInterval(fillT); lobbyFull = true;
      if (!lobbyReady) { $('lobbyStatus').textContent = MS ? `Briefing: ${MS.brief} Pick your loadout, then press READY.` : 'Squadrons set. Pick your loadout, then press READY.'; return; }
      countdown();
    }
  }, 55);
}
let lobbyFull = false, lobbyReady = false;
function countdown() {
      let n = 3;
      const cd = setInterval(() => {
        $('lobbyStatus').textContent = `Squadrons set. Launching in ${n}…`;
        if (n-- <= 0) { clearInterval(cd); startBattle(); }
      }, 700);
}
// Pre-match loadout: one weapon per pylon pair, saved per aircraft (save.fleet[id].load).
function loadoutParts() { return testId ? (save.fleet[testId]?.eq ?? defaultParts(byId(testId))) : myAc().eq; }
let testLoad = null;
function curLoad() {
  const ac = byId(testId || save.current), parts = loadoutParts();
  return fixLoad(ac, parts, testId ? testLoad : myAc().load);
}
function curPick() { const ac = byId(testId || save.current), f = testId ? save.fleet[testId] : myAc(); return pickFor(ac, loadoutParts(), f?.pick); }
function renderLoadout(hint = '', el = $('loadout')) {
  const swap = el.id === 'swapLoad';
  const ac = byId(testId || save.current), parts = loadoutParts(), load = curLoad(), n = pairsFor(ac, parts), P = curPick();
  const { ammo } = ammoFor(load, P), nm = w => w === EMPTY ? 'Empty' : ARSENAL[P[w]]?.name.split(' (')[0] ?? WEAPONS[w].name;
  const sum = Object.entries(ammo).map(([w, k]) => `${k} × ${nm(w)}`).join(' · ');
  const label = k => k === 0 && ac.era === 'jet' ? `<b>Pair 1 · outer</b>light stores` : `<b>Pair ${k + 1}</b>${k === 0 ? 'outer' : 'inner'}`;
  const types = [...WEAPON_IDS.filter(w => storesOf(ac, w).length), EMPTY];
  el.innerHTML = `<div class="lh"><b>LOADOUT · ${esc(ac.name.toUpperCase())}</b><span class="bl">${esc(sum)}</span>${swap ? `<button id="swapApply" class="on" ${battle?.canSwap() || !battle?.player.alive ? '' : ''}>APPLY</button>` : `<button id="readyBtn" class="${lobbyReady ? 'on' : ''}">${net?.room ? (net.isHost ? 'START MATCH' : lobbyReady ? 'READY ✓' : 'READY') : lobbyReady ? 'READY ✓' : 'READY'}</button>`}</div>`
    + load.map((cur, k) => `<div class="pr"><div class="lab">${label(k)}</div><div class="ws">${types.map(w => { const c = canCarry(ac, w, k, parts); const many = storesOf(ac, w, armsTier(ac, parts)).length > 1; return `<button class="w ${w === cur ? 'sel' : ''}" data-k="${k}" data-w="${w}" ${c.ok ? '' : 'disabled'} title="${esc(c.ok ? `${ARSENAL[P[w]]?.name}: ${ARSENAL[P[w]]?.note}${many ? ' (click again to switch model)' : ''}` : c.why)}">${esc(nm(w))}${many && w === cur ? ' ⇄' : ''}</button>`; }).join('')}</div></div>`).join('')
    + modelRow(ac, types, parts, P)
    + `<div class="bl" ${swap ? '' : 'id="loadHint"'}>${esc(hint || (n < armsOf(ac).pairs[2] ? `More pylons unlock with the ${ac.era === 'jet' ? 'missile stack' : 'ordnance'} upgrade (up to ${armsOf(ac).pairs[2] * 2} stations).` : ''))}</div>`;
}
// Which model of each weapon type to carry, grouped by country (custom jets can take every nation's stores).
function modelRow(ac, types, parts, P) {
  const tier = armsTier(ac, parts), sel = types.map(w => {
    const list = storesOf(ac, w, tier); if (list.length < 2) return '';
    const by = {}; for (const id of list) (by[ARSENAL[id].nat ?? ''] ??= []).push(id);
    const groups = Object.entries(by).map(([n, ids]) => `<optgroup label="${esc(NATIONS[n] ?? 'Other')}">${ids.map(id => `<option value="${id}" ${P[w] === id ? 'selected' : ''}>${esc(ARSENAL[id].name)}</option>`).join('')}</optgroup>`).join('');
    return `<label class="wm"><span>${esc(WEAPONS[w].name)}</span><select data-pickw="${w}">${groups}</select></label>`;
  }).join('');
  return sel ? `<div class="pr"><div class="lab"><b>Weapon models</b>which missile or bomb each type uses</div><div class="ws">${sel}</div></div>` : '';
}
function loadoutChange(e) {
  const s = e.target.closest('[data-pickw]'); if (!s) return;
  const el = e.currentTarget, w = s.dataset.pickw;
  const f = testId ? (save.fleet[testId] ??= { eq: loadoutParts(), own: {} }) : myAc();
  f.pick = { ...curPick(), [w]: s.value }; persist();
  if (net?.room) sendProfile();
  const W = ARSENAL[s.value]; sfx('click'); renderLoadout(W ? `${W.name}: ${W.note}` : '', el);
}
$('loadout').addEventListener('change', loadoutChange);
$('swapLoad').addEventListener('change', loadoutChange);
function loadoutClick(e) {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const el = e.currentTarget, swap = el.id === 'swapLoad';
  if (b.id === 'swapApply') { battle?.requestSwap({ ac: save.current, parts: myAc().eq, load: curLoad(), pick: curPick(), livery: liveryOf(save.current), custom: designOf(save.current) }); sfx('buy'); renderSwap(); return; }
  if (b.id === 'readyBtn' && net?.room) { onlineReady(); return; }
  if (b.id === 'readyBtn') { if (lobbyReady) return; lobbyReady = true; sfx('buy'); renderLoadout(); renderSize(); if (lobbyFull) countdown(); else $('lobbyStatus').textContent = 'Ready. Waiting for the lobby to fill…'; return; }
  const ac = byId(testId || save.current), f = testId ? (save.fleet[testId] ??= { eq: loadoutParts(), own: {} }) : myAc(), w = b.dataset.w;
  const load = curLoad();
  if (load[+b.dataset.k] === w) { // already fitted: switch to the next model of this type
    const list = storesOf(ac, w, armsTier(ac, loadoutParts())), P = curPick();
    if (list.length > 1) { f.pick = { ...P, [w]: list[(list.indexOf(P[w]) + 1) % list.length] }; persist(); }
  }
  load[+b.dataset.k] = w;
  if (testId) testLoad = load; else { myAc().load = load; persist(); }
  if (net?.room) sendProfile();
  const W = ARSENAL[curPick()[w]];
  sfx('click'); renderLoadout(W ? `${W.name}: ${W.note}` : WEAPONS[w].blurb, el);
}
$('loadout').addEventListener('click', loadoutClick);
$('swapLoad').addEventListener('click', loadoutClick);
// In-match hangar (pause menu): another owned aircraft of the same era and/or a new loadout, applied when you
// respawn or while parked on your own runway.
function renderSwap() {
  if (!battle || testId || save.modeSel === 'mission') { $('swapBox').style.display = 'none'; return; }
  $('swapBox').style.display = '';
  const P = battle.player, era = P.ac.era, own = AIRCRAFT.filter(a => save.fleet[a.id] && a.era === era);
  $('swapNote').textContent = !P.alive ? (P.swap ? 'Applied at your respawn' : 'Applies when you respawn') : battle.canSwap() ? 'On your runway: applies now' : (P.swap ? 'Ready: switches when you land on your airbase or respawn' : 'Switches when you land on your airbase or respawn');
  $('swapAc').innerHTML = own.map(a => `<button data-ac="${a.id}" class="${a.id === save.current ? 'sel' : ''}">${esc(a.name)}</button>`).join('');
  renderLoadout('', $('swapLoad'));
}
$('swapAc').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; save.current = b.dataset.ac; persist(); sfx('click'); renderSwap(); });
$('loadout').addEventListener('mouseover', e => { const b = e.target.closest('button.w'); const h = $('loadHint'); if (b && h) h.textContent = b.title; });

// ---------- battle ----------
let touch = null;
function fullscreen() {
  const d = document.documentElement;
  if (document.fullscreenElement) document.exitFullscreen?.();
  else (d.requestFullscreen?.() ?? d.webkitRequestFullscreen?.())?.then?.(() => screen.orientation?.lock?.('landscape').catch(() => { })).catch?.(() => toast('Fullscreen is not available here'));
}
// Sortie loading screen: a still of your jet from the hangar, the stage and mode, a tip, and a progress bar
// while the world is generated (the heavy build runs after the screen has painted).
const TIPS = [
  'Land on your own runway to repair, rearm and swap aircraft without it counting as a death.',
  'Mouse aim: tap the free-look key to lock the camera and look around while the jet holds its course.',
  'Hold the look-back key to check your six.',
  'Flares beat heat-seekers best when you turn hard as you drop them.',
  'Radar missiles lose you if you fly at right angles to them (notching).',
  'Lower your gear on approach: the PAPI lights turn two white and two red when your glide path is right.',
  'Star a jet in the Fleet list to make it your favourite: it waits on the pad when you come back.',
  'Owning three aircraft in a tier opens the next generation.',
  'Upgrade the missile stack to unlock more weapon stations.',
];
let tipN = Math.floor(Math.random() * TIPS.length);
function sortieScreen(on, shot) {
  const el = $('sortieLoad');
  if (!on) { el.classList.add('out'); setTimeout(() => el.classList.remove('on', 'out'), 650); return; }
  const ac = byId(testId || save.current), st = STAGES.find(x => x.id === (netMatch?.stage ?? save.stageSel)) ?? STAGES[0];
  const md = modeInfo(netMatch?.mode ?? save.modeSel);
  $('slShot').style.backgroundImage = shot ? `url(${shot})` : '';
  $('slStage').textContent = st.name.toUpperCase(); $('slPlace').textContent = st.place ?? '';
  $('slMode').textContent = `${md?.name ?? 'Sortie'} · ${ac.name}`;
  $('slTip').textContent = TIPS[tipN++ % TIPS.length];
  el.classList.remove('out'); el.classList.add('on');
  const bar = $('slBar'); bar.style.transition = 'none'; bar.style.width = '4%';
  requestAnimationFrame(() => { bar.style.transition = 'width 1.6s cubic-bezier(.2,.7,.3,1)'; bar.style.width = '72%'; });
}
function startBattle() {
  let shot = null;
  if (mode === 'home' || mode === 'lobby') { try { composer.render(0); shot = renderer.domElement.toDataURL('image/jpeg', .8); } catch { } }
  sortieScreen(true, shot);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    beginBattle();
    $('slBar').style.width = '100%';
    setTimeout(() => sortieScreen(false), 450);
  }));
}
function beginBattle() {
  if ($('pickBadge')) $('pickBadge').style.display = 'none';
  mode = 'battle'; show('battleUI'); music.setAway(true);
  $('hudc').style.display = 'block';
  touch?.dispose(); touch = null;
  $('help').classList.toggle('touchmode', isTouch());
  $('menuBtn').style.display = $('mapBtn').style.display = isTouch() ? 'none' : 'block';
  renderKeyList(); $('gl').style.cursor = isTouch() ? '' : 'crosshair';
  if (isTouch()) {
    touch = new TouchControls($('battleUI'), {
      missile: () => battle?.fireOrdnance(battle.player), cm: () => battle?.dropFlares(battle.player), target: () => battle?.cycleTarget(), wswitch: () => battle?.cycleWeapon(),
      camera: () => { if (battle) battle.camMode = (battle.camMode + 1) % 2; }, full: fullscreen, map: () => battle?.toggleMap(), gear: () => battle?.toggleGear(),
      menu: () => setMenu($('help').style.display === 'none'),
    });
    $('help').style.display = 'block';
  }
  const online = netMatch; netMatch = null;
  battle = new Battle(renderer, { ...(online ?? {}), aircraft: testId || save.current, parts: testId ? (save.fleet[testId]?.eq ?? defaultParts(byId(testId))) : myAc().eq, callsign: save.callsign, livery: liveryOf(testId || save.current), custom: designOf(testId || save.current), invert: save.invert, touch: touch?.state, binds: save.binds, sens: save.sens, mouseLook: save.mouseLook, ctlMode: save.ctlMode, gAssist: !!save.gAssist, tracers: save.tracers, tracerCol: save.tracerCol, onTracers: v => { save.tracers = v; persist(); }, stage: online?.stage ?? save.stageSel, style: !!save.style, mode: online?.mode ?? save.modeSel, mission: save.missionSel, size: save.size, pick: curPick(), load: curLoad() }, endBattle);
  battle.resize(view.w, view.h);
  renderer.shadowMap.enabled = false;
}
// Pause-menu cheat sheet, built from the player's current bindings.
function renderKeyList() {
  const k = id => save.binds[id].filter(Boolean).map(c => `<kbd>${esc(codeLabel(c))}</kbd>`).join('/') || '<kbd>—</kbd>';
  $('keyList').innerHTML = `${k('fire')} guns · ${k('missile')} fire weapon · ${k('wswitch')} switch weapon · <kbd>1</kbd>–<kbd>7</kbd> pick weapon · ${k('radar')} radar on/off · ${k('map')} full map · ${k('gear')} landing gear · ${k('tracer')} tracers · ${k('lookBack')} look back · ${k('boost')} boost · ${k('brake')} air brake<br>`
    + `${k('push')} ${k('pull')} pitch · ${k('rollL')} ${k('rollR')} roll · ${k('yawL')} ${k('yawR')} rudder · ${k('flares')} flares · ${k('target')} next target · ${k('camera')} view · <kbd>Esc</kbd> ${k('pause')} pause<br>`
    + (save.ctlMode === 'aim' && !isTouch() ? `Mouse aim: point the mouse and the jet flies there · ${k('boost')} afterburner · ${k('brake')} slow down · hold ${k('freelook')} to look around, double-tap it to lock the view (tap again or ${k('recenter')} to unlock) · ${k('zoom')} zoom · ${k('target')} lock target<br>`
      : save.mouseLook ? `Mouse looks around (the jet flies on the keys) · hold ${k('freelook')} to fly with the mouse instead · ${k('recenter')} puts the camera back behind the jet<br>`
      : `Mouse flies the jet · hold ${k('freelook')} and move the mouse to look around · ${k('recenter')} puts the camera back behind the jet<br>`)
    + (save.ctlMode === 'aim' && !isTouch() ? 'Change keys or switch to Classic controls in Settings' : `Quick look: ${k('lookL')} left · ${k('lookR')} right · ${k('lookU')} up · ${k('lookD')} down · change keys in Settings › Controls`);
}
let ctlWait = null, ctlIgnore = 0; // [actionId, slot] waiting for an input
function renderControls() {
  const used = {};
  for (const [id] of ACTIONS) for (const c of save.binds[id]) if (c) (used[c] ||= []).push(id);
  $('ctlList').innerHTML = ACTIONS.map(([id, label]) => `<div class="cr"><span>${esc(label)}</span>${[0, 1].map(i => {
    const c = save.binds[id][i], w = ctlWait && ctlWait[0] === id && ctlWait[1] === i;
    return `<button class="cb${w ? ' wait' : ''}${c && used[c].length > 1 ? ' dup' : ''}" data-a="${id}" data-i="${i}">${w ? 'Press…' : esc(codeLabel(c))}</button>`;
  }).join('')}</div>`).join('');
}
function setBind(code) {
  const [id, i] = ctlWait; ctlWait = null;
  if (code !== null) {
    const kind = ACTIONS.find(a => a[0] === id)[3];
    if (code && code.startsWith('Wheel') && kind !== 'tap') { $('ctlNote').textContent = 'The wheel can only be used for one-press actions (missile, flares, target, view, pause).'; renderControls(); return; }
    save.binds[id][i] = code; persist();
    const clash = code && ACTIONS.filter(a => a[0] !== id && save.binds[a[0]].includes(code)).map(a => a[1]);
    $('ctlNote').textContent = clash && clash.length ? `${codeLabel(code)} is also used for: ${clash.join(', ')} (shown in red).` : 'Saved.';
  }
  renderControls();
}
$('ctlBtn').addEventListener('click', () => { ctlWait = null; renderControls(); $('controls').classList.add('on'); });
$('ctlClose').addEventListener('click', () => { ctlWait = null; $('controls').classList.remove('on'); });
$('ctlReset').addEventListener('click', () => { save.binds = bindsFrom(); persist(); ctlWait = null; $('ctlNote').textContent = 'Defaults restored.'; renderControls(); });
$('ctlList').addEventListener('click', e => {
  const b = e.target.closest('.cb'); if (!b || ctlWait || performance.now() < ctlIgnore) return;
  ctlWait = [b.dataset.a, +b.dataset.i]; renderControls();
});
addEventListener('keydown', e => {
  if (!ctlWait) return;
  e.preventDefault(); e.stopPropagation();
  if (e.code === 'Escape') setBind(null); else if (e.code === 'Delete' || e.code === 'Backspace') setBind(''); else setBind(e.code);
}, true);
addEventListener('mousedown', e => {
  if (!ctlWait) return;
  ctlIgnore = performance.now() + 400; // the click that follows must not start a new rebind
  if (e.button === 0 && !e.target.closest?.('.cb.wait')) { setBind(null); ctlIgnore = 0; return; } // left click elsewhere cancels
  e.preventDefault(); e.stopPropagation(); setBind(mouseCode(e));
}, true);
addEventListener('mouseup', e => { if (e.button >= 3) e.preventDefault(); }, true); // side buttons never trigger browser Back here
addEventListener('wheel', e => { if (!ctlWait) return; e.preventDefault(); setBind(e.deltaY < 0 ? 'WheelUp' : 'WheelDown'); }, { capture: true, passive: false });

// Pause menu: Esc/P, the Menu button, or losing the mouse opens it; the match freezes while it is up.
// Hangar peek from the pause menu: the hangar stands in for the battle view (the match itself keeps its state)
// so you can orbit the jet you are swapping to, with its loadout on the pylons.
let peek = false;
function setPeek(on) {
  if (on && (!battle || mode !== 'battle')) return;
  peek = on; if (battle) battle.peek = on;
  $('help').style.display = on ? 'none' : 'block'; $('peekBar').style.display = on ? 'flex' : 'none'; $('hudc').style.display = on ? 'none' : 'block';
  if (!isTouch()) $('menuBtn').style.display = $('mapBtn').style.display = on ? 'none' : 'block';
  if (on) { hangar.intro = 0; showAircraft(save.current, true); renderPeek(); } else renderSwap();
}
function renderPeek() {
  const ac = byId(save.current), load = curLoad(), P = curPick(), { ammo } = ammoFor(load, P);
  const nm = w => w === EMPTY ? 'Empty' : ARSENAL[P[w]]?.name.split(' (')[0] ?? WEAPONS[w].name;
  $('peekName').textContent = ac.name.toUpperCase();
  $('peekLoad').textContent = Object.entries(ammo).map(([w, k]) => `${k} × ${nm(w)}`).join(' · ') || 'Guns only';
}
function peekCycle(d) {
  const own = AIRCRAFT.filter(a => save.fleet[a.id] && a.era === battle.player.ac.era), i = own.findIndex(a => a.id === save.current);
  save.current = own[(i + d + own.length) % own.length].id; persist(); showAircraft(save.current, true); renderPeek();
}
function setMenu(on) {
  if (mode !== 'battle' || !battle) return;
  if (!on && peek) setPeek(false);
  $('help').style.display = on ? 'block' : 'none';
  battle.paused = on; music.setAway(!on);
  if (on) renderSwap();
  $('pauseCap').textContent = battle.net ? 'Online match · the battle keeps going while this menu is open · press Resume' : 'Paused · press Resume or click the sky to fly · Esc opens this menu';
  if (on && document.pointerLockElement) document.exitPointerLock?.();
}
let plT = 0;
document.addEventListener('pointerlockchange', () => { plT = performance.now(); if (mode === 'battle' && !touch) setMenu(!document.pointerLockElement); });
addEventListener('keydown', e => {
  if (mode !== 'battle' || !battle) return;
  if (e.code === 'Escape' && performance.now() - plT < 400) return; // the browser already handled Esc by releasing the mouse
  if (e.target?.tagName === 'INPUT') return;
  if (peek && (e.code === 'Escape' || save.binds.pause.includes(e.code))) { e.preventDefault(); setPeek(false); return; }
  if (e.code === 'Escape' || (!e.repeat && save.binds.pause.includes(e.code))) { e.preventDefault(); setMenu(!battle.paused); }
});
$('menuBtn').addEventListener('click', () => setMenu(true));
$('swapPeek').addEventListener('click', () => setPeek(true));
$('peekBack').addEventListener('click', () => setPeek(false));
$('peekPrev').addEventListener('click', () => peekCycle(-1));
$('peekNext').addEventListener('click', () => peekCycle(1));
$('mapBtn').addEventListener('click', e => { e.stopPropagation(); battle?.toggleMap(); e.currentTarget.blur(); });
// Clicking the sky while paused resumes, even where the page can't capture the mouse.
$('gl').addEventListener('mousedown', e => { if (mode === 'battle' && battle?.paused && !touch && e.button === 0 && !peek) { setMenu(false); initAudio(); } });
$('resumeBtn').addEventListener('click', () => {
  setMenu(false); initAudio(); window.focus?.(); $('gl').focus?.({ preventScroll: true });
  if (!touch) document.getElementById('gl').requestPointerLock?.()?.catch?.(() => { });
});
$('leaveBtn').addEventListener('click', () => {
  if (!battle) return;
  const online = !!battle.net;
  endBattle(battle.results(true));
  if (online) { net?.leave(); net?.close(); net = null; $('lobby').classList.remove('online'); } // leaving an online match leaves the room (bots take your seat)
});

function endBattle(res) {
  if (peek) { peek = false; $('peekBar').style.display = 'none'; }
  if (mode !== 'battle') return;
  battle.dispose(); battle = null; $('gl').style.cursor = '';
  touch?.dispose(); touch = null;
  if (document.fullscreenElement) document.exitFullscreen?.().catch?.(() => { });
  $('hudc').style.display = 'none';
  renderer.shadowMap.enabled = Q.shadows;
  const before = levelOf(save.xp).l;
  const test = !!testId; testId = null;
  if (test) { res.xp = { complete: 0, kills: 0, assists: 0, total: 0 }; res.money = 0; }
  if (test) res.medals = (res.medals ?? []).map(m => ({ ...m, xp: 0 }));
  else for (const m of res.medals ?? []) save.medals[m.id] = (save.medals[m.id] || 0) + m.n;
  if (!test) save.xp += res.xp.total; save.credits += res.money; save.matches++; if (res.win) save.wins++; save.kills += res.kills;
  let unlocked = null;
  let mDone = null;
  if (!test && res.mode === 'mission' && res.win && !res.abandoned) {
    const MS = missionById(save.missionSel), first = !save.campaign[MS.id];
    save.campaign[MS.id] = true; mDone = { MS, bonus: first ? MS.reward : Math.round(MS.reward / 4) }; save.credits += mDone.bonus;
    const nx = MISSIONS[MISSIONS.indexOf(MS) + 1]; if (nx && first) { save.missionSel = nx.id; save.stageSel = nx.stage; mDone.next = nx; }
  }
  if (!test && res.win && !res.abandoned && res.mode !== 'mission') {
    const i = stageIdx(save.stageSel);
    if (!STAGES[i]?.real && i === save.stageMax && i < STAGES.length - 1 && !STAGES[i + 1].real) { save.stageMax = i + 1; unlocked = STAGES[i + 1]; save.stageSel = unlocked.id; }
  }
  persist();
  const after = levelOf(save.xp).l;
  mode = 'results'; show('results');
  $('resTitle').textContent = res.abandoned ? 'SORTIE ABANDONED' : res.win ? 'MISSION COMPLETE' : 'MISSION FAILED';
  $('resTitle').style.color = res.abandoned ? '#ffc23d' : res.win ? '#9fe6ff' : '#ff8a8a';
  $('resSub').textContent = (test ? 'Test flight, no rewards · ' : '') + `${modeInfo(res.mode).name} · ${res.modeLine} · ${res.kills} kills · ${res.assists} assists · ${res.deaths} times shot down`;
  const rows = [
    ['Match completed', res.abandoned ? 'left early' : '', res.xp.complete + ' XP'],
    [`Kills × ${res.kills}`, '', res.xp.kills + ' XP'],
    [`Assists × ${res.assists}`, '', res.xp.assists + ' XP'],
    ...(res.xp.caps ? [[`Zones captured × ${res.caps}`, '', res.xp.caps + ' XP']] : []),
    ...(res.xp.ground ? [[`Ground targets × ${res.ground}`, '', res.xp.ground + ' XP']] : []),
    ...(res.medals ?? []).map(m => { const M = medalById(m.id); return [`<img class="rmedal" src="${medalImg(M, 26)}" alt="" title="${esc(M.desc)}">Medal · ${esc(M.name)}${m.n > 1 ? ` × ${m.n}` : ''}`, '', (test ? 0 : m.xp) + ' XP', 'med']; }),
    ['Total XP', '', res.xp.total + ' XP', 'tot'],
    ['Credits earned', `${res.win ? 'Win' : 'Loss'} base ${res.base} × ${res.xp.total} XP ÷ 100`, '+' + res.money.toLocaleString() + ' cr', 'money'],
  ];
  if (after > before) rows.push([`Pilot level ${after}!`, '', '▲', 'tot']);
  if (mDone) rows.push([`Mission bonus · ${mDone.MS.title}`, '', '+' + mDone.bonus.toLocaleString() + ' cr', 'money']);
  if (mDone?.next) rows.push([`Next mission unlocked: ${mDone.next.title}`, '', '★', 'tot']);
  if (unlocked) rows.push([`New stage unlocked: ${unlocked.name}`, unlocked.place, '★', 'tot']);
  if (Math.floor((after - 1) / PICK_EVERY) > Math.floor((before - 1) / PICK_EVERY)) rows.push([`Level ${after}: choose a new aircraft`, 'Pick one of three when you return to the hangar', '★', 'tot']);
  $('resBoard').innerHTML = boardHTML(res.board);
  $('resRows').innerHTML = rows.map(r => `<div class="rrow ${r[3] || ''}"><span>${r[0]}${r[1] ? `<div class="formula" style="text-align:left">${r[1]}</div>` : ''}</span><b>${r[2]}</b></div>`).join('');
  [...document.querySelectorAll('.rrow')].forEach((el, i) => setTimeout(() => { el.classList.add('in'); sfx('xp'); }, 300 + i * 320));
}
$('resBack').addEventListener('click', () => {
  if (net?.room) { sfx('click'); if (net.isHost) net.endMatch(); openOnlineLobby(); return; }
  renderStageBtn(); mode = 'home'; show('home'); music.setAway(false); sfx('click'); refreshHome(true);
  if (picksDue()) setTimeout(openPick, 600);
});
// ---------- aircraft pick (progression) ----------
// Three aircraft you don't own yet, near the top of what you fly now: the next steps up the rating ladder.
function pickOffers() {
  const best = Math.max(1, ...Object.keys(save.fleet).map(id => byId(id)).filter(a => a && !a.custom).map(ratingOf));
  const pool = AIRCRAFT.filter(a => !a.custom && !save.fleet[a.id]).sort((a, b) => ratingOf(a) - ratingOf(b));
  const near = pool.filter(a => ratingOf(a) >= best - 1.2).slice(0, 7);
  const from = near.length >= 3 ? near : pool.slice(-7);
  const out = []; while (out.length < 3 && from.length) out.push(from.splice(Math.random() * Math.min(from.length, 5) | 0, 1)[0]);
  return out.sort((a, b) => ratingOf(a) - ratingOf(b));
}
function openPick() {
  if (!picksDue() || document.getElementById('pickBox')) return;
  const offers = pickOffers(); if (!offers.length) { save.picksUsed = picksEarned(); persist(); return; }
  const el = document.createElement('div'); el.id = 'pickBox'; el.className = 'pe';
  el.style.cssText = 'position:fixed;inset:0;z-index:70;display:grid;place-items:center;background:rgba(3,6,12,.82)';
  el.innerHTML = `<div class="card panel" style="max-width:860px;width:94vw;padding:18px"><h2 class="title" style="margin:0 0 4px">Choose your next aircraft</h2>
    <div style="font-size:13px;color:var(--mute);margin-bottom:12px">Level ${levelOf(save.xp).l} · you earn one new aircraft every ${PICK_EVERY} levels. Pick one: it joins your fleet for free.${picksDue() > 1 ? ` (${picksDue()} picks waiting)` : ''}</div>
    <div style="display:grid;grid-template-columns:repeat(${offers.length},1fr);gap:10px">${offers.map(a => { const N = notesOf(a);
      return `<button class="mcard" data-pick="${a.id}" style="text-align:left;padding:12px"><b style="font-size:16px">${esc(a.name)}</b><span style="color:var(--am);font-weight:700">Rating ${ratingOf(a).toFixed(1)} · ${esc(genOf(a).name)}</span>
        <span style="font-size:12px;line-height:1.4">${N.pros.slice(0, 2).map(t => `<span style="color:var(--gr);display:block">+ ${esc(t)}</span>`).join('')}${N.cons.slice(0, 2).map(t => `<span style="color:var(--rd);display:block">− ${esc(t)}</span>`).join('')}</span></button>`; }).join('')}</div>
    <button class="b" id="pickLater" style="margin-top:12px;background:none;border-color:var(--line)">Decide later</button></div>`;
  document.body.appendChild(el); sfx('xp');
  el.addEventListener('click', e => {
    if (e.target.id === 'pickLater') { el.remove(); sfx('click'); renderPickBadge(); return; }
    const b = e.target.closest('[data-pick]'); if (!b) return;
    const ac = byId(b.dataset.pick); save.fleet[ac.id] = newKit(ac.id); save.picksUsed++; save.current = ac.id; persist();
    el.remove(); toast(`${ac.name} joins your fleet`); refreshHome(true); renderPickBadge();
    if (picksDue()) setTimeout(openPick, 500);
  });
}
// a reminder on the home screen while a pick is waiting
function renderPickBadge() {
  let b = $('pickBadge');
  if (!picksDue()) { b?.remove(); return; }
  if (!b) { b = document.createElement('button'); b.id = 'pickBadge'; b.className = 'b go pe'; b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:64px;z-index:30'; b.onclick = () => { sfx('click'); openPick(); }; document.body.appendChild(b); }
  b.textContent = `★ Choose a new aircraft (${picksDue()})`;
  b.style.display = mode === 'home' ? '' : 'none';
}

// ---------- online ----------
// Rooms on the match server (server/index.js). The room host's mode and stage are used; everyone picks
// their own aircraft (the one shown in the hangar) and loadout here, then the host starts the match.
let net = null, netMatch = null;
const onlineMode = () => (save.modeSel === 'mission' ? 'sector' : save.modeSel);
function myProfile() {
  const ac = save.current, f = save.fleet[ac];
  return { ac, parts: f.eq, load: curLoad(), pick: pickFor(byId(ac), f.eq, f.pick), livery: liveryOf(ac), custom: designOf(ac), ready: lobbyReady, mode: onlineMode(), stage: save.stageSel, size: save.size };
}
function sendProfile() { net?.profile(myProfile()); }
$('onlineBtn').addEventListener('click', () => {
  initAudio(); sfx('click');
  const shown = hangar.id || save.current;
  if (!save.fleet[shown]) { toast(`Buy the ${byId(shown).name} first: online matches use aircraft you own`); return; }
  save.current = shown; persist();
  $('netServer').value = save.server || DEFAULT_SERVER; $('netMsg').textContent = ''; $('netPublic').checked = save.netPublic ?? true;
  mode = 'online'; show('online'); refreshRooms(true); showRejoin();
});
// rejoin after a reload or crash: the seat is held on the server for 2 minutes after the drop
const SEAT_KEY = 'aw.seat';
function heldSeat() { try { const s = JSON.parse(sessionStorage.getItem(SEAT_KEY)); return s && Date.now() - s.t < 115e3 ? s : null; } catch { return null; } }
function showRejoin() { const s = heldSeat(); $('netRejoin').style.display = s ? '' : 'none'; if (s) $('netRejoin').textContent = `REJOIN MATCH · ROOM ${s.code}`; }
addEventListener('pagehide', () => { if (battle?.net && battle._seat) sessionStorage.setItem(SEAT_KEY, JSON.stringify({ ...battle._seat, t: Date.now() })); });
$('netRejoin').addEventListener('click', async () => {
  const s = heldSeat(); if (!s) { showRejoin(); return; }
  $('netServer').value = s.url; if (!(await netConnect())) return;
  const ok = await new Promise(res => { const a = net.on('rejoined', m => { a(); b(); res(m); }), b = net.on('err', () => { a(); b(); res(null); }); net.rejoin(s.code, s.token); });
  sessionStorage.removeItem(SEAT_KEY); showRejoin();
  if (ok) { clearInterval(roomsT); onlineStart(ok.settings); }
});
$('netClose').addEventListener('click', () => { clearInterval(roomsT); mode = 'home'; show('home'); sfx('click'); });
// the public room list: polled every 5 s while the Online screen is open
let roomsT = 0;
const STAGE_NAME = id => STAGES.find(x => x.id === id)?.name ?? '';
async function refreshRooms(start) {
  if (start) { clearInterval(roomsT); roomsT = setInterval(() => { if (mode === 'online') refreshRooms(); else clearInterval(roomsT); }, 5000); }
  if (!/^wss?:\/\//.test($('netServer').value.trim())) { $('netRooms').innerHTML = '<div style="color:var(--mute)">Enter the match server address to see open matches.</div>'; return; }
  if (!net?.open && !(await netConnect(true))) return;
  net.list();
}
function renderRooms(list) {
  const el = $('netRooms');
  if (!list.length) { el.innerHTML = '<div style="color:var(--mute)">No open matches right now. Quick Play starts one.</div>'; return; }
  el.innerHTML = list.map(r => `<button class="b" data-room="${r.code}" style="display:flex;justify-content:space-between;gap:8px;text-align:left;min-height:40px"><span><b>${esc(r.host)}</b> · ${esc(MODES.find(x => x.id === r.mode)?.name ?? 'Match')} · ${esc(STAGE_NAME(r.stage))}</span><span>${r.players}/${r.max}</span></button>`).join('');
}
$('netRefresh').addEventListener('click', () => { sfx('click'); refreshRooms(); });
$('netPublic').addEventListener('change', () => { save.netPublic = $('netPublic').checked; persist(); });
$('netRooms').addEventListener('click', async e => {
  const b = e.target.closest('[data-room]'); if (!b) return;
  if (!(await netConnect())) return; net.join(b.dataset.room, save.callsign); if (await joined()) { clearInterval(roomsT); openOnlineLobby(); }
});
$('netQuick').addEventListener('click', async () => { if (!(await netConnect())) return; net.quick(save.callsign); if (await joined()) { clearInterval(roomsT); openOnlineLobby(); } });
async function netConnect(quiet) {
  const url = $('netServer').value.trim();
  if (!/^wss?:\/\//.test(url)) { $('netMsg').textContent = 'Enter the match server address (wss://…)'; return null; }
  save.server = url; persist();
  if (net?.open) return net;
  if (!quiet) $('netMsg').textContent = 'Connecting…';
  try {
    net = await new Net().connect(url);
    net.on('room', () => { if (mode === 'lobby' && $('lobby').classList.contains('online')) renderOnlineLobby(); });
    net.on('err', m => { $('netMsg').textContent = m.msg; });
    net.on('rooms', m => renderRooms(m.rooms ?? []));
    $('netMsg').textContent = '';
    net.on('start', m => onlineStart(m.settings));
    net.on('closed', () => { if (mode === 'lobby') { toast('Lost the connection to the match server'); leaveOnline(); } });
    return net;
  } catch (e) { if (!quiet) $('netMsg').textContent = e.message; else $('netRooms').innerHTML = `<div style="color:var(--mute)">${esc(e.message)}</div>`; net = null; return null; }
}
function joined() { return new Promise(ok => { const a = net.on('room', () => { a(); b(); ok(true); }), b = net.on('err', () => { a(); b(); ok(false); }); }); }
$('netCreate').addEventListener('click', async () => { if (!(await netConnect())) return; net.create(save.callsign, $('netPublic').checked); if (await joined()) { clearInterval(roomsT); openOnlineLobby(); } });
$('netJoin').addEventListener('click', async () => {
  const code = $('netCode').value.trim().toUpperCase(); if (code.length !== 4) { $('netMsg').textContent = 'Room codes have 4 letters'; return; }
  if (!(await netConnect())) return; net.join(code, save.callsign); if (await joined()) { clearInterval(roomsT); openOnlineLobby(); }
});
function openOnlineLobby() {
  testId = null; lobbyReady = false; testLoad = null;
  mode = 'lobby'; show('lobby'); $('lobby').classList.add('online');
  sendProfile(); renderLoadout(); renderOnlineLobby();
}
function leaveOnline() {
  net?.leave(); net?.close(); net = null; $('lobby').classList.remove('online');
  mode = 'home'; show('home'); music.setAway(false); refreshHome(true);
}
$('lobbyLeave').addEventListener('click', () => { sfx('click'); leaveOnline(); });
function onlineReady() {
  if (!net.isHost) { lobbyReady = !lobbyReady; sendProfile(); renderLoadout(); sfx('click'); return; }
  const waiting = net.room.players.filter(p => p.id !== net.id && !p.profile?.ready);
  if (waiting.length) { $('lobbyStatus').textContent = `Waiting for ${waiting.map(p => p.name).join(', ')} to press READY`; sfx('click'); return; }
  const P = net.room.players.find(p => p.id === net.id).profile;
  const S = { mode: P.mode, stage: P.stage };
  S.size = roomSize({ ...S, size: cleanSize(P.size) });
  const humans = net.room.players.filter(p => p.profile).map(p => ({ id: p.id, team: p.team, name: p.name, ac: p.profile.ac, parts: p.profile.parts, load: p.profile.load, pick: p.profile.pick, livery: cleanLivery(p.profile.livery), custom: p.profile.custom ?? null }));
  humans.sort((a, b) => (b.id === net.id) - (a.id === net.id)); // the host's aircraft sets the bots' tier
  net.start({ mode: S.mode, stage: S.stage, roster: makeRoster(S, humans) });
}
// a side is never smaller than the people on it
const roomSize = S => [0, 1].map(t => Math.min(TEAM_MAX, Math.max(sideSize(S, t), net.room.players.filter(p => p.team === t).length)));
function renderOnlineLobby() {
  const R = net?.room; if (!R) return;
  const host = R.players.find(p => p.id === R.host), hp = host?.profile;
  $('lobbyTitle').textContent = `ROOM ${R.code} · ${modeInfo(hp?.mode ?? 'sector').name.toUpperCase()} · ${STAGES[stageIdx(hp?.stage ?? 'valley')].name.toUpperCase()}`;
  $('lobbyStatus').textContent = (net.isHost ? `You host. Share the code ${R.code}. Press START MATCH when everyone is READY.` : `Room ${R.code} · ${host?.name ?? 'host'} starts the match when everyone is READY.`) + ' Click a seat on either side to switch teams; bots fill the rest.';
  const S = matchSetup(), size = roomSize(S);
  $('lobbyTitle').textContent += ` · ${size[0]}\u00a0v\u00a0${size[1]}`;
  buildSeats({ mode: 'sector', size }, i => `Squadron ${i + 1}`, 'AI pilot'); renderSize();
  for (const s of document.querySelectorAll('#lobby .seat')) s.classList.add('in');
  const ord = [2, 1, 3, 0, 4];
  for (const t of [0, 1]) R.players.filter(p => p.team === t).forEach((p, i) => {
    const el = document.querySelector(`[data-k="${'br'[t]}${ord[(i >> 2) % 5]}${i & 3}"]`); if (!el) return;
    el.classList.add('human'); if (p.id === net.id) el.classList.add('me');
    el.innerHTML = `${esc(p.name)}${p.id === R.host ? ' ★' : ''} · ${esc(p.profile ? byId(p.profile.ac).name : '…')}${p.profile?.ready || p.id === R.host ? ' <span class="rd">✓</span>' : ''}`;
  });
  renderLoadout();
}
// switch sides: click any seat on the other team (bots fill whatever humans leave empty)
document.addEventListener('click', e => {
  const s = e.target.closest?.('#lobby .seat[data-k]'); if (!s || !net?.room || net.room.started) return;
  const t = s.dataset.k[0] === 'r' ? 1 : 0, me = net.room.players.find(p => p.id === net.id);
  if (!me || me.team === t) return;
  net.profile(myProfile(), t); sfx('click');
});
function onlineStart(settings) {
  if (!net) return;
  netMatch = { net, roster: settings.roster, mode: settings.mode, stage: settings.stage };
  sessionStorage.removeItem(SEAT_KEY);
  $('lobby').classList.remove('online');
  startBattle();
}

// ---------- always landscape ----------
// Rotation is handled in view.js; re-measure whenever the viewport or device orientation changes.
let lastVW = 0, lastVH = 0;
function checkView() { updateView(); if (view.w !== lastVW || view.h !== lastVH) { lastVW = view.w; lastVH = view.h; resize(); } }
addEventListener('orientationchange', () => setTimeout(checkView, 250));
screen.orientation?.addEventListener?.('change', () => setTimeout(checkView, 250));
setInterval(checkView, 1000);

// ---------- stages ----------
const stageIdx = id => Math.max(0, STAGES.findIndex(s => s.id === id));
const swatch = s => `linear-gradient(180deg, ${s.swatch[0]} 0%, ${s.swatch[1]} 55%, ${s.swatch[2]} 56%, ${s.swatch[2]} 100%)`;
function renderStageBtn() {
  const i = stageIdx(save.stageSel), s = STAGES[i];
  $('stageLbl').textContent = save.modeSel === 'mission' ? `Mission ${MISSIONS.indexOf(missionById(save.missionSel)) + 1} · ${missionById(save.missionSel).title}` : `${modeInfo(save.modeSel).short} · ${s.name} · ${sizeText({ mode: save.modeSel, size: save.size })}`;
  $('stageSw').style.background = swatch(s);
}
function renderStages() {
  $('campList').innerHTML = `<div class="sec-h">Campaign · offline missions</div><div class="camp">${MISSIONS.map((m, i) => {
    const open = missionOpen(save, i), done = !!save.campaign[m.id], sel = save.modeSel === 'mission' && save.missionSel === m.id;
    return `<button class="mcard ms ${sel ? 'sel' : ''} ${done ? 'done' : ''}" data-ms="${m.id}" ${open ? '' : 'disabled'}><b>${i + 1}. ${esc(m.title)}${done ? ' ✓' : ''}</b><span>${open ? esc(m.brief) : 'Complete the previous mission to unlock.'}</span><i>${esc(STAGES[stageIdx(m.stage)].name)} · ${m.wing} v ${m.enemy}</i></button>`;
  }).join('')}</div><div class="sec-h">Online-style matches</div>`;
  renderSize();
  $('modeList').innerHTML = MODES.filter(m => !m.hidden).map(m => `<button class="mcard ${m.id === save.modeSel ? 'sel' : ''}" data-mode="${m.id}"><b>${esc(m.name)}</b><span>${esc(m.blurb)}</span></button>`).join('');
  // real-world theatres first and always open; the fantasy stages keep their unlock ladder
  const card = (s, i) => {
    const lock = !s.real && i > save.stageMax, sel = s.id === save.stageSel;
    return `<div class="stcard ${lock ? 'lock' : ''} ${sel ? 'sel' : ''}" data-st="${s.id}">
      <div class="art" style="background:${swatch(s)}"><b>${s.real ? 'REAL WORLD' : `STAGE ${i + 1}`}</b></div>
      <div class="bd"><h3 class="title">${s.name}</h3><div class="pl">${s.place}</div><p>${s.blurb}</p>
      <div class="st">${lock ? `🔒 Win on Stage ${i} to unlock` : sel ? 'Selected' : 'Fly this stage'}</div></div></div>`;
  };
  $('stList').innerHTML = STAGES.map((s, i) => s.real ? card(s, i) : '').join('') + STAGES.map((s, i) => s.real ? '' : card(s, i)).join('');
}
$('stageBtn').addEventListener('click', () => { initAudio(); sfx('click'); renderStages(); $('stages').classList.add('on'); });
$('modeList').addEventListener('click', e => {
  const c = e.target.closest('[data-mode]'); if (!c) return;
  if (save.modeSel === 'mission') save.stageSel = STAGES[Math.min(save.stageMax, STAGES.length - 1)].id;
  save.modeSel = c.dataset.mode; persist(); sfx('click'); renderStages(); renderStageBtn();
});
$('stClose').addEventListener('click', () => { $('stages').classList.remove('on'); sfx('click'); });
$('campList').addEventListener('click', e => {
  const c = e.target.closest('[data-ms]'); if (!c || c.disabled) return;
  const M = missionById(c.dataset.ms);
  save.modeSel = 'mission'; save.missionSel = M.id; save.stageSel = M.stage; persist(); sfx('buy');
  renderStages(); renderStageBtn(); $('stages').classList.remove('on');
});
$('stList').addEventListener('click', e => {
  const c = e.target.closest('[data-st]'); if (!c || c.classList.contains('lock')) return;
  if (save.modeSel === 'mission') save.modeSel = 'sector';
  save.stageSel = c.dataset.st; persist(); sfx('buy'); renderStageBtn(); $('stages').classList.remove('on');
});
$('unlockSt').addEventListener('click', () => { save.stageMax = STAGES.length - 1; persist(); sfx('buy'); toast('All stages unlocked'); renderStageBtn(); });
renderStageBtn();

// ---------- loop ----------
let last = performance.now(), T = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000, dt = Math.min(raw, .1); last = now; T += dt;
  if (raw < 0.5) adapt(raw);
  renderer.info.reset();
  const c0 = perf.on ? performance.now() : 0;
  if (mode === 'battle' && battle) {
    battle.update(dt);
    if (battle) { rp.scene = battle.scene; rp.camera = battle.camera; } else { rp.scene = hangar.scene; rp.camera = hangar.camera; } // (the match can end inside update)
    if (peek) { hangar.active = true; hangar.update(dt, T); rp.scene = hangar.scene; rp.camera = hangar.camera; }
  } else {
    hangar.active = mode === 'home';
    hangar.update(dt, T);
    rp.scene = hangar.scene; rp.camera = hangar.camera;
  }
  bloom.enabled = Q.bloom && (Q.name === 'high' || dynScale > 0.7);
  const inBattle = mode === 'battle' && !peek;
  bloom.strength = inBattle ? .22 : .45; bloom.threshold = inBattle ? .97 : .92;
  renderer.toneMappingExposure = inBattle ? (battle?.world?.pal.exposure ?? .9) : 1.0;
  updateGrade(inBattle, T);
  mblur.prepare(inBattle ? battle : null, raw); if (!inBattle) wetU.value = 0;
  composer.render(dt);
  if (perf.on) perfFrame(raw, performance.now() - c0);
}

// ---------- performance overlay (` key or Settings › Show performance stats) ----------
const perf = { on: false, el: null, n: 0, ms: 0, cpu: 0, worst: 0, t: 0 };
function showPerf(on) {
  perf.on = !!on;
  if (on && !perf.el) {
    perf.el = document.createElement('div'); perf.el.id = 'perfHud';
    perf.el.style.cssText = 'position:fixed;right:6px;top:36%;z-index:60;pointer-events:none;font:11px/1.35 ui-monospace,Menlo,Consolas,monospace;color:#cfe;background:rgba(0,8,16,.72);padding:5px 8px;border-radius:4px;white-space:pre';
    document.body.appendChild(perf.el);
  }
  if (perf.el) perf.el.style.display = on ? 'block' : 'none';
}
function perfFrame(raw, cpu) {
  perf.n++; perf.ms += raw; perf.cpu += cpu; perf.worst = Math.max(perf.worst, raw); perf.t += raw;
  if (perf.t < .5) return;
  const I = renderer.info, f = battle?.fx, L = battle?.lod?.stats;
  perf.el.textContent = `${(perf.n / perf.ms).toFixed(0)} fps  ${(perf.ms / perf.n * 1000).toFixed(1)} ms (worst ${(perf.worst * 1000).toFixed(0)})  cpu ${(perf.cpu / perf.n).toFixed(1)} ms\n`
    + `draws ${I.render.calls} (scene ${sceneInfo.calls})  tris ${(I.render.triangles / 1000).toFixed(0)}k (scene ${(sceneInfo.tris / 1000).toFixed(0)}k)\n`
    + (f ? `particles ${f.liveCount?.() ?? '-'}` : 'hangar') + (L ? `  planes near ${L.near} mid ${L.mid} far ${L.far} off ${L.off}` : '') + '\n'
    + `${Q.name}  dynScale ${dynScale.toFixed(2)}  px ${renderer.getPixelRatio().toFixed(2)}  ${renderer.domElement.width}×${renderer.domElement.height}  bloom ${bloom.enabled ? 'on' : 'off'}  msaa ${composer.renderTarget1.samples}`;
  perf.n = perf.ms = perf.cpu = perf.worst = perf.t = 0;
}
addEventListener('keydown', e => {
  if (e.code !== 'Backquote' || e.repeat || e.target?.tagName === 'INPUT' || ctlWait) return;
  save.perfHud = !perf.on; persist(); showPerf(save.perfHud);
});
showPerf(save.perfHud);

// Anime grade: per-stage strength (dusk/night stages get more contrast and split), impact frames
// (frame-counted: 2 frames, then off) and boost speed lines, all fed from the battle.
const impactSeq = [];
let lastStyle = null;
function updateGrade(inBattle, t) {
  const U = gradeU, on = !!save.style;
  if (on !== lastStyle) { lastStyle = on; setStyle(on); }
  U.uStyle.value = on ? 1 : 0; U.uTime.value = t; U.uAspect.value = view.w / view.h;
  U.uGlowLift.value = bloom.enabled ? 0 : 1;
  const night = inBattle ? (battle?.world?.pal.night ?? 0) : 0;
  U.uContrast.value = inBattle ? 1.12 + night * .14 : 1.08; U.uSplit.value = inBattle ? .15 + night * .15 : .12;
  U.uVig.value = inBattle ? .34 : .26;
  const ps = inBattle && battle ? battle.post : null;
  if (ps?.impact) {
    if (on) { impactSeq.length = 0; impactSeq.push([1, 0], [.75, 1]); U.uImpactPos.value.set(ps.impact.x, ps.impact.y); }
    ps.impact = null;
  }
  const f = impactSeq.shift();
  U.uImpact.value = f ? f[0] : 0; U.uImpactMode.value = f ? f[1] : 0;
  U.uSpeed.value = on && ps ? ps.speed : 0;
}

function boot() {
  if (save.fav && save.fleet[save.fav] && !testId) { save.current = save.fav; ui.fleetSel = save.fav; }
  hangar = new Hangar(renderer);
  resize();
  addEventListener('resize', resize);
  show('home');
  refreshHome(true);
  $('loading').classList.add('out'); setTimeout(() => $('loading').remove(), 900);
  requestAnimationFrame(frame);
  window.__game = { get battle() { return battle; }, get net() { return net; }, get hangar() { return hangar; }, save, startLobby, startBattle, selectSlot, endBattle, Q, renderer, get dynScale() { return dynScale; }, setQuality: q => { save.qSel = q; applyQuality(); } };
}
try { boot(); } catch (e) { $('loading').textContent = 'Could not start WebGL: ' + e.message; console.error(e); }

// Free play / career switch (separate saves; the page reloads into the other profile)
$('freeBtn').textContent = FREE ? 'Career' : 'Free play';
$('freeBtn').title = FREE ? 'Back to your career save' : 'Every aircraft, part and weapon unlocked (separate save)';
if (FREE) { const t = document.createElement('div'); t.textContent = 'FREE PLAY · everything unlocked'; t.style.cssText = 'font:600 12px "Chakra Petch",system-ui;letter-spacing:.12em;color:#ffc42e;background:rgba(10,18,30,.7);padding:3px 12px;border:1px solid rgba(255,196,46,.5);pointer-events:none'; t.id = 'freeTag'; $('bottom').prepend(t); }
$('freeBtn').addEventListener('click', () => { try { localStorage.setItem('aetherwing-mode', FREE ? 'career' : 'free'); } catch { } location.reload(); });
