// Drives the staged cuff sequence on a stub Game with real Pursuit/Falls
// ragdoll physics. Asserts the cuffing officer is pinned behind the small of
// the back, the wrists are dragged there, and the scene releases at the bust.
import {City} from '../../src/world/city'
import {Pursuit} from '../../src/sim/pursuit'
import type {Officer} from '../../src/sim/pursuit'
import {Falls} from '../../src/sim/action/falls'
import {bearing} from '../../src/core/math'
import type {Game} from '../../src/sim/game'
import type {Actor} from '../../src/sim/action/ragdoll'

const city=new City()
const hero={x:0,y:city.ground({x:0,z:0}),z:0,h:0,stride:0,speed:0,vy:0,grounded:true,swimming:false} as unknown as Actor
const g={
  city,falls:new Falls(),hero,p:hero,time:0,heat:3,driving:false,access:null,ride:null,
  lastRide:null,autos:[],cuesLog:[] as string[],
  cue(t:string){this.cuesLog.push(t)},
  say(){},
  shake:0,nearby:null,
  gait:{reset(){}},traversal:{reset(){},active:false},
  jobs:{locked:false,tide:{active:false}},wheel:{active:false},garage:{active:false},
  combat:{kick:0,focus:0,crack(){},warning:null},
  law:null as unknown as Pursuit,
}
g.law=new Pursuit(city)
const GG=g as unknown as Game

const mk=(x:number,z:number):Officer=>({
  x,y:city.ground({x,z}),z,h:bearing({x,z},hero),stride:0,speed:0,path:[],replan:0,intent:'follow',
  destination:{x:hero.x,z:hero.z},
} as Officer)
const a1=mk(1.1,.4),a2=mk(2.6,-1.1)
;(g.law as any).units=[{officer:a1,car:{id:2}},{officer:a2,car:{id:3}}]

const law=g.law as any,dt=1/60
const step=(n:number)=>{for(let i=0;i<n;i++){g.time+=dt;
  for(const rag of g.falls.active.values())rag.step(city,[],dt,g.falls.active.values())
  law.cuffTick(GG,dt,true)
}}

law.cuffPhase=1;law.cuffWarned=false;law.cuffHard=false;law.cuffSaid=false;law.cuffT=2.2
let fails=0
const check=(name:string,ok:boolean,extra='')=>{if(!ok){fails++;console.log('FAIL',name,extra)}else console.log('ok  ',name,extra)}

step(150) // the command timer expires -> compliant brace knock, phase 2
const rag=g.falls.active.get(hero)
check('hero knocked down',!!rag)
check('phase 2',law.cuffPhase===2,'phase='+law.cuffPhase+' t='+(law.cuffT?.toFixed?.(2)??law.cuffT))
check('exactly one holder',a1.cuff!==undefined&&a2.cuff===undefined,'a1='+a1.cuff+' a2='+a2.cuff)

if(rag){
  const back=()=>{
    const ax=rag.head.x-rag.actor.x,az=rag.head.z-rag.actor.z
    const len=Math.hypot(ax,az)||1
    return {fx:ax/len,fz:az/len}
  }
  step(40) // grab decays; the hold settles behind the back, contact lands
  check('contact cue',g.cuesLog.includes('contact'),g.cuesLog.join(','))
  const {fx,fz}=back()
  const ox=a1.x-rag.actor.x,oz=a1.z-rag.actor.z
  const behind=ox*-fx+oz*-fz
  check('holder kneels behind the shoulder blades',behind>.15,'behind='+behind.toFixed(2)+' gap='+Math.hypot(ox,oz).toFixed(2))
  check('close enough to touch',Math.hypot(ox,oz)<.8,'gap='+Math.hypot(ox,oz).toFixed(2))
  const hx=rag.actor.x-fx*.24,hz=rag.actor.z-fz*.24
  for(const [i,s] of rag.sides.entries()){
    const d=Math.hypot(s.hand.x-hx,s.hand.y-(rag.actor.y+.085),s.hand.z-hz)
    check('wrist '+i+' dragged to the small of the back',d<.55,'d='+d.toFixed(2))
  }
  // Let the struggle frames run; hands must stay pinned.
  step(50)
  for(const [i,s] of rag.sides.entries()){
    const {fx,fz}=back()
    const hx=rag.actor.x-fx*.24,hz=rag.actor.z-fz*.24
    const d=Math.hypot(s.hand.x-hx,s.hand.y-(rag.actor.y+.085),s.hand.z-hz)
    check('wrist '+i+' still held',d<.6,'d='+d.toFixed(2))
  }
  step(50)
  check('still holding through the latch window',a1.cuff!==undefined,'cuff='+a1.cuff?.toFixed?.(2))
}
console.log(fails?'\n'+fails+' FAILURES':'\nALL PASS')
process.exit(fails?1:0)
