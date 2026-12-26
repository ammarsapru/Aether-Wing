// Game modes. Each mode keeps its state in plain data (numbers, arrays) and talks to the battle through a
// few hooks, so a match server can own the same state later. Rendering bits (the boundary wall, beacons)
// are read from that state in render(); nothing in the rules depends on them.
import * as THREE from 'three';
import { SECTORS } from './world.js?v=121';
import { UNIT } from './ground.js?v=121';
import { missionById } from './campaign.js?v=121';
import { AGK } from './arms.js?v=121';
import { sfx } from './audio.js?v=121';

const clamp = THREE.MathUtils.clamp;
const TEAM = ['#5fb4ff', '#ff4d5e'], NEUTRAL = '#ffd34d';
const fmtT = s => { s = Math.max(0, s); return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };

export const MODES = [
  { id: 'sector', name: 'Sector battle', short: 'Sectors', blurb: 'Hold the most sectors and score kills. First to the points target wins. Respawns on.' },
  { id: 'kill', name: 'Kill and shoot', short: 'Kill & shoot', blurb: 'One life each, no respawns. Last team flying wins the round, best of 3. The map edge closes in.' },
  { id: 'zone', name: 'Zone capture', short: 'Zones', blurb: 'Three zones. Hold one with no enemies inside for 10 seconds to take it. Holding more zones drains enemy tickets.' },
  { id: 'strike', name: 'Ground strike', short: 'Strike', blurb: 'Both sides field flak, SAM sites, radars, tanks and convoys. Score by destroying ground targets and aircraft. First to the points target wins.' },
  { id: 'mission', name: 'Campaign mission', short: 'Campaign', hidden: true, blurb: 'Scripted offline missions.' },
  { id: 'duel', name: 'One on one', short: '1v1', blurb: 'A duel: you against one opponent (a friend online, or one AI ace offline). No bots, one life a round, best of 3, in a tight shrinking circle.' },
  { id: 'convoy', name: 'Bomber escort', short: 'Escort', blurb: 'A heavy bomber carries one special weapon to the enemy base. Escort it there and see it drop; every enemy fighter is hunting it.' },
];
// Squads fill in this order, so a smaller roster keeps the player's squadron (Charlie) first.
const SQ_ORDER = [2, 1, 3, 0, 4];
const rank = (sq, m) => SQ_ORDER.indexOf(sq) * 4 + m;
// Aircraft per side, people included: S.size = [Azure, Crimson], picked before the match. A duel is always
// one a side and a campaign mission sets its own numbers.
export const TEAM_MAX = 20;
export const sizeFixed = mode => mode === 'duel' || mode === 'mission';
export const cleanSize = s => [0, 1].map(t => { const n = Math.round(Number(s?.[t])); return n >= 1 ? Math.min(TEAM_MAX, n) : TEAM_MAX; });
export function sideSize(S, team) {
  if (S.mode === 'duel') return 1;
  if (S.mode === 'mission') { const M = missionById(S.mission); return team === 0 ? M.wing : M.enemy; }
  return cleanSize(S.size)[team];
}
// Is this seat flown at all?
export const seatUsed = (S, team, sq, m) => rank(sq, m) < sideSize(S, team);
// Which bots fly strike loadouts (ground attack) in each mode; the rest fly air-to-air.
export function botRole(mode, team, m, S, sq) {
  if (mode === 'mission') {
    const M = missionById(S.mission);
    if (team === 1) return rank(sq, m) >= M.enemy - (M.strikers || 0) ? 'strike' : 'fighter';
    return M.goal.type === 'destroy' && m >= 2 ? 'strike' : 'fighter'; // half your wing flies ground attack
  }
  if (mode === 'strike') return m >= 2 || (m === 1 && sideSize(S, team) === 2) ? 'strike' : 'fighter'; // (a pair still gets one attacker)
  return 'fighter';
}
export const modeInfo = id => MODES.find(m => m.id === id) ?? MODES[0];

class Mode {
  constructor(b) {
    this.b = b;
    // aircraft on each side as the match starts (the roster is the same in every player's game)
    this.sides = [0, 1].map(t => b.planes.filter(p => p.team === t).length);
  }
  // A points target set for 20 v 20, scaled to this match. Ground held scores the same however many fly, so
  // only the share that comes from kills shrinks with the teams.
  target(full, fixed) { return Math.round(full * (fixed + (1 - fixed) * Math.min(1, (this.sides[0] + this.sides[1]) / (2 * TEAM_MAX))) / 5) * 5; }
  get info() { return modeInfo(this.id); }
  respawns() { return true; }
  onKill() { }
  update() { }
  home(p) { return SECTORS[p.sq]; }
  outside(p) { return Math.abs(p.pos.x) > 14000 || Math.abs(p.pos.z) > 14000; }
  beacons() { return SECTORS.map(() => 0); }
  showBeacon() { return true; }
  render() { }
  dispose() { }
  intro() { return 'Engage!'; }
  introLine(p) { return `${this.b.world.stage.name} · ${this.info.name}`; }
  squadLine() { return ''; }
  deadLine(p) { return `Returning to the fight in ${Math.ceil(p.respawnT)}`; }
  drawRadar() { }
  topKey() { return ''; }
  drawTop() { }
  resultLine() { return `Final score ${this.b.score[0]} : ${this.b.score[1]}`; }
}

// ---------- Sector battle (the original mode) ----------
class SectorMode extends Mode {
  id = 'sector';
  constructor(b) { super(b); this.goalPts = this.target(SECTOR_WIN, .2); }
  onKill(p, k) { this.b.score[k ? k.team : 1 - p.team]++; }
  update(dt) {
    const b = this.b; b.updateSectors(dt);
    if (b.clock <= 0 || b.score[0] >= this.goalPts || b.score[1] >= this.goalPts) b.finish();
  }
  beacons() { return this.b.sectorOwn; }
  intro() { return 'Engage! Hold your sector'; }
  introLine(p) { const w = this.b.world.stage; return `${w.name} · ${['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo'][p.sq]} Squadron · ${w.sectors[p.sq]}`; }
  squadLine(p) { return `Holding ${this.b.world.stage.sectors[p.sq]}`; }
  drawRadar(c, map, range, r) {
    SECTORS.forEach((s, i) => {
      const [sx, sy] = map(s.x, s.z), o = this.b.sectorOwn[i];
      c.strokeStyle = o > .99 ? 'rgba(95,180,255,.8)' : o < -.99 ? 'rgba(255,77,94,.8)' : 'rgba(255,211,77,.6)';
      c.setLineDash([4, 4]); c.beginPath(); c.arc(sx, sy, 2800 / range * r, 0, 7); c.stroke(); c.setLineDash([]);
      c.fillStyle = c.strokeStyle; c.font = '700 11px "Chakra Petch",system-ui'; c.textAlign = 'center'; c.fillText(i + 1, sx, sy);
    });
  }
  topKey() { const b = this.b; return `${Math.floor(Math.max(0, b.clock))}|${b.score}|${b.sectorOwn.map(o => (o > .99 ? 'B' : o < -.99 ? 'R' : '') + Math.round(o * 100)).join(',')}`; }
  drawTop(c, W) {
    const b = this.b, x = W / 2, y = 86;
    c.save(); c.textAlign = 'center';
    c.fillStyle = 'rgba(4,10,18,.55)'; c.fillRect(x - 170, y - 16, 340, 50);
    c.font = '700 20px "Chakra Petch",system-ui';
    c.fillStyle = TEAM[0]; c.fillText(b.score[0], x - 120, y);
    c.fillStyle = TEAM[1]; c.fillText(b.score[1], x + 120, y);
    c.fillStyle = '#fff'; c.fillText(fmtT(b.clock), x, y);
    c.font = '600 10px "Chakra Petch",system-ui'; c.fillStyle = 'rgba(255,255,255,.6)'; c.fillText(`FIRST TO ${this.goalPts}`, x, y + 14);
    for (let i = 0; i < 5; i++) {
      const o = b.sectorOwn[i], sx = x - 60 + i * 30;
      c.fillStyle = o > .99 ? TEAM[0] : o < -.99 ? TEAM[1] : NEUTRAL;
      c.globalAlpha = .35 + Math.abs(o) * .65; c.fillRect(sx - 11, y + 22, 22, 6); c.globalAlpha = 1;
    }
    c.restore();
  }
}

// ---------- Kill and shoot ----------
// One life each. A round ends when a team has no aircraft left (or at the time limit: more alive wins,
// a tie is a draw that nobody scores). Best of 3. The combat area is a circle that shrinks over the
// first two minutes; outside it you take damage. Dead pilots spectate a teammate.
const SECTOR_WIN = 110; // sector battle: first to this many points at 20 v 20 (10-minute clock)
const KS = { rounds: 2, time: 270, r0: 12500, r1: 3200, shrink: 120, outDmg: 7, grace: 2.5, rest: 4.5 };
class KillMode extends Mode {
  id = 'kill';
  constructor(b) {
    super(b);
    this.K = this.constructor.K ?? KS;
    this.round = 1; this.wins = [0, 0]; this.radius = this.K.r0; this.rest = 0; this.roundT = 0; this.last = null;
    b.clock = this.K.time;
    // render: a translucent wall on the boundary
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uT: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'uniform float uT; varying vec2 vUv; void main(){ float s = 0.5 + 0.5 * sin(vUv.x * 900.0 + uT * 3.0); float a = (0.07 + 0.08 * s) * (1.0 - vUv.y) + 0.05 * smoothstep(0.97, 1.0, 1.0 - vUv.y); gl_FragColor = vec4(vec3(1.0, 0.32, 0.3) * a, a); }',
    });
    this.wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 9000, 96, 1, true).translate(0, 4500, 0), mat);
    this.wall.frustumCulled = false; this.wall.renderOrder = 5;
    b.scene.add(this.wall);
  }
  respawns() { return false; }
  // outside the circle you burn; each game applies this to the aircraft it owns (online: yours)
  outsideDamage(dt) {
    const b = this.b;
    for (const p of b.planes) {
      if (!p.alive || !b.owned(p)) continue;
      if (this.outside(p)) { p.outT = (p.outT || 0) + dt; if (p.outT > this.K.grace) b.damage(p, this.K.outDmg * dt * (p.stats.hp / 100), null, null); }
      else p.outT = 0;
    }
  }
  clientUpdate(dt) { if (this.rest <= 0) { this.roundT += dt; this.outsideDamage(dt); } }
  sync() { return [this.round, this.wins, Math.round(this.radius), this.rest > 0 ? 1 : 0, this.last]; }
  load(a) {
    const b = this.b;
    if (a[0] !== this.round) { this.round = a[0]; b.resetRound(); b.state = 'intro'; b.introT = 4; b.clock = this.K.time; }
    if (a[3] && !(this.rest > 0)) { const w = a[4]; b.popup(`ROUND ${this.round}`, w < 0 ? 'DRAW' : w === b.player.team ? 'YOUR TEAM TAKES IT' : 'ENEMY TEAM TAKES IT'); }
    this.wins = a[1]; this.radius = a[2]; this.rest = a[3] ? 1 : 0; this.last = a[4];
  }
  alive(t) { let n = 0; for (const p of this.b.planes) if (p.team === t && p.alive) n++; return n; }
  update(dt) {
    const b = this.b;
    if (this.rest > 0) { // between rounds: survivors keep flying, then everyone is reset
      this.rest -= dt;
      if (this.rest <= 0) {
        if (this.wins[0] >= this.K.rounds || this.wins[1] >= this.K.rounds) { b.finish(); return; }
        this.round++; this.radius = this.K.r0; this.roundT = 0; b.clock = this.K.time;
        b.resetRound(); b.state = 'intro'; b.introT = 4;
      }
      return;
    }
    this.roundT += dt;
    this.radius = this.K.r0 + (this.K.r1 - this.K.r0) * clamp(this.roundT / this.K.shrink, 0, 1);
    this.outsideDamage(dt);
    const a = [this.alive(0), this.alive(1)];
    if (a[0] === 0 || a[1] === 0 || b.clock <= 0) {
      const w = a[0] === a[1] ? -1 : a[0] > a[1] ? 0 : 1;
      if (w >= 0) this.wins[w]++;
      b.score[0] = this.wins[0]; b.score[1] = this.wins[1];
      this.last = w; this.rest = this.K.rest;
      const P = b.player;
      b.popup(`ROUND ${this.round}`, w < 0 ? 'DRAW' : w === P.team ? 'AZURE WING TAKES IT' : 'CRIMSON TALON TAKES IT');
    }
  }
  outside(p) { return Math.hypot(p.pos.x, p.pos.z) > this.radius; }
  home(p) { // squads close on the centre along their own lane, scaled with the shrinking circle
    const s = SECTORS[p.sq], k = Math.min(.7, this.radius / this.K.r0 * .7);
    return (this._h ??= new THREE.Vector3()).set(s.x * k, 0, s.z * k);
  }
  showBeacon() { return false; }
  render(dt) { this.wall.scale.set(this.radius, 1, this.radius); this.wall.material.uniforms.uT.value += dt; }
  dispose() { this.wall.geometry.dispose(); this.wall.material.dispose(); this.b.scene.remove(this.wall); }
  intro() { return `Round ${this.round}! One life each`; }
  introLine() { return `${this.b.world.stage.name} · Kill and shoot · Round ${this.round} · best of 3`; }
  squadLine() { return `Round ${this.round} · ${this.alive(0)} v ${this.alive(1)} flying`; }
  deadLine(p) { const s = this.b.specTarget; return this.rest > 0 ? 'Next round starting…' : p.dying > 0 ? 'Shot down · out for this round' : s ? `Spectating ${s.name} · ${s.ac.name} · ${this.b.touchUI ? 'tap target' : 'next target key'} to switch` : 'Your team is down'; }
  drawRadar(c, map, range, r) {
    const P = this.b.specTarget || this.b.player, [cx, cy] = map(0, 0);
    c.strokeStyle = 'rgba(255,90,90,.8)'; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, this.radius / range * r, 0, 7); c.stroke(); c.lineWidth = 1;
  }
  topKey() { const b = this.b; return `${Math.floor(Math.max(0, b.clock))}|${this.wins}|${this.alive(0)}|${this.alive(1)}|${this.round}`; }
  drawTop(c, W) {
    const b = this.b, x = W / 2, y = 86;
    c.save(); c.textAlign = 'center';
    c.fillStyle = 'rgba(4,10,18,.55)'; c.fillRect(x - 170, y - 16, 340, 50);
    c.font = '700 20px "Chakra Petch",system-ui';
    c.fillStyle = TEAM[0]; c.fillText(this.alive(0), x - 120, y);
    c.fillStyle = TEAM[1]; c.fillText(this.alive(1), x + 120, y);
    c.fillStyle = '#fff'; c.fillText(fmtT(b.clock), x, y);
    c.font = '600 10px "Chakra Petch",system-ui'; c.fillStyle = 'rgba(255,255,255,.6)';
    c.fillText(`ROUND ${this.round} · BEST OF 3`, x, y + 14);
    c.fillText('ALIVE', x - 120, y + 14); c.fillText('ALIVE', x + 120, y + 14);
    for (let t = 0; t < 2; t++) for (let i = 0; i < this.K.rounds; i++) {
      c.fillStyle = i < this.wins[t] ? TEAM[t] : 'rgba(255,255,255,.18)';
      c.beginPath(); c.arc(x + (t ? 1 : -1) * (24 + i * 16), y + 26, 5, 0, 7); c.fill();
    }
    c.restore();
  }
  resultLine() { return `Rounds ${this.wins[0]} : ${this.wins[1]}`; }
}

// ---------- One on one ----------
// Kill and shoot cut down to a duel: one aircraft a side, a closer start and a tighter circle.
const DS = { rounds: 2, time: 180, r0: 7000, r1: 2600, shrink: 90, outDmg: 7, grace: 2.5, rest: 4.5 };
class DuelMode extends KillMode {
  static K = DS;
  id = 'duel';
  constructor(b) { super(b); for (const p of b.planes) this.spawnAt(p); } // the first spawn ran before the mode existed
  intro() { return `Round ${this.round}! Duel`; }
  introLine() { const b = this.b, foe = b.planes.find(q => q.team !== b.player.team); return `${b.world.stage.name} · One on one · Round ${this.round} · best of 3${foe ? ` · vs ${foe.name} (${foe.ac.name})` : ''}`; }
  squadLine() { return `Round ${this.round} · duel`; }
  // start 9 km apart, nose to nose, inside the circle
  spawnAt(p) { const b = this.b, dir = p.team === 0 ? 1 : -1; p.pos.x = 0; p.pos.z = -dir * 4500; p.pos.y = Math.max(1500, b.world.obstacle(p.pos.x, p.pos.z) + 600); }
  resultLine() { return `Duel ${this.wins[0]} : ${this.wins[1]}`; }
}

// ---------- Zone capture ----------
// Zones A, B, C are cylinders from the ground up to ZC.ceil above the zone centre's ground (you capture low). A zone flips to a team once that team has
// aircraft inside and the other has none for ZC.hold seconds; an enemy entering pauses the count.
// Every ZC.tick s, each zone held beyond the other side's count drains ZC.bleed enemy tickets; every death
// costs its team one ticket. A team at zero tickets loses; at the time limit, more tickets wins.
const ZC = { hold: 10, radius: 2800, ceil: 1100, tickets: 300, tick: 2, bleed: 2, time: 720 };
class ZoneMode extends Mode {
  id = 'zone';
  constructor(b) {
    super(b);
    // on the centre line (z = 0), equally far from both teams' spawns
    this.zones = [0, 2, 4].map((si, i) => ({ id: 'ABC'[i], si, x: SECTORS[si].x, z: 0, top: Math.max(0, b.world.height(SECTORS[si].x, 0)) + ZC.ceil, owner: -1, capT: -1, prog: 0, n: [0, 0] }));
    const full = this.target(ZC.tickets, .6);
    this.tickets = [full, full]; this.tickT = 0;
    for (const z of this.zones) b.world.placeBeacon(z.si, z.x, z.z);
    b.clock = ZC.time; b.score[0] = b.score[1] = full;
  }
  inZone(p, z) { const dx = p.pos.x - z.x, dz = p.pos.z - z.z; return dx * dx + dz * dz < ZC.radius * ZC.radius && p.pos.y < z.top; }
  update(dt) {
    const b = this.b, P = b.player;
    for (const z of this.zones) {
      z.n[0] = z.n[1] = 0;
      for (const p of b.planes) if (p.alive && this.inZone(p, z)) z.n[p.team]++;
      const solo = z.n[0] && !z.n[1] ? 0 : z.n[1] && !z.n[0] ? 1 : -1;
      if (solo >= 0 && solo !== z.owner) {
        if (z.capT !== solo) { z.capT = solo; z.prog = 0; }
        z.prog += dt;
        if (z.prog >= ZC.hold) {
          z.owner = solo; z.capT = -1; z.prog = 0;
          b.toast(`Zone ${z.id} ${solo === P.team ? 'captured' : 'lost'}`, solo === P.team ? 'sub' : 'bad');
          if (solo === P.team && this.inZone(P, z) && P.alive) b.popup(`ZONE ${z.id} TAKEN`, '+50 XP'), b.stats.caps = (b.stats.caps || 0) + 1, b.medals?.zoneTaken();
        }
      } else if (solo < 0 && !z.n[0] && !z.n[1]) z.prog = Math.max(0, z.prog - dt * .5); // empty: progress drains slowly
      else if (solo === z.owner) z.prog = Math.max(0, z.prog - dt * 2); // defenders back alone: count falls away
      // contested (both inside): paused
    }
    if ((this.tickT += dt) >= ZC.tick) {
      this.tickT = 0;
      const held = [0, 1].map(t => this.zones.filter(z => z.owner === t).length);
      if (held[0] > held[1]) this.tickets[1] -= (held[0] - held[1]) * ZC.bleed;
      if (held[1] > held[0]) this.tickets[0] -= (held[1] - held[0]) * ZC.bleed;
    }
    this.tickets = this.tickets.map(t => Math.max(0, t));
    b.score[0] = this.tickets[0]; b.score[1] = this.tickets[1];
    if (b.clock <= 0 || !this.tickets[0] || !this.tickets[1]) b.finish();
  }
  onKill(p) { this.tickets[p.team] = Math.max(0, this.tickets[p.team] - 1); }
  sync() { return [this.zones.map(z => [z.owner, z.capT, Math.round(z.prog * 10) / 10, z.n[0], z.n[1]]), this.tickets]; }
  load(a) {
    a[0].forEach((v, i) => { const z = this.zones[i]; if (z.owner !== v[0] && v[0] >= 0) this.b.toast(`Zone ${z.id} ${v[0] === this.b.player.team ? 'captured' : 'lost'}`, v[0] === this.b.player.team ? 'sub' : 'bad'); z.owner = v[0]; z.capT = v[1]; z.prog = v[2]; z.n = [v[3], v[4]]; });
    this.tickets = a[1];
  }
  // AI: each squad works one zone (A: Alpha+Bravo, B: Charlie, C: Delta+Echo); once their zone is held
  // they push to the nearest zone their team does not hold.
  home(p) {
    const mine = this.zones[p.sq < 2 ? 0 : p.sq === 2 ? 1 : 2];
    let z = mine;
    if (mine.owner === p.team) {
      let bd = Infinity;
      for (const o of this.zones) if (o.owner !== p.team) { const d = Math.hypot(o.x - mine.x, o.z - mine.z) + (p.m % 2) * 3000; if (d < bd) { bd = d; z = o; } }
      if (p.m === 0 && this.sides[p.team] > 2) z = mine; // a leader stays to defend
    }
    const h = (p._home ??= new THREE.Vector3()).set(z.x, 0, z.z); h.top = z.top; return h;
  }
  // two pilots per squadron hold the objective (everyone, on a side of one or two): they orbit tight over the zone and only fight close threats
  capper(p) { return p.m >= 2 || this.sides[p.team] <= 2; }
  patrolR(p) { return this.capper(p) ? 700 : 1600; }
  patrolY(p, h) { return this.capper(p) ? h.top - 450 : null; }
  beacons() { const o = SECTORS.map(() => 0); for (const z of this.zones) o[z.si] = z.owner < 0 ? (z.capT < 0 ? 0 : (z.capT ? -1 : 1) * z.prog / ZC.hold * .8) : z.owner ? -1 : 1; return o; }
  showBeacon(i) { return i % 2 === 0; }
  intro() { return 'Engage! Take the zones'; }
  introLine(p) { return `${this.b.world.stage.name} · Zone capture · your squadron is on zone ${this.zones[p.sq < 2 ? 0 : p.sq === 2 ? 1 : 2].id}`; }
  squadLine(p) { const z = this.zones.find(z => this.inZone(p, z)); return z ? `In zone ${z.id}` : `Assigned to zone ${this.zones[p.sq < 2 ? 0 : p.sq === 2 ? 1 : 2].id}`; }
  deadLine(p) { return `Returning in ${Math.ceil(p.respawnT)} · each loss costs a ticket`; }
  // live capture readout for the player (drawn every frame, not cached)
  playerHUD(c, W, H) {
    const P = this.b.player; if (!P.alive) return;
    const z = this.zones.find(z => this.inZone(P, z));
    if (!z) {
      const over = this.zones.find(z => Math.hypot(P.pos.x - z.x, P.pos.z - z.z) < ZC.radius);
      if (over) { c.save(); c.textAlign = 'center'; c.font = '700 15px "Chakra Petch",system-ui'; c.fillStyle = '#fff'; c.fillText(`ZONE ${over.id} · DESCEND BELOW ${Math.round(over.top / 10) * 10} m TO CAPTURE`, W / 2, H * .2 + 30); c.restore(); }
      return;
    }
    const contested = z.n[0] && z.n[1], mine = z.owner === P.team;
    const txt = contested ? `ZONE ${z.id} CONTESTED · ${z.n[P.team]} v ${z.n[1 - P.team]}` : mine ? (z.capT >= 0 && z.prog > 0 ? `ZONE ${z.id} · ENEMY CAPTURING` : `ZONE ${z.id} · HELD`)
      : z.capT === P.team ? `CAPTURING ZONE ${z.id} · ${Math.ceil(ZC.hold - z.prog)} s` : `ZONE ${z.id}`;
    const x = W / 2, y = H * .2 + 30;
    c.save(); c.textAlign = 'center'; c.font = '700 15px "Chakra Petch",system-ui';
    c.fillStyle = contested ? NEUTRAL : mine ? TEAM[P.team] : '#fff'; c.fillText(txt, x, y);
    if (z.capT >= 0 && z.prog > 0) {
      c.fillStyle = 'rgba(255,255,255,.15)'; c.fillRect(x - 90, y + 8, 180, 5);
      c.fillStyle = TEAM[z.capT]; c.fillRect(x - 90, y + 8, 180 * z.prog / ZC.hold, 5);
    }
    c.restore();
  }
  drawRadar(c, map, range, r) {
    for (const z of this.zones) {
      const [sx, sy] = map(z.x, z.z);
      c.strokeStyle = z.owner < 0 ? 'rgba(255,211,77,.7)' : z.owner ? 'rgba(255,77,94,.85)' : 'rgba(95,180,255,.85)';
      c.setLineDash(z.n[0] && z.n[1] ? [2, 3] : [5, 3]); c.beginPath(); c.arc(sx, sy, ZC.radius / range * r, 0, 7); c.stroke(); c.setLineDash([]);
      c.fillStyle = c.strokeStyle; c.font = '700 12px "Chakra Petch",system-ui'; c.textAlign = 'center'; c.fillText(z.id, sx, sy + 4);
    }
  }
  topKey() { const b = this.b; return `${Math.floor(Math.max(0, b.clock))}|${this.tickets}|${this.zones.map(z => z.owner + ':' + z.capT + ':' + Math.round(z.prog) + ':' + (z.n[0] && z.n[1] ? 1 : 0)).join(',')}`; }
  drawTop(c, W) {
    const b = this.b, x = W / 2, y = 86;
    c.save(); c.textAlign = 'center';
    c.fillStyle = 'rgba(4,10,18,.55)'; c.fillRect(x - 170, y - 16, 340, 50);
    c.font = '700 20px "Chakra Petch",system-ui';
    c.fillStyle = TEAM[0]; c.fillText(this.tickets[0], x - 120, y);
    c.fillStyle = TEAM[1]; c.fillText(this.tickets[1], x + 120, y);
    c.fillStyle = '#fff'; c.fillText(fmtT(b.clock), x, y);
    c.font = '600 10px "Chakra Petch",system-ui'; c.fillStyle = 'rgba(255,255,255,.6)';
    c.fillText('TICKETS', x - 120, y + 14); c.fillText('TICKETS', x + 120, y + 14);
    this.zones.forEach((z, i) => {
      const zx = x - 40 + i * 40, zy = y + 24;
      c.fillStyle = z.owner < 0 ? 'rgba(255,255,255,.12)' : TEAM[z.owner]; c.fillRect(zx - 13, zy - 9, 26, 16);
      if (z.capT >= 0 && z.prog > 0) { c.fillStyle = TEAM[z.capT]; c.fillRect(zx - 13, zy + 5, 26 * z.prog / ZC.hold, 3); }
      c.fillStyle = z.n[0] && z.n[1] ? NEUTRAL : '#fff'; c.font = '700 11px "Chakra Petch",system-ui'; c.fillText(z.id, zx, zy + 3);
    });
    c.restore();
  }
  resultLine() { return `Tickets ${this.tickets[0]} : ${this.tickets[1]} · zones held ${this.zones.filter(z => z.owner === 0).length} : ${this.zones.filter(z => z.owner === 1).length}`; }
}

// ---------- Ground strike ----------
// Both teams deploy ground forces (ground.js). Destroyed units score their points value, aircraft 2.
const GS = { win: 180, time: 720, air: 2 };
class StrikeMode extends Mode {
  id = 'strike';
  constructor(b) { super(b); b.ground.deploy(0); b.ground.deploy(1); b.clock = GS.time; this.goalPts = this.target(GS.win, .2); }
  onKill(p, k) { this.b.score[k ? k.team : 1 - p.team] += GS.air; }
  onUnitKill(u) { this.b.score[1 - u.team] += UNIT[u.type].pts; }
  left(t) { let n = 0; for (const u of this.b.ground.units) if (u.alive && u.team === t) n++; return n; }
  update() {
    const b = this.b;
    if (b.clock <= 0 || b.score[0] >= this.goalPts || b.score[1] >= this.goalPts || !this.left(0) || !this.left(1)) b.finish();
  }
  // fighters cover their sector; strikers head for the enemy front line
  home(p) { return p.role === 'strike' ? (this._h ??= new THREE.Vector3()).set(SECTORS[p.sq].x, 0, (p.team ? -1 : 1) * 4200) : SECTORS[p.sq]; }
  showBeacon() { return false; }
  intro() { return 'Strike! Destroy enemy ground forces'; }
  introLine(p) { return `${this.b.world.stage.name} · Ground strike · ${p.role === 'strike' ? 'strike flight' : 'fighter cover'}`; }
  squadLine() { return `Enemy ground units left: ${this.left(1)}`; }
  drawRadar(c, map, range, r) { unitsOnRadar(this.b, c, map); }
  topKey() { const b = this.b; return `${Math.floor(Math.max(0, b.clock))}|${b.score}|${this.left(0)}|${this.left(1)}`; }
  drawTop(c, W) {
    const b = this.b, x = W / 2, y = 86;
    c.save(); c.textAlign = 'center';
    c.fillStyle = 'rgba(4,10,18,.55)'; c.fillRect(x - 170, y - 16, 340, 50);
    c.font = '700 20px "Chakra Petch",system-ui';
    c.fillStyle = TEAM[0]; c.fillText(b.score[0], x - 120, y);
    c.fillStyle = TEAM[1]; c.fillText(b.score[1], x + 120, y);
    c.fillStyle = '#fff'; c.fillText(fmtT(b.clock), x, y);
    c.font = '600 10px "Chakra Petch",system-ui'; c.fillStyle = 'rgba(255,255,255,.6)'; c.fillText(`FIRST TO ${this.goalPts}`, x, y + 14);
    c.fillText(`ground units ${this.left(0)} : ${this.left(1)}`, x, y + 28);
    c.restore();
  }
  resultLine() { return `Score ${this.b.score[0]} : ${this.b.score[1]} · ground units left ${this.left(0)} : ${this.left(1)}`; }
}
function unitsOnRadar(b, c, map) {
  for (const u of b.ground.units) {
    if (!u.alive) continue;
    const [x, y] = map(u.pos.x, u.pos.z);
    c.fillStyle = u.team === b.player.team ? 'rgba(95,180,255,.8)' : 'rgba(255,120,90,.9)';
    c.fillRect(x - 1.5, y - 1.5, 3, 3);
  }
}

// ---------- Bomber escort (mode id 'convoy') ----------
// The convoy is in the air: a heavy bomber carrying one special weapon flies from your side of the map to the
// enemy's base. Your team escorts it; every enemy fighter is out to shoot it down. Win when the weapon goes off
// over the drop zone; lose if the bomber falls or the clock runs out. The bomber does not respawn.
const ES = { time: 780, alt: 1700, dropR: 650, blast: 1500, speed: 205 };
class ConvoyMode extends Mode {
  id = 'convoy';
  constructor(b) {
    super(b); b.clock = ES.time;
    const G = b.ground, B0 = G.bases[0], B1 = G.bases[1];
    this.drop = new THREE.Vector3(B1.x, 0, B1.z);
    const start = new THREE.Vector3(B0.x, 0, B0.z), d = this.drop.clone().sub(start).setY(0), L = d.length(); d.normalize();
    const side = new THREE.Vector3(-d.z, 0, d.x);
    // a dog-leg route: out, a long arc round the middle (where the fight is), then the run in
    this.route = [start.clone().addScaledVector(d, L * .2).addScaledVector(side, 1800), start.clone().addScaledVector(d, L * .55).addScaledVector(side, 2200),
      start.clone().addScaledVector(d, L * .85).addScaledVector(side, 600), this.drop.clone()];
    this.wp = 0;
    const v = b.spawnSeat({ team: 0, sq: 2, m: 9, ac: 'bomber', parts: {}, name: 'Atlas 1', skill: 1 });
    v.vip = true; v.invuln = 0;
    const p0 = start.clone().addScaledVector(d, -600); p0.y = Math.max(ES.alt, b.world.height(p0.x, p0.z) + 700);
    v.pos.copy(p0);
    const dir = this.route[0].clone().sub(p0).setY(0).normalize();
    v.q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir); v.vel.copy(dir).multiplyScalar(ES.speed); v.speed = ES.speed;
    this.vip = v; this.nuke = null; this.det = null; this.flash = 0;
    for (const p of b.planes) if (p !== v) this.spawnAt(p, true); // the escorts start in formation ahead of the bomber
    // the target is defended: flak and SAMs round the drop zone, more on the run in
    const put = (t, x, z) => { const q = G.spot(x, z); if (q) G.add(t, 1, q); };
    // (the airbase's own SAM batteries and flak, ground.js deployBase, already cover the drop zone)
    put('aaa', B1.x + 300, B1.z + 1300); put('aaa', B1.x - 400, B1.z + 1500);
    const r3 = this.route[2]; put('aaa', r3.x + 500, r3.z - 300);
  }
  respawns(p) { return !p.vip; }
  // escorts (re)join ahead of the bomber, on its heading and a little above it; the enemy uses its normal spawns
  spawnAt(p, initial = false) {
    const v = this.vip;
    if (!v?.alive || p.vip || p.team !== v.team) return false;
    const f = new THREE.Vector3(v.vel.x, 0, v.vel.z); if (f.lengthSq() < 1) f.set(0, 0, 1); f.normalize();
    const s = new THREE.Vector3(-f.z, 0, f.x), k = p.sq * 4 + p.m;
    const ahead = (initial ? 700 : 1100) + (k % 5) * 160 + Math.random() * (initial ? 0 : 300), lat = ((k % 7) - 3) * 260;
    p.pos.copy(v.pos).addScaledVector(f, ahead).addScaledVector(s, lat);
    p.pos.y = Math.max(v.pos.y + 120 + (k % 4) * 45, this.b.world.obstacle(p.pos.x, p.pos.z) + 450);
    p.q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), f);
    p.speed = Math.max(ES.speed * 1.15, p.stats.speed * .55); p.vel.copy(f).multiplyScalar(p.speed);
    return true;
  }
  // always-on HUD marker for the bomber (battle.js drawObjective)
  objective() { const v = this.vip; return v?.alive && !this.det ? { pos: v.pos, label: v.name.toUpperCase(), sub: `${Math.round(100 * v.hp / v.stats.hp)}%`, hp: v.hp / v.stats.hp, ally: true } : null; }
  vipWeight = .25; // enemy fighters pick the bomber over anything else nearby
  home(p) { // everyone fights round the bomber: escorts on station beside it, interceptors coming at it
    const V = this.vip.alive ? this.vip.pos : this.drop, o = (p.sq - 2) * 700;
    return (this._h ??= new THREE.Vector3()).set(V.x + o, 0, V.z + (p.team ? 900 : -500));
  }
  // the bomber's autopilot: fly the route level at cruise height, then the bomb run
  flyVip(p, dt) {
    const b = this.b, c = p.ctl, W = this.route[Math.min(this.wp, this.route.length - 1)];
    const flat = Math.hypot(W.x - p.pos.x, W.z - p.pos.z);
    if (this.wp < this.route.length - 1 && flat < 900) this.wp++;
    const want = Math.max(ES.alt, b.world.obstacle(p.pos.x, p.pos.z) + 600, b.world.obstacle(p.pos.x + p.vel.x * 6, p.pos.z + p.vel.z * 6) + 600);
    const dir = new THREE.Vector3(W.x - p.pos.x, clamp((want - p.pos.y) * .5, -flat * .15, flat * .25), W.z - p.pos.z).normalize();
    b.steer(p, dir, .5);
    c.r = clamp(c.r, -.5, .5); c.fire = false; c.boost = p.speed < ES.speed * .9; c.brake = p.speed > ES.speed * 1.15;
    if (!this.nuke && this.wp === this.route.length - 1 && Math.hypot(this.drop.x - p.pos.x, this.drop.z - p.pos.z) < ES.dropR + p.speed * 4) this.release(p);
  }
  release(p) {
    const b = this.b, K = { ...AGK.bomb, name: 'SPECIAL WEAPON', blast: ES.blast };
    const m = { isMissile: true, kind: K, pos: p.pos.clone().add(new THREE.Vector3(0, -3, 0)), vel: p.vel.clone().multiplyScalar(.9), owner: p, team: p.team, t: 0, target: null,
      life: 60, arm: 3, dmg: 6000, fuse: 0, decoy: null, lost: false, search: 0, slot: 0, alt0: p.pos.y, wid: K.wid, nuke: true };
    b.missiles.push(m); this.nuke = m;
    b.toast('WEAPON RELEASED · the bomber turns for home', 'sub'); sfx('warn');
    this.route.push(this.route[0]); this.wp = this.route.length - 1;
  }
  detonate(pos) {
    const b = this.b; this.det = { t: 0, pos: pos.clone() }; this.flash = 1.6;
    for (let i = 0; i < 6; i++) b.fx.explosion(pos.clone().add(new THREE.Vector3((Math.random() - .5) * 300, i * 120, (Math.random() - .5) * 300)), new THREE.Vector3(0, 40 + i * 25, 0), 4);
    sfx('nukeFlash'); setTimeout(() => sfx('impact', 1), 400);
    b.camShake = Math.max(b.camShake, 2.5);
    if (b.isHost !== false) for (const u of b.ground.blast(pos, ES.blast, 9000, 0)) b.unitKilled(u, this.vip);
    for (const e of b.planes) if (e.alive && e.team === 1 && e.pos.distanceTo(pos) < ES.blast * 1.4) b.damage(e, 9000, this.vip, e.pos.clone(), 'ag');
  }
  won() { return !!this.det; }
  update(dt) {
    const b = this.b;
    this.flash = Math.max(0, this.flash - dt * .7);
    if (this.nuke && !this.det && this.nuke.life <= 0) this.detonate(this.nuke.pos);
    if (this.det) { // the mushroom cloud: a rising stem and a spreading cap
      const D = this.det, h = Math.min(D.t, 5) * 260, P = D.pos, sm = b.fx.smoke, V3 = THREE.Vector3;
      for (let i = 0; i < 6; i++) {
        sm.emit(new V3(P.x + (Math.random() - .5) * 120, P.y + Math.random() * h, P.z + (Math.random() - .5) * 120), new V3(0, 60, 0), { life: 6, size: 90, grow: 40, drag: .5, c0: [.55, .42, .32, .9], c1: [.6, .58, .56, 0] });
        const a = Math.random() * 6.28, r = Math.random() * h * .35;
        sm.emit(new V3(P.x + Math.cos(a) * r, P.y + h, P.z + Math.sin(a) * r), new V3(Math.cos(a) * 60, 30, Math.sin(a) * 60), { life: 7, size: 160, grow: 60, drag: .4, c0: [.9, .55, .3, .9], c1: [.55, .52, .5, 0] });
      }
      D.t += dt; b.score[0] = 1; if (this.det.t > 7) b.finish(); return; }
    if (!this.vip.alive) { b.score[1] = 1; if (!this._lost) { this._lost = true; b.toast('THE BOMBER IS DOWN', 'bad'); } if (this.vip.dying <= 0 || (this._lt = (this._lt || 0) + dt) > 4) b.finish(); return; }
    if (b.clock <= 0) b.finish();
  }
  playerHUD(c, W, H) { // the detonation's white-out
    if (this.flash > 0) { c.save(); c.globalAlpha = Math.min(1, this.flash); c.fillStyle = '#fff8ec'; c.fillRect(0, 0, W, H); c.restore(); }
  }
  showBeacon() { return false; }
  intro() { return 'Escort the bomber!'; }
  introLine() { return `${this.b.world.stage.name} · Bomber escort · get Atlas 1 to the drop zone`; }
  squadLine() { const v = this.vip; return v.alive ? `Bomber ${Math.round(100 * v.hp / v.stats.hp)}% · ${(this.distLeft() / 1000).toFixed(1)} km to target` : 'Bomber lost'; }
  distLeft() { const v = this.vip; let d = 0, a = v.pos; for (let i = this.wp; i < Math.min(this.route.length, 4); i++) { d += Math.hypot(this.route[i].x - a.x, this.route[i].z - a.z); a = this.route[i]; } return this.nuke ? 0 : d; }
  drawRadar(c, map) {
    unitsOnRadar(this.b, c, map);
    const [x, y] = map(this.drop.x, this.drop.z); c.strokeStyle = 'rgba(255,211,77,.95)'; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 6, 0, 7); c.stroke(); c.beginPath(); c.moveTo(x - 9, y); c.lineTo(x + 9, y); c.moveTo(x, y - 9); c.lineTo(x, y + 9); c.stroke();
    if (this.vip.alive) { const [vx, vy] = map(this.vip.pos.x, this.vip.pos.z); c.fillStyle = '#7dffb0'; c.beginPath(); c.arc(vx, vy, 4.5, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.stroke(); }
  }
  topKey() { const v = this.vip; return `${Math.floor(Math.max(0, this.b.clock))}|${Math.round(v.hp)}|${Math.round(this.distLeft() / 100)}|${!!this.nuke}|${!!this.det}`; }
  drawTop(c, W) {
    const b = this.b, x = W / 2, y = 86, v = this.vip, hp = v.alive ? clamp(v.hp / v.stats.hp, 0, 1) : 0;
    c.save(); c.textAlign = 'center';
    c.fillStyle = 'rgba(4,10,18,.55)'; c.fillRect(x - 170, y - 16, 340, 50);
    c.font = '700 20px "Chakra Petch",system-ui'; c.fillStyle = '#fff'; c.fillText(fmtT(b.clock), x, y);
    c.fillStyle = 'rgba(255,255,255,.15)'; c.fillRect(x - 150, y + 8, 300, 6);
    c.fillStyle = hp > .5 ? '#7dffb0' : hp > .25 ? '#ffd34d' : '#ff4d5e'; c.fillRect(x - 150, y + 8, 300 * hp, 6);
    c.font = '600 10px "Chakra Petch",system-ui'; c.fillStyle = 'rgba(255,255,255,.7)';
    c.fillText(this.det ? 'TARGET DESTROYED' : this.nuke ? 'WEAPON FALLING' : v.alive ? `BOMBER ${Math.round(hp * 100)}% · ${(this.distLeft() / 1000).toFixed(1)} KM TO THE DROP ZONE` : 'BOMBER LOST', x, y + 26);
    c.restore();
  }
  resultLine() { return this.det ? 'Weapon delivered on target' : this.vip.alive ? 'Out of time before the drop' : 'The bomber was shot down'; }
}

// ---------- Campaign mission ----------
// Scripted from campaign.js data: places the mission's ground units, tracks the goal, ends on success or
// failure. You have a few lives; your wingmen and the enemy respawn.
class MissionMode extends Mode {
  id = 'mission';
  constructor(b) {
    super(b);
    const M = this.M = missionById(b.setup.mission), G = b.ground;
    b.clock = M.time; this.lives = M.lives; this.kills = 0; this.done = null;
    for (const p of b.planes) if (p.team === 1) p.ai.skill = clamp(M.skill + (Math.random() - .5) * .2, .3, .98);
    this.tagged = [];
    let seed = 1;
    for (const g of M.ground) {
      const [x, z] = g.at, sp = g.spread ?? (g.n > 1 ? 120 : 0);
      for (let i = 0; i < g.n; i++) {
        const a = i / Math.max(1, g.n) * 6.283 + seed, r = g.path ? 0 : sp * (g.n > 1 ? .5 + .5 * (i % 2) : 0);
        let pos = g.path ? new THREE.Vector3(x - i * 70 * Math.sign(g.path[0][0] - x || 1), 0, z) : G.spot(x + Math.cos(a) * r, z + Math.sin(a) * r, 0, seed++);
        if (!pos) continue;
        pos.y = Math.max(0, b.world.height(pos.x, pos.z));
        const extra = g.path ? { path: g.path.map(([px, pz]) => new THREE.Vector3(px, 0, pz)), once: true, convoy: true, speedK: g.team === 0 ? 1.5 : 1.2 } : {};
        const u = G.add(g.type, g.team, pos, extra);
        if (g.path && g.team === 0) u.maxHp = u.hp = 300;
        if (g.tag) { u.obj = true; this.tagged.push(u); }
      }
    }
    if (M.base) { // enemy airbase defences, all of them targets
      const n0 = G.units.length; G.deploy(1, { forward: 9000 });
      for (const u of [...G.units.filter(u => u.baseDef && u.team === 1), ...G.units.slice(n0)]) if (u.type === 'sam' || u.type === 'aaa' || u.type === 'radar') { u.obj = true; this.tagged.push(u); }
    }
    this.goal = M.goal; this.need = M.goal.need ?? this.tagged.length;
    this.centre = new THREE.Vector3();
    if (this.tagged.length) { for (const u of this.tagged) this.centre.add(u.pos); this.centre.divideScalar(this.tagged.length); }
    else this.centre.set(0, 0, 1500);
  }
  respawns(p) { return !p.isPlayer || this.lives > 0; }
  onKill(p, k) {
    if (p.isPlayer) this.lives--;
    if (p.team === 1 && k) this.kills++;
    this.b.score[k ? k.team : 1 - p.team]++;
  }
  status() {
    const T = this.tagged, G = this.goal;
    if (G.type === 'destroy') { const d = T.filter(u => !u.alive).length; return { val: d, of: this.need, ok: d >= this.need, fail: false }; }
    if (G.type === 'kills') return { val: this.kills, of: G.n, ok: this.kills >= G.n, fail: false };
    if (G.type === 'defend') { const a = T.filter(u => u.alive).length; return { val: a, of: T.length, ok: false, fail: a < this.need, hold: true }; }
    const home = T.filter(u => u.arrived).length, lost = T.filter(u => !u.alive).length; // convoy
    return { val: home, of: this.need, ok: home >= this.need, fail: T.length - lost < this.need };
  }
  update() {
    const b = this.b, s = this.status();
    if (this.done) return;
    if (s.ok) this.done = 'win';
    else if (s.fail) this.done = 'fail';
    else if (b.clock <= 0) this.done = s.hold ? 'win' : 'fail';
    else if (!b.player.alive && this.lives <= 0 && b.player.dying <= 0) this.done = 'fail';
    if (this.done) { b.toast(this.done === 'win' ? 'Mission complete' : 'Mission failed', this.done === 'win' ? 'sub' : 'bad'); b.finish(); }
  }
  won() { return this.done === 'win'; }
  // attackers converge on the objective, defenders hold over it
  home(p) { return (this._h ??= new THREE.Vector3()).set(this.centre.x + (p.sq - 2) * 700, 0, this.centre.z + (p.team ? 900 : -900)); }
  targetWeight(u) { return u.obj ? .4 : 1; }
  strikeReady(p) { return this.b.time > 15 + p.sq * 40; }
  showBeacon() { return false; }
  intro() { return this.M.title; }
  introLine() { return `${this.b.world.stage.name} · ${this.M.brief}`; }
  deadLine(p) { return this.lives > 0 ? `Back in ${Math.ceil(p.respawnT)} · ${this.lives} ${this.lives === 1 ? 'life' : 'lives'} left` : 'Out of lives'; }
  goalText() {
    const s = this.status(), G = this.goal;
    return G.type === 'destroy' ? `Targets destroyed ${s.val} / ${s.of}` : G.type === 'kills' ? `Aircraft down ${s.val} / ${s.of}`
      : G.type === 'defend' ? `Sites standing ${s.val} / ${s.of} · hold ${this.need}` : `Trucks home ${s.val} / ${s.of}`;
  }
  squadLine() { return this.goalText(); }
  drawRadar(c, map) {
    unitsOnRadar(this.b, c, map);
    c.strokeStyle = '#ffd34d'; c.lineWidth = 1.5;
    for (const u of this.tagged) if (u.alive) { const [x, y] = map(u.pos.x, u.pos.z); c.strokeRect(x - 3.5, y - 3.5, 7, 7); }
  }
  playerHUD(c, W, H) { // objective markers
    const b = this.b; c.save(); c.textAlign = 'center'; c.font = '700 10px "Chakra Petch",system-ui';
    for (const u of this.tagged) {
      if (!u.alive || u.arrived) continue;
      const s = b.project((this._m ??= new THREE.Vector3()).copy(u.pos).setY(u.pos.y + 6));
      if (s.behind || s.x < 0 || s.x > W || s.y < 0 || s.y > H) continue;
      c.strokeStyle = c.fillStyle = u.team === b.player.team ? '#7dffb0' : '#ffd34d'; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(s.x, s.y - 9); c.lineTo(s.x + 9, s.y); c.lineTo(s.x, s.y + 9); c.lineTo(s.x - 9, s.y); c.closePath(); c.stroke();
      c.fillText(`${(u.pos.distanceTo(b.player.pos) / 1000).toFixed(1)}`, s.x, s.y - 13);
    }
    c.restore();
  }
  topKey() { return `${Math.floor(Math.max(0, this.b.clock))}|${this.goalText()}|${this.lives}`; }
  drawTop(c, W) {
    const b = this.b, x = W / 2, y = 86;
    c.save(); c.textAlign = 'center';
    c.fillStyle = 'rgba(4,10,18,.55)'; c.fillRect(x - 190, y - 16, 380, 50);
    c.font = '700 13px "Chakra Petch",system-ui'; c.fillStyle = '#ffd34d'; c.fillText(this.M.title.toUpperCase(), x - 110, y);
    c.fillStyle = '#fff'; c.font = '700 20px "Chakra Petch",system-ui'; c.fillText(fmtT(b.clock), x + 120, y);
    c.font = '600 11px "Chakra Petch",system-ui'; c.fillStyle = 'rgba(255,255,255,.75)'; c.fillText(`${this.goalText()} · lives ${this.lives}`, x, y + 22);
    c.restore();
  }
  resultLine() { return `${this.M.title} · ${this.goalText()}`; }
}

export function makeMode(id, b) {
  if (id === 'mission') return new MissionMode(b);
  return id === 'kill' ? new KillMode(b) : id === 'duel' ? new DuelMode(b) : id === 'zone' ? new ZoneMode(b) : id === 'strike' ? new StrikeMode(b) : id === 'convoy' ? new ConvoyMode(b) : new SectorMode(b);
}
