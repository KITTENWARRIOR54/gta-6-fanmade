# Ember Shores — public server

An authoritative relay (Node + `ws`) that holds multiplayer rooms open
24/7 so friends can drop in any time — no host-friend required.

It does **not** run the full simulation (each client still simulates its
own body, cars and world), but it is the referee for the shared layer:
rooms/rosters, movement validation (speed/teleport clamping with
corrections sent back to the sender; legit respawns re-acquire after a
few consistent snapshots), gunfire (clients report shot origin/aim only —
the server ray-tests tracked positions, rate-limits per weapon, and emits
the damage itself; client-claimed damage is ignored), and server
timestamps/ticks stamped on every accepted snapshot for interpolation.
Rooms live in memory: restart the process and public rooms reset.

## Run it locally

```sh
npm install
PORT=8080 node server.mjs
```

Health check: `GET /health` → `{ ok, rooms, players }`.

Then in the game: **Online → Public server → `ws://localhost:8080`** →
Connect server → Host public room / pick a room from the list.

## Deploy it free (pick one)

Your game is on GitHub Pages (`https://you.github.io/repo/`); this server
just needs a public `wss://` address players can connect to.

- **Render (free, sleeps when idle):** repo → *New → Web Service* →
  root directory `server`, runtime Node, build `npm install`, start
  `node server.mjs` — or use the repo's `render.yaml` blueprint.
  First visit after idle takes ~30–60 s to wake (the game retries).
- **Fly.io:** `fly launch` in this folder (uses the `Dockerfile`),
  `fly deploy`, then `wss://your-app.fly.dev`.
- **Railway / Koyeb / any PaaS:** point it at the `server/` folder or
  the Dockerfile; set `PORT` if the platform asks (the app reads `$PORT`).
- **A VPS / home PC:** `docker build -t ember-net . && docker run -d -p 8080:8080 ember-net`
  behind your domain/reverse proxy with TLS (`wss://` needs HTTPS certs
  when the game is served over HTTPS — [Caddy](https://caddyserver.com)
  does this automatically).

## Using it

- **Public rooms** show in everyone's lobby list with player counts.
  Host one from the panel ("Host public room"); it stays listed until
  empty.
- **Private code rooms** on the server work like before (type a code,
  Create/Join) but stay unlisted.
- **Invite links** minted in a server room look like
  `https://you.github.io/repo/?room=<id>&server=wss://your-server…` —
  opening one pre-fills everything; friends just press Join.
- The address is remembered per browser (localStorage), or baked into
  the site at build time with `VITE_NET_SERVER=wss://… npm run build`.
- **Shared 60-dealer market:** this server is the stock authority for every
  connected player. Clients fetch the market on connect, buy through
  `market:buy` (the server deducts stock so two players cannot claim the
  same last item, then notifies the others), and pay for a global instant
  rotation through `market:refresh` (short cooldown, queued so a payer
  still gets a fresh board). Dealer stock lives in memory next to rooms.
- **Player trades:** `trade` messages are validated and relayed only
  between members of the same room (rate-limited, no server-side cash or
  item simulation).
- `/health` includes `marketRotation`, `marketDealers` and
  `marketNextRefreshAt` for the shared board.

## Notes

- State messages are clamped/validated and rate-limited (40/s/client,
  chat 5/s); rooms cap at 12 players. Anyone who knows the address can
  connect — run it for friends, and treat your server's chat like any
  public chat.
- Deploy this server and give players its `wss://` address (or bake it in
  with `VITE_NET_SERVER`) to get the authoritative sync + validated
  gunplay; peer-to-peer rooms keep the older trusted-friends model.
- No database, no accounts, no game state persists across restarts.
