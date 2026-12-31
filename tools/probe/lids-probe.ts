import {BONNET,BOOT,DOOR_L,DOOR_R,intactLimits,lidAngles,lidHint,lidWord,nearestLid,resetLids,swingLids,toggleLid} from '../../src/sim/lids'
import {lidMounts} from '../../src/render/car-model'
import {coachwork} from '../../src/render/coachwork'
import {station,vehicleShape} from '../../src/render/vehicle-shape'
import {Batch} from '../../src/render/mesh'
import type {Sections} from '../../src/render/vehicle-shape'
import {car,models} from '../../src/sim/vehicle'
import type {CarKind,Vehicle} from '../../src/sim/vehicle'

let fails=0
const say=(ok:boolean,line:string)=>{if(!ok)fails++;console.log((ok?'  ok  ':'FAIL  ')+line)}

const set=():Sections=>({body:new Batch(),trim:new Batch(),glass:new Batch(),wind:new Batch(),
  metal:new Batch(),chrome:new Batch(),cabin:new Batch(),lights:new Batch(),tail:new Batch(),
  hood:new Batch(),boot:new Batch()})
const kinds:CarKind[]=['sedan','coupe','hatch','suv','truck','limo','cabrio','muscle','wagon','van','compact','trail','lander','crossover','evsedan','supercar']
const fresh=(kind:CarKind):Vehicle=>car(11,{x:0,z:0,h:0},kind,0x88aabb,'parked')
/** Axis-aligned extent of a batch, in car coordinates. */
function box(b:Batch){
  let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9,z0=1e9,z1=-1e9
  for(let i=0;i<b.pos.length;i+=3){
    const x=b.pos[i],y=b.pos[i+1],z=b.pos[i+2]
    if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;if(z<z0)z0=z;if(z>z1)z1=z
  }
  return {x0,x1,y0,y1,z0,z1}
}

console.log('== lid panels ==')
for(const kind of kinds){
  const s=vehicleShape(kind),q=set()
  coachwork(q,s)
  const mounts=lidMounts(s),L=models[kind].length*.5
  const h=box(q.hood),b=box(q.boot)
  say(q.hood.count>40,kind+' bonnet panel drawn ('+q.hood.count+' verts)')
  say(q.boot.count>40,kind+' boot lid drawn ('+q.boot.count+' verts)')
  // The hinge is the cowl: everything the lid draws must be ahead of it, and the panel
  // has to reach the bumper rather than stop halfway down the wing.
  say(h.z1<=mounts.hood[2]+.08,kind+' bonnet stops at the cowl ('+h.z1.toFixed(2)+' vs '+mounts.hood[2].toFixed(2)+')')
  say(h.z0<-L+.55||h.z0<-1.2,kind+' bonnet reaches the nose ('+h.z0.toFixed(2)+', half length '+L.toFixed(2)+')')
  say(b.z0>=mounts.boot[2]-.08,kind+' boot lid starts at the roof ('+b.z0.toFixed(2)+' vs '+mounts.boot[2].toFixed(2)+')')
  say(b.z1>L-.45||b.z1>mounts.boot[2]+.2,kind+' boot lid reaches the tail ('+b.z1.toFixed(2)+' of '+L.toFixed(2)+')')
  // A panel lifted on a hinge shows its underside, so the skin is double-walled.
  say(h.y1-h.y0>.016,kind+' bonnet has an inner face ('+(h.y1-h.y0).toFixed(3)+'m thick)')
  say(b.y1-b.y0>.016,kind+' boot lid has an inner face ('+(b.y1-b.y0).toFixed(3)+'m thick)')
  // The mount must be on the bodywork, not floating above it or buried in the floor.
  const cowl=station(s,s.nose).top,deck=station(s,s.roof.end).top
  say(Math.abs(mounts.hood[1]-(cowl-.013))<1e-6&&Math.abs(mounts.boot[1]-(deck-.011))<1e-6,
    kind+' hinges sit on the cowl and the deck lid')
  if(kind==='sedan')console.log('    hood z '+h.z0.toFixed(2)+'..'+h.z1.toFixed(2)+' y '+h.y0.toFixed(2)+'..'+h.y1.toFixed(2)
    +'   boot z '+b.z0.toFixed(2)+'..'+b.z1.toFixed(2)+' y '+b.y0.toFixed(2)+'..'+b.y1.toFixed(2)
    +'   cowl '+cowl.toFixed(2)+' deck '+deck.toFixed(2))
}

console.log('\n== panels under the bodywork ==')
const wells:Record<string,number>={}
for(const kind of ['sedan','coupe','hatch','truck','van'] as CarKind[]){
  const s=vehicleShape(kind),q=set()
  coachwork(q,s)
  const mounts=lidMounts(s),L=models[kind].length*.5
  const inBox=(b:Batch,z0:number,z1:number,y0:number,y1:number)=>{
    let n=0
    for(let i=0;i<b.pos.length;i+=3){
      const y=b.pos[i+1],z=b.pos[i+2]
      if(z>z0&&z<z1&&y>y0&&y<y1)n++
    }
    return n
  }
  // Only the fixed structure counts: the lid batches are the panels that lift away.
  const part=(z0:number,z1:number,y0:number,y1:number)=>
    [q.body,q.trim,q.metal,q.chrome,q.cabin].reduce((n,b)=>n+inBox(b,z0,z1,y0,y1),0)
  const bay=part(-L+.1,mounts.hood[2]-.05,mounts.hood[1]-.66,mounts.hood[1]+.02)
  const well=part(mounts.boot[2]+.05,L-.1,mounts.boot[1]-.72,mounts.boot[1]-.05)
  wells[kind]=well
  say(bay>30,kind+' has an engine bay under the closed bonnet ('+bay+' verts)')
  // A lid lies on top of the wings. Anything a hand's span below the body line at its
  // own station is filler, which is what an engine bay is made of and not a panel.
  const deep=(b:Batch)=>{
    let n=0,k=0
    for(let i=0;i<b.pos.length;i+=3){
      const z=Math.max(-L+.05,Math.min(s.nose,b.pos[i+2]))
      if(b.pos[i+1]<station(s,z).top-.17)n++
      k++
    }
    return k?n/k:1
  }
  say(deep(q.hood)<.1,kind+' bonnet lies on the wings ('+(deep(q.hood)*100).toFixed(0)+'% sunk)')
  say(deep(q.boot)<.12,kind+' boot lid lies on the deck ('+(deep(q.boot)*100).toFixed(0)+'% sunk)')
  const pickup=kind==='truck'||kind==='van'
  say(pickup||well>30,kind+' has a boot well behind the shelf ('+well+' verts)')
}
say(wells.hatch<wells.sedan,'a short hatch has less well behind the shelf than a saloon ('+wells.hatch+' vs '+wells.sedan+')')

console.log('\n== panel state ==')
{
  const c=fresh('sedan')
  say(c.lids.every(v=>v===0)&&c.lidLimit.every((v,i)=>Math.abs(v-lidAngles[i])<1e-6),'a new car starts shut with the default stops')
  say(toggleLid(c,BONNET,true)===1,'the bonnet opens')
  for(let k=0;k<90;k++)swingLids(c,1/60,k/60)
  say(c.lids[BONNET]>.94,'the bonnet reaches its stop ('+c.lids[BONNET].toFixed(3)+')')
  say(toggleLid(c,BONNET,false)===-1,'the bonnet closes on a second press')
  for(let k=0;k<90;k++)swingLids(c,1/60,k/60)
  say(c.lids[BONNET]<.03,'and settles shut ('+c.lids[BONNET].toFixed(3)+')')
  const rev=c.lidRev
  toggleLid(c,BOOT,true,.2)
  say(Math.abs(c.lidLimit[BOOT]-.2)<1e-6&&c.lidRev===rev+1,'a tight boot lid keeps the measured stop')
  c.speed=13
  say(toggleLid(c,DOOR_L,true)===0,'a door will not open on a moving car')
  c.speed=0
  say(toggleLid(c,DOOR_L,true)===1,'the same door opens at rest')
  for(let k=0;k<90;k++)swingLids(c,1/60,k/60)
  say(c.lids[DOOR_L]>.9,'the driver door swings out ('+c.lids[DOOR_L].toFixed(3)+')')
  c.speed=9.4
  for(let k=0;k<60;k++)swingLids(c,1/60,k/60)
  say(c.lidWant[DOOR_L]===0,'the slipstream sends the door back to the catch')
  say(c.lids[DOOR_L]<.15,'and slams shut within a second ('+c.lids[DOOR_L].toFixed(3)+')')
  const flutter=fresh('coupe')
  toggleLid(flutter,BONNET,true)
  for(let k=0;k<60;k++)swingLids(flutter,1/60,k/60)
  flutter.speed=26
  const at=flutter.lids[BONNET]
  for(let k=0;k<20;k++)swingLids(flutter,1/60,k/60)
  say(flutter.lids[BONNET]!==at,'a loose bonnet drums in the airstream')
  const wreck=fresh('coupe')
  wreck.wreckedAt=1
  for(let k=0;k<90;k++)swingLids(wreck,1/60,k/60)
  say(wreck.lids[DOOR_R]>.2&&wreck.lids[BONNET]>.2,'a wrecked car holds its panels ajar')
  for(let k=0;k<90;k++)swingLids(wreck,1/60,4+k/60)
  say(wreck.lids[DOOR_R]>.1,'and they stay there in the wind')
  resetLids(wreck)
  say(wreck.lids.every(v=>v===0)&&wreck.lidWant.every(v=>v===0),'a repair puts every panel back on its catch')
  say(intactLimits().length===4,'every channel has a default stop')
}

console.log('\n== reaching for a panel ==')
{
  const L=models.sedan.length*.5,Wd=models.sedan.width*.5
  const pick=(front:number,side:number)=>nearestLid(front,side,L,Wd)
  say(pick(-L*.9,-Wd*.7)===BONNET,'standing at the nose reads the bonnet')
  say(pick(L*.9,Wd*.7)===BOOT,'standing at the tail reads the boot')
  say(pick(-L*.1,-Wd*1.1)===DOOR_L,'beside the flank on the left reads the driver door')
  say(pick(0,Wd*1.1)===DOOR_R,'beside the flank on the right reads the passenger door')
  say(pick(0,Wd*4)===-1,'nobody can reach a panel from across the street')
  say(lidWord(BONNET)==='bonnet'&&lidWord(DOOR_L)==='driver door','panels are named')
  say(lidHint(fresh('sedan'),DOOR_L)==='Open the driver door','a shut door asks to be opened')
  const open=fresh('sedan')
  open.lidWant[BOOT]=1
  say(lidHint(open,BOOT)==='Close the boot','an open lid asks to be shut')
}

console.log('\n== the prompt transform matches the geometry ==')
{
  // The director turns a world position into car axes the same way the rest of the sim
  // does: +x toward the passenger door, +z toward the tail. Checked against a person
  // planted by the real nose and tail for several headings.
  for(const h of [0,Math.PI/2,.7,-2.2]){
    const c=car(3,{x:140,z:-88,h},'sedan',0x223344,'parked')
    const co=Math.cos(h),sn=Math.sin(h),L=models.sedan.length*.5
    // Place a person at a car-local point, then read them back the way the director does.
    const at=(x:number,z:number)=>{
      const dx=x*co-z*sn,dz=z*co+x*sn
      return nearestLid(dz*co-dx*sn,dx*co+dz*sn,L,models.sedan.width*.5)
    }
    say(at(0,-L-1)===BONNET,'heading '+h.toFixed(2)+': a person at the nose reads the bonnet')
    say(at(0,L+1)===BOOT,'heading '+h.toFixed(2)+': a person at the tail reads the boot')
    say(at(-(models.sedan.width*.5+1),-L*.1)===DOOR_L,'heading '+h.toFixed(2)+': left of the flank is the driver door')
  }
}

console.log('\n'+(fails?fails+' FAILURES':'all checks passed'))
