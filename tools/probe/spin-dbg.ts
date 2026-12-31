import {car,drive,setSpeed,neutral} from '../../src/sim/vehicle'
import {TyreTrails} from '../../src/sim/trails'
const city:any={surface:()=>'asphalt',ground:()=>0,grid:{query:()=>[] as any[]}}
const c=car(1,{x:0,z:0,h:0},'muscle',0xff,'player')
const trails=new TyreTrails()
setSpeed(c,0)
let t=0
for(let i=0;i<160;i++){
  t+=1/60
  drive(c,{...neutral,gas:1,brake:1},city,0,1/60)
  if(Number.isNaN(c.rearSpin)){console.log('NaN at frame',i,'speed',c.speed,'slip',c.slip,'burn',c.burn,'yawRate',c.yawRate,'side',c.sideSpeed);break}
  if(i%40===0)console.log(i,c.rearSpin.toFixed(2),c.speed.toFixed(2))
  trails.update(city,[c],{x:0,z:0},c,t,1/60,0)
}
console.log('final',c.rearSpin)
