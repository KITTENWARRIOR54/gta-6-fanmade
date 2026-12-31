import { angle, clamp, mix } from '../core/math'
import type { Game } from '../sim/game'
import { parkWheels } from '../sim/vehicle'
import type { Vehicle } from '../sim/vehicle'
import type { RemoteWalker } from '../render/people'
import { sampleSnapshots } from './protocol'
import type { Snapshot, TimedSnapshot } from './protocol'

/**
 * Remote-player bodies inside the local simulation.
 *
 * Cars are real `Vehicle`s in `game.autos` with role `parked` and a
 * `remote` tag: the existing renderer, driver puppets and AI traffic
 * avoidance all just work, while the net layer overwrites the pose from
 * the interpolation buffer every frame and the sim leaves the body alone
 * (see the `remote` guards in traffic.ts / game.ts). On foot, players are
 * `RemoteWalker`s posed by People with the crowd shader. Bikes, the
 * helicopter and surfboards are drawn by RemoteView from `cur`.
 */

export interface RemotePeer {
  id: string
  name: string
  color: number
  buffer: TimedSnapshot[]
  lastAt: number
  lastSeq: number
  /** Arrival-interval EMA (ms): the jitter estimate the interp delay follows. */
  intervalEma: number
  /** Server-clock offset estimate (server.st - local now), for stamped snaps. */
  clockOff: number | null
  /** Last frame the sampled pose was a car; drop hysteresis anchor. */
  lastCarAt: number
  /** Latest interpolated pose, consumed by RemoteView every frame. */
  cur: Snapshot | null
  vehicle: Vehicle | null
  walker: RemoteWalker
}

const EXPIRE_MS = 7000
const BUFFER_MAX = 48
/** A car body survives brief non-car samples (mode-boundary flicker in the
 * interpolation buffer) instead of being destroyed/recreated every packet. */
const CAR_GRACE_MS = 350

export function seedForId(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 33 + id.charCodeAt(i)) | 0
  return Math.abs(h)
}

export class Remotes {
  peers = new Map<string, RemotePeer>()
  /** Same array instance handed to People.remoteWalkers once at boot. */
  readonly walkers: RemoteWalker[] = []
  private sendAt = 0

  constructor(readonly game: Game) {}

  private ensure(id: string, name: string, color: number): RemotePeer {
    let peer = this.peers.get(id)
    if (!peer) {
      peer = {
        id, name, color, buffer: [], lastAt: 0, lastSeq: -1, intervalEma: 0, clockOff: null, lastCarAt: 0, cur: null, vehicle: null,
        walker: {
          x: 0, y: -50, z: 0, h: 0, seed: seedForId(id) % 12,
          stride: 0, speed: 0, turn: 0, panic: 0, wet: 0,
        },
      }
      this.peers.set(id, peer)
    }
    peer.name = name
    peer.color = color
    return peer
  }

  push(id: string, name: string, color: number, snap: Snapshot) {
    const peer = this.ensure(id, name, color)
    // The relay transport is reliable-ordered, so a stalled packet holds back
    // every newer one; when the burst lands, stale sequence numbers must not
    // rewind the interpolation buffer.
    if (snap.seq != null) {
      if (snap.seq <= peer.lastSeq) return
      peer.lastSeq = snap.seq
    }
    const now = performance.now()
    if (peer.lastAt > 0) {
      const gap = now - peer.lastAt
      if (gap > 0 && gap < 2000) peer.intervalEma = peer.intervalEma ? mix(peer.intervalEma, gap, .25) : gap
    }
    peer.lastAt = now
    // Server-stamped snapshots buffer on the sender's cadence, not bursty
    // arrival times: map server time onto the local clock via a smoothed
    // offset (resync on jumps, e.g. reconnect).
    let at = now
    if (snap.st != null) {
      const sample = snap.st - now
      peer.clockOff = peer.clockOff == null || Math.abs(sample - peer.clockOff) > 2000
        ? sample
        : mix(peer.clockOff, sample, .2)
      at = snap.st - peer.clockOff
    }
    peer.buffer.push({ at, snap })
    if (peer.buffer.length > BUFFER_MAX) peer.buffer.splice(0, peer.buffer.length - BUFFER_MAX)
  }

  remove(id: string) {
    const peer = this.peers.get(id)
    if (!peer) return
    if (peer.vehicle) this.game.traffic.remove(peer.vehicle)
    this.peers.delete(id)
  }

  clear() {
    for (const id of [...this.peers.keys()]) this.remove(id)
  }

  get count() { return this.peers.size }

  /** Seat indices other networked peers currently hold in `driverId`'s car. */
  seatsTaken(driverId: string): Set<number> {
    const used = new Set<number>()
    for (const p of this.peers.values()) {
      const c = p.cur
      if (c && c.mode === 'car' && c.rideBy === driverId && c.seat != null && c.seat >= 0) used.add(c.seat)
    }
    return used
  }

  /** Re-pose every remote body from its buffer. Call once per rendered frame. */
  update(now = performance.now()) {
    this.walkers.length = 0
    for (const peer of [...this.peers.values()]) {
      if (now - peer.lastAt > EXPIRE_MS) { this.remove(peer.id); continue }
      // Adaptive jitter buffer: ~2.4 packet intervals of delay (90ms floor on
      // a clean LAN-like link, up to 260ms on a jittery mobile connection).
      const delay = clamp((peer.intervalEma || 66) * 2.4, 90, 260)
      const cur = sampleSnapshots(peer.buffer, now - delay)
      peer.cur = cur
      if (!cur) continue
      // A passenger streams the host car's pose plus seat + rideBy: that body
      // lives in someone else's car, so never spawn a second car for them.
      const passenger = cur.mode === 'car' && cur.seat != null && cur.seat >= 0 && !!cur.rideBy
      if (cur.mode === 'car' && cur.kind && !passenger) { peer.lastCarAt = now; this.applyCar(peer, cur) }
      else if (passenger) this.dropVehicle(peer)
      else if (peer.vehicle && now - peer.lastCarAt > CAR_GRACE_MS) this.dropVehicle(peer)
      // On-foot/surf rigs are real hero bodies in RemoteView now; the crowd
      // walker array stays empty (kept only for the seed/driver fields).
      // Bodies don't overlap: a local player on foot is nudged out of a
      // remote walker instead of strolling through them.
      if ((cur.mode === 'foot' || cur.mode === 'surf') && !this.game.driving) {
        const hero = this.game.hero
        const dx = hero.x - cur.x, dz = hero.z - cur.z
        const d2 = dx * dx + dz * dz
        if (d2 > 0.0001 && d2 < .49) {
          const d = Math.sqrt(d2), push = (.7 - d) / d
          hero.x += dx * push
          hero.z += dz * push
        }
      }
    }
  }

  private dropVehicle(peer: RemotePeer) {
    if (peer.vehicle) {
      this.game.traffic.remove(peer.vehicle)
      peer.vehicle = null
    }
  }

  private applyCar(peer: RemotePeer, cur: Snapshot) {
    const g = this.game
    let car = peer.vehicle
    if (car && (car.kind !== cur.kind || car.color !== (cur.color ?? car.color))) {
      this.dropVehicle(peer)
      car = null
    }
    if (!car) {
      car = g.traffic.create({ x: cur.x, z: cur.z, h: cur.h }, cur.kind!, 'parked', cur.color ?? peer.color)
      car.remote = peer.id
      car.driver = peer.walker.seed
      peer.vehicle = car
    }
    car.x = cur.x; car.z = cur.z; car.h = angle(cur.h)
    // Sender Y first: parkWheels reads it as the ground hint (bridge decks),
    // then settles the body onto the local surface at the same spot.
    car.y = cur.y
    car.vx = cur.vx; car.vz = cur.vz
    car.speed = cur.vx * Math.sin(car.h) - cur.vz * Math.cos(car.h)
    car.sideSpeed = cur.vx * Math.cos(car.h) + cur.vz * Math.sin(car.h)
    car.steer = clamp(cur.steer ?? 0, -1, 1)
    car.wheel = cur.wheel ?? car.wheel
    car.helm = cur.helm ?? car.helm
    car.brake = cur.brake ?? false
    car.roll = cur.roll ?? 0
    car.pitch = cur.pitch ?? 0
    parkWheels(car, g.city)
  }

  /** True when it is time to stream the next local snapshot (20 Hz). */
  dueToSend(now = performance.now()): boolean {
    if (now - this.sendAt < 50) return false
    this.sendAt = now
    return true
  }
}
