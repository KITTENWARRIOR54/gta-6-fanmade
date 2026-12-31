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
var damp = (a, b, rate, dt2) => mix(a, b, 1 - Math.exp(-rate * dt2));
var sq = (n) => n * n;
var distSq = (a, b) => sq(a.x - b.x) + sq(a.z - b.z);
var mod = (n, m) => (n % m + m) % m;
var angle = (a) => mod(a + PI, TAU) - PI;
var translate = (p, h, f, r = 0) => ({
  x: p.x + sin(h) * f + cos(h) * r,
  z: p.z - cos(h) * f + sin(h) * r
});

// src/sim/parts.ts
var PART = ["bumperF", "bumperR", "mirrorL", "mirrorR"];
var partCount = PART.length;
var intactParts = () => new Uint8Array(partCount);
var intactHang = () => new Float32Array(partCount);

// src/sim/glass.ts
var paneCount = 6;
var intactGlass = () => Float32Array.from({ length: paneCount }, () => 1);

// src/sim/damage.ts
var intact = () => [0, 0, 0, 0, 0, 0];
function recordStrike(c, speed, nx, nz, offset, cosmetic = false) {
  if (speed <= c.impact) return;
  c.impact = speed;
  c.cosmeticImpact = cosmetic;
  const r = 0.49 * c.model.width;
  c.strikeSide = (cos(c.h) * nx + sin(c.h) * nz) * r;
  c.strikeFront = offset + (sin(c.h) * nx - cos(c.h) * nz) * r;
}

// src/sim/tuning.ts
var stock = () => ({ engine: 0, tyres: 0, brakes: 0 });
var rainPenalty = [0.19, 0.141, 0.088];
var stopping = [18, 20.88, 24.12];

// src/world/spatial.ts
function circleVsSolid(p, radius, s) {
  const dx = p.x - s.x, dz = p.z - s.z;
  const hw = s.w * 0.5, hd = s.d * 0.5;
  if (abs(dx) > radius + hw || abs(dz) > radius + hd) return null;
  if (s.round) {
    const d2 = hypot(dx, dz);
    if (d2 >= radius + hw) return null;
    return { nx: d2 ? dx / d2 : 1, nz: d2 ? dz / d2 : 0, depth: radius + hw - d2 };
  }
  const sx = dx - clamp(dx, -hw, hw), sz = dz - clamp(dz, -hd, hd);
  const d = hypot(sx, sz);
  if (d >= radius) return null;
  if (d > 1e-6) return { nx: sx / d, nz: sz / d, depth: radius - d };
  if (hw - abs(dx) < hd - abs(dz)) return { nx: dx < 0 ? -1 : 1, nz: 0, depth: hw - abs(dx) + radius };
  return { nx: 0, nz: dz < 0 ? -1 : 1, depth: hd - abs(dz) + radius };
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
var neutral = { gas: 0, brake: 0, steer: 0, handbrake: false };
function car(id, pose, kind, color, role) {
  return {
    tune: stock(),
    panels: intact(),
    strikeFront: 0,
    strikeSide: 0,
    dentTimer: 0,
    id,
    x: pose.x,
    z: pose.z,
    h: angle(pose.h),
    y: 0,
    role,
    kind,
    model: models[kind],
    color,
    driver: role === "traffic" || role === "rival" ? (id * 17 + 3) % 12 : null,
    vx: 0,
    vz: 0,
    speed: 0,
    sideSpeed: 0,
    yawRate: 0,
    spin: 0,
    steer: 0,
    helm: 0,
    roll: 0,
    pitch: 0,
    rollVel: 0,
    pitchVel: 0,
    slip: 0,
    wheel: 0,
    rearSpin: 0,
    burn: 0,
    throttle: 0,
    gear: 1,
    rpm: 805,
    shift: 0,
    brake: false,
    brakePressure: 0,
    health: 100,
    hot: false,
    owner: role === "player",
    impact: 0,
    lastHit: 0,
    bounce: 0,
    wheelY: [0, 0, 0, 0],
    dents: [],
    dentRev: 0,
    onRoad: true,
    glass: intactGlass(),
    punctures: [],
    glassRev: 0,
    parts: intactParts(),
    partRev: 0,
    partTimer: 0,
    hang: intactHang(),
    hangVel: intactHang(),
    hangSpeed: 0
  };
}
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
  const revs = 797 + ratio * 4740 + 526 * c.throttle + 543 * c.slip + 2450 * c.burn;
  c.rpm = damp(c.rpm, revs, c.shift ? 16 : 9, dt2);
}
var near = [];
var offsets = [-1, 0, 1];
var stretched = [-1, -2 / 3, -1 / 3, 0, 1 / 3, 2 / 3, 1];
var bodySamples = (c) => c.model.length > 6 ? stretched : offsets;
var carDisc = (c) => c.model.width * 0.49;
var discOffset = (c) => c.model.length * 0.5 - carDisc(c);
function pushSolid(c, hit, offset) {
  const { nx, nz, depth } = hit;
  c.x += nx * depth;
  c.z += nz * depth;
  const speed = -(c.vx * nx + c.vz * nz);
  if (speed <= 0) return;
  const e = clamp(0.3 - speed * 0.016, 0.02, 0.3);
  const impulse = speed * (1 + e);
  c.vx += nx * impulse;
  c.vz += nz * impulse;
  const tx = -nz, tz = nx;
  const slide = c.vx * tx + c.vz * tz;
  const jt = clamp(slide * 0.42, -0.5 * impulse, 0.5 * impulse);
  c.vx -= tx * jt;
  c.vz -= tz * jt;
  c.bounce = max(c.bounce, min(0.26, speed * 0.011));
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
var suspension = {
  muscle: { pitch: 46e-4, squat: 0.04, dive: 0.043, roll: 56e-4, lean: 0.064, travel: 0.064, pitchRate: 4.84, rollRate: 4.84 },
  trail: { pitch: 46e-4, squat: 0.055, dive: 0.058, roll: 56e-4, lean: 0.074, travel: 0.072, pitchRate: 6.13, rollRate: 6.13 },
  crossover: { pitch: 235e-5, squat: 0.026, dive: 0.031, roll: 34e-4, lean: 0.046, travel: 0.058, pitchRate: 8.7, rollRate: 9.6 },
  hardtop: { pitch: 46e-4, squat: 0.04, dive: 0.043, roll: 56e-4, lean: 0.064, travel: 0.058, pitchRate: 6.75, rollRate: 6.75 },
  compact: { pitch: 34e-4, squat: 0.03, dive: 0.034, roll: 42e-4, lean: 0.053, travel: 0.044, pitchRate: 7.6, rollRate: 8.4 },
  lander: { pitch: 48e-4, squat: 0.052, dive: 0.056, roll: 68e-4, lean: 0.084, travel: 0.081, pitchRate: 5.8, rollRate: 5.3 },
  coupe: { pitch: 21e-4, squat: 0.021, dive: 0.027, roll: 29e-4, lean: 0.042, travel: 0.05, pitchRate: 10.6, rollRate: 11.4 },
  hatch: { pitch: 32e-4, squat: 0.028, dive: 0.033, roll: 4e-3, lean: 0.05, travel: 0.046, pitchRate: 8.9, rollRate: 9.4 },
  patrol: { pitch: 38e-4, squat: 0.031, dive: 0.038, roll: 45e-4, lean: 0.056, travel: 0.056, pitchRate: 8.2, rollRate: 8.6 },
  cabrio: { pitch: 44e-4, squat: 0.036, dive: 0.042, roll: 52e-4, lean: 0.06, travel: 0.06, pitchRate: 6.2, rollRate: 6.4 },
  sedan: { pitch: 44e-4, squat: 0.037, dive: 0.045, roll: 5e-3, lean: 0.062, travel: 0.062, pitchRate: 5.6, rollRate: 5.9 },
  suv: { pitch: 58e-4, squat: 0.054, dive: 0.062, roll: 76e-4, lean: 0.09, travel: 0.078, pitchRate: 4.6, rollRate: 4.9 },
  truck: { pitch: 62e-4, squat: 0.064, dive: 0.072, roll: 82e-4, lean: 0.096, travel: 0.086, pitchRate: 4.1, rollRate: 4.3 },
  limo: { pitch: 58e-4, squat: 0.06, dive: 0.076, roll: 66e-4, lean: 0.088, travel: 0.082, pitchRate: 3.9, rollRate: 4.2 },
  evsedan: { pitch: 31e-4, squat: 0.033, dive: 0.037, roll: 41e-4, lean: 0.052, travel: 0.056, pitchRate: 7.8, rollRate: 8.3 },
  evsuv: { pitch: 49e-4, squat: 0.048, dive: 0.055, roll: 66e-4, lean: 0.081, travel: 0.072, pitchRate: 5.1, rollRate: 5.4 },
  evcompact: { pitch: 36e-4, squat: 0.031, dive: 0.036, roll: 46e-4, lean: 0.057, travel: 0.048, pitchRate: 7.4, rollRate: 8 },
  turbohatch: { pitch: 24e-4, squat: 0.023, dive: 0.028, roll: 32e-4, lean: 0.044, travel: 0.047, pitchRate: 9.8, rollRate: 10.5 },
  evtruck: { pitch: 6e-3, squat: 0.06, dive: 0.068, roll: 78e-4, lean: 0.092, travel: 0.084, pitchRate: 4.3, rollRate: 4.5 },
  luxsuv: { pitch: 44e-4, squat: 0.044, dive: 0.05, roll: 6e-3, lean: 0.074, travel: 0.07, pitchRate: 5.6, rollRate: 6 },
  supercar: { pitch: 16e-4, squat: 0.016, dive: 0.021, roll: 22e-4, lean: 0.034, travel: 0.042, pitchRate: 12.4, rollRate: 13.2 },
  gtcoupe: { pitch: 19e-4, squat: 0.019, dive: 0.024, roll: 27e-4, lean: 0.039, travel: 0.048, pitchRate: 11, rollRate: 11.8 },
  wagon: { pitch: 42e-4, squat: 0.04, dive: 0.047, roll: 52e-4, lean: 0.066, travel: 0.064, pitchRate: 6, rollRate: 6.4 },
  van: { pitch: 52e-4, squat: 0.05, dive: 0.06, roll: 72e-4, lean: 0.086, travel: 0.078, pitchRate: 4.9, rollRate: 5 }
};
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
    const g = city2.ground(wheelProbe);
    wheelHeights[i] = g;
    surfaceFit.ride += g * 0.25;
    surfaceFit.high = max(surfaceFit.high, g);
    if (i & 1) rear += g;
    else front += g;
    if (i < 2) left += g;
    else right += g;
  }
  surfaceFit.pitch = (rear - front) * 0.5 / model.wheelbase;
  surfaceFit.roll = (left - right) * 0.25 / track;
  return surfaceFit;
}
function settleWheels(c, travel, dt2) {
  const jounce = travel + 0.03, droop = travel + 0.1;
  for (let i = 0; i < 4; i++) c.wheelY[i] = damp(c.wheelY[i], clamp(wheelHeights[i] - c.y, -droop, jounce), 21, dt2);
}
function drive(c, input, city2, wet, dt2, breakPost) {
  const { model } = c;
  const hardtop = c.kind === "hardtop", compact = c.kind === "compact";
  const limo = c.kind === "limo", muscle = c.kind === "muscle" || hardtop;
  const surface = city2.surface(c);
  const lander = c.kind === "lander", beach = c.kind === "trail";
  const awd = c.kind === "crossover";
  const rainLoss = rainPenalty[c.tune.tyres] * (awd && surface === "asphalt" ? 0.71 : 1);
  const grip = surface === "sand" ? beach ? 0.824 : lander ? 0.654 : 0.46 : surface === "grass" ? lander ? 0.906 : 0.67 : surface === "water" ? 0.1 : 1;
  const traction = grip * (1 - wet * rainLoss);
  c.onRoad = surface === "asphalt";
  const rolling = surface === "sand" ? beach ? 2.16 : lander ? 3.17 : 3.9 : surface === "grass" ? lander ? 1.53 : 2.35 : surface === "water" ? 18 : 1;
  const s = abs(c.speed);
  const heavy = clamp((model.mass - 1.32) / 1.45);
  const pivot = smooth(0.1, 6, s);
  const drift = input.handbrake && s > 3;
  const spinning = (input.handbrake || input.brake > 0.62) && input.gas > 0.6 && s < 12 && c.speed >= -1 && !drift;
  c.burn = clamp(c.burn + (spinning ? dt2 * 2.1 : -dt2 * (c.throttle > 0.35 ? 1.7 : 3.1)));
  const throttle = input.gas - input.brake;
  const braking = throttle * c.speed < -0.25;
  c.throttle = damp(c.throttle, braking ? 0 : spinning ? input.gas * mix(0.42, 1, c.burn) : abs(throttle), limo ? 4.1 : compact ? 8.6 : mix(12, 6.6, heavy), dt2);
  c.brakePressure = damp(c.brakePressure, braking ? abs(throttle) : 0, braking ? mix(9.4, 5.2, heavy) : 13, dt2);
  c.brake = braking || input.handbrake || input.brake > 0 && c.speed >= 0;
  const steerRate = !input.steer || input.steer * c.steer < 0 ? 6.4 : mix(3.4, 2.35, clamp(s / 30));
  const trailing = smooth(0.18, 11, s);
  c.steer = approach(c.steer, input.steer, steerRate * dt2 * (model.steering?.input ?? 1) * (input.steer ? 1 : trailing));
  const rimLock = rackTravel(model);
  const authority = mix(1, 0.15, smooth(7, 30, s));
  const rimTarget = -c.steer * rimLock * authority;
  const sweep = mix(2.5, 1.25, clamp(s / 26));
  const recentre = !input.steer ? mix(1.9, 5.2, clamp(s / 22)) : 0;
  c.helm = approach(c.helm, rimTarget, max(sweep, recentre) * dt2);
  const lock = model.steering?.lock ?? 1;
  const gain = lock > 1 ? mix(lock, 1.02, smooth(8, 24, s)) : lock;
  const torque = muscle && !braking ? smooth(hardtop ? 0.27 : 0.36, 1, throttle) * (1 - 0.12 * c.tune.tyres) : 0;
  const launch = torque * (1 - smooth(2, 14, s));
  const slide = torque * (hardtop ? 0.82 : 1) * smooth(4, 16, s) * smooth(0.06, 0.79, abs(c.steer));
  let yawTarget = gain * (1 + slide * (0.14 + 0.23 * wet)) * c.steer * sign(c.speed) * pivot * (drift ? 2.38 : 1.65 / (1 + 105e-5 * s * s)) * mix(0.7, 1, traction);
  const tyre = abs(c.steer) * lock;
  const orbit = max(2.7, model.wheelbase / max(0.26, sin(tyre) / cos(tyre)));
  if (spinning) yawTarget += sign(c.steer) * min(1.5, s / orbit) * input.gas + sin(c.rearSpin * 0.36) * 0.2 * c.burn;
  let wash = 0, washSat = 0;
  if (!drift && s > 3.5) {
    const bite = 15.5 * model.grip * (traction * 0.55 + 0.45) * (1 + 0.05 * c.brakePressure) * (1 - (awd ? 0.04 : 0.09) * c.throttle);
    const want = abs(yawTarget * c.speed);
    if (want > bite) {
      const over = want / bite - 1;
      washSat = clamp(over * 1.6);
      wash = (want - bite) * dt2 * 0.5;
      yawTarget /= 1 + over * 0.55;
    }
  }
  const pivotRate = (model.steering?.response ?? 9) * mix(1.06, 0.88, heavy) * (0.7 + 0.3 * traction);
  c.yawRate = damp(c.yawRate, yawTarget, drift ? 5.4 : pivotRate, dt2);
  c.h = angle(c.h + (c.yawRate + c.spin) * dt2);
  c.spin = damp(c.spin, 0, c.role === "player" ? 5.1 : 2.78, dt2);
  localSpeed(c);
  const last = c.speed;
  const rev = clamp((c.rpm - 760) / 6150);
  const band = clamp(1.06 - 1.16 * sq(rev - 0.6), 0.52, 1.04);
  const power = model.power * mix(0.58, 1, clamp(c.health / 55)) * mix(0.4, 1, traction) * band * (c.shift > 0 ? 0.32 : 1) * (1 + c.burn * mix(0.55, 0.08, smooth(3, 17, s)));
  if (braking) {
    const brakes = stopping[c.tune.brakes] * (hardtop ? 1.02 : muscle ? 0.92 : awd ? 1.085 : 1);
    const press = limo ? 0.32 * abs(throttle) + 0.68 * c.brakePressure : mix(abs(throttle), c.brakePressure, 0.82);
    c.speed = approach(c.speed, 0, brakes * max(0.62, traction) * press * dt2);
  } else {
    const limit = throttle < 0 ? 13 : model.maxSpeed;
    const pedal = limo || compact ? sign(throttle) * min(c.throttle, abs(throttle)) : throttle;
    c.speed += power * (1 - launch * (0.039 + 0.09 * wet)) * pedal * (throttle < 0 ? 0.72 : 1) * clamp(1 - sq(s / limit)) * dt2;
  }
  const drag = 0.56 + 9e-3 * s + 128e-5 * s * s + (input.handbrake ? 7.7 : 0);
  const eBake = !braking && input.gas < 0.06 && c.throttle < 0.08 && s > 1 ? (1.15 + (6 - c.gear) * 0.3) * smooth(0.5, 7, s) : 0;
  c.speed = approach(c.speed, 0, (drag * rolling + eBake) * dt2);
  const arc = abs(c.steer);
  if (spinning) c.speed = damp(c.speed, input.gas * (input.handbrake ? 5.6 : mix(0.55, 3.9, arc)), 2.2, dt2);
  if (wash) c.sideSpeed -= sign(yawTarget || c.steer) * wash * 0.4;
  if (spinning) c.sideSpeed = damp(c.sideSpeed, -sign(c.steer) * min(2.7, s * 0.78 * arc), 7, dt2);
  const lateralGrip = (drift ? 1.15 : 9.7) * model.grip * traction * (1 - slide * (0.31 + 0.275 * wet)) * mix(1, 0.72, min(1, wash * 10)) * (1 - c.burn * 0.55);
  c.sideSpeed = c.role === "loose" ? approach(c.sideSpeed, 0, 8.4 * traction * dt2) : damp(c.sideSpeed, 0, max(1, lateralGrip), dt2);
  if (s < 1.5 && c.role !== "loose") c.sideSpeed = approach(c.sideSpeed, 0, 2.6 * dt2);
  c.slip = clamp((abs(c.sideSpeed) - 1.2) * 0.17 + (drift ? 0.35 : 0) + washSat * 0.3);
  const accel = (c.speed - last) / dt2;
  if (c.burn > 0.02) {
    c.slip = max(c.slip, c.burn * (spinning ? 0.95 : 0.55));
    if (spinning) c.rearSpin += (9 + 15 * input.gas) * dt2;
  }
  if (muscle) {
    const spin = launch * (2.6 + 3.4 * wet) + slide * (1.5 + 3 * wet);
    c.rearSpin += spin * dt2 / model.radius;
    c.slip = max(c.slip, clamp(spin * 0.115));
  }
  c.rearSpin = damp(c.rearSpin, 0, spinning ? 0.75 : muscle ? 3.1 : 4.6, dt2);
  const spring = suspension[c.kind];
  const terrain = wheelGround(c, city2);
  const tPitch = clamp(terrain.pitch, -0.3, 0.34), tRoll = clamp(terrain.roll, -0.34, 0.34);
  const pitchDemand = clamp(-accel * spring.pitch, -spring.squat, spring.dive);
  const rollDemand = clamp(c.yawRate * c.speed * spring.roll, -spring.lean, spring.lean);
  const stroke = (abs(pitchDemand) * model.wheelbase + abs(rollDemand) * model.width) * 0.5;
  const scale = spring.travel / max(spring.travel, stroke);
  const st = min(dt2, 0.05);
  const pT = pitchDemand * scale + tPitch, rT = rollDemand * scale + tRoll;
  c.pitchVel += ((pT - c.pitch) * sq(spring.pitchRate) - c.pitchVel * spring.pitchRate * 1.15) * st;
  c.pitch = clamp(c.pitch + c.pitchVel * st, -0.32, 0.36);
  c.rollVel += ((rT - c.roll) * sq(spring.rollRate) - c.rollVel * spring.rollRate * 1.15) * st;
  c.roll = clamp(c.roll + c.rollVel * st, -0.36, 0.36);
  setSpeed(c, c.speed, c.sideSpeed);
  c.x += c.vx * dt2;
  c.z += c.vz * dt2;
  c.wheel += c.speed * dt2 / model.radius;
  resolveWorld(c, city2, breakPost);
  if (terrain.high - c.y > 0.124 && s > 3) c.bounce = 0.07;
  if (spinning) c.bounce = max(c.bounce, c.burn * (0.013 + 0.02 * sin(c.rearSpin * 0.3)));
  c.y = damp(c.y, terrain.ride, 17, dt2);
  c.bounce = damp(c.bounce, 0, 9, dt2);
  settleWheels(c, spring.travel, dt2);
  updateMotor(c, dt2);
}

// src/sim/trails.ts
var trackLife = 56;
var trackLimit = 1792;
var cloudLimit = 512;
var Ring = class {
  constructor(limit) {
    this.limit = limit;
  }
  limit;
  pool = [];
  head = 0;
  length = 0;
  add(item) {
    this.pool[(this.head + this.length) % this.limit] = item;
    if (this.length === this.limit) this.head = (this.head + 1) % this.limit;
    else this.length++;
  }
  shift() {
    if (this.length) {
      this.length--;
      this.head = (this.head + 1) % this.limit;
    }
  }
  get(i) {
    return this.pool[(this.head + i) % this.limit];
  }
  clear() {
    this.head = this.length = 0;
  }
};
var TyreTrails = class {
  strips = new Ring(trackLimit);
  clouds = new Ring(cloudLimit);
  previous = /* @__PURE__ */ new WeakMap();
  wear = 0;
  tick = 0;
  clear() {
    this.strips.clear();
    this.clouds.clear();
    this.previous = /* @__PURE__ */ new WeakMap();
  }
  mark(prints, index, x, y, z, at, power, width) {
    const old = prints[index];
    if (!old || at - old.at > 0.14 || at < old.at || abs(old.y - y) > 0.05 || sq(x - old.x) + sq(z - old.z) > sq(2.4)) {
      prints[index] = { x, y, z, nx: 0, nz: 0, power: 0, at, along: 0 };
      return;
    }
    const dx = x - old.x, dz = z - old.z;
    const length = hypot(dx, dz);
    if (length < 0.241) return;
    let nx = -dz / length * width, nz = dx / length * width;
    if (nx * old.nx + nz * old.nz < 0) {
      nx = -nx;
      nz = -nz;
    }
    const start = old.nx || old.nz;
    this.strips.add({
      ax: old.x,
      az: old.z,
      x,
      y,
      z,
      leftX: start ? old.nx : nx,
      leftZ: start ? old.nz : nz,
      rightX: nx,
      rightZ: nz,
      start: old.power,
      end: power,
      ageAt: this.wear,
      textureAt: old.along,
      length
    });
    old.x = x;
    old.y = y;
    old.z = z;
    old.nx = nx;
    old.nz = nz;
    old.power = power;
    old.at = at;
    old.along += length;
  }
  sample(c, city2, at, wet, player) {
    const speed = hypot(c.vx, c.vz);
    const gripLoss = max(c.slip, clamp((abs(c.sideSpeed) - 1.2) * 0.17));
    const burning = "burn" in c ? c.burn : 0;
    const spun = max(gripLoss, burning * 0.94) * (1 - smooth(4.6, 12, speed));
    if (speed < 2.1 && spun < 0.12) {
      this.previous.delete(c);
      return;
    }
    const moving = smooth(2.1, 7.7, speed);
    const braking = c.brake && c.role !== "traffic" ? smooth(9, 22, abs(c.speed)) : 0;
    const rear = max(moving, spun) * max(smooth(0.18, 0.94, gripLoss), braking * 0.54, burning * 0.8);
    const front = moving * max(smooth(0.57, 1, gripLoss) * 0.34, braking * 0.71);
    const dry = 1 - smooth(0.04, 0.81, wet);
    const deposit = rear * dry > 0.015 || front * dry > 0.015;
    const bike = "spot" in c;
    const id = bike ? c.kind === "sport" ? -3 : -2 : c.id;
    const cadence = player ? spun > 0.42 ? 2 : 3 : 5;
    const emit = (this.tick + id) % cadence === 0;
    if (!deposit && this.previous.has(c)) this.previous.delete(c);
    if (!deposit && !emit) return;
    let prints = this.previous.get(c);
    if (!prints && deposit) {
      prints = [];
      this.previous.set(c, prints);
    }
    const s = sin(c.h), b = cos(c.h);
    const { width, radius, wheelbase } = c.model;
    const halfTrack = width * 0.5 - radius * 0.322;
    const point = { x: 0, z: 0 };
    for (let i = 0; i < 4; i++) {
      if (bike && i > 1) continue;
      const aft = bike ? !i : (i & 1) === 1;
      const amount = (aft ? rear : front) * dry;
      if (!aft && amount <= 0.015) continue;
      const side = i < 2 ? -1 : 1;
      const scuff = spun > 0.5 && speed < 1.3 && aft ? sin(this.tick * 1.9 + id + side * 0.7) * 0.19 : 0;
      const lateral = (bike ? (aft ? c.model.radius : c.model.nose) * 0.12 * sin(c.lean) : side * halfTrack) + scuff;
      const forward = (aft ? -0.5 : 0.5) * wheelbase;
      const x = point.x = c.x + b * lateral + s * forward;
      const z = point.z = c.z + s * lateral - b * forward;
      const ground = city2.ground(point);
      const surface = city2.surface(point);
      if (abs(c.y - ground) > 0.26 && surface !== "water") {
        if (prints) prints[i] = void 0;
        continue;
      }
      const hard = surface === "asphalt" || surface === "concrete";
      if (hard && amount > 0.015 && prints) this.mark(prints, i, x, ground, z, at, amount, bike ? aft ? 0.079 : 0.053 : radius * 0.378);
      else if (prints) prints[i] = void 0;
      if (!emit || !aft) continue;
      let medium, power;
      if (surface === "sand" || surface === "grass") {
        medium = surface;
        power = moving * (0.48 + rear * 0.52) * (1 - 0.72 * wet);
      } else if (surface === "water") {
        medium = "surf";
        power = moving;
      } else if (wet > 0.12) {
        medium = "mist";
        power = smooth(0.12, 0.88, wet) * smooth(3, 18, speed) * (0.75 + 0.25 * gripLoss);
      } else if (spun > 0.42 && speed < 9) {
        medium = "burn";
        power = rear * dry;
      } else {
        medium = "rubber";
        power = rear * dry;
      }
      if (power < 0.047) continue;
      const seed = this.tick * 17 + id * 145 + side * 43;
      const fan = (bike ? sin(seed * 17) * 0.6 : side) * (medium === "surf" ? 3.4 : medium === "mist" ? 1.65 : medium === "burn" ? 1.18 : 0.57);
      const drag = medium === "mist" ? 0.34 : 0.18;
      this.clouds.add({ x, z, y: ground + 0.097, medium, power, at, seed, vx: c.vx * drag + b * fan, vz: c.vz * drag + s * fan });
    }
  }
  update(city2, cars, target, ride, at, dt2, wet) {
    this.wear += dt2 * (1 + wet * 9);
    this.tick++;
    while (this.strips.length && this.wear - this.strips.get(0).ageAt > trackLife) this.strips.shift();
    while (this.clouds.length && at - this.clouds.get(0).at > 3.24) this.clouds.shift();
    for (const c of cars) {
      if (c === ride || c.role === "parked" || distSq(c, target) > sq(59)) continue;
      if (c.role === "traffic" && (wet <= 0.12 || (this.tick + c.id) % 5 !== 0)) continue;
      this.sample(c, city2, at, wet, false);
    }
    if (ride) this.sample(ride, city2, at, wet, true);
  }
};

// tools/probe/burnout-probe.ts
var city = { surface: () => "asphalt", ground: () => 0, grid: { query: () => [] } };
var dt = 1 / 60;
var sin2 = Math.sin;
var cos2 = Math.cos;
var run = (kind, label, plan) => {
  const c = car(1, { x: 0, z: 0, h: 0 }, kind, 255, "player");
  const trails = new TyreTrails();
  setSpeed(c, 0);
  let t = 0, clouds = 0, strips = 0;
  const rows = [];
  const corners = {};
  const newest = (ring) => ring.length ? ring.get(ring.length - 1) : null;
  for (const step of plan) {
    const frames = Math.round(step.secs / dt);
    for (let i = 0; i < frames; i++) {
      t += dt;
      drive(c, { ...neutral, ...step.inp }, city, 0, dt);
      trails.update(city, [c], { x: 0, z: 0 }, c, t, dt, 0);
      if (newest(trails.clouds)?.at === t) clouds++;
      if (newest(trails.strips)?.ageAt === trails.wear) strips++;
      const s = sin2(c.h), co = cos2(c.h);
      for (let k = 0; k < trails.clouds.length; k++) {
        const e = trails.clouds.get(k);
        if (e.at !== t) continue;
        const f = (e.x - c.x) * s - (e.z - c.z) * co, side = (e.x - c.x) * co + (e.z - c.z) * s;
        const key = (f < -0.5 ? "rear" : f > 0.5 ? "front" : "mid") + "/" + (side < 0 ? "left" : "right") + "@" + e.medium;
        corners[key] = (corners[key] ?? 0) + 1;
      }
    }
    rows.push((step.note ?? "input " + JSON.stringify(step.inp)) + " -> t=" + t.toFixed(2) + " burn=" + c.burn.toFixed(2) + " speed=" + c.speed.toFixed(2) + " slip=" + c.slip.toFixed(2) + " rearSpin=" + c.rearSpin.toFixed(1) + " rpm=" + c.rpm.toFixed(0) + " yaw=" + c.yawRate.toFixed(2) + " heading=" + (c.h * 180 / Math.PI).toFixed(0) + " smokeFrames=" + clouds + " rubberFrames=" + strips);
  }
  console.log("=== " + label + " (" + kind + ")");
  console.log(rows.join("\n"));
  console.log("--- " + label + " emissions", JSON.stringify(corners));
  return { c, trails };
};
var axles = ({ c, trails }, label) => {
  const buckets = {};
  for (let i = 0; i < trails.clouds.length; i++) {
    const e = trails.clouds.get(i);
    const f = (e.x - c.x) * Math.sin(c.h) - (e.z - c.z) * Math.cos(c.h);
    const side = (e.x - c.x) * Math.cos(c.h) + (e.z - c.z) * Math.sin(c.h);
    const key = (f < -0.6 ? "rear" : f > 0.6 ? "front" : "middle") + "/" + (side < 0 ? "left" : "right");
    buckets[key] = (buckets[key] ?? 0) + 1;
    buckets["@" + e.medium] = (buckets["@" + e.medium] ?? 0) + 1;
  }
  console.log("=== " + label + " smoke by corner", JSON.stringify(buckets));
};
axles(run("muscle", "where does the smoke come from", [
  { inp: { gas: 1, brake: 1 }, secs: 2.5, note: "hold W+S" }
]), "pedal burnout");
axles(run("cabrio", "rolling skid keeps four wheels honest", [
  { inp: { gas: 1 }, secs: 2, note: "W only" },
  { inp: { gas: 1, steer: 1 }, secs: 1.5, note: "W+D at speed" }
]), "corner slide");
run("muscle", "pedal burnout then launch", [
  { inp: { gas: 1, brake: 1 }, secs: 2.5, note: "hold W+S" },
  { inp: { gas: 1 }, secs: 1, note: "release brake" },
  { inp: { gas: 1 }, secs: 2, note: "drive on" }
]);
run("cabrio", "pedal burnout then launch", [
  { inp: { gas: 1, brake: 1 }, secs: 2.5, note: "hold W+S" },
  { inp: { gas: 1 }, secs: 1, note: "release brake" }
]);
axles(run("muscle", "full lock donut", [
  { inp: { gas: 1, brake: 1 }, secs: 1, note: "settle" },
  { inp: { gas: 1, brake: 1, steer: 1 }, secs: 3, note: "W+S+D" }
]), "full lock donut");
run("muscle", "handbrake start still drifts", [
  { inp: { gas: 1, handbrake: true }, secs: 1, note: "W+Space" },
  { inp: { gas: 1, handbrake: true }, secs: 2, note: "W+Space held" }
]);
run("muscle", "plain launch for comparison", [
  { inp: { gas: 1 }, secs: 2, note: "W only" }
]);
run("muscle", "brake only", [{ inp: { brake: 1 }, secs: 2, note: "S only" }]);
run("muscle", "part-throttle against part-brake", [{ inp: { gas: 0.5, brake: 0.5 }, secs: 2, note: "half and half" }]);
{
  const c = car(1, { x: 0, z: 0, h: 0 }, "muscle", 255, "player");
  for (let i = 0; i < 180; i++) drive(c, { ...neutral, gas: 1, brake: 1 }, city, 0, dt);
  console.log("=== straight burnout, 3s of travel from the mark", Math.hypot(c.x, c.z).toFixed(2) + " m");
}
{
  const c = car(1, { x: 0, z: 0, h: 0 }, "muscle", 255, "player");
  for (let i = 0; i < 90; i++) drive(c, { ...neutral, gas: 1, brake: 1 }, city, 0, dt);
  let lo = 9, hi = 0, turns = 0, prev = c.h;
  for (let i = 0; i < 300; i++) {
    drive(c, { ...neutral, gas: 1, brake: 1, steer: 1 }, city, 0, dt);
    const r = Math.hypot(c.x, c.z);
    if (i > 60) {
      lo = Math.min(lo, r);
      hi = Math.max(hi, r);
    }
    const d = c.h - prev;
    turns += Math.abs(d) > 2 ? d - (d > 0 ? 6.283 : -6.283) : d;
    prev = c.h;
  }
  console.log(
    "=== full lock donut, 5s band from the pivot",
    lo.toFixed(1) + "-" + hi.toFixed(1) + " m,",
    (turns / 6.283).toFixed(2) + " laps, speed " + c.speed.toFixed(2) + " yaw " + c.yawRate.toFixed(2)
  );
}
for (const kind of ["hatch", "sedan", "supercar"]) {
  const c = car(1, { x: 0, z: 0, h: 0 }, kind, 255, "player");
  for (let i = 0; i < 90; i++) drive(c, { ...neutral, gas: 1, brake: 1 }, city, 0, dt);
  let lo = 9, hi = 0;
  for (let i = 0; i < 300; i++) {
    drive(c, { ...neutral, gas: 1, brake: 1, steer: 1 }, city, 0, dt);
    const r = Math.hypot(c.x, c.z);
    if (i > 60) {
      lo = Math.min(lo, r);
      hi = Math.max(hi, r);
    }
  }
  console.log("=== " + kind + " donut band", lo.toFixed(1) + "-" + hi.toFixed(1) + " m, yaw " + c.yawRate.toFixed(2) + " slip " + c.slip.toFixed(2) + " smoke-ish " + (c.burn * c.slip).toFixed(2));
}
{
  const c = car(1, { x: 0, z: 0, h: 0 }, "muscle", 255, "player");
  for (let i = 0; i < 120; i++) drive(c, { ...neutral, gas: 1, brake: 1 }, city, 1, dt);
  console.log("=== wet burnout burn", c.burn.toFixed(2), "speed", c.speed.toFixed(2), "rearSpin", c.rearSpin.toFixed(1));
}
