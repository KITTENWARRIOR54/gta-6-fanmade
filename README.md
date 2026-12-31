# Ember Shores · Vespera

A single-player 3D browser game set on two coastal islands. Pick up a fare, race across the bridges, fly a helicopter or ride the surf. Vespera has eight jobs and a day–night cycle.

## Run locally

**Double-click `Start Game.bat`.** It installs dependencies on the first run, starts the server and opens [http://127.0.0.1:3000/](http://127.0.0.1:3000/) in your browser. Close the window, or press **Ctrl+C** in it, to stop.

Or from a terminal in the folder containing `package.json`, with [Node.js 24](https://nodejs.org/) installed:

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:3000/](http://127.0.0.1:3000/) in a browser with WebGL 2. For later sessions, just run `npm run dev`. Press **Ctrl+C** to stop the server.

## Play

Follow the GPS to Lume Market, stop the car, press **F** to get out and talk to Jules with **E**. For another route, open **M → Street guide → Jobs**.

| Action | Keys |
| --- | --- |
| Drive, walk or swim | W A S D |
| Look around / change camera | Mouse / C |
| Seat and column levers (first person) | Aim and drag, or L with the arrows |
| Enter or exit / interact | F / E |
| Handbrake or jump / sprint | Space / Shift |
| Helicopter up / down / landing assist | Space / Shift / F |
| Select gear / aim / fire | 1–5 / right click / left click |
| Rain / time of day / 1× or 10× speed | T / N / O |
| Map and pause / recover | M or Esc / R |
| Phone (apps, dealers, market, orders) / pockets | Z / X |

Gamepads and touch controls are supported. Open the map for device-specific controls. Choose **Graphics → Economy** if performance is slow.

Progress saves in your browser. Use **M → Progress → Export** before switching browsers or devices, then **Import** to continue.

## Street economy

- **Grow the jar shelf.** 24 weed strains ship with local product art, type, THC/CBD and terpene notes: 18 Leafly reference strains (Jack Herer, The Original Z, Durban Poison, Pineapple Express, Sherbert, Green Crack, Cherry Pie, Pink Runtz, GMO Cookies, Blue Lobster, RS11, White Runtz, Mac 1, Dosidos, Purple Punch, Gumbo, Glitter Bomb, Amnesia Haze) plus original Breakwater cuts. List any strain from **Pockets (X)** as an 8th, quarter, half, zip, quarter pound, half pound or 454 g pound at your own asking price; buyers circle every 20–45 seconds.
- **60 shared dealers.** The phone's **Dealers** app lists all 60 corners nearest-first. Stock is finite and shared by everyone on the same server (or P2P room); buy any quantity up to what is left, or buy from other real players. The board rotates every 5 minutes, and $5,000 refreshes all 60 dealers at once.
- **Cook bricks at home.** Every house has a stove and an ordering laptop on the kitchen counter. Buy black-market flour ($1,700 a bag, 1 brick per bag) from dealers and lighters ($3) at gas stations. A base stove cooks 1 brick at a time (2:00 cook → 0:45 pour into the mold → 0:10 wrap) and upgrades through 6 bricks per batch ($2,500 / $4,000 / $6,000 / $8,500 / $11,500). Bricks sell for $3,500 on the street.
- **Gang orders.** Accept laptop leads from inside a home you own or are paying off: 3–15 bricks, typically $4,000 each and rarely up to $5,000. Cook the bricks, then meet the gang in person at the pin to hand them over.
- **Heavy pounds.** Pounds (454 g) are physical: buy one on foot or pick one up from your jar and it rides in your hands, slowing you down. You cannot slide behind the wheel while holding one — open a car boot or step to a pickup bed and press **E** to load it into the trunk first. Trunk contents save with your progress, and you can shoulder a pound again from any open boot or pickup bed. Build bundles to fill car trunks for transport.
- **Real-player trading.** In a shared room, walk up to another player on foot and press **E** to open the trade menu: send cash, request cash, hand over items (including weed by the gram) or send a sale offer. Incoming requests and offers appear in the trade inbox with accept/decline buttons; accepted sale payments are held until the goods are delivered, with automatic refunds on timeout or disconnect.

## Play online

Press the **Online** button (above the radar) or **Enter** in-game: create a room and share its code or invite link, join a friend's code, or use **Quick play**. Players see each other on foot, in cars, on bikes, in the helicopter and on skimmers, and can chat. Rooms are peer-to-peer (WebRTC) by default; for always-on public rooms, deploy the tiny relay in [`server/`](server/README.md) (free on Render/Fly/Railway) and connect to it from the panel. See [docs/multiplayer.md](docs/multiplayer.md).

## Put it on GitHub Pages

Push the repo to GitHub, set **Settings → Pages → Source: GitHub Actions**, and the included workflow builds and publishes the game on every push to `main`.

## Build

Run `npm run build` and serve the contents of `dist/`. Preview with `npm run preview` at [http://127.0.0.1:4173/](http://127.0.0.1:4173/).

Built with Three.js (MIT). Textures and sky are adapted from [Poly Haven](https://polyhaven.com/) (CC0). Fonts include Archivo and Barlow Condensed (OFL 1.1) and Yellowtail (Apache 2.0). The build includes their license texts.
