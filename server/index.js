// Aetherwing match server: rooms with a 4-letter code, a shared lobby and a relay for match traffic.
//
// The match itself runs on the players' machines: each player's game owns that player's aircraft and
// the room host's game owns the bots, ground units and the score (see client/js/net.js). The server
// keeps the room list, picks the host (first player in, handed on if they leave), checks message sizes
// and rates, and forwards messages: to everyone else in the room, or to one player when `to` is set.
const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = +process.env.PORT || 8787;
const MAX_PLAYERS = 12, MAX_MSG = 64 * 1024, MAX_RATE = 120; // messages per second per player
const rooms = new Map(); // code -> { code, host, players: Map(id -> player), started, settings }
let nextId = 1;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
  res.end(JSON.stringify({ ok: true, rooms: rooms.size, players: [...rooms.values()].reduce((n, r) => n + r.players.size, 0) }));
});
const wss = new WebSocketServer({ server, maxPayload: MAX_MSG });

const code = () => { let c; do c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.random() * 24 | 0]).join(''); while (rooms.has(c)); return c; };
const send = (ws, m) => { if (ws.readyState === 1) ws.send(typeof m === 'string' ? m : JSON.stringify(m)); };
const pub = p => ({ id: p.id, name: p.name, profile: p.profile, team: p.team });
// the public room list: open (not started, not full) rooms whose host made them public
function listing() {
  return [...rooms.values()].filter(r => r.public && !r.started && r.players.size < MAX_PLAYERS).map(r => {
    const h = r.players.get(r.host);
    return { code: r.code, host: h?.name ?? 'Pilot', players: r.players.size, max: MAX_PLAYERS, mode: h?.profile?.mode ?? null, stage: h?.profile?.stage ?? null };
  }).sort((a, b) => b.players - a.players).slice(0, 50);
}
function roster(room) { return { t: 'room', code: room.code, host: room.host, started: room.started, public: !!room.public, settings: room.settings, players: [...room.players.values()].map(pub) }; }
function broadcast(room, m, except) { const s = JSON.stringify(m); for (const p of room.players.values()) if (p.id !== except) send(p.ws, s); }
// keep the teams even: a new player joins the smaller side
function pickTeam(room) { const n = [0, 0]; for (const p of room.players.values()) n[p.team]++; return n[0] <= n[1] ? 0 : 1; }

wss.on('connection', ws => {
  const me = { id: nextId++, ws, name: 'Pilot', room: null, team: 0, profile: null, n: 0, t0: Date.now() };
  send(ws, { t: 'hi', id: me.id });
  ws.on('message', raw => {
    // rate limit: drop a client that floods the relay
    const now = Date.now(); if (now - me.t0 > 1000) { me.t0 = now; me.n = 0; }
    if (++me.n > MAX_RATE) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    const room = me.room;
    switch (m.t) {
      case 'create': case 'join': {
        if (room) return;
        me.name = String(m.name || 'Pilot').slice(0, 14);
        let r;
        if (m.t === 'create') { r = { code: code(), host: me.id, players: new Map(), started: false, settings: null, public: !!m.public }; rooms.set(r.code, r); }
        else {
          r = rooms.get(String(m.code || '').toUpperCase());
          if (!r) return send(ws, { t: 'err', msg: 'No room with that code' });
          if (r.players.size >= MAX_PLAYERS) return send(ws, { t: 'err', msg: 'Room is full' });
          if (r.started) return send(ws, { t: 'err', msg: 'That match has already started' });
        }
        me.team = pickTeam(r); r.players.set(me.id, me); me.room = r;
        broadcast(r, roster(r));
        return;
      }
      case 'list': return send(ws, { t: 'rooms', rooms: listing() });
      case 'quick': { // quick play: the fullest open public room, else a new public room
        if (room) return;
        me.name = String(m.name || 'Pilot').slice(0, 14);
        const pick = listing()[0];
        let r = pick && rooms.get(pick.code);
        if (!r) { r = { code: code(), host: me.id, players: new Map(), started: false, settings: null, public: true }; rooms.set(r.code, r); }
        me.team = pickTeam(r); r.players.set(me.id, me); me.room = r;
        broadcast(r, roster(r));
        return;
      }
      case 'profile': { if (!room) return; me.profile = m.profile ?? null; if (m.team === 0 || m.team === 1) me.team = m.team; broadcast(room, roster(room)); return; }
      case 'start': { // host only: match settings (mode, stage, seats with bots) go to everyone
        if (!room || room.host !== me.id || room.started) return;
        room.started = true; room.settings = m.settings ?? null;
        broadcast(room, { t: 'start', settings: room.settings });
        return;
      }
      case 'end': { if (room && room.host === me.id) { room.started = false; broadcast(room, roster(room)); } return; }
      case 'leave': return leave();
      default: { // match traffic: relayed as is, tagged with the sender
        if (!room) return;
        m.from = me.id;
        if (m.to != null) { const p = room.players.get(m.to); if (p) send(p.ws, m); }
        else broadcast(room, m, me.id);
      }
    }
  });
  function leave() {
    const r = me.room; if (!r) return;
    r.players.delete(me.id); me.room = null;
    if (!r.players.size) { rooms.delete(r.code); return; }
    if (r.host === me.id) r.host = r.players.keys().next().value; // the next player in hosts
    broadcast(r, { t: 'left', id: me.id, host: r.host });
    broadcast(r, roster(r));
  }
  ws.on('close', leave);
  ws.on('error', () => { });
});

server.listen(PORT, () => console.log(`Aetherwing match server on :${PORT}`));
