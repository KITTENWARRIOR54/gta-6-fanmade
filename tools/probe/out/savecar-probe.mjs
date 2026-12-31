// src/core/math.ts
var PI = Math.PI;
var TAU = PI * 2;
var DEG = PI / 180;
var { sin, cos, abs, min, max, sqrt, hypot, floor, ceil, round, sign } = Math;
var clamp = (v, a2 = 0, b2 = 1) => min(b2, max(a2, v));
var mix = (a2, b2, t) => a2 + (b2 - a2) * t;
var smooth = (a2, b2, x) => {
  const t = clamp((x - a2) / (b2 - a2));
  return t * t * (3 - 2 * t);
};
var sq = (n) => n * n;
var distSq = (a2, b2) => sq(a2.x - b2.x) + sq(a2.z - b2.z);
var dist = (a2, b2) => sqrt(distSq(a2, b2));
var mod = (n, m) => (n % m + m) % m;
var angle = (a2) => mod(a2 + PI, TAU) - PI;
var bearing = (a2, b2) => Math.atan2(b2.x - a2.x, a2.z - b2.z);
var translate = (p, h, f, r = 0) => ({
  x: p.x + sin(h) * f + cos(h) * r,
  z: p.z - cos(h) * f + sin(h) * r
});
var Random = class _Random {
  constructor(state) {
    this.state = state;
  }
  state;
  next() {
    let x = this.state = this.state + 1831565813 | 0;
    x = Math.imul(x ^ x >>> 15, x | 1);
    x ^= x + Math.imul(x ^ x >>> 7, x | 61);
    return ((x ^ x >>> 14) >>> 0) / 4294967296;
  }
  range(a2, b2) {
    return mix(a2, b2, this.next());
  }
  int(a2, b2) {
    return floor(this.range(a2, b2 + 1));
  }
  pick(array) {
    return array[floor(this.next() * array.length)];
  }
  chance(p) {
    return this.next() < p;
  }
  fork() {
    return new _Random(this.int(1, 2147483646));
  }
};

// src/world/pier.ts
var PIER_Z = -180;
var walk = { x: -57, z: PIER_Z, w: 88, d: 8.44 };
var deck = { x: -130, z: PIER_Z, w: 62, d: 60 };
var DECK_Y = 1.28;
var wheel = {
  x: -140,
  z: PIER_Z,
  y: DECK_Y + 21.49,
  drop: 2.43,
  radius: 18.58,
  seats: 18,
  period: 52,
  platform: { x: -135.46, z: PIER_Z },
  price: 12
};
var shops = [
  { x: -110, z: -197, w: 10.1, d: 7.8, front: 1, shade: 15030594, label: "Italian Ice" },
  { x: -123, z: -197, w: 10.6, d: 7.8, front: 1, shade: 2521475, label: "Star Arcade" },
  { x: -110, z: -163, w: 10.1, d: 7.8, front: -1, shade: 1876625, label: "Seabird Caf\xE9" },
  { x: -123, z: -163, w: 10.6, d: 7.8, front: -1, shade: 15108922, label: "Reel Lucky" }
];
var vendors = shops.map((p, i) => ({
  ...p,
  x: p.x + (i % 2 === 0 ? 1.829 : -1.356),
  z: p.z + p.front * (p.d * 0.5 - 1.387),
  h: p.front === 1 ? PI : 0
}));
var rails = [];
for (const s of [-1, 1]) {
  rails.push({ x: -72.75, z: PIER_Z + s * 4.122, w: 53.07, d: 0.201 });
  rails.push({ x: deck.x, z: PIER_Z + s * 29.83, w: 61.71, d: 0.24 });
  rails.push({ x: -99.14, z: PIER_Z + s * 17, w: 0.214, d: 25.91 });
}
rails.push({ x: -160.86, z: PIER_Z, d: 59.8, w: 0.19 });
var pierLamps = [];
for (const s of [-1, 1]) {
  for (let j = 0; j < 6; j++) pierLamps.push({ x: -38 - 11.33 * j, z: PIER_Z + s * 3.86 });
  for (let j = 0; j < 5; j++) pierLamps.push({ x: -103.53 - j * 13.27, z: PIER_Z + s * 27.97 });
}

// src/world/roads.ts
var AVES = [0, 90, 188, 296, 393, 591, 696, 804, 916, 1020];
var STS = [-532, -418, -313, -215, -90, 37, 161, 270, 376, 484, 601];
var EAST = 5;
var HALF = 8;
var crossing = {
  center: HALF,
  width: 1.72,
  bar: HALF + 1.12,
  thickness: 0.3,
  queue: HALF + 4,
  clearance: 0.31,
  exit: 19
};
var WEST_SHORE = -79;
var NORTH_SHORE = STS[0] - 43;
var SOUTH_SHORE = STS.at(-1) + 48;
var CHANNEL_W = AVES[EAST - 1] + 24;
var CHANNEL_E = AVES[EAST] - 24;
var EAST_SHORE = AVES.at(-1) + 42;

// src/world/sand.ts
var SEA = -1.05;
var beachLevel = 0.13;
var beachXs = [WEST_SHORE - 2, WEST_SHORE, -78, -77, -76, -75, -74, -73, -72, -69, -66, -61, -55, -49, -44, -35];
var sandHeight = (x) => x <= WEST_SHORE ? SEA - 0.86 * clamp((WEST_SHORE - x) * 0.5) : mix(beachLevel, SEA, smooth(-44, WEST_SHORE, x));
function sandMeshHeight(x) {
  for (let i = 1; i < beachXs.length; i++) {
    const a2 = beachXs[i - 1], b2 = beachXs[i];
    if (x <= b2) return mix(sandHeight(a2), sandHeight(b2), clamp((x - a2) / (b2 - a2)));
  }
  return beachLevel;
}
var slope = (x) => Math.atan((sandMeshHeight(x + 1.4) - sandMeshHeight(x - 1.4)) / 2.8);

// src/world/airfields.ts
function pad(number, name, code, x, z, h, y = 0.188) {
  return { key: "helipad-" + number, name, code, x, y, z, h, number };
}
var airfields = [
  pad(1, "Pearl Beach", "PRL", -49, 148, 0.72, 0.157),
  pad(2, "Garden Square", "GDN", 136, -153, PI * 0.638),
  pad(3, "Southbank", "SBK", 644, 90, -PI * 0.612),
  pad(4, "East Point", "EPT", 981, 201, -PI * 0.331)
];
var padRadius = 7.66;
var apron = padRadius + 1.44;

// src/world/pearl.ts
var post = (number, z, name, colour, trim, roof2) => ({ x: -50, z, number, name, colour, trim, roof: roof2 });
var pearlPosts = [
  post(1, -466, "North Point", 3980986, 1590359, 15709256),
  post(2, -321, "Tern Bay", 16170320, 2451297, 3847595),
  post(3, -112, "Lido", 3704498, 1456206, 15961435),
  post(4, 6, "Salt Gardens", 14182284, 1590363, 5948362),
  post(5, 100, "Pearl Beach", 15426641, 1658980, 4440499),
  post(6, 237, "Conch Cove", 4110254, 3164508, 16227157),
  post(7, 402, "Rose Rocks", 15764316, 5585234, 16042070),
  post(8, 563, "South Point", 7584458, 1460575, 14595939)
];
var steps = 11;
var rise = 0.166;
var tread = 0.415;
var deckLevel = beachLevel + steps * rise;
var platform = { x: 0, z: 0, w: 7.08, d: 6.58 };
var canopy = { left: -3.09, right: 3.245, reach: 2.271, slope: 0.119, top: deckLevel + 3.14 };
var stairway = { x: platform.w / 2 + steps * tread / 2, z: 2.041, w: steps * tread, d: 2.086 };
var stairEnd = platform.w / 2 + steps * tread;

// src/world/orla.ts
var door = { x: 818.8, z: -51.6 };
var atOrla = (u, v) => ({ x: door.x - v, z: door.z + u });
var orlaRect = (u, v, width, depth) => ({ ...atOrla(u, v), w: depth, d: width });
var orlaPoint = { ...atOrla(0, 3.2), key: "hotel-orla", name: "Hotel Orla" };
var lobby = orlaRect(0, -8, 26, 16);
var lobbyY = 0.186;
var ceiling = 5.52;
var entryWidth = 3.64;
var awning = { ...orlaRect(0, 5.08, 11, 10.36), low: 4.06, high: 4.82 };
var lift = atOrla(8.56, -15.57);
var lobbyClock = atOrla(-8.56, -15.31);
var desk = atOrla(0, -11.44);
var host = atOrla(1.47, -12.78);
var portals = [-1, 1].map((side) => orlaRect(side * (13 + entryWidth / 2) * 0.5, -0.11, 13 - entryWidth / 2, 0.24));
var trolley = orlaRect(10.89, -9.45, 1.86, 0.88);
var posts = [-0.72, 0.72].map((u) => atOrla(u, 1.15));
var columns = [-5.15, 5.15].flatMap((u) => [0.52, 6.24].map((v) => atOrla(u, v)));
var settees = [-1, 1].flatMap((side) => [
  { u: side * 10.85, v: -5.97, width: 1.18, depth: 4.02 },
  { u: side * 8.2, v: -3.15, width: 3.51, depth: 1.16 }
]);
var tables = [-8.31, 8.31].map((u) => atOrla(u, -5.99));
var planters = [-1, 1].flatMap((s) => [[s * 5.7, -1.45], [s * 11.85, -12.42], [s * 5.51, -13.12], [s * 3.86, 1.11]].map(([u, v]) => atOrla(u, v)));
function round2(p, d2, top, type = "prop") {
  return { ...p, w: d2, d: d2, top, type, round: true };
}
var lobbyProps = [
  { ...orlaRect(0, -11.98, 6.88, 1.15), top: 1.38, type: "prop" },
  ...[-1, 1].map((s) => ({ ...orlaRect(s * 3.11, -14.25, 0.66, 3.68), top: 1.41, type: "prop" })),
  round2(host, 0.62, 2.02),
  { ...trolley, top: 2.23, type: "prop" },
  { ...orlaRect(-8.56, -15.66, 4.4, 0.85), top: 4.85, type: "wall" },
  { ...orlaRect(8.56, -15.79, 4.35, 0.42), top: 4.7, type: "wall" },
  ...settees.map((s) => ({ ...orlaRect(s.u, s.v, s.width, s.depth), top: 1.19, type: "prop" })),
  ...tables.map((p) => round2(p, 1.62, 0.71)),
  ...planters.map((p) => round2(p, 1.07, 1.79)),
  ...posts.map((p) => round2(p, 0.28, 1.24, "bollard")),
  ...columns.map((p) => round2(p, 0.62, awning.low, "wall"))
];
var overDoor = { ...orlaRect(0, -0.05, entryWidth, 0.48), low: 3.6, high: ceiling };
var slab = { ...lobby, low: -4, high: lobbyY };
var towerHeight = 66.34;
var storey = (towerHeight - ceiling) / 19;
var suiteY = ceiling + 16 * storey;
var suiteCeiling = ceiling + 18 * storey;
var suiteWidth = 24.89;
var suite = orlaRect(0, -8, suiteWidth, 16);
var suiteDoor = atOrla(8.56, -13.92);
var bed = orlaRect(-7.33, -11.82, 4.12, 4.94);
var listening = orlaRect(8.72, -4.61, 3.96, 1.02);
var table = orlaRect(1.57, -6.21, 2.81, 1.59);
var couch = orlaRect(1.57, -8.71, 4.63, 1.201);
var curtainX = suiteWidth / 2;
var bedside = [-10.4, -4.26].map((u) => orlaRect(u, -13.51, 1.04, 1.18));
var suitePlants = [atOrla(-11.32, -1.3), atOrla(11.22, -1.31), atOrla(5.49, -14.69)];
var suiteProps = [
  { ...bed, top: 0.894, type: "prop" },
  { ...orlaRect(-2.639, -12.91, 0.112, 4.44), top: suiteCeiling - suiteY, type: "wall" },
  { ...orlaRect(-7.33, -14.55, 6.2, 0.42), top: 2.85, type: "wall" },
  ...bedside.map((p) => ({ ...p, type: "prop", top: 0.85 })),
  { ...listening, top: 1.35, type: "prop" },
  { ...couch, top: 1.025, type: "prop" },
  { ...table, top: 0.55, type: "prop" },
  { ...orlaRect(8.56, -15.79, 4.35, 0.42), top: 4.7, type: "wall" },
  ...suitePlants.map((p) => ({ ...p, w: 1.07, d: 1.07, round: true, type: "prop", top: 1.52 }))
];
var roofY = towerHeight + 0.4;
var roof = orlaRect(0, -18.2, 46, 34);
var stage = orlaRect(0, -5.46, 4.22, 1.31);
var stationMark = atOrla(0, -6.52);
var roofLift = orlaRect(8.56, -18.79, 7.62, 6.42);
var roofSpeakers = [-4, 4].map((u) => atOrla(u, -5.27));
var roofPalms = [
  [-20.77, -3.48],
  [20.77, -3.48],
  [-17.66, -12.81],
  [17.66, -12.81],
  [-21.12, -32.36],
  [21.12, -32.36],
  [-10.24, -30.72],
  [10.24, -30.72],
  [-3.83, -18.36],
  [3.38, -18.36],
  [5.58, -14.69],
  [11.55, -14.69]
].map(([u, v]) => atOrla(u, v));
var roofSeats = [-1, 1].flatMap((s) => [
  orlaRect(s * 14.47, -11.76, 4.17, 1.18),
  orlaRect(s * 15.82, -31.12, 5.38, 1.18)
]);
var roofTables = [-1, 1].flatMap((s) => [
  atOrla(s * 14.47, -9.09),
  atOrla(s * 15.82, -28.58),
  atOrla(s * 18.29, -20.06)
]);
var guests = [
  // u, v, heading, crowd variant. Keep a clear path from the lift.
  [-4.94, -10.72, -1.03, 1],
  [-6.8, -8.94, -1.86, 7],
  [-3.22, -13.8, -1.42, 10],
  [5.39, -8.94, -2.39, 4],
  [7.82, -8.44, -2.85, 0],
  [3.21, -13.42, -1.94, 9],
  [-12.93, -9.29, -0.14, 3],
  [-14.54, -7.64, 2.03, 6],
  [15.82, -9.39, 0.47, 8],
  [-18.92, -18.74, -2.83, 11],
  [-16.76, -20.16, 0.05, 2],
  [17.2, -27.83, -0.36, 5]
].map(([u, v, h, seed]) => ({ ...atOrla(u, v), h, seed }));
var roofProps = [
  ...[-1, 1].flatMap((s) => [orlaRect(0, -18.2 + s * 17, 46.23, 0.23), orlaRect(s * 23, -18.2, 0.23, 34)].map((p) => ({ ...p, top: 3.2, type: "wall" }))),
  { ...roofLift, top: 5.37, type: "wall" },
  { ...stage, top: 1.25, type: "prop" },
  ...[-1, 1].map((s) => ({ ...orlaRect(s * 2.75, -5.27, 1.22, 0.29), top: 1.34, type: "prop" })),
  ...roofSpeakers.map((p) => ({ ...p, w: 1.31, d: 1.36, top: 3.08, type: "wall" })),
  ...[-6.46, 6.46].map((u) => round2(atOrla(u, -3.89), 1.02, 4.27, "wall")),
  ...roofSeats.map((p) => ({ ...p, top: 1.08, type: "prop" })),
  ...roofTables.map((p, i) => round2(p, i % 3 === 2 ? 1.49 : 1.74, i % 3 === 2 ? 1.12 : 0.68)),
  ...roofPalms.map((p) => round2(p, 1.07, 2.02)),
  ...guests.map((p) => round2(p, 0.63, 1.82))
];
var roofSlab = { ...roof, low: towerHeight - 1, high: roofY };
var lid = { ...lobby, low: ceiling, high: suiteY };
var suiteLid = { ...suite, low: suiteCeiling, high: towerHeight };

// src/world/cut-through.ts
var bibMat = { x: 144.38, z: 393.7, w: 5.76, d: 3.28 };
var pin = { x: 139, z: 393 };
var radius = hypot(abs(bibMat.x - pin.x) + bibMat.w * 0.5, abs(bibMat.z - pin.z) + bibMat.d * 0.5) + 0.01;
var cutStart = { ...pin, key: "cut-start", label: "Cut Through", symbol: "C", color: "coral", radius };
var blocks = { x: 139, z: 394, h: PI };
function gate(number, x, z, h, width, label) {
  const p = { x, z };
  return { number, ...p, h, width, label, left: translate(p, h, 0, -width * 0.5), right: translate(p, h, 0, width * 0.5) };
}
var startArch = gate(0, 139, 391.7, PI, 7.36, "Start");
var cutGates = [
  gate(1, 139, 408, PI, 7.7, "Warm-up"),
  gate(2, 139, 428, PI, 7.32, "Vault lane"),
  gate(3, 139, 441, PI, 9.6, "Rejoin"),
  gate(4, 139, 460, PI * 0.75, 8.5, "Left turn"),
  gate(5, 164.5, 461, PI * 0.25, 8.5, "Barrels"),
  gate(6, 164.5, 442, -PI * 0.125, 7.6, "Bank left"),
  gate(7, 149, 430, -PI * 0.15, 6.22, "Home straight"),
  gate(8, 149, 397, 0, 7.6, "Finish")
];
var detour = gate(2, 119, 424, PI, 8.8, "Bypass");
var easyLine = [cutGates[0], { x: 121, z: 415 }, detour, { x: 120, z: 435 }, { x: 126, z: 441 }, { x: 131, z: 438.8 }, cutGates[2]];
var fastLine = [
  blocks,
  ...cutGates.slice(0, 3),
  { x: 141.6, z: 447 },
  { x: 136.4, z: 453 },
  cutGates[3],
  { x: 144, z: 461 },
  ...cutGates.slice(4)
];
function jump(x, z, w, d2, top, style) {
  return { x, z, w, d: d2, top, type: "rail", style, grip: { x, z } };
}
var cutJumps = [
  jump(139, 402, 5.21, 0.407, 0.946, "wall"),
  jump(139, 416, 8.96, 0.128, 1.133, "bars"),
  jump(139, 424, 8.96, 0.44, 1.237, "wall"),
  jump(139, 432, 8.96, 0.109, 1.277, "bars"),
  jump(150, 461, 0.45, 5.4, 1.156, "wall"),
  jump(149, 419, 5.35, 0.132, 1.168, "bars"),
  jump(149, 410, 5.35, 0.446, 1.223, "wall")
];
var headers = [startArch, cutGates[7]].map((g) => ({ ...g, w: g.width + 0.53, d: 0.5, low: 3.58, high: 5.36 }));
var segments = [fastLine, easyLine].flatMap((line) => line.slice(1).map((b2, i) => ({ a: line[i], b: b2 })));

// src/world/pomelo.ts
var yard = { x: 242, z: 244, w: 18.6, d: 28, tile: 0.176 };
var gates = [231.8, 256.2];
var stalls = [
  { x: 237, z: 249, side: 1, seed: 5, name: "NIA\u2019S FRUIT CUPS", colour: 14568999 },
  { x: 247, z: 249, side: -1, seed: 8, name: "ISLAND GRILL", colour: 1211496 },
  { x: 237, z: 239, side: 1, seed: 3, name: "MINT & LIME", colour: 1604738 },
  { x: 247, z: 239, side: -1, seed: 1, name: "THE CRATE", colour: 15047455 }
].map((p) => ({ ...p, yaw: p.side * PI * 0.5 }));
var roofs = [
  ...stalls.map((p) => ({ x: p.x, z: p.z, w: 4.52, d: 6.59, low: 2.37, high: 4.05 })),
  ...gates.map((z) => ({ x: yard.x, z, w: 8, d: 0.58, low: 3.68, high: 5.5 }))
];

// src/world/leisure.ts
var variations = 6;
function arrange() {
  const spots = [], rng = new Random(427032);
  function place(x, z, theme, angle2) {
    spots.push({ id: spots.length, x, z, y: sandMeshHeight(x), incline: slope(x), angle: angle2, theme });
  }
  function row(x, z, count, theme) {
    for (let i = 0; i < count; i++) {
      const k = i - (count - 1) * 0.5;
      place(
        x + rng.range(-1.315, 1.315),
        z + 5.91 * k + rng.range(-0.57, 0.57),
        (theme + i * 5) % variations,
        rng.range(-0.232, 0.232)
      );
    }
  }
  row(-58, -525, 3, 2);
  row(-66, -488, 2, 1);
  row(-51, -438, 2, 5);
  row(-62, -412, 3, 1);
  row(-57, -342, 4, 3);
  row(-67, -283, 2, 2);
  row(-56, -240, 3, 0);
  row(-65, -226, 1, 4);
  row(-47, -148, 2, 0);
  row(-55, -132, 3, 4);
  row(-65, -98, 2, 5);
  row(-62, -65, 2, 3);
  row(-51, -33, 4, 5);
  row(-65, -21, 3, 2);
  row(-58, 33, 2, 3);
  row(-49, 56, 3, 0);
  row(-66, 59, 3, 2);
  place(-61.48, 90.74, 3, -0.166);
  place(-56.47, 92.21, 5, 0.198);
  place(-64.53, 106.66, 0, 0.128);
  place(-59.21, 109.54, 1, -0.185);
  place(-51.17, 131.12, 4, 0.17);
  place(-58.32, 133.21, 2, -0.099);
  row(-66, 151, 4, 5);
  row(-52, 182, 3, 0);
  row(-62, 199, 2, 3);
  row(-65, 221, 2, 2);
  row(-56, 264, 5, 0);
  row(-65, 267, 3, 4);
  row(-51, 315, 3, 5);
  row(-62, 344, 2, 2);
  row(-54, 375, 3, 3);
  row(-59, 425, 2, 1);
  row(-63, 493, 3, 2);
  row(-56, 538, 4, 4);
  row(-61, 588, 2, 0);
  return spots;
}
var picnics = arrange();

// src/world/high-tide.ts
var shoreline = { x: -11.43, z: 119.1, h: -PI / 2 };
var gridPlayer = { ...shoreline, z: 120.16 };
var gridRival = { ...shoreline, z: 118.04 };
var layout = [
  ["court", -26.73, 119.1, 5, "Court exit"],
  ["beach", -61, 119.1, 8.44, "Waterline"],
  ["buoy", -96, 119.1, 7.86, "North turn"],
  ["buoy", -98, 100, 7.75, "Outer buoy"],
  ["buoy", -96, 81, 7.86, "Beach turn"],
  ["beach", -69, 81, 8.44, "Back on sand"],
  ["finish", -43, 81, 7.64, "Finish"]
];
function makeCourse() {
  const points = layout.map(([, x, z]) => ({ x, z }));
  let s = 0;
  return layout.map(([kind, x, z, width, label], index) => {
    const p = points[index], a2 = points[index - 1] ?? shoreline, b2 = points[index + 1];
    const arrival = bearing(a2, p);
    const h = b2 ? arrival + angle(bearing(p, b2) - arrival) * 0.5 : arrival;
    s += dist(a2, p);
    return { kind, x, z, width, label, index, h, s, left: translate(p, h, 0, -width / 2), right: translate(p, h, 0, width / 2) };
  });
}
var tideGates = makeCourse();
var courseLength = tideGates.at(-1).s;
var tidePath = [shoreline, ...tideGates];

// src/world/court.ts
function ledge(x, z, w, d2, top, style) {
  return { x, z, w, d: d2, top, type: "rail", grip: { x, z }, style };
}
var hurdles = [
  ledge(-13.96, 119.5, 0.38, 7.25, 1.034, "wall"),
  ledge(-19, 119, 0.108, 5.6, 1.185, "bars"),
  ledge(-23.95, 118.65, 0.354, 7.15, 1.119, "wall"),
  ledge(-16.56, 107.58, 4.92, 0.108, 1.111, "bars"),
  ledge(-21.43, 112.55, 5.104, 0.42, 1.052, "wall"),
  ledge(-16.26, 125.77, 4.574, 0.36, 0.966, "wall"),
  ledge(-21.5, 129.69, 4.79, 0.108, 1.204, "bars")
];

// src/world/marlin.ts
var marlin = {
  name: "Marlin Motor Works",
  key: "marlin",
  marker: { x: 204, z: 99 },
  bay: { x: 217.5, z: 99, h: -PI * 0.5 },
  approach: { x: 213.15, z: 99, w: 26.3, d: 11.7 },
  building: { x: 221.5, z: 99, w: 32, d: 30.7, h: 7.26 },
  roof: 5.76
};

// src/world/sunline.ts
function stop(x, z, h, place, name, seed, preference, line) {
  const center = { x, z };
  const curb = translate(center, h, 0, 9.65);
  const post2 = translate(curb, h, 4.8, -0.8);
  const base2 = translate(center, h, 0, 4.18);
  const pickup = { ...base2, radius: 9.1, color: "blue", symbol: "S", key: "sunline-" + seed, label: "Sunline \xB7 " + place };
  const drop = { ...base2, radius: 9.1, color: "blue", symbol: "S", key: "arrival-" + seed, label: place };
  return { curb, post: post2, h, name, seed, preference, line, place, pickup, drop };
}
var stops = [
  stop(0, 85, 0, "Solana Hotel", "Noa", 5, "city", "Lido Pier, please. They\u2019re saving me the last seat on the wheel."),
  stop(0, -169, 0, "Lido Pier", "Leon", 2, "express", "North Point. My brother\u2019s about to take the boat out without me."),
  stop(393, -375, 0, "North Point", "Ines", 8, "comfort", "Over the bridge to Highland. I\u2019ve got a cake on my lap, so easy on the turns."),
  stop(696, -245, PI, "Highland", "Ari", 4, "city", "Southbank, by the water. I\u2019m meeting someone I haven\u2019t seen in years."),
  stop(591, 79, PI, "Southbank", "Jo", 1, "express", "Luma Street. My band goes on in five and I\u2019m the drummer."),
  stop(804, 201, PI, "Luma Street", "Max", 10, "comfort", "Port Flores, please. The last driver took the corners on two wheels."),
  stop(696, 432, PI, "Port Flores", "Rae", 3, "city", "Mariner\u2019s End. The sunset from that bridge is worth the trip."),
  stop(393, 426, 0, "Mariner\u2019s End", "Vic", 6, "express", "Tamarind Road, as fast as you can. I\u2019ve got the keys to the whole shop."),
  stop(188, 309, 0, "Tamarind Road", "Luz", 11, "comfort", "Cypress Avenue. Let\u2019s take it easy. I\u2019ve been on the water all day."),
  stop(90, 196, 0, "Cypress Avenue", "Sam", 0, "city", "Back to the Solana, please. Best little stretch of beach in Sunport.")
];

// src/world/sunstop.ts
var shop = {
  sign: { x: 10.63, z: 16.98 },
  curb: { x: 6.24, z: 11.5 },
  door: { x: 24, z: 7 },
  rear: { x: 42, z: 14 },
  till: { x: 27.93, z: 11.59 },
  clerk: { x: 30.3, z: 12.253 },
  bag: { x: 28.15, z: 9.54 },
  service: { x: 36, z: 14 },
  office: { x: 39, z: 4 },
  player: { x: 39.03, z: -2.45 },
  cooler: { x: 34.92, z: 6.5 },
  coffee: { x: 32, z: 16.75 },
  pump: { x: 16.08, z: 6.7 }
};
var aisles = [-1.56, 1.42, 4.47].map((z, i) => ({ x: 30.12, z, w: 5.42, d: 0.91, height: i === 2 ? 1.44 : 1.63 }));
var pumps = [2.3, 11.07].map((z) => ({ x: shop.pump.x, z, w: 1.06, d: 3.1, height: 1.99 }));
var frontPosts = [4.07, 6.1, 7.9, 9.93, 14.91, -0.99].map((z) => ({ x: 22.7, z }));

// src/world/tides.ts
function grid(distant) {
  const xs = distant ? [
    -1190,
    -255,
    -149,
    -101,
    -83,
    -79,
    -75,
    WEST_SHORE + 9,
    CHANNEL_W - 3,
    (CHANNEL_E + CHANNEL_W) / 2,
    CHANNEL_E + 3,
    EAST_SHORE - 3,
    1680,
    2200
  ] : [
    -1190,
    -390,
    -255,
    -196,
    -172,
    -149,
    -121,
    -101,
    -94,
    -90,
    -86,
    -83,
    -81,
    -79,
    -78,
    -77,
    -76,
    -75,
    -74,
    -73,
    -72,
    WEST_SHORE + 9,
    CHANNEL_W - 3,
    CHANNEL_W + 18,
    (CHANNEL_E + CHANNEL_W) / 2,
    CHANNEL_E - 18,
    CHANNEL_E + 3,
    EAST_SHORE - 3,
    1150,
    1680,
    2200
  ];
  const zs = [-1730, -769, NORTH_SHORE + 3];
  for (let z = NORTH_SHORE + 18; z < SOUTH_SHORE - 10; z += distant ? 39 : 13) zs.push(z);
  zs.push(SOUTH_SHORE - 3, 775, 1740);
  return { xs, zs };
}
var standardGrid = grid(false);
var coarseGrid = grid(true);
function divide(rows, start, end, width) {
  const points = [rows[0]];
  for (let i = 1; i < rows.length; i++) {
    const a2 = rows[i - 1], b2 = rows[i];
    const steps2 = b2 > start && a2 < end ? ceil((b2 - a2) / width) : 1;
    for (let k = 1; k < steps2; k++) points.push(Math.fround(mix(a2, b2, k / steps2)));
    points.push(b2);
  }
  return points;
}
var seaGrid = {
  xs: divide([...standardGrid.xs.slice(0, 2), -285, ...standardGrid.xs.slice(2, -2), 1260, ...standardGrid.xs.slice(-2)], -285, 1260, 2.51),
  zs: divide([-1730, -821, ...standardGrid.zs.slice(1, -1), 846, 1740], -821, 846, 2.65)
};
var baseColumns = new Set(standardGrid.xs);
var baseRows = new Set(coarseGrid.zs);

// src/world/surf.ts
var surfLimits = { west: WEST_SHORE - 117, east: WEST_SHORE - 1.48, north: NORTH_SHORE - 42, south: SOUTH_SHORE + 42 };
var boardDocks = pearlPosts.map((p, i) => ({
  id: i,
  x: WEST_SHORE - 3.5,
  z: p.z + 1.84,
  h: -PI / 2,
  post: p.number,
  name: p.name,
  colour: p.colour,
  trim: p.trim
}));
var surfRails = [deck, walk].map((rect) => ({ ...rect, type: "wall", top: 3 }));
var floats = [];
var { west, east, north, south } = surfLimits;
for (let z = north; z < south; z += 32) floats.push({ x: west, z });
for (let x = west; x < east; x += 24) for (const z of [north, south]) {
  if (!floats.some((p) => distSq(p, { x, z }) < 100)) floats.push({ x, z });
}
var escape = 6;
var northTurn = deck.z - deck.d * 0.5 - escape;
var southTurn = deck.z + deck.d * 0.5 + escape;
var seaTurn = deck.x - deck.w * 0.5 - escape;
var inshore = deck.x + deck.w * 0.5 + escape;
var turns = [northTurn, southTurn].flatMap((z) => [{ x: seaTurn, z }, { x: inshore, z }]);

// src/sim/damage.ts
var intact = () => [0, 0, 0, 0, 0, 0];
function readPanels(data) {
  const panels = intact();
  if (Array.isArray(data)) for (let i = 0; i < 6; i++) {
    const n = data[i];
    if (typeof n === "number" && Number.isFinite(n)) panels[i] = clamp(n);
  }
  return panels;
}

// src/sim/tuning.ts
var systems = ["engine", "tyres", "brakes"];
var stock = () => ({ engine: 0, tyres: 0, brakes: 0 });
function readTuning(data) {
  const tune = stock();
  if (data && typeof data === "object") for (const key of systems) {
    const level = data[key];
    if (typeof level === "number" && Number.isFinite(level)) tune[key] = round(clamp(level, 0, 2));
  }
  return tune;
}

// src/sim/vehicle.ts
var models = {
  cabrio: { name: "Solstice S8", length: 4.88, width: 1.94, height: 1.34, wheelbase: 2.91, radius: 0.34, mass: 1.65, maxSpeed: 54, power: 10.4, grip: 1, turns: 2.7, colors: [13184817, 15693900, 1743263, 16576988, 14925704, 3491175] },
  coupe: { name: "Vela GT", length: 4.38, width: 1.91, height: 1.21, wheelbase: 2.57, radius: 0.338, mass: 1.38, maxSpeed: 67, power: 13.2, grip: 1.18, turns: 2.4, colors: [14790948, 15789804, 12659504, 2176073, 2584281, 2107183] },
  sedan: { name: "Regent LX", length: 4.69, width: 1.84, height: 1.47, wheelbase: 2.75, radius: 0.337, mass: 1.6, maxSpeed: 48, power: 8.8, grip: 1, turns: 2.9, colors: [2238771, 15657437, 11252923, 8878452, 5583672, 3294564, 1582375, 2907497] },
  suv: { name: "Mesa Trail", length: 4.74, width: 2, height: 1.88, wheelbase: 2.8, radius: 0.395, mass: 2.3, maxSpeed: 43, power: 8.2, grip: 0.98, turns: 3.1, colors: [15066593, 2236708, 3553340, 4279376, 4938050, 2041912, 15460573] },
  truck: { name: "Foreman V8", length: 5.31, width: 2.06, height: 1.83, wheelbase: 3.24, radius: 0.406, mass: 2.22, maxSpeed: 45, power: 9, grip: 0.9, turns: 3.5, colors: [12764873, 9384483, 15657442, 2368807, 3490651, 1523516] },
  patrol: { name: "City Interceptor", length: 4.84, width: 1.93, height: 1.51, wheelbase: 2.86, radius: 0.356, mass: 1.84, maxSpeed: 58, power: 11, grip: 1.1, turns: 2.5, colors: [1384494] },
  limo: { name: "Aureline L8", length: 7.48, width: 1.98, height: 1.56, wheelbase: 5.23, radius: 0.36, mass: 2.78, maxSpeed: 46, power: 7.35, grip: 1.03, steering: { input: 0.76, lock: 0.604, response: 6.7 }, turns: 3.4, colors: [2504022, 2104870, 15920351, 4333107, 1519413] },
  hatch: { name: "Mimo 3", length: 3.56, width: 1.72, height: 1.49, wheelbase: 2.36, radius: 0.303, mass: 1.054, maxSpeed: 41, power: 8.37, grip: 1.048, steering: { input: 1.23, lock: 1.24, response: 10.8 }, turns: 2.4, colors: [2344865, 16341589, 16760103, 4237804, 7103422, 2109755, 14409166] },
  muscle: { name: "Riptide 440", length: 5.06, width: 1.99, height: 1.38, wheelbase: 2.956, radius: 0.364, mass: 1.826, maxSpeed: 55.5, power: 14.86, grip: 0.964, steering: { input: 0.947, lock: 0.914, response: 7.28 }, turns: 2.6, colors: [14114075, 9584665, 2390407, 14275758, 13971e3, 2696505, 9086265] },
  trail: { name: "Keyline 4\xD74", length: 3.88, width: 1.85, height: 1.873, wheelbase: 2.34, radius: 0.392, mass: 1.587, maxSpeed: 42.5, power: 9.08, grip: 1.019, steering: { input: 1.092, lock: 1.115, response: 8.26 }, turns: 2.7, colors: [16758050, 2590893, 4749667, 12335399, 2507857, 16115911, 9161420] },
  crossover: { name: "Lumera VX", length: 4.868, width: 1.988, height: 1.704, wheelbase: 2.926, radius: 0.381, mass: 2.086, maxSpeed: 61.7, power: 13.51, grip: 1.131, steering: { input: 1.07, lock: 0.954, response: 10.68 }, turns: 2.9, colors: [622226, 14934744, 9584201, 3486023, 3232867, 12568530, 13146967] },
  hardtop: { name: "Bravura 6S", length: 5.04, width: 2.012, height: 1.456, wheelbase: 2.972, radius: 0.36, mass: 1.928, maxSpeed: 59.2, power: 15.46, grip: 0.982, steering: { input: 0.92, lock: 0.932, response: 7.64 }, turns: 2.8, colors: [12660545, 14663206, 5848440, 2432300, 15985633, 2779486, 15495493] },
  lander: { name: "Torren K4", length: 4.752, width: 1.964, height: 1.996, wheelbase: 2.854, radius: 0.411, mass: 2.553, maxSpeed: 45.9, power: 10.44, grip: 1.056, steering: { input: 0.84, lock: 0.868, response: 6.18 }, turns: 3.3, colors: [7508562, 14205334, 4277325, 16447982, 7747881, 4425872, 15702563] },
  compact: { name: "Senda 1.8", length: 4.416, width: 1.783, height: 1.472, wheelbase: 2.648, radius: 0.318, mass: 1.247, maxSpeed: 46.5, power: 8.04, grip: 1.067, steering: { input: 1.157, lock: 1.133, response: 10.06 }, turns: 2.6, colors: [5541078, 13949666, 16447985, 2501694, 8923193, 2723453, 13415810] },
  evsedan: { name: "Corrent EV", length: 4.97, width: 1.93, height: 1.44, wheelbase: 3, radius: 0.35, mass: 2.1, maxSpeed: 63, power: 14, grip: 1.12, steering: { input: 1.04, lock: 1.06, response: 9.4 }, turns: 2.5, colors: [15264742, 1778736, 2060139, 9147548, 10692152, 4216444] },
  evsuv: { name: "Duna Volt", length: 4.9, width: 2.02, height: 1.66, wheelbase: 3.03, radius: 0.4, mass: 2.5, maxSpeed: 54, power: 13, grip: 1.06, steering: { input: 0.92, lock: 0.94, response: 7.6 }, turns: 2.9, colors: [14673120, 2304563, 3043214, 7306590, 10134700, 6037288] },
  evcompact: { name: "Gota EV", length: 4.03, width: 1.8, height: 1.57, wheelbase: 2.6, radius: 0.32, mass: 1.6, maxSpeed: 45, power: 8.6, grip: 1.08, steering: { input: 1.2, lock: 1.18, response: 10.4 }, turns: 2.5, colors: [3130530, 15921380, 16763210, 3890134, 14173535, 8225931] },
  turbohatch: { name: "Fiera T", length: 4.2, width: 1.86, height: 1.45, wheelbase: 2.65, radius: 0.33, mass: 1.35, maxSpeed: 58, power: 12.4, grip: 1.2, steering: { input: 1.26, lock: 1.27, response: 11.2 }, turns: 2.2, colors: [14232363, 16184298, 1843497, 4029912, 13160406, 15770908] },
  evtruck: { name: "Cargador EL", length: 5.45, width: 2.07, height: 1.8, wheelbase: 3.4, radius: 0.42, mass: 2.9, maxSpeed: 47, power: 13.8, grip: 0.98, steering: { input: 0.82, lock: 0.86, response: 6.2 }, turns: 3.2, colors: [3108687, 13620434, 1910065, 12080430, 5596791, 15131348] },
  luxsuv: { name: "Monarca S", length: 4.92, width: 2.05, height: 1.72, wheelbase: 2.99, radius: 0.41, mass: 2.6, maxSpeed: 60, power: 14.2, grip: 1.05, steering: { input: 0.95, lock: 0.92, response: 8.1 }, turns: 2.8, colors: [988706, 15328988, 4016732, 6755100, 2049856, 9271890] },
  supercar: { name: "Halcyon X", length: 4.57, width: 1.97, height: 1.2, wheelbase: 2.63, radius: 0.345, mass: 1.45, maxSpeed: 82, power: 20, grip: 1.3, steering: { input: 1.42, lock: 1.32, response: 12.4 }, turns: 2.1, colors: [16757504, 12590895, 1067432, 15921126, 2303790, 7285644] },
  gtcoupe: { name: "Corsair 450T", length: 4.85, width: 1.96, height: 1.3, wheelbase: 2.8, radius: 0.35, mass: 1.75, maxSpeed: 72, power: 16, grip: 1.22, steering: { input: 1.3, lock: 1.2, response: 11 }, turns: 2.3, colors: [880223, 15001571, 1711654, 10297909, 3757455, 12165739] },
  wagon: { name: "Alameda SW", length: 4.9, width: 1.93, height: 1.55, wheelbase: 2.95, radius: 0.355, mass: 1.95, maxSpeed: 55, power: 11, grip: 1.06, steering: { input: 1.06, lock: 1.02, response: 8.8 }, turns: 2.8, colors: [6058050, 14275781, 2831426, 9194031, 5201259, 1918546] },
  van: { name: "Bahia MPV", length: 5.05, width: 1.95, height: 1.78, wheelbase: 3.1, radius: 0.36, mass: 2.2, maxSpeed: 44, power: 8.5, grip: 1, steering: { input: 0.88, lock: 0.9, response: 6.6 }, turns: 3.3, colors: [15263455, 3163743, 8007736, 6187866, 10133670, 2303531] }
};
var stretched = [-1, -2 / 3, -1 / 3, 0, 1 / 3, 2 / 3, 1];

// src/sim/outfit.ts
var tops = [
  { id: "shell", name: "Daybreak", base: "#fcf9ee", accent: "#d2b997" },
  { id: "sundown", name: "Afterglow", base: "#182039", accent: "#ff854a" },
  { id: "racing", name: "Marlin 08", base: "#ca392b", accent: "#fff4d7" },
  { id: "coast", name: "Sea glass", base: "#21afa0", accent: "#d9ffca" },
  { id: "dusk", name: "Night tide", base: "#493261", accent: "#f9a4b5" }
];
var shorts = [
  { id: "dune", name: "Sand camo", base: "#90805c", accent: "#cbb98d" },
  { id: "black", name: "Graphite", base: "#2d313c", accent: "#d8d5c4" },
  { id: "lagoon", name: "Tidal blue", base: "#1c6179", accent: "#70d8cb" },
  { id: "salt", name: "Linen", base: "#e7d7ba", accent: "#835137" },
  { id: "mango", name: "Citrus", base: "#f38b30", accent: "#6b322d" }
];
var defaultOutfit = () => ({ top: "shell", shorts: "dune" });
var isDefault = (d2) => d2.top === "shell" && d2.shorts === "dune";
function readOutfit(value2) {
  if (!value2 || typeof value2 !== "object") return defaultOutfit();
  const o = value2;
  return { top: tops.find((t) => t.id === o.top)?.id ?? "shell", shorts: shorts.find((t) => t.id === o.shorts)?.id ?? "dune" };
}

// src/sim/skyline-set.ts
var score = "D.B.DDBBDB.DBDB.D.BBDDB.DBDBDDBD";
var topSet = score.replaceAll(".", "").length * 100;
function validSet(value2) {
  if (typeof value2 !== "number" || !Number.isInteger(value2) || value2 < 1 || value2 > topSet) return false;
  for (let high = 0; high <= value2; high += 100) {
    if ((value2 - high) % 65 === 0 && high / 100 + (value2 - high) / 65 <= topSet / 100) return true;
  }
  return false;
}

// src/sim/fleet.ts
var showroom = [
  { kind: "cabrio", price: 620, paint: 13449520, blurb: "An open top and a smooth ride down the coast." },
  { kind: "sedan", price: 425, paint: 11252923, blurb: "A comfortable four-door with predictable handling." },
  { kind: "truck", price: 710, paint: 3034464, blurb: "Heavy V8 pickup with a long wheelbase." },
  { kind: "suv", price: 865, paint: 15066593, blurb: "High clearance and a full-size cabin." },
  { kind: "coupe", price: 1320, paint: 14790948, blurb: "Light, fast and built for the causeway." },
  { kind: "limo", price: 1850, paint: 2504022, blurb: "A quiet stretch with a wide turning circle." },
  { kind: "hatch", price: 315, paint: 2344865, blurb: "A nimble three-door for tight city streets." },
  { kind: "muscle", price: 1180, paint: 14114075, blurb: "A rear-drive fastback with a powerful launch." },
  { kind: "trail", price: 930, paint: 16758050, blurb: "A short 4\xD74 with extra grip in soft sand." },
  { kind: "crossover", price: 1580, paint: 622226, blurb: "A quick all-wheel drive SUV for rainy expressways." },
  { kind: "hardtop", price: 1275, paint: 12660545, blurb: "A broad-shouldered V8 with a heavy right foot." },
  { kind: "lander", price: 1490, paint: 7508562, blurb: "Tall, upright and sure-footed across grass and sand." },
  { kind: "compact", price: 245, paint: 5541078, blurb: "A light four-door with easy steering for city errands." },
  { kind: "evcompact", price: 295, paint: 3130530, blurb: "A quiet city electric with instant torque at every light." },
  { kind: "turbohatch", price: 640, paint: 14232363, blurb: "A sharpened front-driver built for the harbour switchbacks." },
  { kind: "evsedan", price: 920, paint: 15264742, blurb: "A long-range fastback that barely disturbs the air." },
  { kind: "evsuv", price: 980, paint: 14673120, blurb: "A two-tonne family electric that still launches." },
  { kind: "wagon", price: 780, paint: 6058050, blurb: "A long roof and a low load lip for gear runs up the coast." },
  { kind: "van", price: 615, paint: 15263455, blurb: "Seven seats, sliding doors and a flat load floor." },
  { kind: "evtruck", price: 1120, paint: 3108687, blurb: "An electric pickup that tows and powers a job site." },
  { kind: "luxsuv", price: 1690, paint: 988706, blurb: "Coach doors, air springs and a thunderous launch mode." },
  { kind: "gtcoupe", price: 1750, paint: 880223, blurb: "A grand tourer for the causeway at two in the morning." },
  { kind: "supercar", price: 2350, paint: 16757504, blurb: "Mid-engine hybrid hypercar; the whole promenade hears it." }
];
var value = (n, fallback, high) => typeof n === "number" && Number.isFinite(n) ? clamp(n, 0, high) : fallback;
function readCollection(data, current) {
  const stored = [];
  if (Array.isArray(data)) for (const entry of data) {
    if (!entry || typeof entry !== "object") continue;
    const spec = showroom.find((s) => s.kind === entry.kind);
    if (!spec || entry.kind === current || stored.some((c2) => c2.kind === entry.kind)) continue;
    stored.push({
      kind: spec.kind,
      color: round(value(entry.color, spec.paint, 16777215)),
      condition: value(entry.condition, 100, 100),
      panels: readPanels(entry.panels),
      tune: readTuning(entry.tune)
    });
  }
  return stored;
}
var forecourt = [87.35, 110.62, 94.58, 103.51].map((z) => ({ x: 201.43, z, h: marlin.bay.h }));

// src/sim/garage.ts
var garagePoint = { ...marlin.marker, name: marlin.name, key: marlin.key, y: 1.25 };

// src/sim/action/gallery.ts
var arcade = shops[1];
var bay = arcade.w * 0.245;
var arcadePoint = { x: arcade.x + bay, z: arcade.z + arcade.d / 2 + 1.9, y: DECK_Y + 1.4, name: arcade.label, key: "arcade" };

// src/sim/seat.ts
var seatFields = ["height", "recline", "slide", "tilt", "reach"];
var restSeat = () => ({ height: 0, recline: 0, slide: 0, tilt: 0, reach: 0 });
var seat = restSeat();
var seatSpan = { height: 0.09, recline: 14 * DEG, slide: 0.14, tilt: 10 * DEG, reach: 0.09 };
var seatKey = { height: 6e-3, recline: 1.1 * DEG, slide: 7e-3, tilt: 1.1 * DEG, reach: 5e-3 };
var seatScale = { height: 100, recline: 1 / DEG, slide: 100, tilt: 1 / DEG, reach: 100 };
function readSeat(v) {
  const out = restSeat();
  if (!v || typeof v !== "object") return out;
  const o = v;
  for (const f of seatFields) {
    const n = o[f];
    if (typeof n === "number" && Number.isFinite(n)) out[f] = clamp(n, -seatSpan[f], seatSpan[f]);
  }
  return out;
}

// src/sim/progress.ts
var baseStats = () => ({ seconds: 0, metres: 0, biked: 0, flew: 0, landings: 0, walked: 0, swam: 0, surfed: 0, spins: 0, bestAir: 0, fastest: 0, changes: 0 });
var isObject = (o) => !!o && typeof o === "object" && !Array.isArray(o);
var num = (n, a2 = 0, b2 = 1e9, fallback = 0) => typeof n === "number" && Number.isFinite(n) ? clamp(n, a2, b2) : fallback;
var id = (v) => typeof v === "string" && /^[a-z][a-z0-9-]{1,49}$/.test(v) ? v : null;
function point(v) {
  if (!isObject(v) || !Number.isFinite(v.x) || !Number.isFinite(v.z)) return null;
  return { x: num(v.x, -182, 1170), z: num(v.z, -680, 755) };
}
function decode(text) {
  if (!text || text.length > 2e5) return null;
  let o;
  try {
    o = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(o) || o.format !== "breakwater" || o.version !== 1 || !isObject(o.position) || !isObject(o.car) || !isObject(o.jobs) || !Number.isFinite(o.cash)) return null;
  const p = point(o.position);
  if (!p || !Number.isFinite(o.position.h)) return null;
  const jobs = {};
  for (const [key, val] of Object.entries(o.jobs)) {
    if (!id(key) || !isObject(val) || !Number.isFinite(val.runs) || Number(val.runs) < 1) continue;
    jobs[key] = { runs: round(num(val.runs, 1, 1e6)), best: num(val.best, 0.01, 1e6, 1e6), earnings: round(num(val.earnings)), gold: val.gold === true };
  }
  const stats = baseStats();
  if (isObject(o.stats)) for (const key of Object.keys(stats)) stats[key] = num(o.stats[key]);
  const outfit = readOutfit(o.outfit);
  const savedKind = typeof o.car.kind === "string" && Object.hasOwn(models, o.car.kind) ? o.car.kind : "evsedan";
  const savedColor = round(num(o.car.color, 0, 16777215, 2060139));
  const legacy = savedKind === "cabrio" && savedColor === 13449520;
  const kind = legacy ? "evsedan" : savedKind;
  return {
    format: "breakwater",
    version: 1,
    at: num(o.at, 0, 9e12),
    cash: round(num(o.cash)),
    clock: num(o.clock, 0, 24, 16.05),
    rain: !!o.rain,
    health: num(o.health, 1, 100, 100),
    car: { kind, color: legacy ? 2060139 : savedColor, condition: num(o.car.condition, 0, 100, 100), panels: readPanels(o.car.panels), tune: readTuning(o.car.tune) },
    ...isDefault(outfit) ? {} : { outfit },
    ...o.orlaKey === true ? { orlaKey: true } : {},
    ...o.foamLaunch === "tern" ? { foamLaunch: "tern" } : {},
    ...validSet(o.skylineBest) ? { skylineBest: o.skylineBest } : {},
    collection: readCollection(o.collection, kind),
    position: { ...p, h: angle(num(o.position.h, -1e3, 1e3)) },
    jobs,
    tracked: id(o.tracked),
    retry: id(o.retry),
    waypoint: point(o.waypoint),
    stats,
    arrests: round(num(o.arrests)),
    escapes: round(num(o.escapes)),
    incidents: round(num(o.incidents)),
    known: num(o.known, 0, 1),
    fit: typeof o.fit === "string" && /^[a-z]+\|[a-z]+$/.test(o.fit) ? o.fit : "",
    seat: readSeat(o.seat)
  };
}

// tools/probe/savecar-probe.ts
var base = {
  format: "breakwater",
  version: 1,
  at: 1,
  cash: 100,
  clock: 8,
  rain: false,
  health: 100,
  position: { x: 0, z: 0, h: 0 },
  jobs: {},
  tracked: null,
  retry: null,
  waypoint: null,
  arrests: 0,
  escapes: 0,
  incidents: 0
};
var mk = (kind, color) => JSON.stringify({ ...base, car: { kind, color, condition: 100 } });
var a = decode(mk("cabrio", 13449520));
var b = decode(mk("cabrio", 1122867));
var c = decode(mk("evsuv", 14673120));
var d = decode(mk("bogus", 16777215));
console.log("factory cabrio becomes", a?.car.kind, a?.car.color === 2060139 ? "repainted teal" : "WRONG COLOR");
console.log("custom cabrio kept", b?.car.kind, b?.car.color === 1122867);
console.log("bought evsuv kept", c?.car.kind);
console.log("garbage save defaults to", d?.car.kind);
