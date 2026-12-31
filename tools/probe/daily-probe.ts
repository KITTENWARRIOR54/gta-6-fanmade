import {City} from '../../src/world/city'
import {FootTraffic} from '../../src/sim/walkers'
import {shops} from '../../src/world/shops'
import {distSq} from '../../src/core/math'

const city=new City()
const crowd=new FootTraffic(city)
const c=crowd as any
const p={x:0,z:0}

const starts=(clock:number)=>{
  for(const w of crowd.people){w.plan=0;w.act=undefined;w.hidden=undefined;w.escape=undefined;w.outrage=undefined;w.stare=undefined;w.panic=0}
  const seen=new Set<number>()
  const kinds:Record<string,number>={}
  for(let t=0;t<60*140;t++){
    crowd.step(1/60,p,null,false,[],undefined,[],clock)
    for(const w of crowd.people){
      if(w.act&&!seen.has(w.id)){seen.add(w.id);kinds[w.act.kind]=(kinds[w.act.kind]??0)+1}
      if(!w.act)seen.delete(w.id)
    }
  }
  return {total:seen.size,kinds}
}
const day=starts(13),night=starts(3),morning=starts(7.2)
console.log('1pm unique actors doing something',day.total,day.kinds)
console.log('3am ',night.total,night.kinds)
console.log('7:12am',morning.total,morning.kinds)

// Forced full shop visit on a walker standing near a doorfront
const door=shops.map(s=>c.doorFront(s))
let pick:typeof crowd.people[number]|undefined
for(const w of crowd.people){
  if(w.act||w.escape||w.hidden||w.panic>0)continue
  if(door.some(d=>distSq(w,d)<26*26)){pick=w;break}
}
if(!pick){console.log('no walker near a shop; skipping forced visit')}
else{
  const a=pick
  c.enterShop(a)
  console.log('forced shop act:',a.act?.kind,'route points',a.escape?.length??0)
  let sawHidden=false,completed=false,maxStage=0
  const home={x:a.x,z:a.z}
  for(let t=0;t<60*240&&!completed;t++){
    crowd.step(1/60,home,null,false,[],undefined,[],13)
    if(a.hidden!==undefined)sawHidden=true
    maxStage=Math.max(maxStage,a.act?.stage??3)
    if(sawHidden&&!a.act)completed=true
  }
  console.log('browsed inside:',sawHidden,'rejoined street:',completed,'stage reached',maxStage,'finite',Number.isFinite(a.x)&&Number.isFinite(a.z),'on a block',a.block.w>0)
}

// Forced chat between two walkers close together
let pair:typeof crowd.people|undefined
outer:for(const w of crowd.people){
  if(w.act||w.hidden||w.panic>0||w.escape)continue
  const near=crowd.people.find(b=>b!==w&&!b.act&&!b.hidden&&b.panic<=0&&!b.escape&&distSq(b,w)<11*11)
  if(near){pair=[w,near];break outer}
}
if(!pair)console.log('no chat pair available')
else{
  const [w,b]=pair
  b.plan=1e9 // keep a candidate still so the guest arrives
  c.chatMeet(w)
  const guest=w.act?.other
  console.log('chat assigned host stage',w.act?.stage,'guest',guest?.act?.kind??'NONE','guest stage',guest?.act?.stage,'route',guest?.escape?.length??0)
  let met=false
  for(let t=0;t<60*60;t++){
    crowd.step(1/60,{x:w.x,z:w.z},null,false,[],undefined,[],13)
    if(w.act?.stage===1&&guest?.act?.stage===1)met=true
    if(t%120===0&&guest)console.log('t',t,'host',w.act?.stage,'guest',guest.act?.stage,'route',guest.escape?.length??'none','d',Math.sqrt(distSq(w,guest)).toFixed(2),'spd',guest.speed.toFixed(2),'idle',guest.idle.toFixed(2),'panic',guest.panic.toFixed(2),'wp',(guest.escape?.[0]?.x??0).toFixed(2),(guest.escape?.[0]?.z??0).toFixed(2),'at',(guest.x).toFixed(2),(guest.z).toFixed(2))
  }
  console.log('guest arrived and both stood chatting',met)
}

// A phone user should be frozen mid pavement
const ph=crowd.people.find(w=>!w.act&&!w.escape&&!w.hidden&&w.panic<=0&&distSq(w,p)<120*120)!
c.phone(ph)
for(let t=0;t<60*3;t++)crowd.step(1/60,{x:ph.x,z:ph.z},null,false,[],undefined,[],20)
console.log('phone user stopped walking',ph.speed<.35,'act present',ph.act?.kind==='phone')
// an alarm nearby must interrupt whatever they were doing
crowd.alarm(ph.x+2,ph.z+2,6)
crowd.step(1/60,{x:ph.x,z:ph.z},null,false,[],undefined,[],20)
console.log('car alarm interrupts phone call',ph.act===undefined,'they fled',ph.panic>0)
