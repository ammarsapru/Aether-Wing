# Aetherwing match server

A small Node.js WebSocket server for online matches: rooms with a 4-letter code, the shared lobby, and a
relay for match traffic. The simulation runs in the players' browsers:

- each player's game flies that player's aircraft and sends its state 20 times a second;
- the room host's game also runs the bots, ground units and the score, and sends them 10 times a second;
- weapons are simulated by whoever fired them; a hit is sent to the owner of the target, who applies it;
- if the host leaves, the next player in takes over the bots and the score.

The server itself holds no game rules, so it is cheap to run (one small instance handles many rooms).

## Run locally

```
cd server
npm install
npm start            # ws://localhost:8787  (PORT env var to change)
```

Then serve the client (`npm start` in the repo root, http://localhost:8123). The Online screen fills in
`ws://localhost:8787` by itself when the game runs on localhost.

## Deploy

Any Node 18+ host with WebSocket support works. The game on GitHub Pages is served over HTTPS, so the
server must be reachable over `wss://` (all the hosts below give you that).

- **Render**: New > Blueprint, pick this repo (it reads `render.yaml`), or New > Web Service with root
  directory `server`, build `npm install`, start `npm start`. Free instances sleep when idle and take
  ~30 s to wake on the first connection.
- **Fly.io / Railway**: point the service at the `server` folder, start command `npm start`.

Then put the address in `client/index.html`:

```html
<meta name="aw-server" content="wss://your-server.onrender.com">
```

(Players can also type any server address on the Online screen.)

## Messages

JSON over the socket. Lobby: `create`, `join`, `profile`, `start`, `end`, `leave` from players; `hi`,
`room`, `start`, `left`, `err` from the server. Everything else (`s` plane state, `w` world state, `hit`,
`kill`, `fire`, `cm`, `uhit`, `ukill`) is relayed to the rest of the room, or to one player when the
message has a `to` field. See `client/js/netsync.js`.

## Next steps

- Accounts and saved progress on a database (needs a hosted database account, for example Supabase).
- Moving the host's simulation into the server for cheat-proof matches (the game rules are already plain
  data with no rendering, so they can run in Node).
