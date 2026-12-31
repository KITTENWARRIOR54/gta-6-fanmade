
import {registerGlazing,paneStrike,shootPane,glazingFor,pierce} from '../../src/sim/glass'
import {entrances} from '../../src/render/vehicle-doors'
import {coachwork} from '../../src/render/coachwork'
import {vehicleShape} from '../../src/render/vehicle-shape'
import {Batch} from '../../src/render/mesh'
import type {Sections} from '../../src/render/vehicle-shape'
import type {CarKind,Vehicle} from '../../src/sim/vehicle'

const set=():Sections=>({body:new Batch(),trim:new Batch(),glass:new Batch(),wind:new Batch(),
  metal:new Batch(),chrome:new Batch(),cabin:new Batch(),lights:new Batch(),tail:new Batch(),
  hood:new Batch(),boot:new Batch()})

const kinds:CarKind[]=['sedan','coupe','hatch','suv','truck','limo','cabrio','muscle','wagon','van','compact','trail','lander','crossover','evsedan','supercar']
let fails=0
const say=(ok:boolean,line:string)=>{if(!ok)fails++;console.log((ok?'  ok  ':'FAIL  ')+line)}

function check(kind:CarKind){
  const shape=vehicleShape(kind)
  const q=set(),doorQ=set()
  const door={side:1,q:doorQ}
  coachwork(q,shape,door)
  const g=entrances(q,shape,door,false)!
  const wind=q.wind.count,leaf=doorQ.wind.count
  say(g.panes.length>0,kind+': '+g.panes.length+' panes, belt '+g.belt.toFixed(3))
  // Ranges must sit inside the batch they were recorded against, and never overlap.
  const spans:[number,number,string][]=[]
  for(const p of g.panes){
    const r=g.ranges[p.id]
    const total=(r.cols+1)*(r.rows+1)
    const cap=p.mesh==='wind'?wind:leaf
    const good=r.start>=0&&r.start+total<=cap
    spans.push([r.start,r.start+total,p.mesh])
    say(good,kind+' pane '+p.id+' grid '+r.cols+'x'+r.rows+' at '+r.start+' fits '+p.mesh+' ('+cap+' verts)')
    // Every index the grid pushed must reference a vertex that exists.
    const bad=p.mesh==='wind'?q.wind:doorQ.wind
    let over=0
    for(const i of bad.idx)if(i>=cap)over++
    say(over===0,kind+' pane batch indices in range ('+over+' stray)')
  }
  spans.sort((a,b)=>a[0]-b[0])
  let clash=0
  for(let i=1;i<spans.length;i++)if(spans[i][0]<spans[i-1][1]&&spans[i][2]===spans[i-1][2])clash++
  say(clash===0,kind+' pane ranges do not overlap ('+clash+')')
  // Triangles must never span the model: the widest edge of a pane cell is a few
  // centimetres, so a stray index shows up as an absurd edge length.
  const probe=(b:Batch,label:string)=>{
    const p=b.pos,idx=b.idx
    let worst=0,at=-1
    for(let k=0;k<idx.length;k+=3){
      const A=idx[k]*3,B=idx[k+1]*3,C=idx[k+2]*3
      const e=Math.max(Math.hypot(p[A]-p[B],p[A+1]-p[B+1],p[A+2]-p[B+2]),
        Math.hypot(p[B]-p[C],p[B+1]-p[C+1],p[B+2]-p[C+2]),
        Math.hypot(p[A]-p[C],p[A+1]-p[C+1],p[A+2]-p[C+2]))
      if(e>worst){worst=e;at=idx[k]}
    }
    say(worst<.28,kind+' '+label+' longest triangle edge '+worst.toFixed(3)+'m (vertex '+at+')')
  }
  probe(q.wind,'wind')
  probe(doorQ.wind,'door-wind')
  if(kind==='sedan')for(const pp of g.panes)console.log('    pane '+pp.id+' '+pp.mesh+' corners '+pp.corners.map(v=>'('+v.map(n=>n.toFixed(2)).join(',')+')').join(' '))
  registerGlazing(kind,kind,g,true)
  return g
}

const fake=(kind:CarKind,x:number,y:number,z:number,h:number):Vehicle=>
  ({kind,id:7,role:'parked',x,y,z,h,vx:0,vz:0,speed:0,heading:h,model:{length:5,width:2,height:1.5},
    glass:Float32Array.from({length:6},()=>1),punctures:[],glassRev:0,panels:[0,0,0,0,0,0],
    dents:[],dentRev:0,health:100,ignition:undefined}) as unknown as Vehicle

console.log('== geometry ==')
for(const k of kinds)check(k)

console.log('\n== ballistics: a sedan parked facing -z ==')
const sedan=glazingFor('sedan')!
const c=fake('sedan',0,0,0,0)
const hit=(px:number,py:number,pz:number,tx:number,ty:number,tz:number)=>{
  const dx=tx-px,dy=ty-py,dz=tz-pz
  return paneStrike(c,px,py,pz,dx,dy,dz)
}
let r=hit(0,1.42,-9,0,1.15,0.6)
say(!!r&&r.pane.id===0,'shot at the windscreen from the front reports pane '+(r?r.pane.id:'none'))
r=hit(9,1.3,0,-9,1.2,0)
say(!!r&&r.pane.id===3,'shot from the right reports the right door pane '+(r?r.pane.id:'none'))
r=hit(0,.55,-9,0,.5,-1.4)
say(!r,'shot into the hood below the beltline stays sheet metal')
r=hit(0,2.6,-9,0,.6,1.2)
say(!r||r.pane.id===0,'shot into the roof does not report a far window ('+(r?r.pane.id:'clear')+')')
r=hit(9,.35,0,-9,.35,1.2)
say(!r,'shot through the rocker panel is not glass')
// Through the hole it just made.
const wind=sedan.panes.find(p=>p.id===0)!
shootPane(c,wind,r?r.u:.5,r?r.v:.5,1)
const before=c.glassRev
shootPane(c,sedan.panes.find(p=>p.id===3)!,.5,.5,1)
say(c.glassRev>before,'shooting a pane bumps the revision counter')
const clear=paneStrike(c,9,1.2,0,-9,0,0)
say(clear===null||c.glass[clear.pane.id]<=.04,'a blown sheet stops reporting hits')
say(pierce('rifle',wind,1)>pierce('revolver',wind,1),'a rifle carries more through laminated glass than a handgun')
console.log('\n'+(fails?fails+' FAILURES':'all checks passed'))
