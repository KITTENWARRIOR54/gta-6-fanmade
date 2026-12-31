import {abs,clamp,dist,distSq,max,round} from '../core/math'
import type {Point} from '../core/math'
import type {Game} from './game'
import type {Action} from './director'
import {equipment} from './action/loadout'
import {applyCar,captureCar,showroom} from './fleet'
import {intact} from './damage'
import {stock} from './tuning'
import {models,resetCar} from './vehicle'
import {GAS_POINTS} from '../world/gasstations'
import type {CarKind} from './vehicle'

/** The street economy: pockets inventory, gun/home/car ownership, the black
 * market, 911, safe storage, and the consumable highs. One instance per game,
 * saved inside the checkpoint blob (see sim/progress.ts). */

export interface StockItem {name:string,price:number,detail:string}
export const ITEMS:Record<string,StockItem>={
  weed:{name:'Weed',price:22,detail:'per gram, loose'},
  'weed-8th':{name:'Weed · 8th (3.5g)',price:75,detail:'Black market'},
  'weed-quarter':{name:'Weed · quarter (7g)',price:140,detail:'Black market'},
  'weed-half':{name:'Weed · half (14g)',price:250,detail:'Black market'},
  'weed-zip':{name:'Weed · zip (28g)',price:450,detail:'Black market'},
  sprite:{name:'Sprite 500ml',price:2.5,detail:'Gas station fizzy'},
  syrup:{name:'Cough syrup',price:35,detail:'Black market bottle'},
  cup:{name:'Foam cup',price:1,detail:'Stack two for a double'},
  cups2:{name:'Double cup',price:0,detail:'Two cups stacked'},
  purple:{name:'Purple sprite',price:0,detail:'Syrup mixed in — still to pour'},
  lean:{name:'Double-cup lean',price:0,detail:'Drinkable. Careful.'},
  chips:{name:'Crisps',price:2,detail:'Salty snack'},
  candy:{name:'Candy bar',price:1.5,detail:'Sugar rush'},
  soda:{name:'Cola',price:2,detail:'Cold soda'},
  slushy:{name:'Slushy',price:3.5,detail:'Gas station machine'},
}
export const SHELL_COMPANIES=[
  {id:'backwoods',name:'Backwoods',price:1.99,flavors:['Blueberry','Straight Up','French Vanilla','Cookies & Cream']},
  {id:'leafline',name:'Leafline',price:1.49,flavors:['Mango Kush','Cool Mint','Watermelon','Classic Leaf']},
  {id:'kona',name:'Kona Wraps',price:2.49,flavors:['Pineapple','Dolce Gold','Berry Blast','Natural']},
  {id:'vaporleaf',name:'VaporLeaf',price:0.99,flavors:['Original Green','Grape Ice','Cherry','Vanilla Bean']},
] as const
export const SLUSHY_FLAVORS=['Blue Raspberry','Cherry Cola','Lime Freeze','Grape Crush','Mango Tango','Fruit Punch'] as const
export const WEED_PACKS=[
  {id:'weed-8th',grams:3.5,price:75},{id:'weed-quarter',grams:7,price:140},
  {id:'weed-half',grams:14,price:250},{id:'weed-zip',grams:28,price:450},
]
export const STOLEN_GUNS:{gun:string,price:number}[]=[
  {gun:'p9',price:180},{gun:'smg9',price:450},{gun:'carbine',price:520},{gun:'vp45',price:350},
]
export interface Home {id:string,name:string,x:number,z:number,price:number}
export const HOMES:Home[]=[
  {id:'beach-cottage',name:'Beach cottage',x:-40,z:118,price:25000},
  {id:'gulls-cabin',name:"Gull's End cabin",x:150,z:500,price:32000},
  {id:'palmera-house',name:'Palmera house',x:204,z:148,price:45000},
  {id:'kestrel-loft',name:'Kestrel loft',x:150,z:-400,price:55000},
  {id:'harbour-flat',name:'Harbour flat',x:304,z:252,price:60000},
  {id:'canyon-apt',name:'Canyon apartment',x:704,z:104,price:85000},
  {id:'porto-townhouse',name:'Porto townhouse',x:754,z:552,price:98000},
  {id:'heights-villa',name:'Heights villa',x:904,z:-304,price:125000},
]
export const GUN_SHOPS=[
  {name:'Heights Arms',x:888,z:-314},
  {name:"Gull's End Guns",x:180,z:492},
]
export const GAS_STATIONS=GAS_POINTS
export const DEALERSHIP={door:{x:178,z:99},zone:{x:164,z:99,w:30,d:32},name:'Vantage Auto Showroom'}
const DEALER_NAMES=['Marlowe','Dex','Saint','Priya','Ocho','Vance']
const BUYER_NAMES=['Kessler','Rho','Marta','Duvall','Ike','Sable']

export interface DealerDeal {active:boolean,x:number,z:number,item:string,qty:number,price:number,name:string}
export interface BuyerDeal {active:boolean,x:number,z:number,item:string,price:number,name:string,resolved:boolean}
export interface Crew {kind:'police'|'fire'|'medic',x:number,z:number,active:boolean,spray:boolean}

export class Economy {
  /** Pockets. Weed is stored in decigrams so grams survive integer counts. */
  inv=new Map<string,number>()
  rolledGrams=new Map<string,number>()
  shop:string|null=null
  starterKind:CarKind|null=null
  homePaid:Record<string,number>={}
  homeOwned=new Set<string>()
  safeCash=0
  safeItems=new Map<string,number>()
  listing:{item:string,price:number}|null=null
  offer:{item:string,price:number,from:string,life:number}|null=null
  private offerIn=18
  dealer:DealerDeal={active:false,x:0,z:0,item:'',qty:0,price:0,name:''}
  buyer:BuyerDeal={active:false,x:0,z:0,item:'',price:0,name:'',resolved:false}
  crew:Crew={kind:'police',x:0,z:0,active:false,spray:false}
  private pending911:{kind:Crew['kind'],msg:string,t:number,stage:number}|null=null
  highT=0
  drunkT=0
  private smoke:{phase:'idle'|'inhale'|'cough'|'exhale',t:number,hits:number,grams:number}|null=null
  fuelWarned=false
  constructor(private g:Game){
    this.starterKind=g.home.kind
    // Showroom display cars across from Motor Works (parked, never driven off:
    // they are scenery in the glass-fronted showroom).
    for(const [kind,x,z,h,color] of [['coupe',158,91,Math.PI/2,0xffb300],['evsedan',158,107,Math.PI/2,0x12abad],['supercar',168,99,Math.PI/2,0xc12f41]] as const){
      const c=g.traffic.create({x,z,h},kind,'parked',color)
      c.owner=false;c.hot=false
    }
  }
  // ---- inventory ------------------------------------------------------------
  count(id:string){return this.inv.get(id)??0}
  add(id:string,n=1){this.inv.set(id,(this.inv.get(id)??0)+n)}
  take(id:string,n=1){
    const have=this.inv.get(id)??0
    if(have<n)return false
    if(have===n)this.inv.delete(id);else this.inv.set(id,have-n)
    return true
  }
  weedGrams(){return (this.inv.get('weed')??0)/10}
  addWeed(grams:number){this.inv.set('weed',(this.inv.get('weed')??0)+Math.round(grams*10))}
  nameFor(id:string){
    if(ITEMS[id])return ITEMS[id].name
    if(id.startsWith('rolled:')){
      const [,co,fl]=id.split(':')
      const comp=SHELL_COMPANIES.find(c=>c.id===co)
      return `${comp?.name??co} ${fl} · ${this.rolledGrams.get(id)??1}g`
    }
    if(id.startsWith('shell:')){
      const comp=SHELL_COMPANIES.find(c=>c.id===id.slice(6))
      return `${comp?.name??id.slice(6)} wrap`
    }
    if(id.startsWith('stolen:')){
      const gun=equipment.find(e=>e.id===id.slice(7))
      return `Stolen ${gun?.name??id.slice(7)} (hot)`
    }
    if(id.startsWith('slushy:'))return `Slushy · ${id.slice(7)}`
    return id
  }
  sellValue(id:string){
    if(ITEMS[id])return ITEMS[id].price
    if(id.startsWith('stolen:'))return Math.round((STOLEN_GUNS.find(s=>s.gun===id.slice(7))?.price??200)*.8)
    if(id.startsWith('rolled:'))return Math.round(30+(this.rolledGrams.get(id)??1)*12)
    return 5
  }
  // ---- money/car/home helpers -------------------------------------------------
  spend(n:number){
    if(this.g.funds<n){this.g.say('Short on cash','You need $'+n);this.g.cue('offbeat');return false}
    this.g.funds-=n;return true
  }
  carValue(kind:CarKind){return showroom.find(s=>s.kind===kind)?.price??1000}
  sellStoredCar(kind:CarKind){
    const g=this.g
    if(kind===this.starterKind){g.say('Starter car','Your first car is a keeper. It cannot be sold.');return false}
    if(!g.fleet.stored.has(kind))return false
    const value=Math.round(this.carValue(kind)*.55)
    g.fleet.stored.delete(kind)
    g.funds+=value;g.cue('cash')
    g.say('Car sold',`${models[kind].name} · +$${value} (55% of value)`,3)
    return true
  }
  buyDealershipCar(kind:CarKind){
    const g=this.g
    const offer=showroom.find(s=>s.kind===kind)
    if(!offer||g.fleet.locked(g,kind))return false
    if(g.home.kind===kind){g.say('Already yours','That one is already in your garage.');return false}
    const owned=g.fleet.owned(g,kind)
    const cost=owned?0:offer.price
    if(!this.spend(cost))return false
    const home=g.home
    const spec=g.fleet.stored.get(kind)??{kind,color:offer.paint,condition:100,panels:intact(),tune:stock()}
    g.fleet.stored.set(home.kind,captureCar(home))
    g.fleet.stored.delete(kind)
    applyCar(home,spec)
    resetCar(home,{x:186,z:99,h:Math.PI/2})
    home.y=g.city.ground(home);home.role='parked';home.owner=true;home.driver=null
    g.stats.changes++
    g.cue('cash')
    g.say('Yours',`${models[kind].name} is parked out front`,3)
    return true
  }
  homeState(id:string){return {paid:this.homePaid[id]??0,owned:this.homeOwned.has(id)}}
  rentPayment(home:Home){return Math.min(round(home.price*.03),home.price-(this.homePaid[home.id]??0))}
  payHome(home:Home){
    const g=this.g
    if(this.homeOwned.has(home.id)){g.say(home.name,'Owned outright — no payments due.');return}
    const due=this.rentPayment(home)
    if(!this.spend(due))return
    this.homePaid[home.id]=(this.homePaid[home.id]??0)+due
    g.cue('cash')
    if(this.homePaid[home.id]>=home.price){
      this.homeOwned.add(home.id)
      g.say('Home owned',home.name+' is yours. The safe is in your name.',4)
    }else g.say('Payment made',`${home.name} · $${this.homePaid[home.id].toLocaleString()} of $${home.price.toLocaleString()}`,3)
  }
  buyHome(home:Home){
    const g=this.g
    if(this.homeOwned.has(home.id))return
    const rest=home.price-(this.homePaid[home.id]??0)
    if(!this.spend(rest))return
    this.homePaid[home.id]=home.price
    this.homeOwned.add(home.id)
    g.cue('cash');g.say('Home owned',home.name+' · keys in hand',4)
  }
  safeAccess(home:Home){return this.homeOwned.has(home.id)||(this.homePaid[home.id]??0)>0}
  depositCash(n:number){
    const g=this.g,take=Math.min(n,g.funds,750000-this.safeCash)
    if(take<=0)return false
    g.funds-=take;this.safeCash+=take;g.cue('cash');return true
  }
  withdrawCash(n:number){
    const take=Math.min(n,this.safeCash)
    if(take<=0)return false
    this.safeCash-=take;this.g.funds+=take;this.g.cue('cash');return true
  }
  // ---- slushy machine --------------------------------------------------------
  slushyFlavors(){
    const day=Math.floor(this.g.stats.seconds/600)
    const a=SLUSHY_FLAVORS[day%SLUSHY_FLAVORS.length]
    let bi=(day*2+3)%SLUSHY_FLAVORS.length
    if(SLUSHY_FLAVORS[bi]===a)bi=(bi+1)%SLUSHY_FLAVORS.length
    return [a,SLUSHY_FLAVORS[bi]] as const
  }
  // ---- black market ----------------------------------------------------------
  private meetSpot(){
    const g=this.g,h=g.hero
    const road=g.city.roads.nearest(h)
    const a=Math.atan2(h.x-road.x,-(h.z-road.z))
    const x=h.x+Math.sin(a+2.4)*36,z=h.z-Math.cos(a+2.4)*36
    return {x,z}
  }
  linkUpDealer(item:string,qty:number,price:number){
    const g=this.g,{x,z}=this.meetSpot()
    this.dealer={active:true,x,z,item,qty,price,name:DEALER_NAMES[Math.floor(Math.random()*DEALER_NAMES.length)]}
    g.jobs.customRoute({x,z,name:'Link-up · '+this.dealer.name,key:'linkup'})
    g.say('Link up set',`${this.dealer.name} is waiting nearby. Bring cash.`,4)
    g.cue('phone')
  }
  private completeDealer(){
    const g=this.g,d=this.dealer
    if(!d.active)return
    if(this.spend(d.price)){
      if(d.item==='weed')this.addWeed(d.qty)
      else this.add(d.item,d.qty)
      g.cue('cash')
      g.say('Deal done',`${this.nameFor(d.item)} ×${d.qty} in your pockets`,3)
    }
    d.active=false
    if(g.goal?.key==='linkup')g.jobs.customRoute(null)
  }
  acceptOffer(){
    const g=this.g,o=this.offer
    if(!o)return
    const {x,z}=this.meetSpot()
    this.buyer={active:true,x,z,item:o.item,price:o.price,name:o.from,resolved:false}
    this.offer=null
    g.jobs.customRoute({x,z,name:'Buyer · '+o.from,key:'buyer'})
    g.say('Buyer en route',`${o.from} will meet you nearby with $${o.price}.`,4)
    g.cue('phone')
  }
  private resolveScam(){
    const g=this.g,b=this.buyer
    if(!b.active||b.resolved)return
    b.resolved=true;b.active=false
    g.jobs.customRoute(null)
    if(Math.random()<.35){
      g.funds+=b.price
      g.cue('cash')
      g.say('You rolled him',`+$${b.price} — and you kept the ${this.nameFor(b.item)}`,4)
    }else{
      this.take(b.item,1)
      g.say('Bad deal',`${b.name} was carrying too. You wake up at the clinic.`,4)
      g.combat.defeated=1.4
    }
  }
  private completeSale(){
    const g=this.g,b=this.buyer
    if(!b.active||b.resolved)return
    if(!this.take(b.item,1)){g.say('Nothing to sell','You are not carrying it anymore.');b.active=false;return}
    b.resolved=true;b.active=false
    g.funds+=b.price;g.cue('cash')
    g.say('Sold',`${this.nameFor(b.item)} · +$${b.price}`,3)
    g.jobs.customRoute(null)
  }
  // ---- rolling & smoking ------------------------------------------------------
  roll(company:string,flavor:string,grams:number){
    const g=this.g
    if(!this.take('shell:'+company,1)){g.say('No wrap','Buy shells at a gas station first.');return false}
    const dg=Math.round(grams*10)
    if(!this.take('weed',dg)){this.add('shell:'+company,1);g.say('Not enough weed','You carry '+this.weedGrams().toFixed(1)+'g loose.');return false}
    const key=`rolled:${company}:${flavor}`
    this.add(key,1)
    this.rolledGrams.set(key,(this.rolledGrams.get(key)??0)+grams)
    g.cue('latch')
    g.say('Rolled',`${this.nameFor(key)} — ${grams}g in`,3)
    return true
  }
  smokeRolled(key:string){
    const g=this.g
    if(this.smoke){g.say('Already smoking','Finish that one first.');return}
    if(!this.inv.has(key))return
    this.take(key,1)
    this.smoke={phase:'inhale',t:1.1,hits:0,grams:this.rolledGrams.get(key)??1}
    g.cue('snap')
  }
  stackCups(){
    if(!this.take('cup',2)){this.g.say('Need two cups','Buy cups at a gas station slushy machine.');return}
    this.add('cups2',1);this.g.cue('latch');this.g.say('Double-stacked','Two cups, locked together.')
  }
  mixPurple(){
    if(this.count('sprite')<1||this.count('syrup')<1){this.g.say('Missing ingredients','Sprite + cough syrup needed.');return}
    this.take('sprite',1);this.take('syrup',1)
    this.add('purple',1);this.g.cue('rattle');this.g.say('Shaken','It turned purple. Pour it over ice — er, into the double cup.')
  }
  pourLean(){
    if(!this.take('purple',1)||!this.take('cups2',1)){this.g.say('Need the lot','Purple sprite + a double cup.');return}
    this.add('lean',1);this.g.cue('splash');this.g.say('Poured','Double-cup lean, ready to drink.')
  }
  drinkLean(){
    if(!this.take('lean',1))return
    this.drunkT=95
    this.g.cue('splash')
    this.g.say('Down the hatch','The room is getting soft around the edges…',3)
  }
  speedMul(){
    return (this.highT>0?1.15:1)*(this.drunkT>0?.82:1)
  }
  // ---- 911 ---------------------------------------------------------------------
  call911(kind:Crew['kind'],msg:string){
    const g=this.g
    this.pending911={kind,msg:msg.toLowerCase(),t:0,stage:0}
    if(kind==='police')g.law.report(g,2)
    const spot=this.meetSpot()
    this.crew={kind,x:spot.x,z:spot.z,active:true,spray:false}
    g.say('911','Dispatch: "Stay on the line."',3)
    g.cue('phone')
  }
  private respond911(){
    const g=this.g,p=this.pending911!
    const m=p.msg
    const has=(...words:string[])=>words.some(w=>m.includes(w))
    if(p.kind==='fire'){
      this.crew.spray=true
      g.jobs.speak('Firefighter',has('car','vehicle','truck')?'Step back from the vehicle — we\'ll knock it down.':has('house','building','smoke')?'Keep everyone clear, we\'ll take it from here.':'We\'ve got water on it. Give it a minute.',5)
      const car=g.ride??g.home
      if(car&&car.health<100){car.health=Math.min(100,car.health+45);g.say('Fire knocked down','Your car is steamed but running.',3)}
    }else if(p.kind==='medic'){
      g.hero.health=100
      g.jobs.speak('Medic','You\'re patched up. Take it easy out there.',4)
    }else{
      let line='Officer: What\'s going on here?'
      if(has('rob','thief','stole','stolen','burglar'))line='Officer: We\'ll canvass the block. Stay put, we may need a statement.'
      else if(has('gun','shot','shoot'))line='Officer: Shots fired — keep your hands where we can see them.'
      else if(has('fire','smoke','burn'))line='Officer: Fire\'s the brigade\'s job — we\'ll hold the street for them.'
      else if(has('crash','accident','hit'))line='Officer: Anyone hurt? We\'ll sort the paperwork.'
      else if(has('help'))line='Officer: Help\'s here. Point us at the problem.'
      g.jobs.speak('Officer',line,5)
    }
  }
  // ---- POI prompts -------------------------------------------------------------
  openShop(kind:string){
    this.shop=kind
    this.g.cue('doorbell')
  }
  poiAction():Action|null{
    const g=this.g,p=g.p
    if(this.shop||g.combat.defeated||g.access||g.panel.active||g.heat>2)return null
    if(this.dealer.active&&!g.ride&&dist(p,this.dealer)<4.2)
      return {label:`Pay $${this.dealer.price} to ${this.dealer.name}`,run:()=>this.completeDealer()}
    if(this.buyer.active&&!g.ride&&dist(p,this.buyer)<4.2)
      return {label:`Sell for $${this.buyer.price}`,run:()=>this.completeSale()}
    if(!g.ride){
      for(const s of GUN_SHOPS)if(dist(p,s)<4.6)
        return {label:`Enter ${s.name}`,run:()=>this.openShop('guns')}
      const dz=DEALERSHIP.zone
      if(abs(p.x-dz.x)<dz.w/2&&abs(p.z-dz.z)<dz.d/2)
        return {label:'Talk to the salesman',run:()=>this.openShop('dealer')}
      for(const home of HOMES){
        if(this.safeAccess(home)&&dist(p,home)<3.6)
          return {label:'Open the safe — '+home.name,run:()=>this.openShop('safe:'+home.id)}
      }
    }
    for(const s of GAS_STATIONS)if(dist(p,s)<6.5)
      return {label:s.name+' — fuel & mart',run:()=>this.openShop('gas')}
    return null
  }
  // ---- per-tick ------------------------------------------------------------------
  tick(dt:number){
    const g=this.g
    if(this.highT>0)this.highT=max(0,this.highT-dt)
    if(this.drunkT>0)this.drunkT=max(0,this.drunkT-dt)
    // smoking sequence: inhale -> escalating coughs -> exhale smoke -> high
    const sm=this.smoke
    if(sm){
      sm.t-=dt
      const head=()=>({x:g.hero.x,y:g.hero.y+1.62,z:g.hero.z})
      if(sm.phase==='inhale'&&sm.t<=0){sm.phase='cough';sm.t=.55;g.cue('cough')}
      else if(sm.phase==='cough'&&sm.t<=0){
        sm.hits++
        const total=1+Math.min(3,Math.round(sm.grams))
        if(sm.hits<total){g.cue('cough');sm.t=clamp(1.15-sm.hits*.16,.5,1.15)}
        else{sm.phase='exhale';sm.t=1.8;g.cue('splash')}
      }else if(sm.phase==='exhale'){
        const hp=head()
        if(Math.random()<.5)g.impacts.events.push({x:hp.x+(Math.random()-.5)*.2,y:hp.y,z:hp.z+(Math.random()-.5)*.2,
          ground:hp.y,vx:(Math.random()-.5)*.4,vz:(Math.random()-.5)*.4,
          at:g.time,strength:.5,color:0xcfd4d8,side:0,front:0,carId:-1,glass:false})
        if(sm.t<=0){
          this.smoke=null
          if(sm.hits>=2){
            this.highT=Math.max(this.highT,40+sm.grams*16)
            g.jobs.caffeine=Math.max(g.jobs.caffeine,30)
            g.say('High','Everything\'s soft and slow. Legs feel light.',4)
            g.cue('sync')
          }else g.say('That was mild','No high yet — it takes two solid hits.',3)
        }
      }
    }
    // buyer scam: aiming at the buyer mid-meet is the tell
    if(this.buyer.active&&!this.buyer.resolved&&!g.ride&&distSq(g.p,this.buyer)<49&&g.combat.focus>.45)this.resolveScam()
    // 911 timeline
    const p9=this.pending911
    if(p9){
      p9.t+=dt
      if(p9.stage===0&&p9.t>4){p9.stage=1;this.respond911()}
      if(p9.stage===1&&p9.t>13){this.crew.active=false;this.crew.spray=false;this.pending911=null;g.say('911','Units cleared. Stay safe.',2.5)}
    }
    // black-market offers every 20-45s while something is listed
    if(this.listing&&!this.offer){
      this.offerIn-=dt
      if(this.offerIn<=0){
        this.offerIn=20+Math.random()*25
        if(this.count(this.listing.item)>0){
          this.offer={item:this.listing.item,price:Math.max(1,Math.round(this.listing.price*(0.8+Math.random()*.3))),from:BUYER_NAMES[Math.floor(Math.random()*BUYER_NAMES.length)],life:60}
          g.say('Black market offer',`Someone offers $${this.offer.price} for your ${this.nameFor(this.offer.item)}`,4)
          g.cue('phone')
        }
      }
    }
    if(this.offer){
      this.offer.life-=dt
      if(this.offer.life<=0)this.offer=null
    }
    // low fuel warning (once per tank)
    const car=g.ride
    if(car&&car.role==='player'&&car.fuel<15&&!this.fuelWarned){
      this.fuelWarned=true
      g.say('Fuel low','Find a gas station before the tank runs dry.',3.5)
    }
  }
  // ---- save ---------------------------------------------------------------------
  save(){
    return {
      guns:this.g.combat.kit.saveOwned(),
      inv:Object.fromEntries(this.inv),
      rolled:Object.fromEntries(this.rolledGrams),
      paid:{...this.homePaid},ownedHomes:[...this.homeOwned],
      safeCash:this.safeCash,safeItems:Object.fromEntries(this.safeItems),
      starter:this.starterKind,listing:this.listing,
    }
  }
  restore(data:unknown){
    if(!data||typeof data!=='object')return
    const d=data as Record<string,unknown>
    this.g.combat.kit.restoreOwned(d.guns)
    const readMap=(v:unknown)=>{
      const out=new Map<string,number>()
      if(v&&typeof v==='object')for(const [k,val] of Object.entries(v as Record<string,unknown>))
        if(typeof val==='number'&&val>0)out.set(k,Math.floor(val))
      return out
    }
    this.inv=readMap(d.inv)
    this.rolledGrams=readMap(d.rolled)
    this.safeItems=readMap(d.safeItems)
    if(typeof d.safeCash==='number')this.safeCash=clamp(Math.round(d.safeCash),0,750000)
    if(d.paid&&typeof d.paid==='object')for(const [k,val] of Object.entries(d.paid as Record<string,unknown>))
      if(typeof val==='number'&&val>0&&HOMES.some(h=>h.id===k))this.homePaid[k]=val
    if(Array.isArray(d.ownedHomes))for(const id of d.ownedHomes)
      if(typeof id==='string'&&HOMES.some(h=>h.id===id))this.homeOwned.add(id)
    if(typeof d.starter==='string')this.starterKind=d.starter as CarKind
    const l=d.listing as {item?:unknown,price?:unknown}|null
    if(l&&typeof l.item==='string'&&typeof l.price==='number')this.listing={item:l.item,price:Math.max(1,Math.round(l.price))}
  }
}
