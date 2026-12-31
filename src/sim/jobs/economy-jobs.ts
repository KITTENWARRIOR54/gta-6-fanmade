import {abs,angle,clamp,dist,max,round,sin,cos} from '../../core/math'
import type {Game} from '../game'
import type {Activity,Marker,Task,Action} from '../director'
import {orlaPoint} from '../../world/orla'
import {marlin} from '../../world/marlin'
import {layouts} from '../../world/landmarks'
import {DOMINOS,DEPOT,SECURITY_POSTS} from '../../world/pois'
import type {Vehicle} from '../vehicle'

/** The phone-economy jobs: warehouse loading, pizza runs, towing, security
 * rounds, street cleaning and hotel valet work. All of them share the
 * standard Activity frame — start at the marker, work the task panel,
 * get paid per piece or per round, abandon from the pause menu. */

const near=(g:Game,m:Marker,r=m.radius)=>dist(g.p,m)<r
const payday=(g:Game,amount:number,msg:string)=>{
  g.funds+=amount
  g.say(msg,'+$'+amount,2.2)
  g.cue('cash')
}

/** Amazon-style facility loading: box-by-box pay against a shared truck
 * that refreshes at 15 boxes, with a crew bonus for hauling most of a load. */
/** The depot truck parks in the middle aisle of the open parking parcel
 * (world/landmarks.ts reserves it), cab east and the open bay facing west
 * where the loaders work. */
export function amazonSite(){
  const lot=layouts.parkingLot
  const x=lot?.x??256,z=lot?.z??204
  return {truck:{x,z,h:0},load:{x:x-6.4,z}}
}
const amazonMarker=():Marker=>{const l=amazonSite().load
  return {x:l.x,z:l.z,label:'Amazon facility',symbol:'▤',key:'amazon',color:'gold',radius:5}}
export class AmazonLoader implements Activity {
  readonly id='amazon-loader'
  readonly title='Amazon Loader'
  readonly reward=0
  readonly start:Marker=amazonMarker()
  active=false
  loaded=0
  mine=0
  private cd=0
  private crewT=9
  ready(g:Game):boolean{return !g.jobs.busy||g.jobs.current===this}
  begin(g:Game){
    this.active=true;this.cd=0
    g.say(this.title,'Load boxes at the truck · $45–$95 a box',3.5)
    g.cue('notice')
  }
  private fill(g:Game){
    const bonus=this.mine>=10
    if(bonus)payday(g,525,'Full truck bonus — you hauled your share')
    else g.say('Truck refreshed','Another load rolls out.',3)
    g.cue('success')
    this.loaded=0;this.mine=0
  }
  private loadOne(g:Game,mine:boolean){
    this.loaded++
    if(mine){
      this.mine++
      payday(g,round(45+Math.random()*50),'Box loaded · '+this.loaded+'/15')
    }
    if(this.loaded>=15)this.fill(g)
  }
  tick(g:Game,dt:number){
    if(!this.active)return
    this.cd=max(0,this.cd-dt)
    // The rest of the crew keeps hauling while the truck is being worked.
    this.crewT-=dt
    if(this.crewT<=0){this.loadOne(g,false);this.crewT=11+Math.random()*8}
  }
  action(g:Game):Action|null{
    if(!this.active)return near(g,this.start)?{label:'Start loading shift',run:()=>g.jobs.start(this)}:null
    if(g.ride||dist(g.hero,amazonSite().load)>4.5||this.cd>0)return null
    return {label:`Load a box (${this.loaded}/15)`,run:()=>{
      this.cd=1.1
      this.loadOne(g,true)
      g.cue('latch')
    }}
  }
  task():Task{return {title:this.title,objective:'Stand at the truck side and load boxes with Use.',counter:this.loaded+'/15 boxes · yours '+this.mine}}
  marker(g:Game):Marker|null{return this.active?this.start:null}
  cancel(){this.active=false}
}

/** Domino's pizza runs out of the Canyon Avenue store in Porto Lume:
 * pick up branded boxes at the counter, run them out, earn by distance+tip.
 * `dominos` is the live storefront from world/pois.ts, updated at city build. */
export const dominos=DOMINOS
export class PizzaRun implements Activity {
  readonly id='pizza-run'
  readonly title="Domino's Pizza Run"
  readonly reward=0
  get start():Marker{return {x:DOMINOS.x,z:DOMINOS.z,label:"Domino's Pizza",symbol:'▣',key:'dominos',color:'coral',radius:5}}
  active=false
  carrying=false
  rounds=0
  customer:Marker|null=null
  private departAt=0
  private departDist=0
  ready(g:Game):boolean{return !g.jobs.busy||g.jobs.current===this}
  begin(g:Game){
    this.active=true;this.carrying=false;this.rounds=0
    g.say(this.title,'Pick up at the counter on Canyon Avenue',3.5)
    g.cue('notice')
  }
  private newCustomer(g:Game){
    for(let tries=0;tries<12;tries++){
      const spot=g.city.roads.nearest({x:600+Math.random()*320,z:290+Math.random()*330})
      const d=dist(spot,dominos)
      if(d<240||d>880)continue
      this.customer={x:spot.x,z:spot.z,label:'Delivery · '+spot.road.name,symbol:'⌂',key:'pizza-drop',color:'coral',radius:10}
      this.departAt=g.time;this.departDist=d
      g.jobs.guide({...this.customer,name:this.customer.label,job:true},true)
      return
    }
    this.customer={...this.start}
  }
  private deliver(g:Game){
    const elapsed=Math.max(1,g.time-this.departAt)
    const par=this.departDist/13+50
    const tip=clamp(round((par-elapsed)*3.2),0,260)
    const pay=clamp(round(150+this.departDist*.5)+tip,350,800)
    this.rounds++
    this.carrying=false;this.customer=null
    payday(g,pay,`Delivered · ${this.departDist.toFixed(0)}m${tip>0?' · +$'+tip+' tip':''}`)
    g.cue('success')
  }
  tick(g:Game,_dt:number){
    if(!this.active||!this.carrying||!this.customer)return
    const speed=g.ride?abs(g.ride.speed):0
    if(dist(g.p,this.customer)<12&&speed<3.5)this.deliver(g)
  }
  action(g:Game):Action|null{
    if(!this.active)return near(g,this.start)?{label:'Start pizza shift',run:()=>g.jobs.start(this)}:null
    if(!this.carrying&&!g.ride&&dist(g.hero,this.start)<4.8)
      return {label:'Pick up the pizzas',run:()=>{
        this.carrying=true
        this.newCustomer(g)
        g.cue('latch')
        g.say('Order up','Hot boxes — mind the roof sign.',3)
      }}
    if(this.carrying&&this.customer&&dist(g.p,this.customer)<12)
      return {label:'Deliver the pizzas',run:()=>this.deliver(g)}
    return null
  }
  task():Task{
    return this.carrying&&this.customer
      ?{title:this.title,objective:'Drop the pizzas at '+this.customer.label,counter:'Round '+(this.rounds+1)}
      :{title:this.title,objective:'Pick up an order at the Domino\'s counter.'}
  }
  marker(g:Game):Marker|null{return this.carrying?this.customer:this.start}
  cancel(){this.active=false;this.carrying=false;this.customer=null}
}

/** Tow operator: find the stranded car, hook it, haul it back to Motor Works. */
export class TowJob implements Activity {
  readonly id='tow-operator'
  readonly title='Tow Operator'
  readonly reward=0
  readonly start:Marker={...marlin.marker,label:'Vantage Motor Works',symbol:'⚓',key:'tow-yard',color:'gold',radius:14}
  active=false
  towed:Vehicle|null=null
  stranded:Vehicle|null=null
  private strandedAt={x:0,z:0}
  ready(g:Game):boolean{return !g.jobs.busy||g.jobs.current===this}
  begin(g:Game){
    this.active=true;this.towed=null
    this.pickStranded(g)
    g.say(this.title,'Recover the stranded car to Motor Works',3.5)
    g.cue('notice')
  }
  private pickStranded(g:Game){
    const cands=g.autos.filter(c=>c.role==='parked'&&dist(c,g.hero)>140&&dist(c,g.hero)<480&&
      !(abs(c.x-164)<17&&abs(c.z-99)<18))
    const c=cands[Math.floor(Math.random()*cands.length)]
    if(!c)return
    this.stranded=c
    this.strandedAt={x:c.x,z:c.z}
    c.health=Math.min(c.health,38)
  }
  tick(g:Game,_dt:number){
    if(!this.active||!this.towed||!g.ride)return
    const t=this.towed,r=g.ride
    const back={x:r.x-sin(r.h)*(r.model.length*.5+t.model.length*.5+1.1),z:r.z+cos(r.h)*(r.model.length*.5+t.model.length*.5+1.1)}
    t.x+= (back.x-t.x)*.35; t.z+=(back.z-t.z)*.35
    t.h+=angle(r.h-t.h)*.3
    t.vx=0;t.vz=0;t.speed=0
    if(dist(r,this.start)<11&&abs(r.speed)<2.5){
      const d=dist(this.strandedAt,{x:marlin.marker.x,z:marlin.marker.z})
      const pay=clamp(round(220+d*.9),320,620)
      t.role='parked'
      this.towed=null;this.stranded=null
      payday(g,pay,'Car recovered to Motor Works')
      g.cue('success')
      this.pickStranded(g)
      g.jobs.guide(this.marker(g)?{...this.marker(g)!,name:this.marker(g)!.label,job:true}:null,true)
    }
  }
  action(g:Game):Action|null{
    if(!this.active)return near(g,this.start)?{label:'Start tow shift',run:()=>g.jobs.start(this)}:null
    if(!this.towed&&this.stranded&&g.ride&&dist(g.ride,this.stranded)<9)
      return {label:'Hook up the tow',run:()=>{
        this.towed=this.stranded
        g.cue('latch')
        g.say('Hitched','Easy does it — Motor Works, across town.',3)
        g.jobs.guide({...this.start,name:this.start.label,job:true},true)
      }}
    return null
  }
  task():Task{
    return this.towed?{title:this.title,objective:'Haul it back to Vantage Motor Works.',counter:'On the hook'}
      :this.stranded?{title:this.title,objective:'Reach the stranded car and hook it up.'}
      :{title:this.title,objective:'Report to Motor Works.'}
  }
  marker(g:Game):Marker|null{
    if(!this.active)return this.start
    return this.towed?this.start:this.stranded?{x:this.stranded.x,z:this.stranded.z,label:'Stranded car',symbol:'⚠',key:'tow-car',color:'gold',radius:9}:this.start
  }
  cancel(){this.active=false;if(this.towed)this.towed.role='parked';this.towed=null;this.stranded=null}
}

/** Security rounds: check in at five real storefronts/frontages. The posts
 * are the live SECURITY_POSTS objects anchored by world/pois.ts at city build. */
const POSTS:Marker[]=SECURITY_POSTS
const depotMarker=():Marker=>({x:DEPOT.x,z:DEPOT.z,label:DEPOT.label,symbol:'♻',key:'cleaner-depot',color:'mint',radius:7})
export class SecurityRounds implements Activity {
  readonly id='security-rounds'
  readonly title='Security Rounds'
  readonly reward=250
  readonly start:Marker=POSTS[0]
  active=false
  done=new Set<string>()
  ready(g:Game):boolean{return !g.jobs.busy||g.jobs.current===this}
  begin(g:Game){
    this.active=true;this.done=new Set()
    g.say(this.title,'Check in at all five posts · $80 a post',3.5)
    g.cue('notice')
  }
  tick(g:Game,_dt:number){
    if(!this.active)return
    for(const post of POSTS){
      if(this.done.has(post.key)||dist(g.p,post)>=post.radius)continue
      this.done.add(post.key)
      payday(g,80,'Checked in · '+post.label)
      if(this.done.size>=POSTS.length){
        this.active=false
        g.jobs.end(true,'All posts checked — quiet night',250)
      }
    }
  }
  action(g:Game):Action|null{
    return !this.active&&near(g,this.start)?{label:'Start security rounds',run:()=>g.jobs.start(this)}:null
  }
  task():Task{return {title:this.title,objective:'Drive the rounds — check in at each post.',counter:this.done.size+'/5 posts'}}
  marker(g:Game):Marker|null{return POSTS.find(p=>!this.done.has(p.key))??this.start}
  cancel(){this.active=false}
}

/** Street cleaner: roll slow over the litter points in the Palmera blocks. */
export class StreetCleaner implements Activity {
  readonly id='street-cleaner'
  readonly title='Street Cleaner'
  readonly reward=200
  get start():Marker{return depotMarker()}
  active=false
  points:Marker[]=[]
  cleaned=new Set<string>()
  ready(g:Game):boolean{return !g.jobs.busy||g.jobs.current===this}
  begin(g:Game){
    this.active=true;this.cleaned=new Set();this.points=[]
    for(let i=0;i<8;i++){
      const a=Math.random()*Math.PI*2,d=90+Math.random()*280
      const spot=g.city.roads.nearest({x:DEPOT.x+Math.sin(a)*d,z:DEPOT.z+Math.cos(a)*d})
      this.points.push({x:spot.x,z:spot.z,label:'Litter point',symbol:'♻',key:'litter-'+i,color:'mint',radius:4})
    }
    g.say(this.title,'Sweep the litter points · $60 each',3.5)
    g.cue('notice')
  }
  tick(g:Game,_dt:number){
    if(!this.active)return
    const speed=g.ride?abs(g.ride.speed):g.hero.speed
    if(speed>13)return
    for(const pt of this.points){
      if(this.cleaned.has(pt.key)||dist(g.p,pt)>=4)continue
      this.cleaned.add(pt.key)
      payday(g,60,'Swept clean · '+this.cleaned.size+'/8')
      g.cue('clean')
      if(this.cleaned.size>=this.points.length){
        this.active=false
        g.jobs.end(true,'Blocks are spotless',200)
      }
    }
  }
  action(g:Game):Action|null{
    return !this.active&&near(g,this.start)?{label:'Start cleaning shift',run:()=>g.jobs.start(this)}:null
  }
  task():Task{return {title:this.title,objective:'Roll slow over each litter point to sweep it.',counter:this.cleaned.size+'/8 swept'}}
  marker(g:Game):Marker|null{return this.points.find(p=>!this.cleaned.has(p.key))??this.start}
  cancel(){this.active=false}
}

/** Hotel valet: fetch guest cars from the Meridian frontage and park them. */
export class ValetRun implements Activity {
  readonly id='valet'
  readonly title='Meridian Valet'
  readonly reward=150
  readonly start:Marker={...orlaPoint,label:'The Meridian',symbol:'V',key:'valet-door',color:'gold',radius:6}
  active=false
  private car:Vehicle|null=null
  private riding=false
  private parkSpot={x:118,z:-398}
  private round=0
  ready(g:Game):boolean{return !g.jobs.busy||g.jobs.current===this}
  begin(g:Game){
    this.active=true;this.round=0
    this.pickCar(g)
    g.say(this.title,'Park the guests\' cars round back · $90 a car',3.5)
    g.cue('notice')
  }
  private pickCar(g:Game){
    const cands=g.autos.filter(c=>c.role==='parked'&&dist(c,orlaPoint)<60)
    this.car=cands[0]??null
    if(this.car)g.jobs.guide({x:this.car.x,z:this.car.z,name:'Guest car',key:'valet-car',job:true},true)
  }
  tick(g:Game,_dt:number){
    this.riding=!!(this.car&&g.ride===this.car)
    if(!this.active||!this.car||g.ride!==this.car)return
    if(dist(g.ride,this.parkSpot)<8&&abs(g.ride.speed)<1){
      this.round++
      payday(g,90,'Parked · car '+(this.round+1)+'/3')
      g.cue('success')
      const doneRound=this.round
      this.car=null
      if(doneRound>=3){
        this.active=false
        g.jobs.end(true,'Guests are happy, keys are safe',150)
      }else this.pickCar(g)
    }
  }
  action(g:Game):Action|null{
    return !this.active&&near(g,this.start)?{label:'Start valet shift',run:()=>g.jobs.start(this)}:null
  }
  task():Task{
    return this.riding
      ?{title:this.title,objective:'Park it in the marked bay out back.',counter:'Car '+(this.round+1)+'/3'}
      :{title:this.title,objective:'Take the guest car from the frontage.'}
  }
  marker(g:Game):Marker|null{
    if(!this.active)return this.start
    if(this.car&&g.ride===this.car)return {x:this.parkSpot.x,z:this.parkSpot.z,label:'Parking bay',symbol:'P',key:'valet-bay',color:'gold',radius:8}
    return this.car?{x:this.car.x,z:this.car.z,label:'Guest car',symbol:'V',key:'valet-car',color:'gold',radius:7}:this.start
  }
  cancel(){this.active=false;this.car=null}
}
