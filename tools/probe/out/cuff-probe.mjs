// src/core/math.ts
var PI = Math.PI;
var TAU = PI * 2;
var DEG = PI / 180;
var { sin, cos, abs, min, max, sqrt, hypot, floor, ceil, round, sign } = Math;
var clamp = (v, a = 0, b = 1) => min(b, max(a, v));
var mix = (a, b, t) => a + (b - a) * t;
var approach = (a, b, step2) => a + clamp(b - a, -step2, step2);
var smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
var damp = (a, b, rate, dt2) => mix(a, b, 1 - Math.exp(-rate * dt2));
var sq = (n) => n * n;
var distSq = (a, b) => sq(a.x - b.x) + sq(a.z - b.z);
var dist = (a, b) => sqrt(distSq(a, b));
var mod = (n, m) => (n % m + m) % m;
var angle = (a) => mod(a + PI, TAU) - PI;
var mixAngle = (a, b, t) => a + angle(b - a) * t;
var dampAngle = (a, b, rate, dt2) => a + damp(0, angle(b - a), rate, dt2);
var bearing = (a, b) => Math.atan2(b.x - a.x, a.z - b.z);
var translate = (p, h, f, r = 0) => ({
  x: p.x + sin(h) * f + cos(h) * r,
  z: p.z - cos(h) * f + sin(h) * r
});
var along = (a, b, t) => ({ x: mix(a.x, b.x, t), z: mix(a.z, b.z, t) });
function project(a, b, p) {
  const dx = b.x - a.x, dz = b.z - a.z;
  return clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1));
}
function nearestOn(a, b, p) {
  return along(a, b, project(a, b, p));
}
function inside(p, rect, pad2 = 0) {
  return abs(p.x - rect.x) <= rect.w * 0.5 + pad2 && abs(p.z - rect.z) <= rect.d * 0.5 + pad2;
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
  chance(p) {
    return this.next() < p;
  }
  fork() {
    return new _Random(this.int(1, 2147483646));
  }
};

// src/world/spatial.ts
var Grid = class {
  constructor(step2 = 36) {
    this.step = step2;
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
  at(p) {
    return this.cells.get(floor(p.z / this.step) * 65536 + floor(p.x / this.step)) ?? [];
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
function circleVsSolid(p, radius2, s) {
  const dx = p.x - s.x, dz = p.z - s.z;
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
var inLobby = (p, pad2 = 0) => inside(p, lobby, pad2);
function round2(p, d, top, type = "prop") {
  return { ...p, w: d, d, top, type, round: true };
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
function installSuite(city2, b) {
  const lot = { x: b.x, z: b.z, w: b.w, d: b.d, type: "wall" };
  city2.solid({ ...lot, bottom: ceiling, top: suiteY });
  city2.solid({ ...lot, bottom: suiteCeiling, top: b.h + 0.4 });
  const side = (b.d - suiteWidth) * 0.5;
  const walls2 = [orlaRect(0, -0.074, suiteWidth, 0.152), orlaRect(0, -(b.w + 16) * 0.5, suiteWidth, b.w - 16)];
  for (const s of [-1, 1]) walls2.push(orlaRect(s * (curtainX + side * 0.5), -b.w * 0.5, side, b.w));
  for (const p of walls2) city2.solid({ ...p, top: suiteCeiling, bottom: suiteY, type: "wall" });
  for (const p of suiteProps) city2.solid({ ...p, bottom: suiteY, top: suiteY + p.top });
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
function installOrla(city2, b) {
  const half = (b.d - lobby.d) * 0.5;
  for (const side of [-1, 1]) city2.solid({ ...orlaRect(side * (13 + half * 0.5), -b.w * 0.5, half, b.w), top: ceiling, type: "wall" });
  city2.solid({ ...orlaRect(0, -(b.w + 16) * 0.5, 26, b.w - 16), top: ceiling, type: "wall" });
  installSuite(city2, b);
  for (const p of roofProps) city2.solid({ ...p, bottom: roofY, top: roofY + p.top });
  for (const p of portals) city2.solid({ ...p, top: ceiling, type: "wall" });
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
  function box2(u, v, width, length, top, deck2 = false, bottom = 0.18) {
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
      box2(0, depth / 2 - 1.22, Math.min(9.6, span * 0.46) * 1.55, 2.7, 4.84);
      break;
    case "ocean-liner":
      box2(0, 0, span * 0.69, depth * 0.59, 1.79, true, 0.52);
      for (const side of [-1, 1]) box2(side * span * 0.114, 0, 2.08, 2.08, 3.37, false, 1.78);
      break;
    case "needle": {
      const size = 3 + b.seed % 4;
      box2(0, 0, span * 0.83, depth * 0.7, size + 0.42, true);
      box2(hand * span * 0.28, 0, span * 0.19, depth * 0.32, size + 2.54, false, size + 0.18);
      box2(hand * span * 0.28, 0, 0.48, 0.48, size + 10.4, false, size + 2.4);
      break;
    }
    case "terraces":
      box2(hand * span * 0.1, 0, span * 0.64, depth * 0.67, 2.66, true);
      break;
    case "foundry":
      box2(span * 0.259 * hand, -depth * 0.17, 4.18, 4.18, 5.98);
      box2(-span * 0.259 * hand, -depth * 0.33, 1.72, 1.84, 4.75);
      break;
    case "port-office":
      box2(span * 0.18 * hand, depth * 0.22, span * 0.47 + 1.86, depth * 0.46 + 1.6, 4.12, true);
      box2(span * 0.18 * hand, depth * 0.22, 2.1, 0.3, 8.28, false, 3.98);
      break;
    case "veranda":
      box2(0, 0, span * 0.77, depth * 0.64, 2.925);
      for (const side of [-1, 1]) box2(side * span * 0.23, depth * 0.4, 4.39, 0.88, 2.27);
      break;
    case "flutes":
      for (let i = -2; i <= 2; i++) {
        const n = Math.abs(i);
        box2(i * span * 0.166, 0, span * 0.163, depth * (0.69 - 0.12 * n), 2.53 + (2 - n) * 1.24, true);
      }
  }
  if (style === "picture-house" || style === "foundry" || style === "terraces" || style === "port-office")
    box2(-span * 0.263 * hand, -depth * 0.186, 3.86, 3.14, 2.14);
}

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
  for (const p of drums) city2.solid({ ...p, type: "prop", top: 1.52, w: 1.22, d: 1.22, round: true });
  for (const g2 of [startArch, ...cutGates, detour]) for (const p of [g2.left, g2.right]) {
    const arch = g2.number === 8 || g2.number === 0, r = arch ? 0.51 : 0.27;
    city2.solid({ ...p, type: "wall", top: arch ? 5.28 : 3.21, w: r, d: r, round: true });
  }
}
var headers = [startArch, cutGates[7]].map((g2) => ({ ...g2, w: g2.width + 0.53, d: 0.5, low: 3.58, high: 5.36 }));
var segments = [fastLine, easyLine].flatMap((line) => line.slice(1).map((b, i) => ({ a: line[i], b })));
function onTrack(p) {
  if (p.x < 115 || p.x > 169 || p.z < 391 || p.z > 465) return false;
  if (inside(p, bibMat)) return true;
  for (const { a, b } of segments) {
    const t = project(a, b, p);
    if ((a.x + (b.x - a.x) * t - p.x) ** 2 + (a.z + (b.z - a.z) * t - p.z) ** 2 < 2.18 ** 2) return true;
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
].map((p) => ({ ...p, yaw: p.side * PI * 0.5 }));
function inYard(p) {
  return abs(p.x - yard.x) < yard.w * 0.5 && abs(p.z - yard.z) < yard.d * 0.5;
}
function installYard(city2) {
  for (const p of stalls) city2.solid({ x: p.x, z: p.z, w: 3.58, d: 6.14, top: 2.52, type: "wall" });
  for (const z of gates) for (const side of [-1, 1]) {
    city2.solid({ x: yard.x + side * 3.64, z, w: 0.59, d: 0.59, top: 4.96, type: "wall" });
  }
}
var roofs = [
  ...stalls.map((p) => ({ x: p.x, z: p.z, w: 4.52, d: 6.59, low: 2.37, high: 4.05 })),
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
function onPier(p) {
  return p.x <= -13 && p.x >= -161 && abs(p.z - PIER_Z) <= 30 && (inside(p, walk) || inside(p, deck));
}
function pierY(x) {
  return mix(0.189, DECK_Y, clamp((-x - 32) / 37));
}
function installPier(city2) {
  for (const r of rails) city2.solid({ ...r, type: "rail", top: pierY(r.x) + 1.1 });
  for (const p of pierLamps) city2.solid({ ...p, w: 0.179, d: 0.179, top: pierY(p.x) + 4.77, type: "bollard", round: true });
  for (const s of [-1, 1]) {
    city2.solid({ x: gateway.x, z: PIER_Z + s * 4.119, w: 1.04, d: 1.102, top: 6.32, type: "wall" });
    for (const dx of [-1, 1]) city2.solid({ x: wheel.x + dx * 3.17, z: wheel.z + s * 10.176, w: 1.26, d: 1.388, top: 5.83, type: "wall" });
  }
  city2.solid({ x: wheel.x, z: wheel.z, w: 5.73, d: 9.38, top: 4.7, type: "wall" });
  city2.solid({ x: -133.02, z: -185.5, w: 2.96, d: 3.23, top: 4.71, type: "wall" });
  for (const p of shops) city2.solid({ ...p, type: "wall", top: DECK_Y + 4.53 });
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
var START = { x: LANE, z: 120, h: 0 };
function other(r, from) {
  return r.a === from ? r.b : r.a;
}
function lanePose(r, reverse, s, side = LANE) {
  const h = reverse ? r.h + PI : r.h;
  return { ...translate(reverse ? r.b : r.a, h, s, side), h };
}
function signal(j, vertical, time) {
  if (!j.signal) return "green";
  const phase = (time + j.i * 3 + j.j * 5 + (vertical ? 0 : 12)) % 24;
  return phase < 9.5 ? "green" : phase < 11 ? "amber" : "red";
}
var StreetGraph = class {
  roads = [];
  nodes = [];
  grid = new Grid(64);
  constructor() {
    for (let i = 0; i < AVES.length; i++) for (let j = 0; j < STS.length; j++) {
      const cross = i > 0 && i < AVES.length - 1 && j > 0 && j < STS.length - 1 && (i !== EAST - 1 && i !== EAST || BRIDGES.includes(j));
      const signal2 = j === 5 || cross && (i === 2 || i === 7 || BRIDGES.includes(j) || (i + j) % 3 === 0);
      const node = { id: this.nodes.length, i, j, x: AVES[i], z: STS[j], roads: [], signal: signal2 };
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
  nearest(p) {
    let distance = Infinity, road = this.roads[0];
    for (const r of this.roads) {
      const dx = max(0, abs(r.x - p.x) - r.w * 0.5 + HALF);
      const dz = max(0, abs(r.z - p.z) - r.d * 0.5 + HALF);
      const d = dx * dx + dz * dz;
      if (d < distance) {
        distance = d;
        road = r;
      }
    }
    const t = project(road.a, road.b, p);
    return { ...along(road.a, road.b, t), distance: Math.sqrt(distance), road, t };
  }
  roadAt(p, extra = 0) {
    for (const r of this.grid.at(p)) if (abs(r.x - p.x) < r.w * 0.5 + extra && abs(r.z - p.z) < r.d * 0.5 + extra) return r;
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
    return points.filter((p, i) => i === points.length - 1 || distSq(p, points[i + 1]) > 0.025);
  }
};
function pathLength(points) {
  let length = 0;
  for (let i = 1; i < points.length; i++) length += dist(points[i - 1], points[i]);
  return length;
}
function pathPoint(points, metres) {
  for (let i = 1; i < points.length; i++) {
    const span = dist(points[i - 1], points[i]);
    if (metres < span) return along(points[i - 1], points[i], clamp(metres / span));
    metres -= span;
  }
  return points[points.length - 1];
}
function remainingRoute(points, p) {
  if (points.length < 2) return { distance: points.length ? dist(p, points[0]) : Infinity, points };
  let nearest = Infinity, index = 1, q = points[0];
  for (let i = 1; i < points.length; i++) {
    const hit = nearestOn(points[i - 1], points[i], p);
    if (distSq(p, hit) < nearest) {
      nearest = distSq(p, hit);
      index = i;
      q = hit;
    }
  }
  return { distance: Math.sqrt(nearest), points: [q, ...points.slice(index)] };
}
var WEST_SHORE = -79;
var NORTH_SHORE = STS[0] - 43;
var SOUTH_SHORE = STS.at(-1) + 48;
var CHANNEL_W = AVES[EAST - 1] + 24;
var CHANNEL_E = AVES[EAST] - 24;
var EAST_SHORE = AVES.at(-1) + 42;
function inCanal(p) {
  return p.x > CHANNEL_W && p.x < CHANNEL_E;
}
function onBridge(p, margin = 0) {
  return inCanal(p) && BRIDGES.some((j) => abs(p.z - STS[j]) < HALF + 2 + margin);
}
function openWater(p) {
  return p.x < WEST_SHORE && !onPier(p) || p.x > EAST_SHORE || p.z < NORTH_SHORE || p.z > SOUTH_SHORE || inCanal(p) && !onBridge(p);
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
  const spots2 = [], rng = new Random(427032);
  function place(x, z, theme, angle2) {
    spots2.push({ id: spots2.length, x, z, y: sandMeshHeight(x), incline: slope(x), angle: angle2, theme });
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
  return spots2;
}
var picnics = arrange();
var hasSecondChair = (theme) => theme === 0 || theme === 2 || theme === 4;
var hasCooler = (theme) => theme !== 2 && theme !== 3;
function onSand(p, x, z, h = 0) {
  const dx = x * cos(p.angle) + z * sin(p.angle);
  return {
    x: p.x + dx * cos(p.incline) - h * sin(p.incline),
    y: p.y + dx * sin(p.incline) + h * cos(p.incline),
    z: p.z + z * cos(p.angle) - x * sin(p.angle)
  };
}
function beachProps(p) {
  const result = [{ x: p.x, z: p.z, w: 0.117, d: 0.117, top: p.y + parasol.top, round: true, type: "prop" }];
  for (const seat of chairs.slice(0, hasSecondChair(p.theme) ? 2 : 1)) {
    const { x, z, y } = onSand(p, seat.x, seat.z);
    result.push({ x, z, w: 1.355, d: 0.707, top: y + 0.372, type: "prop" });
    const back = onSand(p, seat.x + 0.81, seat.z);
    result.push({ x: back.x, z: back.z, w: 0.437, d: 0.673, top: back.y + 0.919, type: "prop" });
  }
  if (hasCooler(p.theme)) {
    const { x, z, y } = onSand(p, cooler.x, cooler.z);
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
function closestPad(at) {
  let nearest = airfields[0];
  for (const pad2 of airfields) if (distSq(at, pad2) < distSq(at, nearest)) nearest = pad2;
  return nearest;
}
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
function postAt(p) {
  if (p.x < pearlPosts[0].x - platform.w * 0.5 || p.x > pearlPosts[0].x + stairEnd) return;
  for (const a of pearlPosts) if (abs(p.z - a.z) <= platform.d * 0.5) return a;
}
function postFloor(p) {
  const post2 = postAt(p);
  if (!post2) return;
  const x = p.x - post2.x, z = p.z - post2.z;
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
  for (const p of pearlPosts) for (const s of barriers(p)) city2.solid(s);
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
    const p = points[index], a = points[index - 1] ?? shoreline, b = points[index + 1];
    const arrival = bearing(a, p);
    const h = b ? arrival + angle(bearing(p, b) - arrival) * 0.5 : arrival;
    s += dist(a, p);
    return { kind, x, z, width, label, index, h, s, left: translate(p, h, 0, -width / 2), right: translate(p, h, 0, width / 2) };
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
  for (const p of city2.furniture.props) {
    if (p.kind !== "bench") continue;
    const axis = abs(sin(p.h)) > 0.5;
    const center = translate(p, p.h, -0.056);
    const bench = {
      ...center,
      w: axis ? 0.66 : 1.935,
      d: axis ? 1.935 : 0.66,
      type: "prop",
      top: 1.151,
      style: "bench",
      grip: translate(p, p.h, -0.349)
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
var inDriveway = (p) => abs(p.x - 197) < 2.4 && abs(p.z - marlin.bay.z) < 5.6;
function installMarlin(city2) {
  for (const r of serviceRooms) city2.solid({ ...r, type: "wall", top: marlin.building.h });
  for (const b of workbenches) city2.solid({ ...b, type: "prop" });
  for (const p of liftPosts) city2.solid({ ...p, w: 0.46, d: 0.48, type: "prop", top: 4.35 });
  for (const p of entryPosts) city2.solid({ ...p, w: 0.265, d: 0.265, type: "bollard", top: 1.26, round: true });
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
  for (const p of frontPosts) city2.solid({ ...p, w: 0.206, d: 0.206, top: 1.2, round: true, type: "bollard" });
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
  for (const [a, c] of [[z0, z1], [z2, z3]]) {
    if (c - a < 0.3) continue;
    city2.solid({ x: xF, z: (a + c) / 2, w: t, d: c - a, top: storeyCeiling + 0.05, type: "wall" });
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
    const fit = (p, r) => city2.isFree(p, r);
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
        const p = lanePose(r, reverse, s + offset, HALF + 0.89);
        if (inDriveway(p)) {
          for (const z of [93.14, 104.86]) if (fit({ ...p, z }, minRadius)) return { ...p, z };
        } else if (fit(p, minRadius)) return p;
      }
    }
    for (const r of city2.roads.roads) {
      const beach = r.a.i === 0 && r.vertical;
      const count = max(2, round((r.len - 20) / (beach ? 30 : 36)));
      for (let k = 0; k < count; k++) {
        const reverse = (k + r.a.i + r.a.j) % 2 === 0;
        const s = mix(13, r.len - 13, (k + 0.5) / count);
        const p = candidates(r, reverse, reverse ? r.len - s : s, 1.56);
        if (!p) continue;
        this.lamp(p, p.h - PI * 0.5, r.bridge ? "bridge" : "street");
      }
      if (r.bridge) continue;
      for (const reverse of [false, true]) {
        const n = max(2, round((r.len - 30) / 16));
        for (let k = 0; k < n; k++) {
          if (!beach && rng.chance(0.42)) continue;
          const x = mix(14, r.len - 14, (k + rng.range(0.17, 0.89)) / n);
          const p = candidates(r, reverse, x, 1.31);
          if (!p) continue;
          let kind = k === 0 ? "hydrant" : k === n - 1 ? "bin" : rng.pick(["box", "bench", "meter", "bin", "planter"]);
          if (beach && reverse && k === 2) kind = "board";
          this.props.push({ ...p, h: p.h - PI * 0.5, kind, variant: rng.int(0, 15) });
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
  lamp(p, h, style) {
    const height = style === "park" ? 3.8 : style === "bridge" ? 8.71 : 7.12;
    const arm = style === "park" ? 0.02 : 2.43;
    const bulb = translate(p, h, arm);
    const solid = { x: p.x, z: p.z, w: 0.205, d: 0.205, round: true, type: "bollard", top: height };
    this.lights.push({ x: p.x, z: p.z, h, height, arm, bulb, style, id: this.lights.length, solid });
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
var alphabet = ["Adam", "Easy", "Tenor", "Little", "Roger", "King", "William", "X-ray"];
var slotSpacing = 6.4;
function installPrecincts(roads) {
  const out = [];
  for (const site of precinctSites) {
    const { road, t } = roads.nearest(site);
    const s = clamp(t * road.len, 14, max(14, road.len - 14));
    const stalls2 = [];
    for (const reverse of [false, true]) {
      for (const step2 of [0, 1, -1, 2]) {
        const at = s + step2 * slotSpacing;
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
    for (const p of picnics) for (const item of beachProps(p)) this.solid(item);
    this.solid({ ...shoreSign, w: 0.21, d: 0.21, round: true, top: 3.71, type: "prop" });
    for (const gate2 of tideGates) if (gate2.kind === "finish") for (const p of [gate2.left, gate2.right])
      this.solid({ ...p, w: 0.34, d: 0.34, round: true, top: 3.43, type: "prop" });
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
      const step2 = (block.d - 10.6) / count;
      for (let k = 0; k < count; k++) {
        const gap = style === "villa" ? rng.range(3, 6) : style === "dock" || style === "resort" ? 4.5 : k === 1 && rng.chance(0.36) ? 3.7 : 0.42;
        const setBack = style === "villa" ? rng.range(7, 10) : style === "tower" ? 6.8 : style === "dock" ? 8 : rng.range(5.25, 6.7);
        const w = style === "villa" ? rng.range(12, 18) : block.w * 0.5 - setBack - rng.range(2.6, 4.5);
        const d = step2 - gap;
        const x = front - face * (setBack + w / 2);
        const z = top + 5.3 + (k + 0.5) * step2;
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
  roofAt(p, height) {
    if (height < 4) return;
    let deck2;
    for (const s of this.grid.at(p)) if (s.deck && height + 0.28 >= s.top && s.top > (deck2?.top ?? 0) && inside(p, s)) deck2 = s;
    return deck2;
  }
  ground(p, height = p.y) {
    if (height !== void 0 && height > suiteY - 2) {
      if (height > roofY - 1.8 && inside(p, roof)) return roofY;
      if (inside(p, suite)) return suiteY;
    }
    if (height !== void 0 && height >= 4) {
      const deck2 = this.roofAt(p, height);
      if (deck2) return deck2.top;
    }
    const apron2 = airfieldFloor(p);
    if (apron2 !== void 0) return apron2;
    if (onPier(p)) return pierY(p.x);
    if (openWater(p)) return SEA;
    if (p.x < -32) return postFloor(p) ?? sandHeight(p.x);
    if (inCanal(p)) return onBridge(p) ? 0 : SEA;
    if (inLobby(p)) return lobbyY;
    if (inYard(p)) return yard.tile + 9e-3;
    if (onTrack(p)) return 0.193;
    return this.roads.roadAt(p) ? 0 : CURB;
  }
  surface(p) {
    if (airfieldFloor(p) !== void 0) return "concrete";
    if (onPier(p)) return "pier";
    if (openWater(p)) return "water";
    if (this.roads.roadAt(p)) return "asphalt";
    if (p.x < -32) return postFloor(p) === void 0 ? "sand" : "pier";
    if (inside(p, court) || inYard(p) || onTrack(p)) return "concrete";
    if (p.x < -13 && abs(p.x - BEACHPATH) > 1.7 || this.parks.some((b) => inside(p, b, -4))) return "grass";
    return "concrete";
  }
  isFree(p, r, floor2) {
    return !this.grid.query(p.x, p.z, r * 2, r * 2, this.nearby).some((s) => (floor2 === void 0 || s.top > floor2 + 0.05) && (s.bottom === void 0 || s.bottom < (floor2 ?? this.ground(p)) + 1.82) && circleVsSolid(p, r, s));
  }
  trace(a, b, y, radius2 = 0, wallsOnly = false) {
    let t = 1;
    const objs = this.grid.query((a.x + b.x) * 0.5, (a.z + b.z) * 0.5, abs(b.x - a.x) + radius2 * 2, abs(b.z - a.z) + radius2 * 2, this.nearby);
    for (const s of objs) if (s.top >= y && (!s.bottom || s.bottom <= y) && (!wallsOnly || s.type === "wall")) {
      t = min(t, traceBox(a, b, s, radius2));
    }
    return t;
  }
  bound(p) {
    p.x = clamp(p.x, WEST_SHORE - 105, EAST_SHORE + 100);
    p.z = clamp(p.z, NORTH_SHORE - 100, SOUTH_SHORE + 100);
  }
};

// src/sim/damage.ts
var intact = () => [0, 0, 0, 0, 0, 0];
function repair(c) {
  c.ignition = c.wreckedAt = void 0;
  c.health = 100;
  c.panels = intact();
  c.impact = c.dentTimer = c.lastHit = 0;
  c.dents.length = 0;
  c.dentRev++;
}
function recordStrike(c, speed, nx, nz, offset, cosmetic = false) {
  if (speed <= c.impact) return;
  c.impact = speed;
  c.cosmeticImpact = cosmetic;
  const r = 0.49 * c.model.width;
  c.strikeSide = (cos(c.h) * nx + sin(c.h) * nz) * r;
  c.strikeFront = offset + (sin(c.h) * nx - cos(c.h) * nz) * r;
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
var rackTravel = (model) => (model.turns ?? 2.8) * PI;
function localSpeed(c) {
  c.speed = c.vx * sin(c.h) - c.vz * cos(c.h);
  c.sideSpeed = c.vx * cos(c.h) + c.vz * sin(c.h);
}
function setSpeed(c, speed, side = 0) {
  c.speed = speed;
  c.sideSpeed = side;
  c.vx = sin(c.h) * speed + cos(c.h) * side;
  c.vz = -cos(c.h) * speed + sin(c.h) * side;
}
function resetCar(c, pose) {
  Object.assign(c, { x: pose.x, z: pose.z, h: pose.h, y: 0, steer: 0, helm: 0, yawRate: 0, spin: 0, rpm: 805, gear: 1, shift: 0, roll: 0, pitch: 0, rollVel: 0, pitchVel: 0, slip: 0, bounce: 0, impact: 0, brake: false, brakePressure: 0, rearSpin: 0, burn: 0 });
  if (c.kind === "limo" || c.kind === "compact") c.throttle = 0;
  setSpeed(c, 0);
}
var roadRatios = [0.228, 0.363, 0.526, 0.693, 0.86, 1.05];
var commuterRatios = [0.197, 0.326, 0.47, 0.627, 0.802, 1.13];
function updateMotor(c, dt2) {
  c.shift = max(0, c.shift - dt2);
  const s = abs(c.speed);
  const fraction = s / c.model.maxSpeed;
  const ranges = c.kind === "compact" ? commuterRatios : roadRatios;
  if (!c.shift) {
    if (c.gear < 6 && fraction > ranges[c.gear - 1] * (0.79 + 0.19 * c.throttle)) {
      c.gear++;
      c.shift = 0.16;
    }
    if (c.gear > 1 && fraction < ranges[c.gear - 2] * 0.7) {
      c.gear--;
      c.shift = 0.136;
    }
  }
  const ratio = c.speed < -0.1 ? clamp(s / 14) : clamp(fraction / ranges[c.gear - 1]);
  const revs = 797 + ratio * 4740 + 526 * c.throttle + 543 * c.slip;
  c.rpm = damp(c.rpm, revs, c.shift ? 16 : 9, dt2);
}
var near = [];
var offsets = [-1, 0, 1];
var stretched = [-1, -2 / 3, -1 / 3, 0, 1 / 3, 2 / 3, 1];
var bodySamples = (c) => c.model.length > 6 ? stretched : offsets;
var carDisc = (c) => c.model.width * 0.49;
var discOffset = (c) => c.model.length * 0.5 - carDisc(c);
function carHit(c, point2, radius2) {
  const x = point2.x - c.x, z = point2.z - c.z;
  if (x * x + z * z >= sq(c.model.length * 0.5 + radius2)) return null;
  const r = carDisc(c) + radius2;
  const s = sin(c.h), f = -cos(c.h);
  const axis = discOffset(c);
  const k = clamp(x * s + z * f, -axis, axis);
  const dx = x - k * s, dz = z - k * f;
  if (dx * dx + dz * dz >= r * r) return null;
  const d = hypot(dx, dz);
  return { nx: d ? dx / d : -f, nz: d ? dz / d : s, depth: r - d };
}
function pushSolid(c, hit, offset) {
  const { nx, nz, depth } = hit;
  c.x += nx * depth;
  c.z += nz * depth;
  const speed = -(c.vx * nx + c.vz * nz);
  if (speed <= 0) return;
  const impulse = speed * (speed < 1.8 ? 1 : 1.18);
  c.vx += nx * impulse;
  c.vz += nz * impulse;
  c.yawRate += clamp((nx * cos(c.h) + nz * sin(c.h)) * offset * speed * 0.053, -1.4, 1.4);
  recordStrike(c, speed, -nx, -nz, offset);
}
function resolveWorld(c, city2, breakPost) {
  const r = carDisc(c), off = discOffset(c);
  const solids = city2.grid.query(c.x, c.z, c.model.length + 0.4, c.model.length + 0.4, near);
  if (solids.length) for (let k = 0; k < 2; k++) {
    let moved = false;
    for (const offset of bodySamples(c)) {
      const p = translate(c, c.h, offset * off);
      for (let i = 0; i < solids.length; i++) {
        const s = solids[i];
        if (s.top <= c.y + 0.17 || (s.bottom ?? -1) > c.y + c.model.height) continue;
        const hit = circleVsSolid(p, r, s);
        if (hit) {
          if (breakPost && s.type === "bollard") {
            const closing = -(hit.nx * c.vx + hit.nz * c.vz);
            if (closing > 4.2 && breakPost(s, Math.atan2(c.vx, -c.vz), closing)) {
              solids.splice(i--, 1);
              recordStrike(c, min(10, 2.7 + closing * 0.17), -hit.nx, -hit.nz, offset * off);
              const retained = 1 - min(0.23, (1.16 + closing * 0.031) / hypot(c.vx, c.vz));
              c.vx *= retained;
              c.vz *= retained;
              continue;
            }
          }
          pushSolid(c, hit, offset * off);
          p.x += hit.nx * hit.depth;
          p.z += hit.nz * hit.depth;
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  localSpeed(c);
}
function contacts(a, b) {
  if (distSq(a, b) > sq((a.model.length + b.model.length) * 0.5) || abs(a.y - b.y) > 1.3) return null;
  let deepest = null;
  for (const dir of a.model.length > 6 || b.model.length > 6 ? stretched : offsets) {
    const hit = carHit(a, translate(b, b.h, dir * discOffset(b)), carDisc(b));
    if (hit && (!deepest || hit.depth > deepest.depth)) deepest = hit;
    const reverse = carHit(b, translate(a, a.h, dir * discOffset(a)), carDisc(a));
    if (reverse && (!deepest || reverse.depth > deepest.depth)) deepest = { nx: -reverse.nx, nz: -reverse.nz, depth: reverse.depth };
  }
  return deepest;
}
function angularImpact(c, other2, nx, nz, velocity) {
  const f = sin(c.h), r = cos(c.h);
  const pivot = clamp((other2.x - c.x) * f - (other2.z - c.z) * r, -discOffset(c), discOffset(c));
  const inertia = (sq(c.model.length) + sq(c.model.width)) / 12;
  const assist = c.role === "player" ? 0.188 : c.role === "police" || c.role === "rival" ? 0.32 : 0.773;
  const spin = pivot * (nx * r + nz * f) * velocity / inertia;
  c.spin = clamp(c.spin + spin * assist, -3.8, 3.8);
  return pivot;
}
function collide(a, b, hit) {
  const { nx, nz, depth } = hit;
  const weight = b.model.mass / (a.model.mass + b.model.mass);
  a.x -= nx * depth * weight;
  a.z -= nz * depth * weight;
  b.x += nx * depth * (1 - weight);
  b.z += nz * depth * (1 - weight);
  const impact = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (impact <= 0) return 0;
  const impulse = 1.27 * impact;
  const leverA = angularImpact(a, b, nx, nz, -impulse * weight);
  const leverB = angularImpact(b, a, nx, nz, impulse * (1 - weight));
  a.vx -= nx * impulse * weight;
  a.vz -= nz * impulse * weight;
  b.vx += nx * impulse * (1 - weight);
  b.vz += nz * impulse * (1 - weight);
  recordStrike(a, impact * (a.role === "player" ? max(weight, 0.65) : weight), nx, nz, leverA);
  recordStrike(b, impact * (1 - weight), -nx, -nz, leverB);
  localSpeed(a);
  localSpeed(b);
  return impact;
}
var wheelProbe = { x: 0, z: 0 };
var wheelHeights = [0, 0, 0, 0];
var surfaceFit = { ride: 0, pitch: 0, roll: 0, high: 0 };
function wheelGround(c, city2) {
  const { model } = c;
  const hw = model.wheelbase * 0.5;
  const track = model.width * 0.5 - model.radius * 0.322;
  const s = sin(c.h), co = cos(c.h);
  let front = 0, rear = 0, left = 0, right = 0;
  surfaceFit.ride = surfaceFit.high = 0;
  for (let i = 0; i < 4; i++) {
    const side = i < 2 ? -1 : 1, axle = i & 1 ? hw : -hw;
    wheelProbe.x = c.x + side * track * co - axle * s;
    wheelProbe.z = c.z + side * track * s + axle * co;
    const g2 = city2.ground(wheelProbe);
    wheelHeights[i] = g2;
    surfaceFit.ride += g2 * 0.25;
    surfaceFit.high = max(surfaceFit.high, g2);
    if (i & 1) rear += g2;
    else front += g2;
    if (i < 2) left += g2;
    else right += g2;
  }
  surfaceFit.pitch = (rear - front) * 0.5 / model.wheelbase;
  surfaceFit.roll = (left - right) * 0.25 / track;
  return surfaceFit;
}
function settleWheels(c, travel, dt2) {
  const jounce = travel + 0.03, droop = travel + 0.1;
  for (let i = 0; i < 4; i++) c.wheelY[i] = damp(c.wheelY[i], clamp(wheelHeights[i] - c.y, -droop, jounce), 21, dt2);
}

// src/sim/pilot.ts
var spots = null;
function junctionAt(city2, p) {
  if (!spots) {
    spots = /* @__PURE__ */ new Map();
    for (const n of city2.roads.nodes) spots.set(n.x + "," + n.z, n);
  }
  return spots.get(p.x + "," + p.z);
}
var Pilot = class {
  constructor(c) {
    this.c = c;
    this.moved = { x: c.x, z: c.z };
    this.target = c;
  }
  c;
  path = [];
  destination = { x: 0, z: 0 };
  replan = 0;
  jam = 0;
  reverse = 0;
  reverseSign = 1;
  moved;
  check = 0;
  stalled = 0;
  /** Seconds spent holding at a red light. While it runs the jam recovery
   * sleeps — a lawful stop is not a car that cannot find its way out. */
  hold = 0;
  target;
  speedLimit = 0;
  route(city2, goal, dt2, direct) {
    const c = this.c;
    const len = dist(c, goal);
    this.replan -= dt2;
    if (direct) {
      this.path.length = 0;
      this.replan = 0;
      return goal;
    }
    if (this.replan <= 0 || distSq(goal, this.destination) > sq(19) || !this.path.length) {
      this.path = city2.roads.path(c, goal);
      this.replan = 0.57 + c.id % 11 * 0.021;
      this.destination = { x: goal.x, z: goal.z };
    }
    const remaining = remainingRoute(this.path, c);
    this.path = remaining.points;
    if (!this.path.length) return goal;
    const look = clamp(7 + abs(c.speed) * 0.56, 7, 24);
    const a = pathPoint(this.path, look);
    const b = pathPoint(this.path, look + 3.5);
    if (distSq(a, b) < 0.06 || len < 9) return a;
    const heading = bearing(a, b);
    const offset = clamp(len / 21) * LANE * 0.74;
    return translate(a, heading, 0, offset);
  }
  drive(city2, autos, goal, maxSpeed, dt2, opts = {}) {
    const c = this.c;
    const previous = abs(c.speed);
    this.hold = max(0, this.hold - dt2);
    const aim = this.target = this.route(city2, goal, dt2, !!opts.direct);
    const error = angle(bearing(c, aim) - c.h);
    const turn = abs(error);
    let target = maxSpeed;
    if (this.path.length > 1) {
      const look = clamp(9 + previous * 0.82, 8, 37);
      const a = pathPoint(this.path, look * 0.58), b = pathPoint(this.path, look + 7);
      const corner = distSq(a, b) > 0.25 ? abs(angle(bearing(a, b) - c.h)) : 0;
      target = min(target, mix(maxSpeed, 9.6, smooth(0.14, 1.32, corner)));
    }
    target = min(target, mix(maxSpeed, 5.3, smooth(0.22, 1.39, turn)));
    if (!opts.urgent && opts.clock !== void 0 && this.path.length > 1 && !opts.direct) {
      let along2 = dist(c, this.path[0]);
      for (let i = 1; i < this.path.length; i++) {
        along2 += dist(this.path[i - 1], this.path[i]);
        if (along2 > 13 + previous * 2.15) break;
        const j = junctionAt(city2, this.path[i]);
        if (!j) continue;
        if (!j.signal) {
          continue;
        }
        const dz = this.path[i].z - this.path[i - 1].z, dx = this.path[i].x - this.path[i - 1].x;
        if (signal(j, abs(dz) > abs(dx), opts.clock) === "green") continue;
        const gap = along2 - 4.1;
        if (gap > max(2.4, previous * 0.62)) {
          target = min(target, max(0, min(Math.sqrt(26 * gap), gap * 2.1)));
          if (previous < 1.1) this.hold = 0.7;
        }
        break;
      }
    }
    const distance = dist(c, goal);
    if (opts.arrive) {
      const gap = max(0, distance - opts.arrive);
      target = min(target, Math.sqrt(21 * gap), gap * 2.25);
    }
    if (opts.pressure && distance < 12) target = min(target, 7.8 + distance * 1.15);
    let steer = clamp(error * (1.94 - 0.66 * smooth(6.5, 17, previous)), -1, 1);
    const horizon = clamp(4 + previous * 0.54, 6, 22);
    let company = 0;
    for (const b of autos) {
      if (c === b || b === opts.targetCar || distSq(c, b) > sq(horizon + 3)) continue;
      if (b.role !== "police") company++;
      const dx = b.x - c.x, dz = b.z - c.z;
      const along2 = dx * sin(c.h) - dz * cos(c.h);
      const across = dx * cos(c.h) + dz * sin(c.h);
      if (along2 < 1.8 || along2 > horizon || abs(across) > 2.77) continue;
      if (b.role === "police" && c.role === "police" && abs(across) < 1.92) {
        target = min(target, max(0, b.speed + along2 - 7));
      }
      const avoidance = across < -0.02 ? 1 : -1;
      steer += avoidance * smooth(horizon, 1.3, along2) * smooth(2.76, 0.02, abs(across)) * 1.44;
      if (abs(across) < 1.87 && along2 < 9) target = min(target, max(4.8, along2 + abs(b.speed)));
    }
    if (company > 3 && !opts.urgent) target = min(target, 10.6);
    else if (company > 3) target = min(target, 14.8);
    this.check += dt2;
    if (this.check > 0.48) {
      const progress = dist(c, this.moved);
      if (progress < 0.72 && distance > 7 && this.hold <= 0) {
        this.stalled += this.check;
        this.jam += this.check;
      } else {
        this.stalled = max(0, this.stalled - this.check);
        this.jam = this.hold > 0 ? 0 : this.jam;
      }
      this.moved = { x: c.x, z: c.z };
      this.check = 0;
      if (this.jam > 0.84 && !this.reverse) {
        this.reverse = 0.95;
        this.reverseSign = sign(error) || 1;
        this.jam = 0;
        this.replan = 0;
      }
    }
    if (this.reverse > 0) {
      this.reverse = max(0, this.reverse - dt2);
      target = -5.9;
      steer = -this.reverseSign;
    }
    c.steer = damp(c.steer, clamp(steer, -1, 1), 7.6, dt2);
    c.helm = approach(c.helm, -c.steer * rackTravel(c.model) * 0.44, 7.4 * dt2);
    c.throttle = damp(c.throttle, target > c.speed ? 1 : 0, 7, dt2);
    c.brake = target < c.speed - 2;
    const speed = approach(c.speed, target, (c.brake ? 19.2 : 10.65) * dt2);
    const yaw = c.steer * sign(speed) * smooth(0.13, 4.2, abs(speed)) * 2.12 / (1 + 119e-5 * sq(speed));
    c.yawRate = damp(c.yawRate, yaw, 10.6, dt2);
    c.h = angle(c.h + (c.yawRate + c.spin) * dt2);
    c.spin = damp(c.spin, 0, 4.64, dt2);
    const terrain = wheelGround(c, city2);
    c.roll = damp(c.roll, clamp(c.yawRate * speed * 44e-4, -0.106, 0.106) + clamp(terrain.roll, -0.34, 0.34), 9, dt2);
    c.pitch = damp(c.pitch, (c.brake ? 0.052 : -0.017 * c.throttle) + clamp(terrain.pitch, -0.3, 0.34), 9, dt2);
    c.slip = clamp((abs(c.yawRate * speed) - 16) * 0.062);
    setSpeed(c, speed, damp(c.sideSpeed, -c.yawRate * speed * 0.056, 8, dt2));
    c.x += c.vx * dt2;
    c.z += c.vz * dt2;
    c.y = damp(c.y, terrain.ride, 12, dt2);
    c.wheel += c.speed * dt2 / c.model.radius;
    resolveWorld(c, city2, opts.breakPost);
    settleWheels(c, 0.07, dt2);
    updateMotor(c, dt2);
    this.speedLimit = target;
  }
};

// src/sim/action/response.ts
function reinforcement(stars, units) {
  if (stars < 4) return;
  let tanks = 0, troops = 0;
  for (const u of units) {
    if (u.car.service === "tank") tanks++;
    if (u.car.service === "military") troops++;
  }
  if (stars === 5 && !tanks) return "tank";
  if (!troops) return "military";
  if (stars === 5 && tanks < 2) return "tank";
  if (troops < 2) return "military";
}
var tracked = {
  ...models.truck,
  name: "Sunport Tank",
  width: 2.64,
  length: 5.38,
  height: 2.39,
  wheelbase: 3.74,
  radius: 0.39,
  mass: 8.6,
  maxSpeed: 21
};
var serviceModel = (service) => service === "tank" ? tracked : service === "military" ? models.suv : models.patrol;
function policeVehicle(g2, pose, service) {
  if (!service) return g2.traffic.create(pose, "patrol", "police");
  const c = g2.traffic.create(pose, service === "tank" ? "truck" : "suv", "police", 5661254);
  c.service = service;
  if (service === "tank") c.model = tracked;
  return c;
}

// src/sim/action/trace.ts
function lerpPoint(a, b, t) {
  return { x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z: mix(a.z, b.z, t) };
}
function slab2(start, delta, low, high) {
  if (abs(delta) < 1e-8) return start < low || start > high ? [2, -1] : [0, 1];
  const a = (low - start) / delta, b = (high - start) / delta;
  return a < b ? [a, b] : [b, a];
}
function box(x, y, z, dx, dy, dz, w, d, bottom, top, round3 = false) {
  const [lo, hi] = slab2(y, dy, bottom, top);
  if (hi < 0 || lo > 1) return Infinity;
  let enter = max(0, lo), exit = min(1, hi);
  if (round3) {
    const a = dx * dx + dz * dz, b = x * dx + z * dz, c = x * x + z * z - w * w;
    if (a < 1e-10) return c <= 0 ? enter : Infinity;
    const det = b * b - a * c;
    if (det < 0) return Infinity;
    const root = Math.sqrt(det);
    enter = max(enter, (-b - root) / a);
    exit = min(exit, (-b + root) / a);
  } else {
    const [x0, x1] = slab2(x, dx, -w, w), [z0, z1] = slab2(z, dz, -d, d);
    enter = max(enter, x0, z0);
    exit = min(exit, x1, z1);
  }
  return enter <= exit ? enter : Infinity;
}
function carInterval(c, x, y, z, dx, dy, dz) {
  const r = (c.model.length + c.model.width) * 0.5;
  const cx = x - c.x, cz = z - c.z;
  if (abs(cx + dx * 0.5) > abs(dx) * 0.5 + r || abs(cz + dz * 0.5) > abs(dz) * 0.5 + r) return Infinity;
  const co = cos(c.h), sn = sin(c.h);
  return box(
    cx * co + cz * sn,
    y,
    cz * co - cx * sn,
    dx * co + dz * sn,
    dy,
    dz * co - dx * sn,
    c.model.width * 0.5,
    c.model.length * 0.5,
    c.y + 0.11,
    c.y + c.model.height
  );
}
function trace(g2, from, to, source) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const x = from.x, y = from.y, z = from.z;
  let t = 1, kind = "air", actor, car;
  const world = g2.city.grid.query(x + dx * 0.5, z + dz * 0.5, abs(dx) + 0.04, abs(dz) + 0.04);
  for (const s of world) {
    const f = box(x - s.x, y, z - s.z, dx, dy, dz, s.w * 0.5, s.d * 0.5, s.bottom ?? -4, s.top, s.round);
    if (f < t) {
      t = f;
      kind = "scenery";
    }
  }
  if (dy < 0) {
    const count = max(1, Math.ceil(Math.hypot(dx, dz) * 0.65));
    for (let k = 1; k <= count; k++) {
      let hi = k / count;
      if (hi > t + 1 / count) break;
      const p = lerpPoint(from, to, hi);
      if (p.y > g2.city.ground(p)) continue;
      let lo = (k - 1) / count;
      for (let j = 0; j < 9; j++) {
        const m = (hi + lo) * 0.5, q = lerpPoint(from, to, m);
        if (q.y > g2.city.ground(q)) lo = m;
        else hi = m;
      }
      if (hi < t) {
        t = hi;
        kind = "street";
      }
      break;
    }
  }
  const midX = x + dx * 0.5, midZ = z + dz * 0.5;
  for (const c of g2.autos) {
    if (c === source) continue;
    const f = carInterval(c, x, y, z, dx, dy, dz);
    if (f < t) {
      t = f;
      kind = "car";
      car = c;
    }
  }
  const person = (a, type) => {
    if (a === source || abs(a.x - midX) > abs(dx) * 0.5 + 1.4 || abs(a.z - midZ) > abs(dz) * 0.5 + 1.4) return;
    const fall = g2.falls.active.get(a);
    if (fall && (source !== g2.hero || fall.fatal)) return;
    if (fall && fall.mode !== "stumble" && fall.rise < 0.5) {
      let f2 = Infinity;
      for (const p of fall.nodes) {
        const r2 = p.radius + 0.028;
        f2 = min(f2, box(x - p.x, y, z - p.z, dx, dy, dz, r2, r2, p.y - r2, p.y + r2, true));
      }
      const [l, r] = fall.sides;
      const cx = (l.hip.x + r.hip.x + l.shoulder.x + r.shoulder.x) * 0.25;
      const cy = (l.hip.y + r.hip.y + l.shoulder.y + r.shoulder.y) * 0.25;
      const cz = (l.hip.z + r.hip.z + l.shoulder.z + r.shoulder.z) * 0.25;
      f2 = min(f2, box(x - cx, y, z - cz, dx, dy, dz, 0.245, 0.245, cy - 0.2, cy + 0.2, true));
      if (f2 < t) {
        t = f2;
        kind = type;
        actor = a;
        car = void 0;
      }
      return;
    }
    const radius2 = type === "officer" ? 0.34 : 0.296;
    const f = box(x - a.x, y, z - a.z, dx, dy, dz, radius2, radius2, a.y + 0.04, a.y + 1.79, true);
    if (f < t) {
      t = f;
      kind = type;
      actor = a;
      car = void 0;
    }
  };
  if (!g2.ride) person(g2.hero, "player");
  for (const u of g2.law.units) if (u.officer) person(u.officer, "officer");
  for (const w of g2.crowd.people) person(w, "pedestrian");
  return { point: lerpPoint(from, to, t), kind, actor, car };
}
function pulseStart(a) {
  return { ...translate(a, a.h, 0.49, 0.165), y: a.y + 1.37 };
}

// src/sim/action/dispatch.ts
function remember(g2) {
  const p = g2.p, c = g2.roadVehicle, speed = c ? hypot(c.vx, c.vz) : p.speed;
  const h = c && speed > 0.8 ? Math.atan2(c.vx, -c.vz) : p.h;
  return { x: p.x, z: p.z, h, speed, driving: !!c, length: c?.model.length ?? 0 };
}
function visible(g2, u) {
  const p = g2.p, a = u.officer ?? u.car;
  const eye = a.y + (u.officer ? 1.59 : 1.37);
  const height = p.y + (g2.ride ? g2.ride.model.height * 0.94 : 1.55);
  if (g2.city.trace(a, p, (height + eye) * 0.5, 0.07, true) < 0.999) return false;
  const dx = p.x - a.x, dz = p.z - a.z, low = min(eye, height);
  for (const v of g2.autos) {
    if (v === g2.ride || v === u.car && !u.officer || v.y + v.model.height < low) continue;
    if (carInterval(v, a.x, eye, a.z, dx, height - eye, dz) < 0.999) return false;
  }
  return true;
}
function clear(g2, from, to) {
  return !openWater(to) && g2.city.trace(from, to, 1.04, 1.02) > 0.997;
}
function scene(g2) {
  const p = g2.p;
  if (g2.room) return "inside";
  if (openWater(p)) return "water";
  if (g2.flight.active && g2.flight.y > 12 || p.y > 3.6 && !g2.driving) return "high";
  if (g2.city.roads.nearest(p).road.bridge) return "bridge";
  return g2.city.surface(p) === "asphalt" ? "street" : "offroad";
}
function access(g2, at) {
  const { road, t } = g2.city.roads.nearest(at);
  const reverse = abs(angle(at.h - road.h)) > 1.5708;
  return lanePose(road, reverse, clamp((reverse ? 1 - t : t) * road.len, 12, max(13, road.len - 12)));
}
var pace = (heat) => 11.2 + heat * 1.25;
var arrivalRadius = (heat) => 31 + heat * 6.5;
var freshWindow = (heat) => 5.4 + heat * 0.9;
function routeRemaining(points, at) {
  if (points.length < 2) return Infinity;
  let best = Infinity, index = 1, q = points[0];
  for (let i = 1; i < points.length; i++) {
    const hit = nearestOn(points[i - 1], points[i], at), d = distSq(at, hit);
    if (d < best) {
      best = d;
      index = i;
      q = hit;
    }
  }
  let metres = dist(at, q);
  for (let i = index; i < points.length; i++) metres += dist(points[i - 1], points[i]);
  return metres;
}
var available = (c) => c.kind === "patrol" && !c.service && (c.role === "traffic" || c.role === "parked");
var Cad = class {
  constructor(city2) {
    this.city = city2;
    this.stations = city2.precincts;
    this.roster = this.stations.map(() => []);
    this.raised = this.stations.map(() => 0);
  }
  city;
  incident = null;
  /** Seconds since anything real refreshed the report. */
  age = Infinity;
  /** Seconds before the filed report is paged out. A crime is not a response:
   * somebody calls it in, the desk takes it, and only then do cars roll. Units
   * hold in the yard until this clears, so the first siren is never instant. */
  hold = 0;
  /** Units each division has sent out on the current incident. The station
   * frontage empties by this much — the meeting breaks up as cars go. */
  raised;
  /** Nearest unit still travelling: sirens arrive before the cars do. */
  incoming = null;
  responding = 0;
  heat = 1;
  /** Whether the suspect is reachable by car at all. Cached for the frame
   * because `nearest` walks every street in the city. */
  kind = "street";
  calls = [];
  claimed = /* @__PURE__ */ new Set();
  roster;
  rng = new Random(90218);
  restock = 3;
  stations;
  home(p) {
    let best = 0;
    for (let i = 1; i < this.stations.length; i++)
      if (distSq(p, this.stations[i]) < distSq(p, this.stations[best])) best = i;
    return best;
  }
  /** The cruisers that shipped with the world carry no registry, so adopt them
   * once by nearest division rather than keeping a second list. */
  adopt(g2) {
    for (const c of g2.autos) {
      if (!available(c) || this.claimed.has(c)) continue;
      this.roster[this.home(c)].push(c);
    }
  }
  /** A bust empties the frontages. Refill them while the city is quiet so the
   * next call still has somebody to raise. Runs a few times a minute. */
  topUp(g2, dt2) {
    this.restock -= dt2;
    if (this.restock > 0) return;
    this.restock = 2.7;
    if (g2.law.active || g2.heat) return;
    if (!this.roster.some((r) => r.length)) {
      this.adopt(g2);
      return;
    }
    const alive = new Set(g2.autos);
    for (let i = 0; i < this.roster.length; i++) {
      this.roster[i] = this.roster[i].filter((c) => alive.has(c) && available(c));
      const missing = this.stations[i].cars - this.roster[i].length;
      if (missing > 0) this.roster[i] = this.roster[i].concat(g2.traffic.restage(i, missing));
    }
  }
  /** Raise or refresh the incident. A boat, a rooftop or a shop interior is
   * filed as the kerb outside it: cars answer addresses they can drive to. */
  report(g2, at, heat) {
    const stuck = this.kind === "water" || this.kind === "high" || this.kind === "inside";
    const spot = stuck ? access(g2, at) : null;
    this.incident = spot ? { ...at, x: spot.x, z: spot.z, h: spot.h } : at;
    this.age = 0;
    this.heat = heat;
  }
  /** `nearest` walks every street in the city, so the scene is settled once. */
  observe(g2) {
    this.kind = scene(g2);
  }
  /** Stars decide how many cars answer, never how close they start. */
  needed(heat) {
    return heat === 5 ? 6 : heat === 4 ? 5 : heat;
  }
  /** Open one call per tick so a four-star never prices six routes in a frame.
   * The queue may hold the whole deficit: a wave that cannot find a bay must not
   * stall every wave behind it. */
  task(g2, units, want, heat) {
    const report = this.incident;
    if (!report || this.hold > 0) return;
    const live = units.filter((u) => u.state !== "returning").length;
    const short = want - live;
    if (short < 1 || this.calls.length >= short) return;
    this.calls.push(this.plan(g2, report, heat, live + this.calls.length));
  }
  /** Beat car first, then the closest division, then the next one out. Which
   * unit answers matters more than how fast it is. */
  plan(g2, report, heat, wave) {
    const rng = this.rng;
    const beat = wave < this.beatCars(heat) ? this.streetUnit(g2, report) : null;
    if (beat) {
      this.claimed.add(beat.car);
      return {
        service: void 0,
        station: -1,
        car: beat.car,
        sign: this.callsign(this.home(beat.car), wave),
        release: 0.4 + rng.range(0, 0.6),
        report,
        metres: beat.metres,
        eta: beat.metres / pace(heat),
        tries: 0
      };
    }
    const service = reinforcement(heat, g2.law.units);
    const station = this.order(g2, report)[wave % 3];
    const metres = this.cost(g2, station, report), eta = metres / pace(heat);
    return {
      service,
      station,
      car: null,
      sign: this.callsign(station, wave),
      release: 2.1 + wave * max(1.5, 4.2 - heat * 0.44) + rng.range(0, 1.4),
      report,
      metres,
      eta,
      tries: 0
    };
  }
  /** How many of the opening waves go to cars already on the street. One or two,
   * never the whole response: divisions carry the call, a beat car just buys
   * time on the way there. */
  beatCars(heat) {
    return clamp(1 + Math.floor(heat / 3), 1, 2);
  }
  callsign(index, wave) {
    const p = this.stations[index];
    return `${p.number}-${alphabet[(p.number + wave) % alphabet.length]}`;
  }
  /** Only the credible responders get a route priced. Straight-line ranking is
   * wrong often enough across the channel to be worth checking. */
  order(g2, report) {
    const list = this.stations.map((p, i) => [i, distSq(p, report)]);
    list.sort((l, r) => l[1] - r[1]);
    const priced = list.slice(0, 3).map((e) => ({ i: e[0], metres: this.cost(g2, e[0], report) }));
    priced.sort((l, r) => l.metres - r.metres);
    return priced.map((e) => e.i);
  }
  cost(g2, station, report) {
    return pathLength(g2.city.roads.path(this.egress(g2, station, report), report));
  }
  /** The frontage lane that faces the incident, so a car pulls out of the bay
   * rather than into the kerb. */
  egress(g2, station, report) {
    const p = this.stations[station];
    return distSq(p.egress[0], report) < distSq(p.egress[1], report) ? p.egress[0] : p.egress[1];
  }
  /** Price the nearest few beat cars on the network, not as the crow flies. */
  streetUnit(g2, report) {
    const near2 = [];
    for (const c of g2.autos) {
      if (!available(c) || this.claimed.has(c) || distSq(c, report) > sq(660)) continue;
      near2.push(c);
      if (near2.length > 7) break;
    }
    let chosen;
    for (const car of near2) {
      const metres = pathLength(g2.city.roads.path(car, report));
      if (metres > 660) continue;
      if (!chosen || metres < chosen.metres) chosen = { car, metres };
    }
    return chosen;
  }
  /** Put queued calls on the air as their release time arrives. */
  release(g2, units, dt2) {
    for (let i = this.calls.length - 1; i >= 0; i--) {
      const call = this.calls[i];
      call.release -= dt2;
      if (call.release > 0) continue;
      const unit = this.field(g2, call);
      if (!unit) {
        call.release = 0.8;
        if (++call.tries > 4) this.calls.splice(i, 1);
        continue;
      }
      this.calls.splice(i, 1);
      units.push(unit);
    }
  }
  /** Bind a vehicle to the call. A beat car keeps its body and is lifted out of
   * the traffic stream; a division car is built on its own frontage. */
  field(g2, call) {
    let c = call.car;
    if (c) {
      if (!available(c)) {
        this.claimed.delete(c);
        return void 0;
      }
      g2.traffic.removeDriver(c);
      c.role = "police";
      setSpeed(c, clamp(c.speed, 4, 13));
    } else {
      const at = this.stage(g2, call);
      if (!at) return void 0;
      c = policeVehicle(g2, at, call.service);
      setSpeed(c, call.service ? 8.5 : 12.5);
    }
    this.claimed.add(c);
    if (call.station >= 0) this.raised[call.station]++;
    return {
      car: c,
      pilot: new Pilot(c),
      officer: null,
      out: 0,
      disabled: 0,
      seen: false,
      state: "assigned",
      home: call.station,
      sign: call.sign,
      known: { ...call.report },
      knownAge: call.eta,
      metres: call.metres,
      eta: call.eta,
      live: 0,
      sweep: 0,
      feed: 0,
      away: 0
    };
  }
  /** A legal kerb pose on the division frontage, walked along the street until
   * the bay is clear so no cruiser is built inside a parked car. A division car
   * always starts at its own station: distance the player has to wait is decided
   * by the route, never by moving the car closer. */
  stage(g2, call) {
    const p = this.stations[call.station];
    const toward = distSq(p.egress[0], call.report) < distSq(p.egress[1], call.report) ? 0 : 1;
    const length = serviceModel(call.service).length;
    const options = [p.egress[toward], p.egress[toward === 1 ? 0 : 1]];
    for (const reverse of [toward === 1, toward === 0]) {
      for (const shift2 of [0, p.span * 0.5, -p.span * 0.5, p.span, -p.span])
        options.push(lanePose(p.road, reverse, clamp(p.road.len * 0.5 + shift2, 12, max(13, p.road.len - 12))));
    }
    if (call.service !== "tank") for (const stall of p.stalls) options.push(stall);
    for (const pose of options) {
      if (openWater(pose) || !g2.city.isFree(pose, 1.35)) continue;
      if (!g2.traffic.clearForSpawn(pose, null)) continue;
      if (g2.autos.some((v) => distSq(v, pose) < sq(max(7, (v.model.length + length) * 0.5 + 0.2)))) continue;
      return pose;
    }
  }
  /** The response shrank. Cancel queued calls first, then stand the excess cars
   * down, furthest from the address first, through the states they came in on. */
  stand(g2, units, want) {
    while (this.calls.length > want - this.unitsLive(units)) this.calls.pop();
    const live = units.filter((u) => u.state !== "returning");
    const spare = live.length - want;
    if (spare < 1) return;
    live.sort((l, r) => r.eta - l.eta);
    for (let i = 0; i < spare; i++) this.send(live[i], g2);
    g2.cue("standdown");
  }
  unitsLive(units) {
    return units.filter((u) => u.state !== "returning").length;
  }
  /** Stand a single unit down. An officer still afoot rejoins before the car
   * moves, which the foot planner handles through the same state. */
  send(u, g2) {
    if (u.state === "returning") return;
    u.state = "returning";
    u.live = 0;
    u.away = 0;
    u.seen = false;
  }
  /** Where a standing-down car is going. Both figures are cheap lookups. */
  stall(u) {
    const p = this.stations[max(0, u.home)];
    return distSq(p.egress[0], u.car) < distSq(p.egress[1], u.car) ? p.egress[0] : p.egress[1];
  }
  forget(c) {
    this.claimed.delete(c);
  }
  clear() {
    this.calls.length = 0;
    this.claimed.clear();
    this.incident = null;
    this.age = Infinity;
    this.hold = 0;
    this.raised.fill(0);
    this.incoming = null;
    this.responding = 0;
  }
  /** Once per frame over units only. Reads cached figures, never the graph. */
  tick(g2, units, dt2) {
    if (this.hold > 0) {
      this.hold = max(0, this.hold - dt2);
      if (!this.hold) {
        g2.cue("dispatch");
        g2.say("Dispatch to all units", "Cars respond to the reported sighting", 2.3);
      }
    }
    this.responding = 0;
    let nearest = null;
    for (const u of units) {
      if (u.state === "returning") continue;
      this.responding++;
      if (u.state === "engaged") continue;
      const d = dist(u.car, g2.p), seconds = max(0, u.eta);
      if (!nearest || d < nearest.distance)
        nearest = { sign: u.sign, distance: d, bearing: angle(bearing(g2.p, u.car) - g2.p.h), seconds };
    }
    this.incoming = nearest;
    if (this.incident) this.age += dt2;
  }
};
function perceive(g2, u, heat) {
  const a = u.officer ?? u.car;
  const d = g2.flight.active ? hypot(a.x - g2.p.x, a.y - g2.p.y, a.z - g2.p.z) : dist(a, g2.p);
  if (d < (g2.law.searching ? 40 : 59) + heat * 5.5 && visible(g2, u)) return true;
  const ride = g2.roadVehicle;
  const voice = ride ? 15 + min(15, hypot(ride.vx, ride.vz) * 0.85) : 9.5;
  return d < voice && g2.city.trace(a, g2.p, min(a.y, g2.p.y) + 1.3, 0.07, true) > 0.997;
}
function advance(g2, u, index, dt2) {
  const heat = g2.heat;
  u.live += dt2;
  if (u.state !== "engaged") u.knownAge += dt2;
  u.feed -= dt2;
  measure(g2, u);
  if (u.seen) {
    u.known = remember(g2);
    u.knownAge = 0;
  }
  switch (u.state) {
    // The call is acknowledged and the car is pulling out of the bay. It only
    // counts as travelling once it is physically rolling on its route.
    case "assigned":
      approach2(g2, u, dt2, 7.4 + heat * 1.2);
      if (u.seen) return engage(g2, u, index, dt2);
      if (abs(u.car.speed) > 4.4 || u.live > 2.4) go(u, "enroute");
      return false;
    case "enroute":
      approach2(g2, u, dt2, 13.6 + heat * 2.3);
      if (u.seen) return engage(g2, u, index, dt2);
      if (u.metres < 28 || dist(u.car, u.known) < arrivalRadius(heat) || u.live > max(45, u.eta * 2.2)) go(u, "searching");
      return false;
    case "searching":
      if (u.seen || relay(g2, u)) return engage(g2, u, index, dt2);
      if (u.knownAge < freshWindow(heat)) {
        approach2(g2, u, dt2, 12.4 + heat * 1.9);
        return false;
      }
      return hunt(g2, u, dt2);
    case "engaged":
      if (u.seen || relay(g2, u)) return drivePatrol(g2, u, index, dt2);
      go(u, "searching");
      return hunt(g2, u, dt2);
    case "returning":
      u.away += dt2;
      home(g2, u, dt2);
      return false;
  }
}
function go(u, state) {
  u.state = state;
  u.live = 0;
  if (state === "searching") u.sweep++;
  if (state === "engaged") u.knownAge = 0;
}
function measure(g2, u) {
  const path = u.pilot.path;
  u.metres = path.length > 1 ? routeRemaining(path, u.car) : dist(u.car, u.known);
  u.eta = u.metres / pace(g2.heat);
}
function approach2(g2, u, dt2, top) {
  const c = u.car;
  u.pilot.drive(g2.city, g2.autos, u.known, min(c.model.maxSpeed, top), dt2, {
    breakPost: g2.breakPost,
    direct: false,
    arrive: 0,
    pressure: false,
    targetCar: null,
    clock: g2.time
  });
}
function relay(g2, u) {
  const air = g2.law.helicopter, cad = g2.law.cad;
  if (!air || !air.onStation || !cad.incident || u.feed > 0) return false;
  u.feed = 2.6 + u.car.id % 5 * 0.34;
  if (u.state === "enroute") return false;
  u.known = { ...cad.incident };
  u.knownAge = cad.age;
  return cad.age < 1.4;
}
function engage(g2, u, index, dt2) {
  go(u, "engaged");
  if (!u.seen) g2.law.contact(g2, u);
  return drivePatrol(g2, u, index, dt2);
}
function hunt(g2, u, dt2) {
  const c = u.car;
  if (!u.sweepTo || distSq(c, u.sweepTo) < sq(13) || u.live > 5.4) {
    u.live = 0;
    u.sweep++;
    u.sweepTo = sweepPoint(g2, u);
  }
  const target = u.sweepTo;
  const direct = distSq(c, target) < sq(44) && clear(g2, c, target);
  u.pilot.drive(g2.city, g2.autos, target, min(c.model.maxSpeed, 10.8 + g2.heat * 1.5), dt2, {
    breakPost: g2.breakPost,
    direct,
    arrive: 2.8,
    pressure: false,
    targetCar: null,
    clock: g2.time
  });
  return c.service !== "tank" && dist(c, u.known) < (g2.heat >= 2 ? 19 : 14.5) && abs(c.speed) < 3.8 && u.disabled <= 0;
}
function sweepPoint(g2, u) {
  const near2 = g2.city.roads.nearest(u.known), road = near2.road;
  const ring = [road];
  for (const j of [road.a, road.b])
    for (const r2 of j.roads) if (!ring.includes(r2) && !r2.bridge) ring.push(r2);
  const r = ring[(u.sweep + u.car.id) % ring.length];
  const step2 = (u.sweep + u.car.id) * 0.382 % 1;
  const at = clamp(r.len * (u.sweep % 2 ? 0.16 + step2 * 0.68 : 0.9 - step2 * 0.68), 12, max(13, r.len - 12));
  return lanePose(r, (u.sweep >> 1) % 2 === 0, at);
}
function home(g2, u, dt2) {
  const at = g2.law.cad.stall(u);
  u.known.x = at.x;
  u.known.z = at.z;
  u.known.h = at.h;
  u.known.driving = false;
  u.known.speed = 0;
  u.metres = dist(u.car, at);
  u.pilot.drive(g2.city, g2.autos, at, min(u.car.model.maxSpeed, 11.6), dt2, {
    breakPost: g2.breakPost,
    direct: false,
    arrive: 2.4,
    pressure: false,
    targetCar: null,
    clock: g2.time
  });
}
function canRetire(g2, u) {
  if (u.away < 2.4 || u.officer) return false;
  const d = dist(u.car, g2.p);
  if (d < 96 || u.seen) return false;
  if (u.metres > 44) return false;
  if (d < 170 && g2.city.trace(u.car, g2.p, u.car.y + 1.55, 0.07, true) < 1) return false;
  return true;
}
function drivePatrol(g2, u, index, dt2) {
  const c = u.car;
  const last = u.known, unseen = u.knownAge;
  const range = dist(c, last);
  const { driving, speed, h } = last;
  const spread = index ? min(3.25, 1.55 + 0.52 * index) * (index % 2 ? 1 : -1) : 0;
  const moving = speed > 5;
  let goal = last;
  if (!u.seen) {
    const push = min(7, speed * 0.44) * clamp(1 - unseen / 1.5);
    const probe = translate(last, h, push, range < 19 ? spread : 0);
    if (clear(g2, last, probe)) goal = probe;
  } else if (moving && range < 70) {
    const lead = driving ? clamp((speed - 4) * (0.32 + min(2, index) * 0.19), 0, 13) : min(4.5, speed * 0.48);
    const probe = translate(last, h, lead, spread);
    if (clear(g2, last, probe) && g2.city.isFree(probe, 1.09)) goal = probe;
  } else if (index && range < 32) {
    const probe = translate(last, h, 0, spread);
    if (clear(g2, last, probe) && g2.city.isFree(probe, 1.1)) goal = probe;
  }
  const direct = distSq(c, goal) < 58 ** 2 && clear(g2, c, goal);
  const close = driving ? (c.model.length + last.length) * 0.5 + 0.55 : g2.heat >= 2 ? 8.4 : 4.2;
  const spacing = close + min(index, 3) * (driving ? 3.5 : 1.8);
  if (c.service === "tank" && !driving && u.seen && range < spacing + 1.1 && abs(c.speed) < 0.88) {
    setSpeed(c, 0);
    c.throttle = 0;
    c.brake = true;
    c.pitch = c.roll = 0;
    return false;
  }
  const carry = u.seen ? speed : speed * clamp(1 - unseen / 1.8);
  const top = u.disabled ? 0 : clamp(carry + 5.8 + range * 0.17 + g2.heat * 1.43, 14.2, min(c.model.maxSpeed, 20.7 + g2.heat * 5.07));
  u.pilot.drive(g2.city, g2.autos, goal, top, dt2, {
    breakPost: g2.breakPost,
    direct,
    arrive: !u.seen ? 2.45 : !driving || carry < 7 ? spacing : 0,
    pressure: driving && u.seen,
    targetCar: u.seen ? g2.ride : null,
    urgent: true,
    clock: g2.time
  });
  return c.service !== "tank" && !driving && range < (g2.heat >= 2 ? 19 : 14.5) && abs(c.speed) < 3.8 && u.disabled <= 0;
}

// src/sim/action/air-support.ts
var AirSupport = class {
  x;
  z;
  y;
  h;
  bank = 0;
  pitch = 0;
  age = 0;
  light = { x: 0, y: 0, z: 0 };
  blocked = false;
  /** The ship has to reach the scene before it can describe it. Until this is
   * set the crew is climbing out of their own pad and cannot share a fix. */
  onStation = false;
  course;
  pad;
  constructor(city2, report, pad2) {
    this.pad = pad2;
    this.course = bearing(pad2, report);
    this.x = pad2.x;
    this.z = pad2.z;
    this.h = pad2.h;
    this.y = pad2.y + 1.1;
    this.update(city2, report, 0, 0);
  }
  altitude(city2) {
    let top = 13.2 + sin(this.age * 1.37) * 0.48;
    for (const s of city2.grid.query(this.x, this.z, 144, 144)) {
      if (s.top < 8) continue;
      const dx = max(0, abs(this.x - s.x) - s.w * 0.5), dz = max(0, abs(this.z - s.z) - s.d * 0.5);
      const gap = max(0, hypot(dx, dz) - 6);
      top = max(top, s.top + (s.type === "wall" ? 6 : 2.4) - gap * 1.22);
    }
    return top;
  }
  /** Run-in from the pad. Nothing about the suspect is used here beyond the
   * address dispatch already holds, so a distant player gains no early fix. */
  runIn(city2, report, dt2) {
    const d = dist(this, report);
    const goal = translate(this, this.course, max(24, min(d - padRadius * 2, 240)));
    const advance2 = min(1 - Math.exp(-dt2 * 0.92), dt2 * 27 / max(0.01, d));
    this.x = mix(this.x, goal.x, advance2);
    this.z = mix(this.z, goal.z, advance2);
    this.y = damp(this.y, max(this.altitude(city2) + 0.4, 22 + min(20, d * 0.06)), 0.62, dt2);
    this.h = dampAngle(this.h, bearing(this, report), 1.7, dt2);
    this.bank = damp(this.bank, clamp(angle(bearing(this, report) - this.h) * 0.5, -0.2, 0.2), 3, dt2);
    this.pitch = damp(this.pitch, 0.16 * smooth(60, 10, d), 3, dt2);
    this.light.x = this.x;
    this.light.z = this.z;
    this.light.y = city2.ground(this) + 0.055;
    this.blocked = false;
    if (d < 150 && this.y > 19) this.onStation = true;
  }
  update(city2, report, unseen, dt2) {
    this.age += dt2;
    if (!this.onStation) return this.runIn(city2, report, dt2);
    const t = this.age, search2 = smooth(0.8, 3.6, unseen);
    const travelling = report.driving && report.speed > 5 && unseen < 1.5;
    this.course = travelling ? dampAngle(this.course, report.h, 1.45, dt2) : this.course + smooth(2, 6, t) * dt2 * 0.29;
    const goal = translate(report, this.course, 40 + 4 * sin(t * 0.61), -5 + sin(t * 0.92) * 4.5);
    const d = dist(this, goal);
    const advance2 = min(1 - Math.exp(-dt2 * 1.46), dt2 * 43 / max(0.01, d));
    this.x = mix(this.x, goal.x, advance2);
    this.z = mix(this.z, goal.z, advance2);
    const floor2 = this.altitude(city2);
    this.y = max(floor2, damp(this.y, floor2 + 0.45, 1.3, dt2));
    const heading = bearing(this, report) + 0.52 * sin(t * 0.51);
    this.bank = damp(this.bank, clamp(angle(heading - this.h) * 0.46, -0.24, 0.24), 3, dt2);
    this.pitch = damp(this.pitch, -0.13 * smooth(2, 27, d), 3, dt2);
    this.h = dampAngle(this.h, heading, 2.35, dt2);
    const radius2 = 0.65 + search2 * 10;
    this.light.x = report.x + sin(t * 1.9) * radius2;
    this.light.z = report.z + sin(t * 2.75) * radius2 * 0.74;
    this.light.y = city2.ground(this.light) + 0.055;
    this.clipLight(city2);
  }
  clipLight(city2) {
    const b = this.light, x = this.x, z = this.z, y = this.y - 1;
    let end = 1;
    for (const s of city2.grid.query((b.x + x) * 0.5, (b.z + z) * 0.5, abs(b.x - x), abs(b.z - z))) {
      if (s.type !== "wall" || s.top <= b.y) continue;
      const t = max(traceBox(this, b, s), clamp((y - s.top) / (y - b.y)));
      if (t >= end) continue;
      const dx = abs(mix(x, b.x, t) - s.x), dz = abs(mix(z, b.z, t) - s.z);
      if (dx <= s.w * 0.5 + 1e-3 && dz <= s.d * 0.5 + 1e-3) end = t;
    }
    this.blocked = end < 1;
    b.x = mix(x, b.x, end);
    b.y = mix(y, b.y, end);
    b.z = mix(z, b.z, end);
  }
};

// src/sim/access.ts
function accessLayout(kind) {
  const { width } = models[kind], w = width * 0.5;
  if (kind === "compact") return { w, front: -0.892, back: 0.277, seatZ: -0.083, seatY: 0.468, hingeX: w - 0.037, seatX: 0.387, standZ: 0.465, sill: 0.303 };
  if (kind === "lander") return { w, front: -0.812, back: 0.341, seatZ: 0.019, seatY: 0.808, hingeX: w - 0.037, seatX: 0.423, standZ: 0.548, sill: 0.539 };
  if (kind === "hardtop") return { w, front: -0.804, back: 0.817, seatZ: 0.126, seatY: 0.447, hingeX: w - 0.037, seatX: 0.431, standZ: 0.995, sill: 0.309 };
  if (kind === "crossover") return { w, front: -0.963, back: 0.311, seatZ: -0.106, seatY: 0.631, hingeX: w - 0.037, seatX: 0.435, standZ: 0.513, sill: 0.43 };
  if (kind === "limo") return { w, front: -2.142, back: -0.868, seatZ: -1.326, seatY: 0.514, hingeX: w - 0.037, seatX: 0.432, standZ: -0.68, sill: 0.313 };
  if (kind === "hatch") return { w, front: -0.796, back: 0.48, seatZ: 0.018, seatY: 0.445, hingeX: w - 0.037, seatX: 0.37, standZ: 0.648, sill: 0.293 };
  if (kind === "muscle") return { w, front: -0.792, back: 0.829, seatZ: 0.172, seatY: 0.412, hingeX: w - 0.037, seatX: 0.423, standZ: 0.978, sill: 0.294 };
  if (kind === "trail") return { w, front: -0.642, back: 0.489, seatZ: 0.161, seatY: 0.724, hingeX: w - 0.037, seatX: 0.405, standZ: 0.681, sill: 0.486 };
  const tall = kind === "truck" || kind === "suv", sport = kind === "coupe", open = kind === "cabrio";
  const front = kind === "truck" ? -1.05 : sport ? -0.865 : open ? -0.941 : -0.92;
  const back = open ? 0.663 : sport ? 0.659 : kind === "truck" ? 0.389 : 0.224;
  const seatZ = open ? 0.096 : kind === "truck" ? -0.012 : sport ? 0.025 : -0.112;
  const seatY = open ? 0.548 : sport ? 0.326 : tall ? 0.749 : 0.487;
  return { w, front, back, seatZ, seatY, hingeX: w - 0.037, seatX: width * 0.2145, standZ: back + 0.188, sill: tall ? 0.456 : 0.311 };
}
var local = (c, x, z) => translate(c, c.h, -z, x);
function clear2(g2, c, p, r) {
  if (openWater(p) || !g2.city.isFree(p, r) || abs(g2.city.ground(p) - c.y) > 0.83) return false;
  for (const other2 of g2.autos) if (other2 !== c && distSq(other2, p) < 18 && carHit(other2, p, r)) return false;
  return true;
}
function swing(g2, c, l, side) {
  let available2 = 0;
  for (let k = 1; k <= 8; k++) {
    const turn = 0.145 * k;
    for (const fraction of [0.47, 0.82, 1]) {
      const reach = (l.back - l.front) * fraction;
      const p = local(c, side * (l.hingeX + reach * sin(turn)), l.front + reach * cos(turn));
      if (!clear2(g2, c, p, 0.102)) return available2;
    }
    available2 = turn;
  }
  return available2;
}
function approachPath(g2, c, l, side, outside, from = g2.hero) {
  const start = { x: from.x, z: from.z };
  const direct = [start, outside];
  const free = (points) => {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], count = Math.ceil(dist(a, b) / 0.226);
      for (let k = 1; k <= count; k++) {
        const p = along(a, b, k / count);
        if (carHit(c, p, 0.309) || !clear2(g2, c, p, 0.309)) return false;
      }
    }
    return true;
  };
  if (free(direct)) return direct;
  const startSide = (start.x - c.x) * cos(c.h) + (start.z - c.z) * sin(c.h) < 0 ? -1 : 1;
  const z = (start.z - c.z) * cos(c.h) - (start.x - c.x) * sin(c.h);
  for (const end of [z < 0 ? -1 : 1, z < 0 ? 1 : -1]) {
    const corner = end * (c.model.length * 0.5 + 0.454);
    const endPoint = local(c, side * (l.w + 0.49), corner);
    const span = [start, endPoint, outside];
    if (free(span)) return span;
    if (startSide !== side) {
      span.splice(1, 0, local(c, -side * (l.w + 0.49), corner));
      if (free(span)) return span;
    }
  }
  return null;
}
function findSite(g2, c, enter, l) {
  let best = null;
  for (const side of [-1, 1]) {
    const angle2 = swing(g2, c, l, side);
    if (angle2 < 0.57) continue;
    for (const gap of [0.62, 0.455, 0.858]) {
      const outside = local(c, side * (l.w + gap), l.standZ);
      if (!clear2(g2, c, outside, 0.363)) continue;
      const route = enter ? approachPath(g2, c, l, side, outside) : [outside];
      if (!route) continue;
      const length = pathLength(route);
      if (length > 7.48) continue;
      const candidate = { side, angle: angle2, outside, route, length };
      if (!enter) return candidate;
      if (!best || length + 0.19 < best.length) best = candidate;
      break;
    }
  }
  return best;
}
var VehicleAccess = class _VehicleAccess {
  constructor(g2, car, entering, layout2, site) {
    this.car = car;
    this.entering = entering;
    this.layout = layout2;
    this.site = site;
    this.occupant = entering ? car.driver : null;
    this.extra = this.occupant === null ? 0 : this.side === 1 ? 1.061 : 0.87;
    if (this.extra) {
      car.driver = null;
      for (const distance of [0.97, 0.803, 0.58]) {
        if (clear2(g2, car, translate(site.outside, car.h, -distance), 0.365)) {
          this.setback = distance;
          break;
        }
      }
    }
    this.walk = entering ? site.length / 4.57 : 0;
    this.span = (entering ? 1.074 : 1.014) + (this.side === 1 ? 0.216 : 0);
    this.approaching = this.walk > 0.018;
    this.seat = this.pose = entering ? 0 : 1;
    this.slot = entering ? this.side : -1;
    setSpeed(car, 0);
    car.spin = car.yawRate = car.steer = car.throttle = 0;
    car.brake = true;
    car.role = "player";
    g2.ride = null;
    g2.nearby = null;
    g2.horn = false;
    g2.hero.grounded = true;
    g2.hero.swimming = false;
    g2.hero.vy = g2.hero.speed = 0;
    this.tick(g2, 0);
  }
  car;
  entering;
  layout;
  site;
  age = 0;
  seat = 0;
  open = 0;
  pose = 0;
  turn = 0;
  reach = 0;
  slot = 0;
  approaching = false;
  occupant;
  extra;
  released = false;
  setback = 0;
  latched = false;
  walk;
  span;
  get side() {
    return this.site.side;
  }
  get rotation() {
    return this.open * this.site.angle * this.side;
  }
  get duration() {
    return this.walk + this.span + this.extra;
  }
  get dismount() {
    return this.extra ? clamp((this.age - this.walk - this.span * 0.274) / this.extra) : 0;
  }
  get progress() {
    return clamp((this.age - this.walk - this.extra * this.dismount) / this.span);
  }
  get standing() {
    if (!this.extra) return this.site.outside;
    const shift2 = smooth(0.117, 0.273, this.pose) * (1 - smooth(0.281, 0.491, this.pose));
    return translate(this.site.outside, this.car.h, -this.setback * shift2);
  }
  // The occupant slides to the open side, plants their feet, then joins the crowd.
  get departing() {
    if (this.occupant === null || this.released) return;
    const c = this.car, l = this.layout, t = this.dismount;
    const slot = mix(-1, this.side, smooth(0, 0.395, t));
    const p = local(c, slot * l.seatX, l.seatZ);
    const weight = smooth(this.side === 1 ? 0.389 : 0.14, 0.901, t);
    const h = c.h + this.side * 1.43 * smooth(0.092, 0.81, t);
    return { ...along(p, this.site.outside, weight), h, weight, seed: this.occupant };
  }
  release(g2) {
    if (this.released || this.occupant === null) return;
    this.released = true;
    g2.crowd.disembark(this.occupant, this.site.outside, this.car.h + this.side * 1.43, g2.autos);
  }
  static begin(g2, c, entering) {
    const layout2 = accessLayout(c.kind);
    const site = findSite(g2, c, entering, layout2);
    if (!site) return null;
    return new _VehicleAccess(g2, c, entering, layout2, site);
  }
  tick(g2, dt2) {
    const c = this.car, h = g2.hero, l = this.layout;
    this.age += dt2;
    setSpeed(c, 0);
    c.yawRate = 0;
    c.roll *= 0.886;
    c.pitch *= 0.869;
    c.bounce *= 0.852;
    c.y = mix(c.y, g2.city.ground(c), clamp(dt2 * 9));
    if (this.age < this.walk) {
      const s = this.site.length * (this.age / this.walk);
      const p = pathPoint(this.site.route, s);
      const a = pathPoint(this.site.route, min(this.site.length, s + 0.3));
      h.h = dampAngle(h.h, bearing(p, a), 19, dt2);
      h.x = p.x;
      h.z = p.z;
      h.y = g2.city.ground(p);
      h.speed = 4.57;
      return false;
    }
    if (!this.latched) {
      g2.cue("latch");
      this.latched = true;
    }
    this.approaching = false;
    const t = this.pose = this.entering ? this.progress : 1 - this.progress;
    this.open = smooth(0.053, 0.288, t) * (1 - smooth(0.747, 0.998, t));
    const seat = this.seat = smooth(0.285, 0.738, t);
    this.turn = Math.sin(PI * smooth(0.123, 0.772, t));
    this.reach = smooth(0, 0.119, t) * (1 - smooth(0.379, 0.584, t)) + 0.84 * smooth(0.671, 0.825, t) * (1 - smooth(0.897, 1, t));
    this.slot = mix(this.side, -1, smooth(0.651, 0.947, t));
    if (this.dismount >= 1) this.release(g2);
    const outside = this.standing;
    const at = local(c, this.slot * l.seatX, l.seatZ);
    h.x = mix(outside.x, at.x, seat);
    h.z = mix(outside.z, at.z, seat);
    h.y = mix(g2.city.ground(outside), c.y, seat);
    h.speed = 0;
    const facing = c.h + this.side * 1.41 * this.turn;
    if (this.entering && t < 0.218) h.h = dampAngle(h.h, facing, 22, dt2);
    else h.h = facing;
    return this.age >= this.duration;
  }
  finish(g2) {
    this.release(g2);
    const c = this.car;
    c.brake = false;
    if (this.entering) {
      c.role = "player";
      g2.ride = g2.lastRide = c;
      g2.nearby = null;
      g2.cue("enter");
    } else {
      c.role = "parked";
      const p = this.site.outside;
      Object.assign(g2.hero, p, { y: g2.city.ground(p), h: c.h, vy: 0, speed: 0, grounded: true });
      g2.nearby = c;
      g2.cue("exit");
    }
    g2.interaction = 0.117;
    g2.navigationUpdate = 0;
  }
};

// src/world/paths.ts
function footpath(city2, start, end, step2 = 0.5, pad2 = 7, r = 0.37, clearance) {
  if (distSq(start, end) > sq(102)) return [];
  const valid = (p) => city2.isFree(p, r) && !openWater(p) && (!clearance || clearance(p));
  function clear4(a, b) {
    if (clearance) {
      const count = ceil(dist(a, b) / 0.26);
      for (let i = 1; i <= count; i++) {
        if (!clearance({ x: a.x + (b.x - a.x) * i / count, z: a.z + (b.z - a.z) * i / count })) return false;
      }
    }
    return city2.trace(a, b, 0.37, r) >= 0.99999 && !openWater({ x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5 });
  }
  if (clear4(start, end)) return [{ x: start.x, z: start.z }, end];
  const x0 = min(start.x, end.x) - pad2, z0 = min(start.z, end.z) - pad2;
  const w = ceil((abs(end.x - start.x) + 2 * pad2) / step2) + 1;
  const h = ceil((abs(end.z - start.z) + 2 * pad2) / step2) + 1;
  const cells = new Array(w * h);
  function find(x, y) {
    if (x < 0 || y < 0 || x >= w || y >= h) return null;
    const index = x + y * w;
    if (cells[index] !== void 0) return cells[index];
    const point2 = { x: x0 + step2 * x, z: z0 + step2 * y };
    return cells[index] = valid(point2) ? { ...point2, index, score: Infinity, value: Infinity, parent: null, closed: false } : null;
  }
  function nearest(p) {
    const x = round((p.x - x0) / step2), z = round((p.z - z0) / step2);
    let candidate = null, score = Infinity;
    for (let k = 0; k <= 4 && !candidate; k++) for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) {
      const cell = find(x + i, z + j);
      if (!cell) continue;
      const d = distSq(p, cell);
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
      if (distSq(end, e) > 1e-5 && clear4(end, e)) path.unshift({ x: end.x, z: end.z });
      if (distSq(start, s) > 1e-5) path.push({ x: start.x, z: start.z });
      const out = [path.pop()];
      while (path.length) {
        let k = 0;
        while (k < path.length - 1 && !clear4(out[out.length - 1], path[k])) k++;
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
      const cost = a.score + step2 * (i && j ? 1.41421 : 1);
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

// src/sim/action/officers.ts
function openView(g2, a, at = a) {
  const h = g2.hero;
  const hand = pulseStart({ ...a, ...at, h: bearing(at, h) });
  return trace(g2, { x: at.x, y: at.y + 1.39, z: at.z }, hand, a).kind === "air" && trace(g2, hand, { x: h.x, y: h.y + 1.18, z: h.z }, a).actor === h;
}
function walkable(g2, p) {
  return !openWater(p) && g2.city.isFree(p, 0.42) && !g2.autos.some((v) => carHit(v, p, 0.42));
}
function door2(g2, u, a) {
  const c = u.car;
  const sides = [-1, 1].map((side) => translate(c, c.h, 0.33, side * 1.54));
  sides.sort((l, r) => distSq(l, a) - distSq(r, a));
  return sides.find((p) => walkable(g2, p)) ?? sides[0];
}
function search(g2, u, a, last) {
  if (!g2.law.searching || distSq(a, last) > 64 && !a.sweep) return last;
  if (!a.sweep || distSq(a, a.sweep) < 1 || distSq(a.sweep, last) > 110) {
    a.turn = (a.turn ?? 0) + 1;
    for (let i = 0; i < 5; i++) {
      const goal = translate(last, u.car.id * 2.39 + a.turn * 1.83 + i * 1.257, 5 + u.car.id % 4);
      if (walkable(g2, goal)) {
        a.sweep = goal;
        break;
      }
    }
  }
  return a.sweep ?? last;
}
function sideStep(g2, u, a, range) {
  const h = g2.hero, side = u.car.id % 2 ? 1 : -1;
  const radius2 = clamp(range, 4.15, 8.54);
  const start = bearing(h, a);
  for (const shift2 of [0.4, -0.4, 0.85, -0.85, 1.36, -1.36]) {
    const p = translate(h, start + side * shift2, radius2);
    if (walkable(g2, p) && openView(g2, a, { ...p, y: g2.city.ground(p) })) return p;
  }
  return h;
}
function plan(g2, u, a, last) {
  const range = dist(a, g2.p);
  let goal;
  if (u.state === "returning") {
    a.intent = "return";
    goal = door2(g2, u, a);
  } else if (g2.roadVehicle && u.seen && (range > 9 || abs(g2.roadVehicle.speed) > 3.2) || !u.seen && last.driving && (last.speed > 3.2 || a.intent === "return")) {
    a.intent = "return";
    goal = door2(g2, u, a);
  } else if (!u.seen) {
    a.intent = "search";
    goal = search(g2, u, a, last);
  } else {
    a.sweep = void 0;
    a.intent = "follow";
    goal = g2.p;
    if (!g2.driving && g2.heat >= 2 && range > 2.55 && range < 13) {
      if (openView(g2, a)) {
        if (range < 7.8 + u.car.id % 3) a.intent = "watch";
      } else {
        goal = sideStep(g2, u, a, range);
        if (goal !== g2.hero) a.intent = "move";
      }
    }
  }
  a.destination = { x: goal.x, z: goal.z };
  a.path.length = 0;
  a.replan = 0.29 + u.car.id % 5 * 0.043;
  if (a.intent === "watch" || distSq(a, goal) > 48 ** 2) return;
  const nearby = g2.autos.filter((c) => distSq(c, a) < (dist(a, goal) + 10) ** 2 && abs(c.speed) < 5);
  const free = (p) => !nearby.some((c) => carHit(c, p, 0.37));
  a.path = footpath(g2.city, a, goal, 0.49, 6, 0.368, free).slice(1);
  if (a.path.length > 1) a.replan += 0.24;
}
function separate(a, from, r) {
  const len = dist(from, a);
  if (len >= r) return;
  const h = len > 1e-4 ? bearing(from, a) : a.h + PI;
  a.x = from.x + sin(h) * r;
  a.z = from.z - cos(h) * r;
}
function followOnFoot(g2, u, last, dt2) {
  const a = u.officer;
  if (a.cuff !== void 0) return;
  a.replan -= dt2;
  const aim = g2.combat.warning?.officer === a;
  if (a.replan <= 0 || !a.destination || !u.seen && a.intent === "watch" || u.seen && a.intent === "search") plan(g2, u, a, last);
  const guard = g2.law.cuffPinned && distSq(a, g2.hero) < 25 && a.intent !== "return";
  const stop2 = aim || a.intent === "watch" || guard;
  const goal = guard ? g2.p : a.intent === "follow" && u.seen ? g2.p : a.destination;
  while (a.path.length && distSq(a, a.path[0]) < 0.31 ** 2) a.path.shift();
  const next = stop2 ? g2.p : a.path[0] ?? goal;
  const gap = dist(a, goal);
  const finish = a.intent === "follow" ? g2.driving ? 1.6 : 1.01 : 0.16;
  const speed = stop2 ? 0 : min(4.13 + g2.heat * 0.32, max(0, gap - finish) * 4.6);
  if (distSq(a, next) > 0.015) a.h = dampAngle(a.h, bearing(a, next), stop2 ? 16 : 13, dt2);
  a.speed = approach(a.speed, speed, dt2 * (stop2 ? 23 : 14));
  const x = a.x, z = a.z;
  a.x += sin(a.h) * a.speed * dt2;
  a.z -= cos(a.h) * a.speed * dt2;
  if (!g2.driving) separate(a, g2.p, 0.86);
  for (const other2 of g2.law.units) if (other2.officer && other2.officer !== a) separate(a, other2.officer, 0.74);
  for (const v of g2.autos) {
    const hit = carHit(v, a, 0.371);
    if (hit) {
      a.x += hit.nx * hit.depth;
      a.z += hit.nz * hit.depth;
    }
  }
  for (const s of g2.city.grid.query(a.x, a.z, 0.77, 0.77)) {
    if ((s.bottom ?? 0) > a.y + 1.75 || s.top <= a.y) continue;
    const hit = circleVsSolid(a, 0.36, s);
    if (hit) {
      a.x += hit.nx * hit.depth;
      a.z += hit.nz * hit.depth;
    }
  }
  if (openWater(a)) {
    a.x = x;
    a.z = z;
    a.speed = 0;
  }
  a.y = g2.city.ground(a);
  a.stride += Math.hypot(a.x - x, a.z - z) * 3.62;
  if (a.intent === "return" && distSq(a, u.car) < 2.52 ** 2 && gap < 0.55) {
    u.officer = null;
    u.out = 0;
  }
}

// src/sim/action/tank-fire.ts
function point(g2) {
  return { x: g2.p.x, y: g2.city.ground(g2.p) + 0.07, z: g2.p.z };
}
function barrelTip(c, pose) {
  return { ...translate(c, pose.heading, 1.21 + 2.13 * cos(pose.pitch)), y: c.y + 1.9 + 2.13 * sin(pose.pitch) };
}
var TankFire = class {
  poses = /* @__PURE__ */ new WeakMap();
  warning = null;
  next = 0;
  last;
  clear(g2) {
    this.warning = null;
    this.last = void 0;
    this.next = 0;
    const flights = g2.effects.flights;
    for (let i = flights.length - 1; i >= 0; i--) if (flights[i].type === "tank") flights.splice(i, 1);
  }
  clearView(g2, u) {
    const c = u.car, d = dist(c, g2.p);
    return u.seen && !u.disabled && c.ignition === void 0 && c.wreckedAt === void 0 && d > 6 && d < 51;
  }
  update(g2, dt2) {
    if (g2.heat !== 5 || g2.combat.defeated || g2.law.searching || g2.wheel.active || g2.flight.active && !g2.flight.landed || g2.surf.active || g2.hero.swimming && !g2.ride) {
      this.warning = null;
      return;
    }
    let selected, score = Infinity;
    for (const u of g2.law.units) {
      const c = u.car;
      if (c.service !== "tank") continue;
      let pose = this.poses.get(c);
      if (!pose) {
        pose = { heading: c.h, pitch: 0, flash: -10 };
        this.poses.set(c, pose);
      }
      const eligible = this.clearView(g2, u);
      const target = this.warning?.unit === u ? this.warning.point : eligible ? point(g2) : null;
      const h = target ? bearing(c, target) : c.h;
      const pitch = target ? Math.atan2(target.y - c.y - 1.9, max(1, dist(c, target) - 1.21)) : 0;
      pose.heading = dampAngle(pose.heading, h, 6.8, dt2);
      pose.pitch = dampAngle(pose.pitch, clamp(pitch, -0.34, 0.18), 7.2, dt2);
      if (!eligible || abs(angle(pose.heading - h)) > 0.26) continue;
      const cost = dist(c, g2.p) + (c === this.last ? 51 : 0);
      if (cost < score) {
        score = cost;
        selected = u;
      }
    }
    const lock = this.warning;
    if (lock) {
      const u = lock.unit, c = u.car;
      if (!g2.law.units.includes(u) || !this.clearView(g2, u) || dist(c, lock.point) < 5.2 || g2.city.trace(c, lock.point, 1.17, 0.06, true) < 0.999) {
        this.warning = null;
        this.next = g2.time + 0.81;
        return;
      }
      if (g2.time - lock.at < lock.span) return;
      this.warning = null;
      const pose = this.poses.get(c);
      pose.heading = bearing(c, lock.point);
      pose.pitch = Math.atan2(lock.point.y - c.y - 1.9, dist(c, lock.point) - 1.21);
      pose.flash = g2.time;
      g2.effects.launch(g2, "tank", barrelTip(c, pose), { point: lock.point, kind: "street" }, c);
      g2.cue("cannon");
      this.last = c;
      this.next = g2.time + 3.18;
      return;
    }
    if (!selected || g2.time < this.next || g2.law.age < 3.24 || g2.law.triggerGrace > 0.32 || g2.combat.warning || g2.access) return;
    this.warning = { unit: selected, point: point(g2), at: g2.time, span: 1.46 };
    g2.cue("incoming");
  }
};

// src/sim/pursuit.ts
var Pursuit = class {
  tanks = new TankFire();
  cad;
  units = [];
  helicopter = null;
  age = 0;
  arrest = 0;
  unseen = 0;
  duration = 0;
  evaded = 0;
  arrests = 0;
  triggerGrace = 0;
  cooldown = 0;
  sinceIncident = 0;
  closest = Infinity;
  active = false;
  /** How convinced the department is of the suspect's face, 0..1. It outlives
   * any single incident: a booked face never fully fades, and a known face
   * keeps every future call shorter to earn. */
  known = 0;
  /** The outfit last matched to that face. New clothes spoil the match, not
   * the memory, so the description on file goes stale under a fresh fit. */
  fit = "";
  /** Enough of a face on file for the prints to be going up. */
  get posted() {
    return this.known >= 0.5;
  }
  /** A weapon went off during this incident. Stays lit until the file closes. */
  armed = false;
  /** Seconds since a unit last had eyes on the suspect. Drives the street board. */
  witness = 0;
  /** Has any unit actually laid eyes on the suspect during this incident? The
   * board stays blank until somebody radios a sighting — a filed report alone
   * earns no stars on screen, because nobody has connected you to it yet. */
  spotted = false;
  /** A staged cuffing, not a teleport. One command, then whatever the suspect
   * does decides the order of the rest: a shot across, the Taser, the ground.
   * `0` when nobody is being arrested. */
  cuffPhase = 0;
  /** Frozen solid: the suspect is down and the wrists are being worked. */
  get cuffPinned() {
    return this.cuffPhase >= 2;
  }
  get cuffing() {
    return this.cuffPhase > 0;
  }
  cuffT = 0;
  cuffWarned = false;
  cuffHard = false;
  cuffSaid = false;
  /** The one cop holding the suspect down. Everyone else stands guard. */
  cuffOfficer = null;
  reports = 0;
  lastKnown = { ...START, speed: 0, driving: true, length: 4.88 };
  lastContact = -9;
  /** How many cars dispatch may keep on this incident right now. Star level sets
   * the ceiling; a cold trail shaves it one cruiser at a time. */
  budget = 0;
  cooling = 0;
  constructor(city2) {
    this.cad = new Cad(city2);
  }
  get searching() {
    return this.active && this.unseen >= 1.5;
  }
  /** The window before a trail counts as cold. A division car closing with
   * lights on is not a cold trail, and it cannot be: dispatch now prices real
   * routes from real stations, so without the inbound time a four-star filed
   * anywhere off the beaten path would close before the first cruiser arrived.
   * Capped, because hiding does have to work eventually. */
  get fade() {
    const inbound = this.cad.incoming ? min(30, this.cad.incoming.seconds) : 0;
    return clamp((this.unseen - 1.5) / max(1, this.duration + inbound) * (1 - this.known * 0.42));
  }
  // Reports are already batched by the source. Higher responses need a
  // sustained incident, even when a weapon fires many times per second.
  report(g2, severity) {
    if (this.cooldown > 0) return;
    if (severity === 3) this.armed = true;
    const grace = this.triggerGrace, ongoing = this.active;
    let levels = max(0, severity - g2.heat);
    if (!levels && g2.heat < 5 && (severity > 1 || g2.heat < 2)) {
      const threshold = [1, 1, 2, 3, 5][g2.heat];
      if (++this.reports >= threshold) levels = 1;
    }
    this.raise(g2, levels);
    if (ongoing) this.triggerGrace = grace;
  }
  raise(g2, value) {
    if (this.cooldown > 0) return;
    if (!this.active) {
      this.active = true;
      this.age = 0;
      this.unseen = 0;
      this.arrest = 0;
      this.budget = 0;
      this.cooling = 0;
      if (!this.fit) this.fit = g2.outfit.top + "|" + g2.outfit.shorts;
      this.cad.clear();
    }
    this.lastKnown = remember(g2);
    const was = g2.heat;
    g2.heat = clamp(g2.heat + value, 1, 5);
    g2.crimes++;
    this.known = clamp(this.known + 0.028 * value);
    this.duration = 4.2 + g2.heat * 1.51;
    this.sinceIncident = 0;
    this.unseen = 0;
    this.triggerGrace = max(this.triggerGrace, 2.55);
    this.cad.observe(g2);
    this.cad.report(g2, this.lastKnown, g2.heat);
    this.budget = max(this.budget, this.cad.needed(g2.heat));
    this.cooling = 0;
    if (was < g2.heat) {
      this.reports = 0;
      if (!was) {
        const earshot = g2.autos.some((c) => available(c) && distSq(c, g2.p) < sq(95));
        this.cad.hold = earshot ? 1.3 : 2.6 + (6 - g2.heat) * 0.95 + g2.time * 13 % 1 * 1.4;
        g2.cue("notice");
        g2.say("Somebody called it in", "Dispatch is taking the report", 2.4);
      } else g2.cue("heat");
      if (was) g2.say("Pursuit escalated", "More units on the street", 1.8);
    }
  }
  /** First visual on the suspect by any unit. Radio traffic is throttled so a
   * four-star trickling in does not chatter a line for every arriving car. */
  contact(g2, u) {
    if (g2.time - this.lastContact < 3.4) return;
    this.lastContact = g2.time;
    g2.cue("contact");
    if (!this.searching) g2.say(
      this.known >= 0.6 ? u.sign + " knows the face" : u.sign + " has visual",
      this.known >= 0.6 ? "The BOLO matches you on the street" : "Report updated from the street",
      1.6
    );
  }
  deploy(g2, u) {
    const c = u.car;
    for (const side of [-1, 1]) {
      const p = translate(c, c.h, 0.36, side * 1.53);
      if (openWater(p) || !g2.city.isFree(p, 0.38) || g2.autos.some((v) => carHit(v, p, 0.38))) continue;
      u.officer = { ...p, y: g2.city.ground(p), h: bearing(p, u.seen ? g2.p : u.known), stride: 0, speed: 0, path: [], replan: 0 };
      setSpeed(c, 0);
      c.brake = true;
      return;
    }
  }
  guide(g2, u, index, dt2) {
    const c = u.car, p = g2.p;
    const deploy = advance(g2, u, index, dt2);
    c.lastHit = max(0, c.lastHit - dt2);
    for (const b of g2.autos) {
      if (b === c || b === g2.ride || b === g2.access?.car) continue;
      const hit = contacts(c, b);
      if (!hit) continue;
      const impact = collide(c, b, hit);
      g2.traffic.afterContact(b, impact, hit.depth);
      if (impact > 6 && distSq(p, c) < sq(21) && c.lastHit === 0) {
        g2.cue("impact");
        c.lastHit = 0.37;
      }
    }
    if (deploy) {
      u.out += dt2;
      if (u.out > 0.36) this.deploy(g2, u);
    } else u.out = 0;
  }
  removeUnit(g2, u, leaveCar = false) {
    if (u.officer) g2.falls.cancel(u.officer);
    if (leaveCar && u.car.role === "police") u.car.role = "loose";
    if (u.car.role === "police") g2.traffic.remove(u.car);
    this.cad.forget(u.car);
    const k = this.units.indexOf(u);
    if (k >= 0) this.units.splice(k, 1);
  }
  /** A stood-down car goes back the way it came. A cruiser pulled off a beat
   * rejoins the traffic stream; a division reserve is deleted, but only once
   * `canRetire` says nobody can see the kerb it parked at. */
  release(g2, u) {
    const k = this.units.indexOf(u);
    if (k >= 0) this.units.splice(k, 1);
    if (u.officer) g2.falls.cancel(u.officer);
    if (u.home < 0 && u.car.role === "police") {
      u.car.role = "loose";
      g2.traffic.resume(u.car);
      this.cad.forget(u.car);
      return;
    }
    this.removeUnit(g2, u);
  }
  loseOfficer(g2, u) {
    if (!u.officer) return;
    g2.combat.standDown(u.officer);
    u.seen = false;
    u.officer = null;
    this.removeUnit(g2, u, true);
    g2.traffic.abandon(u.car);
    this.cad.forget(u.car);
  }
  clear(g2) {
    this.tanks.clear(g2);
    g2.combat.clear();
    for (const u of this.units.slice()) {
      if (u.home < 0 && !u.officer && u.car !== g2.ride) this.release(g2, u);
      else this.removeUnit(g2, u, u.car === g2.ride);
    }
    this.active = false;
    this.reports = 0;
    this.spotted = false;
    this.cuffPhase = 0;
    this.cuffT = 0;
    this.cuffWarned = false;
    this.cuffHard = false;
    this.cuffSaid = false;
    this.cuffOfficer = null;
    this.armed = false;
    this.witness = 0;
    this.helicopter = null;
    this.closest = Infinity;
    this.duration = this.unseen = this.arrest = this.triggerGrace = 0;
    this.budget = 0;
    this.cooling = 0;
    this.cad.clear();
    g2.heat = 0;
    this.cooldown = 2;
  }
  evade(g2) {
    const level = g2.heat;
    this.clear(g2);
    this.evaded++;
    const bonus = 35 * level;
    g2.funds += bonus;
    g2.cue("success");
    g2.say("In the clear", "Escape bonus  +$" + bonus, 3.52);
  }
  busted(g2, crash = false) {
    const scene2 = { x: g2.p.x, z: g2.p.z };
    this.known = clamp(max(this.known, 0.7) + 0.12);
    if (g2.surf.active) g2.surf.reset();
    g2.falls.cancel(g2.hero);
    g2.finishAccess();
    g2.traversal.reset();
    const fine = min(g2.funds, 40 + g2.heat * 25);
    const station = g2.city.precincts[0];
    this.clear(g2);
    this.arrests++;
    g2.funds -= fine;
    if (g2.ride && g2.ride !== g2.home) {
      g2.ride.role = "loose";
      setSpeed(g2.ride, 0);
    }
    g2.lastRide = g2.ride = g2.home;
    g2.home.role = "player";
    repair(g2.home);
    g2.hero.health = 100;
    const road = g2.city.roads.nearest(station).road;
    resetCar(g2.home, lanePose(road, true, 23));
    g2.home.throttle = 0;
    const exitRadius = 18;
    const blocksExit = (p) => distSq(p, g2.home) < sq(exitRadius);
    g2.traffic.afterArrest(g2.home, scene2, exitRadius);
    g2.bikes.clear(g2, blocksExit);
    if (g2.flight.active || g2.flight.y < 3 && blocksExit(g2.flight)) g2.flight.clear(g2);
    g2.effects.afterArrest(g2.home);
    g2.nearby = null;
    g2.shake = 0;
    g2.submerged = 0;
    g2.navigationUpdate = 0;
    g2.say(crash ? "Back from the clinic" : "Busted", fine ? "$" + fine + " paid  \xB7  Car recovered" : "Car recovered", 4.2);
    g2.cue("notice");
  }
  /** Nearest officer who can still throw somebody on the ground. */
  closer(g2) {
    let best = null, range = Infinity;
    for (const u of this.units) {
      const a = u.officer;
      if (!a || g2.falls.has(a)) continue;
      const d = distSq(a, g2.hero);
      if (d < range) {
        range = d;
        best = a;
      }
    }
    return best;
  }
  /** Let go of the suspect: the scene either fell apart or ended in custody. */
  releaseCuff() {
    if (this.cuffOfficer) this.cuffOfficer.cuff = void 0;
    this.cuffOfficer = null;
  }
  /** The meter filling is only the start of the scene. First comes the
   * command; escalation is the suspect's own decision. */
  beginCuff(g2) {
    this.cuffPhase = 1;
    this.cuffWarned = false;
    this.cuffHard = false;
    this.cuffSaid = false;
    this.releaseCuff();
    this.cuffT = g2.driving ? 2.6 : 2.2;
    g2.cue("warning");
    g2.say(g2.driving ? "Sunport PD \u2014 shut the engine off!" : "Sunport PD \u2014 get on the ground!", "Hands where I can see them", 2.8);
  }
  /** Resistance ends on the ground: the Taser for a runner, a tackle for
   * whoever charges a officer. Both finish in the same pair of cuffs. */
  takeDown(g2, a, violence) {
    this.cuffPhase = 2;
    this.cuffHard = violence;
    this.cuffT = violence ? 3.9 : 3.5;
    this.cuffOfficer = a;
    if (a) {
      a.grab = 0.55;
      g2.combat.crack(g2, a);
    }
    g2.say(violence ? "He is charging \u2014 take him down!" : "Taser! Taser!", "Suspect is resisting arrest", 2.6);
  }
  cuffTick(g2, dt2, locked) {
    this.cuffT -= dt2;
    const h = g2.hero;
    if (!locked && !this.closer(g2)) {
      this.releaseCuff();
      this.cuffPhase = 0;
      this.arrest = 0.7;
      return;
    }
    if (this.cuffPhase === 1) {
      const charging = !g2.driving && h.speed > 2.6 && this.closest < 3.4;
      const fired = g2.combat.kick > 0.92;
      const a3 = this.closer(g2);
      if ((charging || fired) && !this.cuffWarned) {
        this.cuffWarned = true;
        if (a3) g2.combat.crack(g2, a3);
        g2.say("Final warning!", "Get on the ground or we will use force", 2.4);
        this.cuffT = max(this.cuffT, 1.15);
        return;
      }
      if (charging || fired) {
        this.takeDown(g2, a3, true);
        return;
      }
      if (g2.driving) {
        const c = g2.ride;
        if (c) c.brake = true;
        if (c && !g2.access && abs(c.speed) < 1.9) {
          const door3 = VehicleAccess.begin(g2, c, false);
          if (door3) {
            g2.lastRide = c;
            g2.access = door3;
          }
        }
        return;
      }
      if (this.cuffT > 0) return;
      if (h.speed > 1.5) {
        this.takeDown(g2, a3, false);
        return;
      }
      g2.say("He is complying", "On your knees. Hands behind your back", 2.4);
      g2.falls.knock(g2, h, h.h, 2.4, 4.6, "brace");
      this.cuffPhase = 2;
      this.cuffSaid = true;
      this.cuffHard = false;
      this.cuffT = 2.9;
      this.cuffOfficer = a3;
      if (a3) a3.grab = 0.38;
      return;
    }
    if (g2.driving || g2.access) {
      const c = g2.ride;
      if (c) setSpeed(c, 0);
      if (c && !g2.access) {
        const door3 = VehicleAccess.begin(g2, c, false);
        if (door3) {
          g2.lastRide = c;
          g2.access = door3;
        }
      }
      if (this.cuffT <= 0.5 && g2.driving) {
        this.releaseCuff();
        this.cuffPhase = 1;
        this.cuffT = 1.4;
        return;
      }
      return;
    }
    if (!g2.falls.has(h)) {
      const a3 = this.closer(g2);
      g2.falls.knock(g2, h, a3 ? bearing(a3, h) : h.h, this.cuffHard ? 6.4 : 4.9, 5.4, "brace");
    }
    const b = g2.falls.active.get(h);
    let a = this.cuffOfficer;
    if (!a || !this.units.some((u) => u.officer === a) || g2.falls.has(a)) {
      a = this.closer(g2);
      this.cuffOfficer = a;
    }
    if (b && a) {
      a.cuff = this.cuffT;
      const drivingIn = (a.grab ?? 0) > 0;
      a.grab = max(0, (a.grab ?? 0) - dt2);
      if (drivingIn && a.grab <= 0) g2.cue("contact");
      const dx = b.head.x - h.x, dz = b.head.z - h.z, len = hypot(dx, dz) || 1;
      const fx = dx / len, fz = dz / len;
      const reach = a.grab > 0 ? 0.05 : -0.62;
      a.x += (h.x + fx * reach - a.x) * min(1, dt2 * (a.grab > 0 ? 12 : 7));
      a.z += (h.z + fz * reach - a.z) * min(1, dt2 * (a.grab > 0 ? 12 : 7));
      a.h = bearing(a, h);
      a.y = g2.city.ground(a);
      a.speed = 0;
      a.stride = a.grab > 0 ? a.stride : 0;
      if (!b.rise) {
        const k = min(1, dt2 * 2.7);
        const wob = this.cuffHard && this.cuffT > 2.4 ? sin(g2.time * 9.3) * 0.06 : 0;
        const hx = h.x - fx * (0.24 + wob), hz = h.z - fz * (0.24 + wob), hy = h.y + 0.085;
        for (const s of b.sides) {
          const p = s.hand;
          p.x += (hx - p.x) * k;
          p.y += (hy - p.y) * k;
          p.z += (hz - p.z) * k;
        }
      }
    } else this.releaseCuff();
    if (!this.cuffSaid && this.cuffT < 1.5) {
      this.cuffSaid = true;
      g2.say("Suspect in custody", "Hands cuffed behind the back", 2.2);
      g2.cue("latch");
    }
    if (this.cuffT <= 0) {
      this.cuffPhase = 0;
      this.releaseCuff();
      this.arrest = 0;
      this.busted(g2);
    }
  }
  update(g2, dt2) {
    this.cooldown = max(0, this.cooldown - dt2);
    if (!this.active) return;
    if (g2.combat.defeated) {
      this.tanks.clear(g2);
      return;
    }
    this.age += dt2;
    this.sinceIncident += dt2;
    this.triggerGrace = max(0, this.triggerGrace - dt2);
    this.witness = max(0, this.witness - dt2);
    this.closest = Infinity;
    let detected = false, locked = false;
    const p = g2.p, cad = this.cad;
    cad.observe(g2);
    cad.topUp(g2, dt2);
    for (let i = this.units.length - 1; i >= 0; i--) {
      const unit = this.units[i], c = unit.car;
      if (c === g2.ride || c.role !== "police") {
        this.removeUnit(g2, unit, true);
        continue;
      }
      const rolling = unit.state === "assigned" || unit.state === "enroute";
      const standing = unit.state === "returning";
      const off = dist(c, unit.known);
      if (openWater(c)) {
        this.removeUnit(g2, unit);
        continue;
      }
      if (rolling && (unit.live > 220 || unit.metres > 1500 || unit.pilot.stalled > 16 && off > 65)) {
        cad.send(unit, g2);
        continue;
      }
      if (standing ? unit.away > 240 || unit.pilot.stalled > 20 && unit.metres > 60 : !rolling && off > 460) {
        this.release(g2, unit);
        continue;
      }
      unit.disabled = max(0, unit.disabled - dt2);
      if (unit.officer && g2.falls.has(unit.officer)) {
        unit.seen = false;
        continue;
      }
      unit.seen = unit.disabled <= 0 && unit.state !== "returning" && perceive(g2, unit, g2.heat);
      if (unit.seen) detected = true;
      if (unit.officer) followOnFoot(g2, unit, unit.known, dt2);
      else this.guide(g2, unit, i, dt2);
      const hunter = unit.officer ?? c;
      const distance = g2.flight.active ? hypot(hunter.x - p.x, hunter.y - p.y, hunter.z - p.z) : dist(hunter, p);
      this.closest = min(this.closest, distance);
      if (this.triggerGrace <= 0 && unit.seen) {
        if (g2.flight.active && g2.flight.landed && distance < 5.4) locked = true;
        if (g2.roadVehicle && distance < 6.53 && hypot(g2.roadVehicle.vx, g2.roadVehicle.vz) < 2.34) locked = true;
        if (!g2.driving && unit.officer && distance < 1.64 && !g2.hero.swimming) locked = true;
      }
    }
    if (detected) {
      this.spotted = true;
      this.witness = 3.2;
      const fit = g2.outfit.top + "|" + g2.outfit.shorts;
      const matched = this.fit === fit;
      const before = this.known;
      this.known = clamp(this.known + dt2 * (0.05 + g2.heat * 0.017) * (matched ? 1 : 0.4));
      this.fit = fit;
      if (before < 0.5 && this.known >= 0.5) {
        g2.cue("notice");
        g2.say("Your face is out", "Wanted posters going up across the divisions", 3.1);
      }
      this.lastKnown = remember(g2);
      this.unseen = 0;
      cad.report(g2, this.lastKnown, g2.heat);
      this.budget = cad.needed(g2.heat);
      this.cooling = 0;
    } else if (this.triggerGrace <= 0 && !cad.hold) {
      this.unseen += dt2;
      this.known = max(0, this.known - dt2 * (this.fit === g2.outfit.top + "|" + g2.outfit.shorts ? 12e-4 : 42e-4));
      if (this.unseen > 6 + g2.heat * 0.9 + this.known * 5) {
        this.cooling += dt2;
        if (this.cooling > max(9, 17 - g2.heat + this.known * 5)) {
          this.cooling = 0;
          this.budget = max(1 + Math.floor(g2.heat / 2), this.budget - 1);
        }
      }
    }
    cad.tick(g2, this.units, dt2);
    if (g2.heat >= 4 && !cad.hold && !this.helicopter) this.helicopter = new AirSupport(g2.city, this.lastKnown, closestPad(this.lastKnown));
    cad.stand(g2, this.units, this.budget);
    cad.task(g2, this.units, this.budget, g2.heat);
    cad.release(g2, this.units, dt2);
    for (const unit of this.units.slice())
      if (unit.state === "returning" && canRetire(g2, unit)) this.release(g2, unit);
    this.helicopter?.update(g2.city, this.lastKnown, this.unseen, dt2);
    this.arrest = clamp(this.arrest + dt2 * (locked ? 1 / (g2.driving ? 3.24 : 2.7) : this.cuffing ? 0 : -0.59));
    if (this.cuffing) this.cuffTick(g2, dt2, locked);
    else if (this.arrest >= 1) this.beginCuff(g2);
    else if (this.fade >= 1) this.evade(g2);
    else if (g2.heat === 5) this.tanks.update(g2, dt2);
  }
};

// src/sim/action/footing.ts
function clear3(g2, p, r, height) {
  if (openWater(p)) return false;
  const y = g2.city.ground(p, height);
  for (const s of g2.city.grid.query(p.x, p.z, r * 2, r * 2)) {
    const clearance = s.riser && s.top <= y + 0.18 ? 0.155 : r;
    if (s.top > y && (s.bottom ?? -Infinity) < y + 1.82 && circleVsSolid(p, clearance, s)) return false;
  }
  return !g2.autos.some((c) => carHit(c, p, r)) && !g2.bikes.all.some((b) => distSq(p, b) < 6 && carHit(b, p, r));
}
function footing(g2, body, origin) {
  const a = body.actor;
  const free = (p) => clear3(g2, p, 0.45, a.y) && (g2.driving || a === g2.hero || distSq(p, g2.hero) > 0.85 ** 2) && !g2.falls.reserved(p, body) && !g2.crowd.people.some((b) => b !== a && distSq(b, p) < 0.74 ** 2) && !g2.law.units.some((u) => u.officer && u.officer !== a && distSq(u.officer, p) < 0.74 ** 2);
  if (free(origin) && g2.city.trace(a, origin, a.y + 0.5, 0.04) === 1) return origin;
  for (const s of g2.city.grid.at(origin)) {
    if (!s.riser || Math.abs(origin.x - s.x) > s.w * 0.5 || Math.abs(origin.z - s.z) > s.d * 0.5) continue;
    const margin = Math.max(0, s.d * 0.5 - 0.53);
    for (const z of [clamp(origin.z, s.z - margin, s.z + margin), s.z]) {
      const p = { x: s.x, z };
      if (free(p) && g2.city.trace(a, p, a.y + 0.5, 0.04) === 1) return p;
    }
  }
  const start = Math.atan2(body.start.x - a.x, a.z - body.start.z);
  for (const d of [0.22, 0.4, 0.64, 0.9, 1.26, 1.75, 2.35, 3.1]) {
    for (let i = 0; i < 16; i++) {
      const p = translate(origin, start + Math.ceil(i / 2) * (i % 2 ? -1 : 1) * Math.PI / 8, d);
      if (free(p) && g2.city.trace(a, p, a.y + 0.5, 0.04) === 1) return p;
    }
  }
  return clear3(g2, body.start, 0.416, a.y) ? body.start : { x: a.x, z: a.z };
}
var Footing = class {
  from;
  fromY;
  goal;
  h;
  progress = 0;
  constructor(g2, body) {
    const { x, z, h } = body.actor;
    this.from = { x, z, h };
    this.fromY = body.actor.y;
    this.h = body.mode === "stumble" ? h : body.facing;
    let aim = this.from;
    if (body.mode === "stumble") {
      aim = translate(this.from, body.heading, 0.49);
      for (const c of g2.autos) {
        if (!carHit(c, { x: aim.x - c.vx * 0.34, z: aim.z - c.vz * 0.34 }, 0.45)) continue;
        const side = (x - c.x) * cos(c.h) + (z - c.z) * sin(c.h);
        aim = translate(aim, c.h, 0, (side < 0 ? -1 : 1) * (c.model.width * 0.5 + 0.55) - side);
        break;
      }
    }
    this.goal = footing(g2, body, aim);
  }
  update(g2, body) {
    const a = body.actor;
    const progress = body.mode === "stumble" ? 1 - (1 - Math.min(1, body.age / 0.4)) ** 2 : body.rise;
    if (!clear3(g2, this.goal, 0.415, a.y)) {
      this.from = { x: a.x, z: a.z, h: a.h };
      this.fromY = a.y;
      this.goal = footing(g2, body, this.from);
      this.progress = progress;
    }
    const t = progress === 1 ? 1 : (progress - this.progress) / (1 - this.progress);
    a.x = mix(this.from.x, this.goal.x, t);
    a.z = mix(this.from.z, this.goal.z, t);
    a.h = mixAngle(this.from.h, this.h, t);
    const top = g2.city.ground(this.goal, a.y);
    a.y = t >= 1 ? top : Math.abs(top - this.fromY) <= 0.18 ? mix(this.fromY, top, t) : g2.city.ground(a);
  }
};

// src/sim/action/ragdoll.ts
var dt0 = 1 / 60;
function slide(p, { nx, nz, depth }) {
  const inward = min(0, (p.x - p.px) * nx + (p.z - p.pz) * nz);
  p.x += nx * depth;
  p.z += nz * depth;
  p.px += nx * (depth + inward);
  p.pz += nz * (depth + inward);
}
function bend(a, j, b, x, y, z) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const t = (dx * x + dy * y + dz * z) / max(1e-4, dx * dx + dy * dy + dz * dz);
  x -= dx * t;
  y -= dy * t;
  z -= dz * t;
  const l2 = x * x + y * y + z * z;
  if (l2 < 0.025) return;
  const amount = (j.x - a.x) * x + (j.y - a.y) * y + (j.z - a.z) * z;
  const depth = (0.024 * Math.sqrt(l2) - amount) / l2;
  if (depth <= 0) return;
  const k = min(depth, 0.031);
  shift(j, x, y, z, k * 0.7);
  shift(a, x, y, z, -k * 0.3);
  shift(b, x, y, z, -k * 0.3);
}
function shift(p, x, y, z, k) {
  p.x += x * k;
  p.y += y * k;
  p.z += z * k;
  p.px += x * k * 0.76;
  p.py += y * k * 0.76;
  p.pz += z * k * 0.76;
}
function separateLegs(a, b, c, d, r) {
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
  const vx = d.x - c.x, vy = d.y - c.y, vz = d.z - c.z;
  const wx = a.x - c.x, wy = a.y - c.y, wz = a.z - c.z;
  const uu = ux * ux + uy * uy + uz * uz, vv = vx * vx + vy * vy + vz * vz;
  if (uu < 1e-8 || vv < 1e-8) return;
  const uv = ux * vx + uy * vy + uz * vz, uw = ux * wx + uy * wy + uz * wz, vw = vx * wx + vy * wy + vz * wz;
  const det = uu * vv - uv * uv;
  let s = det > 1e-9 ? clamp((uv * vw - vv * uw) / det) : 0;
  const t = clamp((uv * s + vw) / vv);
  s = clamp((uv * t - uw) / uu);
  const x = wx + s * ux - t * vx, y = wy + s * uy - t * vy, z = wz + s * uz - t * vz;
  const d2 = x * x + y * y + z * z;
  if (d2 >= r * r || d2 < 1e-12) return;
  const wa = a.weight * (1 - s), wb = b.weight * s, wc = c.weight * (1 - t), wd = d.weight * t;
  const k = (r / Math.sqrt(d2) - 1) / (wa * (1 - s) + wb * s + wc * (1 - t) + wd * t);
  shift(a, x, y, z, k * wa);
  shift(b, x, y, z, k * wb);
  shift(c, x, y, z, -k * wc);
  shift(d, x, y, z, -k * wd);
}
function hipLimit(hip, p, x, y, z, reach) {
  const overlap = (p.x - hip.x) * x + (p.y - hip.y) * y + (p.z - hip.z) * z - reach;
  if (overlap > 0) shift(p, x, y, z, -min(0.025, overlap));
}
var Ragdoll = class {
  constructor(actor, heading, strength, rest = 1.16, mode) {
    this.actor = actor;
    this.heading = heading;
    this.start = { x: actor.x, y: actor.y, z: actor.z, h: actor.h };
    this.mode = mode ?? (strength < 3 ? "stumble" : strength < 4.9 ? "brace" : "tumble");
    const brace = this.mode === "brace", stumble = this.mode === "stumble";
    this.rest = stumble ? 0.21 : rest;
    this.duration = stumble ? 0.33 : 0.78;
    const crowd = "seed" in actor && typeof actor.seed === "number";
    const seed = crowd ? Number(actor.seed) : 0;
    const npc = crowd || "replan" in actor;
    const height = this.height = crowd ? 0.92 + seed % 19 * 8e-3 : 1;
    const width = this.width = crowd ? 0.93 + seed % 14 * 0.017 : 1;
    this.walk = clamp(actor.speed * (crowd ? 0.63 : 0.52), 0, crowd ? 1.24 : 1.35);
    const push = clamp(strength, 2, 9);
    const f = cos(heading - actor.h), lateral = sin(heading - actor.h);
    const joint = (x, y, z, r2, weight, reach = 0) => {
      const p = translate(actor, actor.h, z * width, x * width);
      const v = push * ((brace ? 0.06 : 0.14) + 0.63 * y + reach);
      const spin = (x * f + z * lateral) * push * (brace ? 0.42 : 0.85);
      const carry = min(4.8, actor.speed) * 0.22;
      const py = actor.y + y * height;
      const j = {
        ...p,
        y: py,
        radius: r2 * height,
        weight,
        px: p.x - dt0 * (v * sin(heading) + spin * cos(heading) + carry * sin(actor.h)),
        pz: p.z + dt0 * (v * cos(heading) - spin * sin(heading) + carry * cos(actor.h)),
        py: py - dt0 * ((brace ? 0.04 : 0.175) * push * y + 0.16 * x)
      };
      this.nodes.push(j);
      return j;
    };
    const link = (a, b, lo, hi = lo) => {
      const d = hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      this.links.push({ a, b, lo: lo === void 0 ? d : lo * height, hi: hi === void 0 ? d : hi * height });
    };
    const pelvis = npc ? 0.84 : 0.916, shoulders = npc ? 1.39 : 1.4;
    this.head = joint(0, 1.62, 0.015, 0.146, 0.84);
    this.sides = [-1, 1].map((s) => {
      const stride = s * sin(actor.stride) * this.walk;
      const lift2 = max(0, -s * cos(actor.stride)) * this.walk;
      const thigh = stride * 0.53 + lift2 * 0.27, shin = thigh - lift2 * 0.81;
      const arm = -stride * 0.55 + 0.066 * this.walk, fore = arm + 0.38 * this.walk;
      const hip = joint(s * 0.096, pelvis, 0, 0.14, 0.45);
      const shoulder = joint(s * 0.188, shoulders, 0, 0.134, 0.54);
      const catchFall = brace ? clamp(0.4 + 0.34 * f + s * lateral * 0.29, 0.07, 0.78) : 0;
      const elbow = joint(s * 0.24, shoulders - 0.278 * cos(arm), -0.031 + 0.278 * sin(arm), 0.073, 1.2, catchFall * 0.65);
      const hand = joint(s * 0.26, shoulders - 0.278 * cos(arm) - 0.28 * cos(fore), 0.064 + 0.278 * sin(arm) + 0.28 * sin(fore), 0.069, 1.52, catchFall);
      const upper = npc ? 0.38 : 0.426, lower = npc ? 0.38 : 0.391;
      const knee = joint(s * 0.108, pelvis - upper * cos(thigh), 0.035 + upper * sin(thigh), 0.088, 0.98);
      const ankle = joint(s * 0.122, pelvis - upper * cos(thigh) - lower * cos(shin), upper * sin(thigh) + lower * sin(shin), npc ? 0.082 : 0.099, 1.16);
      link(hip, shoulder);
      link(this.head, shoulder);
      link(this.head, hip, 1.62 - pelvis - 0.014, 1.62 - pelvis + 0.017);
      link(shoulder, elbow, 0.289);
      link(elbow, hand, 0.308);
      link(hip, knee, upper);
      link(knee, ankle, lower);
      link(hip, ankle, 0.34, upper + lower - 3e-3);
      link(shoulder, hand, 0.19, 0.59);
      link(hip, elbow, 0.206, 0.8);
      link(hip, hand, 0.207, 1.08);
      link(this.head, hand, 0.197, 1);
      return { hip, shoulder, elbow, hand, knee, ankle };
    });
    const [l, r] = this.sides;
    link(l.hip, r.hip);
    link(l.shoulder, r.shoulder);
    link(l.hip, r.shoulder);
    link(r.hip, l.shoulder);
    link(l.knee, r.knee, 0.17, 0.75);
    link(l.ankle, r.ankle, 0.166, 1.06);
    link(l.hand, r.hand, 0.14, 1.5);
    link(l.elbow, r.shoulder, 0.36, 0.74);
    link(r.elbow, l.shoulder, 0.36, 0.74);
    actor.speed = 0;
  }
  actor;
  heading;
  nodes = [];
  links = [];
  sides;
  head;
  age = 0;
  fatal = false;
  solids = [];
  cars = [];
  sample = { x: 0, z: 0 };
  start;
  walk;
  height;
  width;
  mode;
  rest;
  duration;
  quiet = 0;
  striker;
  previous;
  support;
  resumedAt = 0;
  // Start the lower joints moving first. The torso lags behind the
  // hips, so it folds onto the bonnet before the vehicle passes under it.
  bumper(car, speed, glance) {
    this.striker = car;
    const speedAlong = min(this.fatal ? 11.2 : 12.6, speed * 0.56) * (1 - 0.41 * glance);
    const lift2 = min(5.6, 1.4 + speed * 0.18) * (1 - 0.23 * glance);
    const sn = sin(this.heading), co = cos(this.heading);
    for (const p of this.nodes) {
      const h = (p.y - this.start.y) / this.height;
      const high = smooth(0.38, 1.67, h);
      const carry = speedAlong * (1.12 - 0.6 * high);
      const priorX = p.x - p.px, priorZ = p.z - p.pz;
      p.px = p.x - carry * sn * dt0 - priorX * 0.085;
      p.pz = p.z + carry * co * dt0 - priorZ * 0.085;
      p.py = p.y - lift2 * (1.19 - 0.53 * high) * dt0;
    }
  }
  // Only the impacting car needs a sloped collision profile. Other cars
  // still present their full side, including closed doors and glass.
  surface(car, p) {
    if (this.striker !== car) return car.y + car.model.height;
    const forward = (p.x - car.x) * sin(car.h) - (p.z - car.z) * cos(car.h);
    const u = 0.5 - forward / car.model.length;
    const nose = 0.5 + 0.1 * smooth(0, 0.25, u) + 0.4 * smooth(0.23, 0.44, u);
    const tail = 1 - 0.32 * smooth(0.7, 0.93, u);
    return car.y + car.model.height * min(nose, tail);
  }
  get rise() {
    return this.fatal ? 0 : smooth(this.rest, this.rest + this.duration, this.age);
  }
  get blend() {
    return smooth(0, 0.095, this.age) * (1 - this.rise);
  }
  /** Facing of an upright torso after undoing its pitch and roll. When flat on
   * one side the shoulder line is vertical, so use the chest normal instead. */
  get facing() {
    const [l, r] = this.sides;
    const x = r.shoulder.x - l.shoulder.x, y = r.shoulder.y - l.shoulder.y, z = r.shoulder.z - l.shoulder.z;
    const ux = l.shoulder.x + r.shoulder.x - l.hip.x - r.hip.x;
    const uy = l.shoulder.y + r.shoulder.y - l.hip.y - r.hip.y;
    const uz = l.shoulder.z + r.shoulder.z - l.hip.z - r.hip.z;
    return x * x + z * z > 0.049 ? Math.atan2(z, x) : Math.atan2(uy * z - uz * y, uy * x - ux * y);
  }
  hinges() {
    const [l, r] = this.sides;
    const dx = r.shoulder.x - l.shoulder.x, dy = r.shoulder.y - l.shoulder.y, dz = r.shoulder.z - l.shoulder.z;
    const ux = l.shoulder.x + r.shoulder.x - l.hip.x - r.hip.x;
    const uy = l.shoulder.y + r.shoulder.y - l.hip.y - r.hip.y;
    const uz = l.shoulder.z + r.shoulder.z - l.hip.z - r.hip.z;
    const x = (uy * dz - uz * dy) * 2.5, y = (uz * dx - ux * dz) * 2.5, z = (ux * dy - uy * dx) * 2.5;
    if (this.fatal) {
      const inv = 1 / max(1e-3, Math.sqrt(ux * ux + uy * uy + uz * uz));
      for (const s of this.sides) {
        hipLimit(s.hip, s.knee, ux * inv, uy * inv, uz * inv, 0.04 * this.height);
        hipLimit(s.hip, s.ankle, ux * inv, uy * inv, uz * inv, 0.085 * this.height);
      }
      const span = 0.166 * this.height;
      separateLegs(l.hip, l.knee, r.hip, r.knee, span);
      separateLegs(l.knee, l.ankle, r.hip, r.knee, span);
      separateLegs(l.hip, l.knee, r.knee, r.ankle, span);
      separateLegs(l.knee, l.ankle, r.knee, r.ankle, span);
    }
    for (const s of this.sides) {
      bend(s.hip, s.knee, s.ankle, x, y, z);
      bend(s.shoulder, s.elbow, s.hand, -x, -y, -z);
    }
  }
  constrain() {
    for (const { a, b, lo, hi } of this.links) {
      const x = a.x - b.x, y = a.y - b.y, z = a.z - b.z;
      const d2 = x * x + y * y + z * z;
      if (d2 < 1e-12 || d2 >= lo * lo && d2 <= hi * hi) continue;
      const d = Math.sqrt(d2), f = (1 - clamp(d, lo, hi) / d) / (a.weight + b.weight);
      const u = f * a.weight, v = f * b.weight;
      a.x -= x * u;
      a.y -= y * u;
      a.z -= z * u;
      b.x += x * v;
      b.y += y * v;
      b.z += z * v;
    }
  }
  strained() {
    return this.links.some(({ a, b, lo, hi }) => {
      const d2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
      return d2 < (lo - 0.03) ** 2 || d2 > (hi + 0.03) ** 2;
    });
  }
  collide(city2, p, previous) {
    const r = p.radius;
    let floor2 = city2.ground(p);
    for (const s of this.solids) {
      if (p.y + r < (s.bottom ?? -Infinity) || p.y - r >= s.top) continue;
      const hit = circleVsSolid(p, r, s);
      if (!hit) continue;
      if (p.py >= s.top + r * 0.4) {
        floor2 = max(floor2, s.top);
        continue;
      }
      slide(p, hit);
    }
    for (const car of this.cars) {
      if (p.y - r >= car.y + car.model.height) continue;
      this.sample.x = p.x + car.vx * previous;
      this.sample.z = p.z + car.vz * previous;
      const hit = carHit(car, this.sample, r);
      if (!hit) continue;
      const top = this.surface(car, this.sample);
      if (p.y - r >= top) continue;
      if (this.striker === car && p.y >= top - 0.16) {
        const rise2 = max(0, p.y - p.py);
        p.y = top + r;
        p.py = p.y - rise2;
        continue;
      }
      if (p.py >= top + r * 0.4) {
        floor2 = max(floor2, top);
        continue;
      }
      slide(p, hit);
    }
    const ground = city2.ground(p);
    floor2 = max(floor2, ground);
    if (ground === 0 && p.y < 0.32 && (p === this.sides[0].ankle || p === this.sides[1].ankle)) {
      for (const side of [-1, 1]) {
        this.sample.x = p.x + r * side;
        this.sample.z = p.z;
        floor2 = max(floor2, city2.ground(this.sample));
        this.sample.x = p.x;
        this.sample.z = p.z + r * side;
        floor2 = max(floor2, city2.ground(this.sample));
      }
    }
    if (p.y <= floor2 + r) {
      p.y = floor2 + r;
      p.py = p.y;
      p.px = mix(p.px, p.x, 0.41);
      p.pz = mix(p.pz, p.z, 0.41);
    }
  }
  separate(other2) {
    for (const a of this.nodes) for (const b of other2.nodes) {
      const x = a.x - b.x, y = a.y - b.y, z = a.z - b.z, r = a.radius + b.radius;
      const d2 = x * x + y * y + z * z;
      if (d2 >= r * r || d2 < 1e-12) continue;
      const k = min(0.36 * (r / Math.sqrt(d2) - 1), 0.42);
      a.x += k * x;
      a.y += k * y;
      a.z += k * z;
      a.px += k * x;
      a.py += k * y;
      a.pz += k * z;
    }
  }
  /** During stand-up the particles stay settled. Expose the nearby faces
   * to the animated rig without ever feeding a drawn pose into physics. */
  recoveryFaces(visit) {
    for (const s of this.solids) {
      if (s.top <= this.actor.y + 0.18 || (s.bottom ?? -Infinity) > this.actor.y) continue;
      const hit = circleVsSolid(this.actor, 1, s);
      if (hit) visit(hit, s.top);
    }
    for (const car of this.cars) {
      const top = car.y + car.model.height;
      if (top <= this.actor.y || car.y > this.actor.y + 0.3) continue;
      const hit = carHit(car, this.actor, 1);
      if (hit) visit(hit, top);
    }
  }
  settle() {
    const car = this.cars.find((c) => this.nodes.some((p) => abs(p.y - p.radius - this.surface(c, p)) < 0.025 && carHit(c, p, p.radius + 0.01)));
    if (car) this.support = { car, x: car.x, y: car.y, z: car.z, h: car.h };
    if (car !== this.striker) this.striker = void 0;
    this.solids.length = this.cars.length = 0;
    this.previous = void 0;
    return true;
  }
  supportMoved(autos) {
    const s = this.support;
    if (!s) return false;
    const { car } = s;
    if (distSq(car, s) < 0.03 ** 2 && abs(car.h - s.h) < 0.018 && abs(car.y - s.y) < 0.03 && autos.includes(car)) return false;
    this.support = void 0;
    this.quiet = 0;
    this.resumedAt = this.age;
    for (const p of this.nodes) {
      p.px = p.x;
      p.py = p.y;
      p.pz = p.z;
    }
    return true;
  }
  step(city2, autos, dt2, neighbours) {
    this.age += dt2;
    if (this.fatal) {
      const elapsed = this.age - this.resumedAt;
      if (elapsed > 0.48 && (this.quiet >= 7 || elapsed >= 2.4)) return this.settle();
    } else if (this.age >= this.rest + this.duration) return true;
    if (this.mode === "stumble") return false;
    const a = this.actor;
    city2.grid.query(a.x, a.z, 6, 6, this.solids);
    this.cars.length = 0;
    for (const c of autos) if (distSq(a, c) < 36) this.cars.push(c);
    if (!this.fatal && this.age >= this.rest) return false;
    if (this.quiet >= 7 && !this.cars.some((c) => abs(c.speed) + abs(c.sideSpeed) > 0.1)) return false;
    const before = this.fatal ? this.previous ??= new Float32Array(this.nodes.length * 3) : void 0;
    let i = 0;
    for (const p of this.nodes) {
      const { x, y, z } = p;
      if (before) {
        before[i++] = x;
        before[i++] = y;
        before[i++] = z;
      }
      const drag = this.quiet ? 0.81 : 0.986;
      p.x += clamp(x - p.px, -0.194, 0.194) * drag;
      p.y += clamp(y - p.py, -0.237, 0.14) * 0.992 - 16.5 * dt2 * dt2;
      p.z += clamp(z - p.pz, -0.194, 0.194) * drag;
      p.px = x;
      p.py = y;
      p.pz = z;
    }
    if (neighbours) for (const body of neighbours) {
      if (body !== this && distSq(body.actor, a) < 3.4 && body.mode !== "stumble" && !body.rise) this.separate(body);
    }
    const fast = this.cars.some((c) => abs(c.speed) + abs(c.sideSpeed) > 10 && distSq(c, a) < 16);
    const iterations = fast ? 24 : 12;
    for (let k = 0; k < iterations; k++) {
      if (k < 7) this.hinges();
      this.constrain();
      if (k % 2 === 1) {
        const previous = fast ? dt2 * max(0, 1 - (k + 1) / 14) : 0;
        for (const p of this.nodes) this.collide(city2, p, previous);
      }
    }
    for (let k = 0; k < 6 && this.strained(); k++) {
      this.constrain();
      this.constrain();
      for (const p of this.nodes) this.collide(city2, p, 0);
    }
    let motion = 0;
    i = 0;
    for (const p of this.nodes) {
      if (before) motion = max(motion, abs(p.x - before[i++]), abs(p.y - before[i++]), abs(p.z - before[i++]));
      else motion = max(motion, abs(p.x - p.px), abs(p.y - p.py), abs(p.z - p.pz));
    }
    this.quiet = motion < (this.fatal ? 3e-3 : 18e-4) ? this.quiet + 1 : 0;
    const [l, r] = this.sides;
    a.x = (l.hip.x + r.hip.x) * 0.5;
    a.z = (l.hip.z + r.hip.z) * 0.5;
    city2.bound(a);
    a.y = city2.ground(a);
    return false;
  }
};

// src/sim/action/falls.ts
var fatalSpeed = 9;
var bodyLimit = 24;
var outrageLines = ["Watch the road!", "Are you blind?!", "I was on the pavement!", "That was brand new shoes!"];
function poolUnder(g2, body) {
  const [l, r] = body.sides;
  const chest = { x: (l.shoulder.x + r.shoulder.x) * 0.5, y: (l.shoulder.y + r.shoulder.y) * 0.5, z: (l.shoulder.z + r.shoulder.z) * 0.5 };
  const x = 0.72 * chest.x + 0.28 * body.actor.x, z = 0.72 * chest.z + 0.28 * body.actor.z;
  const y = g2.city.ground({ x, z }, chest.y);
  if (openWater({ x, z }) || chest.y - y > 0.53) return;
  return { x, y, z, at: g2.time, heading: Math.atan2(chest.x - body.actor.x, body.actor.z - chest.z) };
}
var Falls = class {
  active = /* @__PURE__ */ new Map();
  bodies = /* @__PURE__ */ new Map();
  protectedUntil = /* @__PURE__ */ new WeakMap();
  touching = /* @__PURE__ */ new WeakMap();
  struck = /* @__PURE__ */ new WeakMap();
  standing = /* @__PURE__ */ new WeakMap();
  moving = [];
  has(a) {
    return this.active.has(a) || this.bodies.has(a);
  }
  reserved(p, owner) {
    for (const { body } of this.bodies.values()) {
      if (distSq(p, body.actor) < 0.8 ** 2 || distSq(p, body.head) < 0.7 ** 2) return true;
    }
    for (const body of this.active.values()) {
      const goal = this.standing.get(body)?.goal;
      if (body !== owner && goal && distSq(p, goal) < 0.8 ** 2) return true;
    }
    return false;
  }
  cancel(a) {
    this.active.delete(a);
    this.bodies.delete(a);
    this.protectedUntil.delete(a);
    this.touching.delete(a);
  }
  /** Separate a fatal hit from the live crowd or pursuit immediately.
   * A settled body costs no solver ticks and never enters the recovery path. */
  kill(g2, a, heading, force) {
    if (a === g2.hero || this.bodies.has(a)) return false;
    const unit = g2.law.units.find((u) => u.officer === a);
    if (!unit && !("block" in a)) return false;
    const prior = this.active.get(a);
    const body = prior && prior.mode !== "stumble" && prior.rise < 0.5 ? prior : new Ragdoll(a, heading, force, 1.16, "tumble");
    body.fatal = true;
    const casualty = { body, variant: 0 };
    if (unit) {
      casualty.uniform = unit.car.service === "military" ? "military" : g2.heat === 1 ? "baton" : "armed";
      casualty.variant = unit.car.id % 2;
      g2.law.loseOfficer(g2, unit);
    } else {
      const walker = a;
      casualty.variant = walker.seed % 12;
      g2.crowd.retire(walker);
    }
    if (this.bodies.size >= bodyLimit) {
      let farthest, range = -1;
      for (const other2 of this.bodies.keys()) {
        const d = distSq(other2, g2.p);
        if (d > range) {
          range = d;
          farthest = other2;
        }
      }
      if (farthest) this.cancel(farthest);
    }
    this.bodies.set(a, casualty);
    this.active.set(a, body);
    if (!prior && distSq(g2.p, a) < 225) g2.cue("land");
    return true;
  }
  knock(g2, a, heading, force, rest = 1.16, mode) {
    if (this.has(a) || g2.time < (this.protectedUntil.get(a) ?? 0) || openWater(a)) return false;
    if (a === g2.hero) {
      if (g2.driving || g2.access || g2.wheel.active || g2.garage.active || g2.jobs.locked || g2.jobs.tide.active || g2.traversal.active || g2.hero.swimming) return false;
      g2.traversal.reset();
      g2.gait.reset();
      g2.hero.vy = 0;
      g2.hero.grounded = true;
      g2.nearby = null;
      g2.shake = max(g2.shake, 0.29);
    } else if (this.active.size >= 9) {
      let recovering = 0;
      for (const f of this.active.values()) if (!f.fatal && ++recovering >= 9) return false;
    }
    this.active.set(a, new Ragdoll(a, heading, force, rest, mode));
    if (distSq(g2.p, a) < 225) g2.cue("land");
    return true;
  }
  release(g2, body) {
    const a = body.actor;
    this.active.delete(a);
    this.protectedUntil.set(a, g2.time + 1.22);
    if (a === g2.hero) g2.gait.reset();
    if ("path" in a && "replan" in a) {
      a.path = [];
      a.replan = 0;
    }
    if ("block" in a) {
      const w = a, struck = this.struck.get(w);
      if (struck && distSq(w, g2.p) < 46 * 46) {
        w.outrage = { left: min(4.4, 1.7 + struck.force * 0.36), car: struck.car };
        g2.say("Outraged pedestrian", outrageLines[w.seed % outrageLines.length], 2.6);
      } else g2.crowd.rejoin(w, body.start, g2.autos);
    }
  }
  /** Route around the torso without waiting for a permanent obstruction
   * to get up. Keep advancing along the original block at walking pace. */
  detour(p, y) {
    if (!this.bodies.size) return;
    const c = cos(p.h), s = sin(p.h);
    for (const { body } of this.bodies.values()) {
      const { actor: a, head } = body;
      if (distSq(a, p) > 10 || abs(a.y - y) > 0.48 || this.active.has(a)) continue;
      const x = p.x - (a.x + head.x) * 0.5, z = p.z - (a.z + head.z) * 0.5;
      const across = x * c + z * s, along2 = x * s - z * c;
      const width = 0.8 + abs((head.x - a.x) * c + (head.z - a.z) * s) * 0.5;
      const side = (across < -0.01 ? -1 : 1) * max(0, width - abs(across)) * smooth(2.6, 0.53, abs(along2));
      p.x += c * side;
      p.z += s * side;
    }
  }
  /** Make room for the upper body as well as the hips. Walkers ease back
   * onto their perimeter once the obstruction has gone. */
  giveRoom(a) {
    if (!this.active.size) return false;
    let displaced = false;
    for (const body of this.active.values()) {
      if (distSq(body.actor, a) > 3.4) continue;
      for (const p of body.mode === "stumble" || body.rise > 0.45 ? [body.actor] : [body.head, body.actor]) {
        const x = a.x - p.x, z = a.z - p.z, d = hypot(x, z);
        if (d >= 0.84) continue;
        a.x = p.x + 0.84 * (d ? x / d : cos(a.h));
        a.z = p.z + 0.84 * (d ? z / d : sin(a.h));
        displaced = true;
      }
    }
    return displaced;
  }
  contact(g2, a) {
    const prior = this.touching.get(a);
    if (prior && !carHit(prior, a, 0.75)) this.touching.delete(a);
    if (a === g2.hero && this.has(a)) return;
    for (const c of this.moving) {
      if (c === prior || a.y > c.y + c.model.height - 0.14) continue;
      const hit = carHit(c, a, 0.414);
      if (!hit) continue;
      const speed = hit.nx * c.vx + hit.nz * c.vz;
      if (speed < 3.25) continue;
      const direction = Math.atan2(hit.nx, -hit.nz);
      const along2 = cos(direction - a.h);
      const edge = translate(a, direction, 0.56);
      const drop = a.y - g2.city.ground(edge, a.y);
      const balance = speed - min(a.speed, 3) * along2 * 0.36 + abs(sin(direction - a.h)) * 0.75 + max(0, drop) * 5;
      const mode = balance >= 9 ? "tumble" : balance >= 5.35 ? "brace" : "stumble";
      if (mode === "stumble" && a === g2.hero) continue;
      const path = Math.atan2(c.vx, -c.vz);
      const edgeHit = smooth(0.29, 0.86, abs(sin(direction - path)));
      const heading = path + Math.atan2(sin(direction - path), cos(direction - path)) * edgeHit;
      const force = min(8.2, 1.7 + speed * 0.4);
      const fatal = a !== g2.hero && speed >= fatalSpeed;
      if (fatal ? this.kill(g2, a, heading, force) : this.knock(g2, a, heading, force, mode === "brace" ? 0.98 : 1.16, mode)) {
        this.touching.set(a, c);
        if ("block" in a) this.struck.set(a, { car: c, force });
        g2.crowd.alarm(a.x, a.z, speed);
        if (c !== g2.bikes.active && mode !== "stumble" && edgeHit < 0.9 && abs(c.speed) > 4.5) {
          this.active.get(a).bumper(c, speed, edgeHit);
        }
      }
      break;
    }
  }
  update(g2, dt2) {
    for (const [a, { body }] of this.bodies) {
      if (distSq(a, g2.p) > 145 ** 2) this.cancel(a);
      else if (body.supportMoved(g2.autos)) this.active.set(a, body);
    }
    for (const body of this.active.values()) {
      const a = body.actor;
      if (a === g2.hero && g2.driving || !body.fatal && "replan" in a && !g2.law.units.some((u) => u.officer === a)) {
        this.cancel(a);
        continue;
      }
      const done = body.step(g2.city, g2.autos, dt2, this.active.values());
      if (body.fatal) {
        if (done) {
          this.active.delete(a);
          this.bodies.get(a).pool ??= poolUnder(g2, body);
        }
        continue;
      }
      if (body.rise > 0 || body.mode === "stumble") {
        let plan2 = this.standing.get(body);
        if (!plan2) {
          plan2 = new Footing(g2, body);
          this.standing.set(body, plan2);
        }
        plan2.update(g2, body);
      }
      if (done) this.release(g2, body);
    }
    this.moving.length = 0;
    for (const c of g2.autos) if (c.vx * c.vx + c.vz * c.vz > 3.25 ** 2 && distSq(c, g2.p) < 34 ** 2) this.moving.push(c);
    const bike = g2.bikes.active;
    if (bike && bike.vx * bike.vx + bike.vz * bike.vz > 3.25 ** 2) this.moving.push(bike);
    if (!this.moving.length) return;
    if (!g2.driving && g2.hero.grounded) this.contact(g2, g2.hero);
    for (let i = g2.law.units.length - 1; i >= 0; i--) {
      const a = g2.law.units[i].officer;
      if (a) this.contact(g2, a);
    }
    for (let i = g2.crowd.people.length - 1; i >= 0; i--) {
      const a = g2.crowd.people[i];
      if (distSq(a, g2.p) < 30 ** 2) this.contact(g2, a);
    }
  }
};

// tools/probe/cuff-probe.ts
var city = new City();
var hero = { x: 0, y: city.ground({ x: 0, z: 0 }), z: 0, h: 0, stride: 0, speed: 0, vy: 0, grounded: true, swimming: false };
var g = {
  city,
  falls: new Falls(),
  hero,
  p: hero,
  time: 0,
  heat: 3,
  driving: false,
  access: null,
  ride: null,
  lastRide: null,
  autos: [],
  cuesLog: [],
  cue(t) {
    this.cuesLog.push(t);
  },
  say() {
  },
  shake: 0,
  nearby: null,
  gait: { reset() {
  } },
  traversal: { reset() {
  }, active: false },
  jobs: { locked: false, tide: { active: false } },
  wheel: { active: false },
  garage: { active: false },
  combat: { kick: 0, focus: 0, crack() {
  }, warning: null },
  law: null
};
g.law = new Pursuit(city);
var GG = g;
var mk = (x, z) => ({
  x,
  y: city.ground({ x, z }),
  z,
  h: bearing({ x, z }, hero),
  stride: 0,
  speed: 0,
  path: [],
  replan: 0,
  intent: "follow",
  destination: { x: hero.x, z: hero.z }
});
var a1 = mk(1.1, 0.4);
var a2 = mk(2.6, -1.1);
g.law.units = [{ officer: a1, car: { id: 2 } }, { officer: a2, car: { id: 3 } }];
var law = g.law;
var dt = 1 / 60;
var step = (n) => {
  for (let i = 0; i < n; i++) {
    g.time += dt;
    for (const rag2 of g.falls.active.values()) rag2.step(city, [], dt, g.falls.active.values());
    law.cuffTick(GG, dt, true);
  }
};
law.cuffPhase = 1;
law.cuffWarned = false;
law.cuffHard = false;
law.cuffSaid = false;
law.cuffT = 2.2;
var fails = 0;
var check = (name, ok, extra = "") => {
  if (!ok) {
    fails++;
    console.log("FAIL", name, extra);
  } else console.log("ok  ", name, extra);
};
step(150);
var rag = g.falls.active.get(hero);
check("hero knocked down", !!rag);
check("phase 2", law.cuffPhase === 2, "phase=" + law.cuffPhase + " t=" + (law.cuffT?.toFixed?.(2) ?? law.cuffT));
check("exactly one holder", a1.cuff !== void 0 && a2.cuff === void 0, "a1=" + a1.cuff + " a2=" + a2.cuff);
if (rag) {
  const back = () => {
    const ax = rag.head.x - rag.actor.x, az = rag.head.z - rag.actor.z;
    const len = Math.hypot(ax, az) || 1;
    return { fx: ax / len, fz: az / len };
  };
  step(40);
  check("contact cue", g.cuesLog.includes("contact"), g.cuesLog.join(","));
  const { fx, fz } = back();
  const ox = a1.x - rag.actor.x, oz = a1.z - rag.actor.z;
  const behind = ox * -fx + oz * -fz;
  check("holder kneels behind the shoulder blades", behind > 0.15, "behind=" + behind.toFixed(2) + " gap=" + Math.hypot(ox, oz).toFixed(2));
  check("close enough to touch", Math.hypot(ox, oz) < 0.8, "gap=" + Math.hypot(ox, oz).toFixed(2));
  const hx = rag.actor.x - fx * 0.24, hz = rag.actor.z - fz * 0.24;
  for (const [i, s] of rag.sides.entries()) {
    const d = Math.hypot(s.hand.x - hx, s.hand.y - (rag.actor.y + 0.085), s.hand.z - hz);
    check("wrist " + i + " dragged to the small of the back", d < 0.55, "d=" + d.toFixed(2));
  }
  step(50);
  for (const [i, s] of rag.sides.entries()) {
    const { fx: fx2, fz: fz2 } = back();
    const hx2 = rag.actor.x - fx2 * 0.24, hz2 = rag.actor.z - fz2 * 0.24;
    const d = Math.hypot(s.hand.x - hx2, s.hand.y - (rag.actor.y + 0.085), s.hand.z - hz2);
    check("wrist " + i + " still held", d < 0.6, "d=" + d.toFixed(2));
  }
  step(50);
  check("still holding through the latch window", a1.cuff !== void 0, "cuff=" + a1.cuff?.toFixed?.(2));
}
console.log(fails ? "\n" + fails + " FAILURES" : "\nALL PASS");
process.exit(fails ? 1 : 0);
