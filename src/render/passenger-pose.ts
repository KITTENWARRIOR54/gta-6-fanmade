import * as T from 'three'
import {abs, clamp, sin, smooth} from '../core/math'
import {passengerSeats} from '../sim/access'
import type {Vehicle} from '../sim/vehicle'
import type {Rig} from './rig'
import {solve} from './rig'
import {cabinFrame, limb, neckJoint, torsoLean} from './driver-pose'

const point=new T.Vector3(),pole=new T.Vector3(),inverse=new T.Quaternion(),ankle=new T.Quaternion(),pitch=new T.Quaternion()
const right=new T.Vector3(1,0,0)

/**
 * Seated passenger, driven procedurally from the road instead of a baked clip.
 *
 * Every joint is solved in cabin space: the spine breathes and rolls into
 * corners, the head looks down the road and drifts to the side window, both
 * hands rest on the lap with small idle motion, and the feet stay planted in
 * the footwell with a slow toe tap. The same function poses the local hero
 * when riding along and every networked passenger inside the host's car, so
 * what the driver sees is exactly what the passenger's own rig does.
 */
export function passengerPose(rig:Rig,car:Vehicle,seatIndex:number,time:number,seed=0,weight=1){
  const seats=passengerSeats(car.kind)
  const spot=seats.find(s=>s.index===seatIndex)??seats[0]
  cabinFrame(rig.root,car)
  const {body,head,limbs}=rig
  const speed=Math.hypot(car.vx??0,car.vz??0)
  const motion=smooth(.4,12,speed)
  const steer=clamp(car.steer??0,-1,1)
  const side=clamp((car.sideSpeed??0)*.055,-1,1)
  const brake=car.brake?.32:0
  // Individual rhythms: two passengers in the same car never move in sync.
  const phase=seed*1.7
  const breath=sin(time*1.35+phase)
  const idle=sin(time*.83+phase*1.4)
  const shift=sin(time*.37+phase*.7)
  const look=sin(time*.31+phase*1.9)
  const glance=sin(time*.74+phase*.4)
  const tapPhase=time*(.62+(seed%4)*.09)+seed
  const tap=Math.max(0,sin(tapPhase))**3

  // Torso: breathing lift, cornering roll into the turn, gentle idle sway and
  // a lean that counters braking/acceleration from the seat bolsters.
  const roll=-steer*.055-side*.09+idle*.012-shift*.02*motion
  const twist=look*.085+steer*.05+glance*.025
  const lean=torsoLean+.018+breath*.012-brake*.6
  body.position.set(
    spot.x+twist*.05-steer*.012,
    spot.y-.006+breath*.003+abs(roll)*.01,
    spot.z-brake*.06,
  )
  body.rotation.set(lean,twist,roll)

  // Head: looks down the road ahead, drifts to the side window, stays level
  // against the body roll and nods slightly with the road.
  const lookYaw=clamp(look*.30+glance*.06-steer*.22-twist*.7,-.62,.62)
  const lookPitch=-.035+glance*.035-brake*.5-breath*.008
  head.position.set(neckJoint.x+shift*.002,neckJoint.y+breath*.0018,neckJoint.z)
  head.rotation.set(lookPitch-(lean-torsoLean),lookYaw,-roll*.85+idle*.012,'YXZ')

  inverse.copy(body.quaternion).invert()
  for(const q of limbs){
    const s=q.s
    // Legs: feet flat in the footwell, knees bent naturally, slow toe tap.
    const fx=spot.x+s*.095+steer*.02
    const fz=spot.z-(spot.row==='front'?.54:.46)
    const fy=spot.floor+.055+tap*.018*(1-motion*.5)
    point.set(fx-spot.x,fy-spot.y,fz-spot.z).applyQuaternion(inverse)
    pole.set(s*.22,1,-.42).applyQuaternion(inverse)
    solve(q.leg,q.shin,point,limb.shin,pole,weight)
    ankle.copy(body.quaternion).multiply(q.leg.quaternion).multiply(q.shin.quaternion).invert()
    ankle.multiply(pitch.setFromAxisAngle(right,.05+tap*.12+s*.01))
    q.foot.quaternion.copy(ankle)

    // Arms: hands resting on the thighs, elbows loose.
    point.set(s*.085+look*.008,-.085+breath*.006+tap*.006,-.285+s*.015+idle*.008).applyQuaternion(inverse)
    pole.set(s*.82,-.16+idle*.04,.5).applyQuaternion(inverse)
    solve(q.arm,q.fore,point,limb.fore,pole,weight)

    const hand=(q as {hand?:{relax(curl?:number):void}}).hand
    if(hand)hand.relax(.32+.12*breath+.08*tap)
  }
}
