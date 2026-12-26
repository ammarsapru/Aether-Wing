# Aetherwing

An anime-styled air-combat game that runs in the browser (Three.js r160). Team battles of 1 v 1 up to 20 v 20 (you pick the size, bots fill the seats) over
six hand-built maps, five game modes, an eight-mission offline campaign, online matches with friends,
air-to-ground weapons and a ground war, and a generation ladder from WWII props to fifth-generation jets.

## Run it locally

No build step: the game is plain ES modules, and Three.js loads from a CDN.

```bash
npm start          # serves client/ at http://localhost:8123
npm run server     # optional: the online match server at ws://localhost:8787
```

Any static file server pointed at `client/` works too (for example `python3 -m http.server 8123 -d client`).

## Layout

| Folder | What it holds |
|---|---|
| `client/` | The game: `index.html` and `js/` modules. This folder is what gets deployed. |
| `server/` | The online match server: rooms, lobby and relay (see `server/README.md` to run or deploy it). |
| `tools/jets/` | Scripts used to measure aircraft reference models into `JET_CFG` sections and planforms. |

Main modules in `client/js/`:

- `main.js`: menus, hangar, fleet, saves, lobby and results.
- `battle.js`: the match: flight model, AI, weapons, missiles, damage, HUD.
- `modes.js`: game modes (Sector battle, Kill and shoot, Zone capture, Ground strike, Convoy escort, campaign missions).
- `campaign.js`: the offline missions. `ground.js`: airbases and ground units. `arms.js`: stores, ground attack, rearming.
- `net.js`, `netsync.js`: online play (server link, and who simulates and sends what).
- `data.js`: aircraft, parts, generation ladder, missile parts. `weapons.js`: weapon catalogue and loadouts.
- `models.js`, `anim.js`, `geo.js`, `materials.js`, `decals.js`, `lod.js`: procedural aircraft models and moving parts.
- `world.js`, `stages.js`: terrain, maps and scenery. `fx.js`, `grade.js`: effects and the anime look.

## Multiplayer-ready rules

Every system follows three rules so it can move onto a match server without a rewrite:

1. Game logic never touches rendering.
2. Player actions travel as input data (`p.ctl`), not direct function calls.
3. Game state is plain data a server could own.

## Deploy

Pushing to `main` deploys `client/` to GitHub Pages (`.github/workflows/pages.yml`). The match server is
deployed separately (`render.yaml`, see `server/README.md`); put its `wss://` address in the
`aw-server` meta tag in `client/index.html`.

## Credits

- [Three.js](https://threejs.org) (MIT).
- Aircraft shapes were measured from FlightGear aircraft models (GPL) and published dimensions. The
  reference models themselves are not included in this repository.
