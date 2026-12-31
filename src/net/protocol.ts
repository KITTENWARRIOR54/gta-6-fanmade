import { angle, clamp, hypot, mix, mixAngle } from '../core/math'
import type { Game } from '../sim/game'
import { models } from '../sim/vehicle'
import type { CarKind } from '../sim/vehicle'
import { tops, shorts } from '../sim/outfit'

/**
 * Wire format for Ember Shores multiplayer.
 *
 * GitHub Pages serving is static-only, so there is no game server to keep
 * state. Each client is authoritative for its own player and streams a
 * small `Snapshot` ~15x per second; everyone else interpolates between
 * snapshots. Traffic, cops, jobs and the crowd stay simulated locally on
 * each machine — only the players themselves are networked.
 */

export type PlayerMode = 'foot' | 'car' | 'bike' | 'heli' | 'surf'

export interface Snapshot {
  v: 1
  mode: PlayerMode
  x: number; y: number; z: number; h: number
  vx: number; vy: number; vz: number
  speed: number
  stride: number
  swimming?: boolean
  grounded?: boolean
  /** car */
  kind?: CarKind
  color?: number
  steer?: number
  wheel?: number
  brake?: boolean
  roll?: number
  pitch?: number
  /** bike */
  bikeKind?: 'cruiser' | 'sport'
  bikeColour?: number
  lean?: number
  /** heli */
  bank?: number
  rotor?: number
  fan?: number
  rpm?: number
  /** surf */
  spin?: number
  mph?: number
  clock?: number
  /** sync v2: ordering, sender clock, and the sender's live pose/action state */
  seq?: number
  t?: number
  helm?: number
  focus?: number
  item?: string
  horn?: boolean
  top?: string
  shorts?: string
  female?: boolean
  pilotSide?: number
  turn?: number
  /** Passenger seats: seat index (0 front right, 1.. rear bench) and the id
   * of the driver whose car this player is riding in. Absent while driving. */
  seat?: number
  rideBy?: string
  /** combat v3: health, latest shot (fireSeq/aim point/origin), addressed damage */
  hp?: number
  fireSeq?: number
  fx?: number; fy?: number; fz?: number
  ox?: number; oy?: number; oz?: number
  dmgId?: string
  dmgSeq?: number
  dmgAmt?: number
  /** Server stamps (public-server transport): server receive time + tick. */
  st?: number
  tick?: number
}

export interface TimedSnapshot { at: number; snap: Snapshot }

export const PLAYER_COLORS = [
  0xff5e7a, 0x37c8ff, 0xffb02e, 0x2fe6a8, 0xb47aff, 0xff8a3d,
  0x4dd0e1, 0xf2e14c, 0x7ee787, 0xff6b9d, 0x6ea8ff, 0xe8e3d3,
] as const

export function colorForId(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  return PLAYER_COLORS[Math.abs(h) % PLAYER_COLORS.length]
}

export const MAX_PLAYERS = 12
const MODES: PlayerMode[] = ['foot', 'car', 'bike', 'heli', 'surf']
const NUM_FIELDS = [
  'x', 'y', 'z', 'h', 'vx', 'vy', 'vz', 'speed', 'stride',
  'color', 'steer', 'wheel', 'roll', 'pitch', 'lean', 'bank', 'rotor', 'fan', 'rpm', 'spin', 'mph', 'clock',
  'helm', 'focus', 'turn', 'hp',
] as const

const num = (v: unknown, lo: number, hi: number, fallback = 0) =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback

/** Validate an untrusted snapshot from a peer. Returns null to drop it. */
export function sanitizeSnapshot(raw: unknown): Snapshot | null {
  if (!raw || typeof raw !== 'object') return null
  const s = raw as Record<string, unknown>
  if (s.v !== 1 || !MODES.includes(s.mode as PlayerMode)) return null
  const snap: Snapshot = {
    v: 1,
    mode: s.mode as PlayerMode,
    x: num(s.x, -500, 2000), y: num(s.y, -20, 400), z: num(s.z, -1000, 1200), h: num(s.h, -20, 20),
    vx: num(s.vx, -120, 120), vy: num(s.vy, -80, 80), vz: num(s.vz, -120, 120),
    speed: num(s.speed, 0, 120), stride: num(s.stride, -10000, 10000),
    swimming: s.swimming === true, grounded: s.grounded !== false,
  }
  for (const f of NUM_FIELDS) {
    if (f in s && !(f in snap)) (snap as unknown as Record<string, unknown>)[f] = num(s[f], -10000, 10000)
  }
  if (typeof s.kind === 'string' && Object.hasOwn(models, s.kind)) snap.kind = s.kind as CarKind
  if (snap.mode === 'car' && !snap.kind) return null
  if (s.bikeKind === 'cruiser' || s.bikeKind === 'sport') snap.bikeKind = s.bikeKind
  if (typeof s.bikeColour === 'number') snap.bikeColour = clamp(Math.round(s.bikeColour), 0, 3)
  snap.brake = s.brake === true
  if (typeof s.seq === 'number' && Number.isFinite(s.seq)) snap.seq = Math.floor(clamp(s.seq, 0, 2147483647))
  if (typeof s.t === 'number' && Number.isFinite(s.t)) snap.t = clamp(s.t, 0, 1e9)
  snap.horn = s.horn === true
  snap.female = s.female === true
  if (typeof s.item === 'string') snap.item = s.item.slice(0, 16)
  if (typeof s.top === 'string' && tops.some(t => t.id === s.top)) snap.top = s.top
  if (typeof s.shorts === 'string' && shorts.some(t => t.id === s.shorts)) snap.shorts = s.shorts
  if (typeof s.pilotSide === 'number') snap.pilotSide = s.pilotSide < 0 ? -1 : 1
  if (typeof s.seat === 'number' && Number.isFinite(s.seat)) snap.seat = Math.floor(clamp(s.seat, 0, 7))
  if (typeof s.rideBy === 'string' && s.rideBy.length) snap.rideBy = s.rideBy.slice(0, 80)
  if (typeof s.fireSeq === 'number' && Number.isFinite(s.fireSeq)) snap.fireSeq = Math.floor(clamp(s.fireSeq, 0, 2147483647))
  if (typeof s.dmgSeq === 'number' && Number.isFinite(s.dmgSeq)) snap.dmgSeq = Math.floor(clamp(s.dmgSeq, 0, 2147483647))
  if (typeof s.dmgAmt === 'number') snap.dmgAmt = clamp(s.dmgAmt, 0, 1000)
  if (typeof s.st === 'number' && Number.isFinite(s.st)) snap.st = clamp(s.st, 0, 4e12)
  if (typeof s.tick === 'number' && Number.isFinite(s.tick)) snap.tick = Math.floor(clamp(s.tick, 0, 2147483647))
  if (typeof s.dmgId === 'string') snap.dmgId = s.dmgId.slice(0, 80)
  for (const f of ['fx', 'ox'] as const) if (typeof s[f] === 'number') snap[f] = num(s[f], -500, 2000)
  for (const f of ['fz', 'oz'] as const) if (typeof s[f] === 'number') snap[f] = num(s[f], -1000, 1200)
  for (const f of ['fy', 'oy'] as const) if (typeof s[f] === 'number') snap[f] = num(s[f], -20, 400)
  return snap
}

/**
 * Sample a snapshot buffer at `renderAt` (ms, local clock). Interpolates
 * between the bracketing snapshots, extrapolates briefly past the newest
 * one using its velocity, and snaps across teleports (>30 m) or mode changes.
 */
export function sampleSnapshots(list: readonly TimedSnapshot[], renderAt: number): Snapshot | null {
  if (!list.length) return null
  const first = list[0]
  if (renderAt <= first.at) return first.snap
  const last = list[list.length - 1]
  if (renderAt >= last.at) {
    const dt = Math.min((renderAt - last.at) / 1000, .3)
    if (dt <= 0) return last.snap
    return {
      ...last.snap,
      x: last.snap.x + last.snap.vx * dt,
      y: last.snap.y + last.snap.vy * dt,
      z: last.snap.z + last.snap.vz * dt,
    }
  }
  let i = 0
  while (i < list.length - 2 && list[i + 1].at <= renderAt) i++
  const a = list[i], b = list[i + 1]
  if (b.snap.mode !== a.snap.mode) return b.snap
  const dx = b.snap.x - a.snap.x, dz = b.snap.z - a.snap.z
  if (hypot(dx, dz) > 30) return b.snap
  const t = clamp((renderAt - a.at) / Math.max(1, b.at - a.at), 0, 1)
  const out: Snapshot = { ...a.snap, mode: b.snap.mode }
  for (const f of NUM_FIELDS) {
    const av = a.snap[f] as number | undefined, bv = b.snap[f] as number | undefined
    if (av === undefined && bv === undefined) continue
    const val = bv ?? av ?? 0
    ;(out as unknown as Record<string, unknown>)[f] =
      f === 'h' ? (av === undefined ? val : mixAngle(av, val, t)) : mix(av ?? val, val, t)
  }
  // Stride wraps every step cycle (0..TAU on foot; unbounded while swimming):
  // unwrap the newer value next to the older so legs interpolate continuously
  // instead of snapping back each packet.
  if (!a.snap.swimming && !b.snap.swimming) {
    let bs = b.snap.stride
    while (bs < a.snap.stride - Math.PI) bs += Math.PI * 2
    while (bs > a.snap.stride + Math.PI) bs -= Math.PI * 2
    out.stride = mix(a.snap.stride, bs, t)
  } else out.stride = b.snap.stride
  out.kind = b.snap.kind ?? a.snap.kind
  out.bikeKind = b.snap.bikeKind ?? a.snap.bikeKind
  out.brake = b.snap.brake
  out.swimming = b.snap.swimming
  out.grounded = b.snap.grounded
  out.horn = b.snap.horn
  out.female = b.snap.female
  out.item = b.snap.item
  out.top = b.snap.top
  out.shorts = b.snap.shorts
  out.pilotSide = b.snap.pilotSide ?? a.snap.pilotSide
  // Seat assignments are discrete like the mode itself: never blend them.
  out.seat = b.snap.seat
  out.rideBy = b.snap.rideBy
  out.seq = b.snap.seq
  // Combat events are discrete: always read from the newest snapshot.
  out.fireSeq = b.snap.fireSeq
  out.fx = b.snap.fx; out.fy = b.snap.fy; out.fz = b.snap.fz
  out.ox = b.snap.ox; out.oy = b.snap.oy; out.oz = b.snap.oz
  out.dmgId = b.snap.dmgId
  out.dmgSeq = b.snap.dmgSeq
  out.dmgAmt = b.snap.dmgAmt
  out.st = b.snap.st
  out.tick = b.snap.tick
  return out
}

let sendSeq = 0
let prevFoot: { x: number; z: number; at: number; vx: number; vz: number } | null = null
/** The hero has no horizontal velocity field; differentiate capture-to-capture
 * (captures run at send cadence) so receivers can extrapolate walking players
 * instead of leaving them frozen between packets. */
function footVelocity(x: number, z: number, now: number) {
  if (!prevFoot) { prevFoot = { x, z, at: now, vx: 0, vz: 0 }; return { x: 0, z: 0 } }
  const dt = (now - prevFoot.at) / 1000
  if (dt >= .5) { prevFoot.vx = 0; prevFoot.vz = 0 }
  else if (dt >= .005) {
    prevFoot.vx = mix(prevFoot.vx, clamp((x - prevFoot.x) / dt, -30, 30), .55)
    prevFoot.vz = mix(prevFoot.vz, clamp((z - prevFoot.z) / dt, -30, 30), .55)
  }
  prevFoot.x = x; prevFoot.z = z; prevFoot.at = now
  return { x: prevFoot.vx, z: prevFoot.vz }
}

/** Capture this player's authoritative state for the wire. `extra` carries
 * view-layer state the sim does not own (active protagonist). */
export interface CaptureExtra {
  female?: boolean
  fireSeq?: number; fx?: number; fy?: number; fz?: number; ox?: number; oy?: number; oz?: number
  dmgId?: string; dmgSeq?: number; dmgAmt?: number
}
export function captureSnapshot(g: Game, extra?: CaptureExtra): Snapshot {
  const snap = captureSnapshotMode(g)
  snap.seq = ++sendSeq
  snap.t = performance.now()
  snap.top = g.outfit.top
  snap.shorts = g.outfit.shorts
  if (extra?.female !== undefined) snap.female = extra.female
  snap.focus = g.combat.focus
  snap.hp = g.hero.health
  if (snap.mode === 'car') snap.horn = !!g.horn
  snap.item = g.combat.kit.item.id
  if (extra?.fireSeq !== undefined) {
    snap.fireSeq = extra.fireSeq
    snap.fx = extra.fx; snap.fy = extra.fy; snap.fz = extra.fz
    snap.ox = extra.ox; snap.oy = extra.oy; snap.oz = extra.oz
  }
  if (extra?.dmgId !== undefined) {
    snap.dmgId = extra.dmgId; snap.dmgSeq = extra.dmgSeq; snap.dmgAmt = extra.dmgAmt
  }
  return snap
}

function captureSnapshotMode(g: Game): Snapshot {
  const f = g.flight
  if (f.active) {
    return {
      v: 1, mode: 'heli', x: f.x, y: f.y, z: f.z, h: angle(f.h),
      vx: f.vx, vy: f.vy, vz: f.vz, speed: f.speed, stride: 0,
      bank: f.bank, pitch: f.pitch, rotor: f.rotor, fan: f.fan, rpm: f.rpm, pilotSide: f.pilotSide,
      mph: g.mph, clock: g.clock,
    }
  }
  const board = g.surf.active
  if (board) {
    return {
      v: 1, mode: 'surf', x: board.x, y: board.y, z: board.z, h: angle(board.h),
      vx: g.surf.vx, vy: 0, vz: g.surf.vz, speed: g.surf.speed,
      stride: g.hero.stride, pitch: board.pitch, roll: board.roll, spin: g.surf.spin, turn: g.surf.turn,
      swimming: false, grounded: true, mph: g.mph, clock: g.clock,
    }
  }
  const bike = g.bikes.active
  if (bike) {
    return {
      v: 1, mode: 'bike', x: bike.x, y: bike.y, z: bike.z, h: angle(bike.h),
      vx: bike.vx, vy: 0, vz: bike.vz, speed: Math.abs(bike.speed),
      stride: g.hero.stride, bikeKind: bike.kind, bikeColour: bike.spot.colour,
      lean: bike.lean, steer: bike.steer, wheel: bike.front, pitch: bike.pitch,
      brake: bike.brake, mph: g.mph, clock: g.clock,
    }
  }
  // Riding along in another player's car: stream the host car's pose plus
  // which seat we hold, so every client (including the host) can pose our
  // body inside that same car instead of spawning a second one.
  const pas = g.passenger
  if (pas) {
    const car = pas.car
    return {
      v: 1, mode: 'car', x: car.x, y: car.y, z: car.z, h: angle(car.h),
      vx: car.vx, vy: 0, vz: car.vz, speed: hypot(car.vx, car.vz),
      stride: g.hero.stride, kind: car.kind, color: car.color, helm: car.helm, lean: 0,
      steer: car.steer, wheel: car.wheel, brake: car.brake,
      roll: car.roll, pitch: car.pitch, mph: g.mph, clock: g.clock,
      seat: pas.seat, rideBy: pas.driverId,
    }
  }
  const ride = g.ride
  if (ride) {
    return {
      v: 1, mode: 'car', x: ride.x, y: ride.y, z: ride.z, h: angle(ride.h),
      vx: ride.vx, vy: 0, vz: ride.vz, speed: hypot(ride.vx, ride.vz),
      stride: g.hero.stride, kind: ride.kind, color: ride.color, helm: ride.helm, lean: g.combat.lean,
      steer: ride.steer, wheel: ride.wheel, brake: ride.brake,
      roll: ride.roll, pitch: ride.pitch, mph: g.mph, clock: g.clock,
    }
  }
  const h = g.hero
  const vel = footVelocity(h.x, h.z, performance.now())
  return {
    v: 1, mode: 'foot', x: h.x, y: h.y, z: h.z, h: angle(h.h),
    vx: vel.x, vy: h.vy, vz: vel.z, speed: h.speed, stride: h.stride,
    swimming: h.swimming, grounded: h.grounded, mph: g.mph, clock: g.clock,
  }
}
