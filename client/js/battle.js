import { bakeSky, wetU } from './real.js?v=134';
import { view, pt, local } from './view.js?v=134';
// Team sortie, up to 20 v 20: five squadrons of four per side, one squadron per sector.
import * as THREE from 'three';
import { battleModel, useCustomModel } from './models.js?v=134';
import { registerCustom, cleanCustom } from './custom.js?v=134';
// a custom jet's design rides in its seat: register it before the seat's aircraft is looked up
const useDesign = d => { const c = cleanCustom(d); if (c) { registerCustom(c); useCustomModel(c); } };
import { World, SECTORS, SUN_DIR } from './world.js?v=134';
import { FX } from './fx.js?v=134';
import { PlaneLOD } from './lod.js?v=134';
import { AIRCRAFT, byId, defaultParts as defaultPartsFor, effectiveStats, slotsFor, matchPool, mslMods, mslRandom, XP_RULES, MONEY_BASE, SQUAD_NAMES, SECTOR_NAMES, CALLSIGNS, BAY_T, waveDrag, machA } from './data.js?v=134';
import { sfx, engineSound, gunUpdate, gunShot, gunVoiceOf } from './audio.js?v=134';
import { startEngine, flightAudio, machOf } from './flightaudio.js?v=134';
import { callout, hush } from './voice.js?v=134';
import { ACTIONS, bindsFrom, mouseCode, codeLabel } from './input.js?v=134';
import { makeMode, botRole, seatUsed } from './modes.js?v=134';
import { fixLoad, botLoad, botPick, pickFor, AG } from './weapons.js?v=134';
import { ARSENAL } from './arsenal.js?v=134';
import { GroundForce, GroundView, PADS } from './ground.js?v=134';
import { Arms, FAM, CLS, AGK, XP_GROUND } from './arms.js?v=134';
import { Landing } from './landing.js?v=134';
import { NetSync } from './netsync.js?v=134';
import { cmProgram, cmLength } from './cm.js?v=134';
import { hudStyle } from './hudstyle.js?v=134';
import { Hud } from './hud.js?v=134';
import { TRACERS, TRACER_LABEL, roundLook, hitRadius, leadSolve, drawHitMark, newMark } from './gunnery.js?v=134';
import { engineOf } from './traits.js?v=134';
import { newSc, drawBoard, boardKey, boardRows, detail } from './scoreboard.js?v=134';
import { MedalTracker, drawMedal } from './medals.js?v=134';

const TEAM_COL = [0x2f8bff, 0xff3b3b];
const hexA = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;
const DYING_MAX = 10, WRECK = ['fire', 'wing', 'spin', 'explode'], WRECK_G = 30;
// per crash mode: drag cd, residual lift (×g) and its decay time, weathervane rate, body rates (pitch, yaw, roll) and their ramp-in, fire
const WRECK_K = {
  fire: { cd: .0006, lift: .3, liftT: 2, vane: .9, rate: [-.3, .05, .5], rampT: 2, fire: 1 },
  wing: { cd: .0011, lift: .15, liftT: .6, vane: .7, rate: [.3, .35, 4.6], rampT: .6, fire: .8 },
  spin: { cd: .0022, lift: 0, liftT: 1, vane: 0, rate: [0, 2.7, .35], rampT: 1.6, fire: .5 },
  explode: { cd: .002, lift: 0, liftT: 1, vane: 0, rate: [0, 0, 0], rampT: 1, fire: 0 },
};
const FLARE_CD = .004;
const CAM_LEAD = 0, CAM_LEAD_MAX = 0, CAM_EASE = 7; // mouse-aim chase camera: follows the jet only (never ahead of it), eased
const AIM_LEAD = .52; // the aim point stays within ~26 deg of the nose, so the marker is always on screen
const AIM_RUDDER = .012; // mouse aim: sideways error (rad) flown with rudder alone // flare drag: a = -cd·|v|·v
const MATCH_TIME = 600, SCORE_TO_WIN = 110, RESPAWN = 6; // 10-minute matches
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const FWD = new THREE.Vector3(0, 0, 1), UP = new THREE.Vector3(0, 1, 0), LEFT = new THREE.Vector3(1, 0, 0);
const tv1 = V(), tv2 = V(), tv3 = V(), tq = new THREE.Quaternion(), tq2 = new THREE.Quaternion();
const te = new THREE.Euler();
// smoothness tuning (all jets; each keeps its own roll rate, G limit and response F.resp):
const ROLL_LEAD = .1, ROLL_GAIN = 5;   // mouse-aim roll: anticipate the roll lag (s × resp), proportional gain (was 3.2, no lead)
const ROLL_COORD = 1;                   // share of the roll flown about the flight path (sideslip-free roll)
const ROLL_STOP = 20;                   // stick centred: roll-rate decay (1/s, × resp; was 14: ~12 deg coasting after a key tap)
const PITCH_LEAD = .5, PITCH_GAIN = 7.2; // AoA loop: fraction of the pitch lag anticipated (damps nose bob), gain (was 5)
const PLAYER_G_ONSET = .25, PLAYER_ROLL_RESP = 10, FINE_CAP = .22; // your own jet answers the mouse sooner than the bots' (G_ONSET, and the 6 in the roll lag)
const BOMB_PROX = 28, DECOY_K = .65, CAM_LEAN = .4, G_ONSET = .7, ARCADE_DRAG = .015, ARCADE_G = .75; // s for the pull to build to the G limit; speed cost of the game-feel turn rate (per s, full pull); that turn rate as a share of the jet's own max-G turn rate (so each jet keeps its character)
const COBRA_QN = .62, COBRA_AOA = 1.95; // cobra entry: below this fraction of corner-speed dynamic pressure; nose to ~112 deg AoA
// flight-model scratch vectors (fly() only): body axes, velocity dir, lift/side dirs, accel, path rotation
const fF = V(), fU = V(), fL = V(), fV = V(), fLd = V(), fSd = V(), fA = V(), fW = V(), fQ = new THREE.Quaternion(), fQ2 = new THREE.Quaternion();
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const wrapPI = a => Math.atan2(Math.sin(a), Math.cos(a));
const tvA = V(), tvB = V(), ZV = V();
// Chase camera tuning: follow rates (1/s, two-stage so ~critically damped), free-look limits (rad) and rate.
const CAM = { swing: 9, roll: 7, look: 6, lookYaw: 1.9, lookPitch: 1.05 };
// Missile families. Ranges in m, accelerations in m/s^2, angles in degrees.
// SR = short-range IR (tight seeker cone, quick lock, high G). MR = medium-range radar (long lock range, launch drop, long burn).
const MSL_BASE = {
  SR: { id: 'SR', name: 'SRM', call: 'FOX TWO', rMin: 200, rMax: 2600, rEff: 1900, coneK: .6, lockK: 1, burn: 2.1, thrust: 300, cd: 1.15e-4, gLim: 800, vRef: 700, N: 3.6, tau: .18, gimbal: 65, fuse: 18, dmg: 90, life: 9, drop: 0, arm: .35 },
  MR: { id: 'MR', name: 'MRM', call: 'FOX THREE', rMin: 450, rMax: 6000, rEff: 3600, coneK: 1, lockK: 1.3, burn: 3.6, thrust: 210, cd: .8e-4, gLim: 750, vRef: 800, N: 3.2, tau: .28, gimbal: 60, fuse: 22, dmg: 110, life: 16, drop: .45, arm: .8 },
  // LR = long-range radar missile: lofted, long burn, sluggish up close
  LR: { id: 'LR', name: 'LRM', call: 'FOX THREE', rMin: 900, rMax: 9500, rEff: 6500, coneK: 1.1, lockK: 1.6, burn: 5, thrust: 190, cd: .6e-4, gLim: 520, vRef: 720, N: 3, tau: .35, gimbal: 60, fuse: 26, dmg: 140, life: 24, drop: .6, arm: 1.2 },
};
// surface-to-air missile fired by SAM sites (ground.js)
const SAM_K = { ...MSL_BASE.MR, cls: 'MR', name: 'SAM', call: '', rMax: 6500, rEff: 5000, burn: 4, thrust: 230, life: 18, dmg: 95, drop: 0, gimbal: 70, flareK: 1, chaffK: 1 };
const MSL = MSL_BASE; // base figures; each jet flies missiles built from its fitted parts (buildMsl)
// One real missile (arsenal.js) as a flyable kind: its family's base figures times the missile's own.
export function buildReal(cls, id) {
  const W = ARSENAL[id]; if (!W) return null;
  const n = (k, d = 1) => W[k] ?? d;
  const k = buildMsl(cls, {
    thrust: n('thrust') * (W.ramjet ? .45 : 1), burn: n('burn') * (W.ramjet ? 3.2 : 1), range: n('range'), rMin: W.loft ? 1.5 : 1,
    lockK: n('lock'), coneK: n('cone'), gimbal: n('gimbal'), fuse: n('fuse'), dmg: n('dmg'), flareK: n('flareK'), chaffK: n('chaffK'),
    sarh: W.sarh, pulse: W.pulse, ramjet: W.ramjet, loft: W.loft, low: W.low, aspect: W.aspect || 0,
  });
  k.gLim *= n('gLim'); k.notchK = n('notchK'); k.seek = W.seek ?? (cls === 'SR' ? 'ir' : 'radar'); k.wid = id;
  k.name = W.name.split(' (')[0]; if (k.seek === 'ir' && cls !== 'SR') k.call = 'FOX TWO';
  return k;
}
// Build one missile type from the base family and the fitted parts (data.js mslMods): plain data, no rendering.
function buildMsl(cls, mods) {
  const B = MSL_BASE[cls];
  return {
    ...B, cls, base: B,
    name: cls === 'SR' ? 'SRM' : cls === 'LR' ? 'LRM' : 'MRM', call: cls === 'SR' ? 'FOX TWO' : mods.sarh ? 'FOX ONE' : 'FOX THREE',
    thrust: B.thrust * mods.thrust, burn: B.burn * mods.burn, rMax: B.rMax * mods.range, rEff: B.rEff * mods.range, rMin: B.rMin * mods.rMin,
    lockK: B.lockK * mods.lockK, coneK: B.coneK * mods.coneK, gimbal: Math.min(90, B.gimbal * mods.gimbal), fuse: B.fuse * mods.fuse, dmg: B.dmg * mods.dmg,
    flareK: mods.flareK, chaffK: mods.chaffK, sarh: !!mods.sarh, pulse: !!mods.pulse, ramjet: !!mods.ramjet, loft: !!mods.loft || cls === 'LR', low: !!mods.low, aspect: mods.aspect || 0,
    life: B.life * (mods.ramjet ? 1.45 : mods.loft ? 1.2 : 1) * (mods.burn < .7 ? .85 : 1), fit: mods.fit,
  };
}
const D2R = Math.PI / 180;
const mv1 = V(), mv2 = V(), mv3 = V(), mv4 = V(), mv5 = V();

// Who flies which seat: plain data, made by the offline game or the online host and shared with every player.
// humans: [{ id, team, name, ac, parts, load, msl }]. Humans take their team's first seats (the player's
// squadron first); bots fill the rest with aircraft near the first human's tier.
const SEAT_ORDER = [2, 1, 3, 0, 4];
export function makeRoster(S, humans) {
  if (S.mode === 'duel' && humans.length > 1) humans = humans.slice(0, 2).map((h, i) => ({ ...h, team: i ? 1 - humans[0].team : h.team })); // a duel: one pilot a side
  for (const h of humans) if (h.custom) useDesign(h.custom);
  const me = byId(humans[0].ac), mine = AIRCRAFT.filter(a => a.gen === me.gen && !a.custom), near = matchPool(me);
  const pick = arr => arr[Math.floor(Math.random() * arr.length)], pool = () => pick(Math.random() < .6 ? mine : near);
  const names = [...CALLSIGNS].sort(() => Math.random() - .5);
  const pv = slotsFor(me).map(sl => humans[0].parts?.[sl.id] ?? 0);
  const avgTier = Math.round(pv.reduce((a, b) => a + b, 0) / Math.max(1, pv.length));
  const seatOf = {}; // "team,sq,m" -> human
  for (const t of [0, 1]) humans.filter(h => h.team === t).forEach((h, i) => { seatOf[`${t},${SEAT_ORDER[(i >> 2) % 5]},${i & 3}`] = h; });
  const out = []; let ni = 0;
  for (let team = 0; team < 2; team++) for (let sq = 0; sq < 5; sq++) for (let m = 0; m < 4; m++) {
    const h = seatOf[`${team},${sq},${m}`];
    if (h) { out.push({ team, sq, m, human: h.id, name: h.name, ac: h.ac, parts: h.parts, load: h.load, pick: h.pick ?? null, livery: h.livery ?? null, custom: h.custom ?? null, role: 'player' }); continue; }
    if (!seatUsed(S, team, sq, m)) continue;
    const ac = (S.pool ? byId(pick(S.pool)) : null) || pool();
    const t = () => clamp(avgTier + Math.floor(Math.random() * 3) - 1, 0, 2);
    const parts = Object.fromEntries(slotsFor(ac).map(sl => [sl.id, t()]));
    const role = botRole(S.mode, team, m, S, sq);
    out.push({ team, sq, m, human: null, name: names[ni++ % names.length], ac: ac.id, parts, load: botLoad(ac, parts, role), pick: botPick(ac, parts), role });
  }
  return out;
}

export class Battle {
  constructor(renderer, setup, onEnd) {
    this.renderer = renderer; this.setup = setup; this.onEnd = onEnd;
    // online: the net link (net.js); this game simulates its own aircraft, and as host also the bots,
    // ground units and the score. Offline this game is the host of everything.
    this.net = setup.net ?? null; this.me = this.net ? this.net.id : 'me';
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(65, view.w / view.h, 1, 80000);
    this.world = new World(this.scene, setup.stage || 'giza', { pads: PADS, renderer });
    this.ground = new GroundForce(this.world, byId(setup.aircraft).era); this.SAMK = SAM_K; // airbases always
    this.ground.deployBase(0); this.ground.deployBase(1); // every airbase is defended (SAM batteries, flak, radar); modes add the rest
    this.anime = !!setup.style;
    this.fx = new FX(this.scene, { anime: this.anime }); this.fx.groundH = (x, z) => this.world.height(x, z);
    this.lod = new PlaneLOD(this.scene); // render side: aircraft level of detail
    this.scene.environment = bakeSky(renderer, this.world); wetU.value = this.world.wx.wet;
    this.planes = []; this.bullets = []; this.missiles = []; this.flares = [];
    this.time = 0; this.clock = MATCH_TIME; this.state = 'intro'; this.introT = 4;
    this.score = [0, 0]; this.sectorOwn = SECTORS.map(() => 0); this.sectorTick = 0; this.sectorPoint = 0;
    this.keys = {}; this.mouse = { x: 0, y: 0, locked: false, cx: 0, cy: 0, over: false };
    this.binds = bindsFrom(setup.binds); this.sens = setup.sens || 1;
    this.mouseLook = setup.mouseLook !== false; this.assist = 'reduced'; this.arcade = false; // (how a jet flies is its own, from its flight data: no assistance setting; old saves are ignored)
    // extra stick pitch rate (see fly): full arcade, two thirds of it with reduced assistance, none with it off
    this.arcadeK = 1; // scale on each jet's own game-feel turn rate (F.resp: fly-by-wire jets more, heavies less); the lab can set 0 for real-only
    // mouse aim (War Thunder style): the mouse sets an aim direction, the jet's autopilot flies toward it
    this.aim = setup.ctlMode === 'aim' && !setup.touch; this.aimYaw = null; this.aimPitch = 0; this.lookOffY = 0; this.lookOffP = 0;
    this.camMode = 0; this.camShake = 0; this.hitFlash = 0;
    // anime style: post-process requests read by main.js (impact frame, speed lines), hit-stop timer,
    // directional camera bump and HUD focus lines
    this.post = { impact: null, speed: 0 }; this.stopT = 0; this.stopCool = 0; this.flashTimes = []; this.bump = null; this.focus = null;
    this.feed = []; this.popups = [];
    this.stats = { kills: 0, assists: 0, deaths: 0 };
    this.medalPops = []; this.medals = new MedalTracker(m => { this.medalPops.push({ m, t: 2.4 }); });
    this.hud = document.getElementById('hudc');
    this.ctx = this.hud.getContext('2d');
    this.spawnAll();
    this.mode = makeMode(setup.mode || 'sector', this); // rules: scoring, respawns, end of match, AI goals
    this.groundView = new GroundView(this.scene, this.ground); // render side
    this.bind(); this.netInit();
    startEngine(byId(setup.aircraft));
  }

  // ---------- setup ----------
  spawnAll() {
    const S = this.setup, R = S.roster ?? makeRoster(S, [{ id: 'me', team: 0, name: S.callsign || 'You', ac: S.aircraft, parts: S.parts, load: S.load, pick: S.pick, livery: S.livery, custom: S.custom }]);
    for (const seat of R) this.spawnSeat(seat);
  }
  // One aircraft into the match (a roster seat, or a mode's own aircraft such as the escort bomber).
  spawnSeat(seat) {
    {
      if (seat.custom) useDesign(seat.custom);
      const { team, sq, m } = seat, ac = byId(seat.ac), parts = seat.parts, human = seat.human ?? null;
      const isPlayer = human === this.me;
      const load = fixLoad(ac, parts, seat.load);
      const mesh = battleModel(ac.id, { ...parts, load, pick: pickFor(ac, parts, seat.pick) }, isPlayer ? null : TEAM_COL[team], human ? seat.livery : null); // humans fly their own livery, AI the type's paint
      const p = {
        team, sq, m, isPlayer, ac, parts, mesh, name: seat.name, idx: this.planes.length,
        owner: human ?? 'host', human: human != null, seatId: human, // who simulates it: that player's game, or the host's (bots)
        stats: effectiveStats(ac, parts), pos: V(), q: new THREE.Quaternion(), speed: 0, vel: V(),
        rates: { p: 0, r: 0, y: 0 }, ctl: { p: 0, r: 0, y: 0, boost: false, brake: false, fire: false },
        alive: true, hp: 0, dmgBy: new Map(), respawnT: 0, kills: 0, deaths: 0, assists: 0,
        gunT: 0, gunIdx: 0, ord: 0, ordT: 0, lockT: 0, locked: false, target: null, flareT: 0, flares: 3, boost: 1,
        ai: { think: Math.random() * .3, mode: 'patrol', phase: Math.random() * 6.28, skill: seat.skill ?? .55 + Math.random() * .4, jink: 0 },
        invuln: 0, dying: 0, info: mesh.userData.info,
        gearH: mesh.userData.info.gearH ?? 1.8, gearPitch: mesh.userData.info.gearPitch ?? 0, gearCmd: false, gearT: 0, landed: false,
        sc: newSc(), // battle statistics (scoreboard.js)
        ev: [], // game events for the render side (weapon launch, countermeasures); drained by fx.planeFx
      };
      p.pick = pickFor(ac, parts, seat.pick); // the real store flown for each weapon type (arsenal.js)
      this.armPlane(p, load); p.role = seat.role;
      if (ac.era === 'jet') p.wpn = { SR: buildReal('SR', p.pick.ir), MR: buildReal('MR', p.pick.radar), LR: buildReal('LR', p.pick.lr) };
      p.flame = ac.era === 'jet' ? this.fx.flameFor(p.info.nozzles, parts.engine ?? 0, engineOf(ac)) : this.fx.stackFlames(p.info.stacks, parts.engine ?? 0);
      if (p.flame) mesh.add(p.flame);
      this.scene.add(mesh);
      this.planes.push(p);
      this.respawn(p, true);
      if (isPlayer) this.player = p;
      return p;
    }
  }

  // Mid-match change of aircraft and/or loadout: allowed while waiting to respawn (applied at the respawn)
  // or parked on your own runway (applied now). seat = { ac, parts, load, pick }. Online, the owner applies it
  // and tells everyone else, who rebuild that jet the same way.
  canSwap(p = this.player) { return !p.alive || (p.human ? p.landed && p.speed < 15 : p.padT > 0 && p.speed < 160); }
  requestSwap(seat, p = this.player) {
    if (p.alive && this.canSwap(p)) { this.reequip(p, seat); this.toast(`${p.ac.name} · ${this.groupLabelList(p)}`, 'sub'); }
    else if (!p.alive) { p.swap = seat; this.toast('New aircraft and loadout ready for your respawn', 'sub'); }
    else { p.swap = seat; this.toast('New aircraft and loadout ready · land on your airbase (or respawn) to switch', 'sub'); }
  }
  groupLabelList(p) { return p.groups.map(g => `${p.ammoMax[g]} ${this.groupLabel(g)}`).join(' · '); }
  reequip(p, seat, remote = false) {
    if (seat.custom) useDesign(seat.custom);
    const ac = byId(seat.ac); if (!ac) return;
    const parts = seat.parts ?? defaultPartsFor(ac), load = fixLoad(ac, parts, seat.load), pick = pickFor(ac, parts, seat.pick);
    if (this.net && !remote && this.owned(p)) this.netEvent({ t: 'swap', p: p.idx, s: { ac: ac.id, parts, load, pick, livery: seat.livery ?? null, custom: seat.custom ?? null } });
    const vis = p.mesh.visible;
    this.scene.remove(p.mesh);
    const mesh = battleModel(ac.id, { ...parts, load, pick }, p.isPlayer ? null : TEAM_COL[p.team], seat.livery ?? null);
    Object.assign(p, { ac, parts, mesh, info: mesh.userData.info, stats: effectiveStats(ac, parts), pick, w: null, launchQ: null, cmQ: null,
      gearH: mesh.userData.info.gearH ?? 1.8, gearPitch: mesh.userData.info.gearPitch ?? 0 });
    if (p.landed) p.pos.y = this.world.height(p.pos.x, p.pos.z) + p.gearH;
    this.armPlane(p, load); this.rearm(p);
    p.wpn = ac.era === 'jet' ? { SR: buildReal('SR', pick.ir), MR: buildReal('MR', pick.radar), LR: buildReal('LR', pick.lr) } : null;
    p.flame = ac.era === 'jet' ? this.fx.flameFor(p.info.nozzles, parts.engine ?? 0, engineOf(ac)) : this.fx.stackFlames(p.info.stacks, parts.engine ?? 0);
    if (p.flame) mesh.add(p.flame);
    p.flares = p.stats.cmCount; p.hp = Math.min(p.hp > 0 ? p.stats.hp : p.hp, p.stats.hp);
    mesh.position.copy(p.pos); mesh.quaternion.copy(p.q); mesh.visible = vis;
    this.scene.add(mesh);
  }

  respawn(p, initial = false) {
    if (p.swap && !initial) { this.reequip(p, p.swap); p.swap = null; }
    const dir = p.team === 0 ? 1 : -1;
    const sec = SECTORS[p.sq];
    p.pos.set(sec.x + (p.m - 1.5) * 60 + (initial ? 0 : (Math.random() - .5) * 400), 1400 + p.m * 40 + Math.random() * 100, -dir * (initial ? 7500 : 8200) - dir * p.m * 70);
    p.pos.y = Math.max(p.pos.y, this.world.obstacle(p.pos.x, p.pos.z) + 450); // never inside a mountain
    p.q.setFromAxisAngle(UP, dir > 0 ? 0 : Math.PI);
    p.speed = p.stats.speed * .8;
    p.vel.copy(FWD).applyQuaternion(p.q).multiplyScalar(p.speed); p.gLoad = 1; p.aoa = 0; p.w = null; p.rates.p = p.rates.r = p.rates.y = 0;
    p.hp = p.stats.hp; p.alive = true; p.dying = 0; p.wreck = null; p.cmQ = null; p.dmgBy.clear();
    this.rearm(p); p.flares = p.stats.cmCount; p.gTarget = null; p.gLockT = 0; p.gLocked = false; p.padT = 0; p.boost = 1; p.cloakT = 0;
    p.landed = false; p.gearCmd = false; p.gearT = 0; p.svcT = 0; p.svcDone = false; p.gPitch = 0; p.hover = false; p.nozT = 0; p.hv = null; p.vtolDown = false;
    p.invuln = initial ? 0 : 3; p.target = null; p.lockT = 0; p.locked = false; p.launchQ = [];
    p.mesh.visible = true;
    p.ai.mode = 'patrol';
    this.mode?.spawnAt?.(p, initial); // modes may place spawns (the escort starts ahead of its bomber)
  }

  // New round (Kill and shoot): everyone back at their start positions, weapons cleared.
  resetRound() {
    for (const m of this.missiles) m.life = 0;
    this.missiles = []; this.bullets = []; this.flares = [];
    for (const p of this.planes) { this.respawn(p, true); p.outT = 0; }
    this.specTarget = null; this._camInit = false;
  }
  // Who the camera follows while the player is out with no respawn: a living teammate (cycled with the
  // next-target key), else the nearest living aircraft.
  spectate(next = false) {
    const P = this.player;
    if (P.alive || P.dying > 0 || this.mode.respawns(P)) { this.specTarget = null; return null; }
    const list = this.planes.filter(e => e.alive && e.team === P.team);
    const pool = list.length ? list : this.planes.filter(e => e.alive);
    if (!pool.length) return this.specTarget = null;
    let s = this.specTarget;
    if (!s || !s.alive || next) { const i = pool.indexOf(s); s = pool[(i + 1) % pool.length]; this._camInit = false; }
    return this.specTarget = s;
  }

  // ---------- input ----------
  bind() {
    const TAPS = {
      missile: () => this.fireOrdnance(this.player), flares: () => this.dropFlares(this.player),
      target: () => this.cycleTarget(), camera: () => { this.camMode = (this.camMode + 1) % 2; },
      recenter: () => { this._recenter = .45; if (this._lookLock) this.toast('Mouse flies the jet again', 'sub'); this._lookLock = false; this.lookOffY = 0; this.lookOffP = 0; }, wswitch: () => this.cycleWeapon(), tracer: () => this.cycleTracers(), radar: () => this.toggleRadar(), map: () => this.toggleMap(), gear: () => this.toggleGear(), hover: () => this.toggleHover(),
      ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map(n => ['w' + n, () => this.selectWeapon(this.player, n - 1)])),
    };
    const bound = new Set(Object.values(this.binds).flat().filter(Boolean));
    // run the tap actions bound to this code (keys, mouse buttons or the wheel)
    const tap = code => {
      if (this.state === 'over' || this.paused) return;
      for (const [id, , , kind] of ACTIONS) if (kind === 'tap' && TAPS[id] && this.binds[id].includes(code)) TAPS[id]();
    };
    this._kd = e => {
      if (e.target?.tagName === 'INPUT') return;
      this.keys[e.code] = true;
      if (bound.has(e.code) || e.code === 'Space') e.preventDefault();
      if (!e.repeat) tap(e.code);
    };
    this._ku = e => { this.keys[e.code] = false; };
    this._bl = () => { for (const c in this.keys) this.keys[c] = false; }; // no stuck keys or buttons after alt-tab
    this._mm = e => {
      if (this.aim) {
        const k = .0023 * this.sens, lim = this.mouse.locked ? 400 : 60;
        const dx = clamp(e.movementX, -lim, lim) * k, dy = clamp(e.movementY, -lim, lim) * k * (this.setup.invert ? -1 : 1);
        if (this.held('freelook') || this._lookLock) { this.lookOffY -= dx; this.lookOffP = clamp(this.lookOffP + dy, -1.4, 1.4); }
        else if (this.aimYaw != null) { this._mdA = (this._mdA || 0) - dx * (Math.cos(this.aimPitch) < 0 ? -1 : 1); this.aimYaw -= dx * (Math.cos(this.aimPitch) < 0 ? -1 : 1); this.aimPitch = wrapPI(this.aimPitch + dy); } // (no pitch stop: the view follows you over the top of a loop)
        if (this.aimYaw != null && !this.held('freelook') && !this._lookLock) { this.clampAim(); this._lvlT = 0; } // the mouse takes over at once
        return;
      }
      if ((this.mouseLook !== this.held('freelook')) && this.camMode === 0) {
        // mouse look (default; F swaps): the mouse swings the camera round the jet and the jet keeps flying as it was
        const k = .0032 * this.sens, lim = this.mouse.locked ? 400 : 60; // unlocked cursors can jump on entry
        this.camYaw = (this.camYaw || 0) - clamp(e.movementX, -lim, lim) * k;
        this.camPitch = clamp((this.camPitch || 0) + clamp(e.movementY, -lim, lim) * k, -1.45, 1.45);
        return;
      }
      if (this.mouse.locked) {
        const k = .004 * this.sens;
        this.mouse.x = clamp(this.mouse.x + e.movementX * k, -1, 1); this.mouse.y = clamp(this.mouse.y + e.movementY * k, -1, 1);
      } else if (!this.setup.touch) {
        // No pointer lock (some embedded pages block it): the cursor's offset from the screen centre is the stick.
        const q = pt(e);
        this.mouse.cx = (q.x - view.w / 2) / (view.h * .32); this.mouse.cy = (q.y - view.h / 2) / (view.h * .32);
        this.mouse.over = e.target === this.renderer.domElement;
      }
    };
    this._ml = () => { this.mouse.over = false; };
    this._md = e => {
      if (this.setup.touch || this.peek) return; // hangar peek: the mouse orbits the hangar camera
      const onGame = e.target === this.renderer.domElement;
      if (e.button >= 1 || onGame) e.preventDefault(); // middle/side buttons: no autoscroll or browser Back
      if (onGame) { this.renderer.domElement.focus?.({ preventScroll: true }); window.focus?.(); }
      if (this.state === 'over') return;
      if (!this.mouse.locked && onGame && !this._noLock) {
        const r = this.renderer.domElement.requestPointerLock?.();
        r?.catch?.(() => { this._noLock = true; });
      }
      const code = mouseCode(e);
      if (!onGame && e.button === 0) return; // clicks on menus and buttons are not gunfire
      this.keys[code] = true; tap(code);
    };
    this._mu = e => { this.keys[mouseCode(e)] = false; if (e.button >= 3) e.preventDefault(); };
    this._wh = e => {
      if (this.setup.touch || this.state === 'over') return;
      const code = e.deltaY < 0 ? 'WheelUp' : 'WheelDown';
      if (bound.has(code)) e.preventDefault();
      const now = performance.now();
      if (now - (this._whT || 0) > 120) { this._whT = now; tap(code); } // one notch = one tap
    };
    this._pl = () => { this.mouse.locked = document.pointerLockElement === this.renderer.domElement; this.mouse.x = this.mouse.y = 0; };
    this._ple = () => { this._noLock = true; };
    this._cm = e => e.preventDefault();
    this.renderer.domElement.tabIndex = -1;
    addEventListener('keydown', this._kd); addEventListener('keyup', this._ku); addEventListener('blur', this._bl);
    addEventListener('mousemove', this._mm); addEventListener('mousedown', this._md); addEventListener('mouseup', this._mu);
    addEventListener('wheel', this._wh, { passive: false }); document.addEventListener('mouseleave', this._ml);
    document.addEventListener('pointerlockchange', this._pl); document.addEventListener('pointerlockerror', this._ple);
    addEventListener('contextmenu', this._cm);
    window.focus?.();
  }

  held(id) { const b = this.binds[id]; return !!(b && (this.keys[b[0]] || this.keys[b[1]])); }

  dispose() {
    hush();
    this.netDispose?.();
    removeEventListener('keydown', this._kd); removeEventListener('keyup', this._ku); removeEventListener('blur', this._bl);
    removeEventListener('mousemove', this._mm); removeEventListener('mousedown', this._md); removeEventListener('mouseup', this._mu);
    removeEventListener('wheel', this._wh); document.removeEventListener('mouseleave', this._ml);
    document.removeEventListener('pointerlockchange', this._pl); document.removeEventListener('pointerlockerror', this._ple);
    removeEventListener('contextmenu', this._cm);
    if (document.pointerLockElement) document.exitPointerLock();
    engineSound(false); gunUpdate(null, false, 0);
    this.mode.dispose();
    this.scene.traverse(o => { if (o.geometry && !o.userData.shared) o.geometry.dispose?.(); });
  }

  // Point the mouse-aim direction along the jet's nose, choosing the yaw/pitch pair (there are two for every
  // direction: (y, p) and (y + π, π - p)) nearest the current one, so the view never jumps 180° over the top.
  aimFromNose(p) { this.aimFromDir(tv3.copy(FWD).applyQuaternion(p.q)); }

  // The mouse moves a marker in front of the jet, not the camera: each mouse movement keeps it within AIM_LEAD of
  // the nose, so pushing the mouse further just holds the turn and stopping lets the nose catch up.
  // (Only on mouse movement: clamping every frame dragged the point along behind a jet that couldn't reach it.)
  clampAim() {
    this._mouseT = performance.now(); // (the mouse moved: it takes over from a key hold at once)
    const p = this.player; if (!p?.alive) return;
    const cp = Math.cos(this.aimPitch), dir = tvA.set(Math.sin(this.aimYaw) * cp, -Math.sin(this.aimPitch), Math.cos(this.aimYaw) * cp);
    const nose = tvB.copy(FWD).applyQuaternion(p.q), a = nose.angleTo(dir);
    if (a <= AIM_LEAD || a >= 3.1) return;
    // away from the vertical, hold the marker's sideways and up/down offsets from the nose separately, so a hard
    // turn doesn't drag the marker up with a nose that's riding high (that turned turns into climbing spirals)
    if (Math.abs(nose.y) < .8) {
      let ny = Math.atan2(nose.x, nose.z), np = -Math.asin(clamp(nose.y, -1, 1));
      const y2 = wrapPI(ny + Math.PI), p2 = wrapPI(Math.PI - np); // (the nose's yaw/pitch pair nearest the marker's)
      if (Math.abs(wrapPI(y2 - this.aimYaw)) + Math.abs(wrapPI(p2 - this.aimPitch)) < Math.abs(wrapPI(ny - this.aimYaw)) + Math.abs(wrapPI(np - this.aimPitch))) { ny = y2; np = p2; }
      const cy = Math.max(.2, Math.abs(Math.cos(np))), dyw = wrapPI(this.aimYaw - ny), dp = wrapPI(this.aimPitch - np);
      this.aimYaw = wrapPI(ny + clamp(dyw, -AIM_LEAD / cy, AIM_LEAD / cy));
      this.aimPitch = wrapPI(np + clamp(dp, -1.6 * AIM_LEAD, 1.6 * AIM_LEAD));
      return;
    }
    const t = AIM_LEAD / a, sa = Math.sin(a);
    nose.multiplyScalar(Math.sin((1 - t) * a) / sa).addScaledVector(dir, Math.sin(t * a) / sa).normalize();
    this.aimFromDir(nose);
  }

  // Set the aim yaw/pitch from a world direction (unit vector), keeping to the nearest of its two yaw/pitch pairs.
  aimFromDir(n) {
    const y1 = Math.atan2(n.x, n.z), p1 = -Math.asin(clamp(n.y, -1, 1));
    const y2 = wrapPI(y1 + Math.PI), p2 = wrapPI(Math.PI - p1);
    const d = (y, q) => Math.abs(wrapPI(y - (this.aimYaw ?? y1))) + Math.abs(wrapPI(q - (this.aimPitch ?? p1)));
    if (Math.abs(n.y) > .999) { // straight up or down: the yaw means nothing, so keep it and stay on this side of the loop
      const q = Math.cos(this.aimPitch ?? 0) < 0 ? wrapPI(Math.PI - p1) : p1; this.aimYaw ??= y1; this.aimPitch = q; return;
    }
    if (d(y1, p1) <= d(y2, p2)) { this.aimYaw = y1; this.aimPitch = p1; } else { this.aimYaw = y2; this.aimPitch = p2; }
  }

  playerControls(dt) {
    const p = this.player, k = this.keys, c = p.ctl;
    const inv = this.setup.invert ? -1 : 1;
    const h = id => this.held(id) ? 1 : 0;
    let pitch = (h('pull') - h('push')) * inv;
    let roll = h('rollR') - h('rollL');
    // rudder on , and . (Q/E/Z/X are free look, handled in updateCamera)
    let yaw = h('yawR') - h('yawL');
    if (this.aim && this.aimYaw != null) {
      // instructor: steer toward the aim point; keys override their own axis
      const cp = Math.cos(this.aimPitch), dir = tv3.set(Math.sin(this.aimYaw) * cp, -Math.sin(this.aimPitch), Math.cos(this.aimYaw) * cp);
      if (this.setup.gAssist && this.assist !== 'off') { // optional (Settings): won't fly you into the ground
        const ground = this.world.obstacle(p.pos.x, p.pos.z);
        if (p.pos.y + p.vel.y * 3 < ground + 220 && dir.y < .2) { dir.y = .3; dir.normalize(); }
      }
      // the mouse flies the jet to the aim point; a held key overrides only its own axis while held.
      // The aim point (and so the camera) never moves because of a key: release and the jet heads back to it.
      if (this.inHover(p)) { // hovering: the mouse sets the heading, W/S and A/D tilt the jet to move
        const f = tv3.set(0, 0, 1).applyQuaternion(p.q), err = wrapPI(this.aimYaw - Math.atan2(f.x, f.z));
        c.p = pitch; c.r = roll; c.y = yaw || clamp(-err * 2, -1, 1);
        c.boost = this.held('boost') || !!k.ShiftRight; c.brake = this.held('brake'); c.fire = this.held('fire');
        return;
      }
      // while any flight key is held the instructor lets go of every axis: each key moves only its own axis
      // (S only raises the nose, A/D only roll, Q/E only yaw) and keys combine only when pressed together.
      // Untouched axes sit neutral (the stick centre holds the flight path). Release and it flies back to the aim point.
      // A key turn carries the aim point along with the nose, so on release the jet carries on where it points and
      // rolls its wings level, instead of swinging back to the old aim point (that snap-back was the jank).
      { // how fast the aim point is moving (rad/s, held briefly): the instructor only levels the wings when it's still
        const mv = this._pay == null ? 0 : (Math.abs(wrapPI(this.aimYaw - this._pay)) + Math.abs(wrapPI(this.aimPitch - this._pap))) / Math.max(dt, 1e-3);
        p._aimMv = Math.max(mv, (p._aimMv || 0) * Math.exp(-5 * dt));
      }
      if (pitch || roll || yaw) {
        // keys and mouse together: while a key is held the aim point rides along with the jet (it keeps its place
        // relative to the nose, so it never pulls you back), and the mouse still moves it on top of that
        if (this._keyHeld && this._pq) { dir.applyQuaternion(tq.copy(p.q).multiply(tq2.copy(this._pq).invert())).normalize(); this.aimFromDir(tvB.copy(dir)); }
        else if (!this._keyHeld) this.aimFromNose(p);
        c.p = pitch; c.r = roll; c.y = yaw; this._keyHeld = true; p._rudKey = !!yaw;
      }
      else {
        p._rudKey = false;
        if (this._keyHeld) {
          // just let go of the keys: the jet carries on toward the aim point, which rode along with it
          this._keyHeld = false; this._holdT = 2.5; this._mouseT = -1;
          // if the mouse didn't move the marker away from the nose meanwhile, aim along the flight path: the nose
          // may be yawed off it (rudder) and chasing that made the jet bank hard right after you let go
          if (p.speed > 40 && tvA.copy(FWD).applyQuaternion(p.q).angleTo(dir) < .1) { this.aimFromDir(tvB.copy(p.vel).normalize()); const cq = Math.cos(this.aimPitch); dir.set(Math.sin(this.aimYaw) * cq, -Math.sin(this.aimPitch), Math.cos(this.aimYaw) * cq); }
          if (Math.abs(this.aimPitch) > Math.PI / 2) { this.aimYaw = wrapPI(this.aimYaw + Math.PI); this.aimPitch = wrapPI(Math.PI - this.aimPitch); }
          // (no forced roll-out or pitch limit any more: it fought the player, e.g. rolling a deliberate inverted
          // dive back upright; the instructor only levels the wings once the mouse has been still for a moment)
        }
        if (this._holdT > 0 && this._mouseT < 0) {
          // just let go of a key: the stick centres and the jet holds the attitude and bank you gave it (the
          // flight controls keep the flight path) instead of the autopilot undoing your input; the aim point rides
          // along with the nose until you move the mouse, or 2.5 s pass
          this._holdT -= dt; this.aimFromNose(p); c.p = 0; c.r = 0; c.y = 0;
        } else { this._holdT = 0; this.aimSteer(p, dir); }
        if (this._lvlT > 0) {
          this._lvlT -= dt;
          const u = tvB.set(0, 1, 0).applyQuaternion(tq2.copy(p.q).invert());
          const toLevel = wrapPI(Math.atan2(u.y, u.x) - Math.PI / 2), noseY = Math.abs(tvA.copy(FWD).applyQuaternion(p.q).y);
          if (Math.abs(toLevel) < .05) this._lvlT = 0;
          else if (noseY < .8) c.r = clamp(toLevel * 4, -1, 1); // (near vertical there's no horizon: the pull-out comes first)
        }
      }
      // turn hold: once you've swung the marker into a turn, it keeps sliding round with the jet's own turn, so a
      // banked turn carries on with the mouse still (setting: full, light = eases out, off = War Thunder style).
      // A flick of the mouse back against the turn (or rolling out / a key) ends it.
      // TH = 0: off, the jet turns to the marker and stops there (1 = full: a 20 deg swipe turned the jet 140 deg)
      const TH = 0, mdA = this._mdA || 0; this._mdA = 0;
      if (TH && p.speed > 40 && Math.abs(p.vel.y) < p.speed * .8) {
        const vy = Math.atan2(p.vel.x, p.vel.z), dY = this._thVy == null ? 0 : wrapPI(vy - this._thVy);
        const bank = Math.abs(Math.atan2(tvA.set(1, 0, 0).applyQuaternion(p.q).y, tvB.set(0, 1, 0).applyQuaternion(p.q).y));
        if (Math.abs(mdA) > 1e-4) { if (Math.sign(mdA) === Math.sign(dY) && Math.abs(dY) > dt * .05) this._thArm = Math.sign(dY); else if (Math.sign(mdA) !== Math.sign(dY)) this._thArm = 0; }
        this._mStill = Math.abs(mdA) > 1e-4 ? 0 : (this._mStill || 0) + dt; // (while the mouse is moving you aim directly: tracking a target doesn't run away)
        const inBank = bank >= .35 && bank <= 2.8; // (a swipe arms the hold even before the bank has built up: slow jets caught the marker before it armed and the turn died)
        if (this._keyHeld || (!inBank && this._mStill > .6)) this._thArm = 0;
        // the lead the swipe left (marker ahead of the flight path) when the hand stopped is kept for the rest of the
        // turn: without it the jet closed the gap, the marker fell inside the roll-out zone and a short swipe's turn
        // died in about a second (real mouse input; the scripted tests swiped further and missed it). Tiny nudges
        // (under ~6 deg) are aiming, not turning, and are left alone.
        if (this._mStill > .2 && !(this._mStillP > .2)) { const o = Math.abs(wrapPI(this.aimYaw - vy)); this._thLead = o > .1 ? Math.min(Math.max(o, .18), .45) : 0; }
        this._mStillP = this._mStill;
        p._thHold = !!(this._thArm && inBank && (this._thLead || this._mStill <= .2)); // (a turn in hand: the instructor doesn't level the wings)
        if (this._thArm && inBank && this._mStill > .2 && Math.sign(dY) === this._thArm) {
          this.aimYaw = wrapPI(this.aimYaw + dY * TH);
          const o = wrapPI(this.aimYaw - vy);
          if (this._thLead && Math.sign(o) !== -this._thArm && Math.abs(o) < this._thLead) this.aimYaw = wrapPI(vy + this._thArm * (Math.abs(o) + (this._thLead - Math.abs(o)) * Math.min(1, dt * 4)));
        }
        this._thVy = vy;
      } else { this._thArm = 0; this._thVy = null; p._thHold = false; }
      this._pay = this.aimYaw; this._pap = this.aimPitch; (this._pq ||= new THREE.Quaternion()).copy(p.q);
      c.p = clamp(c.p, -1, 1); c.r = clamp(c.r, -1, 1); c.y = clamp(c.y, -1, 1);
      c.boost = this.held('boost') || !!k.ShiftRight; c.brake = this.held('brake'); c.fire = this.held('fire');
      return;
    }
    if (this.mouse.locked && this.mouseLook === this.held('freelook')) {
      pitch += -this.mouse.y * 1.4 * inv; roll += this.mouse.x * 1.3;
      // virtual stick recenters
      this.mouse.x *= Math.pow(.04, dt); this.mouse.y *= Math.pow(.04, dt);
    } else if (this.mouse.over && !this.setup.touch && this.mouseLook === this.held('freelook')) {
      // cursor stick: small dead zone round the centre, full deflection about a third of the screen out
      const dz = v => Math.sign(v) * Math.max(0, Math.min(1, (Math.abs(v) - .06) / .94));
      pitch += -dz(this.mouse.cy) * 1.2 * inv; roll += dz(this.mouse.cx) * 1.2;
    }
    c.p = clamp(pitch, -1, 1); c.r = clamp(roll, -1, 1); c.y = clamp(yaw, -1, 1);
    c.boost = this.held('boost') || !!k.ShiftRight; c.brake = this.held('brake');
    c.fire = this.held('fire');
    const T = this.setup.touch;
    if (T) {
      c.p = clamp(c.p + T.y * 1.2 * inv, -1, 1); c.r = clamp(c.r + T.x * 1.1, -1, 1); c.y = clamp(c.y + T.yaw, -1, 1);
      c.fire = c.fire || T.fire; c.boost = c.boost || T.boost; c.brake = c.brake || T.brake;
    }
  }

  // ---------- flight ----------
  // Point-mass flight model with a fly-by-wire style attitude loop (constants in data.js flightModel):
  //   thrust along the nose, lift ⟂ velocity from angle of attack, parasitic + induced drag, gravity, side force.
  // Stick pitch commands a load factor (centre = hold the flight path, full = G limit or CLmax, whichever is
  // lower); the nose leads the velocity by the AoA that needs. Roll authority scales with dynamic pressure.
  // p.vel is the truth; p.speed = |vel|. p.w = body rates (rad/s); p.rates.p keeps the legacy meaning
  // "pull intensity × stats.turn" for fx/decoy code; p.gLoad = load factor (G), p.aoa = alpha (rad).
  fly(p, dt) {
    if (p.stats.fm.vtol) this.nozzleStep(p, dt);
    if (p.landed) { this.groundRoll(p, dt); if (p.landed || !p.alive) { this.flyEnd(p, dt); return; } }
    if (this.inHover(p)) { this.hoverFly(p, dt); return; }
    p.hv = null;
    const s = p.stats, c = p.ctl, F = s.fm, g = F.g;
    if (c.boost && p.boost > 0) p.boost = Math.max(0, p.boost - dt / s.boostTime); else if (!c.boost) p.boost = Math.min(1, p.boost + dt / 14);
    const boosting = c.boost && p.boost > 0;
    p.boosting = boosting;
    const w = p.w || (p.w = { p: 0, r: 0, y: 0, qa: 0, qb: 0 });
    const fwd = fF.copy(FWD).applyQuaternion(p.q), up = fU.copy(UP).applyQuaternion(p.q), lw = fL.copy(LEFT).applyQuaternion(p.q);
    if (!Number.isFinite(p.vel.x + p.vel.y + p.vel.z)) p.vel.copy(fwd).multiplyScalar(s.speed * .5);
    const v = p.vel.length();
    const vh = v > 1e-3 ? fV.copy(p.vel).divideScalar(v) : fV.set(0, -1, 0); // hanging at zero speed: about to fall
    const vx = vh.dot(lw), vy = vh.dot(up), vz = vh.dot(fwd);
    const alpha = Math.atan2(-vy, vz), beta = Math.atan2(vx, Math.hypot(vz, vy));
    const rho = Math.exp(-(p.pos.y - F.href) / F.H);
    const qd = rho * v * v * F.Lk;                       // lift accel per unit CL (m/s²)
    const qn = qd * F.CLmax / (g * F.gmax);              // 1 at corner speed
    // lift / side directions: body up / left made perpendicular to the velocity
    const ld = fLd.copy(up).addScaledVector(vh, -vh.dot(up)); if (ld.lengthSq() < 1e-6) ld.copy(up); ld.normalize();
    const sd = fSd.copy(lw).addScaledVector(vh, -vh.dot(lw)); if (sd.lengthSq() < 1e-6) sd.copy(lw); sd.normalize();
    // --- pitch: stick → load-factor command → AoA command ---
    const cg2 = 1 - vh.y * vh.y, ly = ld.y;
    const wl = clamp((ly - .2) / .3, 0, 1);              // banked < ~65°: neutral stick roughly holds altitude
    // neutral stick: with assistance the flight control system holds the flight path in a bank; with it off the
    // jet is trimmed for 1 G along its lift vector, so a banked jet sinks unless you pull
    const raw = p.isPlayer && this.assist === 'off';
    const n0 = raw ? 1 : clamp(ly + wl * (Math.min(cg2 / Math.max(ly, .2), Math.max(ly, 1.3)) - ly), F.gmin * .5, 1.5);
    let nCmd = c.p >= 0 ? n0 + c.p * (F.gmax - n0) : n0 - c.p * (F.gmin - n0);
    // G onset: the pull builds up over about a second (G_ONSET) instead of slamming to the limit on the first
    // touch of the mouse or key, so a light or short input gives a light turn; letting go is immediate
    { const up0 = Math.max(n0, 1), nc = p._nC ?? up0; p._nC = nCmd > nc ? Math.min(nCmd, nc + (F.gmax - 1) * F.resp / (p.isPlayer ? PLAYER_G_ONSET : G_ONSET) * dt) : nCmd; nCmd = p._nC; } // (each jet's own onset: fly-by-wire quicker, heavies slower)
    const aLim = F.alphaS * (raw ? 1.2 : .97); // no AoA limiter with assistance off: you can stall it
    const thr = F.T0 * F.shape(v) * Math.pow(rho, .7) * (boosting ? F.ab * (F.abRam ? F.abRam(v / machA(p.pos.y)) : 1) : 1) * (c.brake ? .3 : 1) * (p.gearCmd && !boosting && !p.landed ? .15 : 1); // (gear down: approach power, so you can slow down for landing; BOOST for a go-around)
    // Pugachev's cobra: on cobra-capable jets (F.cobra: thrust vectoring or a famously high-AoA airframe) with the
    // gear up, airbrake/throttle back (B) plus full aft stick (S or a hard mouse pull) below ~0.75x corner speed (~480 km/h
    // at 3,000 m) the flight controls stop holding AoA and let the nose pitch past the vertical; it stays in while S is
    // held (B can be let go); release S and the nose falls back to the airflow. Plain S turns are unchanged.
    const cobra = p.cobra = p.isPlayer && !!F.cobra && !p.gearCmd && c.p > .9 && qn < COBRA_QN && (p.cobra || c.brake);
    const aCmd = cobra ? COBRA_AOA : clamp((nCmd * g - thr * Math.sin(alpha)) / Math.max(qd * F.CLa, 1e-3), -aLim * .6, aLim);
    // AoA slew authority (rad/s): mushy when slow, but past the stall the nose always falls through to the airflow
    // (thrust vectoring keeps the nose obedient when slow; fly-by-wire / heavy types differ in onset: F.resp)
    const auth0 = clamp((F.tvc ? .9 : .4) + 1.3 * qn, F.tvc ? .9 : .4, 1.6);
    const auth = cobra ? Math.max(1.5, auth0) : Math.abs(alpha) > F.alphaS * 1.15 ? Math.max(1.1, auth0) : auth0;
    w.qa += (clamp(PITCH_GAIN * (aCmd - alpha - PITCH_LEAD * w.qa / (10 * F.resp)), -auth, auth) - w.qa) * Math.min(1, dt * 10 * F.resp);
    // --- yaw: rudder → small sideslip, otherwise auto-coordinated (beta → 0) ---
    const bCmd = c.y * (p.isPlayer && p._rudKey ? .17 * clamp(F.resp, .6, 1.1) : .07) * clamp(qn * 2, .3, 1); // (Q/E: full rudder, a real yaw kick)
    w.qb += (clamp((raw ? 2 : 4) * (bCmd - beta), -auth * .5, auth * .5) - w.qb) * Math.min(1, dt * 8);
    // --- roll: authority from dynamic pressure, a little lazier past top speed ---
    const qr = rho * v * v / (F.vRoll * F.vRoll);
    const rLo = F.tvc ? .35 : .12, rAuth = F.rollMax * clamp(rLo + (1 - rLo) * qr, rLo, 1) * (1 - .3 * clamp((v / s.speed - 1) / .3, 0, 1));
    w.r += (c.r * rAuth - w.r) * Math.min(1, dt * (Math.abs(c.r) < .05 ? ROLL_STOP : p.isPlayer ? PLAYER_ROLL_RESP : 6) * F.resp); // (stick centred: the roll stops crisply, no coasting 40 deg past)
    // --- aerodynamic coefficients from the actual AoA ---
    const aa = Math.abs(alpha);
    let cl = aa <= F.alphaS ? F.CLa * alpha : Math.sign(alpha) * F.CLmax * Math.max(.3, 1 - (aa - F.alphaS) * 1.4);
    if (aa > Math.PI / 2) cl = 0;
    const sw = F.swing ? clamp((v / s.speed - .55) / .3, 0, 1) : .5; // variable sweep: spread when slow, swept when fast
    if (F.swing) cl *= lerp(1.08, .93, sw);
    const sa = Math.sin(Math.min(aa, Math.PI / 2)), sS = Math.sin(F.alphaS);
    const cd = F.CD0 * (F.wave ? waveDrag(v / machA(p.pos.y)) : 1) * (F.swing ? lerp(1.06, .86, sw) : 1) * (c.brake ? 4.5 : 1) + this.gearDrag(p) + F.Ki * cl * cl + .5 * beta * beta + (.9 + 1.4 * clamp((aa - 1.3 * F.alphaS) / .5, 0, 1)) * Math.max(0, sa * sa - sS * sS); // (deep post-stall, a cobra: the jet is a flat plate, a big air brake)
    // --- forces (accelerations) ---
    const a = fA.set(0, -g, 0).addScaledVector(fwd, thr).addScaledVector(ld, qd * cl).addScaledVector(sd, -qd * 1.6 * beta).addScaledVector(vh, -qd * cd);
    if (F.vtol && p.nozT) a.addScaledVector(up, g * p.nozT * .8).addScaledVector(fwd, -thr * p.nozT * .7); // VTOL in transition: nozzles part-way down
    const nz = (a.dot(up) + g * up.y) / g;               // accelerometer G (gravity removed)
    p.gLoad = (p.gLoad ?? 1) + (nz - (p.gLoad ?? 1)) * Math.min(1, dt * 8);
    p.aoa = alpha; p.beta = beta;
    { const S = p.sc; if (p.alive) { S.time += dt; if (p.gLoad > S.maxG) S.maxG = p.gLoad; if (v > S.topSpd) S.topSpd = v; } }
    p.stalled = qd * F.CLmax < g * .95 && v < s.speed * .5;
    // the flight path turns at ω = v̂ × a⊥ / v; the nose follows it (weaker when slow) plus the AoA/sideslip loops
    const om = fW.crossVectors(vh, a).divideScalar(Math.max(v, 25));
    const follow = clamp(qn * 3, 0, 1);
    w.p = clamp(-om.dot(lw), -2, 2) * follow + w.qa;
    // roll about the flight path, not the nose (as a fly-by-wire does): at AoA a pure body roll swings the AoA into
    // sideslip, which skewed the nose and rocked the wings on every roll-in until the yaw loop caught up
    w.y = clamp(-om.dot(up), -2, 2) * follow + w.qb + ROLL_COORD * w.r * Math.sin(clamp(alpha, -.6, .6));
    tq.setFromAxisAngle(LEFT, -w.p * dt); p.q.multiply(tq);
    tq.setFromAxisAngle(UP, -w.y * dt); p.q.multiply(tq);
    tq.setFromAxisAngle(FWD, w.r * dt); p.q.multiply(tq);
    if (this.arcadeK && c.p) {
      // Arcade handling: an extra pitch rate straight from the stick that turns the nose and the flight path
      // together (about +45°/s at full stick with full assistance, +30°/s reduced, above corner-ish speed, fading out toward the stall), paid for in drag.
      const ap = this.arcadeK * ARCADE_G * clamp(F.resp, .8, 1.25) * F.gmax * g / Math.max(v, 60) * Math.min(c.p, clamp(((p._nC ?? 1) - 1) / (F.gmax - 1), 0, 1)) * clamp(qn * 1.6, 0, 1) * dt; // (builds with the G onset)
      const wq = tq2.copy(p.q).multiply(tq.setFromAxisAngle(LEFT, -ap)).multiply(fQ.copy(p.q).invert());
      p.vel.applyQuaternion(wq);
      tq.setFromAxisAngle(LEFT, -ap); p.q.multiply(tq);
      p.vel.multiplyScalar(1 - ARCADE_DRAG * Math.abs(c.p) * clamp(qn, 0, 1.5) * dt);
    }
    if (p._fy || p._fp) { // fine pointing (aimControl): turn the nose and the flight path together
      const k = clamp(qn * 2, 0, 1) * dt, wq = tq2.copy(p.q).multiply(tq.setFromAxisAngle(UP, p._fy * k)).multiply(fQ.setFromAxisAngle(LEFT, -p._fp * k)).multiply(fQ2.copy(p.q).invert());
      p.vel.applyQuaternion(wq); p.q.premultiply(wq); p._fy = p._fp = 0;
    }
    p.q.normalize();
    p.vel.addScaledVector(a, dt);
    p.speed = p.vel.length();
    const pull = nz >= 1 ? clamp((nz - 1) / (F.gmax - 1), 0, 1) : clamp((1 - nz) / (1 - F.gmin), 0, 1);
    p.rates.p = Math.sign(nz - 1) * pull * s.turn; p.rates.r = w.r; p.rates.y = w.y;
    p.pos.addScaledVector(p.vel, dt);
    if (p.pos.y > 7000) { p.pos.y = 7000; if (p.vel.y > 0) p.vel.y = 0; }
    // terrain / sea
    const ground = this.world.height(p.pos.x, p.pos.z);
    if (p.alive && p.gearT > .98 && this.stripUnder(p)) { // wheels down over a runway: touch down or crash
      if (p.pos.y < ground + p.gearH && !this.touchdown(p, ground)) this.kill(p, null, true);
    } else if (p.alive && (p.pos.y < ground + 4 || this.world.collide(p.pos))) { this.kill(p, null, true); }
    // soft map boundary
    if (Math.abs(p.pos.x) > 14000 || Math.abs(p.pos.z) > 14000 || this.mode.outside(p)) p.outside = true; else p.outside = false;
    this.flyEnd(p, dt);
  }
  flyEnd(p, dt) {
    p.mesh.position.copy(p.pos); p.mesh.quaternion.copy(p.q);
    // prop / flames
    for (const pr of p.info.props) {
      pr.rotation.z += dt * (40 + p.speed * .2);
      const d = pr.children.find(c => c.userData.disc);
      if (d) d.material.opacity = .55;
    }
    if (p.flame) this.fx.updateFlame(p, dt, this.time);
  }

  // ---------- AI ----------
  // Mouse-aim instructor (War Thunder style). Unlike the bot steer() it is a smooth rate controller: the roll
  // and flight-path rates it asks for are proportional to the error and sized to the jet's own roll authority
  // and G, so the nose settles on the aim point instead of snapping past it. Small corrections fly with pitch
  // and rudder from near wings-level (it pushes for a point just below the nose rather than rolling inverted);
  // big ones bank into the turn and pull.
  aimSteer(p, dir) {
    const c = p.ctl, F = p.stats.fm, qi = tq2.copy(p.q).invert();
    const d = tvA.copy(dir).applyQuaternion(qi).normalize();
    const u = tvB.set(0, 1, 0).applyQuaternion(qi);
    const off = Math.acos(clamp(d.z, -1, 1));
    const toTgt = wrapPI(Math.atan2(d.y, d.x) - Math.PI / 2);
    const toLevel = wrapPI(Math.atan2(u.y, u.x) - Math.PI / 2);
    // a point a little below the nose is reached by pushing (bank so it sits under the canopy floor), not by
    // rolling inverted; anything further off is reached by banking toward it and pulling
    // (with hysteresis: flipping between "push" and "roll to it" every frame made an inverted jet fishtail)
    // ...but only when rolling to it would leave the jet inverted: in a hard bank (a turn reversal) the point
    // swinging through the nose to the other side is reached by rolling the other way, at once (pushing there held
    // the old bank for ~0.5 s: the jet seemed to "think" before reversing)
    const q = p.q, noseY = Math.abs(2 * (q.y * q.z - q.w * q.x)), vert = noseY > .87;
    const inv = vert || Math.abs(wrapPI(toTgt - toLevel)) > (p._push ? 1.7 : 1.9);
    // your own jet, right way up: never roll over onto a marker below you. Mostly below: wings level and push the nose
    // down; below and well to the side: bank toward it, at most ~86 deg, and pull. (psi: 0 = marker above, PI = below)
    const psi = wrapPI(toTgt - toLevel), upr = !!p.isPlayer && !vert && Math.abs(toLevel) < 1.75;
    const down = p._down = upr && Math.abs(psi) > (p._down ? 1.85 : 2.2);
    const push = p._push = !upr && off < .45 && Math.abs(toTgt) > (p._push ? 1.8 : 2.4) && inv;
    const toT = down ? toLevel : upr ? wrapPI(toLevel + clamp(psi, -1.5, 1.5)) : push ? wrapPI(toTgt + Math.PI) : toTgt;
    // bank only as much as the SIDEWAYS part of the error asks for: a point straight above or below the nose
    // is reached with pitch alone, a point off to the side tilts the wings in proportion (full bank past ~7 deg)
    // fine aim (gunnery): the rudder swings the nose up to ~4 deg sideways with the wings held where they are,
    // so small mouse movements never rock the wings; only the part of the error the rudder can't take banks
    // (the flight path's own error = the nose's plus the sideslip the rudder is holding: that part is banked away)
    const side = Math.max(0, off * Math.abs(Math.sin(wrapPI(toT - toLevel))) - AIM_RUDDER); // (sideslip no longer feeds back into bank: that loop made heavy jets wing-rock)
    // (inverted or near vertical, e.g. over the top of a loop, there is no horizon to level to: just pull to the point)
    // With no horizon the bank to the point is all there is, but its direction is noise when the point sits
    // on the nose (straight up, the slightest mouse tremor swung it round the clock and the jet rocked): it is
    // faded in from ~1 deg off and fully trusted past ~5 deg; pitch and rudder take the last few degrees.
    // "No horizon" means the NOSE is near vertical, not merely that the jet is banked steeply or upside down:
    // inverted in near-level flight there is a horizon, so the wings come back upright once the point is
    // reached (keying it off the lift vector left the jet flying on its back after a rolling dive onto a target).
    const noHz = vert && off <= .5, tw = clamp((off - .015) / .07, 0, 1);
    const t = off > .5 || vert ? 1 : clamp(side / .2, 0, 1), lat = t * t * (3 - 2 * t); // (a small nudge banks a little and the rudder does the rest; it used to bank ~50 deg for a 4 deg nudge and rock back)
    // while the mouse is moving, a point straight above or below the canopy is reached by holding the bank you
    // have (inverted stays inverted, a 30 deg bank stays 30 deg); the wings only come level once it's been still
    const idle = p._thHold ? 0 : clamp(1.5 - (p._aimMv || 0) / .1, 0, 1), base = toLevel * idle; // (smooth, so hand tremor doesn't flip it)
    let rollErr = noHz ? toT * tw : base + wrapPI(toT - base) * lat;
    // once the flight path is near the point (within ~8 deg), roll the wings level briskly instead of letting the
    // AoA and sideslip hold a lingering bank (it took 2-3 s to roll out after a turn)
    if (!vert && p.speed > 1) { const fe = tvB.copy(p.vel).normalize().angleTo(dir); const fr = p.isPlayer ? .07 : .14; if (fe < fr) rollErr += (toLevel - rollErr) * Math.min(1, 1.5 * (1 - fe / fr)) * (p._thHold ? 0 : clamp(1.5 - (p._aimMv || 0) / .1, 0, 1)); } // (not while the mouse is moving: a steady sweep banked late, in a jerk)
    // no over-banking in a level turn: with the point near the horizon the bank is held under ~75 deg, so the lift
    // never points below the horizon and the nose (and the camera behind it) doesn't drop into a dive mid-turn
    if (!vert && p.speed > 1) {
      // the bank that holds the flight path level at the current G is acos(1/G); lean further when the path is
      // above the point (to bring it down) and less when below; far off in pitch, no limit
      const vy = p.vel.y / p.speed, es = Math.asin(clamp(vy, -1, 1)) - Math.asin(clamp(dir.y, -1, 1)), ev = Math.abs(es);
      const nAv = clamp(F.Lk * Math.exp(-(p.pos.y - F.href) / F.H) * p.speed * p.speed * F.CLmax / F.g, 1.1, F.gmax), b0 = clamp(Math.acos(1 / nAv) + clamp(es * 2.5, -.4, .4), .6, 1.6); // (at the G the jet can make at this speed: more bank than that and a level turn climbs or sinks)
      const maxB = upr ? Math.min(b0, 1.5) : b0 + clamp((ev - .3) / .4, 0, 1) * (Math.PI - b0), bank = -toLevel;
      if (Math.abs(bank) < 1.75) { const nb = clamp(wrapPI(bank + rollErr), -maxB, maxB); rollErr = wrapPI(nb - bank); } // (already past ~100 deg, e.g. diving down inverted on purpose: leave it)
    }
    // roll: ask for a roll RATE of ~5 rad/s per rad of error, as a fraction of what the jet can do right now
    const v = p.speed, rho = Math.exp(-(p.pos.y - F.href) / F.H);
    const rAuth = F.rollMax * clamp(.12 + .88 * rho * v * v / (F.vRoll * F.vRoll), .12, 1);
    // (gain scaled to how quickly this airframe answers: a fixed high gain made the slow-responding heavies
    // overshoot and rock their wings, and the fast rollers fishtail)
    // (lead: aim at where the bank will be once the roll rate in hand has died out, ~0.1/resp s ahead, so the
    // gain could go up from 3.2 to 5 and the jet still reaches its bank sooner; without it the jet rolled past the wanted bank and rocked back, worst on the slow-responding heavies)
    const rLead = ROLL_LEAD * (p.w?.r || 0) / F.resp;
    c.r = clamp((rollErr - rLead) * ROLL_GAIN * Math.min(F.resp, 1.3) / Math.max(rAuth, .5), -1, 1);
    // pitch: flight-path rate ~2.4 rad/s per rad of error, turned into a load factor and then a stick fraction
    const pErr = off < 1.2 ? Math.atan2(d.y, Math.max(d.z, .05)) : off * clamp(Math.cos(toTgt) * 1.5 - .3, 0, 1);
    const dn = 2.1 * pErr * Math.max(v, 60) / F.g;
    c.p = clamp(dn >= 0 ? dn / (F.gmax - 1) : dn / (1 - F.gmin), -1, 1);
    // fine pointing: within ~7 deg of the marker the nose and flight path are eased straight onto it (as a
    // fly-by-wire with a pointing mode would), so a small mouse move lands where you put it instead of creeping
    // (further out it is capped and hands over to the pull as the G comes on: the jet starts to move the moment the
    // mouse does, not once it has banked, and a sustained turn is no tighter than before)
    if (p.isPlayer) { const near = clamp((.12 - off) / .06, 0, 1), cap = lerp(FINE_CAP * clamp(1 - ((p.gLoad ?? 1) - 1.5) / 2, 0, 1), 1, near), fz = x => clamp(x * 2.4, -cap, cap); p._fy = fz(Math.atan2(d.x, Math.max(d.z, .05))); p._fp = fz(Math.atan2(d.y, Math.max(d.z, .05))); }
    c.y = clamp(-Math.atan2(d.x, Math.max(d.z, .05)) * 5, -1, 1) * (off < .1 ? 1 : .15); // (small aim nudges: the rudder brings the nose over without a big bank) // (rudder only nudges: an aircraft turns by banking) // (12 made the nose twitch with every tremor)
    // energy discipline: below corner speed ease the pull; near the stall unload (same rules as the bots)
    const vs = Math.sqrt(F.g / (F.Lk * F.CLmax * rho)), e = v / (vs * Math.sqrt(F.gmax));
    // full: the instructor nurses the energy like a bot; reduced: it only eases the pull below corner speed and
    // unloads at the stall (without it a hard mouse turn bled the jet dry and mushed); off: nothing
    if (!p.isPlayer || this.assist === 'full') {
      if (e < 1 && c.p > 0) c.p = Math.min(c.p, clamp((e - .3) / .55, .12, 1));
      if (v < vs * 1.3) c.p = Math.min(c.p, p.vel.y > 0 ? -.15 : .1);
    } else if (this.assist === 'reduced') {
      // (it used to also cut the pull below corner speed, so the same mouse move gave a sharp turn one moment
      // and a lazy one the next: now the jet always pulls what it can, and only unloads right at the stall)
      if (v < vs * 1.1) c.p = Math.min(c.p, p.vel.y > 0 ? -.1 : .2);
    }
    return off;
  }

  steer(p, dir, aggr = 1) {
    const d = tv2.copy(dir).applyQuaternion(tq2.copy(p.q).invert());
    const ang = Math.atan2(d.y, d.x);
    const off = Math.acos(clamp(d.z / (d.length() || 1), -1, 1));
    let rollErr = wrapPI(ang - Math.PI / 2);
    // when nearly on target, level wings toward horizon-friendly bank instead of over-rolling
    if (off < .12) rollErr *= off / .12;
    p.ctl.r = clamp(rollErr * 2.2, -1, 1);
    const pitchTo = Math.atan2(d.y, Math.max(d.z, .05));
    p.ctl.p = clamp(pitchTo * 3 * aggr, -.4, 1) * (Math.abs(rollErr) < 1.2 || off > 1 ? 1 : .3);
    p.ctl.y = clamp(-d.x / (d.length() || 1) * 4, -1, 1);
    // energy discipline (flight model): below corner speed ease the pull so the turn doesn't bleed into a stall;
    // near the stall unload, light the burner and let the nose fall toward the horizon
    const F = p.stats.fm, rho = Math.exp(-(p.pos.y - F.href) / F.H);
    const vs = Math.sqrt(F.g / (F.Lk * F.CLmax * rho)), e = p.speed / (vs * Math.sqrt(F.gmax));
    if (e < 1 && p.ctl.p > 0) p.ctl.p = Math.min(p.ctl.p, clamp((e - .3) / .55, .12, 1) * (aggr > 2 ? 1.3 : 1));
    if (p.speed < vs * 1.3) {
      p.ctl.p = Math.min(p.ctl.p, p.vel.y > 0 ? -.15 : .1); p.ctl.boost = p.boost > .05; p.ctl.brake = false;
    }
    return off;
  }

  think(p) {
    const ai = p.ai;
    const sec = this.mode.home(p);
    // pick target: nearest enemy, weighted toward own sector / mode goal
    let best = null, bestScore = Infinity;
    for (const e of this.planes) {
      if (e.team === p.team || !e.alive) continue;
      const d = e.pos.distanceTo(p.pos);
      if (d > (e.vip ? 9000 : 5500) || (e.cloakT > 0 && d > 250)) continue;
      const inSec = e.pos.distanceTo(sec) < 3200 ? .6 : 1;
      const front = tv1.copy(e.pos).sub(p.pos).normalize().dot(tv2.copy(FWD).applyQuaternion(p.q));
      const sc = d * inSec * (1.4 - front * .4) * (e.isPlayer ? .9 : 1) * (e.vip ? this.mode.vipWeight ?? 1 : 1);
      if (sc < bestScore) { bestScore = sc; best = e; }
    }
    if (p.target?.cloakT > 0 && p.target.pos.distanceTo(p.pos) > 250) p.target = null;
    if (best && (!p.target || !p.target.alive || Math.random() < .25)) p.target = best;
    // objective pilots (zone cappers) only fight what comes close and otherwise hold the objective
    if (this.mode.capper?.(p) && p.target && p.target.pos.distanceTo(p.pos) > 1300) p.target = null;
    ai.mode = p.target && p.target.alive ? 'engage' : 'patrol';
    // threats
    // threats: the incoming missile with the shortest time to impact, else a gun on our tail
    ai.threat = null; ai.mTTI = Infinity;
    for (const m of this.missiles) {
      if (m.target !== p || !m.kind || m.t < 1 - ai.skill * .7 + (m.kind.low ? .6 : 0)) continue; // reaction time before the pilot notices
      const d = m.pos.distanceTo(p.pos); if (d > 6000) continue;
      const los = tv1.copy(p.pos).sub(m.pos).divideScalar(Math.max(d, 1));
      const tti = d / Math.max(80, m.vel.dot(los) - p.vel.dot(los));
      if (tti < ai.mTTI) { ai.mTTI = tti; ai.threat = m; }
    }
    if (ai.threat) {
      // good pilots wait for the missile to commit, then break across its line of sight and flare inside ~2.5 s
      const tti = ai.mTTI;
      if (tti < 1.4 + ai.skill * 1.6 && !(ai.evade > 0) && Math.random() < .3 + ai.skill * .6) { ai.evade = 1.8 + Math.random() * .8; ai.evadeM = ai.threat; }
      const early = ai.skill < .7 && Math.random() < .5;
      if (tti > .35 && tti < (early ? 5 : 2.6) && Math.random() < .1 + ai.skill * .45) this.dropFlares(p);
      return;
    }
    for (const e of this.planes) {
      if (e.team === p.team || !e.alive) continue;
      if (e.pos.distanceToSquared(p.pos) > 600 * 600) continue;
      const eFwd = tv1.copy(FWD).applyQuaternion(e.q);
      const toMe = tv2.copy(p.pos).sub(e.pos).normalize();
      if (eFwd.dot(toMe) > .93) { ai.threat = e; break; }
    }
    if (ai.threat && Math.random() < .5 * ai.skill) { ai.jink = 1.2 + Math.random(); ai.jinkDir = Math.random() < .5 ? 1 : -1; }
    if (ai.threat && Math.random() < .3 * ai.skill) this.dropFlares(p);
  }

  aiControl(p, dt) {
    if (p.vip) { this.mode.flyVip?.(p, dt); return; } // a mode's own aircraft (escort bomber) flies its own route
    const ai = p.ai;
    ai.think -= dt;
    if (ai.think <= 0) { ai.think = .25 + Math.random() * .2; this.think(p); }
    const c = p.ctl;
    c.fire = false; c.boost = false; c.brake = false;
    // terrain and obstacles under and ahead of the flight path (velocity, not nose: the jet carries momentum)
    const W = this.world, vx = p.vel.x, vz = p.vel.z, hs = Math.hypot(vx, vz) || 1;
    // moving obstacles (airships etc.): closest approach along the flight path within 4 s
    for (const o of W.dyn || []) {
      const rx = o.x - p.pos.x, ry = o.y - p.pos.y, rz = o.z - p.pos.z;
      const t = clamp((rx * p.vel.x + ry * p.vel.y + rz * p.vel.z) / Math.max(p.speed * p.speed, 1), 0, 4);
      const mx = p.pos.x + p.vel.x * t - o.x, my = p.pos.y + p.vel.y * t - o.y, mz = p.pos.z + p.vel.z * t - o.z;
      if (t > 0 && t < 4 && mx * mx + my * my + mz * mz < (o.hx + 110) ** 2) {
        const dir = tv3.set(mx, my, mz); if (dir.lengthSq() < 1) dir.set(0, 1, 0);
        dir.normalize().multiplyScalar(2).add(tv2.copy(p.vel).divideScalar(Math.max(p.speed, 1))).normalize();
        this.steer(p, dir, 2.5); return;
      }
    }
    // other aircraft (friend or foe): closest approach within ~2.5 s closer than ~60 m, break away from it
    // (not from the jet it's attacking at gun range: that one is the point of the exercise, it just won't ram it)
    for (const o of this.planes) {
      if (o === p || !o.alive || o.landed) continue;
      const rx = o.pos.x - p.pos.x, ry = o.pos.y - p.pos.y, rz = o.pos.z - p.pos.z; if (rx * rx + ry * ry + rz * rz > 900 * 900) continue;
      const wx = o.vel.x - p.vel.x, wy = o.vel.y - p.vel.y, wz = o.vel.z - p.vel.z, w2 = wx * wx + wy * wy + wz * wz;
      const t = clamp(-(rx * wx + ry * wy + rz * wz) / Math.max(w2, 1), 0, 2.5);
      const mx = rx + wx * t, my = ry + wy * t, mz = rz + wz * t;
      if (t > 0 && t < 2.5 && mx * mx + my * my + mz * mz < 60 * 60) {
        const dir = tv3.set(-mx, -my, -mz); if (dir.lengthSq() < 1) dir.set(0, 1, 0);
        dir.normalize().multiplyScalar(1.5).add(tv2.copy(p.vel).divideScalar(Math.max(p.speed, 1))).normalize();
        this.steer(p, dir, 2.5); return;
      }
    }
    // sampled every ~70 m along the track for 5 s (narrow towers), refreshed a few times a second
    ai.gndT = (ai.gndT || 0) - dt;
    if (ai.gndT <= 0 || ai.gnd === undefined) {
      ai.gndT = .12 + Math.random() * .06;
      const run = this.time - (ai.runT ?? -9) < .6, hz = run ? 2.2 : 5; // attack run: only the ground just ahead counts
      const n = clamp(Math.ceil(hs * hz / 70), 4, 40);
      let gm = W.obstacle(p.pos.x, p.pos.z); ai.wallT = 0;
      for (let i = 1; i <= n; i++) {
        const t = hz * i / n, h = W.obstacle(p.pos.x + vx * t, p.pos.z + vz * t); gm = Math.max(gm, h);
        if (!ai.wallT && h > p.pos.y - 120) {
          // something at our level ahead: is it lower to the left or the right of the track?
          ai.wallT = t; ai.wallH = h;
          const px = p.pos.x + vx * t, pz = p.pos.z + vz * t, lx = -vz / hs * 350, lz = vx / hs * 350;
          ai.wallSide = W.obstacle(px + lx, pz + lz) < W.obstacle(px - lx, pz - lz) ? 1 : -1;
        }
      }
      ai.gnd = gm;
    }
    const ground = ai.gnd;
    // height lost pulling out of the current dive at ~75% of the available G
    const F = p.stats.fm, rho = Math.exp(-(p.pos.y - F.href) / F.H);
    const nAv = Math.max(1.6, .75 * Math.min(F.gmax, rho * p.speed * p.speed * F.Lk * F.CLmax / F.g));
    const sinD = clamp(-p.vel.y / Math.max(p.speed, 1), 0, 1);
    const pullOut = p.speed * p.speed / (F.g * (nAv - 1)) * (1 - Math.sqrt(1 - sinD * sinD)) + Math.max(0, -p.vel.y) * 1.5;
    const look = p.pos.y + p.vel.y * 4;
    const clr = this.time - (ai.runT ?? -9) < .6 ? .45 : 1; // strafing/dive-bombing runs fly lower
    if (p.pos.y < ground + 300 * clr + pullOut || look < ground + 200 * clr) {
      const dir = tv3.set(vx / hs * .8, 1, vz / hs * .8);
      if (ai.wallT && p.vel.y > -.3 * p.speed) {
        // a tower/ridge ahead we can't zoom over in time (climb ≈ x²/2r at our turn radius): turn round it instead
        const x = hs * ai.wallT, r = p.speed * p.speed / (F.g * (nAv - 1));
        if (ai.wallH + 150 - p.pos.y > x * x / (2 * r)) dir.set((-vz * ai.wallSide * 1.2 + vx * .3) / hs, .35, (vx * ai.wallSide * 1.2 + vz * .3) / hs);
      }
      this.steer(p, dir.normalize(), 1.5); c.boost = p.boost > .1; return;
    }
    if (p.outside) {
      // head back to the centre, roughly level
      const dir = tv3.set(-p.pos.x, 0, -p.pos.z).normalize(); dir.y = clamp((1500 - p.pos.y) / 3000, -.3, .3);
      this.steer(p, dir.normalize(), 1); return;
    }
    if (ai.evade > 0) {
      ai.evade -= dt;
      const m = ai.evadeM;
      if (m && m.life > 0 && m.target === p) {
        // break turn: pull hard perpendicular to the missile's line of sight, on the side we already drift toward
        const los = tv2.copy(p.pos).sub(m.pos).normalize();
        const side = tv3.copy(p.vel).addScaledVector(los, -p.vel.dot(los));
        if (side.lengthSq() < 1) side.crossVectors(los, UP);
        side.normalize(); side.y = clamp(side.y, -.35, .6);
        this.steer(p, side.normalize(), 2.5);
        c.boost = false;
        return;
      }
      ai.evade = 0;
    }
    if (ai.jink > 0) {
      ai.jink -= dt;
      c.r = ai.jinkDir; c.p = 1; c.y = 0; c.boost = true;
      if (ai.jink < .5) c.r = 0;
      return;
    }
    if (p.role === 'strike' && this.aiStrike(p, dt)) return;
    if (ai.mode === 'engage' && p.target?.alive) {
      const t = p.target;
      const dist = t.pos.distanceTo(p.pos);
      const tof = dist / (900 + p.speed);
      const aim = tv3.copy(t.pos).addScaledVector(t.vel, tof * (.6 + ai.skill * .4)).sub(p.pos);
      if (dist > 900) aim.copy(t.pos).sub(p.pos);
      const off = this.steer(p, aim.normalize(), 1.2);
      c.boost = dist > 1500 && p.boost > .3;
      c.brake = dist < 250 && off < .5;
      const gunRange = p.ac.era === 'jet' ? 900 : 650;
      if (dist < gunRange && off < .06 + (1 - ai.skill) * .04) c.fire = true;
      // ordnance
      this.updateLock(p, dt);
      if (p.ord > 0 && p.ordT <= 0 && this.state === 'live') {
        let shoot = false;
        if (p.ac.era === 'jet') {
          const w = p.lockW;
          if (p.locked && w) {
            // fire inside effective range only: farther for a head-on target (closing), shorter for a tail chase
            const head = clamp(tv2.copy(FWD).applyQuaternion(t.q).dot(tv3.copy(p.pos).sub(t.pos).normalize()), 0, 1);
            const eff = this.wEff(p, w) * (.72 + .38 * head) * (.85 + .15 * ai.skill);
            const busy = this.missiles.some(m => m.team === p.team && m.target === t && !m.lost && m.life > 1.5);
            shoot = p.lockIn && dist >= Math.max(w.rMin, 380) && dist < eff && (!busy || Math.random() < .15) && Math.random() < dt * (.6 + 1.4 * ai.skill);
          }
        } else shoot = dist < 700 && off < .04 && Math.random() < dt * 1.2 * ai.skill;
        if (shoot) { this.fireOrdnance(p); p.ordT = Math.max(p.ordT, p.ac.era === 'jet' ? 2.5 + Math.random() * 2.5 : .25); }
      }
    } else {
      ai.phase += dt * .06;
      const sec = this.mode.home(p);
      const pr = this.mode.patrolR?.(p) ?? 1600;
      const goal = tv3.set(sec.x + Math.cos(ai.phase + p.m) * pr, this.mode.patrolY?.(p, sec) ?? 1500 + p.m * 120, sec.z + Math.sin(ai.phase + p.m) * pr).sub(p.pos);
      this.steer(p, goal.normalize(), .6);
    }
  }

  // ---------- weapons ----------
  // Which missile the seeker is cued for: IR when the target is inside IR range, radar beyond it.
  // Shortest-ranged missile left that reaches the target, else the longest-ranged one.
  pickWeapon(p, d) {
    if (!p.wpn) return null;
    const pref = p.isPlayer && CLS[p.groups?.[p.sel]]; // the player's selected missile type (number keys)
    if (pref && p.wpn[pref] && p.ammo[FAM[pref]] > 0) return p.wpn[pref];
    let best = null, far = null;
    for (const c of ['SR', 'MR', 'LR']) {
      if (!(p.ammo[FAM[c]] > 0) || !p.wpn[c]) continue;
      if (p.radarOn === false && p.wpn[c].seek !== 'ir') continue; // radar off: IR seekers only
      const w = p.wpn[c], r = this.wRange(p, w);
      if (d <= r && (!best || r < this.wRange(p, best))) best = w;
      if (!far || r > this.wRange(p, far)) far = w;
    }
    return best ?? far;
  }
  wRange(p, w) { return Math.min(w.rMax, p.stats.radar * (w.cls === 'LR' ? 1.3 : w.cls === 'MR' ? .95 : .85)); }
  wEff(p, w) { return Math.min(w.rEff, this.wRange(p, w)); }
  wCone(p, w) { return (p.stats.lockCone || 30) * w.coneK; }

  // Radar off (emissions control): enemies can only find you passively, so their locks take longer, but your own
  // radar-guided missiles can't lock either (IR missiles still can).
  toggleRadar(p = this.player) {
    if (p.ac.era !== 'jet') return;
    p.radarOn = p.radarOn === false; sfx('click');
    this.toast(p.radarOn ? 'Radar ON' : 'Radar OFF · harder to lock, IR missiles only', p.radarOn ? 'sub' : '');
  }
  updateLock(p, dt) {
    const t = p.target;
    if (p.ac.era !== 'jet' || !t || !t.alive || p.ord <= 0) { p.lockT = 0; p.locked = false; p.lockIn = false; p.lockW = p.ac.era === 'jet' && p.ord > 0 ? p.lockW : null; return; }
    const to = tv1.copy(t.pos).sub(p.pos); const d = to.length();
    const fwd = tv2.copy(FWD).applyQuaternion(p.q);
    const off = Math.acos(clamp(fwd.dot(to.divideScalar(Math.max(d, 1))), -1, 1)) / D2R;
    const w = this.pickWeapon(p, d);
    p.lockW = w;
    const cone = this.wCone(p, w), range = this.wRange(p, w);
    // once locked the seeker tracks a little off boresight before the lock breaks
    let inCone = d < range * (p.locked ? 1.05 : 1) && off < cone * (p.locked ? 1.35 : 1);
    // rear-aspect IR seekers only see the hot tailpipe: the shooter must sit inside the target's rear cone
    if (inCone && w.aspect) { const tb = tv3.copy(FWD).applyQuaternion(t.q).negate(); inCone = tb.dot(tv2.copy(p.pos).sub(t.pos).normalize()) > Math.cos(w.aspect * (p.locked ? 1.2 : 1) * D2R); }
    p.aspectOK = !w.aspect || inCone || off >= cone;
    const was = p.locked;
    const passive = t.radarOn === false && t.ac.era === 'jet'; // a silent target is found by IR / datalink only
    p.lockNeed = p.stats.lock * w.lockK * (t.stats.ecm ? 1.6 : 1) * (passive ? 1.45 : 1);
    if (p.radarOn === false && w.seek !== 'ir') inCone = false; // own radar off: radar missiles can't be cued
    if (inCone) { p.lockT = Math.min(p.lockNeed, p.lockT + dt); p.lockGrace = .3; }
    else {
      p.lockGrace = (p.lockGrace || 0) - dt;
      if (p.lockGrace <= 0 || !p.locked) p.lockT = Math.max(0, Math.min(p.lockT, p.lockNeed * .6) - dt * 1.5);
    }
    p.locked = p.lockT >= p.lockNeed - 1e-6;
    p.lockIn = inCone; p.lockD = d; p.lockOff = off;
    p.inRange = d >= w.rMin && d <= this.wEff(p, w);
    if (p.isPlayer) {
      p._beep = (p._beep || 0) - dt;
      if (inCone && !p.locked && p._beep <= 0) { sfx('growl', clamp(p.lockT / p.lockNeed, 0, 1)); p._beep = .11; }
      else if (p.locked && p._beep <= 0) { sfx('lockSolid'); p._beep = .2; }
      if (p.locked && !was) { sfx('locked'); p._beep = .25; if (p.isPlayer) this.say('locked'); }
      if (p.isPlayer && was && !p.locked && p.target?.alive) sfx('lockLost');
      if (was && !p.locked) this.toast('Lock broken', 'bad');
    }
  }

  fireGuns(p, dt) {
    p.gunT -= dt;
    if (p.isPlayer) gunUpdate(p.gunVoice ??= gunVoiceOf(p.ac.id, p.ac.era), p.ctl.fire && p.alive && !this.paused, dt);
    if (!p.ctl.fire || p.gunT > 0 || !p.alive) return;
    const jet = p.ac.era === 'jet';
    p.gunT = 1 / p.stats.gunRate;
    const ports = p.info.gunPorts;
    const n = jet ? 1 : 2;
    for (let i = 0; i < n; i++) {
      const gp = ports[(p.gunIdx++) % ports.length];
      const pos = tv1.copy(gp).applyQuaternion(p.q).add(p.pos);
      const dir = tv2.copy(FWD);
      dir.x += (Math.random() - .5) * p.stats.spread; dir.y += (Math.random() - .5) * p.stats.spread;
      // slight convergence toward 400 m
      dir.x -= gp.x / 400;
      dir.normalize().applyQuaternion(p.q);
      const vel = dir.multiplyScalar(jet ? 1050 : 850).add(p.vel);
      // the player's rounds follow their tracer setting; everyone else's stay in team colours so friend and foe read apart
      const look = p.isPlayer ? roundLook(p.gunIdx, this.setup, p.ac) : { w: jet ? .5 : .4, len: jet ? 22 : 16, col: p.team === 0 ? [1.6, 2.6, 3.2] : [3.2, 1.8, .7] };
      this.bullets.push({ pos: pos.clone(), vel: vel.clone(), life: jet ? 1.3 : 1.2, owner: p, team: p.team, dmg: p.stats.gun, ghost: !this.owned(p), ...look });
      if (this.camDist(pos) < 1500) this.fx.muzzle(pos, p.vel, p.isPlayer ? 1.5 : 1);
    }
    p.sc.gunShots += n;
    if (p.isPlayer) this.camShake = Math.max(this.camShake, .05); // a light buzz through the airframe
    if (!p.isPlayer) { const d = this.camDist(p.pos); if (d < 1200 && Math.random() < .5) gunShot(p.gunVoice ??= gunVoiceOf(p.ac.id, p.ac.era), .35 * (1 - d / 1200)); }
  }

  // Pending bay launches (plain data on the plane): release each when its door/ejector sequence is done.
  stepLaunches(p, dt) {
    for (const L of p.launchQ) if ((L.t -= dt) <= 0) { if (L.ag) this.releaseAG(p, L.ag, L.slot, L.target); else this.releaseOrdnance(p, L.w, L.slot, L.target); }
    p.launchQ = p.launchQ.filter(L => L.t > 0);
  }
  // The weapon leaves the jet: spawn the logic missile/rocket at its station (bay stations: the release
  // point at the end of the ejector stroke / on the extended trapeze rail).
  releaseOrdnance(p, w, slot, target) {
    const jet = !!w, bay = jet && p.info.bays?.[slot];
    const pyl = p.info.pylons[slot] || V();
    const pos = tv1.copy(pyl).applyQuaternion(p.q).add(p.pos).clone();
    const dir = V().copy(FWD).applyQuaternion(p.q);
    const m = {
      isMissile: jet, kind: w, pos, vel: p.vel.clone(), owner: p, team: p.team, t: 0, rocket: !jet,
      target, life: jet ? w.life : AG.rkt.life, arm: jet ? w.arm : .15, dmg: jet ? w.dmg : p.rktK?.dmg ?? AG.rkt.dmg, fuse: jet ? w.fuse : 11, blast: jet ? undefined : p.rktK?.blast, wid: jet ? w.wid : p.rktK?.wid,
      decoy: null, lost: false, search: 0, slot, alt0: p.pos.y,
    };
    p.ev.push({ type: 'launch', slot, kind: jet ? w.cls : 'RKT', bay: bay || null });
    if (jet && w.cls === 'MR') m.vel.addScaledVector(tv2.copy(UP).applyQuaternion(p.q), -14); // ejected downward before motor light
    else {
      m.vel.addScaledVector(dir, jet ? 15 : 60);
      if (bay === 'main') m.vel.addScaledVector(tv2.copy(UP).applyQuaternion(p.q), -6); // SRM kicked clear of the bay
    }
    if (jet) p.sc.aamShots++; else p.sc.rktShots++;
    if (jet && target && !target.isUnit) m.tgt0 = target;
    if (jet && target?.isPlayer) { sfx('launchWarn'); this.say('missile'); }
    this.missiles.push(m); this.netSendFire(m, jet ? w.cls : 'RKT');
    { const s = jet ? 'missile' : 'rocket', d = this.camDist(pos); if (p.isPlayer) sfx(s); else if (d < 1500) sfx(s, .45 * (1 - d / 1500)); }
  }

  dropFlares(p) {
    if (!p.alive || p.flareT > 0) return;
    if (p.flares <= 0) { if (p.isPlayer) { this.toast(p.stats.cmCount ? 'Countermeasures empty' : 'No countermeasures fitted', 'bad'); if (p.stats.cmCount) this.say('cmEmpty'); } return; }
    p.flares--; p.sc.flares++;
    if (p.isPlayer && p.flares === 2 && p.stats.cmCount > 6) setTimeout(() => this.say('cmLow'), 1400);
    if (this.net && this.owned(p)) this.netEvent({ t: 'cm', p: p.idx });
    const pr = cmProgram(p.ac);
    if (!pr) { // prop: chaff and smoke, pursuers lose you for a few seconds
      p.flareT = 3; p.cloakT = 3.5;
      p.ev.push({ type: 'cm', jet: false });
      if (p.isPlayer) { sfx('chaff'); this.say('chaff'); this.toast('Chaff out', 'sub'); }
      return;
    }
    // jets run their dispenser program: bursts of flares (and chaff bundles) at the aircraft's own interval
    p.flareT = Math.max(2.5, cmLength(pr) + 1.2);
    p.cmQ = { pr, n: 0, t: 0, first: [] };
    this.cmBurst(p);
  }
  // One burst of a countermeasure program. Flares leave the dispensers with the jet's velocity plus the
  // ejection kick (down, up or out to the side), then air drag slows them hard while gravity pulls them down.
  cmBurst(p) {
    const Q = p.cmQ, pr = Q.pr, R = Math.random;
    const disp = p.info.dispensers?.length ? p.info.dispensers : [V(0, -.4, -(p.info.length || 12) * .3)];
    const up = pr.dir === 'up', side = pr.dir === 'side';
    const sides = [];
    for (let i = 0; i < pr.salvo; i++) {
      const d = disp[(Q.n * pr.salvo + i) % disp.length], sx = Math.sign(d.x) || (i % 2 ? 1 : -1);
      const lp = V().copy(d); if (up) lp.y = Math.abs(d.y) * .9;
      // ejection direction in the jet's frame, spread inside a cone of pr.spread degrees
      const ej = up ? V(sx * .45, 1, -.25) : side ? V(sx, -.35, -.2) : V(sx * .3, -1, -.15);
      ej.normalize();
      const sp = pr.spread * D2R * .5;
      ej.x += (R() - .5) * 2 * Math.tan(sp); ej.y += (R() - .5) * 2 * Math.tan(sp) * .6; ej.z += (R() - .5) * .3;
      ej.normalize().multiplyScalar(pr.eject * (.85 + R() * .3)).applyQuaternion(p.q);
      const f = { pos: lp.applyQuaternion(p.q).add(p.pos), vel: ej.add(p.vel), life: pr.burn * (.9 + R() * .2), team: p.team, t: 0, ph: R() * 6.28 };
      f.max = f.life;
      this.flares.push(f); if (Q.n === 0) Q.first.push(f);
      sides.push(sx);
    }
    p.ev.push({ type: 'cmb', dir: pr.dir, sides, chaff: pr.chaff, n: Q.n });
    if (Q.n === 0) { // seekers are seduced (or not) by the first burst; the rest of the program keeps them busy
      for (const m of this.missiles) if (m.target === p) { if (Math.random() < this.decoyChance(p, m) * .55 ** (m.rejects || 0)) { m.target = null; m.decoy = Q.first[Math.floor(Math.random() * Q.first.length)]; } else m.rejects = (m.rejects || 0) + 1; } // (a seeker that has already rejected a flare program is harder to fool with the next)
      if (p.isPlayer) { sfx('flareOut'); if (pr.chaff) sfx('chaff'); this.say(pr.chaff ? 'flareChaff' : 'flare'); }
    } else if (p.isPlayer) { sfx('flareOut', .55); if (pr.chaff) sfx('chaff', .6); }
    Q.n++;
    if (Q.n >= pr.bursts) p.cmQ = null;
  }
  stepCM(p, dt) {
    const Q = p.cmQ; if (!Q) return;
    Q.t += dt;
    while (p.cmQ && Q.t >= Q.pr.interval) { Q.t -= Q.pr.interval; this.cmBurst(p); }
  }

  // Flares seduce IR seekers, chaff breaks radar track. Timing matters: dropped too early the seeker rejects them,
  // too late the warhead is already inside fuse range. Pulling hard (IR) or beaming the missile (radar) helps.
  decoyChance(p, m) {
    if (!m.kind) return 0;
    const d = m.pos.distanceTo(p.pos);
    const los = mv1.copy(p.pos).sub(m.pos).divideScalar(Math.max(d, 1));
    const closing = Math.max(80, m.vel.dot(los) - p.vel.dot(los));
    const tti = d / closing;
    const timing = tti > 4.5 ? .3 : tti > 3 ? .65 : tti < .25 ? .25 : 1;
    let c = p.stats.decoy * timing * DECOY_K;
    if ((m.kind.seek ?? (m.kind.cls === 'SR' ? 'ir' : 'radar')) === 'ir') c *= (.55 + .5 * clamp(Math.abs(p.rates.p) / p.stats.turn, 0, 1)) * (m.kind.flareK ?? 1);
    else c *= (.6 + .55 * (1 - Math.abs(mv2.copy(p.vel).normalize().dot(los))) + (p.stats.ecm ? .1 : 0)) * (m.kind.chaffK ?? 1);
    return clamp(c, 0, .92);
  }

  camDist(pos) { return this.camera.position.distanceTo(pos); }

  damage(p, dmg, by, pos, wpn) {
    if (!p.alive || p.invuln > 0) return;
    if (by?.sc) by.sc.dmgDealt += dmg;
    if (!this.owned(p)) { // online: the target's owner applies it
      this.net.send({ t: 'hit', to: this.ownerNetId(p), v: p.idx, d: Math.round(dmg * 10) / 10, by: this.ref(by), pos: pos ? pos.toArray().map(v => Math.round(v)) : null });
      if (pos && this.camDist(pos) < 2000) this.fx.hit(pos, p.vel);
      if (by?.isPlayer) { this.markHit(p, wpn); sfx('hit', .5); }
      return;
    }
    const hp0 = p.hp / p.stats.hp;
    p.hp -= dmg * (p.stats.armor ?? 1);
    if (p.isPlayer && p.hp > 0) { const f = p.hp / p.stats.hp; if (hp0 >= .25 && f < .25) this.say('critical'); else if (hp0 >= .55 && f < .55) this.say('damage'); }
    p.sc.dmgTaken += dmg;
    if (by) { p.dmgBy.set(by, this.time); p.lastW = wpn ?? p.lastW; by.hitOn = p; by.hitAt = this.time; } // (hitOn: Guardian Angel medal)
    if (pos && this.camDist(pos) < 2000) this.fx.hit(pos, p.vel);
    if (p.isPlayer) { this.hitFlash = .5; this.camShake = Math.max(this.camShake, .3); sfx('hit', 1); if (this.anime && by) this.camBump(V().subVectors(p.pos, by.pos), .5); }
    if (by?.isPlayer) { this.markHit(p, wpn); sfx('hit', .5); }
    if (p.hp <= 0) this.kill(p, by);
  }

  // Aircraft against aircraft: swept test over the frame (fast jets can't pass through each other between frames),
  // damage by closing speed: a brush at formation speed dents both, a real hit destroys both. Jets on the ground,
  // just spawned (spawn protection) or flown on another player's game (they test their own) are left out.
  collideAircraft(dt) {
    const L = this.planes;
    for (let i = 0; i < L.length; i++) {
      const a = L[i]; if (!a.alive || a.landed || a.invuln > 0) continue;
      for (let j = i + 1; j < L.length; j++) {
        const b = L[j]; if (!b.alive || b.landed || b.invuln > 0 || (!this.owned(a) && !this.owned(b))) continue;
        const rx = b.pos.x - a.pos.x, ry = b.pos.y - a.pos.y, rz = b.pos.z - a.pos.z, R = (a.info.length + b.info.length) * .32;
        const reach = R + (a.speed + b.speed) * dt; if (rx * rx + ry * ry + rz * rz > reach * reach) continue;
        // positions are end-of-frame: look back over the frame for the closest approach
        const wx = b.vel.x - a.vel.x, wy = b.vel.y - a.vel.y, wz = b.vel.z - a.vel.z, w2 = wx * wx + wy * wy + wz * wz;
        const t = clamp((rx * wx + ry * wy + rz * wz) / Math.max(w2, 1e-6), 0, dt); // seconds back in time
        const mx = rx - wx * t, my = ry - wy * t, mz = rz - wz * t;
        if (mx * mx + my * my + mz * mz > R * R) continue;
        const vr = Math.sqrt(w2), hit = tv1.set(a.pos.x + rx * .5, a.pos.y + ry * .5, a.pos.z + rz * .5);
        const f = clamp((vr - 12) / 55, .15, 1.6); // fraction of each airframe lost
        this.fx.explosion(hit.clone(), ZV, clamp(vr / 120, .4, 1.2));
        if (this.camDist(hit) < 4000) sfx('boom', clamp(1 - this.camDist(hit) / 4000, .2, 1));
        for (const [p, o] of [[a, b], [b, a]]) {
          if (!this.owned(p)) continue;
          if (p.isPlayer) this.toast(`Mid-air collision${o.team === p.team ? ' with a wingman' : ''}`, 'bad');
          const dmg = p.stats.hp * f;
          if (p.hp - dmg * (p.stats.armor ?? 1) <= 0) this.kill(p, o.team !== p.team ? o : null, true); else this.damage(p, dmg, null, hit.clone(), 'crash');
          // push apart so a glancing touch doesn't repeat every frame
          p.vel.addScaledVector(tv2.set(p === a ? -rx : rx, p === a ? -ry : ry, p === a ? -rz : rz).normalize(), Math.min(25, vr * .3));
        }
      }
    }
  }

  // on-screen confirmation of the player's hit; also shows the target's health bar for a few seconds
  markHit(p, wpn) { this.hitMark = newMark(this.hitMark, wpn === 'gun' ? 'hit' : 'heavy'); if (p) p.barT = this.time; }
  cycleTracers() {
    const S = this.setup; S.tracers = TRACERS[(TRACERS.indexOf(S.tracers) + 1) % TRACERS.length];
    this.toast(TRACER_LABEL[S.tracers], 'sub'); S.onTracers?.(S.tracers);
  }
  // The target's acceleration, smoothed, so the lead sight also follows a turning target.
  trackTarget(dt) {
    const t = this.player.target, G = this.gunTrack ??= { t: null, v: V(), a: V() };
    if (G.t !== t) { G.t = t; G.a.set(0, 0, 0); if (t) G.v.copy(t.vel); return; }
    if (!t || dt <= 0) return;
    G.a.lerp(tv1.copy(t.vel).sub(G.v).divideScalar(dt).clampLength(0, 90), 1 - Math.exp(-dt * 6)); G.v.copy(t.vel);
  }

  kill(p, by, crash = false, wreck) {
    if (!p.alive) return;
    // how it goes down: a burning glide, a wing torn off (snap roll), a flat spin, or a midair breakup
    if (!crash && !WRECK.includes(wreck)) { const r = Math.random(); wreck = r < .18 ? 'explode' : r < .5 ? 'fire' : r < .76 ? 'wing' : 'spin'; }
    if (this.net && this.owned(p)) this.netEvent({ t: 'kill', v: p.idx, by: this.ref(by), crash, wk: wreck });
    p.alive = false; p.dying = crash || wreck === 'explode' ? 0 : DYING_MAX; p.deaths++;
    if (!crash) {
      const side = Math.random() < .5 ? -1 : 1;
      p.wreck = { mode: wreck, t: 0, side, w: V((Math.random() - .5) * .3, 0, 0) };
      p.ev.push({ type: 'wreck', mode: wreck, side });
    }
    p.respawnT = RESPAWN + 2; // (the wreck falls meanwhile)
    const killer = by && by.team !== p.team ? by : null;
    if (!killer) { // credit last damager if crashed after being hit
      let last = null, lt = -1;
      for (const [e, t] of p.dmgBy) if (e.team !== p.team && this.time - t < 10 && t > lt) { lt = t; last = e; }
      by = last;
    }
    const k = by && by.team !== p.team ? by : null;
    if (k) { k.kills++; if (k.sc) { const kw = { gun: 'kGun', aam: 'kAam', rkt: 'kRkt', ag: 'kAg' }[p.lastW]; if (kw) k.sc[kw]++; } if (k.isPlayer) { this.hitMark = newMark(this.hitMark, 'kill'); this.stats.kills++; this.say('splash'); this.popup(`TARGET DOWN`, `+${XP_RULES.kill} XP`); sfx('kill'); if (this.anime) this.killMoment(p); } }
    const firstKill = k ? this.medals.anyKillHappened() : false;
    if (k?.isPlayer) this.medals.playerKill(p, { first: firstKill, t: this.time, wpn: p.lastW, dist: k.pos.distanceTo(p.pos), hpFrac: k.hp / k.stats.hp,
      guardian: !!p.hitOn && p.hitOn !== k && p.hitOn.team === k.team && this.time - (p.hitAt ?? -99) < 5 });
    if (p.isPlayer) this.medals.playerDown(k);
    for (const [e, t] of p.dmgBy) {
      if (e === k || e.team === p.team || this.time - t > 15) continue;
      e.assists++;
      if (e.isPlayer) { this.stats.assists++; this.popup('ASSIST', `+${XP_RULES.assist} XP`); }
    }
    if (p.isPlayer) { this.stats.deaths++; this.toast(k ? `Shot down by ${k.name}` : 'Aircraft lost', 'bad'); }
    this.feed.unshift({ t: 6, k: k?.name ?? (crash ? 'Terrain' : '—'), kt: k?.team ?? 2, v: p.name, vt: p.team, kp: !!k?.isPlayer, vp: p.isPlayer });
    this.feed.length = Math.min(this.feed.length, 6);
    this.mode.onKill(p, k);
    if (crash || p.dying <= 0) this.explode(p, !crash);
    else { this.fx.explosion(p.pos, p.vel, wreck === 'wing' ? .6 : .4); if (this.camDist(p.pos) < 4000) sfx('boom', .5); }
  }

  // Anime kill punctuation (player kills only): a 2-frame two-tone impact frame (at most 3 a second),
  // ~70 ms of hit-stop easing back over 150 ms, a camera bump toward the target and focus lines on it.
  killMoment(p) {
    const s = this.project(p.pos), now = performance.now();
    if (!s.behind) {
      this.flashTimes = this.flashTimes.filter(t => now - t < 1000);
      if (this.flashTimes.length < 3) { this.flashTimes.push(now); this.post.impact = { x: s.x / this.W, y: 1 - s.y / this.H }; }
      this.focus = { x: s.x, y: s.y, t: .32, lines: null, fr: 0 };
    }
    if (this.stopCool <= 0) { this.stopT = .22; this.stopCool = 1.2; }
    this.camBump(V().subVectors(p.pos, this.camera.position), 1);
  }
  camBump(dir, amp) { const l = dir.length(); if (l < 1e-3) return; this.bump = { dir: dir.multiplyScalar(1 / l), amp, t: 0 }; }

  // A shot-down jet is a falling body: gravity, quadratic drag (a flat spin is mostly drag), whatever lift the
  // wing still makes (fading), a nose that weathervanes into the airflow unless it is spinning, and the angular
  // rates of the failure: a slow burning roll, a violent roll toward the torn-off wing, or a flat spin.
  stepWreck(p, dt) {
    const W = p.wreck ?? (p.wreck = { mode: 'fire', t: 0, side: 1, w: V() }), t = (W.t += dt), sd = W.side;
    p.dying -= dt;
    const sp = Math.max(1, p.vel.length()), dir = tv1.copy(p.vel).divideScalar(sp);
    const nose = tv2.copy(FWD).applyQuaternion(p.q), upv = tv3.copy(UP).applyQuaternion(p.q);
    const M = WRECK_K[W.mode];
    p.vel.multiplyScalar(1 / (1 + M.cd * sp * dt));
    if (W.mode === 'spin') { const k = Math.exp(-dt * .9); p.vel.x *= k; p.vel.z *= k; } // the spin kills forward speed
    p.vel.y -= WRECK_G * dt;
    // residual lift: perpendicular to the airflow along the jet's own up axis, decaying as it comes apart
    const L = WRECK_G * M.lift * Math.exp(-t / M.liftT) * clamp(sp / 160, 0, 1.4);
    if (L > 0) { upv.addScaledVector(dir, -upv.dot(dir)); p.vel.addScaledVector(upv, L * dt); }
    // weathervane the nose into the relative wind
    if (M.vane > 0) {
      const ax = mv1.crossVectors(nose, dir), s = ax.length();
      if (s > 1e-4) { tq.setFromAxisAngle(ax.divideScalar(s), Math.asin(Math.min(1, s)) * Math.min(1, M.vane * dt)); p.q.premultiply(tq); }
    }
    // body rates (rad/s): pitch, yaw, roll
    const ramp = Math.min(1, t / M.rampT);
    const rp = M.rate[0] * ramp + W.w.x, ry = M.rate[1] * sd * ramp, rr = M.rate[2] * sd * ramp;
    tq.setFromEuler(te.set(rp * dt, ry * dt, rr * dt)); p.q.multiply(tq);
    if (W.mode === 'spin') { // flat spin: the nose settles a little below the horizon
      const n2 = tv2.copy(FWD).applyQuaternion(p.q), pitch = Math.asin(clamp(n2.y, -1, 1));
      const ax = mv1.set(-n2.z, 0, n2.x).normalize(); // horizontal axis perpendicular to the nose
      tq.setFromAxisAngle(ax, (pitch + .25) * Math.min(1, dt * 1.5)); p.q.premultiply(tq);
    }
    p.pos.addScaledVector(p.vel, dt);
    p.mesh.position.copy(p.pos); p.mesh.quaternion.copy(p.q);
    if (this.camDist(p.pos) < 6000) { // fire and smoke from the wound (the wing root when a wing is gone)
      const src = mv2.set(W.mode === 'wing' ? sd * (p.info.length || 12) * .22 : 0, 0, W.mode === 'fire' ? -(p.info.length || 12) * .2 : 0).applyQuaternion(p.q).add(p.pos);
      const fire = M.fire * (W.mode === 'spin' ? .6 + .4 * Math.min(1, t / 3) : 1);
      for (let i = 0; i < 3; i++) { // a flame tongue that streams from the wound (moves almost with the jet) and the smoke it leaves, spaced along the step
        const b = mv3.copy(src).addScaledVector(p.vel, -i * dt / 3);
        this.fx.glow.emit(b, V().randomDirection().multiplyScalar(4).addScaledVector(p.vel, .8), { life: .18 + .14 * fire, size: 4.5 + 5 * fire, grow: 8, c0: [3.2, 1.6, .5, 1], c1: [1.4, .25, 0, 0] });
        this.fx.ink(b, V().randomDirection().multiplyScalar(2).addScaledVector(p.vel, .12), { life: 4, size: 4 + 3 * fire, grow: 10, drag: .4, c0: [.09, .09, .1, .85], c1: [.42, .42, .44, 0] });
      }
      if (W.mode === 'spin' && Math.random() < dt * 6) this.fx.ink(p.pos, V().randomDirection().multiplyScalar(6), { life: 2.5, size: 12, grow: 16, c0: [.15, .15, .16, .7], c1: [.45, .45, .47, 0] });
    }
    const gh = this.world.height(p.pos.x, p.pos.z);
    if (p.pos.y < gh + 3 || this.world.collide(p.pos)) { p.pos.y = Math.max(p.pos.y, gh + 2); this.explode(p); }
    else if (p.dying <= 0) this.explode(p, true);
  }

  explode(p, air = false) {
    const gnd = !air && p.pos.y < this.world.height(p.pos.x, p.pos.z) + 40;
    this.fx.explosion(p.pos, p.vel.clone().multiplyScalar(.3), 1.2);
    if (this.camDist(p.pos) < 5000) this.fx.debris(p, air ? 9 : 5, gnd);
    if (gnd) this.fx.crashSite(V(p.pos.x, this.world.height(p.pos.x, p.pos.z) + 2, p.pos.z));
    p.mesh.visible = false; p.dying = 0; p.wreck = null;
    const d = this.camDist(p.pos);
    if (d < 6000) { sfx('boom', clamp(1 - d / 6000, .15, 1)); this.camShake = Math.max(this.camShake, clamp(1 - d / 1500, 0, 1) * .8); }
  }

  // Missile flight: rocket motor boost then drag-limited coast, proportional navigation (a = N·Vc·Ω×r̂) with a
  // speed-dependent G limit, seeker gimbal limit, and a proximity fuse checked along the frame's closest approach.
  stepMissile(m, dt) {
    const K = m.kind;
    m.life -= dt; m.arm -= dt; m.t += dt;
    if (m.kind && m.target?.isPlayer && m.target.alive) { // missile warning for the player, by time to impact
      const P = m.target, d = m.pos.distanceTo(P.pos);
      const los = mv1.copy(P.pos).sub(m.pos).divideScalar(Math.max(d, 1));
      this._mwarn = true; this._mwTTI = Math.min(this._mwTTI ?? 99, d / Math.max(250, m.vel.dot(los) - P.vel.dot(los)));
    }
    const speed = m.vel.length() || 1;
    const dir = mv1.copy(m.vel).divideScalar(speed);
    const acc = mv2.set(0, -9.8, 0);
    let motor;
    if (m.rocket) { // unguided: short hot burn, then ballistic with drag
      motor = m.t < .45;
      if (motor) acc.addScaledVector(dir, 650);
      acc.addScaledVector(dir, -1.5e-4 * speed * speed);
    } else {
      motor = m.t >= K.drop && m.t < K.drop + K.burn;
      // dual-pulse: the second burn lights once the missile is closing in (or coasting long), 1.3 s
      if (K.pulse && !motor && m.p2 == null && m.t > K.drop + K.burn + .5 && (m.target && m.target.alive && m.target.pos.distanceTo(m.pos) < 2600 || m.t > K.drop + K.burn + 6)) m.p2 = 1.3;
      if (m.p2 > 0) { m.p2 -= dt; motor = true; }
      if (motor) acc.addScaledVector(dir, K.thrust);
      // lofted shots climb into thinner air (less drag) before diving on the target
      acc.addScaledVector(dir, -K.cd * speed * speed * (K.loft && m.pos.y > m.alt0 + 400 ? .7 : 1));
      // semi-active radar: the launching jet must keep its lock until impact, or the missile goes dumb
      if (K.sarh && m.target && !m.lost && !m.ghost) {
        const o = m.owner, held = o.alive && o.target === m.target && o.locked;
        m.sarhT = held ? 0 : (m.sarhT || 0) + dt;
        if (m.sarhT > .6) { m.target = null; m.lost = true; }
      }
      let tp = null, tvl = null;
      if (m.decoy) { if (m.decoy.life > 0) { tp = m.decoy.pos; tvl = m.decoy.vel; } else { m.decoy = null; m.lost = true; } }
      else if (m.target) { if (m.target.alive) { tp = m.target.pos; tvl = m.target.vel; } else { m.target = null; m.lost = true; } }
      if (tp && m.gps) { tp = m.gps; tvl = ZV; } // satellite-guided: the coordinates taken at release
      if (tp && K.guide === 'laser' && !m.ghost && m.owner.isPlayer) { // laser: the shooter must keep the target marked
        const o = m.owner, lased = o.alive && o.gTarget === m.target && o.gLocked;
        m.lasT = lased ? 0 : (m.lasT || 0) + dt;
        if (m.lasT > .6) { tp = null; m.target = null; m.lost = true; this.toast('Laser spot lost · bomb ballistic', 'bad'); }
      }
      // notching: a radar seeker looking down at a target flying across its line of sight (beaming) loses it in the
      // ground clutter; the better the seeker (lower notchK) the less likely
      if (tp && m.target && !m.target.isUnit && !m.ghost && K.seek !== 'ir' && K.cls !== 'SR' && m.t > (K.drop || 0) + .5) {
        const to = mv3.copy(tp).sub(m.pos), R0 = to.length(), radial = Math.abs(tvl.dot(to) / Math.max(R0, 1)), ts = tvl.length();
        const lookDown = m.pos.y - tp.y > 80 || tp.y - this.world.height(tp.x, tp.z) < 600;
        if (ts > 60 && radial < ts * .26 && lookDown && R0 > 600 && Math.random() < dt * .55 * (K.notchK ?? 1) * (m.target.stats?.ecm ? 1.25 : 1)) { m.target = null; m.lost = true; tp = null; }
      }
      else if (!m.lost && K.cls === 'SR' && m.t < 2.5 && (m.search -= dt) <= 0) {
        // lock-on after launch: an IR seeker fired without lock grabs the hottest enemy in its narrow field of view
        m.search = .2;
        let best = null, bd = 2200;
        for (const e of this.planes) {
          if (!e.alive || e.team === m.team) continue;
          const to = mv3.copy(e.pos).sub(m.pos); const d = to.length();
          if (d < bd && to.dot(dir) > d * Math.cos(12 * D2R)) { bd = d; best = e; }
        }
        if (best) m.target = best;
      }
      if (tp && m.t >= K.drop * .7) {
        const r = mv3.copy(tp).sub(m.pos); if (m.target?.isUnit) r.y += 2; let R = Math.max(r.length(), 1);
        // loft: aim well above the target for the first part of a long shot (pure pursuit lead still applies)
        if (K.loft && R > 2500 && m.t < K.drop + K.burn + 3) { r.y += R * .35 * clamp((R - 2500) / 3500, 0, 1); R = r.length(); } // (fades out as it closes: no sudden dive)
        const rh = mv4.copy(r).divideScalar(R);
        if (dir.dot(rh) < Math.cos(K.gimbal * D2R)) { m.target = null; m.decoy = null; m.lost = true; } // target beyond seeker gimbal
        else {
          const vr = mv5.copy(tvl).sub(m.vel);
          const vc = Math.max(-vr.dot(rh), 120);
          const a = r.cross(vr).divideScalar(R * R).cross(rh).multiplyScalar(K.N * vc); // r (mv3) becomes the command
          a.y += 9.8;
          a.addScaledVector(dir, -a.dot(dir)); // lateral only
          const aMax = K.gLim * (1 + ARCADE_G * .8) * Math.min(1, (speed / K.vRef) ** 2); // (jets turn harder than real G with their game-feel turn rate; missiles keep the same edge over them)
          const al = a.length(); if (al > aMax) a.multiplyScalar(aMax / al);
          // seeker/autopilot lag: a hard break timed inside ~1 s of impact outruns the response
          (m.ac ??= V()).lerp(a, 1 - Math.exp(-dt / K.tau));
          acc.add(m.ac);
        }
      }
    }
    const prev = mv4.copy(m.pos);
    m.vel.addScaledVector(acc, dt);
    m.pos.addScaledVector(m.vel, dt);
    if (!m.rocket && !K.ag && m.t > 3 && speed < 200) m.life = 0; // out of energy
    // smoke trail (render side)
    const cd = this.camDist(m.pos);
    m.motor = motor;
    this.fx.missileTrail(m, prev, motor, cd);
    // proximity fuse: closest approach during this frame, relative to each enemy
    if (m.arm <= 0 && m.life > 0 && !K?.ag) {
      const fz = m.fuse;
      for (const p of this.planes) {
        if (!p.alive || p.team === m.team) continue;
        if (p.pos.distanceToSquared(m.pos) > 300 * 300) continue;
        const r0 = mv3.copy(prev).sub(p.pos).addScaledVector(p.vel, dt); // offset at start of frame
        const r1 = mv5.copy(m.pos).sub(p.pos);
        const dd = r1.sub(r0); // r0 -> r1
        const l2 = dd.lengthSq();
        const f = l2 > 1e-6 ? clamp(-r0.dot(dd) / l2, 0, 1) : 1;
        const cpa = r0.addScaledVector(dd, f);
        const miss = cpa.length(), rad = fz + p.info.length * .25;
        // a proximity fuse fires at the closest point of the pass, not the moment the target enters its range:
        // while the missile is still closing at the end of this frame it waits (the jet may still slip out)
        if (miss < rad && (f < 1 || m.life <= dt)) {
          const fall = 1 - .45 * clamp((miss - 4) / (rad - 4), 0, 1);
          m.pos.copy(p.pos).add(cpa);
          const wk = m.owner?.isUnit ? 'sam' : m.rocket ? 'rkt' : 'aam';
          // a missile warhead is sized to kill a fighter: inside its lethal core (the inner ~45% of the fuse radius)
          // it destroys any jet, further out the fragments cripple (40-100% of the airframe, heavier warheads more).
          // (it used to deal a flat 50-90 points against 100-240 point airframes, so no missile ever killed alone)
          let dmg = m.dmg * fall;
          if (wk !== 'rkt') { const core = rad * .45, k = m.dmg / 100; dmg = p.stats.hp * (miss < core ? 1.3 : k * (1.1 - .6 * clamp((miss - core) / (rad - core), 0, 1))); }
          if (!m.ghost) { if (m.owner?.sc) m.owner.sc[wk === 'rkt' ? 'rktHits' : 'aamHits']++; this.damage(p, dmg, m.owner, m.pos.clone(), wk); }
          if (this.camDist(m.pos) < 3000) sfx('airburst', clamp(1 - this.camDist(m.pos) / 3000, .2, 1)); if (m.owner?.isPlayer) sfx('hitConfirm');
          m.hit = true; m.life = 0; break;
        }
      }
    }
    const gnd = K?.ag || m.rocket; // ground-attack stores and rockets: hit units directly, blast on impact
    if (gnd && m.life > 0 && !m.hit && this.ground.any) {
      if (this.ground.hitTest(prev, m.pos, m.team, K?.ag ? 2 : 1) || (m.target?.isUnit && m.pos.distanceTo(m.target.pos) < 7)) m.life = 0;
      // free-fall bombs carry a proximity (airburst) fuze: passing within ~28 m of an enemy unit sets them off, so a
      // run that's a little wide over a hilltop target doesn't sail past the crest and burst far down the slope
      else if (K?.ag === 'bomb' && m.t > 1) { for (const u of this.ground.units) if (u.alive && u.team !== m.team && u.pos.distanceToSquared(m.pos) < BOMB_PROX * BOMB_PROX) { m.life = 0; break; } }
    }
    if (m.life > 0 && (m.pos.y < this.world.height(m.pos.x, m.pos.z) || this.world.collide(m.pos))) m.life = 0;
    if (m.life <= 0) {
      if (!m.hit && !m.ghost && m.tgt0?.alive && m.tgt0.sc) { m.tgt0.sc.evaded++; if (m.tgt0.isPlayer && m.owner?.team !== m.tgt0.team) this.medals.missileDefeated(); } // a missile aimed at it died without a hit
      if (gnd && !m.hit) this.agBlast(m, cd);
      else { this.fx.explosion(m.pos, mv5.set(0, 0, 0), .35); if (cd < 3000) sfx('boom', .3); }
    }
  }

  updateProjectiles(dt) {
    // bullets
    const enemiesOf = [this.planes.filter(p => p.team === 1), this.planes.filter(p => p.team === 0)];
    const gAny = this.ground.any, from = mv4, rel = mv1, step = mv2;
    for (const b of this.bullets) {
      b.life -= dt;
      from.copy(b.pos);
      b.pos.addScaledVector(b.vel, dt);
      b.vel.y -= 9.8 * dt;
      const human = b.owner?.isPlayer || b.owner?.human;
      b.flown = (b.flown || 0) + b.vel.length() * dt;
      for (const p of enemiesOf[b.team]) {
        if (!p.alive || p.pos.distanceToSquared(b.pos) > 4e4) continue;
        // closest approach during this frame, as seen from the target (it moves several metres a frame too)
        step.copy(b.pos).sub(from).addScaledVector(p.vel, -dt);
        rel.copy(b.pos).sub(p.pos);
        const back = clamp(rel.dot(step) / (step.lengthSq() || 1), 0, 1);
        rel.addScaledVector(step, -back);
        const L = p.info.length, r = hitRadius(L, human, b.flown);
        if (rel.lengthSq() > r * r) continue;
        const at = rel.clampLength(0, L * .3).add(p.pos).clone(); // the sparks fly off the aircraft, not the edge of the hit area
        if (b.ghost) this.fx.hit(at, p.vel); else { if (b.owner?.sc) b.owner.sc.gunHitsAir++; this.damage(p, b.dmg, b.owner, at, 'gun'); }
        b.life = 0; break;
      }
      if (b.life > 0 && gAny && !b.ghost && this.bulletVsGround(b, from)) b.life = 0;
      if (b.life > 0 && (b.pos.y < this.world.height(b.pos.x, b.pos.z) || this.world.collide(b.pos))) { b.life = 0; if (this.camDist(b.pos) < 900) this.fx.smoke.emit(b.pos, V().set(0, 8, 0), { life: 1, size: 6, grow: 8, c0: [.9, .95, 1, .8], c1: [.9, .95, 1, 0] }); }
    }
    this.bullets = this.bullets.filter(b => b.life > 0);
    // missiles & rockets
    for (const m of this.missiles) this.stepMissile(m, dt);
    this.missiles = this.missiles.filter(m => m.life > 0);
    for (const f of this.flares) { // quadratic drag (terminal ~50 m/s), gravity and a little burning wobble
      f.life -= dt; f.t = (f.t || 0) + dt;
      const sp = f.vel.length();
      f.vel.multiplyScalar(1 / (1 + FLARE_CD * sp * dt)); f.vel.y -= 9.8 * dt;
      f.vel.x += Math.sin(f.t * 7 + f.ph) * 6 * dt; f.vel.z += Math.cos(f.t * 5.3 + f.ph) * 6 * dt;
      f.pos.addScaledVector(f.vel, dt);
    }
    this.flares = this.flares.filter(f => f.life > 0);
  }

  // ---------- sectors & score ----------
  updateSectors(dt) {
    this.sectorTick -= dt;
    if (this.sectorTick > 0) return;
    this.sectorTick = 1;
    this.sectorPoint++;
    SECTORS.forEach((s, i) => {
      let c = [0, 0];
      for (const p of this.planes) if (p.alive && p.pos.distanceToSquared(s) < 2800 * 2800) c[p.team]++;
      this.sectorOwn[i] = clamp(this.sectorOwn[i] + (c[0] - c[1]) * .03, -1, 1);
    });
    if (this.sectorPoint % 10 === 0) {
      this.sectorOwn.forEach(o => { if (o > .99) this.score[0]++; if (o < -.99) this.score[1]++; });
    }
  }

  popup(title, sub) { this.popups.push({ title, sub, t: 2.2 }); }
  keyName(id) { const c = this.binds[id]?.find(Boolean) ?? ''; return c.replace(/^Key|^Digit/, '').replace(/^Mouse(\d)$/, (_, n) => ['left click', 'middle click', 'right click'][n] ?? 'mouse ' + n); }
  toast(text, kind = '') { this.toastMsg = { text, kind, t: 2.5 }; }

  cycleTarget() {
    if (this.specTarget && !this.player.alive) { this.spectate(true); return; }
    const p = this.player;
    const list = this.planes.filter(e => e.team !== p.team && e.alive && e.pos.distanceTo(p.pos) < p.stats.radar * 1.6);
    if (!list.length) return;
    const fwd = tv1.copy(FWD).applyQuaternion(p.q);
    list.sort((a, b) => (tv2.copy(b.pos).sub(p.pos).normalize().dot(fwd)) - (tv3.copy(a.pos).sub(p.pos).normalize().dot(fwd)));
    const i = list.indexOf(p.target);
    p.target = list[(i + 1) % list.length]; p.lockT = 0; p.locked = false; p._manualT = this.time;
    sfx('click');
  }

  // Keep the current target while it is valid; when it is lost pick the enemy nearest the boresight (angle first,
  // distance second). If we are not locked and the target drifts far off the nose while another enemy sits in the
  // seeker cone, swap to that one (unless the pilot cycled targets manually a moment ago).
  autoTarget() {
    const p = this.player;
    const R = p.stats.radar * 1.6;
    const fwd = tv1.copy(FWD).applyQuaternion(p.q);
    const cur = p.target;
    const valid = cur?.alive && cur.pos.distanceTo(p.pos) < p.stats.radar * 1.8;
    let curOff = 180;
    if (valid) { const to = tv2.copy(cur.pos).sub(p.pos).normalize(); curOff = Math.acos(clamp(to.dot(fwd), -1, 1)) / D2R; }
    if (valid && (p.locked || p.lockT > 0 || curOff < 60 || this.time - (p._manualT ?? -99) < 4)) return;
    let best = null, bs = Infinity;
    for (const e of this.planes) {
      if (e.team === p.team || !e.alive) continue;
      const to = tv2.copy(e.pos).sub(p.pos); const d = to.length();
      if (d > R) continue;
      const off = Math.acos(clamp(to.divideScalar(d).dot(fwd), -1, 1)) / D2R;
      const sc = off + 12 * d / R;
      if (sc < bs) { bs = sc; best = e; }
    }
    if (valid && best) { // only swap a still-valid target for one that is genuinely in the seeker cone
      const bo = Math.acos(clamp(tv2.copy(best.pos).sub(p.pos).normalize().dot(fwd), -1, 1)) / D2R;
      if (bo > (p.stats.lockCone || 30)) return;
    }
    if (best && best !== p.target) { p.target = best; p.lockT = 0; p.locked = false; }
    else if (!best && !valid) { p.target = null; p.lockT = 0; p.locked = false; }
  }

  // ---------- main loop ----------
  update(dt) {
    dt = this.paused && !this.net ? 0 : Math.min(dt, 1 / 20); // (online matches never pause)
    const rawDt = this.rawDt = dt;
    this.stopCool -= rawDt;
    if (this.stopT > 0) { this.stopT = Math.max(0, this.stopT - rawDt); dt *= this.stopT > .15 ? .05 : 1 - .95 * (this.stopT / .15); }
    this.time += dt;
    const P = this.player;
    if (this.state === 'intro') { this.introT -= dt; if (this.introT <= 0 && this.isHost) { this.state = 'live'; this.toast(this.mode.intro(), 'sub'); } }
    if (this.state === 'live') { this.clock -= dt; if (this.isHost) this.mode.update(dt); else this.mode.clientUpdate?.(dt); }
    if (this.state === 'over') { this.overT -= dt; if (this.overT <= 0 && !this.ended) { this.ended = true; this.onEnd(this.results()); } }

    if (P.alive) this.playerControls(dt); else { P.ctl.fire = false; }
    this._mwarn = false; this._mwTTI = 99;
    for (const p of this.planes) {
      if (p.alive && !this.owned(p)) { // flown on another player's game: interpolated, guns are looks only
        this.netPlane(p, dt); this.gearStep(p, dt); p.invuln = Math.max(0, p.invuln - dt); p.flareT -= dt; this.stepCM(p, dt);
        if (this.state === 'live') this.fireGuns(p, dt);
        this.effects(p, dt);
      } else if (p.alive) {
        if (!p.isPlayer) { if (this.state !== 'intro') this.aiControl(p, dt); else { p.ctl.p = p.ctl.r = p.ctl.y = 0; } }
        p.invuln = Math.max(0, p.invuln - dt); p.flareT -= dt; p.ordT -= dt; this.stepCM(p, dt);
        this.regenAmmo(p, dt); if (p.human) this.service(p, dt); else this.airbase(p, dt);
        this.gearStep(p, dt);
        p.cloakT = Math.max(0, (p.cloakT || 0) - dt);
        if (p.flares < p.stats.cmCount) { p.flareRe = (p.flareRe || 0) + dt; if (p.flareRe > 15) { p.flareRe = 0; p.flares++; } }
        if (p.launchQ?.length) this.stepLaunches(p, dt); // (before fly: spawned and stepped in sync with the jet, like a direct shot)
        this.fly(p, dt);
        if (this.state === 'live') this.fireGuns(p, dt);
        this.effects(p, dt);
      } else if (p.dying > 0) {
        this.stepWreck(p, dt);
        if (this.owned(p) && this.state !== 'over' && this.mode.respawns(p)) { // the respawn clock runs while the wreck falls
          p.respawnT -= dt;
          if (p.respawnT <= 0 && p.dying > 0) this.explode(p, true);
        }
      } else if (this.state !== 'over' && this.owned(p) && this.mode.respawns(p)) {
        p.respawnT -= dt;
        if (p.respawnT <= 0) this.respawn(p);
      }
    }
    this.trackTarget(dt);
    if (P.alive) { this.autoTarget(); this.updateLock(P, dt); this.updateGroundLock(P, dt); if (P.groups[P.sel] === 'bomb' || (P.groups[P.sel] === 'gbu' && !P.gLocked)) this.ccip(P); }
    if (this.isHost) this.ground.update(dt, this); else this.ground.any = this.ground.units.some(u => u.alive);
    this.netTick(dt);
    if (this.state === 'live') this.collideAircraft(dt);
    this.updateProjectiles(dt);
    // render side: per-plane animation + event effects, missile bodies, burning flares
    for (const p of this.planes) this.fx.planeFx(p, dt);
    this.fx.missileFx(this.missiles, dt); this.fx.flareFx(this.flares, dt);
    this.updateCamera(dt);
    this.lod.update(this.planes, this.camera);
    this.world.update(dt, this.camera); this.world.setSectorOwn(this.mode.beacons(), i => this.mode.showBeacon(i)); this.mode.render(dt);
    this.groundView.update(dt, this.camera);
    this.fx.tracers(this.bullets, this.camera.position);
    this.fx.update(dt, this.camera);
    flightAudio(this);
    // threat audio: missile warning beeps faster as impact nears; RWR chirp while an enemy holds a lock on us
    const rwr0 = this._rwrAny; this._rwrAny = P.alive && (this.planes.some(e => e.alive && e.team !== P.team && e.target === P && e.locked) || this.ground.units.some(u => u.alive && u.target === P && u.locked));
    if (this._rwrAny && !rwr0) { sfx('rwrSpike'); this.say('spike'); }
    this.voiceWarnings();
    this._rwr = P.alive && !this._mwarn && (this.planes.some(e => e.alive && e.team !== P.team && e.target === P && e.locked) || this.ground.units.some(u => u.alive && u.target === P && u.locked));
    this._mwT = (this._mwT || 0) - dt;
    if (this._mwarn && P.alive) { if (this._mwT <= 0) { sfx('warn'); this._mwT = clamp(this._mwTTI * .1, .09, .35); } }
    else if (this._rwr && this._mwT <= 0) { sfx('rwr'); this._mwT = .9; }
    // boost speed lines ramp (drawn in the grade pass)
    const spT = this.anime && P.alive && P.boosting && this.camMode === 0 && !this.paused ? 1 : 0;
    this.post.speed += (spT - this.post.speed) * Math.min(1, rawDt * (spT ? 5 : 3));
    this.drawHUD(rawDt);
  }

  // A wingtip in world space. Variable-sweep wings (F-14): the tip swings round the glove pivot with the
  // panel (same angle as the rig, anim.js), so vortices and trails stay on the real tip.
  tipAt(p, wt, out) {
    out.copy(wt);
    const pv = p.info.sweepPivot, a = pv ? p.mesh.userData.rig?.st?.sw ?? 0 : 0;
    if (a) {
      const sx = Math.sign(wt.x) || 1, px = pv[0] * sx, pz = pv[1], dx = wt.x - px, dz = wt.z - pz, c = Math.cos(a), s = Math.sin(a) * sx;
      out.x = px + dx * c + dz * s; out.z = pz - dx * s + dz * c;
    }
    return out.applyQuaternion(p.q).add(p.pos);
  }
  effects(p, dt) {
    const near = this.camDist(p.pos) < 2500;
    if (!near) return;
    if (!this.anime) this.spray(p, dt);
    const g = Math.abs(p.rates.p) / p.stats.turn;
    // anime: team-coloured brush ribbons from the wingtips while boosting or pulling hard
    if (this.anime && (p.isPlayer || this.camDist(p.pos) < 1300)) {
      // (the player's own trails need some turn, or straight boosting draws two rails into the chase camera)
      const emit = ((p.boosting && (!p.isPlayer || g > .3)) || g > .55) && p.speed > p.stats.speed * .5;
      const pal = p.isPlayer ? 0 : p.team === this.player.team ? 1 : 2, w = (p.isPlayer ? .22 : .4) + .3 * Math.min(1, g);
      p.info.wingtips.forEach((wt, i) => this.fx.ribbons.feed(p.mesh.id * 4 + i, this.tipAt(p, wt, tv1), emit, pal, w, p.isPlayer && this.camMode === 0 ? .4 : .65));
    }
    // wingtip vapor under high G
    if (g > .55 && p.speed > p.stats.speed * .5 && (!this.anime || Math.random() < .35)) {
      for (const wt of p.info.wingtips) {
        const wp = this.tipAt(p, wt, tv1);
        this.fx.glow.emit(wp, tv2.copy(p.vel).multiplyScalar(.05), { life: .5 + g * .4, size: 1.4, grow: 1.5, c0: [.9, .95, 1, .6 * g], c1: [.8, .9, 1, 0] });
      }
    }
    // jet exhaust heat / prop exhaust
    if (p.ac.era === 'prop' && Math.random() < .5) {
      const ex = tv1.set(p.info.cockpit.x + .6, .1, p.info.cockpit.z + 2.5).applyQuaternion(p.q).add(p.pos);
      this.fx.smoke.emit(ex, tv2.copy(p.vel).multiplyScalar(.2), { life: .6, size: 1.6, grow: 4, c0: [.3, .3, .3, .25], c1: [.5, .5, .5, 0] });
    }
    // damage smoke / fire
    const hpf = p.hp / p.stats.hp;
    if (hpf < .55) {
      const pos = tv1.set(0, .3, -p.info.length * .2).applyQuaternion(p.q).add(p.pos);
      this.fx.smoke.emit(pos, tv2.copy(p.vel).multiplyScalar(.1), { life: 2.2, size: 4, grow: 10, c0: hpf < .3 ? [.1, .1, .1, .8] : [.6, .6, .6, .5], c1: [.5, .5, .5, 0] });
      if (hpf < .3) this.fx.glow.emit(pos, V(), { life: .15, size: 6, c0: [3, 1.5, .4, 1], c1: [1, .2, 0, 0] });
    }
    // anime shock ring when a jet goes through Mach 1 (its sound is in flightaudio.js), or a prop passes its top speed on boost
    const jet = p.ac.era === 'jet';
    if (!p._sonic && (jet ? machOf(p) >= 1 : p.boosting && p.speed > p.stats.speed * 1.08)) {
      p._sonic = true;
      const f = tv1.copy(FWD).applyQuaternion(p.q), r = tv2.copy(LEFT).applyQuaternion(p.q), u = tv3.copy(UP).applyQuaternion(p.q);
      for (let i = 0; i < 48; i++) {
        const a = i / 48 * Math.PI * 2;
        const dir = V().addScaledVector(r, Math.cos(a)).addScaledVector(u, Math.sin(a));
        this.fx.glow.emit(V().copy(p.pos).addScaledVector(f, -p.info.length * .2), dir.multiplyScalar(60).addScaledVector(p.vel, .7), { life: .6, size: 5, grow: 8, drag: 2, c0: [1.4, 1.6, 2, .8], c1: [1, 1, 1, 0] });
      }
      if (p.isPlayer) { this.camShake = Math.max(this.camShake, .25); }
    }
    if (jet ? machOf(p) < .95 : p.speed < p.stats.speed * .98) p._sonic = false;
    // boosting prop gets glowing exhaust
    // (afterburner glow now lives in the plume shader, see fx.updateFlame)
  }

  // Realistic look: what a low pass or a rolling wheel throws up (water off the sea and wet ground, dust off dry
  // ground) and, in wet air, vapour over the wings in a hard pull. Looks only.
  spray(p, dt) {
    const W = this.world, wet = W.wx.wet, gy = W.height(p.pos.x, p.pos.z), sea = gy < -.5, base = Math.max(0, gy), agl = p.pos.y - base, k = p.isPlayer ? 1 : .35;
    const roll = p.landed && p.speed > 12, low = !p.landed && agl < 26 && p.speed > 50;
    const n = q => Math.floor(q * k * dt + Math.random());
    if (low || (roll && wet)) {
      const s = roll ? Math.min(1, p.speed / 60) : (1 - agl / 26) * Math.min(1, p.speed / 140), f = tv1.copy(p.vel).setY(0), sp = f.length() || 1; f.multiplyScalar(1 / sp);
      if (!sea && !wet) W.groundColor(p.pos.x, p.pos.z, this._gc ??= new THREE.Color());
      const c = sea ? [.86, .92, .96] : wet ? [.66, .72, .78] : [this._gc.r * 1.1 + .1, this._gc.g * 1.1 + .1, this._gc.b * 1.1 + .1];
      const wide = roll ? 1.6 : 2.5 + p.info.length * .28;
      for (let i = n((roll ? 130 : sea ? 1100 : wet ? 650 : 450) * s); i > 0; i--) {
        const side = (Math.random() < .5 ? -1 : 1) * (roll ? 1 : Math.random()) * wide, back = Math.random() * sp * dt + p.info.length * (roll ? .1 : Math.random() * .7);
        const at = tv2.set(p.pos.x - f.x * back - f.z * side, roll ? p.pos.y - p.gearH + .3 : base + .3 + agl * .75 * Math.random() * Math.random(), p.pos.z - f.z * back + f.x * side);
        this.fx.mist.emit(at, tv3.set(f.x * sp * (roll ? .3 : .68) - f.z * side * 1.5 + (Math.random() - .5) * 5, (roll ? 3 : 7) + Math.random() * (sea ? 15 : 7) * s, f.z * sp * (roll ? .3 : .68) + f.x * side * 1.5 + (Math.random() - .5) * 5),
          { life: roll ? .7 + Math.random() * .9 : .35 + Math.random() * .8, size: roll ? .7 : 1 + Math.random() * 1.6, grow: roll ? 4.5 : 5 + Math.random() * 11, drag: roll ? 1.3 : .8, grav: sea || wet ? 9 : 1.5, c0: [...c, (roll ? .3 : sea ? .42 : .24) * (.4 + .6 * s)], c1: [...c, 0] });
      }
    }
    const g = Math.abs(p.gLoad ?? 1);
    if (wet > .5 && g > 4 && p.speed > 70) for (let i = n(150 * Math.min(1, (g - 4) / 3)); i > 0; i--) {
      const wt = p.info.wingtips[i & 1]; if (!wt) break;
      const at = this.tipAt(p, tv2.copy(wt).multiplyScalar(.15 + Math.random() * .75).setZ(wt.z + p.info.length * .06 * Math.random()), tv1); at.addScaledVector(tv2.copy(UP).applyQuaternion(p.q), .35);
      this.fx.smoke.emit(at, tv3.copy(p.vel).multiplyScalar(.82), { life: .1 + Math.random() * .12, size: 1.1, grow: 9, c0: [.92, .95, 1, .3], c1: [.92, .95, 1, 0] });
    }
  }

  // Move q toward target: pitch/yaw ("swing") by fraction as, roll about the nose ("twist") by fraction ar.
  _camFollow(q, target, as, ar) {
    const e = this._ce || (this._ce = new THREE.Quaternion()), tw = this._ctw || (this._ctw = new THREE.Quaternion());
    const sw = this._csw || (this._csw = new THREE.Quaternion()), I = this._cid || (this._cid = new THREE.Quaternion());
    e.copy(q).invert().multiply(target);
    if (e.w < 0) e.set(-e.x, -e.y, -e.z, -e.w);
    const n = Math.hypot(e.z, e.w);
    if (n < 1e-6) tw.identity(); else tw.set(0, 0, e.z / n, e.w / n);
    const ti = this._cti || (this._cti = new THREE.Quaternion());
    sw.copy(e).multiply(ti.copy(tw).invert());
    q.multiply(ti.copy(I).slerp(sw, as)).multiply(sw.copy(I).slerp(tw, ar)).normalize();
  }

  updateCamera(dt) {
    const spec = this.spectate(), P = spec || this.player, cam = this.camera;
    if (spec) this._recenter = .5; // spectating: the view swings round behind the followed jet
    const len = P.info.length;
    if (this.debugCam) { this.debugCam(cam, P); return; }
    let fovT = 62 + (P.boosting ? 12 : 0) + clamp((P.speed / P.stats.speed - .8) * 20, 0, 8);
    if (this.held('zoom')) fovT = 30;
    if (this.state === 'over' || (!P.alive && P.dying <= 0)) {
      // orbit wreck / end
      this._orb = (this._orb || 0) + dt * .25;
      const c = P.pos;
      tv1.set(Math.sin(this._orb) * 90, 30, Math.cos(this._orb) * 90).add(c);
      cam.position.lerp(tv1, Math.min(1, dt * 2));
      cam.up.set(0, 1, 0);
      cam.lookAt(c);
      this._camInit = false; // snap behind the jet again on respawn
    } else {
      // Free look (E right, Q left, Z up, X down, or the touch look pad): orbits the view only, never the controls.
      const k = this.keys, T = this.setup.touch;
      let lx = (this.held('lookR') ? 1 : 0) - (this.held('lookL') ? 1 : 0), ly = (this.held('lookU') ? 1 : 0) - (this.held('lookD') ? 1 : 0);
      if (T) { lx += T.lookX || 0; ly += T.lookY || 0; }
      lx = clamp(lx, -1, 1); ly = clamp(ly, -1, 1);
      const lk = 1 - Math.exp(-CAM.look * dt);
      this.lookYaw = (this.lookYaw || 0) + (lx * CAM.lookYaw - (this.lookYaw || 0)) * lk;
      this.lookPitch = (this.lookPitch || 0) + (ly * CAM.lookPitch - (this.lookPitch || 0)) * lk;
      // look right = rotate about the jet's up axis toward its right (-X); look up = rotate about +X toward +Y
      const lq = this._lq || (this._lq = new THREE.Quaternion());
      lq.setFromAxisAngle(UP, -this.lookYaw).multiply(tq.setFromAxisAngle(LEFT, -this.lookPitch));
      if (!this._camInit) { this._cq = P.q.clone(); this._cq1 = P.q.clone(); this._camInit = true; this._camInitId = (this._camInitId || 0) + 1; }
      if (this.camMode === 1 && !spec) {
        // cockpit: the seat is part of the jet, so only the head turns
        this._cq.copy(P.q); this._cq1.copy(P.q);
        cam.position.copy(tv1.copy(P.info.cockpit).add(tv2.set(0, .15, .6))).applyQuaternion(P.q).add(P.pos);
        cam.quaternion.copy(P.q).multiply(lq).multiply(tq.setFromAxisAngle(UP, Math.PI));
        fovT = 70;
      } else {
        // Fixed chase camera: it rides along behind the jet's position but never rotates with the jet.
        // Its direction (yaw/pitch, horizon always level) only changes with free look (hold F + mouse),
        // the look keys / touch look pad (temporary), or Recentre (H), which swings it back behind the nose.
        // (mouse aim follows the flight path, which is smoother than the nose: no bobbing with angle of attack)
        const nf = this.aim && !spec && P.speed > 40 ? tv2.copy(P.vel).normalize() : tv2.copy(FWD).applyQuaternion(P.q);
        const nYaw = Math.atan2(nf.x, nf.z), nPitch = -Math.asin(clamp(nf.y, -1, 1));
        if (this.camYaw == null || this._camFixInit !== this._camInitId) {
          this.camYaw = nYaw; this.camPitch = nPitch; this._camFixInit = this._camInitId;
        }
        if (this.aim && !spec) {
          if (this.aimYaw == null || this._aimInit !== this._camInitId) { this.aimYaw = nYaw; this.aimPitch = nPitch; this._aimInit = this._camInitId; }
          // free look: hold to glance (eases back on release); a quick tap locks the view where you leave it,
          // so the mouse keeps orbiting the camera while the jet holds its course (tap again or Recentre to unlock)
          const fl = this.held('freelook'), now = performance.now();
          if (fl && !this._flWas) this._flT = now;
          if (!fl && this._flWas && now - this._flT < 250) { // a quick tap
            // locking takes a double tap (a stray single tap used to leave the mouse stuck looking around);
            // when locked, one tap hands the mouse back to the jet
            if (this._lookLock) { this._lookLock = false; this.toast('Mouse flies the jet again', 'sub'); }
            else if (now - (this._flTap ?? -1e9) < 450) { this._lookLock = true; this._flTap = -1e9; this.toast(`View locked: the mouse looks around · tap ${this.keyName('freelook')} or press ${this.keyName('recenter')} to fly with the mouse`, 'sub'); }
            else this._flTap = now;
          }
          this._flWas = fl;
          if (!fl && !this._lookLock) { const r = Math.exp(-8 * dt); this.lookOffY *= r; this.lookOffP *= r; }
          // the chase camera follows the jet, leading part of the way toward the aim point, and eases there (no
          // more snapping to every mouse movement); hands off, the jet reaches the aim point and the view settles
          // straight behind it with the wings level
          let ny = nYaw, np = nPitch; const y2 = wrapPI(nYaw + Math.PI), p2 = wrapPI(Math.PI - nPitch);
          if (Math.abs(wrapPI(y2 - this.aimYaw)) + Math.abs(wrapPI(p2 - this.aimPitch)) < Math.abs(wrapPI(ny - this.aimYaw)) + Math.abs(wrapPI(np - this.aimPitch))) { ny = y2; np = p2; }
          const ty = ny + clamp(wrapPI(this.aimYaw - ny) * CAM_LEAD, -CAM_LEAD_MAX, CAM_LEAD_MAX);
          const tp = np + clamp(wrapPI(this.aimPitch - np) * CAM_LEAD, -CAM_LEAD_MAX, CAM_LEAD_MAX);
          if (this._csInit !== this._camInitId) { this._csY = ty; this._csP = tp; this._csInit = this._camInitId; }
          // while a flight key is held the camera lags well behind, so you see the nose swing across the screen
          // (direct control, as in War Thunder); it catches up once you let go
          const ke = 1 - Math.exp(-(this._keyHeld ? 1.2 : CAM_EASE) * dt);
          this._csY += wrapPI(ty - this._csY) * ke; this._csP += wrapPI(tp - this._csP) * ke;
          this.camYaw = this._csY + this.lookOffY; this.camPitch = this._csP + this.lookOffP;
        }
        if (this._recenter > 0) {
          this._recenter -= dt;
          const k = this._recenter > 0 ? 1 - Math.exp(-10 * dt) : 1;
          let dy = nYaw - this.camYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          this.camYaw += dy * k; this.camPitch += (nPitch - this.camPitch) * k;
        }
        const back = len * 1.25 + 6, up = len * .3 + 2;
        this._ce ||= new THREE.Euler();
        // look back (hold): swing the view round behind the jet; it eases back on release
        this._lb = (this._lb || 0) + ((this.held('lookBack') ? Math.PI : 0) - (this._lb || 0)) * (1 - Math.exp(-9 * dt));
        // lean: in a hard turn the view rolls part of the way with the jet (up to CAM_LEAN of its bank, faded in
        // with the G and out near the vertical), so a hard banked pull doesn't look like the jet crabbing sideways
        // across a level screen; it eases in and out smoothly and is off over the top of a loop
        { let want = 0;
          if (this.aim && !spec && P.alive && !this._lb) {
            this._cq.setFromEuler(this._ce.set(this.camPitch, this.camYaw, 0, 'YXZ'));
            const ju = tv1.set(0, 1, 0).applyQuaternion(P.q), cr = tv2.set(1, 0, 0).applyQuaternion(this._cq), cu = tv3.set(0, 1, 0).applyQuaternion(this._cq);
            const rel = Math.atan2(ju.dot(cr), ju.dot(cu)), gk = clamp(((P.gLoad ?? 1) - 2) / 4, 0, 1), vk = clamp((1.05 - Math.abs(this.camPitch)) / .35, 0, 1);
            if (Math.abs(rel) < 1.9) want = clamp(rel * CAM_LEAN * gk * vk, -.5, .5);
          }
          this._lean = (this._lean || 0) + (want - (this._lean || 0)) * (1 - Math.exp(-2.5 * dt)); }
        this._cq.setFromEuler(this._ce.set(this.camPitch * Math.cos(this._lb), this.camYaw + this._lb, this._lean, 'YXZ'));
        const R = tq2.copy(this._cq).multiply(lq);
        cam.position.copy(tv1.set(0, up, -back).applyQuaternion(R).add(P.pos));
        const gy = this.world.height(cam.position.x, cam.position.z) + 3;
        if (cam.position.y < gy) cam.position.y = gy;
        // slight nose-down tilt so the jet sits just under the reticle, as before
        const tilt = Math.atan2(up - len * .1, back + 40);
        cam.quaternion.copy(R).multiply(tq.setFromAxisAngle(LEFT, tilt)).multiply(tq.setFromAxisAngle(UP, Math.PI));
      }
    }
    if (this.camShake > 0) {
      this.camShake = Math.max(0, this.camShake - dt * 1.5);
      cam.position.add(tv1.randomDirection().multiplyScalar(this.camShake * 1.5));
    }
    if (this.bump) {
      // directional bump toward the strike, sampled at 24 fps for an animated (stepped) feel
      const b = this.bump; b.t += this.rawDt ?? dt;
      const f = Math.floor(b.t * 24) / 24 / .3;
      if (f >= 1) this.bump = null;
      else cam.position.addScaledVector(b.dir, b.amp * 2.2 * Math.sin(Math.min(1, f * 3) * Math.PI / 2) * (1 - f) ** 2);
    }
    cam.fov += (fovT - cam.fov) * Math.min(1, dt * 3);
    cam.updateProjectionMatrix();
    const Pl = this.player;
    Pl.mesh.visible = Pl.alive || Pl.dying > 0 ? this.camMode !== 1 || !Pl.alive || !!spec : false;
  }

  // cockpit voice: language follows the jet's HUD (Russian cockpits speak Russian when a Russian voice is installed)
  say(k) { callout(k, !!(this.hudS?.cyr)); }
  // flight-condition callouts for the player: ground proximity, stall, leaving the combat area
  voiceWarnings() {
    const P = this.player;
    if (!P?.alive || P.landed || this.paused) { if (P && !P.alive) hush(); return; }
    const agl = P.pos.y - this.world.height(P.pos.x, P.pos.z), vy = P.vel.y;
    const approach = P.gearCmd && P.speed < 110; // a deliberate landing is not a warning
    if (!approach && !(P.nozT > .2)) {
      if (vy < -4 && agl + vy * 4.5 < 20) this.say('pullUp');
      else if (agl < 120 && vy < -2) this.say('altitude');
    }
    if (P.stalled) this.say('stall');
    if (P.outside) this.say('area');
  }
  // A mode objective (the escort's bomber) is always marked: a diamond with name, health and range on screen,
  // or an arrow on the screen edge pointing the way when it is off screen or behind you.
  drawObjective(c, W, H, ob, P) {
    const s = this.project(ob.pos), d = ob.pos.distanceTo(P.pos), G = '#7dffb0', km = d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(1)} km`;
    const m = 46, on = !s.behind && s.x > m && s.x < W - m && s.y > m && s.y < H - m;
    c.save(); c.textAlign = 'center'; c.font = '700 12px "Chakra Petch",system-ui'; c.lineWidth = 2;
    c.strokeStyle = G; c.fillStyle = G; c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 4;
    if (on) {
      const r = clamp(2400 / Math.max(d, 1) * 6, 10, 26);
      c.beginPath(); c.moveTo(s.x, s.y - r); c.lineTo(s.x + r, s.y); c.lineTo(s.x, s.y + r); c.lineTo(s.x - r, s.y); c.closePath(); c.stroke();
      c.fillText(`${ob.label} · ${ob.sub}`, s.x, s.y - r - 8);
      c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(s.x - 22, s.y + r + 6, 44, 4); c.fillStyle = ob.hp > .5 ? G : ob.hp > .25 ? '#ffd34d' : '#ff4d5e'; c.fillRect(s.x - 22, s.y + r + 6, 44 * clamp(ob.hp, 0, 1), 4);
      c.fillStyle = G; c.fillText(km, s.x, s.y + r + 24);
    } else {
      // direction on screen: from the centre toward the projected point (mirrored when it is behind the camera)
      let dx = s.x - W / 2, dy = s.y - H / 2; if (s.behind) { dx = -dx; dy = -dy; if (Math.abs(dy) < 1 && Math.abs(dx) < 1) dy = 1; }
      // ride a box inside the screen that stays clear of the top panel and the radar / status corners
      const x0 = 150, x1 = W - 150, y0 = 140, y1 = H - 260, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const a = Math.atan2(dy, dx), k = Math.min((x1 - cx) / Math.abs(Math.cos(a) || 1e-6), (y1 - cy) / Math.abs(Math.sin(a) || 1e-6));
      const x = cx + Math.cos(a) * k, y = cy + Math.sin(a) * k;
      c.translate(x, y); c.rotate(a);
      c.beginPath(); c.moveTo(16, 0); c.lineTo(-8, -11); c.lineTo(-3, 0); c.lineTo(-8, 11); c.closePath(); c.fill();
      c.rotate(-a);
      const ty = y < cy ? 28 : -40;
      c.fillText(ob.label, 0, ty); c.font = '600 11px "Chakra Petch",system-ui'; c.fillText(`${ob.sub} · ${km}`, 0, ty + 14);
    }
    c.restore();
  }
  finish() {
    if (this.state === 'over') return;
    this.state = 'over'; this.overT = 4.5;
    const t = this.player.team; this.win = this.mode.won?.() ?? (this.score[t] > this.score[1 - t] || (this.score[t] === this.score[1 - t] && this.stats.kills > 0));
    this.medals.final({ win: this.win, kills: this.stats.kills, deaths: this.stats.deaths, topKills: Math.max(0, ...this.planes.filter(q => q !== this.player).map(q => q.kills || 0)) });
    engineSound(false);
    if (document.pointerLockElement) document.exitPointerLock();
  }

  results(abandoned = false) {
    const xp = { complete: abandoned ? 0 : XP_RULES.complete, kills: this.stats.kills * XP_RULES.kill, assists: this.stats.assists * XP_RULES.assist };
    xp.total = xp.complete + xp.kills + xp.assists;
    const base = this.win ? MONEY_BASE.win : MONEY_BASE.loss;
    if (this.stats.caps) { xp.caps = this.stats.caps * 50; xp.total += xp.caps; }
    if (this.stats.ground) { xp.ground = this.stats.ground * XP_GROUND; xp.total += xp.ground; }
    const md = this.medals.summary(); if (md.xp) { xp.medals = md.xp; xp.total += md.xp; }
    return { medals: md.list, win: !!this.win, abandoned, mode: this.mode.id, modeLine: this.mode.resultLine(), score: [...this.score], ...this.stats, board: { rows: boardRows(this.planes), mine: detail(this.player) }, xp, base, money: Math.round(base * xp.total / 100) };
  }

  // ---------- HUD ----------
  project(pos) {
    const v = tv1.copy(pos).project(this.camera);
    const behind = tv2.copy(pos).sub(this.camera.position).dot(tv3.set(0, 0, -1).applyQuaternion(this.camera.quaternion)) < 0;
    return { x: (v.x * .5 + .5) * this.W, y: (-v.y * .5 + .5) * this.H, behind };
  }

  drawHUD(dt) {
    const c = this.ctx, dpr = Math.min(devicePixelRatio, 2);
    if (this.hud.width !== Math.round(view.w * dpr) || this.hud.height !== Math.round(view.h * dpr)) { this.hud.width = Math.round(view.w * dpr); this.hud.height = Math.round(view.h * dpr); }
    // scale the whole HUD down on small screens; draw in logical units
    const k = clamp(Math.min(view.w, view.h) / 760, .5, 1);
    const W = view.w / k, H = view.h / k;
    this.W = W; this.H = H; this.touchUI = !!this.setup.touch; this.hudK = k;
    c.setTransform(dpr * k, 0, 0, dpr * k, 0, 0); this._hudS = dpr * k;
    c.clearRect(0, 0, W, H);
    const P = this.player;
    const G = '#7dffb0', R = '#ff4d5e', B = '#5fb4ff', Y = '#ffd34d';
    c.lineWidth = 1.6; c.font = '600 12px "Chakra Petch", system-ui'; c.textBaseline = 'middle'; c.shadowColor = 'rgba(0,6,14,.9)'; c.shadowBlur = 5;

    // speed lines when boosting
    if (P.alive && P.boosting && this.camMode === 0 && !this.anime) {
      c.save(); c.strokeStyle = 'rgba(255,255,255,.18)'; c.lineWidth = 2;
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * 6.283, r0 = Math.min(W, H) * (.35 + Math.random() * .3), r1 = r0 + 60 + Math.random() * 160;
        c.beginPath(); c.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0); c.lineTo(W / 2 + Math.cos(a) * r1, H / 2 + Math.sin(a) * r1); c.stroke();
      }
      c.restore();
    }
    if (this.focus) this.drawFocus(c, W, H, dt);
    if (this.hitFlash > 0) {
      this.hitFlash -= dt;
      const g = c.createRadialGradient(W / 2, H / 2, H * .3, W / 2, H / 2, H * .8);
      g.addColorStop(0, 'rgba(255,0,0,0)'); g.addColorStop(1, `rgba(255,30,30,${this.hitFlash * .7})`);
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    }

    if (P.alive) {
      if (this.aim && this.aimYaw != null) { // mouse-aim marker: where the jet is being flown to
        const cp = Math.cos(this.aimPitch), m = this.project(tv1.set(Math.sin(this.aimYaw) * cp, -Math.sin(this.aimPitch), Math.cos(this.aimYaw) * cp).multiplyScalar(2000).add(P.pos));
        if (!m.behind) { c.save(); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 1.6; c.beginPath(); c.arc(m.x, m.y, 9, 0, 7); c.stroke(); c.beginPath(); c.arc(m.x, m.y, 1.5, 0, 7); c.fillStyle = '#fff'; c.fill(); c.restore(); }
      }
      const fwd = V().copy(FWD).applyQuaternion(P.q);
      const S = this.styleOf(P); this._hudDt = dt;
      // the gun cross is drawn at the target's distance when one is in gun range, so it lines up with the lead ring
      const tg = P.target?.alive && P.target.pos.distanceTo(P.pos);
      this.gunD = (this.gunD ?? 600) + (clamp(tg && tg < P.stats.pipRange ? tg : 600, 150, 1500) - (this.gunD ?? 600)) * Math.min(1, dt * 5);
      const bs = this.flightHUD(c, W, H, P, fwd, S);
      // at the gun cross, or mid-screen when looking elsewhere
      if (this.hitMark) { const on = bs.x > 0 && bs.x < W && bs.y > 0 && bs.y < H; if (!drawHitMark(c, on ? bs.x : W / 2, on ? bs.y : H / 2, this.hitMark, dt)) this.hitMark = null; }
      // ground ahead: less than 40 m of clearance along the flight path within 2.5 s, unless landing or hovering
      const clr = t => P.pos.y + P.vel.y * t - this.world.height(P.pos.x + P.vel.x * t, P.pos.z + P.vel.z * t);
      if (!P.landed && !P.gearCmd && !this.inHover(P) && Math.min(clr(0), clr(1.2), clr(2.5)) < 40) this.blink(c, 'PULL UP', W / 2, H / 2 + 120, R);
      if (P.outside) this.blink(c, 'RETURN TO COMBAT AREA', W / 2, H / 2 - 140, Y);
    }

    // aircraft markers
    c.textAlign = 'center';
    const radar = P.stats.radar * 1.6;
    for (const e of this.planes) {
      if (e === P || !e.alive || (e.vip && this.mode.objective)) continue; // the VIP gets its own marker
      const d = e.pos.distanceTo(P.pos);
      const ally = e.team === P.team;
      if (d > (ally ? 3000 : radar)) continue;
      const s = this.project(e.pos);
      if (s.behind || s.x < -50 || s.x > W + 50 || s.y < -50 || s.y > H + 50) continue;
      const isT = e === P.target;
      const sz = clamp(1600 / d * 6, 9, 28);
      c.strokeStyle = ally ? B : R; c.fillStyle = ally ? B : R;
      if (ally) {
        c.beginPath(); c.moveTo(s.x, s.y - sz * .5 - 6); c.lineTo(s.x - 5, s.y - sz * .5 - 14); c.lineTo(s.x + 5, s.y - sz * .5 - 14); c.closePath(); c.fill();
        if (d < 1500) c.fillText(e.name, s.x, s.y - sz * .5 - 24);
      } else {
        c.lineWidth = isT ? 2.2 : 1.4;
        const b = sz;
        c.beginPath();
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { c.moveTo(s.x + sx * b, s.y + sy * b * .6); c.lineTo(s.x + sx * b, s.y + sy * b); c.lineTo(s.x + sx * b * .6, s.y + sy * b); }
        c.stroke();
        c.fillText(`${(d / 1000).toFixed(1)}`, s.x, s.y + b + 10);
        if (this.time - (e.barT ?? -9) < 4) { // health bar on aircraft the player has just hit
          const f = clamp(e.hp / e.stats.hp, 0, 1), y = s.y - b - (isT ? 28 : 12);
          c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(s.x - 27, y, 54, 7); c.fillStyle = f > .5 ? '#fff' : f > .25 ? Y : R; c.fillRect(s.x - 26, y + 1, 52 * f, 5); c.fillStyle = R;
        }
        if (isT) {
          c.fillText(e.name.toUpperCase(), s.x, s.y - b - 10);
          if (P.ac.era === 'jet') this.drawLockBox(c, s, b, d);
          // gun lead sight: put the gun cross on this ring and fire. It fills in when the shot is on.
          if (P.alive && d < P.stats.pipRange) {
            const dir = tv2, tof = leadSolve(mv1.copy(e.pos).sub(P.pos), mv2.copy(e.vel).sub(P.vel), this.gunTrack?.t === e ? this.gunTrack.a : mv3.set(0, 0, 0), P.ac.era === 'jet' ? 1050 : 850, dir);
            const on = dir.angleTo(mv3.copy(FWD).applyQuaternion(P.q)) * d < hitRadius(e.info.length, true, d);
            const lead = this.project(mv3.copy(P.pos).addScaledVector(dir, this.gunD));
            if (!lead.behind && tof < (P.ac.era === 'jet' ? 1.3 : 1.2)) {
              c.strokeStyle = c.fillStyle = Y; c.globalAlpha = .45; c.lineWidth = 1.2; c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(lead.x, lead.y); c.stroke();
              c.globalAlpha = 1; c.lineWidth = on ? 3 : 1.8; const r = on ? 11 : 9;
              c.beginPath(); c.arc(lead.x, lead.y, r, 0, 7); c.moveTo(lead.x - r - 7, lead.y); c.lineTo(lead.x - r, lead.y); c.moveTo(lead.x + r, lead.y); c.lineTo(lead.x + r + 7, lead.y); c.stroke();
              if (on) { c.beginPath(); c.arc(lead.x, lead.y, 4, 0, 7); c.fill(); }
            }
          }
        }
      }
    }
    c.lineWidth = 1.6;
    const ob = P.alive && this.mode.objective?.(); if (ob) this.drawObjective(c, W, H, ob, P);
    // seeker cone, off-screen target cue, incoming-missile and RWR warnings
    if (P.alive) this.drawWeaponsHUD(c, W, H);

    // status, squad and score panels only change with their state: cached bitmaps (see hudPanel)
    const sx = 24, sy = this.touchUI ? 124 : H - 24;
    this.hudPanel(c, 'status', this.statusKey(), sx, sy - 96, 250, 96, g => this.drawStatus(g, sx, sy));
    if (this.touchUI) { this.drawRadar(c, W - 120, 120, 100); this.drawFeed(c, W, 240); }
    else { this.drawRadar(c, W - 130, H - 130, 105); this.drawFeed(c, W); this.hudPanel(c, 'squad', this.squadKey(), 24, 20, 220, 118, g => this.drawSquad(g)); }
    this.hudPanel(c, 'top', this.mode.id + this.mode.topKey(), W / 2 - 170, 70, 340, 50, g => this.mode.drawTop(g, W));
    this.mode.playerHUD?.(c, W, H);
    if (this.mapOpen) this.drawFullMap(c, W, H);
    else if (this.held('board')) this.hudPanel(c, 'board', boardKey(this.planes) + W + 'x' + H, 0, 0, W, H, g => drawBoard(g, W, H, this.planes, this.player));
    // popups
    let py = H * .62;
    for (const pp of this.popups) {
      pp.t -= dt;
      const a = clamp(pp.t / .4, 0, 1), sl = clamp((2.2 - pp.t) * 6, 0, 1);
      c.save(); c.globalAlpha = a; c.translate(W / 2 + (1 - sl) * 80, py); c.transform(1, 0, -.25, 1, 0, 0);
      c.font = '700 30px "Chakra Petch",system-ui'; c.textAlign = 'center'; c.fillStyle = '#fff';
      c.shadowColor = '#ff3b6b'; c.shadowBlur = 18; c.fillText(pp.title, 0, 0); c.shadowBlur = 0;
      c.font = '700 18px "Chakra Petch",system-ui'; c.fillStyle = Y; c.fillText(pp.sub, 0, 28);
      c.restore(); py += 64;
    }
    this.popups = this.popups.filter(p => p.t > 0);
    // medal pop-up: one at a time, top centre under the score panel (medals.js)
    const mp = this.medalPops[0];
    if (mp) {
      if (!mp.played) { mp.played = true; sfx('medal'); }
      mp.t -= dt * (this.medalPops.length > 2 ? 1.6 : 1); // a burst of medals moves along faster
      const a = clamp(mp.t / .35, 0, 1) * clamp((2.4 - mp.t) * 5, 0, 1), sc = 1 + .25 * clamp(1 - (2.4 - mp.t) * 4, 0, 1), s = 54;
      c.save(); c.globalAlpha = a; c.translate(W / 2, Math.max(150, H * .24)); c.scale(sc, sc);
      c.font = '800 24px "Chakra Petch",system-ui'; const tw = c.measureText(mp.m.name.toUpperCase()).width;
      c.font = '600 13px "Chakra Petch",system-ui'; const dw = c.measureText(mp.m.desc).width;
      const bw = s + 26 + Math.max(tw, dw, 90), x0 = -bw / 2;
      c.fillStyle = 'rgba(8,12,22,.72)'; c.strokeStyle = { gold: '#f2b81c', silver: '#c9d3dc', bronze: '#d08a4a' }[mp.m.tier]; c.lineWidth = 1.5;
      c.beginPath(); c.roundRect(x0 - 10, -12, bw + 20, s * 1.35 + 14, 10); c.fill(); c.stroke();
      drawMedal(c, mp.m, x0, -6, s);
      c.textAlign = 'left'; c.fillStyle = '#fff'; c.font = '800 24px "Chakra Petch",system-ui'; c.shadowColor = c.strokeStyle; c.shadowBlur = 12;
      c.fillText(mp.m.name.toUpperCase(), x0 + s + 14, 22); c.shadowBlur = 0;
      c.font = '600 13px "Chakra Petch",system-ui'; c.fillStyle = 'rgba(220,230,240,.85)'; c.fillText(mp.m.desc, x0 + s + 14, 42);
      c.font = '800 16px "Chakra Petch",system-ui'; c.fillStyle = Y; c.fillText(`MEDAL · +${mp.m.xp} XP`, x0 + s + 14, 64);
      c.restore();
      if (mp.t <= 0) this.medalPops.shift();
    }
    if (this.toastMsg && this.toastMsg.t > 0) {
      this.toastMsg.t -= dt;
      c.save(); c.globalAlpha = clamp(this.toastMsg.t, 0, 1); c.font = '700 20px "Chakra Petch",system-ui'; c.textAlign = 'center';
      c.fillStyle = this.toastMsg.kind === 'bad' ? R : this.toastMsg.kind === 'sub' ? Y : '#fff'; this.note(c, this.toastMsg.text, W / 2, this.touchUI ? H - 90 : this.scaleTop() ? H * .35 : H * .18); c.restore();
    }
    // intro / respawn / end overlays
    c.textAlign = 'center';
    if (this.state === 'intro') {
      c.save(); c.font = '800 54px "Chakra Petch",system-ui'; c.fillStyle = '#fff'; c.shadowColor = '#3fa9ff'; c.shadowBlur = 24;
      c.transform(1, 0, -.2, 1, 0, 0); c.fillText(this.introT > 1 ? Math.ceil(this.introT - 1) : 'ENGAGE', W / 2 + H * .08, H * .38); c.restore();
      c.font = '600 16px "Chakra Petch",system-ui'; c.fillStyle = '#cfe8ff';
      c.fillText(this.mode.introLine(P), W / 2, H * .38 + 50);
    }
    if (!P.alive && this.state !== 'over') {
      c.font = '700 22px "Chakra Petch",system-ui'; c.fillStyle = '#fff';
      c.fillText(this.mode.deadLine(P), W / 2, H * (this.specTarget ? .86 : .72));
    }
    if (this.state === 'over') {
      c.save(); c.fillStyle = 'rgba(5,10,20,.35)'; c.fillRect(0, H * .36, W, 120);
      c.font = '800 56px "Chakra Petch",system-ui'; c.fillStyle = this.win ? '#9fe0ff' : '#ff8a8a'; c.shadowColor = this.win ? '#3fa9ff' : '#ff3b3b'; c.shadowBlur = 30;
      c.fillText(this.win ? 'MISSION COMPLETE' : 'MISSION FAILED', W / 2, H * .36 + 60); c.restore();
    }
  }

  // Lock symbology on the on-screen target: a seeker diamond that closes in while the lock builds, then a solid
  // red diamond and ring once locked, plus weapon, range cue and time-to-impact of our own missiles.
  // Tapered wedge focus lines converging on the kill point, regenerated on twos, fading over ~0.3 s.
  drawFocus(c, W, H, dt) {
    const F = this.focus;
    F.t -= dt; if (F.t <= 0) { this.focus = null; return; }
    if (!F.lines || (F.fr++ & 1) === 0) {
      F.lines = [];
      for (let i = 0; i < 38; i++) F.lines.push([Math.random() * 6.283, 70 + Math.random() * 120, .008 + Math.random() * .018, Math.random() < .3]);
    }
    const R = Math.hypot(W, H), a = Math.min(1, F.t / .32);
    c.save(); c.shadowBlur = 0;
    for (const [ang, r0, wa, dark] of F.lines) {
      c.fillStyle = dark ? `rgba(14,8,26,${.45 * a})` : `rgba(255,250,240,${.55 * a})`;
      c.beginPath();
      c.moveTo(F.x + Math.cos(ang) * r0, F.y + Math.sin(ang) * r0);
      c.lineTo(F.x + Math.cos(ang - wa) * R, F.y + Math.sin(ang - wa) * R);
      c.lineTo(F.x + Math.cos(ang + wa) * R, F.y + Math.sin(ang + wa) * R);
      c.closePath(); c.fill();
    }
    c.restore();
  }

  drawLockBox(c, s, b, d) {
    const P = this.player, w = P.lockW, R = '#ff4d5e', Y = '#ffd34d', G = '#7dffb0';
    if (!w || P.ord <= 0) return;
    const f = P.locked ? 1 : clamp(P.lockT / (P.lockNeed || 1), 0, 1);
    c.save(); c.translate(s.x, s.y);
    if (P.locked) {
      c.strokeStyle = R; c.lineWidth = 2.4;
      c.beginPath(); c.arc(0, 0, b + 5, 0, 7); c.stroke();
      c.rotate(Math.PI / 4); c.strokeRect(-b * .85, -b * .85, b * 1.7, b * 1.7);
    } else if (P.lockIn || f > 0) {
      c.strokeStyle = Y; c.lineWidth = 1.8;
      c.beginPath(); c.arc(0, 0, b + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f); c.stroke();
      const k = b * (2.5 - 1.6 * f);
      c.rotate(Math.PI / 4 + (1 - f) * this.time * 2.5); c.strokeRect(-k * .7, -k * .7, k * 1.4, k * 1.4);
    }
    c.restore();
    c.save(); c.textAlign = 'center'; c.font = '700 11px "Chakra Petch",system-ui';
    c.fillStyle = P.locked ? R : Y;
    c.fillText(P.locked ? `LOCK · ${w.name}` : P.lockIn ? `${w.name} · LOCKING` : w.name, s.x, s.y + b + 28);
    const close = d < w.rMin;
    c.fillStyle = P.inRange ? G : close ? Y : 'rgba(255,255,255,.6)';
    c.fillText(P.inRange ? 'IN RANGE' : close ? 'TOO CLOSE' : 'OUT OF RANGE', s.x, s.y + b + 42);
    let tti = Infinity;
    for (const m of this.missiles) if (m.owner === P && m.target === P.target && m.kind) tti = Math.min(tti, m.pos.distanceTo(P.target.pos) / Math.max(100, m.vel.length() - P.target.speed * .5));
    if (tti < 60) { c.fillStyle = '#fff'; c.fillText(`MSL ${tti.toFixed(1)}s`, s.x, s.y - b - 26); }
    c.restore();
  }

  drawWeaponsHUD(c, W, H) {
    const P = this.player, R = '#ff4d5e', Y = '#ffd34d';
    const fwd = mv1.copy(FWD).applyQuaternion(P.q);
    c.save(); c.textAlign = 'center'; c.lineWidth = 1.4;
    // seeker cone around the boresight (IR cone is tighter than the radar cone)
    if (P.ac.era === 'jet' && P.ord > 0 && P.lockW) {
      const bs = this.project(mv2.copy(P.pos).addScaledVector(fwd, 600));
      const r = (H / 2) * Math.tan(this.wCone(P, P.lockW) * D2R) / Math.tan(this.camera.fov * D2R / 2);
      if (!bs.behind && r < H * .48) {
        c.strokeStyle = P.locked ? 'rgba(255,77,94,.4)' : P.lockIn ? 'rgba(255,211,77,.45)' : hexA(this.hudS?.col ?? '#7dffb0', .25);
        c.setLineDash([3, 7]); c.beginPath(); c.arc(bs.x, bs.y, r, 0, 7); c.stroke(); c.setLineDash([]);
        c.fillStyle = c.strokeStyle; c.font = '600 10px "Chakra Petch",system-ui'; c.fillText(P.lockW.name, bs.x, bs.y + r + 10);
      }
    }
    // off-screen target arrow with range
    const T = P.target;
    if (T?.alive) {
      const s = this.project(T.pos);
      if (s.behind || s.x < 0 || s.x > W || s.y < 0 || s.y > H) {
        let dx = s.x - W / 2, dy = s.y - H / 2; if (s.behind) { dx = -dx; dy = -dy; }
        const a = Math.atan2(dy, dx), r = Math.min(W, H) * .36;
        const x = W / 2 + Math.cos(a) * r, y = H / 2 + Math.sin(a) * r;
        c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = P.locked ? R : '#ff7a6b';
        c.beginPath(); c.moveTo(16, 0); c.lineTo(-6, -10); c.lineTo(-6, 10); c.fill(); c.restore();
        c.fillStyle = '#fff'; c.font = '600 11px "Chakra Petch",system-ui';
        c.fillText(`${(T.pos.distanceTo(P.pos) / 1000).toFixed(1)}`, x - Math.cos(a) * 24, y - Math.sin(a) * 24);
      }
    }
    // incoming missiles: chevrons around the centre point toward each one, ring on those in view
    if (this._mwarn) {
      const rr = Math.min(W, H) * .2;
      for (const m of this.missiles) {
        if (m.target !== P || !m.kind) continue;
        const s = this.project(m.pos), d = m.pos.distanceTo(P.pos);
        let dx = s.x - W / 2, dy = s.y - H / 2; if (s.behind) { dx = -dx; dy = -dy; }
        if (!s.behind && s.x > 0 && s.x < W && s.y > 0 && s.y < H) { c.strokeStyle = R; c.lineWidth = 2; c.beginPath(); c.arc(s.x, s.y, 10, 0, 7); c.stroke(); }
        const a = Math.atan2(dy, dx);
        c.save(); c.translate(W / 2 + Math.cos(a) * rr, H / 2 + Math.sin(a) * rr); c.rotate(a);
        c.globalAlpha = clamp(1.3 - d / 4000, .45, 1); c.fillStyle = R;
        c.beginPath(); c.moveTo(16, 0); c.lineTo(-8, -12); c.lineTo(-2, 0); c.lineTo(-8, 12); c.closePath(); c.fill(); c.restore();
      }
      const my = this.noteY(H * .25); this.blink(c, 'MISSILE', W / 2, my, R, 26);
      c.fillStyle = 'rgba(255,255,255,.85)'; c.font = '600 12px "Chakra Petch",system-ui';
      this.note(c, `${this._mwTTI < 10 ? this._mwTTI.toFixed(1) + ' s  ·  ' : ''}${this.touchUI ? 'BREAK TURN + CM' : `BREAK TURN + FLARES (${codeLabel(this.binds.flares[0] || this.binds.flares[1])})`}`, W / 2, my + 24);
    } else if (this._rwr) {
      c.fillStyle = Y; c.font = '700 14px "Chakra Petch",system-ui'; this.note(c, 'ENEMY LOCK', W / 2, this.noteY(H * .25));
    }
    c.restore();
    this.drawGroundHUD(c, W, H); this.drawLandingHUD(c, W, H);
  }

  // The jet's own HUD and cockpit style (hudstyle.js), drawn by hud.js.
  styleOf(P) { return this.hudS?.ac === P.ac ? this.hudS : (this.hudS = { ...hudStyle(P.ac), ac: P.ac }); }
  // Does this jet keep a scale just under the score panel, where notices would sit?
  scaleTop() { const S = this.styleOf(this.player); return S.hdg.at === 'mid' || S.spd.t === 'flank'; }
  // Height for a centred warning: as asked, but on touch screens below the button row and any such scale.
  noteY(y) { return this.touchUI ? Math.max(y, 114 / this.hudK + (this.scaleTop() || this.styleOf(this.player).hdg.t === 'two' ? 58 : 20)) : y; }
  // Text with a dark edge, so it reads over snow and cloud.
  note(c, text, x, y) { c.save(); c.shadowBlur = 0; c.lineJoin = 'round'; c.lineWidth = 3.5; c.strokeStyle = 'rgba(0,8,16,.8)'; c.strokeText(text, x, y); c.fillText(text, x, y); c.restore(); }
  // Flight warnings shared by every HUD: hover, stall, and what limits the turn.
  flightCues(c, cx, cy, P, S, gl) {
    const fm = P.stats.fm, R = '#ff4d5e', Y = '#ffd34d', col = S.col;
    c.save(); c.textAlign = 'center'; c.font = '700 13px "Chakra Petch",system-ui';
    if (fm.vtol && (P.hover || P.nozT > .01)) { c.fillStyle = this.inHover(P) ? col : Y; c.fillText(`${this.inHover(P) ? 'HOVER' : 'NOZ'} ${Math.round((P.nozT ?? 0) * 90)}° · VS ${P.vel.y >= 0 ? '+' : ''}${P.vel.y.toFixed(0)}`, cx, cy + 78); }
    if (P.stalled) this.blink(c, S.cyr ? 'СВАЛИВАНИЕ' : 'STALL', cx, cy + 96, R);
    else if (P.alive && P.ctl.p > .45 && !this.inHover(P)) {
      // why the nose won't come round faster: the airframe's G limit, or too little speed to make the lift
      const rho = Math.exp(-(P.pos.y - fm.href) / fm.H), vc = Math.sqrt(fm.g * fm.gmax / (fm.Lk * fm.CLmax * rho));
      const why = gl > fm.gmax * .9 ? `MAX G · ${fm.gmax.toFixed(1)} G LIMIT` : P.speed < vc * .8 ? 'LOW SPEED · TOO SLOW TO PULL HARDER' : '';
      if (why) { c.textAlign = 'center'; c.fillStyle = Y; c.fillText(why, cx, cy + 96); }
    }
    c.restore();
  }

  blink(c, text, x, y, col, size = 20) {
    if (Math.floor(this.time * 4) % 2) return;
    c.save(); c.font = `800 ${size}px "Chakra Petch",system-ui`; c.textAlign = 'center'; c.fillStyle = col; this.note(c, text, x, y); c.restore();
  }

  // ---------- map ----------
  // The terrain picture (world.mapPix) as a canvas, built once per battle; null where there is no DOM.
  mapImage() {
    if (this._mapImg !== undefined) return this._mapImg;
    const M = this.world.mapPix; this._mapImg = null;
    if (!M || typeof document === 'undefined') return null;
    const cv = document.createElement('canvas'); cv.width = cv.height = M.n;
    cv.getContext('2d').putImageData(new ImageData(M.px, M.n, M.n), 0, 0);
    cv.meta = M; return this._mapImg = cv;
  }
  toggleMap(on = !this.mapOpen) { this.mapOpen = on; sfx('click'); }
  // Full map: whole stage north-up, the combat area, both airbases, the mode's objectives, every ally and
  // the enemies your radar sees, missiles in flight, and you.
  drawFullMap(c, W, H) {
    const P = this.player, img = this.mapImage(), size = Math.min(W - 40, H - 120), cx = W / 2, cy = H / 2 + 10;
    const ext = img?.meta.ext ?? 16000, s = size / (2 * ext);
    const map = (wx, wz) => [cx - wx * s, cy - wz * s];
    c.save();
    c.fillStyle = 'rgba(2,6,12,.72)'; c.fillRect(0, 0, W, H);
    c.beginPath(); c.rect(cx - size / 2, cy - size / 2, size, size); c.save(); c.clip();
    if (img) { c.imageSmoothingEnabled = true; c.save(); c.translate(cx, cy); c.scale(-s * img.meta.gs, -s * img.meta.gs); c.translate(-img.meta.n / 2 + .5, -img.meta.n / 2 + .5); c.drawImage(img, 0, 0); c.restore(); }
    // 4 km grid
    c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 1; c.beginPath();
    for (let g = -ext; g <= ext; g += 4000) { const [gx] = map(g, 0), [, gy] = map(0, g); c.moveTo(gx, cy - size / 2); c.lineTo(gx, cy + size / 2); c.moveTo(cx - size / 2, gy); c.lineTo(cx + size / 2, gy); }
    c.stroke();
    // combat area
    { const [ax, ay] = map(14000, 14000); c.strokeStyle = 'rgba(255,211,77,.8)'; c.setLineDash([8, 6]); c.lineWidth = 1.5; c.strokeRect(ax, ay, 28000 * s, 28000 * s); c.setLineDash([]); }
    this.mode.drawRadar(c, map, 6000, 6000 * s);
    c.font = '700 12px "Chakra Petch",system-ui'; c.textAlign = 'center';
    for (const t of [0, 1]) { // airbases
      const B = this.ground.bases[t]; if (!B) continue; const [bx, by] = map(B.x, B.z), mine = t === P.team;
      c.fillStyle = mine ? 'rgba(125,255,176,.9)' : 'rgba(255,77,94,.9)';
      c.save(); c.translate(bx, by); c.fillRect(-B.w * s / 2 - 1, -B.len * s / 2, B.w * s + 2, B.len * s); c.restore();
      const bn = this.world.def.base?.names?.[t];
      c.fillText(mine ? `HOME BASE · rearm${bn ? ' · ' + bn : ''}` : `ENEMY BASE${bn ? ' · ' + bn : ''}`, bx, by - B.len * s / 2 - 6);
    }
    for (const m of this.missiles) { const [mx, my] = map(m.pos.x, m.pos.z); c.fillStyle = '#fff'; c.fillRect(mx - 1.5, my - 1.5, 3, 3); }
    // enemy SAM coverage: a dashed ring per live battery (the airbases are always defended)
    c.setLineDash([4, 5]); c.lineWidth = 1;
    for (const u of this.ground.units) if (u.alive && u.type === 'sam' && u.team !== P.team) { const [ux, uy] = map(u.pos.x, u.pos.z); c.strokeStyle = 'rgba(255,90,90,.5)'; c.beginPath(); c.arc(ux, uy, 6500 * s, 0, 6.283); c.stroke(); }
    c.setLineDash([]);
    const arrow = (e, col, sz) => {
      const f = tv1.copy(FWD).applyQuaternion(e.q), [ex, ey] = map(e.pos.x, e.pos.z), a = Math.atan2(-f.x, f.z);
      c.save(); c.translate(ex, ey); c.rotate(a); c.fillStyle = col; c.beginPath(); c.moveTo(0, -sz); c.lineTo(-sz * .7, sz * .8); c.lineTo(0, sz * .35); c.lineTo(sz * .7, sz * .8); c.closePath(); c.fill(); c.restore();
    };
    for (const e of this.planes) {
      if (!e.alive || e === P) continue;
      const ally = e.team === P.team;
      if (!ally && e.pos.distanceTo(P.pos) > P.stats.radar * 1.6) continue;
      arrow(e, ally ? (e.sq === P.sq ? '#bfe3ff' : '#5fb4ff') : '#ff4d5e', e === P.target ? 8 : 6);
      if (ally || e === P.target) { const [ex, ey] = map(e.pos.x, e.pos.z); c.fillStyle = 'rgba(255,255,255,.75)'; c.font = '600 10px "Chakra Petch",system-ui'; c.fillText(e.name, ex, ey + 16); }
    }
    if (P.alive) { // you, with your radar range
      const [px, py] = map(P.pos.x, P.pos.z);
      c.strokeStyle = 'rgba(125,255,176,.35)'; c.beginPath(); c.arc(px, py, P.stats.radar * 1.6 * s, 0, 7); c.stroke();
      c.strokeStyle = '#000'; c.lineWidth = 3; arrow(P, '#7dffb0', 11);
    }
    c.restore(); // clip
    c.strokeStyle = 'rgba(125,255,176,.6)'; c.lineWidth = 1.5; c.strokeRect(cx - size / 2, cy - size / 2, size, size);
    c.fillStyle = '#e8f3ff'; c.font = '700 16px "Chakra Petch",system-ui'; c.textAlign = 'left';
    c.fillText(this.world.stage?.name ?? 'Map', cx - size / 2, cy - size / 2 - 12);
    c.textAlign = 'right'; c.font = '600 12px "Chakra Petch",system-ui'; c.fillStyle = 'rgba(232,243,255,.75)';
    c.fillText(`${this.touchUI ? 'Tap MAP' : 'Press ' + codeLabel(this.binds.map?.[0] || this.binds.map?.[1] || 'KeyM')} to close · grid 4 km · yellow line: combat area`, cx + size / 2, cy - size / 2 - 12);
    c.textAlign = 'center'; c.font = '800 14px "Chakra Petch",system-ui'; c.fillStyle = '#e8f3ff'; c.fillText('N', cx, cy - size / 2 + 18);
    c.restore();
  }

  drawRadar(c, x, y, r) {
    const P = this.player;
    const fwd = tv1.copy(FWD).applyQuaternion(P.q);
    const hdg = Math.atan2(fwd.x, fwd.z);
    const range = 6000;
    const scope = this.styleOf(P).scope; // the jet's own radar screen or map case (hud.js)
    c.save();
    this.scopeCase(c, x, y, r, scope);
    const map = (wx, wz) => {
      const dx = wx - P.pos.x, dz = wz - P.pos.z;
      const cs = Math.cos(-hdg), sn = Math.sin(-hdg);
      const rx = dx * cs - dz * sn, rz = dx * sn + dz * cs;
      return [x - rx / range * r, y - rz / range * r];
    };
    { // terrain under the scope, turned with the heading like everything else
      const img = this.mapImage(); if (img) {
        const k = r / range, cs = Math.cos(-hdg), sn = Math.sin(-hdg), M = img.meta;
        c.save(); c.globalAlpha = .75; c.imageSmoothingEnabled = true;
        c.translate(x, y); c.transform(-k * cs, -k * sn, k * sn, -k * cs, 0, 0);
        c.translate(-P.pos.x - M.ext - M.gs / 2, -P.pos.z - M.ext - M.gs / 2); c.scale(M.gs, M.gs);
        c.drawImage(img, 0, 0); c.restore();
      }
    }
    this.scopeFace(c, x, y, r, scope);
    this.mode.drawRadar(c, map, range, r);
    { // own airbase (rearm): pinned to the rim when out of radar range
      const B = this.ground.bases[P.team]; let [bx, by] = map(B.x, B.z); const dx = bx - x, dy = by - y, d = Math.hypot(dx, dy);
      if (d > r - 8) { bx = x + dx / d * (r - 8); by = y + dy / d * (r - 8); }
      c.fillStyle = '#7dffb0'; c.font = '700 10px "Chakra Petch",system-ui'; c.textAlign = 'center'; c.fillText('AB', bx, by + 3);
    }
    for (const e of this.planes) {
      if (!e.alive || e === P) continue;
      const d = e.pos.distanceTo(P.pos);
      if (e.team !== P.team && d > P.stats.radar * 1.6) continue;
      const [sx, sy] = map(e.pos.x, e.pos.z);
      c.fillStyle = e.team === P.team ? (e.sq === P.sq ? '#bfe3ff' : '#5fb4ff') : '#ff4d5e';
      c.beginPath(); c.arc(sx, sy, e === P.target ? 4 : 2.6, 0, 7); c.fill();
    }
    for (const m of this.missiles) { const [sx, sy] = map(m.pos.x, m.pos.z); c.fillStyle = '#fff'; c.fillRect(sx - 1, sy - 1, 2, 2); }
    c.restore();
    c.fillStyle = '#7dffb0'; c.beginPath(); c.moveTo(x, y - 6); c.lineTo(x - 4, y + 4); c.lineTo(x + 4, y + 4); c.fill();
  }

  // A HUD panel that only changes with `key` is drawn once into an offscreen canvas, in device pixels with
  // the HUD's own transform and text state, and blitted pixel-exact (integer device offset) every frame.
  hudPanel(c, id, key, x, y, w, h, draw) {
    const s = this._hudS, pad = 14, P = this._panels ??= {};
    const X = Math.floor((x - pad) * s), Y = Math.floor((y - pad) * s), Wd = Math.ceil((w + 2 * pad) * s) + 2, Hd = Math.ceil((h + 2 * pad) * s) + 2;
    const e = P[id] ??= { cv: document.createElement('canvas'), key: null };
    const k = key + '|' + X + ',' + Y + ',' + Wd + ',' + Hd + ',' + s;
    if (e.key !== k) {
      e.key = k;
      if (e.cv.width !== Wd || e.cv.height !== Hd) { e.cv.width = Wd; e.cv.height = Hd; }
      const g = e.cv.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, Wd, Hd);
      for (const q of ['lineWidth', 'font', 'textBaseline', 'textAlign', 'shadowColor', 'shadowBlur', 'fillStyle', 'strokeStyle']) g[q] = c[q];
      g.globalAlpha = 1; g.setTransform(s, 0, 0, s, -X, -Y);
      draw(g);
    }
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.shadowBlur = 0; c.globalAlpha = 1; c.drawImage(e.cv, X, Y); c.restore();
  }
  statusKey() {
    const P = this.player, w = 226;
    return `${P.ac.id}|${Math.ceil(P.hp)}|${Math.round(w * clamp(P.hp / P.stats.hp, 0, 1))}|${Math.round(P.boost * 100)}|${Math.round(w * P.boost)}|${P.ord}|${P.mr}|${P.flares}|${P.sel}|${P.groups.map(g => this.groupAmmo(P, g)).join(',')}|${P.padT > 0 ? Math.round(P.padT * 4) : ''}|${P.radarOn}`;
  }
  squadKey() {
    const P = this.player; let k = P.sq + '|' + this.mode.squadLine(P) + '|';
    for (const m of this.planes) if (m.team === P.team && m.sq === P.sq) k += `${m.name}${m.alive ? 1 : 0}${m.kills}/${m.deaths}|`;
    return k;
  }
  topKey() {
    const m = Math.max(0, this.clock);
    return `${Math.floor(m)}|${this.score[0]}|${this.score[1]}|${this.sectorOwn.map(o => (o > .99 ? 'B' : o < -.99 ? 'R' : '') + Math.round(o * 100)).join(',')}`;
  }

  drawTop(c, W) {
    c.save(); c.textAlign = 'center';
    const m = Math.max(0, this.clock), mm = Math.floor(m / 60), ss = Math.floor(m % 60);
    const x = W / 2, y = 86;
    c.fillStyle = 'rgba(4,10,18,.55)'; c.fillRect(x - 170, y - 16, 340, 50);
    c.font = '700 20px "Chakra Petch",system-ui';
    c.fillStyle = '#5fb4ff'; c.fillText(this.score[0], x - 120, y);
    c.fillStyle = '#ff4d5e'; c.fillText(this.score[1], x + 120, y);
    c.fillStyle = '#fff'; c.fillText(`${mm}:${String(ss).padStart(2, '0')}`, x, y);
    c.font = '600 10px "Chakra Petch",system-ui'; c.fillStyle = 'rgba(255,255,255,.6)'; c.fillText(`FIRST TO ${SCORE_TO_WIN}`, x, y + 14);
    for (let i = 0; i < 5; i++) {
      const o = this.sectorOwn[i], sx = x - 60 + i * 30;
      c.fillStyle = o > .99 ? '#5fb4ff' : o < -.99 ? '#ff4d5e' : '#ffd34d';
      c.globalAlpha = .35 + Math.abs(o) * .65;
      c.fillRect(sx - 11, y + 22, 22, 6); c.globalAlpha = 1;
    }
    c.restore();
  }

  drawFeed(c, W, y0 = 24) {
    c.save(); c.textAlign = 'right'; c.font = '600 12px "Chakra Petch",system-ui';
    let y = y0;
    for (const f of this.feed) {
      f.t -= 1 / 60;
      if (f.t <= 0) continue;
      c.globalAlpha = clamp(f.t, 0, 1);
      const txt = `${f.k}  ✕  ${f.v}`;
      const w = c.measureText(txt).width + 20;
      c.fillStyle = f.kp ? 'rgba(255,211,77,.25)' : 'rgba(4,10,18,.5)'; c.fillRect(W - 24 - w, y - 11, w, 22);
      c.fillStyle = f.kt === 0 ? '#5fb4ff' : f.kt === 1 ? '#ff4d5e' : '#ccc';
      const vw = c.measureText(`  ✕  ${f.v}`).width;
      c.fillText(f.k, W - 34 - vw, y);
      c.fillStyle = '#ddd'; c.fillText('  ✕  ', W - 34 - c.measureText(f.v).width, y);
      c.fillStyle = f.vt === 0 ? '#5fb4ff' : '#ff4d5e'; c.fillText(f.v, W - 34, y);
      y += 26;
    }
    c.restore();
    this.feed = this.feed.filter(f => f.t > 0);
  }

  drawSquad(c) {
    const P = this.player;
    c.save(); c.textAlign = 'left';
    c.fillStyle = 'rgba(4,10,18,.55)'; c.fillRect(24, 20, 220, 118);
    c.font = '700 13px "Chakra Petch",system-ui'; c.fillStyle = '#9fd4ff';
    c.fillText(`${SQUAD_NAMES[P.sq].toUpperCase()} SQUADRON`, 36, 36);
    c.font = '500 11px "Chakra Petch",system-ui'; c.fillStyle = 'rgba(255,255,255,.65)'; c.fillText(this.mode.squadLine(P), 36, 52);
    const mates = this.planes.filter(p => p.team === P.team && p.sq === P.sq);
    mates.forEach((m, i) => {
      const y = 72 + i * 17;
      c.fillStyle = m.alive ? '#7dffb0' : '#ff4d5e'; c.beginPath(); c.arc(40, y, 4, 0, 7); c.fill();
      c.fillStyle = m.isPlayer ? '#ffd34d' : '#e6f2ff'; c.font = '600 12px "Chakra Petch",system-ui';
      c.fillText(`${m.name}  ·  ${m.ac.name}`, 52, y, 152);
      c.textAlign = 'right'; c.fillText(`${m.kills}/${m.deaths}`, 234, y); c.textAlign = 'left';
    });
    c.restore();
  }

  resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
}
Object.assign(Battle.prototype, Arms); // weapon stores and ground attack (arms.js)
Object.assign(Battle.prototype, Hud); // each jet's own HUD, status panel and radar case (hud.js, hudstyle.js)
Object.assign(Battle.prototype, Landing); // gear, touchdown, rollout, takeoff, service stop (landing.js)
for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(NetSync))) Object.defineProperty(Battle.prototype, k, d); // online sync (netsync.js)
