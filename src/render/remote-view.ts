import * as T from 'three'
import { angle, clamp, mix, smooth, TAU } from '../core/math'
import type { Game } from '../sim/game'
import type { Flight } from '../sim/flight'
import type { Bike } from '../sim/motorcycles'
import type { Board } from '../sim/surf'
import type { Vehicle } from '../sim/vehicle'
import { boardDocks } from '../world/surf'
import { motorcycles } from '../world/motorcycles'
import { models } from '../sim/vehicle'
import type { Materials } from './materials'
import { PlayerMesh } from './people'
import type { MichelleActor } from './michelle'
import { locomotionPose } from './locomotion'
import { passengerPose } from './passenger-pose'
import { bikeModel } from './bike-model'
import { bikeFrame, bikePose, forkTurn } from './bike-pose'
import { tourHelicopter } from './aircraft-model'
import { aircraftFrame, pilotPose } from './pilot'
import { skimmer } from './skimmer'
import { boardFrame, surfPose } from './surf-pose'
import { focusPose } from './action/gunfire'
import { cabinFrame, driverLimb, grips, helmState, neckJoint, reach, seatAnchor, torsoAngle } from './driver-pose'
import { accessLayout } from '../sim/access'
import type { Outfit } from '../sim/outfit'
import type { RemotePeer } from '../net/remotes'
import type { Snapshot } from '../net/protocol'

/**
 * Remote players as the game itself renders them: every peer gets a real
 * hero rig (`PlayerMesh` — the same body, clothes and face as the local
 * player, or a cloned Michelle for a female sender) posed from their
 * interpolated snapshot, plus nameplates and the bike/heli/surfboard
 * bodies (their cars come from Cars, always detailed for remotes).
 * The old crowd-instanced walkers and capsule riders are gone: what you
 * see is the rig their sender is actually posing, hands on the rim and all.
 */

interface Plate { sprite: T.Sprite; key: string }
interface BikeEntry { wrap: T.Group; model: ReturnType<typeof bikeModel>; kind: string; colour: number }
interface HeliEntry { craft: ReturnType<typeof tourHelicopter>; shadow: T.Mesh }
interface Entry {
  plate: Plate | null
  bike: BikeEntry | null
  heli: HeliEntry | null
  board: T.Group | null
  rig: PlayerMesh | null
  michelle: MichelleActor | null
  outfitKey: string
  wind: number
  lastH: number
  lastHT: number
  turnSm: number
  lastFire: number
}

interface Tracer { mesh: T.Mesh; mat: T.MeshBasicMaterial; birth: number }

const dummyFoot = { side: 1, x: 0, y: 0, z: 0, h: 0, grounded: false, pitch: 0, phase: 0, lift: 0 }
const frac = (v: number) => ((v % 1) + 1) % 1

function plateTexture(name: string, color: number): T.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256; canvas.height = 64
  const c = canvas.getContext('2d')!
  const hex = '#' + color.toString(16).padStart(6, '0')
  c.fillStyle = hex
  c.beginPath()
  c.roundRect(28, 10, 200, 44, 22)
  c.fill()
  c.fillStyle = 'rgba(0,0,0,.28)'
  c.beginPath(); c.roundRect(28, 38, 200, 16, 8); c.fill()
  c.fillStyle = '#ffffff'
  c.font = '800 27px Archivo, Arial, sans-serif'
  c.textAlign = 'center'; c.textBaseline = 'middle'
  c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 3
  c.fillText(name.slice(0, 16), 128, 33)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 2
  return texture
}

export class RemoteView {
  readonly root = new T.Group()
  private entries = new Map<string, Entry>()
  private anchor = { x: 0, y: 0, z: 0 }
  private tracers: Tracer[] = []
  private tracerGeo = new T.CylinderGeometry(1, 1, 1, 5, 1, true)
  private tracerUp = new T.Vector3(0, 1, 0)
  /** Resolves the car body a networked passenger is riding in, by driver id. */
  private resolveCar: ((driverId: string) => Vehicle | null) | null = null

  /** A shot streak from a remote player, spawned when their fireSeq advances. */
  private spawnTracer(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, now: number) {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z
    const len = Math.hypot(dx, dy, dz)
    if (len < .2) return
    let slot = this.tracers.find(t => now - t.birth > 120)
    if (!slot) {
      if (this.tracers.length >= 16) return
      const mat = new T.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: .9, blending: T.AdditiveBlending, depthWrite: false })
      const mesh = new T.Mesh(this.tracerGeo, mat)
      mesh.frustumCulled = false
      mesh.renderOrder = 15
      this.root.add(mesh)
      slot = { mesh, mat, birth: -1 }
      this.tracers.push(slot)
    }
    slot.birth = now
    slot.mesh.visible = true
    slot.mesh.position.set(from.x + dx * .5, from.y + dy * .5, from.z + dz * .5)
    slot.mesh.scale.set(.022, len, .022)
    slot.mesh.quaternion.setFromUnitVectors(this.tracerUp, new T.Vector3(dx / len, dy / len, dz / len))
    slot.mat.opacity = .9
  }

  constructor(
    private readonly m: Materials,
    private readonly michelleProto: () => MichelleActor | null = () => null,
  ) {
    this.root.name = 'Remote players'
  }

  private rigFor(entry: Entry): PlayerMesh {
    if (!entry.rig) {
      const rig = new PlayerMesh(this.m)
      rig.seated.out.visible = false
      this.root.add(rig.root)
      entry.rig = rig
    }
    return entry.rig
  }

  private michelleFor(entry: Entry): MichelleActor | null {
    if (!entry.michelle) {
      const proto = this.michelleProto()
      if (!proto) return null
      entry.michelle = proto.cloneActor()
      this.root.add(entry.michelle.group)
    }
    return entry.michelle
  }

  private disposeRig(rig: PlayerMesh) {
    rig.root.traverse(o => {
      if (o instanceof T.Mesh) o.geometry.dispose()
    })
    const compact = (rig as unknown as { compactHead?: T.BufferGeometry }).compactHead
    compact?.dispose()
    rig.wardrobeMat?.dispose()
  }

  update(game: Game, peers: Iterable<RemotePeer>, now: number, resolveCar?: (driverId: string) => Vehicle | null) {
    if (resolveCar) this.resolveCar = resolveCar
    const seen = new Set<string>()
    const p = game.p
    for (const peer of peers) {
      seen.add(peer.id)
      const cur = peer.cur
      let entry = this.entries.get(peer.id)
      if (!entry) {
        entry = { plate: null, bike: null, heli: null, board: null, rig: null, michelle: null, outfitKey: '', wind: 0, lastH: 0, lastHT: 0, turnSm: 0, lastFire: 0 }
        this.entries.set(peer.id, entry)
      }
      const plateKey = peer.name + '|' + peer.color
      if (!entry.plate || entry.plate.key !== plateKey) {
        entry.plate?.sprite.removeFromParent()
        entry.plate?.sprite.material.map?.dispose()
        entry.plate?.sprite.material.dispose()
        const sprite = new T.Sprite(new T.SpriteMaterial({
          // depthTest off: nametags read through walls like FiveM's, so
          // friends can find each other around corners (opacity still fades with range).
          map: plateTexture(peer.name, peer.color), transparent: true, depthWrite: false, depthTest: false,
        }))
        sprite.scale.set(1.7, .425, 1)
        sprite.renderOrder = 20
        this.root.add(sprite)
        entry.plate = { sprite, key: plateKey }
      }
      const plate = entry.plate.sprite
      if (!cur) {
        plate.visible = false
        this.setModeVisible(entry, '', peer)
        this.hideRigs(entry)
        continue
      }
      const d2 = (cur.x - p.x) ** 2 + (cur.z - p.z) ** 2
      const near = d2 < 170 * 170
      plate.visible = near
      if (plate.visible) {
        const lift = cur.mode === 'car' && cur.kind ? models[cur.kind].height + .95
          : cur.mode === 'heli' ? 4.7
          : cur.mode === 'bike' ? 2.15
          : 2.3
        plate.position.set(cur.x, cur.y + lift, cur.z)
        plate.material.opacity = clamp(1 - (Math.sqrt(d2) - 120) / 50, .15, 1)
      }
      this.setModeVisible(entry, cur.mode, peer)
      if (cur.mode === 'bike' && entry.bike) {
        const fake = {
          x: cur.x, y: cur.y, z: cur.z, h: cur.h, pitch: cur.pitch ?? 0,
          lean: cur.lean ?? 0, steer: cur.steer ?? 0, speed: cur.speed, kind: cur.bikeKind ?? 'cruiser',
        } as unknown as Bike
        bikeFrame(entry.bike.wrap, fake)
        const spin = cur.wheel ?? 0
        entry.bike.model.rear.rotation.x = -spin
        entry.bike.model.front.rotation.x = -spin
        const turn = -forkTurn(fake) * fake.steer
        entry.bike.model.fork.rotation.y = turn
        entry.bike.model.bars.rotation.y = turn
        entry.bike.model.brake.visible = cur.brake ?? false
        entry.bike.model.stand.visible = cur.speed < .2
      } else if (cur.mode === 'heli' && entry.heli) {
        const fake = { x: cur.x, y: cur.y, z: cur.z, h: cur.h, bank: cur.bank ?? 0, pitch: cur.pitch ?? 0 } as unknown as Flight
        aircraftFrame(entry.heli.craft.root, fake)
        entry.heli.craft.main.update(cur.rotor ?? now * .001, cur.rpm ?? 1)
        entry.heli.craft.tail.update(cur.fan ?? now * .001, cur.rpm ?? 1)
        const ground = game.city.ground(cur)
        entry.heli.shadow.visible = cur.y - ground < 60
        entry.heli.shadow.position.set(cur.x, ground + .04, cur.z)
        const fade = clamp(1 - (cur.y - ground) / 60, 0, 1)
        ;(entry.heli.shadow.material as T.MeshBasicMaterial).opacity = .34 * fade
        const s = 1 + clamp((cur.y - ground) / 40, 0, 1) * .5
        entry.heli.shadow.scale.set(s, s, 1)
      } else if (cur.mode === 'surf' && entry.board) {
        const fake = {
          x: cur.x, y: cur.y, z: cur.z, h: cur.h, pitch: cur.pitch ?? 0, roll: cur.roll ?? 0,
        } as unknown as Board
        boardFrame(entry.board, fake, -(cur.spin ?? 0))
      }
      this.poseRig(entry, peer, cur, game, now, d2)
      if (cur.fireSeq != null && cur.fireSeq !== entry.lastFire) {
        entry.lastFire = cur.fireSeq
        if (cur.fx != null && cur.fy != null && cur.fz != null) {
          this.spawnTracer(
            { x: cur.ox ?? cur.x, y: cur.oy ?? cur.y + 1.3, z: cur.oz ?? cur.z },
            { x: cur.fx, y: cur.fy, z: cur.fz }, now)
        }
      }
    }
    for (const t of this.tracers) {
      const age = (now - t.birth) / 1000
      if (age >= .1) { t.mesh.visible = false; continue }
      t.mat.opacity = .9 * Math.max(0, 1 - age / .1)
    }
    for (const [id, entry] of [...this.entries]) {
      if (seen.has(id)) continue
      this.setModeVisible(entry, '', undefined)
      entry.plate?.sprite.removeFromParent()
      entry.plate?.sprite.material.map?.dispose()
      entry.plate?.sprite.material.dispose()
      if (entry.rig) { entry.rig.root.removeFromParent(); this.disposeRig(entry.rig) }
      entry.michelle?.group.removeFromParent()
      this.entries.delete(id)
    }
  }

  private hideRigs(entry: Entry) {
    if (entry.rig) entry.rig.root.visible = false
    if (entry.michelle) entry.michelle.group.visible = false
  }

  /** The sender's real hero rig (or cloned Michelle), posed from `cur`. */
  private poseRig(entry: Entry, peer: RemotePeer, cur: Snapshot, game: Game, now: number, d2: number) {
    const range = cur.mode === 'car' ? 170 : 140
    if (d2 > range * range) { this.hideRigs(entry); return }
    // Heading turn rate for the gait lean, smoothed like the local Gait does.
    const dt = clamp((now - entry.lastHT) / 1000, .001, .25)
    if (entry.lastHT) {
      const rate = clamp(angle(cur.h - entry.lastH) / dt / 4.6, -1, 1)
      entry.turnSm = mix(entry.turnSm, rate, .12)
    }
    entry.lastH = cur.h; entry.lastHT = now

    // A passenger streams the host car's pose plus their seat index and the
    // driver's id: they are drawn seated inside that car, never in a second one.
    const seatIndex = cur.mode === 'car' ? (cur.seat ?? -1) : -1
    const ridingAlong = seatIndex >= 0 && !!cur.rideBy

    // A female sender on foot/in a car is the Michelle rig when available.
    let michelleOn = false
    if (cur.female && !ridingAlong && (cur.mode === 'foot' || cur.mode === 'car')) {
      const mic = this.michelleFor(entry)
      if (mic) {
        const phase = frac(cur.stride / TAU)
        const g: any = {
          hero: { x: cur.x, y: cur.y, z: cur.z, h: cur.h, swimming: !!cur.swimming, vy: cur.vy ?? 0 },
          gait: { run: smooth(3.37, 7.58, cur.speed), speed: cur.speed, phase },
          time: game.time,
          garage: { preview: null },
          ride: cur.mode === 'car' ? peer.vehicle : null,
          driving: cur.mode === 'car',
        }
        mic.update(g, false)
        michelleOn = true
      }
    }
    if (entry.michelle) entry.michelle.group.visible = michelleOn
    const rig = this.rigFor(entry)
    rig.root.visible = !michelleOn
    if (michelleOn) return

    const outfitKey = (cur.top ?? '') + '|' + (cur.shorts ?? '')
    if (outfitKey !== entry.outfitKey && (cur.top || cur.shorts)) {
      entry.outfitKey = outfitKey
      rig.dress({ top: cur.top ?? 'shell', shorts: cur.shorts ?? 'dune' } as Outfit)
    }
    rig.seated.out.visible = false
    rig.body.visible = true

    if (cur.mode === 'foot') {
      const hero = { x: cur.x, y: cur.y, z: cur.z, h: cur.h, vy: cur.vy ?? 0, swimming: !!cur.swimming, grounded: cur.grounded !== false, dive: 0 }
      const gait = {
        ready: false, phase: frac(cur.stride / TAU), speed: cur.speed,
        move: smooth(.08, 1.94, cur.speed), run: smooth(3.37, 7.58, cur.speed),
        turn: entry.turnSm, landing: 0, air: cur.grounded === false ? .25 : 0,
        floor: cur.y, feet: [dummyFoot, dummyFoot], stroke: 0,
      }
      const frame: any = {
        hero, time: game.time, rain: game.rain, gait,
        traversal: { active: null },
        combat: { aim: null, focus: cur.focus ?? 0, kick: 0, hurt: 0, hurtFrom: 0, kit: { item: { id: cur.item ?? 'pistol' } } },
      }
      rig.root.position.set(cur.x, cur.y, cur.z)
      rig.root.rotation.set(0, -cur.h, 0)
      locomotionPose(rig, frame)
      if (cur.focus) focusPose(rig, frame)
      rig.gesture(frame, cur.focus ?? 0)
      rig.hairFlow(frame)
      rig.setWet(cur.swimming ? .8 : 0)
      rig.fit()
    } else if (cur.mode === 'surf') {
      const board = { x: cur.x, y: cur.y, z: cur.z, h: cur.h, pitch: cur.pitch ?? 0, roll: cur.roll ?? 0 } as unknown as Board
      const g: any = {
        surf: { boarding: 1, speed: cur.speed, turn: cur.turn ?? 0, spin: cur.spin ?? 0, lift: 0, landing: 0, mounted: true },
        hero: { x: cur.x, y: cur.y, z: cur.z, h: cur.h },
        time: game.time,
      }
      surfPose(rig, g, board)
      rig.fit()
    } else if (cur.mode === 'bike') {
      const kind = cur.bikeKind ?? 'cruiser'
      const bike = {
        x: cur.x, y: cur.y, z: cur.z, h: cur.h, pitch: cur.pitch ?? 0, lean: cur.lean ?? 0,
        steer: cur.steer ?? 0, speed: cur.speed, kind, model: motorcycles[kind],
        // bikeCrouch folds Number(brake) into the rider lean: omitting it made
        // the whole rig NaN and invisible.
        brake: cur.brake ?? false, front: 0,
      } as unknown as Bike
      const g: any = {
        hero: { x: cur.x, y: cur.y, z: cur.z, h: cur.h },
        bikes: { transfer: null, seat: 1 },
        time: game.time,
      }
      bikePose(rig, g, bike)
      rig.fit()
    } else if (cur.mode === 'heli') {
      const f: any = {
        x: cur.x, y: cur.y, z: cur.z, h: cur.h, pitch: cur.pitch ?? 0, bank: cur.bank ?? 0,
        pilotSide: cur.pilotSide ?? 1, boarding: null, seat: 1, yawRate: 0, vy: cur.vy ?? 0,
      }
      pilotPose(rig, { hero: { x: cur.x, y: cur.y, z: cur.z, h: cur.h }, flight: f } as any)
      rig.fit()
    } else if (cur.mode === 'car') {
      if (ridingAlong) this.posePassenger(entry, rig, peer, cur, seatIndex, game)
      else this.poseDriver(entry, rig, peer, cur)
    }
  }

  /** Networked passenger posed in the host car's cabin at their seat index. */
  private posePassenger(entry: Entry, rig: PlayerMesh, peer: RemotePeer, cur: Snapshot, seatIndex: number, game: Game) {
    const car = cur.rideBy ? this.resolveCar?.(cur.rideBy) ?? null : null
    if (!car) { rig.root.visible = false; return }
    passengerPose(rig, car, seatIndex, game.time, peer.walker.seed, 1)
    rig.hairFlow({ time: game.time, gait: { speed: cur.speed, move: 1, turn: entry.turnSm, phase: 0 } })
    rig.setWet(0)
    rig.fit()
  }

  /** Seated driver: the same cabin-frame + limb-solver path the local hero
   * uses, with the sender's rim angle, brake and drive-by lean. The grip
   * globals are borrowed and restored so the local driver's hands (posed
   * later in the same frame) never see a remote player's technique. */
  private poseDriver(entry: Entry, rig: PlayerMesh, peer: RemotePeer, cur: Snapshot) {
    const car = peer.vehicle
    if (!car) { rig.root.visible = false; return }
    const saved0 = { ...grips[0] }, saved1 = { ...grips[1] }
    const savedWind = helmState.wind, savedReach = reach.weight
    const helm = car.helm
    grips[0].theta = Math.PI + helm; grips[1].theta = helm
    for (const grip of grips) { grip.weight = 1; grip.lift = 0; grip.crown = false }
    entry.wind = mix(entry.wind, clamp(car.steer, -1, 1) * .65, .18)
    helmState.wind = entry.wind
    reach.weight = 0
    cabinFrame(rig.root, car)
    const layout = accessLayout(car.kind)
    const at = seatAnchor(car.kind, layout, undefined, this.anchor)
    const twist = -entry.wind * .15, roll = twist * .2
    const back = Math.abs(entry.wind) * .013, shift = twist * .05
    rig.body.position.set(at.x - shift, at.y, at.z)
    rig.body.rotation.set(torsoAngle() + back, twist, roll)
    rig.head.position.set(neckJoint.x + shift, neckJoint.y, neckJoint.z)
    rig.head.rotation.set(-back, -twist, -roll, 'YXZ')
    const lean = clamp(cur.lean ?? 0, -1, 1)
    const gunArm = Math.abs(lean) > .04 ? (lean > 0 ? 1 : 0) : -1
    rig.limbs.forEach((q, k) => {
      driverLimb(q, rig.body, car, layout)
      if (k === gunArm) q.hand.relax(Math.abs(lean))
      else q.hand.wheel(q, rig.body, car)
    })
    if (gunArm >= 0) {
      const t = Math.abs(lean), q = rig.limbs[gunArm], s = q.s
      rig.body.position.x += lean * .115
      rig.body.position.y += t * .165
      rig.body.rotation.z -= lean * .52
      rig.body.rotation.y += lean * .34
      rig.head.rotation.z += lean * .34
      rig.head.rotation.y += lean * .46
      q.arm.rotation.set(-.9 * t, 1.15 * t * s, -1.72 * t)
      q.fore.rotation.set(-.05 * t, 0, .05 * t * s)
    }
    Object.assign(grips[0], saved0)
    Object.assign(grips[1], saved1)
    helmState.wind = savedWind
    reach.weight = savedReach
    rig.fit()
  }

  private setModeVisible(entry: Entry, mode: string, peer: RemotePeer | undefined) {
    const cur = peer?.cur
    // bike
    if (mode === 'bike' && cur) {
      const kind = cur.bikeKind ?? 'cruiser'
      const colour = cur.bikeColour ?? 0
      if (entry.bike && (entry.bike.kind !== kind || entry.bike.colour !== colour)) {
        entry.bike.wrap.removeFromParent()
        entry.bike = null
      }
      if (!entry.bike) {
        const model = bikeModel(this.m, kind, colour)
        const wrap = new T.Group()
        wrap.add(model.root)
        this.root.add(wrap)
        entry.bike = { wrap, model, kind, colour }
      }
      entry.bike.wrap.visible = true
    } else if (entry.bike) entry.bike.wrap.visible = false
    // heli
    if (mode === 'heli') {
      if (!entry.heli) {
        const craft = tourHelicopter(this.m)
        const shadow = new T.Mesh(
          new T.CircleGeometry(3.4, 24),
          new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .3, depthWrite: false }),
        )
        shadow.rotation.x = -Math.PI / 2
        shadow.renderOrder = 2
        this.root.add(craft.root, shadow)
        entry.heli = { craft, shadow }
      }
      entry.heli.craft.root.visible = true
    } else if (entry.heli) {
      entry.heli.craft.root.visible = false
      entry.heli.shadow.visible = false
    }
    // surfboard (the rider rig comes from poseRig)
    if (mode === 'surf' && cur) {
      if (!entry.board) {
        entry.board = skimmer(this.m, boardDocks[0])
        this.root.add(entry.board)
      }
      entry.board.visible = true
    } else if (entry.board) entry.board.visible = false
  }
}
