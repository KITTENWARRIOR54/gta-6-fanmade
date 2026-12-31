import type {City} from './city'

/** Four fuel-and-mart sites on existing junctions: pump islands under a
 * canopy slab at the kerb corner, with the shop door prompt handled by the
 * economy POI action. Render lives in render/gasstations.ts. */
export const GAS_POINTS=[
  {name:'Palmera Fuel',x:196,z:37},
  {name:'East Bank Fuel',x:572,z:-90},
  {name:'Westside Fuel',x:98,z:270},
  {name:'Porto Fuel',x:788,z:484},
]

export function installGasStations(city:City){
  for(const s of GAS_POINTS){
    // pump island: two pump blocks on a raised kerb island
    city.solid({x:s.x,z:s.z,w:4.6,d:1.1,type:'kerb',top:.18})
    city.solid({x:s.x-1.2,z:s.z,w:.55,d:.5,type:'prop',top:1.35})
    city.solid({x:s.x+1.2,z:s.z,w:.55,d:.5,type:'prop',top:1.35})
    // canopy posts at the island corners
    for(const [dx,dz] of [[-3.2,-2.6],[3.2,-2.6],[-3.2,2.6],[3.2,2.6]] as const)
      city.solid({x:s.x+dx,z:s.z+dz,w:.3,d:.3,type:'prop',top:4.4})
    // ice/freezer box and air pump on the forecourt edge
    city.solid({x:s.x-4.6,z:s.z+2.2,w:1.1,d:.7,type:'prop',top:1.1})
  }
}
