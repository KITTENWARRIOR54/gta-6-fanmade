import {inside,PI} from '../core/math'
import type {Point} from '../core/math'
import type {City} from './city'

/** Vantage Auto Showroom, across Bastion Avenue from Motor Works: glass front
 * facing east, three display cars inside, sales desk by the door. Purchases
 * run through the same fleet flow as the Motor Works bay. */
export const dealership={
  name:'Vantage Auto Showroom',key:'dealership',
  zone:{x:164,z:99,w:28,d:30},
  door:{x:178.5,z:99},
  desk:{x:172,z:99,h:-PI/2},
  marker:{x:180,z:99},
}
export const inShowroom=(p:Point)=>inside(p,dealership.zone)

export function installDealership(city:City){
  const {zone}=dealership
  const x0=zone.x-zone.w/2,x1=zone.x+zone.w/2,z0=zone.z-zone.d/2,z1=zone.z+zone.d/2
  // back (west) and side walls
  city.solid({x:x0,z:zone.z,w:.4,d:zone.d,type:'wall',top:5.2})
  city.solid({x:zone.x,z:z0,w:zone.w,d:.4,type:'wall',top:5.2})
  city.solid({x:zone.x,z:z1,w:zone.w,d:.4,type:'wall',top:5.2})
  // glass front (east): segments either side of the door gap at z 97.5..100.5
  city.solid({x:x1,z:(z0+97.5)/2,w:.35,d:97.5-z0,type:'glass',top:5.2})
  city.solid({x:x1,z:(100.5+z1)/2,w:.35,d:z1-100.5,type:'glass',top:5.2})
  // sales desk + planter blocks inside
  city.solid({x:172,z:99,w:1.1,d:3.4,type:'prop',top:1.15})
  city.solid({x:154,z:88,w:3,d:1.2,type:'prop',top:.8})
  city.solid({x:154,z:110,w:3,d:1.2,type:'prop',top:.8})
}
