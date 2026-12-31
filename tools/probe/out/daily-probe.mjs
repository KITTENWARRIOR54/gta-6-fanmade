// src/core/math.ts
var PI = Math.PI;
var TAU = PI * 2;
var DEG = PI / 180;
var { sin, cos, abs, min, max, sqrt, hypot, floor, ceil, round, sign } = Math;
var clamp = (v, a = 0, b = 1) => min(b, max(a, v));
var mix = (a, b, t) => a + (b - a) * t;
var approach = (a, b, step) => a + clamp(b - a, -step, step);
var smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
var damp = (a, b, rate, dt) => mix(a, b, 1 - Math.exp(-rate * dt));
var sq = (n) => n * n;
var distSq = (a, b) => sq(a.x - b.x) + sq(a.z - b.z);
var dist = (a, b) => sqrt(distSq(a, b));
var mod = (n, m) => (n % m + m) % m;
var angle = (a) => mod(a + PI, TAU) - PI;
var dampAngle = (a, b, rate, dt) => a + damp(0, angle(b - a), rate, dt);
var bearing = (a, b) => Math.atan2(b.x - a.x, a.z - b.z);
var translate = (p2, h, f, r = 0) => ({
  x: p2.x + sin(h) * f + cos(h) * r,
  z: p2.z - cos(h) * f + sin(h) * r
});
var along = (a, b, t) => ({ x: mix(a.x, b.x, t), z: mix(a.z, b.z, t) });
function project(a, b, p2) {
  const dx = b.x - a.x, dz = b.z - a.z;
  return clamp(((p2.x - a.x) * dx + (p2.z - a.z) * dz) / (dx * dx + dz * dz || 1));
}
function inside(p2, rect, pad2 = 0) {
  return abs(p2.x - rect.x) <= rect.w * 0.5 + pad2 && abs(p2.z - rect.z) <= rect.d * 0.5 + pad2;
}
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
  range(a, b) {
    return mix(a, b, this.next());
  }
  int(a, b) {
    return floor(this.range(a, b + 1));
  }
  pick(array) {
    return array[floor(this.next() * array.length)];
  }
  chance(p2) {
    return this.next() < p2;
  }
  fork() {
    return new _Random(this.int(1, 2147483646));
  }
};

// src/world/spatial.ts
var Grid = class {
  constructor(step = 36) {
    this.step = step;
  }
  step;
  cells = /* @__PURE__ */ new Map();
  seen = /* @__PURE__ */ new Set();
  visit(x, z, w, d, fn) {
    const x0 = floor((x - w * 0.5) / this.step), x1 = floor((x + w * 0.5) / this.step);
    const z0 = floor((z - d * 0.5) / this.step), z1 = floor((z + d * 0.5) / this.step);
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) fn(iz * 65536 + ix);
  }
  add(obj) {
    this.visit(obj.x, obj.z, obj.w, obj.d, (key) => {
      let cell = this.cells.get(key);
      if (!cell) this.cells.set(key, cell = []);
      cell.push(obj);
    });
  }
  remove(obj) {
    this.visit(obj.x, obj.z, obj.w, obj.d, (key) => {
      const cell = this.cells.get(key);
      if (!cell) return;
      const i = cell.indexOf(obj);
      if (i >= 0) cell.splice(i, 1);
      if (!cell.length) this.cells.delete(key);
    });
  }
  at(p2) {
    return this.cells.get(floor(p2.z / this.step) * 65536 + floor(p2.x / this.step)) ?? [];
  }
  query(x, z, w, d, result = []) {
    this.seen.clear();
    result.length = 0;
    this.visit(x, z, w, d, (key) => {
      const cell = this.cells.get(key);
      if (!cell) return;
      for (const obj of cell) {
        if (!this.seen.has(obj) && abs(obj.x - x) <= (w + obj.w) * 0.5 && abs(obj.z - z) <= (d + obj.d) * 0.5) {
          this.seen.add(obj);
          result.push(obj);
        }
      }
    });
    return result;
  }
};
function circleVsSolid(p2, radius2, s) {
  const dx = p2.x - s.x, dz = p2.z - s.z;
  const hw = s.w * 0.5, hd = s.d * 0.5;
  if (abs(dx) > radius2 + hw || abs(dz) > radius2 + hd) return null;
  if (s.round) {
    const d2 = hypot(dx, dz);
    if (d2 >= radius2 + hw) return null;
    return { nx: d2 ? dx / d2 : 1, nz: d2 ? dz / d2 : 0, depth: radius2 + hw - d2 };
  }
  const sx = dx - clamp(dx, -hw, hw), sz = dz - clamp(dz, -hd, hd);
  const d = hypot(sx, sz);
  if (d >= radius2) return null;
  if (d > 1e-6) return { nx: sx / d, nz: sz / d, depth: radius2 - d };
  if (hw - abs(dx) < hd - abs(dz)) return { nx: dx < 0 ? -1 : 1, nz: 0, depth: hw - abs(dx) + radius2 };
  return { nx: 0, nz: dz < 0 ? -1 : 1, depth: hd - abs(dz) + radius2 };
}
function traceBox(a, b, s, pad2 = 0) {
  const hw = s.w * 0.5 + pad2, hd = s.d * 0.5 + pad2;
  const dx = b.x - a.x, dz = b.z - a.z;
  const x = a.x - s.x, z = a.z - s.z;
  if (abs(dx) < 1e-8 && abs(x) > hw || abs(dz) < 1e-8 && abs(z) > hd) return 1;
  const tx0 = (-hw - x) / (dx || 1e-12), tx1 = (hw - x) / (dx || 1e-12);
  const tz0 = (-hd - z) / (dz || 1e-12), tz1 = (hd - z) / (dz || 1e-12);
  const entry = max(0, min(tx0, tx1), min(tz0, tz1));
  const exit = min(1, max(tx0, tx1), max(tz0, tz1));
  return entry <= exit ? entry : 1;
}

// src/world/orla.ts
var orlaId = 341;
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
var inLobby = (p2, pad2 = 0) => inside(p2, lobby, pad2);
function round2(p2, d, top, type = "prop") {
  return { ...p2, w: d, d, top, type, round: true };
}
var lobbyProps = [
  { ...orlaRect(0, -11.98, 6.88, 1.15), top: 1.38, type: "prop" },
  ...[-1, 1].map((s) => ({ ...orlaRect(s * 3.11, -14.25, 0.66, 3.68), top: 1.41, type: "prop" })),
  round2(host, 0.62, 2.02),
  { ...trolley, top: 2.23, type: "prop" },
  { ...orlaRect(-8.56, -15.66, 4.4, 0.85), top: 4.85, type: "wall" },
  { ...orlaRect(8.56, -15.79, 4.35, 0.42), top: 4.7, type: "wall" },
  ...settees.map((s) => ({ ...orlaRect(s.u, s.v, s.width, s.depth), top: 1.19, type: "prop" })),
  ...tables.map((p2) => round2(p2, 1.62, 0.71)),
  ...planters.map((p2) => round2(p2, 1.07, 1.79)),
  ...posts.map((p2) => round2(p2, 0.28, 1.24, "bollard")),
  ...columns.map((p2) => round2(p2, 0.62, awning.low, "wall"))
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
  ...bedside.map((p2) => ({ ...p2, type: "prop", top: 0.85 })),
  { ...listening, top: 1.35, type: "prop" },
  { ...couch, top: 1.025, type: "prop" },
  { ...table, top: 0.55, type: "prop" },
  { ...orlaRect(8.56, -15.79, 4.35, 0.42), top: 4.7, type: "wall" },
  ...suitePlants.map((p2) => ({ ...p2, w: 1.07, d: 1.07, round: true, type: "prop", top: 1.52 }))
];
function installSuite(city2, b) {
  const lot = { x: b.x, z: b.z, w: b.w, d: b.d, type: "wall" };
  city2.solid({ ...lot, bottom: ceiling, top: suiteY });
  city2.solid({ ...lot, bottom: suiteCeiling, top: b.h + 0.4 });
  const side = (b.d - suiteWidth) * 0.5;
  const walls2 = [orlaRect(0, -0.074, suiteWidth, 0.152), orlaRect(0, -(b.w + 16) * 0.5, suiteWidth, b.w - 16)];
  for (const s of [-1, 1]) walls2.push(orlaRect(s * (curtainX + side * 0.5), -b.w * 0.5, side, b.w));
  for (const p2 of walls2) city2.solid({ ...p2, top: suiteCeiling, bottom: suiteY, type: "wall" });
  for (const p2 of suiteProps) city2.solid({ ...p2, bottom: suiteY, top: suiteY + p2.top });
}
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
  ...[-1, 1].flatMap((s) => [orlaRect(0, -18.2 + s * 17, 46.23, 0.23), orlaRect(s * 23, -18.2, 0.23, 34)].map((p2) => ({ ...p2, top: 3.2, type: "wall" }))),
  { ...roofLift, top: 5.37, type: "wall" },
  { ...stage, top: 1.25, type: "prop" },
  ...[-1, 1].map((s) => ({ ...orlaRect(s * 2.75, -5.27, 1.22, 0.29), top: 1.34, type: "prop" })),
  ...roofSpeakers.map((p2) => ({ ...p2, w: 1.31, d: 1.36, top: 3.08, type: "wall" })),
  ...[-6.46, 6.46].map((u) => round2(atOrla(u, -3.89), 1.02, 4.27, "wall")),
  ...roofSeats.map((p2) => ({ ...p2, top: 1.08, type: "prop" })),
  ...roofTables.map((p2, i) => round2(p2, i % 3 === 2 ? 1.49 : 1.74, i % 3 === 2 ? 1.12 : 0.68)),
  ...roofPalms.map((p2) => round2(p2, 1.07, 2.02)),
  ...guests.map((p2) => round2(p2, 0.63, 1.82))
];
var roofSlab = { ...roof, low: towerHeight - 1, high: roofY };
var lid = { ...lobby, low: ceiling, high: suiteY };
var suiteLid = { ...suite, low: suiteCeiling, high: towerHeight };
function installOrla(city2, b) {
  const half = (b.d - lobby.d) * 0.5;
  for (const side of [-1, 1]) city2.solid({ ...orlaRect(side * (13 + half * 0.5), -b.w * 0.5, half, b.w), top: ceiling, type: "wall" });
  city2.solid({ ...orlaRect(0, -(b.w + 16) * 0.5, 26, b.w - 16), top: ceiling, type: "wall" });
  installSuite(city2, b);
  for (const p2 of roofProps) city2.solid({ ...p2, bottom: roofY, top: roofY + p2.top });
  for (const p2 of portals) city2.solid({ ...p2, top: ceiling, type: "wall" });
  for (const roof2 of [awning, overDoor]) city2.solid({ ...roof2, bottom: roof2.low, top: roof2.high, type: "wall" });
  for (const prop of lobbyProps) city2.solid(prop);
}

// src/world/districts.ts
var families = {
  deco: ["picture-house", "ocean-liner"],
  villa: ["gable", "courtyard"],
  tower: ["needle", "terraces"],
  brick: ["exchange", "foundry"],
  dock: ["northlight", "port-office"],
  resort: ["veranda", "flutes"]
};
function family(b) {
  const first = b.block.buildings.find((other2) => other2.face === b.face) ?? b;
  const start = first.seed >>> 3 ^ b.block.i ^ b.block.j;
  return families[b.style][start + b.id - first.id & 1];
}
var floorY = (j) => j ? 4.4 + 3.26 * (j - 1) : 0;
function masses(b) {
  const result = [];
  const { x, z, w, d, storeys: n, seed, face } = b;
  const hand = seed % 2 ? 1 : -1;
  function add(end, width = w, depth = d, dx = 0, dz = 0, radius2 = 0) {
    const first = result.at(-1)?.end ?? 0;
    if (first >= end) return;
    result.push({ first, end, bottom: floorY(first), top: floorY(end), x: x + face * dx, z: z + hand * dz, w: width, d: depth, radius: radius2 });
  }
  switch (family(b)) {
    case "ocean-liner":
      add(1);
      add(n, w, d, 0, 0, min(2.45 + seed % 8 * 0.14, d * 0.17));
      break;
    case "needle": {
      const span = 0.58 + 0.027 * (seed % 5);
      add(2);
      add(n - max(1, floor(n * 0.12)), w * 0.72, d * span, w * 0.06, d * 0.055);
      add(n, w * 0.56, d * (span - 0.13), w * 0.06, d * 0.055);
      break;
    }
    case "terraces":
      add(max(2, floor(n * 0.38)));
      add(floor(n * 0.64), w * 0.88, d * 0.91, -w * 0.042, d * 0.027);
      add(floor(n * 0.83), w * 0.76, d * 0.79, -w * 0.085, d * 0.069);
      add(n, w * 0.64, d * 0.66, -w * 0.127, d * 0.107);
      break;
    case "veranda":
      add(1);
      add(n - 1, w - 3.2, d - 2.3);
      add(n, w - 6.6, d - 7.2);
      break;
    case "flutes":
      add(n - 1);
      add(n, w - 2.65, d * 0.81);
      break;
    default:
      add(n);
  }
  return result;
}
function faceBasis(b, k, m) {
  const yaw = b.face * PI * 0.5 + k * PI * 0.5, front = k % 2 === 0;
  const dist2 = (front ? m.w : m.d) * 0.5;
  return { x: m.x + sin(yaw) * dist2, z: m.z + cos(yaw) * dist2, yaw, w: (front ? m.d : m.w) - 2 * m.radius };
}

// src/world/rooftops.ts
function installBuilding(city2, b) {
  const style = family(b);
  const { x, z, w, d, h } = b;
  if (b.style === "villa" || style === "exchange" || style === "northlight") {
    city2.solid({ x, z, w, d, top: h + 0.4, type: "wall" });
    return;
  }
  const levels = masses(b);
  const m = levels[levels.length - 1];
  for (const level of levels) {
    const { x: x2, z: z2, w: w2, d: d2, bottom } = level;
    city2.solid({ x: x2, z: z2, w: w2, d: d2, bottom: bottom || void 0, top: level.top + (level.radius ? 0.53 : 0.19), deck: true, type: "wall" });
  }
  const span = m.d, depth = m.w, hand = b.seed % 2 ? 1 : -1;
  function box(u, v, width, length, top, deck2 = false, bottom = 0.18) {
    city2.solid({
      x: m.x + b.face * v,
      z: m.z - b.face * u,
      w: length,
      d: width,
      bottom: h + bottom,
      top: h + top,
      type: "wall",
      deck: deck2
    });
  }
  switch (style) {
    case "picture-house":
      box(0, depth / 2 - 1.22, Math.min(9.6, span * 0.46) * 1.55, 2.7, 4.84);
      break;
    case "ocean-liner":
      box(0, 0, span * 0.69, depth * 0.59, 1.79, true, 0.52);
      for (const side of [-1, 1]) box(side * span * 0.114, 0, 2.08, 2.08, 3.37, false, 1.78);
      break;
    case "needle": {
      const size = 3 + b.seed % 4;
      box(0, 0, span * 0.83, depth * 0.7, size + 0.42, true);
      box(hand * span * 0.28, 0, span * 0.19, depth * 0.32, size + 2.54, false, size + 0.18);
      box(hand * span * 0.28, 0, 0.48, 0.48, size + 10.4, false, size + 2.4);
      break;
    }
    case "terraces":
      box(hand * span * 0.1, 0, span * 0.64, depth * 0.67, 2.66, true);
      break;
    case "foundry":
      box(span * 0.259 * hand, -depth * 0.17, 4.18, 4.18, 5.98);
      box(-span * 0.259 * hand, -depth * 0.33, 1.72, 1.84, 4.75);
      break;
    case "port-office":
      box(span * 0.18 * hand, depth * 0.22, span * 0.47 + 1.86, depth * 0.46 + 1.6, 4.12, true);
      box(span * 0.18 * hand, depth * 0.22, 2.1, 0.3, 8.28, false, 3.98);
      break;
    case "veranda":
      box(0, 0, span * 0.77, depth * 0.64, 2.925);
      for (const side of [-1, 1]) box(side * span * 0.23, depth * 0.4, 4.39, 0.88, 2.27);
      break;
    case "flutes":
      for (let i = -2; i <= 2; i++) {
        const n = Math.abs(i);
        box(i * span * 0.166, 0, span * 0.163, depth * (0.69 - 0.12 * n), 2.53 + (2 - n) * 1.24, true);
      }
  }
  if (style === "picture-house" || style === "foundry" || style === "terraces" || style === "port-office")
    box(-span * 0.263 * hand, -depth * 0.186, 3.86, 3.14, 2.14);
}

// src/world/cut-through.ts
var bibMat = { x: 144.38, z: 393.7, w: 5.76, d: 3.28 };
var pin = { x: 139, z: 393 };
var radius = hypot(abs(bibMat.x - pin.x) + bibMat.w * 0.5, abs(bibMat.z - pin.z) + bibMat.d * 0.5) + 0.01;
var cutStart = { ...pin, key: "cut-start", label: "Cut Through", symbol: "C", color: "coral", radius };
var blocks = { x: 139, z: 394, h: PI };
function gate(number, x, z, h, width, label) {
  const p2 = { x, z };
  return { number, ...p2, h, width, label, left: translate(p2, h, 0, -width * 0.5), right: translate(p2, h, 0, width * 0.5) };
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
function jump(x, z, w, d, top, style) {
  return { x, z, w, d, top, type: "rail", style, grip: { x, z } };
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
var dividers = [
  { x: 134.31, z: 424, w: 0.45, d: 21, top: 2.51 },
  { x: 143.69, z: 424, w: 0.45, d: 21, top: 2.51 },
  { x: 137, z: 447, w: 5.58, d: 1.23, top: 2.26 },
  { x: 141, z: 453, w: 5.58, d: 1.23, top: 2.26 }
];
var drums = [{ x: 160.8, z: 448 }, { x: 168.2, z: 448 }, { x: 160.8, z: 450 }, { x: 168.2, z: 450 }];
function installCut(city2) {
  for (const s of cutJumps) city2.solid(s);
  for (const s of dividers) city2.solid({ ...s, type: "wall" });
  for (const p2 of drums) city2.solid({ ...p2, type: "prop", top: 1.52, w: 1.22, d: 1.22, round: true });
  for (const g of [startArch, ...cutGates, detour]) for (const p2 of [g.left, g.right]) {
    const arch = g.number === 8 || g.number === 0, r = arch ? 0.51 : 0.27;
    city2.solid({ ...p2, type: "wall", top: arch ? 5.28 : 3.21, w: r, d: r, round: true });
  }
}
var headers = [startArch, cutGates[7]].map((g) => ({ ...g, w: g.width + 0.53, d: 0.5, low: 3.58, high: 5.36 }));
var segments = [fastLine, easyLine].flatMap((line) => line.slice(1).map((b, i) => ({ a: line[i], b })));
function onTrack(p2) {
  if (p2.x < 115 || p2.x > 169 || p2.z < 391 || p2.z > 465) return false;
  if (inside(p2, bibMat)) return true;
  for (const { a, b } of segments) {
    const t = project(a, b, p2);
    if ((a.x + (b.x - a.x) * t - p2.x) ** 2 + (a.z + (b.z - a.z) * t - p2.z) ** 2 < 2.18 ** 2) return true;
  }
  return false;
}

// src/world/pomelo.ts
var yard = { x: 242, z: 244, w: 18.6, d: 28, tile: 0.176 };
var gates = [231.8, 256.2];
var stalls = [
  { x: 237, z: 249, side: 1, seed: 5, name: "NIA\u2019S FRUIT CUPS", colour: 14568999 },
  { x: 247, z: 249, side: -1, seed: 8, name: "ISLAND GRILL", colour: 1211496 },
  { x: 237, z: 239, side: 1, seed: 3, name: "MINT & LIME", colour: 1604738 },
  { x: 247, z: 239, side: -1, seed: 1, name: "THE CRATE", colour: 15047455 }
].map((p2) => ({ ...p2, yaw: p2.side * PI * 0.5 }));
function inYard(p2) {
  return abs(p2.x - yard.x) < yard.w * 0.5 && abs(p2.z - yard.z) < yard.d * 0.5;
}
function installYard(city2) {
  for (const p2 of stalls) city2.solid({ x: p2.x, z: p2.z, w: 3.58, d: 6.14, top: 2.52, type: "wall" });
  for (const z of gates) for (const side of [-1, 1]) {
    city2.solid({ x: yard.x + side * 3.64, z, w: 0.59, d: 0.59, top: 4.96, type: "wall" });
  }
}
var roofs = [
  ...stalls.map((p2) => ({ x: p2.x, z: p2.z, w: 4.52, d: 6.59, low: 2.37, high: 4.05 })),
  ...gates.map((z) => ({ x: yard.x, z, w: 8, d: 0.58, low: 3.68, high: 5.5 }))
];

// src/world/pier.ts
var PIER_Z = -180;
var walk = { x: -57, z: PIER_Z, w: 88, d: 8.44 };
var deck = { x: -130, z: PIER_Z, w: 62, d: 60 };
var DECK_Y = 1.28;
var gateway = { x: -15.36, z: PIER_Z };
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
var vendors = shops.map((p2, i) => ({
  ...p2,
  x: p2.x + (i % 2 === 0 ? 1.829 : -1.356),
  z: p2.z + p2.front * (p2.d * 0.5 - 1.387),
  h: p2.front === 1 ? PI : 0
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
function onPier(p2) {
  return p2.x <= -13 && p2.x >= -161 && abs(p2.z - PIER_Z) <= 30 && (inside(p2, walk) || inside(p2, deck));
}
function pierY(x) {
  return mix(0.189, DECK_Y, clamp((-x - 32) / 37));
}
function installPier(city2) {
  for (const r of rails) city2.solid({ ...r, type: "rail", top: pierY(r.x) + 1.1 });
  for (const p2 of pierLamps) city2.solid({ ...p2, w: 0.179, d: 0.179, top: pierY(p2.x) + 4.77, type: "bollard", round: true });
  for (const s of [-1, 1]) {
    city2.solid({ x: gateway.x, z: PIER_Z + s * 4.119, w: 1.04, d: 1.102, top: 6.32, type: "wall" });
    for (const dx of [-1, 1]) city2.solid({ x: wheel.x + dx * 3.17, z: wheel.z + s * 10.176, w: 1.26, d: 1.388, top: 5.83, type: "wall" });
  }
  city2.solid({ x: wheel.x, z: wheel.z, w: 5.73, d: 9.38, top: 4.7, type: "wall" });
  city2.solid({ x: -133.02, z: -185.5, w: 2.96, d: 3.23, top: 4.71, type: "wall" });
  for (const p2 of shops) city2.solid({ ...p2, type: "wall", top: DECK_Y + 4.53 });
}

// src/world/roads.ts
var AVES = [0, 90, 188, 296, 393, 591, 696, 804, 916, 1020];
var STS = [-532, -418, -313, -215, -90, 37, 161, 270, 376, 484, 601];
var EAST = 5;
var BRIDGES = [1, 5, 9];
var avenueNames = ["Mirage Drive", "Cypress Avenue", "Tamarind Road", "Vista Boulevard", "Skipper Quay", "Southbank", "Helix Avenue", "Luma Street", "Foundry Road", "Crown Parkway"];
var streetNames = ["Point Road", "North Causeway", "Lido Street", "Sunrise Boulevard", "Museum Way", "Sol Causeway", "Lantern Street", "King Street", "Dean Road", "Channel Pass", "Port Road"];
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
var LANE = 2.55;
var PARK = 6.35;
function other(r, from) {
  return r.a === from ? r.b : r.a;
}
function lanePose(r, reverse, s, side = LANE) {
  const h = reverse ? r.h + PI : r.h;
  return { ...translate(reverse ? r.b : r.a, h, s, side), h };
}
var StreetGraph = class {
  roads = [];
  nodes = [];
  grid = new Grid(64);
  constructor() {
    for (let i = 0; i < AVES.length; i++) for (let j = 0; j < STS.length; j++) {
      const cross = i > 0 && i < AVES.length - 1 && j > 0 && j < STS.length - 1 && (i !== EAST - 1 && i !== EAST || BRIDGES.includes(j));
      const signal = j === 5 || cross && (i === 2 || i === 7 || BRIDGES.includes(j) || (i + j) % 3 === 0);
      const node = { id: this.nodes.length, i, j, x: AVES[i], z: STS[j], roads: [], signal };
      this.nodes.push(node);
      if (i && (i !== EAST || BRIDGES.includes(j))) this.link(this.get(i - 1, j), node, streetNames[j], i === EAST);
      if (j) this.link(this.get(i, j - 1), node, avenueNames[i], false);
    }
  }
  get(i, j) {
    return this.nodes[i * STS.length + j];
  }
  link(a, b, name, bridge) {
    const road = {
      id: this.roads.length,
      a,
      b,
      h: bearing(a, b),
      name,
      len: dist(a, b),
      w: abs(a.x - b.x) + 2 * HALF,
      d: abs(a.z - b.z) + 2 * HALF,
      x: (a.x + b.x) * 0.5,
      z: (a.z + b.z) * 0.5,
      bridge,
      vertical: a.x === b.x
    };
    a.roads.push(road);
    b.roads.push(road);
    this.roads.push(road);
    this.grid.add(road);
  }
  nearest(p2) {
    let distance = Infinity, road = this.roads[0];
    for (const r of this.roads) {
      const dx = max(0, abs(r.x - p2.x) - r.w * 0.5 + HALF);
      const dz = max(0, abs(r.z - p2.z) - r.d * 0.5 + HALF);
      const d = dx * dx + dz * dz;
      if (d < distance) {
        distance = d;
        road = r;
      }
    }
    const t = project(road.a, road.b, p2);
    return { ...along(road.a, road.b, t), distance: Math.sqrt(distance), road, t };
  }
  roadAt(p2, extra = 0) {
    for (const r of this.grid.at(p2)) if (abs(r.x - p2.x) < r.w * 0.5 + extra && abs(r.z - p2.z) < r.d * 0.5 + extra) return r;
  }
  /** Dijkstra with two temporary nodes at the points projected onto their streets. */
  path(from, to) {
    const s = this.nearest(from), t = this.nearest(to);
    const points = [{ x: from.x, z: from.z }, { x: s.x, z: s.z }];
    if (s.road !== t.road) {
      const score = new Float64Array(this.nodes.length).fill(Infinity);
      const parent = new Int32Array(this.nodes.length).fill(-1);
      const open = /* @__PURE__ */ new Set([s.road.a, s.road.b]);
      for (const n of open) score[n.id] = dist(n, s);
      let best = Infinity, end = -1;
      while (open.size) {
        let top;
        for (const n of open) if (!top || score[n.id] < score[top.id]) top = n;
        if (!top || score[top.id] >= best) break;
        open.delete(top);
        if (top === t.road.a || top === t.road.b) {
          const result = score[top.id] + dist(top, t);
          if (result < best) {
            best = result;
            end = top.id;
          }
        }
        for (const r of top.roads) {
          const n = other(r, top), cost = score[top.id] + r.len;
          if (cost >= score[n.id]) continue;
          score[n.id] = cost;
          parent[n.id] = top.id;
          open.add(n);
        }
      }
      const ps = [];
      while (end >= 0) {
        const n = this.nodes[end];
        ps.push({ x: n.x, z: n.z });
        end = parent[end];
      }
      points.push(...ps.reverse());
    }
    points.push({ x: t.x, z: t.z }, { x: to.x, z: to.z });
    return points.filter((p2, i) => i === points.length - 1 || distSq(p2, points[i + 1]) > 0.025);
  }
};
var WEST_SHORE = -79;
var NORTH_SHORE = STS[0] - 43;
var SOUTH_SHORE = STS.at(-1) + 48;
var CHANNEL_W = AVES[EAST - 1] + 24;
var CHANNEL_E = AVES[EAST] - 24;
var EAST_SHORE = AVES.at(-1) + 42;
function inCanal(p2) {
  return p2.x > CHANNEL_W && p2.x < CHANNEL_E;
}
function onBridge(p2, margin = 0) {
  return inCanal(p2) && BRIDGES.some((j) => abs(p2.z - STS[j]) < HALF + 2 + margin);
}
function openWater(p2) {
  return p2.x < WEST_SHORE && !onPier(p2) || p2.x > EAST_SHORE || p2.z < NORTH_SHORE || p2.z > SOUTH_SHORE || inCanal(p2) && !onBridge(p2);
}

// src/world/sand.ts
var SEA = -1.05;
var beachLevel = 0.13;
var beachXs = [WEST_SHORE - 2, WEST_SHORE, -78, -77, -76, -75, -74, -73, -72, -69, -66, -61, -55, -49, -44, -35];
var sandHeight = (x) => x <= WEST_SHORE ? SEA - 0.86 * clamp((WEST_SHORE - x) * 0.5) : mix(beachLevel, SEA, smooth(-44, WEST_SHORE, x));
function sandMeshHeight(x) {
  for (let i = 1; i < beachXs.length; i++) {
    const a = beachXs[i - 1], b = beachXs[i];
    if (x <= b) return mix(sandHeight(a), sandHeight(b), clamp((x - a) / (b - a)));
  }
  return beachLevel;
}
var slope = (x) => Math.atan((sandMeshHeight(x + 1.4) - sandMeshHeight(x - 1.4)) / 2.8);

// src/world/leisure.ts
var chairs = [{ x: -0.391, z: -0.823 }, { x: -0.266, z: 0.879 }];
var cooler = { x: 0.658, z: 0.034 };
var parasol = { radius: 1.586, top: 2.736, rim: 2.183 };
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
var hasSecondChair = (theme) => theme === 0 || theme === 2 || theme === 4;
var hasCooler = (theme) => theme !== 2 && theme !== 3;
function onSand(p2, x, z, h = 0) {
  const dx = x * cos(p2.angle) + z * sin(p2.angle);
  return {
    x: p2.x + dx * cos(p2.incline) - h * sin(p2.incline),
    y: p2.y + dx * sin(p2.incline) + h * cos(p2.incline),
    z: p2.z + z * cos(p2.angle) - x * sin(p2.angle)
  };
}
function beachProps(p2) {
  const result = [{ x: p2.x, z: p2.z, w: 0.117, d: 0.117, top: p2.y + parasol.top, round: true, type: "prop" }];
  for (const seat of chairs.slice(0, hasSecondChair(p2.theme) ? 2 : 1)) {
    const { x, z, y } = onSand(p2, seat.x, seat.z);
    result.push({ x, z, w: 1.355, d: 0.707, top: y + 0.372, type: "prop" });
    const back = onSand(p2, seat.x + 0.81, seat.z);
    result.push({ x: back.x, z: back.z, w: 0.437, d: 0.673, top: back.y + 0.919, type: "prop" });
  }
  if (hasCooler(p2.theme)) {
    const { x, z, y } = onSand(p2, cooler.x, cooler.z);
    result.push({ x, z, w: 0.428, d: 0.591, top: y + 0.363, type: "prop" });
  }
  return result;
}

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
function padSurface(pad2, at, ground) {
  return mix(pad2.y, ground, smooth(padRadius, apron, dist(at, pad2)));
}
function airfieldFloor(at) {
  for (const pad2 of airfields) {
    if (abs(at.x - pad2.x) > apron || abs(at.z - pad2.z) > apron || distSq(at, pad2) > apron * apron) continue;
    const ground = pad2.number === 1 ? sandHeight(at.x) : 0.155;
    return padSurface(pad2, at, ground);
  }
}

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
var hut = { x: 0.69, z: -0.821, w: 4.01, d: 3.415 };
var canopy = { left: -3.09, right: 3.245, reach: 2.271, slope: 0.119, top: deckLevel + 3.14 };
var stairway = { x: platform.w / 2 + steps * tread / 2, z: 2.041, w: steps * tread, d: 2.086 };
var stairEnd = platform.w / 2 + steps * tread;
var treadX = (k) => stairEnd - (k + 0.5) * tread;
var treadY = (k) => beachLevel + (k + 1) * rise;
function postAt(p2) {
  if (p2.x < pearlPosts[0].x - platform.w * 0.5 || p2.x > pearlPosts[0].x + stairEnd) return;
  for (const a of pearlPosts) if (abs(p2.z - a.z) <= platform.d * 0.5) return a;
}
function postFloor(p2) {
  const post2 = postAt(p2);
  if (!post2) return;
  const x = p2.x - post2.x, z = p2.z - post2.z;
  if (x <= platform.w * 0.5) return deckLevel;
  if (abs(z - stairway.z) > stairway.d * 0.5) return;
  return treadY(clamp(floor((stairEnd - x) / tread), 0, steps - 1));
}
function barriers(post2) {
  const out = [];
  const add = (x, z, w, d, top, type = "rail", bottom) => {
    out.push({ x: x + post2.x, z: z + post2.z, w, d, top, type, bottom });
  };
  add(0, 0, platform.w, platform.d, deckLevel, "wall");
  add(hut.x, hut.z, hut.w, hut.d, deckLevel + 3.162, "wall", deckLevel - 0.06);
  for (const d of [-1, 1]) add(-2.81, hut.z + d * 1.97, 0.135, 0.135, deckLevel + 3.28, "prop", deckLevel);
  const half = platform.w * 0.5, side = platform.d * 0.5;
  const height = deckLevel + 1.028;
  for (const d of [-1, 1]) add(0, d * (side - 0.064), platform.w, 0.128, height);
  add(-half + 0.064, 0, 0.128, platform.d, height);
  const rail = stairway.z - stairway.d * 0.5;
  add(half - 0.064, (rail - side) * 0.5, 0.128, rail + side, height);
  for (let k = 0; k < steps; k++) {
    const x = treadX(k), y = treadY(k);
    out.push({ x: post2.x + x, z: post2.z + stairway.z, w: tread, d: stairway.d, top: y, type: "prop", riser: true });
    for (const d of [-1, 1]) add(x, stairway.z + d * stairway.d * 0.5, tread, 0.125, y + 1.02);
  }
  for (const d of [-1, 1]) add(stairEnd + 0.128, stairway.z + d * 0.777, 0.18, 0.18, 1.09, "bollard");
  return out;
}
function installPosts(city2) {
  for (const p2 of pearlPosts) for (const s of barriers(p2)) city2.solid(s);
}

// src/world/high-tide.ts
var shoreline = { x: -11.43, z: 119.1, h: -PI / 2 };
var gridPlayer = { ...shoreline, z: 120.16 };
var gridRival = { ...shoreline, z: 118.04 };
var shoreSign = { x: -12.78, z: 113.66 };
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
    const p2 = points[index], a = points[index - 1] ?? shoreline, b = points[index + 1];
    const arrival = bearing(a, p2);
    const h = b ? arrival + angle(bearing(p2, b) - arrival) * 0.5 : arrival;
    s += dist(a, p2);
    return { kind, x, z, width, label, index, h, s, left: translate(p2, h, 0, -width / 2), right: translate(p2, h, 0, width / 2) };
  });
}
var tideGates = makeCourse();
var courseLength = tideGates.at(-1).s;
var tidePath = [shoreline, ...tideGates];

// src/world/court.ts
var court = { x: -18.93, z: 118, w: 11.24, d: 29.4 };
function ledge(x, z, w, d, top, style) {
  return { x, z, w, d, top, type: "rail", grip: { x, z }, style };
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
function installCourt(city2) {
  for (const s of hurdles) city2.solid(s);
  for (const p2 of city2.furniture.props) {
    if (p2.kind !== "bench") continue;
    const axis = abs(sin(p2.h)) > 0.5;
    const center = translate(p2, p2.h, -0.056);
    const bench = {
      ...center,
      w: axis ? 0.66 : 1.935,
      d: axis ? 1.935 : 0.66,
      type: "prop",
      top: 1.151,
      style: "bench",
      grip: translate(p2, p2.h, -0.349)
    };
    city2.solid(bench);
  }
}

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
var serviceRooms = [
  { x: 221.5, z: 87.45, w: 32, d: 7.6 },
  { x: 221.5, z: 110.55, w: 32, d: 7.6 },
  { x: 231.3, z: 99, w: 12.4, d: 15.55 }
];
var workbenches = [
  { x: 224.45, z: 99, w: 1.4, d: 12.73, top: 1.48 },
  { x: 217.7, z: 91.91, w: 11, d: 1.34, top: 1.63 },
  { x: 217.7, z: 106.09, w: 11, d: 1.34, top: 1.63 }
];
var liftPosts = [
  { x: 217.68, z: 94.29 },
  { x: 217.68, z: 103.71 }
];
var entryPosts = [
  { x: 205.27, z: 92.75 },
  { x: 205.27, z: 105.25 }
];
var roadsideSign = { x: 200.23, z: 90.92 };
var inDriveway = (p2) => abs(p2.x - 197) < 2.4 && abs(p2.z - marlin.bay.z) < 5.6;
function installMarlin(city2) {
  for (const r of serviceRooms) city2.solid({ ...r, type: "wall", top: marlin.building.h });
  for (const b of workbenches) city2.solid({ ...b, type: "prop" });
  for (const p2 of liftPosts) city2.solid({ ...p2, w: 0.46, d: 0.48, type: "prop", top: 4.35 });
  for (const p2 of entryPosts) city2.solid({ ...p2, w: 0.265, d: 0.265, type: "bollard", top: 1.26, round: true });
  city2.solid({ ...roadsideSign, w: 0.49, d: 0.49, type: "bollard", top: 6.96, round: true });
}

// src/world/sunline.ts
function stop(x, z, h, place, name, seed, preference, line) {
  const center = { x, z };
  const curb = translate(center, h, 0, 9.65);
  const post2 = translate(curb, h, 4.8, -0.8);
  const base = translate(center, h, 0, 4.18);
  const pickup = { ...base, radius: 9.1, color: "blue", symbol: "S", key: "sunline-" + seed, label: "Sunline \xB7 " + place };
  const drop = { ...base, radius: 9.1, color: "blue", symbol: "S", key: "arrival-" + seed, label: place };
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
var walls = [
  { x: 33, z: -4.5, w: 18.24, d: 0.26, height: 3.87 },
  { x: 33, z: 18.5, w: 18.24, d: 0.26, height: 3.87 },
  { x: 42, z: 4.22, w: 0.24, d: 17.64, height: 3.87 },
  { x: 42, z: 16.72, w: 0.24, d: 3.61, height: 3.87 },
  { x: 36, z: 4.18, w: 0.21, d: 17.36, height: 3.87 },
  { x: 36, z: 16.79, w: 0.21, d: 3.48, height: 3.87 },
  { x: 37.02, z: 4, w: 2.03, d: 0.19, height: 3.87 },
  { x: 40.97, z: 4, w: 2.07, d: 0.19, height: 3.87 },
  { x: 24, z: -3.6, w: 0.2, d: 1.8, height: 3.87 },
  { x: 24, z: 17.6, w: 0.2, d: 1.8, height: 3.87 }
];
var windows = [
  { x: 24, z: 1.485, w: 0.11, d: 8.37, height: 3.26 },
  { x: 24, z: 12.515, w: 0.11, d: 8.37, height: 3.26 }
];
var aisles = [-1.56, 1.42, 4.47].map((z, i) => ({ x: 30.12, z, w: 5.42, d: 0.91, height: i === 2 ? 1.44 : 1.63 }));
var coldCase = { x: 35.46, z: 3.03, w: 0.92, d: 13.86, height: 2.43 };
var hotCase = { x: 30.5, z: 17.8, w: 7.3, d: 1.01, height: 1.15 };
var counter = [
  { x: 29.09, z: 11.38, w: 0.99, d: 4.73, height: 1.017 },
  { x: 30.62, z: 13.42, w: 2.13, d: 0.65, height: 1.017 },
  { x: 32.07, z: 11.5, w: 0.6, d: 4.84, height: 2.01 }
];
var racks = [
  { x: 41.31, z: 8.27, w: 0.98, d: 5.49, height: 2.3 },
  { x: 38.97, z: 17.83, w: 5.47, d: 0.92, height: 2.21 },
  { x: 36.73, z: 8.58, w: 0.91, d: 5.68, height: 1.44 }
];
var desks = [
  { x: 39.04, z: -3.78, w: 4.68, d: 0.96, height: 0.83 },
  { x: 41.49, z: -0.25, w: 0.67, d: 3.31, height: 1.61 },
  { x: 36.65, z: 0.14, w: 0.86, d: 3.2, height: 1.12 }
];
var pumps = [2.3, 11.07].map((z) => ({ x: shop.pump.x, z, w: 1.06, d: 3.1, height: 1.99 }));
var frontPosts = [4.07, 6.1, 7.9, 9.93, 14.91, -0.99].map((z) => ({ x: 22.7, z }));
function installMarket(city2) {
  for (const part of [...walls, ...windows]) city2.solid({ ...part, top: part.height + 0.16, type: "wall" });
  for (const part of [...aisles, ...counter, coldCase, hotCase, ...racks, ...desks, ...pumps]) city2.solid({ ...part, top: part.height + 0.16, type: "prop" });
  for (const p2 of frontPosts) city2.solid({ ...p2, w: 0.206, d: 0.206, top: 1.2, round: true, type: "bollard" });
  city2.solid({ ...shop.sign, w: 0.55, d: 0.55, top: 6.28, round: true, type: "bollard" });
  city2.solid({ ...shop.clerk, w: 0.56, d: 0.56, top: 1.89, round: true, type: "prop" });
  for (const z of [13.17, 14.85]) city2.solid({ x: 42.87, z, w: 0.21, d: 0.21, top: 1.24, type: "bollard", round: true });
}

// src/world/shops.ts
var shops2 = [];
var shopOf = /* @__PURE__ */ new Map();
var storeyCeiling = 4.32;
function shopBay(b, span) {
  const width = span - 1.48;
  const bays = max(3, round(width / (b.style === "tower" ? 5.2 : 4.4)));
  const bay = width / bays;
  const entrance = floor(bays / 2) - (bays % 2 === 0 && b.seed % 2 ? 1 : 0);
  const door3 = (entrance + 0.5 - bays / 2) * bay;
  return { width, bays, bay, entrance, door: door3 };
}
function carve(city2, b) {
  const levels = masses(b), m = levels[0];
  const old = city2.solids.find((s) => s.type === "wall" && s.deck && s.bottom === void 0 && s.x === m.x && s.z === m.z && s.w === m.w && s.d === m.d);
  if (!old || old.top <= storeyCeiling + 0.1) return;
  city2.removeSolid(old);
  city2.solid({ x: m.x, z: m.z, w: m.w, d: m.d, bottom: storeyCeiling, top: old.top, deck: true, type: "wall" });
  const { door: door3 } = shopBay(b, faceBasis(b, 0, m).w);
  const opening = 2.18;
  const t = 0.26, xF = m.x + b.face * (m.w / 2 - t / 2), depth = m.d - t;
  const doorZ = m.z - b.face * door3;
  const z0 = m.z - m.d / 2, z1 = doorZ - opening / 2, z2 = doorZ + opening / 2, z3 = m.z + m.d / 2;
  for (const [a, c2] of [[z0, z1], [z2, z3]]) {
    if (c2 - a < 0.3) continue;
    city2.solid({ x: xF, z: (a + c2) / 2, w: t, d: c2 - a, top: storeyCeiling + 0.05, type: "wall" });
  }
  city2.solid({ x: xF, z: doorZ, w: t, d: opening, top: storeyCeiling, bottom: 2.78, type: "wall" });
  city2.solid({ x: m.x, z: m.z - m.d / 2 + t / 2, w: max(0.4, m.w - t * 2), d: t, top: storeyCeiling, type: "wall" });
  city2.solid({ x: m.x, z: m.z + m.d / 2 - t / 2, w: max(0.4, m.w - t * 2), d: t, top: storeyCeiling, type: "wall" });
  city2.solid({ x: m.x - b.face * (m.w / 2 - t / 2), z: m.z, w: t, d: m.d, top: storeyCeiling, type: "wall" });
  const r = new Random(b.seed + 4817);
  const bay = m.w - t * 2 - 1;
  if (bay > 2.6) {
    for (const side of [-1, 1]) if (r.chance(0.8)) {
      city2.solid({
        x: m.x - b.face * (bay / 4 + (side < 0 ? 0 : 0)),
        z: m.z + side * min(depth * 0.24, bay * 0.24 + r.range(-0.3, 0.3)),
        w: bay * 0.72,
        d: 1.16,
        top: r.range(1.62, 2.12),
        type: "prop"
      });
    }
    city2.solid({
      x: m.x - b.face * r.range(0.1, 0.3),
      z: m.z + r.range(-depth * 0.1, depth * 0.1),
      w: min(3.4, bay * 0.5),
      d: 1.02,
      top: 1.34,
      type: "prop"
    });
  }
  city2.solid({ x: m.x - b.face * (m.w / 2 - 0.85), z: m.z + depth * 0.16, w: 1.24, d: min(depth * 0.5, m.d * 0.42), top: 2.14, type: "prop" });
  for (const s of [[-1, 1], [1, 1], [-1, -1]]) if (r.chance(0.55)) {
    const size = r.range(0.62, 0.94);
    city2.solid({ x: m.x - b.face * (m.w / 2 - 1.1), z: m.z + s[0] * depth * 0.32 * s[1], w: size, d: size, top: r.range(0.7, 1.28), type: "prop" });
  }
  const shop2 = {
    id: b.id,
    building: b,
    x: m.x,
    z: m.z,
    w: m.w,
    d: m.d,
    face: b.face,
    doorZ,
    opening,
    door: door3,
    span: faceBasis(b, 0, m).w,
    name: b.sign,
    wall: b.wall,
    awning: b.awning,
    seed: b.seed
  };
  shops2.push(shop2);
  shopOf.set(b.id, shop2);
}
function installShops(city2) {
  const used = /* @__PURE__ */ new Set();
  for (const b of city2.buildings) {
    if (shops2.length >= 16) break;
    if (b.id === orlaId) continue;
    if (b.style !== "deco" && b.style !== "brick" && b.style !== "resort") continue;
    if (b.storeys < 2 || used.has(b.block.i * 16 + b.block.j + (b.face === 1 ? 1 : 0))) continue;
    const r = new Random(b.seed + 8123);
    if (!r.chance(0.42)) continue;
    used.add(b.block.i * 16 + b.block.j + (b.face === 1 ? 1 : 0));
    carve(city2, b);
  }
}

// src/world/street.ts
var StreetFurniture = class {
  constructor(city2) {
    this.city = city2;
    const rng = new Random(321354);
    const fit = (p2, r) => city2.isFree(p2, r);
    for (const j of city2.roads.nodes) if (j.signal) for (const r of j.roads) {
      const other2 = r.a === j ? r.b : r.a;
      const direction = Math.atan2(j.x - other2.x, other2.z - j.z);
      const pole = translate(j, direction, HALF + 0.78, HALF + 0.77);
      const lens = translate(j, direction, HALF + 0.78, LANE);
      const solid = { ...pole, w: 0.25, d: 0.25, round: true, type: "bollard", top: 6.1 };
      const post2 = { ...pole, h: direction, id: this.signals.length, junction: j, vertical: r.vertical, lens, solid };
      if (!fit(post2, 0.27)) continue;
      this.signals.push(post2);
      city2.solid(solid);
    }
    function candidates(r, reverse, s, minRadius) {
      for (const offset of [0, 1.6, -1.6, 3.2, -3.2]) {
        const p2 = lanePose(r, reverse, s + offset, HALF + 0.89);
        if (inDriveway(p2)) {
          for (const z of [93.14, 104.86]) if (fit({ ...p2, z }, minRadius)) return { ...p2, z };
        } else if (fit(p2, minRadius)) return p2;
      }
    }
    for (const r of city2.roads.roads) {
      const beach = r.a.i === 0 && r.vertical;
      const count = max(2, round((r.len - 20) / (beach ? 30 : 36)));
      for (let k = 0; k < count; k++) {
        const reverse = (k + r.a.i + r.a.j) % 2 === 0;
        const s = mix(13, r.len - 13, (k + 0.5) / count);
        const p2 = candidates(r, reverse, reverse ? r.len - s : s, 1.56);
        if (!p2) continue;
        this.lamp(p2, p2.h - PI * 0.5, r.bridge ? "bridge" : "street");
      }
      if (r.bridge) continue;
      for (const reverse of [false, true]) {
        const n = max(2, round((r.len - 30) / 16));
        for (let k = 0; k < n; k++) {
          if (!beach && rng.chance(0.42)) continue;
          const x = mix(14, r.len - 14, (k + rng.range(0.17, 0.89)) / n);
          const p2 = candidates(r, reverse, x, 1.31);
          if (!p2) continue;
          let kind = k === 0 ? "hydrant" : k === n - 1 ? "bin" : rng.pick(["box", "bench", "meter", "bin", "planter"]);
          if (beach && reverse && k === 2) kind = "board";
          this.props.push({ ...p2, h: p2.h - PI * 0.5, kind, variant: rng.int(0, 15) });
        }
      }
    }
    for (let z = STS[0] + 10; z < STS.at(-1); z += 23) {
      this.lamp({ x: -25.1, z: abs(z + 180) < 6 ? -186.18 : z }, -PI * 0.5, "park");
      this.props.push({ x: -29.38, z: z + 4, h: -PI * 0.5, kind: "bench", variant: 2 });
    }
  }
  city;
  lights = [];
  signals = [];
  props = [];
  lamp(p2, h, style) {
    const height = style === "park" ? 3.8 : style === "bridge" ? 8.71 : 7.12;
    const arm = style === "park" ? 0.02 : 2.43;
    const bulb = translate(p2, h, arm);
    const solid = { x: p2.x, z: p2.z, w: 0.205, d: 0.205, round: true, type: "bollard", top: height };
    this.lights.push({ x: p2.x, z: p2.z, h, height, arm, bulb, style, id: this.lights.length, solid });
    this.city.solid(solid);
  }
};

// src/world/precincts.ts
var precinctSites = [
  { key: "central", name: "Central Division", number: 21, cars: 4, x: 188, z: -36 },
  { key: "north", name: "North Point Precinct", number: 33, cars: 4, x: 90, z: -475 },
  { key: "beach", name: "Playa Sol Station", number: 41, cars: 4, x: 0, z: 323 },
  { key: "foundry", name: "Foundry Division", number: 52, cars: 4, x: 916, z: 99 },
  { key: "port", name: "Port Flores Station", number: 64, cars: 4, x: 696, z: 430 },
  { key: "highland", name: "Highland Precinct", number: 71, cars: 4, x: 696, z: -264 }
];
var slotSpacing = 6.4;
function installPrecincts(roads) {
  const out = [];
  for (const site of precinctSites) {
    const { road, t } = roads.nearest(site);
    const s = clamp(t * road.len, 14, max(14, road.len - 14));
    const stalls2 = [];
    for (const reverse of [false, true]) {
      for (const step of [0, 1, -1, 2]) {
        const at = s + step * slotSpacing;
        if (at < 12 || at > road.len - 12) continue;
        const pose = lanePose(road, reverse, at, PARK);
        if (openWater(pose)) continue;
        stalls2.push(pose);
      }
    }
    const egress = [lanePose(road, false, s, LANE), lanePose(road, true, s, LANE)];
    out.push({
      key: site.key,
      name: site.name,
      number: site.number,
      road,
      cars: site.cars,
      x: site.x,
      z: site.z,
      egress,
      stalls: stalls2,
      span: min(road.len * 0.5, 34)
    });
  }
  return out;
}

// src/world/city.ts
var CURB = 0.155;
var BEACHPATH = -27;
var PARKS = [[1, 3], [2, 6], [3, 1], [1, 8], [5, 5], [6, 2], [8, 6]];
var STORE_NAMES = [
  "Solana",
  "PALM CLUB",
  "BLUE HOUR",
  "Cafe Azul",
  "SOUVENIRS",
  "MIRAGE",
  "RIVIERA",
  "FLOR DE SAL",
  "LUNA",
  "Daybreak",
  "MOTEL",
  "OSPREY",
  "The Cove",
  "TIDAL",
  "SALT & SAND",
  "ROMA",
  "WESTEND",
  "DUSK",
  "HAVEN",
  "Casa Rosa",
  "SURF SHOP",
  "SUNPORT",
  "PACIFICO",
  "Calypso"
];
var stucco = [16771797, 16049357, 15199187, 15463660, 16371639, 15979986, 10934476, 16772558, 16181484, 13360608];
var deco = [5085850, 16424838, 15304832, 16375741, 12049102, 5410963, 15836313, 15249599, 3703952];
var awnings = [12074299, 2119012, 2577480, 14966343, 13073459, 8464944, 2133904];
function blockStyle(i, j) {
  if (i >= EAST) return j >= 7 ? "dock" : j < 2 ? "villa" : i >= 8 || j === 2 ? "brick" : "tower";
  if (i === 0) return j <= 1 || j >= 8 ? "resort" : "deco";
  if (j === 9 && i >= 2) return "dock";
  if (i === 3 && j >= 3 && j <= 6 || i === 1 && j === 4) return "resort";
  return i === 2 && j >= 2 && j < 8 ? "brick" : "villa";
}
var City = class {
  furniture;
  roads = new StreetGraph();
  precincts = installPrecincts(this.roads);
  blocks = [];
  buildings = [];
  trees = [];
  solids = [];
  grid = new Grid(25);
  parks = [];
  nearby = [];
  constructor() {
    for (let i = 0; i < AVES.length - 1; i++) {
      if (i === EAST - 1) continue;
      for (let j = 0; j < STS.length - 1; j++) this.makeBlock(i, j);
    }
    this.beach();
    installMarket(this);
    installShops(this);
    installMarlin(this);
    installPier(this);
    this.furniture = new StreetFurniture(this);
    installCourt(this);
    installYard(this);
    installCut(this);
    installPosts(this);
    for (const p2 of picnics) for (const item of beachProps(p2)) this.solid(item);
    this.solid({ ...shoreSign, w: 0.21, d: 0.21, round: true, top: 3.71, type: "prop" });
    for (const gate2 of tideGates) if (gate2.kind === "finish") for (const p2 of [gate2.left, gate2.right])
      this.solid({ ...p2, w: 0.34, d: 0.34, round: true, top: 3.43, type: "prop" });
    for (const { post: post2 } of stops) this.solid({ ...post2, type: "bollard", w: 0.175, d: 0.175, top: 2.98, round: true });
    for (const j of BRIDGES) for (const dir of [-1, 1]) this.solid({
      type: "rail",
      x: (CHANNEL_E + CHANNEL_W) * 0.5,
      z: STS[j] + dir * (HALF + 1.45),
      w: CHANNEL_E - CHANNEL_W + 6,
      d: 0.42,
      top: 1.25
    });
  }
  solid(solid) {
    this.grid.add(solid);
    this.solids.push(solid);
  }
  removeSolid(solid) {
    const i = this.solids.indexOf(solid);
    if (i < 0) return;
    this.solids.splice(i, 1);
    this.grid.remove(solid);
  }
  tree(x, z, rng, kind = "palm", h) {
    const height = h ?? (kind === "palm" ? rng.range(6.7, 14.9) : rng.range(6.6, 11));
    const diameter = (kind === "palm" ? 0.043 : 0.068) * height;
    this.trees.push({ id: this.trees.length, x, z, h: height, kind, seed: rng.int(0, 65535) });
    this.solid({ type: "tree", x, z, w: diameter, d: diameter, top: height, round: true });
  }
  beach() {
    const rng = new Random(41259);
    for (let j = 0; j < STS.length - 1; j++) {
      const n = 7;
      for (let k = 0; k < n; k++) {
        const z = mix(STS[j], STS[j + 1], (k + 0.5) / n);
        this.tree(-10.1 + rng.range(-0.33, 0.33), z, rng, "palm", rng.range(9.4, 14.7));
        if (rng.chance(0.72)) this.tree(-rng.range(15, 23), z + rng.range(-5.5, 5.5), rng, rng.chance(0.24) ? "canopy" : "palm");
        if (rng.chance(0.7)) this.tree(-rng.range(30.5, 39), z + rng.range(-5.5, 5.5), rng);
      }
    }
  }
  makeBlock(i, j) {
    const rng = new Random(19 + i * 93 + j * 211);
    const left = AVES[i] + HALF, right = AVES[i + 1] - HALF;
    const top = STS[j] + HALF, bottom = STS[j + 1] - HALF;
    const style = blockStyle(i, j);
    const park = PARKS.some(([x, z]) => x === i && z === j);
    const block = { i, j, park, style, buildings: [], x: (left + right) / 2, z: (top + bottom) / 2, w: right - left, d: bottom - top };
    this.blocks.push(block);
    if (park) this.parks.push(block);
    for (const face of [-1, 1]) {
      const front = face === -1 ? left : right;
      const n = Math.round(block.d / (style === "villa" ? 14 : style === "dock" ? 29 : 17));
      for (let k = 0; k < n; k++) {
        const treeZ = mix(top, bottom, (k + 0.5) / n) + rng.range(-1.1, 1.1);
        const kind = rng.chance(style === "villa" ? 0.66 : style === "brick" ? 0.7 : style === "tower" ? 0.45 : 0.08) ? "canopy" : "palm";
        this.tree(front - face * rng.range(1.15, 1.85), treeZ, rng, kind);
      }
      if (park) {
        for (let k = 0; k < 10; k++) {
          const tz = rng.range(top + 6, bottom - 6);
          if (abs(tz - block.z) > 5) this.tree(front - face * rng.range(7, block.w * 0.5 - 5), tz, rng, rng.chance(0.62) ? "canopy" : "palm");
        }
        continue;
      }
      const count = style === "villa" ? 4 : style === "deco" ? j === 5 ? 4 : rng.int(3, 4) : style === "brick" ? 3 : 2;
      const step = (block.d - 10.6) / count;
      for (let k = 0; k < count; k++) {
        const gap = style === "villa" ? rng.range(3, 6) : style === "dock" || style === "resort" ? 4.5 : k === 1 && rng.chance(0.36) ? 3.7 : 0.42;
        const setBack = style === "villa" ? rng.range(7, 10) : style === "tower" ? 6.8 : style === "dock" ? 8 : rng.range(5.25, 6.7);
        const w = style === "villa" ? rng.range(12, 18) : block.w * 0.5 - setBack - rng.range(2.6, 4.5);
        const d = step - gap;
        const x = front - face * (setBack + w / 2);
        const z = top + 5.3 + (k + 0.5) * step;
        const storeys = style === "villa" ? rng.int(1, 2) : style === "tower" ? rng.int(7, 24) : style === "resort" ? rng.int(5, 13) : style === "brick" ? rng.int(2, 6) : style === "dock" ? 2 : rng.int(3, 5);
        const b = {
          id: this.buildings.length,
          x,
          z,
          w,
          d,
          style,
          face,
          storeys,
          block,
          h: 4.4 + 3.26 * (storeys - 1),
          seed: rng.int(0, 1e6),
          sign: rng.int(0, STORE_NAMES.length - 1),
          wall: rng.pick(stucco),
          trim: rng.pick(deco),
          awning: rng.pick(awnings)
        };
        if (style === "brick") b.wall = rng.pick([13671291, 12151381, 9924445, 11895649, 14206374]);
        if (style === "tower") {
          b.wall = rng.pick([14932690, 11779781, 16315111, 9017765]);
          b.trim = rng.pick([6518402, 3623508, 11247497]);
        }
        if (i === 0 && j === 5 && face === -1) {
          b.sign = [2, 0, 23, 13][k];
          b.wall = [15256030, 16247776, 16769736, 14018284][k];
          b.trim = [15593179, 4300949, 16291722, 6780808][k];
          b.awning = [3232618, 13716279, 11940919, 1468530][k];
        }
        if (i === 0 && j === 4 && face === -1 && k === count - 1) continue;
        if (i === 2 && j === 5 && face === -1 && k === 1) continue;
        block.buildings.push(b);
        this.buildings.push(b);
        if (b.id === orlaId) installOrla(this, b);
        else installBuilding(this, b);
      }
    }
    for (const sign2 of [-1, 1]) {
      const n = max(2, Math.round(block.w / 20));
      for (let k = 0; k < n; k++) {
        const x = mix(left, right, (k + 0.5) / n);
        if (abs(x - block.x) > 3) this.tree(x, (sign2 === 1 ? bottom : top) - sign2 * 1.6, rng, rng.chance(0.34) ? "canopy" : "palm");
      }
    }
  }
  roofAt(p2, height) {
    if (height < 4) return;
    let deck2;
    for (const s of this.grid.at(p2)) if (s.deck && height + 0.28 >= s.top && s.top > (deck2?.top ?? 0) && inside(p2, s)) deck2 = s;
    return deck2;
  }
  ground(p2, height = p2.y) {
    if (height !== void 0 && height > suiteY - 2) {
      if (height > roofY - 1.8 && inside(p2, roof)) return roofY;
      if (inside(p2, suite)) return suiteY;
    }
    if (height !== void 0 && height >= 4) {
      const deck2 = this.roofAt(p2, height);
      if (deck2) return deck2.top;
    }
    const apron2 = airfieldFloor(p2);
    if (apron2 !== void 0) return apron2;
    if (onPier(p2)) return pierY(p2.x);
    if (openWater(p2)) return SEA;
    if (p2.x < -32) return postFloor(p2) ?? sandHeight(p2.x);
    if (inCanal(p2)) return onBridge(p2) ? 0 : SEA;
    if (inLobby(p2)) return lobbyY;
    if (inYard(p2)) return yard.tile + 9e-3;
    if (onTrack(p2)) return 0.193;
    return this.roads.roadAt(p2) ? 0 : CURB;
  }
  surface(p2) {
    if (airfieldFloor(p2) !== void 0) return "concrete";
    if (onPier(p2)) return "pier";
    if (openWater(p2)) return "water";
    if (this.roads.roadAt(p2)) return "asphalt";
    if (p2.x < -32) return postFloor(p2) === void 0 ? "sand" : "pier";
    if (inside(p2, court) || inYard(p2) || onTrack(p2)) return "concrete";
    if (p2.x < -13 && abs(p2.x - BEACHPATH) > 1.7 || this.parks.some((b) => inside(p2, b, -4))) return "grass";
    return "concrete";
  }
  isFree(p2, r, floor2) {
    return !this.grid.query(p2.x, p2.z, r * 2, r * 2, this.nearby).some((s) => (floor2 === void 0 || s.top > floor2 + 0.05) && (s.bottom === void 0 || s.bottom < (floor2 ?? this.ground(p2)) + 1.82) && circleVsSolid(p2, r, s));
  }
  trace(a, b, y, radius2 = 0, wallsOnly = false) {
    let t = 1;
    const objs = this.grid.query((a.x + b.x) * 0.5, (a.z + b.z) * 0.5, abs(b.x - a.x) + radius2 * 2, abs(b.z - a.z) + radius2 * 2, this.nearby);
    for (const s of objs) if (s.top >= y && (!s.bottom || s.bottom <= y) && (!wallsOnly || s.type === "wall")) {
      t = min(t, traceBox(a, b, s, radius2));
    }
    return t;
  }
  bound(p2) {
    p2.x = clamp(p2.x, WEST_SHORE - 105, EAST_SHORE + 100);
    p2.z = clamp(p2.z, NORTH_SHORE - 100, SOUTH_SHORE + 100);
  }
};

// src/world/paths.ts
function footpath(city2, start, end, step = 0.5, pad2 = 7, r = 0.37, clearance) {
  if (distSq(start, end) > sq(102)) return [];
  const valid = (p2) => city2.isFree(p2, r) && !openWater(p2) && (!clearance || clearance(p2));
  function clear(a, b) {
    if (clearance) {
      const count = ceil(dist(a, b) / 0.26);
      for (let i = 1; i <= count; i++) {
        if (!clearance({ x: a.x + (b.x - a.x) * i / count, z: a.z + (b.z - a.z) * i / count })) return false;
      }
    }
    return city2.trace(a, b, 0.37, r) >= 0.99999 && !openWater({ x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5 });
  }
  if (clear(start, end)) return [{ x: start.x, z: start.z }, end];
  const x0 = min(start.x, end.x) - pad2, z0 = min(start.z, end.z) - pad2;
  const w = ceil((abs(end.x - start.x) + 2 * pad2) / step) + 1;
  const h = ceil((abs(end.z - start.z) + 2 * pad2) / step) + 1;
  const cells = new Array(w * h);
  function find(x, y) {
    if (x < 0 || y < 0 || x >= w || y >= h) return null;
    const index = x + y * w;
    if (cells[index] !== void 0) return cells[index];
    const point = { x: x0 + step * x, z: z0 + step * y };
    return cells[index] = valid(point) ? { ...point, index, score: Infinity, value: Infinity, parent: null, closed: false } : null;
  }
  function nearest(p2) {
    const x = round((p2.x - x0) / step), z = round((p2.z - z0) / step);
    let candidate = null, score = Infinity;
    for (let k = 0; k <= 4 && !candidate; k++) for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) {
      const cell = find(x + i, z + j);
      if (!cell) continue;
      const d = distSq(p2, cell);
      if (d < score) {
        candidate = cell;
        score = d;
      }
    }
    return candidate;
  }
  const s = nearest(start), e = nearest(end);
  if (!s || !e) return [];
  s.score = 0;
  s.value = dist(s, e);
  const open = /* @__PURE__ */ new Set([s]);
  let budget = 3200;
  while (open.size && budget-- > 0) {
    let a = s, best = Infinity;
    for (const n of open) if (n.value < best) {
      best = n.value;
      a = n;
    }
    if (a === e) {
      let q = e;
      const path = [];
      while (q) {
        path.push({ x: q.x, z: q.z });
        q = q.parent;
      }
      if (distSq(end, e) > 1e-5 && clear(end, e)) path.unshift({ x: end.x, z: end.z });
      if (distSq(start, s) > 1e-5) path.push({ x: start.x, z: start.z });
      const out = [path.pop()];
      while (path.length) {
        let k = 0;
        while (k < path.length - 1 && !clear(out[out.length - 1], path[k])) k++;
        out.push(path[k]);
        path.length = k;
      }
      return out;
    }
    open.delete(a);
    a.closed = true;
    const x = a.index % w, y = (a.index - x) / w;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (i || j) {
      const b = find(x + i, y + j);
      if (!b || b.closed) continue;
      const cost = a.score + step * (i && j ? 1.41421 : 1);
      if (cost >= b.score) continue;
      if (i && j && (!find(x + i, y) || !find(x, y + j))) continue;
      b.parent = a;
      b.score = cost;
      b.value = cost + dist(b, e) * 1.08;
      open.add(b);
    }
  }
  return [];
}

// src/sim/vehicle.ts
var stretched = [-1, -2 / 3, -1 / 3, 0, 1 / 3, 2 / 3, 1];
var carDisc = (c2) => c2.model.width * 0.49;
var discOffset = (c2) => c2.model.length * 0.5 - carDisc(c2);
function carHit(c2, point, radius2) {
  const x = point.x - c2.x, z = point.z - c2.z;
  if (x * x + z * z >= sq(c2.model.length * 0.5 + radius2)) return null;
  const r = carDisc(c2) + radius2;
  const s = sin(c2.h), f = -cos(c2.h);
  const axis = discOffset(c2);
  const k = clamp(x * s + z * f, -axis, axis);
  const dx = x - k * s, dz = z - k * f;
  if (dx * dx + dz * dz >= r * r) return null;
  const d = hypot(dx, dz);
  return { nx: d ? dx / d : -f, nz: d ? dz / d : s, depth: r - d };
}

// src/sim/walkers.ts
function followBlock(r, side, s, dir) {
  const w = r.w - 2 * side, d = r.d - 2 * side;
  let q = mod(s, 2 * (w + d));
  const x0 = r.x - w * 0.5, z0 = r.z - d * 0.5;
  const h0 = dir < 0 ? PI : 0;
  if (q < d) return { x: x0, z: z0 + d - q, h: h0 };
  q -= d;
  if (q < w) return { x: x0 + q, z: z0, h: h0 + PI * 0.5 };
  q -= w;
  if (q < d) return { x: x0 + w, z: z0 + q, h: h0 + PI };
  q -= d;
  return { x: x0 + w - q, z: z0 + d, h: h0 - PI * 0.5 };
}
var FootTraffic = class {
  constructor(city2) {
    this.city = city2;
    for (const b of city2.blocks) {
      const n = this.rng.int(4, b.i === 0 ? 14 : 9);
      for (let i = 0; i < n; i++) this.spawn(b);
    }
    const beach = this.beach;
    for (let i = 0; i < 65; i++) this.spawn(beach);
    const start = city2.blocks.find((b) => b.i === 0 && b.j === 5);
    for (const s of [18, 34, 36, 57, 76, 91]) this.spawn(start, s);
    const boardwalk = { x: -65, z: PIER_Z, w: 105, d: 11.32 };
    const plaza = { x: -117, z: PIER_Z, w: 31.5, d: 28.91 };
    const promenade = { x: -130, z: PIER_Z, w: 60, d: 59.8 };
    for (const s of [12, 43, 88, 107, 138, 160, 183, 195]) this.spawn(boardwalk, s);
    for (const s of [17, 29, 36, 54, 76, 81, 85]) this.spawn(plaza, s);
    for (const s of [7, 30, 66, 85, 109, 137, 149, 169]) this.spawn(promenade, s);
  }
  city;
  people = [];
  rng = new Random(1051);
  candidates = [];
  arrivals = [];
  vacancies = [];
  nextId = 0;
  beach = { x: -20, z: 28, w: 21, d: 1134 };
  spawn(r, s = this.rng.range(0, (r.w + r.d - 14) * 2), spacing) {
    const g = this.rng;
    const dir = g.chance(0.5) ? 1 : -1, side = spacing ?? g.range(2.7, 4.5);
    const pose = followBlock(r, side, s, dir);
    const cruise = g.range(0.85, 1.68);
    this.nextId = max(this.nextId, this.people.length);
    const w = { id: this.nextId++, seed: g.int(0, 1e6), ...pose, y: this.city.ground(pose), speed: cruise, stride: g.range(0, 6), block: r, s, side, cruise, dir, panic: 0, idle: g.chance(0.18) ? g.range(1, 11) : 0, plan: g.range(4, 46) };
    this.people.push(w);
    return w;
  }
  retire(a) {
    const index = this.people.indexOf(a);
    if (index < 0) return;
    this.nextId = max(this.nextId, this.people.length);
    this.people.splice(index, 1);
    const arrival = this.arrivals.indexOf(a);
    if (arrival >= 0) this.arrivals.splice(arrival, 1);
    else this.vacancies.push({ block: a.block, s: a.s, side: a.side, x: a.x, z: a.z });
  }
  /** Give a displaced driver a route out through a gap in the parked cars.
   * Joining a regular perimeter at the end keeps the same actor on the street. */
  disembark(seed, start, h, autos, calm = false) {
    const aim = translate(start, h, 9);
    const side = 3.39;
    const targets = [];
    const nearby = autos.filter((c2) => distSq(c2, start) < 28 ** 2 && (c2.role === "parked" || c2.role === "player"));
    const free = (p2) => !nearby.some((c2) => carHit(c2, p2, 0.43));
    for (const block of [...this.city.blocks, this.beach]) {
      const w = block.w - 2 * side, d = block.d - 2 * side;
      if (abs(aim.x - block.x) > w * 0.5 + 98 || abs(aim.z - block.z) > d * 0.5 + 98) continue;
      for (const [from, length] of [[0, d], [d, w], [d + w, d], [2 * d + w, w]]) {
        const a2 = followBlock(block, side, from, 1), b = followBlock(block, side, from + length, 1);
        const offset = from + project(a2, b, aim) * length;
        for (const s of [offset, offset + 4, offset - 4]) {
          const goal = followBlock(block, side, s, 1);
          if (this.city.isFree(goal, 0.42)) targets.push({ block, s, goal, score: distSq(aim, goal) + 0.16 * distSq(start, goal) });
        }
      }
    }
    targets.sort((a2, b) => a2.score - b.score);
    let best = targets[0];
    let route = [];
    for (const t of targets.slice(0, 5)) {
      route = footpath(this.city, start, t.goal, 0.54, 6, 0.387, free);
      if (route.length) {
        best = t;
        break;
      }
    }
    if (!best) return;
    let a = this.arrivals.length >= 12 ? this.arrivals.find((p2) => distSq(p2, start) > 160 ** 2) : void 0;
    if (!a) {
      a = this.spawn(best.block, best.s);
      this.arrivals.push(a);
    }
    Object.assign(a, { x: start.x, z: start.z, block: best.block, s: best.s, side, y: this.city.ground(start), h, seed, panic: calm ? 0 : 3.95, idle: 0, speed: 1.46, act: void 0, hidden: void 0, plan: this.rng.range(24, 60) });
    a.escape = route.length ? route.slice(1) : [best.goal];
  }
  /** A stopped car can now cover the spot the pedestrian was walking on.
   * Preserve a driver's remaining waypoints or join the same block a little
   * farther along, only accepting paths which actually reach their goal. */
  rejoin(a, start, autos) {
    const cars = autos.filter((c2) => distSq(c2, a) < 18 ** 2);
    const clear = (p2) => !cars.some((c2) => carHit(c2, p2, 0.43));
    const route = (goal) => {
      if (!clear(goal) || !this.city.isFree(goal, 0.36)) return;
      const path = footpath(this.city, a, goal, 0.43, 5, 0.36, clear);
      if (path.length > 1 && distSq(path[path.length - 1], goal) < 0.015) return path.slice(1);
    };
    a.panic = 2.7;
    a.idle = 0;
    a.blocked = 0;
    a.yielding = true;
    if (a.escape?.length) {
      for (let i = 0; i < a.escape.length; i++) {
        const path = route(a.escape[i]);
        if (path) {
          a.escape = [...path, ...a.escape.slice(i + 1)];
          return;
        }
      }
    }
    const local = distSq(start, followBlock(a.block, a.side, a.s, a.dir)) < 12 ** 2;
    for (const offset of [0, 1.2, 2.4, 4, 6, 9]) {
      const s = a.s + offset * a.dir;
      const goal = local ? followBlock(a.block, a.side, s, a.dir) : translate(start, a.h, offset);
      const path = route(goal);
      if (path) {
        a.escape = path;
        a.s = s;
        return;
      }
    }
    a.escape = [{ x: start.x, z: start.z }];
  }
  /** A strike on the pavement radiates outward: close crowds bolt, the rest
   * stop and watch the victim and the vehicle for a beat or two. */
  alarm(x, z, power) {
    for (const a of this.people) {
      const d2 = distSq(a, { x, z });
      if (d2 > 784 || a.outrage || a.hidden) continue;
      if (!a.stare || a.stare.left < 1.1) a.stare = { left: 1.6 + min(1.9, power * 0.24), x, z };
      if (d2 > 100) continue;
      a.idle = 0;
      if (a.panic < 2.8) {
        a.panic = max(a.panic, min(5.2, 2.1 + power * 0.36));
        if (!a.escape) {
          const f = (a.x - x) * sin(a.h) - (a.z - z) * cos(a.h);
          if (f < -0.25) a.dir *= -1;
        }
      }
    }
  }
  /** Re-enter the perimeter flow where the person is actually standing, so
   * finishing an errand cannot teleport them back to an old waypoint. */
  reattach(a) {
    let best = a.block;
    for (const r2 of this.city.blocks) {
      if (r2 !== a.block && abs(a.x - r2.x) <= r2.w * 0.5 + 7 && abs(a.z - r2.z) <= r2.d * 0.5 + 7) {
        best = r2;
        break;
      }
    }
    a.block = best;
    const r = best, side = a.side;
    const w = r.w - 2 * side, d = r.d - 2 * side, x0 = r.x - w * 0.5, z0 = r.z - d * 0.5;
    const P = 2 * (w + d);
    const dl = abs(a.x - x0), dr = abs(x0 + w - a.x), du = abs(a.z - z0), dd = abs(z0 + d - a.z);
    const m = min(dl, dr, du, dd);
    a.s = m === dl ? mod(d - (a.z - z0), P) : m === dr ? mod(d + w + (a.z - z0), P) : m === du ? mod(d + (a.x - x0), P) : mod(2 * d + w + (x0 + w - a.x), P);
  }
  endAct(a) {
    a.act = void 0;
    a.plan = this.rng.range(22, 66);
    if (!a.escape) this.reattach(a);
  }
  doorFront(s) {
    return { x: s.x + s.face * (s.w * 0.5 + 1.35), z: s.doorZ };
  }
  /** Morning and evening fill the pavements with errands, calls and meetups. */
  pickAct(a, clock) {
    const g = this.rng;
    const night2 = clock < 5.6 || clock >= 23;
    a.plan = g.range(26, 86) + (night2 ? 70 : 0);
    if (a.panic > 0 || a.outrage || a.hidden || a.escape) return;
    if (!g.chance(night2 ? 0.32 : 0.78)) return;
    const table2 = clock < 9 ? [0.42, 0.16, 0.1, 0.14, 0.18] : clock < 12 ? [0.1, 0.2, 0.16, 0.36, 0.18] : clock < 15 ? [0.05, 0.15, 0.2, 0.3, 0.3] : clock < 18 ? [0.14, 0.24, 0.16, 0.28, 0.18] : clock < 22 ? [0.1, 0.22, 0.24, 0.14, 0.3] : [0.18, 0.3, 0.14, 0.08, 0.3];
    const r = g.range(0, 1);
    let acc = 0;
    for (let i = 0; i < 5; i++) {
      acc += table2[i];
      if (r >= acc) continue;
      if (i === 0) this.jog(a);
      else if (i === 1) this.phone(a);
      else if (i === 2) this.gaze(a);
      else if (i === 3) this.enterShop(a);
      else this.chatMeet(a);
      return;
    }
  }
  jog(a) {
    a.act = { kind: "jog", left: this.rng.range(22, 64) };
    a.idle = 0;
  }
  phone(a) {
    a.act = { kind: "phone", left: this.rng.range(5, 13) };
  }
  gaze(a) {
    const g = this.rng;
    let front, range = 32 * 32;
    for (const s of shops2) {
      const d = distSq(a, this.doorFront(s));
      if (d < range) {
        range = d;
        front = this.doorFront(s);
      }
    }
    a.act = { kind: "window", left: g.range(4, 9), x: front?.x ?? a.block.x, z: front?.z ?? a.block.z };
  }
  enterShop(a) {
    const picks = shops2.filter((s) => distSq(a, this.doorFront(s)) < 46 * 46).sort((p2, q) => distSq(a, this.doorFront(p2)) - distSq(a, this.doorFront(q))).slice(0, 2);
    for (const s of picks) {
      const front = this.doorFront(s);
      const route = footpath(this.city, a, front, 0.5, 7, 0.35);
      if (!route.length) continue;
      a.act = { kind: "shop", left: 260, stage: 0, shop: s, x: front.x, z: front.z };
      a.escape = route;
      a.idle = 0;
      return;
    }
  }
  /** Two people who happen to be nearby decide to stop and talk. */
  chatMeet(a) {
    const g = this.rng;
    let best, bd = 13 * 13;
    for (const b of this.people) {
      if (b === a || b.act || b.hidden || b.panic > 0) continue;
      const d = distSq(a, b);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    if (!best) return;
    const left = g.range(9, 20), meet = { x: a.x, z: a.z };
    a.act = { kind: "chat", left, stage: 1, other: best };
    best.act = { kind: "chat", left, stage: 0, other: a, x: meet.x, z: meet.z };
    const route = footpath(this.city, best, meet, 0.5, 7, 0.35);
    if (route.length) best.escape = route;
    else best.act.stage = 1;
  }
  /** Advance a shop visit one stage once its walking route has run out. */
  shopTick(a) {
    const act = a.act;
    if (!act || act.stage === 2) return;
    if (act.left <= 0) {
      this.endAct(a);
      return;
    }
    if (a.escape?.length === 1 && act.x !== void 0 && distSq(a, { x: act.x, z: act.z }) < 1.6) a.escape = void 0;
    if (a.escape) return;
    const s = act.shop;
    if (act.stage === 0) {
      const route = footpath(this.city, a, { x: s.x, z: s.z }, 0.5, 7, 0.35);
      if (!route.length) {
        this.endAct(a);
        return;
      }
      a.escape = route;
      a.blocked = void 0;
      act.stage = 1;
    } else if (act.stage === 1) {
      a.hidden = this.rng.range(16, 64);
      act.stage = 2;
    } else if (act.stage === 3) this.endAct(a);
  }
  shopOut(a) {
    const act = a.act;
    if (!act || act.stage !== 2) {
      this.endAct(a);
      return;
    }
    const route = footpath(this.city, a, this.doorFront(act.shop), 0.5, 7, 0.35);
    a.escape = route.length ? route : [this.doorFront(act.shop)];
    a.blocked = void 0;
    act.stage = 3;
  }
  step(dt, p2, vehicle, honk, autos = [], fallen, bikes = [], clock = 12) {
    for (let i = this.vacancies.length - 1; i >= 0; i--) {
      const v = this.vacancies[i];
      if (distSq(v, p2) < 160 ** 2 || distSq(followBlock(v.block, v.side, v.s, 1), p2) < 160 ** 2) continue;
      this.spawn(v.block, v.s, v.side);
      this.vacancies.splice(i, 1);
    }
    const nearby = autos.filter((c2) => distSq(c2, p2) < 36 * 36);
    for (const b of bikes) if (distSq(b, p2) < 36 * 36) nearby.push(b);
    for (const a of this.people) {
      const d2 = distSq(a, p2);
      if (d2 > 140 * 140 || fallen?.has(a)) continue;
      a.panic = max(0, a.panic - dt);
      a.idle = max(0, a.idle - dt);
      if (a.hidden !== void 0) {
        a.hidden -= dt;
        if (a.hidden <= 0) this.shopOut(a);
        continue;
      }
      if (a.stare && !a.outrage) {
        a.stare.left -= dt;
        if (a.stare.left <= 0) a.stare = void 0;
      }
      if (a.outrage) {
        a.outrage.left -= dt;
        if (a.outrage.left <= 0) {
          a.outrage = void 0;
          this.rejoin(a, a, autos);
          a.panic = max(a.panic, 3.2);
        } else {
          a.speed = approach(a.speed, 0, dt * 9);
          a.h = dampAngle(a.h, bearing(a, a.outrage.car), 6, dt);
          a.y = this.city.ground(a);
          a.stride += dt * 0.7;
          continue;
        }
      }
      if (!a.escape && vehicle && d2 < 13 * 13 && (honk || abs(vehicle.speed) > 4 && d2 < 75 || d2 < 10)) {
        a.panic = 1.7;
        const f = (a.x - p2.x) * sin(a.h) - (a.z - p2.z) * cos(a.h);
        if (f < -0.3) a.dir *= -1;
      }
      if (a.act) {
        if (a.panic > 0) this.endAct(a);
        else {
          a.act.left -= dt;
          const act = a.act;
          if (act.kind === "shop") this.shopTick(a);
          else if (act.kind === "jog") {
            if (act.left <= 0) this.endAct(a);
            else a.idle = 0;
          } else {
            if (act.left <= 0) this.endAct(a);
            else if (act.kind === "phone") a.idle = max(a.idle, 0.12);
            else if (act.kind === "window") {
              a.idle = max(a.idle, 0.12);
              if (!a.stare) a.h = dampAngle(a.h, bearing(a, { x: act.x, z: act.z }), 4.5, dt);
            } else if (act.kind === "chat") {
              const o = act.other;
              if (!o) this.endAct(a);
              else if (act.stage === 0) {
                if (!a.escape || act.x !== void 0 && distSq(a, { x: act.x, z: act.z }) < 1.21) act.stage = 1, a.escape = void 0;
              } else {
                a.idle = max(a.idle, 0.12);
                a.h = dampAngle(a.h, bearing(a, o), 5, dt);
              }
            }
          }
        }
      } else {
        a.plan -= dt;
        if (a.plan <= 0 && a.panic <= 0) this.pickAct(a, clock);
      }
      a.speed = approach(a.speed, a.panic > 0 ? 4.8 : a.act?.kind === "jog" ? 2.7 : a.idle > 0 ? 0 : a.cruise, dt * 6);
      const joining = a.blocked !== void 0 ? a.escape?.[0] : void 0;
      const gapBefore = joining ? dist(a, joining) : 0;
      if (a.escape?.length) {
        const target = a.escape[0];
        a.h = dampAngle(a.h, bearing(a, target), 14, dt);
        const gap = dist(a, target);
        const t = min(1, a.speed * dt / max(1e-3, gap));
        a.x = mix(a.x, target.x, t);
        a.z = mix(a.z, target.z, t);
        if (gap < (joining ? 0.08 : 0.16)) a.escape.shift();
        if (!a.escape.length) {
          a.escape = void 0;
          a.blocked = void 0;
          if (!a.act) this.reattach(a);
        }
      } else {
        if (!a.yielding) a.s += a.dir * a.speed * dt;
        const target = followBlock(a.block, a.side, a.s, a.dir);
        fallen?.detour(target, a.y);
        if (a.yielding && distSq(a, target) > 0.01) {
          const t = min(1, max(1.2, a.speed) * dt / dist(a, target));
          a.x = mix(a.x, target.x, t);
          a.z = mix(a.z, target.z, t);
          a.h = dampAngle(a.h, bearing(a, target), 9, dt);
        } else {
          a.yielding = false;
          a.h = dampAngle(a.h, target.h, 9, dt);
          a.x = target.x;
          a.z = target.z;
        }
      }
      if (fallen?.giveRoom(a)) a.yielding = true;
      if (d2 < 32 * 32) for (const other2 of nearby) {
        const hit = carHit(other2, a, 0.415);
        if (hit) {
          a.x += hit.nx * hit.depth;
          a.z += hit.nz * hit.depth;
        }
      }
      if (!vehicle && d2 < 0.7) {
        const d = dist(a, p2);
        if (d) {
          a.x = p2.x + (a.x - p2.x) / d * 0.84;
          a.z = p2.z + (a.z - p2.z) / d * 0.84;
        }
      }
      for (const s of this.city.grid.query(a.x, a.z, 0.7, 0.7, this.candidates)) {
        if (s.bottom !== void 0 && s.bottom > a.y + 1.82) continue;
        const hit = circleVsSolid(a, 0.33, s);
        if (hit) {
          a.x += hit.nx * hit.depth;
          a.z += hit.nz * hit.depth;
        }
      }
      if (a.stare && a.panic <= 0) a.h = dampAngle(a.h, bearing(a, a.stare), 4.5, dt);
      a.y = this.city.ground(a);
      a.stride += a.speed * dt * 4.8;
      if (a.blocked !== void 0 && joining && a.escape?.[0] === joining) {
        a.blocked = gapBefore - dist(a, joining) < 4e-3 ? a.blocked + dt : 0;
        if (a.blocked > 0.55) this.rejoin(a, a, autos);
      }
    }
  }
};

// tools/probe/daily-probe.ts
var city = new City();
var crowd = new FootTraffic(city);
var c = crowd;
var p = { x: 0, z: 0 };
var starts = (clock) => {
  for (const w of crowd.people) {
    w.plan = 0;
    w.act = void 0;
    w.hidden = void 0;
    w.escape = void 0;
    w.outrage = void 0;
    w.stare = void 0;
    w.panic = 0;
  }
  const seen = /* @__PURE__ */ new Set();
  const kinds = {};
  for (let t = 0; t < 60 * 140; t++) {
    crowd.step(1 / 60, p, null, false, [], void 0, [], clock);
    for (const w of crowd.people) {
      if (w.act && !seen.has(w.id)) {
        seen.add(w.id);
        kinds[w.act.kind] = (kinds[w.act.kind] ?? 0) + 1;
      }
      if (!w.act) seen.delete(w.id);
    }
  }
  return { total: seen.size, kinds };
};
var day = starts(13);
var night = starts(3);
var morning = starts(7.2);
console.log("1pm unique actors doing something", day.total, day.kinds);
console.log("3am ", night.total, night.kinds);
console.log("7:12am", morning.total, morning.kinds);
var door2 = shops2.map((s) => c.doorFront(s));
var pick;
for (const w of crowd.people) {
  if (w.act || w.escape || w.hidden || w.panic > 0) continue;
  if (door2.some((d) => distSq(w, d) < 26 * 26)) {
    pick = w;
    break;
  }
}
if (!pick) {
  console.log("no walker near a shop; skipping forced visit");
} else {
  const a = pick;
  c.enterShop(a);
  console.log("forced shop act:", a.act?.kind, "route points", a.escape?.length ?? 0);
  let sawHidden = false, completed = false, maxStage = 0;
  const home = { x: a.x, z: a.z };
  for (let t = 0; t < 60 * 240 && !completed; t++) {
    crowd.step(1 / 60, home, null, false, [], void 0, [], 13);
    if (a.hidden !== void 0) sawHidden = true;
    maxStage = Math.max(maxStage, a.act?.stage ?? 3);
    if (sawHidden && !a.act) completed = true;
  }
  console.log("browsed inside:", sawHidden, "rejoined street:", completed, "stage reached", maxStage, "finite", Number.isFinite(a.x) && Number.isFinite(a.z), "on a block", a.block.w > 0);
}
var pair;
outer: for (const w of crowd.people) {
  if (w.act || w.hidden || w.panic > 0 || w.escape) continue;
  const near = crowd.people.find((b) => b !== w && !b.act && !b.hidden && b.panic <= 0 && !b.escape && distSq(b, w) < 11 * 11);
  if (near) {
    pair = [w, near];
    break outer;
  }
}
if (!pair) console.log("no chat pair available");
else {
  const [w, b] = pair;
  b.plan = 1e9;
  c.chatMeet(w);
  const guest = w.act?.other;
  console.log("chat assigned host stage", w.act?.stage, "guest", guest?.act?.kind ?? "NONE", "guest stage", guest?.act?.stage, "route", guest?.escape?.length ?? 0);
  let met = false;
  for (let t = 0; t < 60 * 60; t++) {
    crowd.step(1 / 60, { x: w.x, z: w.z }, null, false, [], void 0, [], 13);
    if (w.act?.stage === 1 && guest?.act?.stage === 1) met = true;
    if (t % 120 === 0 && guest) console.log("t", t, "host", w.act?.stage, "guest", guest.act?.stage, "route", guest.escape?.length ?? "none", "d", Math.sqrt(distSq(w, guest)).toFixed(2), "spd", guest.speed.toFixed(2), "idle", guest.idle.toFixed(2), "panic", guest.panic.toFixed(2), "wp", (guest.escape?.[0]?.x ?? 0).toFixed(2), (guest.escape?.[0]?.z ?? 0).toFixed(2), "at", guest.x.toFixed(2), guest.z.toFixed(2));
  }
  console.log("guest arrived and both stood chatting", met);
}
var ph = crowd.people.find((w) => !w.act && !w.escape && !w.hidden && w.panic <= 0 && distSq(w, p) < 120 * 120);
c.phone(ph);
for (let t = 0; t < 60 * 3; t++) crowd.step(1 / 60, { x: ph.x, z: ph.z }, null, false, [], void 0, [], 20);
console.log("phone user stopped walking", ph.speed < 0.35, "act present", ph.act?.kind === "phone");
crowd.alarm(ph.x + 2, ph.z + 2, 6);
crowd.step(1 / 60, { x: ph.x, z: ph.z }, null, false, [], void 0, [], 20);
console.log("car alarm interrupts phone call", ph.act === void 0, "they fled", ph.panic > 0);
