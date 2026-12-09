// Online link: one WebSocket to the match server (server/index.js). Rooms, the shared lobby and the
// relay for match traffic. No game rules in here; battle.js + netsync.js decide what goes over the wire.
// The match server address: <meta name="aw-server"> in index.html when set (the deployed server),
// else the local dev server when the game itself runs locally.
export const DEFAULT_SERVER = document.querySelector('meta[name="aw-server"]')?.content
  || (location.hostname === 'localhost' || location.hostname === '127.0.0.1' ? 'ws://localhost:8787' : '');

export class Net {
  constructor() { this.ws = null; this.id = null; this.room = null; this.handlers = {}; this.open = false; }
  get isHost() { return !!this.room && this.room.host === this.id; }
  on(type, fn) { (this.handlers[type] ??= []).push(fn); return () => { this.handlers[type] = this.handlers[type].filter(f => f !== fn); }; }
  emit(type, m) { for (const f of this.handlers[type] ?? []) f(m); for (const f of this.handlers['*'] ?? []) f(m); }
  connect(url) {
    return new Promise((ok, fail) => {
      let ws;
      try { ws = this.ws = new WebSocket(url); } catch (e) { fail(new Error('Bad server address')); return; }
      const to = setTimeout(() => { fail(new Error('Server did not answer')); try { ws.close(); } catch { } }, 6000);
      ws.onmessage = ev => {
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === 'hi') { this.id = m.id; this.open = true; clearTimeout(to); ok(this); return; }
        if (m.t === 'room') this.room = m;
        if (m.t === 'left' && this.room) this.room.host = m.host;
        this.emit(m.t, m);
      };
      ws.onclose = () => { clearTimeout(to); const was = this.open; this.open = false; this.room = null; if (was) this.emit('closed', {}); else fail(new Error('Could not reach the server')); };
      ws.onerror = () => { };
    });
  }
  send(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  create(name, pub = false) { this.send({ t: 'create', name, public: pub }); }
  list() { this.send({ t: 'list' }); }
  quick(name) { this.send({ t: 'quick', name }); }
  join(code, name) { this.send({ t: 'join', code, name }); }
  profile(profile, team) { this.send({ t: 'profile', profile, team }); }
  start(settings) { this.send({ t: 'start', settings }); }
  endMatch() { this.send({ t: 'end' }); }
  leave() { this.send({ t: 'leave' }); this.room = null; }
  close() { try { this.ws?.close(); } catch { } this.ws = null; this.room = null; this.open = false; }
}
