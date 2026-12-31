import {car,drive,setSpeed,neutral} from '../../src/sim/vehicle'
import {TyreTrails} from '../../src/sim/trails'
import type {CarKind} from '../../src/sim/vehicle'

const city:any={surface:()=>'asphalt',ground:()=>0,grid:{query:()=>[] as any[]}}
const dt=1/60
const sin=Math.sin,cos=Math.cos

const run=(kind:CarKind,label:string,plan:{inp:any,secs:number,note?:string}[])=>{
  const c=car(1,{x:0,z:0,h:0},kind,0xff,'player')
  const trails=new TyreTrails()
  setSpeed(c,0)
  let t=0,clouds=0,strips=0
  const rows:string[]=[]
  // Project each kick-up against the car as it was the frame it spawned; a donut
  // carries the smoke all round the circle, so a post-hoc projection is meaningless.
  const corners:{[k:string]:number}={}
  const newest=(ring:any)=>ring.length?ring.get(ring.length-1):null
  for(const step of plan){
    const frames=Math.round(step.secs/dt)
    for(let i=0;i<frames;i++){
      t+=dt
      drive(c,{...neutral,...step.inp},city,0,dt)
      trails.update(city,[c],{x:0,z:0},c,t,dt,0)
      if(newest(trails.clouds)?.at===t)clouds++
      if(newest(trails.strips)?.ageAt===trails.wear)strips++
      const s=sin(c.h),co=cos(c.h)
      for(let k=0;k<trails.clouds.length;k++){
        const e=trails.clouds.get(k)
        if(e.at!==t)continue
        const f=(e.x-c.x)*s-(e.z-c.z)*co,side=(e.x-c.x)*co+(e.z-c.z)*s
        const key=(f<-.5?'rear':f>.5?'front':'mid')+'/'+(side<0?'left':'right')+'@'+e.medium
        corners[key]=(corners[key]??0)+1
      }
    }
    rows.push((step.note??'input '+JSON.stringify(step.inp))+' -> t='+t.toFixed(2)+
      ' burn='+c.burn.toFixed(2)+' speed='+c.speed.toFixed(2)+' slip='+c.slip.toFixed(2)+
      ' rearSpin='+c.rearSpin.toFixed(1)+' rpm='+c.rpm.toFixed(0)+' yaw='+c.yawRate.toFixed(2)+
      ' heading='+(c.h*180/Math.PI).toFixed(0)+' smokeFrames='+clouds+' rubberFrames='+strips)
  }
  console.log('=== '+label+' ('+kind+')')
  console.log(rows.join('\n'))
  console.log('--- '+label+' emissions',JSON.stringify(corners))
  return {c,trails}
}

// Where does the smoke come from? Project each kick-up onto the car frame: a
// burnout should only scrub the driven axle.
const axles=({c,trails}:{c:any,trails:any},label:string)=>{
  const buckets:{[k:string]:number}={}
  for(let i=0;i<trails.clouds.length;i++){
    const e=trails.clouds.get(i)
    const f=(e.x-c.x)*Math.sin(c.h)-(e.z-c.z)*Math.cos(c.h)
    const side=(e.x-c.x)*Math.cos(c.h)+(e.z-c.z)*Math.sin(c.h)
    const key=(f<-0.6?'rear':f>0.6?'front':'middle')+'/'+(side<0?'left':'right')
    buckets[key]=(buckets[key]??0)+1
    buckets['@'+e.medium]=(buckets['@'+e.medium]??0)+1
  }
  console.log('=== '+label+' smoke by corner',JSON.stringify(buckets))
}

axles(run('muscle','where does the smoke come from',[
  {inp:{gas:1,brake:1},secs:2.5,note:'hold W+S'},
]),'pedal burnout')
axles(run('cabrio','rolling skid keeps four wheels honest',[
  {inp:{gas:1},secs:2,note:'W only'},
  {inp:{gas:1,steer:1},secs:1.5,note:'W+D at speed'},
]),'corner slide')

run('muscle','pedal burnout then launch',[
  {inp:{gas:1,brake:1},secs:2.5,note:'hold W+S'},
  {inp:{gas:1},secs:1,note:'release brake'},
  {inp:{gas:1},secs:2,note:'drive on'},
])
run('cabrio','pedal burnout then launch',[
  {inp:{gas:1,brake:1},secs:2.5,note:'hold W+S'},
  {inp:{gas:1},secs:1,note:'release brake'},
])
axles(run('muscle','full lock donut',[
  {inp:{gas:1,brake:1},secs:1,note:'settle'},
  {inp:{gas:1,brake:1,steer:1},secs:3,note:'W+S+D'},
]),'full lock donut')
run('muscle','handbrake start still drifts',[
  {inp:{gas:1,handbrake:true},secs:1,note:'W+Space'},
  {inp:{gas:1,handbrake:true},secs:2,note:'W+Space held'},
])
run('muscle','plain launch for comparison',[
  {inp:{gas:1},secs:2,note:'W only'},
])
run('muscle','brake only',[{inp:{brake:1},secs:2,note:'S only'}])
run('muscle','part-throttle against part-brake',[{inp:{gas:.5,brake:.5},secs:2,note:'half and half'}])
{
  const c=car(1,{x:0,z:0,h:0},'muscle',0xff,'player')
  for(let i=0;i<180;i++)drive(c,{...neutral,gas:1,brake:1},city,0,dt)
  console.log('=== straight burnout, 3s of travel from the mark',Math.hypot(c.x,c.z).toFixed(2)+' m')
}
{
  // Does the steered burnout carve an arc or pirouette? Settle the spin straight,
  // then hold full lock and log how far the car sits from where the donut started.
  const c=car(1,{x:0,z:0,h:0},'muscle',0xff,'player')
  for(let i=0;i<90;i++)drive(c,{...neutral,gas:1,brake:1},city,0,dt)
  let lo=9,hi=0,turns=0,prev=c.h
  for(let i=0;i<300;i++){
    drive(c,{...neutral,gas:1,brake:1,steer:1},city,0,dt)
    const r=Math.hypot(c.x,c.z)
    if(i>60){lo=Math.min(lo,r);hi=Math.max(hi,r)}
    const d=c.h-prev;turns+=Math.abs(d)>2?d-(d>0?6.283:-6.283):d;prev=c.h
  }
  console.log('=== full lock donut, 5s band from the pivot',lo.toFixed(1)+'-'+hi.toFixed(1)+' m,',
    (turns/6.283).toFixed(2)+' laps, speed '+c.speed.toFixed(2)+' yaw '+c.yawRate.toFixed(2))
}
for(const kind of ['hatch','sedan','supercar'] as CarKind[]){
  const c=car(1,{x:0,z:0,h:0},kind,0xff,'player')
  for(let i=0;i<90;i++)drive(c,{...neutral,gas:1,brake:1},city,0,dt)
  let lo=9,hi=0
  for(let i=0;i<300;i++){
    drive(c,{...neutral,gas:1,brake:1,steer:1},city,0,dt)
    const r=Math.hypot(c.x,c.z)
    if(i>60){lo=Math.min(lo,r);hi=Math.max(hi,r)}
  }
  console.log('=== '+kind+' donut band',lo.toFixed(1)+'-'+hi.toFixed(1)+' m, yaw '+c.yawRate.toFixed(2)+
    ' slip '+c.slip.toFixed(2)+' smoke-ish '+(c.burn*c.slip).toFixed(2))
}
// wet surface still works
{
  const c=car(1,{x:0,z:0,h:0},'muscle',0xff,'player')
  for(let i=0;i<120;i++)drive(c,{...neutral,gas:1,brake:1},city,1,dt)
  console.log('=== wet burnout burn',c.burn.toFixed(2),'speed',c.speed.toFixed(2),'rearSpin',c.rearSpin.toFixed(1))
}
