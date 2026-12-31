import {City} from '../../src/world/city'
import {shops} from '../../src/world/shops'
const c=new City()
console.log('shops:',shops.length)
for(const s of shops.slice(0,6)){
  const edge=s.building.d/2
  const ok=Math.abs(s.door)<edge-s.opening/2-.3
  const faceX=s.x+s.face*s.w/2
  console.log(s.building.id,s.building.style,'face',s.face,'doorLocal',s.door.toFixed(2),'span',s.span.toFixed(2),
    'inFacade',ok,'doorZ',s.doorZ.toFixed(2),'faceX',faceX.toFixed(2),
    'free',c.isFree({x:faceX+s.face*.9,z:s.doorZ},.36)?.toString())
}
// sample the interior of one shop: free inside, blocked through the flank wall
const s=shops[0]
if(s){
  console.log('interior free', c.isFree({x:s.x-s.face*s.w*.2,z:s.z},.4))
  console.log('through flank blocked', !c.trace({x:s.x,z:s.z},{x:s.x,z:s.z+s.d},1,.3,true)<1)
  console.log('doorway passable', c.trace({x:s.x+s.face*(s.w/2+2),z:s.doorZ},{x:s.x-s.face*(s.w/2-1),z:s.doorZ},1.6,.3,true)>=1)
}
