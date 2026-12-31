// src/core/math.ts
var PI = Math.PI;
var TAU = PI * 2;
var DEG = PI / 180;
var { sin, cos, abs, min, max, sqrt, hypot, floor, ceil, round, sign } = Math;
var clamp = (v, a = 0, b = 1) => min(b, max(a, v));
var mix = (a, b, t2) => a + (b - a) * t2;
var approach = (a, b, step) => a + clamp(b - a, -step, step);
var smooth = (a, b, x) => {
  const t2 = clamp((x - a) / (b - a));
  return t2 * t2 * (3 - 2 * t2);
};
var damp = (a, b, rate, dt) => mix(a, b, 1 - Math.exp(-rate * dt));
var sq = (n) => n * n;
var distSq = (a, b) => sq(a.x - b.x) + sq(a.z - b.z);
var mod = (n, m) => (n % m + m) % m;
var angle = (a) => mod(a + PI, TAU) - PI;
var translate = (p, h, f, r = 0) => ({
  x: p.x + sin(h) * f + cos(h) * r,
  z: p.z - cos(h) * f + sin(h) * r
});

// src/sim/parts.ts
var PART = ["bumperF", "bumperR", "mirrorL", "mirrorR", "headL", "headR", "tailL", "tailR", "spoiler"];
var partCount = PART.length;
var intactParts = () => new Uint8Array(partCount);
var intactHang = () => new Float32Array(2);

// src/sim/damage.ts
var intact = () => [0, 0, 0, 0, 0, 0];
function recordStrike(c2, speed, nx, nz, offset, cosmetic = false) {
  if (speed <= c2.impact) return;
  c2.impact = speed;
  c2.cosmeticImpact = cosmetic;
  const r = 0.49 * c2.model.width;
  c2.strikeSide = (cos(c2.h) * nx + sin(c2.h) * nz) * r;
  c2.strikeFront = offset + (sin(c2.h) * nx - cos(c2.h) * nz) * r;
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
    parts: intactParts(),
    partRev: 0,
    partTimer: 0,
    hang: intactHang(),
    hangVel: intactHang(),
    hangSpeed: 0
  };
}
function localSpeed(c2) {
  c2.speed = c2.vx * sin(c2.h) - c2.vz * cos(c2.h);
  c2.sideSpeed = c2.vx * cos(c2.h) + c2.vz * sin(c2.h);
}
function setSpeed(c2, speed, side = 0) {
  c2.speed = speed;
  c2.sideSpeed = side;
  c2.vx = sin(c2.h) * speed + cos(c2.h) * side;
  c2.vz = -cos(c2.h) * speed + sin(c2.h) * side;
}
var roadRatios = [0.228, 0.363, 0.526, 0.693, 0.86, 1.05];
var commuterRatios = [0.197, 0.326, 0.47, 0.627, 0.802, 1.13];
function updateMotor(c2, dt) {
  c2.shift = max(0, c2.shift - dt);
  const s = abs(c2.speed);
  const fraction = s / c2.model.maxSpeed;
  const ranges = c2.kind === "compact" ? commuterRatios : roadRatios;
  if (!c2.shift) {
    if (c2.gear < 6 && fraction > ranges[c2.gear - 1] * (0.79 + 0.19 * c2.throttle)) {
      c2.gear++;
      c2.shift = 0.16;
    }
    if (c2.gear > 1 && fraction < ranges[c2.gear - 2] * 0.7) {
      c2.gear--;
      c2.shift = 0.136;
    }
  }
  const ratio = c2.speed < -0.1 ? clamp(s / 14) : clamp(fraction / ranges[c2.gear - 1]);
  const revs = 797 + ratio * 4740 + 526 * c2.throttle + 543 * c2.slip + 2450 * c2.burn;
  c2.rpm = damp(c2.rpm, revs, c2.shift ? 16 : 9, dt);
}
var near = [];
var offsets = [-1, 0, 1];
var stretched = [-1, -2 / 3, -1 / 3, 0, 1 / 3, 2 / 3, 1];
var bodySamples = (c2) => c2.model.length > 6 ? stretched : offsets;
var carDisc = (c2) => c2.model.width * 0.49;
var discOffset = (c2) => c2.model.length * 0.5 - carDisc(c2);
function pushSolid(c2, hit, offset) {
  const { nx, nz, depth } = hit;
  c2.x += nx * depth;
  c2.z += nz * depth;
  const speed = -(c2.vx * nx + c2.vz * nz);
  if (speed <= 0) return;
  const e = clamp(0.3 - speed * 0.016, 0.02, 0.3);
  const impulse = speed * (1 + e);
  c2.vx += nx * impulse;
  c2.vz += nz * impulse;
  const tx = -nz, tz = nx;
  const slide = c2.vx * tx + c2.vz * tz;
  const jt = clamp(slide * 0.42, -0.5 * impulse, 0.5 * impulse);
  c2.vx -= tx * jt;
  c2.vz -= tz * jt;
  c2.bounce = max(c2.bounce, min(0.26, speed * 0.011));
  c2.yawRate += clamp((nx * cos(c2.h) + nz * sin(c2.h)) * offset * speed * 0.053, -1.4, 1.4);
  recordStrike(c2, speed, -nx, -nz, offset);
}
function resolveWorld(c2, city2, breakPost) {
  const r = carDisc(c2), off = discOffset(c2);
  const solids = city2.grid.query(c2.x, c2.z, c2.model.length + 0.4, c2.model.length + 0.4, near);
  if (solids.length) for (let k = 0; k < 2; k++) {
    let moved = false;
    for (const offset of bodySamples(c2)) {
      const p = translate(c2, c2.h, offset * off);
      for (let i = 0; i < solids.length; i++) {
        const s = solids[i];
        if (s.top <= c2.y + 0.17 || (s.bottom ?? -1) > c2.y + c2.model.height) continue;
        const hit = circleVsSolid(p, r, s);
        if (hit) {
          if (breakPost && s.type === "bollard") {
            const closing = -(hit.nx * c2.vx + hit.nz * c2.vz);
            if (closing > 4.2 && breakPost(s, Math.atan2(c2.vx, -c2.vz), closing)) {
              solids.splice(i--, 1);
              recordStrike(c2, min(10, 2.7 + closing * 0.17), -hit.nx, -hit.nz, offset * off);
              const retained = 1 - min(0.23, (1.16 + closing * 0.031) / hypot(c2.vx, c2.vz));
              c2.vx *= retained;
              c2.vz *= retained;
              continue;
            }
          }
          pushSolid(c2, hit, offset * off);
          p.x += hit.nx * hit.depth;
          p.z += hit.nz * hit.depth;
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  localSpeed(c2);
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
function wheelGround(c2, city2) {
  const { model } = c2;
  const hw = model.wheelbase * 0.5;
  const track = model.width * 0.5 - model.radius * 0.322;
  const s = sin(c2.h), co = cos(c2.h);
  let front = 0, rear = 0, left = 0, right = 0;
  surfaceFit.ride = surfaceFit.high = 0;
  for (let i = 0; i < 4; i++) {
    const side = i < 2 ? -1 : 1, axle = i & 1 ? hw : -hw;
    wheelProbe.x = c2.x + side * track * co - axle * s;
    wheelProbe.z = c2.z + side * track * s + axle * co;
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
function settleWheels(c2, travel, dt) {
  const jounce = travel + 0.03, droop = travel + 0.1;
  for (let i = 0; i < 4; i++) c2.wheelY[i] = damp(c2.wheelY[i], clamp(wheelHeights[i] - c2.y, -droop, jounce), 21, dt);
}
function drive(c2, input, city2, wet, dt, breakPost) {
  const { model } = c2;
  const hardtop = c2.kind === "hardtop", compact = c2.kind === "compact";
  const limo = c2.kind === "limo", muscle = c2.kind === "muscle" || hardtop;
  const surface = city2.surface(c2);
  const lander = c2.kind === "lander", beach = c2.kind === "trail";
  const awd = c2.kind === "crossover";
  const rainLoss = rainPenalty[c2.tune.tyres] * (awd && surface === "asphalt" ? 0.71 : 1);
  const grip = surface === "sand" ? beach ? 0.824 : lander ? 0.654 : 0.46 : surface === "grass" ? lander ? 0.906 : 0.67 : surface === "water" ? 0.1 : 1;
  const traction = grip * (1 - wet * rainLoss);
  c2.onRoad = surface === "asphalt";
  const rolling = surface === "sand" ? beach ? 2.16 : lander ? 3.17 : 3.9 : surface === "grass" ? lander ? 1.53 : 2.35 : surface === "water" ? 18 : 1;
  const s = abs(c2.speed);
  const heavy = clamp((model.mass - 1.32) / 1.45);
  const pivot = smooth(0.1, 6, s);
  const drift = input.handbrake && s > 3;
  const spinning = (input.handbrake || input.brake > 0.62) && input.gas > 0.6 && s < 12 && c2.speed >= -1 && !drift;
  c2.burn = clamp(c2.burn + (spinning ? dt * 2.1 : -dt * (c2.throttle > 0.35 ? 1.7 : 3.1)));
  const throttle = input.gas - input.brake;
  const braking = throttle * c2.speed < -0.25;
  c2.throttle = damp(c2.throttle, braking ? 0 : spinning ? input.gas * mix(0.42, 1, c2.burn) : abs(throttle), limo ? 4.1 : compact ? 8.6 : mix(12, 6.6, heavy), dt);
  c2.brakePressure = damp(c2.brakePressure, braking ? abs(throttle) : 0, braking ? mix(9.4, 5.2, heavy) : 13, dt);
  c2.brake = braking || input.handbrake || input.brake > 0 && c2.speed >= 0;
  const steerRate = !input.steer || input.steer * c2.steer < 0 ? 6.4 : mix(3.4, 2.35, clamp(s / 30));
  const trailing = smooth(0.18, 11, s);
  c2.steer = approach(c2.steer, input.steer, steerRate * dt * (model.steering?.input ?? 1) * (input.steer ? 1 : trailing));
  const rimLock = rackTravel(model);
  const authority = mix(1, 0.15, smooth(7, 30, s));
  const rimTarget = -c2.steer * rimLock * authority;
  const sweep = mix(2.5, 1.25, clamp(s / 26));
  const recentre = !input.steer ? mix(1.9, 5.2, clamp(s / 22)) : 0;
  c2.helm = approach(c2.helm, rimTarget, max(sweep, recentre) * dt);
  const lock = model.steering?.lock ?? 1;
  const gain = lock > 1 ? mix(lock, 1.02, smooth(8, 24, s)) : lock;
  const torque = muscle && !braking ? smooth(hardtop ? 0.27 : 0.36, 1, throttle) * (1 - 0.12 * c2.tune.tyres) : 0;
  const launch = torque * (1 - smooth(2, 14, s));
  const slide = torque * (hardtop ? 0.82 : 1) * smooth(4, 16, s) * smooth(0.06, 0.79, abs(c2.steer));
  let yawTarget = gain * (1 + slide * (0.14 + 0.23 * wet)) * c2.steer * sign(c2.speed) * pivot * (drift ? 2.38 : 1.65 / (1 + 105e-5 * s * s)) * mix(0.7, 1, traction);
  if (spinning) yawTarget += c2.steer * 1.35 * input.gas * smooth(0.15, 3.4, s + c2.burn * 2.6);
  let wash = 0, washSat = 0;
  if (!drift && s > 3.5) {
    const bite = 15.5 * model.grip * (traction * 0.55 + 0.45) * (1 + 0.05 * c2.brakePressure) * (1 - (awd ? 0.04 : 0.09) * c2.throttle);
    const want = abs(yawTarget * c2.speed);
    if (want > bite) {
      const over = want / bite - 1;
      washSat = clamp(over * 1.6);
      wash = (want - bite) * dt * 0.5;
      yawTarget /= 1 + over * 0.55;
    }
  }
  const pivotRate = (model.steering?.response ?? 9) * mix(1.06, 0.88, heavy) * (0.7 + 0.3 * traction);
  c2.yawRate = damp(c2.yawRate, yawTarget, drift ? 5.4 : pivotRate, dt);
  c2.h = angle(c2.h + (c2.yawRate + c2.spin) * dt);
  c2.spin = damp(c2.spin, 0, c2.role === "player" ? 5.1 : 2.78, dt);
  localSpeed(c2);
  const last = c2.speed;
  const rev = clamp((c2.rpm - 760) / 6150);
  const band = clamp(1.06 - 1.16 * sq(rev - 0.6), 0.52, 1.04);
  const power = model.power * mix(0.58, 1, clamp(c2.health / 55)) * mix(0.4, 1, traction) * band * (c2.shift > 0 ? 0.32 : 1) * (1 + c2.burn * mix(0.55, 0.08, smooth(3, 17, s)));
  if (braking) {
    const brakes = stopping[c2.tune.brakes] * (hardtop ? 1.02 : muscle ? 0.92 : awd ? 1.085 : 1);
    const press = limo ? 0.32 * abs(throttle) + 0.68 * c2.brakePressure : mix(abs(throttle), c2.brakePressure, 0.82);
    c2.speed = approach(c2.speed, 0, brakes * max(0.62, traction) * press * dt);
  } else {
    const limit = throttle < 0 ? 13 : model.maxSpeed;
    const pedal = limo || compact ? sign(throttle) * min(c2.throttle, abs(throttle)) : throttle;
    c2.speed += power * (1 - launch * (0.039 + 0.09 * wet)) * pedal * (throttle < 0 ? 0.72 : 1) * clamp(1 - sq(s / limit)) * dt;
  }
  const drag = 0.56 + 9e-3 * s + 128e-5 * s * s + (input.handbrake ? 7.7 : 0);
  const eBake = !braking && input.gas < 0.06 && c2.throttle < 0.08 && s > 1 ? (1.15 + (6 - c2.gear) * 0.3) * smooth(0.5, 7, s) : 0;
  c2.speed = approach(c2.speed, 0, (drag * rolling + eBake) * dt);
  if (spinning) c2.speed = damp(c2.speed, input.gas * (input.handbrake ? 5.6 : 1.35), 1.35, dt);
  if (wash) c2.sideSpeed -= sign(yawTarget || c2.steer) * wash * 0.4;
  const lateralGrip = (drift ? 1.15 : 9.7) * model.grip * traction * (1 - slide * (0.31 + 0.275 * wet)) * mix(1, 0.72, min(1, wash * 10)) * (1 - c2.burn * 0.55);
  c2.sideSpeed = c2.role === "loose" ? approach(c2.sideSpeed, 0, 8.4 * traction * dt) : damp(c2.sideSpeed, 0, max(1, lateralGrip), dt);
  if (s < 1.5 && c2.role !== "loose") c2.sideSpeed = approach(c2.sideSpeed, 0, 2.6 * dt);
  c2.slip = clamp((abs(c2.sideSpeed) - 1.2) * 0.17 + (drift ? 0.35 : 0) + washSat * 0.3);
  const accel = (c2.speed - last) / dt;
  if (c2.burn > 0.02) {
    c2.slip = max(c2.slip, c2.burn * (spinning ? 0.95 : 0.55));
    if (spinning) c2.rearSpin += (9 + 15 * input.gas) * dt;
  }
  if (muscle) {
    const spin = launch * (2.6 + 3.4 * wet) + slide * (1.5 + 3 * wet);
    c2.rearSpin += spin * dt / model.radius;
    c2.slip = max(c2.slip, clamp(spin * 0.115));
  }
  c2.rearSpin = damp(c2.rearSpin, 0, spinning ? 0.75 : muscle ? 3.1 : 4.6, dt);
  const spring = suspension[c2.kind];
  const terrain = wheelGround(c2, city2);
  const tPitch = clamp(terrain.pitch, -0.3, 0.34), tRoll = clamp(terrain.roll, -0.34, 0.34);
  const pitchDemand = clamp(-accel * spring.pitch, -spring.squat, spring.dive);
  const rollDemand = clamp(c2.yawRate * c2.speed * spring.roll, -spring.lean, spring.lean);
  const stroke = (abs(pitchDemand) * model.wheelbase + abs(rollDemand) * model.width) * 0.5;
  const scale = spring.travel / max(spring.travel, stroke);
  const st = min(dt, 0.05);
  const pT = pitchDemand * scale + tPitch, rT = rollDemand * scale + tRoll;
  c2.pitchVel += ((pT - c2.pitch) * sq(spring.pitchRate) - c2.pitchVel * spring.pitchRate * 1.15) * st;
  c2.pitch = clamp(c2.pitch + c2.pitchVel * st, -0.32, 0.36);
  c2.rollVel += ((rT - c2.roll) * sq(spring.rollRate) - c2.rollVel * spring.rollRate * 1.15) * st;
  c2.roll = clamp(c2.roll + c2.rollVel * st, -0.36, 0.36);
  setSpeed(c2, c2.speed, c2.sideSpeed);
  c2.x += c2.vx * dt;
  c2.z += c2.vz * dt;
  c2.wheel += c2.speed * dt / model.radius;
  resolveWorld(c2, city2, breakPost);
  if (terrain.high - c2.y > 0.124 && s > 3) c2.bounce = 0.07;
  c2.y = damp(c2.y, terrain.ride, 17, dt);
  c2.bounce = damp(c2.bounce, 0, 9, dt);
  settleWheels(c2, spring.travel, dt);
  updateMotor(c2, dt);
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
  sample(c2, city2, at, wet, player) {
    const speed = hypot(c2.vx, c2.vz);
    const gripLoss = max(c2.slip, clamp((abs(c2.sideSpeed) - 1.2) * 0.17));
    const spun = gripLoss * (1 - smooth(1.6, 4.6, speed));
    if (speed < 2.1 && spun < 0.12) {
      this.previous.delete(c2);
      return;
    }
    const moving = max(smooth(2.1, 7.7, speed), spun);
    const braking = c2.brake && c2.role !== "traffic" ? smooth(9, 22, abs(c2.speed)) : 0;
    const rear = moving * max(smooth(0.18, 0.94, gripLoss), braking * 0.54);
    const front = moving * max(smooth(0.57, 1, gripLoss) * 0.34, braking * 0.71);
    const dry = 1 - smooth(0.04, 0.81, wet);
    const deposit = rear * dry > 0.015 || front * dry > 0.015;
    const bike = "spot" in c2;
    const id = bike ? c2.kind === "sport" ? -3 : -2 : c2.id;
    const emit = (this.tick + id) % (player ? 3 : 5) === 0;
    if (!deposit && this.previous.has(c2)) this.previous.delete(c2);
    if (!deposit && !emit) return;
    let prints = this.previous.get(c2);
    if (!prints && deposit) {
      prints = [];
      this.previous.set(c2, prints);
    }
    const s = sin(c2.h), b = cos(c2.h);
    const { width, radius, wheelbase } = c2.model;
    const halfTrack = width * 0.5 - radius * 0.322;
    const point = { x: 0, z: 0 };
    for (let i = 0; i < 4; i++) {
      if (bike && i % 2) continue;
      const aft = i < 2;
      const amount = (aft ? rear : front) * dry;
      if (amount <= 0.015 && !aft) break;
      const side = i % 2 ? 1 : -1;
      const lateral = bike ? (aft ? c2.model.radius : c2.model.nose) * 0.12 * sin(c2.lean) : side * halfTrack;
      const forward = (aft ? -0.5 : 0.5) * wheelbase;
      const x = point.x = c2.x + b * lateral + s * forward;
      const z = point.z = c2.z + s * lateral - b * forward;
      const ground = city2.ground(point);
      const surface = city2.surface(point);
      if (abs(c2.y - ground) > 0.26 && surface !== "water") {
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
      } else {
        medium = "rubber";
        power = rear * dry;
      }
      if (power < 0.047) continue;
      const seed = this.tick * 17 + id * 145 + side * 43;
      const fan = (bike ? sin(seed * 17) * 0.6 : side) * (medium === "surf" ? 3.4 : medium === "mist" ? 1.65 : 0.57);
      const drag = medium === "mist" ? 0.34 : 0.18;
      this.clouds.add({ x, z, y: ground + 0.097, medium, power, at, seed, vx: c2.vx * drag + b * fan, vz: c2.vz * drag + s * fan });
    }
  }
  update(city2, cars, target, ride, at, dt, wet) {
    this.wear += dt * (1 + wet * 9);
    this.tick++;
    while (this.strips.length && this.wear - this.strips.get(0).ageAt > trackLife) this.strips.shift();
    while (this.clouds.length && at - this.clouds.get(0).at > 1.54) this.clouds.shift();
    for (const c2 of cars) {
      if (c2 === ride || c2.role === "parked" || distSq(c2, target) > sq(59)) continue;
      if (c2.role === "traffic" && (wet <= 0.12 || (this.tick + c2.id) % 5 !== 0)) continue;
      this.sample(c2, city2, at, wet, false);
    }
    if (ride) this.sample(ride, city2, at, wet, true);
  }
};

// tools/probe/spin-dbg.ts
var city = { surface: () => "asphalt", ground: () => 0, grid: { query: () => [] } };
var c = car(1, { x: 0, z: 0, h: 0 }, "muscle", 255, "player");
var trails = new TyreTrails();
setSpeed(c, 0);
var t = 0;
for (let i = 0; i < 160; i++) {
  t += 1 / 60;
  drive(c, { ...neutral, gas: 1, brake: 1 }, city, 0, 1 / 60);
  if (Number.isNaN(c.rearSpin)) {
    console.log("NaN at frame", i, "speed", c.speed, "slip", c.slip, "burn", c.burn, "yawRate", c.yawRate, "side", c.sideSpeed);
    break;
  }
  if (i % 40 === 0) console.log(i, c.rearSpin.toFixed(2), c.speed.toFixed(2));
  trails.update(city, [c], { x: 0, z: 0 }, c, t, 1 / 60, 0);
}
console.log("final", c.rearSpin);
