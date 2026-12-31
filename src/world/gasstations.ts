import type {City} from './city'
import {layouts} from './landmarks'

/** The Amazon depot truck parked in the open parking parcel: solid cab and
 * cargo bay so the player cannot walk through it while loading. */
export function installDepot(city:City){
  const lot=layouts.parkingLot
  if(!lot)return
  const gy=city.ground({x:lot.x,z:lot.z})
  city.solid({x:lot.x+2.6,z:lot.z,w:2.1,d:2.1,top:gy+1.55,type:'prop'})
  city.solid({x:lot.x-1.6,z:lot.z,w:6.2,d:2.3,top:gy+2.72,type:'prop'})
}


