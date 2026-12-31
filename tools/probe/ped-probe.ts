import {City} from '../../src/world/city'
import {FootTraffic} from '../../src/sim/walkers'
import {bearing,distSq} from '../../src/core/math'

const city=new City()
const crowd=new FootTraffic(city)
const victim=crowd.people.find(a=>distSq(a,{x:0,z:0})<120*120)!
const vp={x:victim.x+3,z:victim.z+3}
const car={x:victim.x+2.5,z:victim.z+2.5,h:1.2,speed:8,vx:0,vz:0,sideSpeed:0,model:{height:1.4,length:4.5,width:2},y:0,id:-1,role:'player'} as never
victim.outrage={left:1.5,car}
crowd.alarm(victim.x,victim.z,6)
const bystander=crowd.people.find(a=>a!==victim&&distSq(a,victim)<24*24)
console.log('bystander found',!!bystander,'stare',bystander?.stare!==undefined,'panic',bystander?.panic.toFixed(2))
let faced=false
for(let i=0;i<80;i++){
  crowd.step(1/60,vp,car,false,[])
  const err=Math.abs(bearing(victim,car as never)-victim.h)%(Math.PI*2)
  if(err<.4||err>Math.PI*2-.4)faced=true
}
console.log('victim faced car while raging',faced,'still raging',victim.outrage!==undefined)
for(let i=0;i<120;i++)crowd.step(1/60,vp,null,false,[])
console.log('outrage cleared',victim.outrage===undefined,'panic after',victim.panic.toFixed(2),'route',!!victim.escape)
for(let i=0;i<400&&bystander?.stare;i++)crowd.step(1/60,vp,null,false,[])
console.log('bystander stare expired',!bystander?.stare)
