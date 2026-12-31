import {abs,clamp,cos,dist,distSq,max,round,sin} from '../core/math'
import type {Game} from './game'
import type {Action} from './director'
import {equipment} from './action/loadout'
import {applyCar,captureCar,showroom} from './fleet'
import {intact} from './damage'
import {stock} from './tuning'
import {models,resetCar} from './vehicle'
import type {CarKind,Vehicle} from './vehicle'
import {GAS_POINTS,HOMES,GUN_SHOPS,type Home} from '../world/pois'
import {dealership as DEALERSHIP} from '../world/dealership'
import {BOOT,lidOpen,nearestLid} from './lids'
import {
  STRAIN_BY_ID,DEFAULT_STRAIN,WEED_UNIT_BY_ID,WEED_GRAMS_LB,WEED_UNITS,BRICK_PRICE,
  COOK_SECONDS,POUR_SECONDS,WRAP_SECONDS,STOVE_CAPACITIES,STOVE_UPGRADE_COSTS,
  MAX_TRUNK_WEIGHT,TRUNK_BRICK_WEIGHT,TRUNK_FLOUR_WEIGHT,MARKET_ROTATION_MS,MARKET_REFRESH_COST,
  GANG_ORDER_TTL_MS,createDealerMarket,deductDealerOffer,sanitizeDealerMarket,createGangOrders,
  parseWeedProduct,type DealerMarket,type DealerOffer,type DealerBuyResult,type GangOrder,type MarketMode,
} from './drugs'
import {sanitizeTradeWire,type TradeWire} from './trade'

/** The street economy: strain inventory, carry/trunk transport, home kitchens
 * and stoves, gang brick orders, the 60-dealer market, player-to-player trades,
 * plus the original pockets, gun/home/car ownership, black market, 911, safe
 * storage and consumable highs. One instance per game, saved inside the
 * checkpoint blob (see sim/progress.ts). */

export interface StockItem {name:string,price:number,detail:string}
export const ITEMS:Record<string,StockItem>={
  weed:{name:'Weed',price:22,detail:'per gram, loose'},
  'weed-8th':{name:'Weed · 8th (3.5g)',price:75,detail:'Black market'},
  'weed-quarter':{name:'Weed · quarter (7g)',price:140,detail:'Black market'},
  'weed-half':{name:'Weed · half (14g)',price:250,detail:'Black market'},
  'weed-zip':{name:'Weed · zip (28g)',price:450,detail:'Black market'},
  brick:{name:'Cocaine brick',price:BRICK_PRICE,detail:'White brick · wrapped and ready'},
  flour:{name:'Black-market flour',price:1700,detail:'One bag makes one brick'},
  lighter:{name:'Lighter',price:3,detail:'Lights one stove batch'},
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
export {HOMES,GUN_SHOPS,GAS_POINTS,type Home}
export const GAS_STATIONS=GAS_POINTS
const DEALER_NAMES=['Marlowe','Dex','Saint','Priya','Ocho','Vance']
const BUYER_NAMES=['Kessler','Rho','Marta','Duvall','Ike','Sable']

export interface DealerDeal {active:boolean,x:number,z:number,item:string,qty:number,price:number,name:string,strain?:string,label?:string}
export interface BuyerOffer {item:string,price:number,from:string,life:number,strain?:string,grams?:number,qty?:number,label?:string}
export interface BuyerDeal {active:boolean,x:number,z:number,item:string,price:number,name:string,resolved:boolean,strain?:string,grams?:number,qty?:number,label?:string}
export interface Listing {item:string,price:number,strain?:string,unit?:string,grams?:number,qty?:number,label?:string}
export interface Crew {kind:'police'|'fire'|'medic',x:number,z:number,active:boolean,spray:boolean}

/** A lit joint: every joint burns for at least eight puffs and each puff
 * raises `high` (and the overlay strength) strictly. Renderers read this
 * state for the held joint pose, ember glow and exhaled smoke plume. */
export interface SmokeSession {
  key:string
  name:string
  strainName:string
  grams:number
  puffs:number
  totalPuffs:number
  /** Residual high carried in when the joint was lit (0 for a fresh smoke). */
  baseHigh:number
  /** 0..1 high intensity: strictly increasing with every puff taken. */
  high:number
  /** Increments on every puff so renderers can detect a fresh exhale. */
  puffSeq:number
  /** Seconds left in the hand-to-mouth puff animation. */
  puffAnim:number
  /** Seconds left of the visible exhale cloud. */
  exhaleT:number
  startedAt:number
  lastPuffAt:number
}
export interface CarryLoad {kind:'weed',strain:string,grams:number}
export interface TrunkCargo {weed:Record<string,number>,bricks:number,flour:number,items:Record<string,number>}
export type KitchenPhase = 'cook'|'pour'|'wrap'|'ready'
export interface KitchenBatch {bricks:number,phase:KitchenPhase,startedAt:number,stageStart:number,stageEnd:number}
export interface KitchenState {tier:number,batch:KitchenBatch|null}
export interface PendingTrade {
  id:string
  peerId:string
  peerName:string
  direction:'in'|'out'
  wire:TradeWire
  createdAt:number
  status:'pending'|'awaiting-delivery'
  paid?:number
  acceptedAt?:number
}
export interface TradeItemRow {id:string,label:string,qty:number,kind:'items'|'grams'}

const emptyCargo=():TrunkCargo=>({weed:{},bricks:0,flour:0,items:{}})
function cargoEmpty(c:TrunkCargo){
  return !Object.keys(c.weed).length&&!c.bricks&&!c.flour&&!Object.keys(c.items).length
}
function cargoWeight(c:TrunkCargo){
  let w=0
  for(const dg of Object.values(c.weed))w+=dg/10
  for(const n of Object.values(c.items))w+=n*100
  return w+c.bricks*TRUNK_BRICK_WEIGHT+c.flour*TRUNK_FLOUR_WEIGHT
}
function readCargo(raw:unknown):TrunkCargo|null{
  if(!raw||typeof raw!=='object')return null
  const r=raw as Record<string,unknown>,out=emptyCargo()
  if(r.weed&&typeof r.weed==='object')for(const [k,v] of Object.entries(r.weed as Record<string,unknown>))
    if(STRAIN_BY_ID.has(k)&&typeof v==='number'&&v>0)out.weed[k]=Math.floor(v)
  if(typeof r.bricks==='number'&&r.bricks>0)out.bricks=Math.floor(r.bricks)
  if(typeof r.flour==='number'&&r.flour>0)out.flour=Math.floor(r.flour)
  if(r.items&&typeof r.items==='object')for(const [k,v] of Object.entries(r.items as Record<string,unknown>))
    if(typeof v==='number'&&v>0)out.items[k]=Math.floor(v)
  return cargoEmpty(out)?null:out
}
function readGangOrder(v:unknown):GangOrder|null{
  if(!v||typeof v!=='object')return null
  const o=v as Record<string,unknown>
  if(typeof o.id!=='string'||typeof o.gang!=='string'||typeof o.qty!=='number'||typeof o.pricePerBrick!=='number'||
    typeof o.total!=='number'||typeof o.x!=='number'||typeof o.z!=='number'||typeof o.meetName!=='string')return null
  return {
    id:o.id.slice(0,60),gangId:typeof o.gangId==='string'?o.gangId.slice(0,60):'',gang:o.gang.slice(0,60),
    qty:clamp(Math.round(o.qty),1,15),pricePerBrick:Math.round(o.pricePerBrick),total:Math.round(o.total),
    meetName:o.meetName.slice(0,60),x:o.x,z:o.z,
    expiresAt:typeof o.expiresAt==='number'?o.expiresAt:Date.now()+GANG_ORDER_TTL_MS,
    accepted:true,acceptedAt:typeof o.acceptedAt==='number'?o.acceptedAt:Date.now(),
  }
}
const homeName=(id:string)=>HOMES.find(h=>h.id===id)?.name??id

export class Economy {
  /** Bumped on every simulation mutation so panels know when to redraw. */
  rev=0
  /** Pockets. Stackable items are integer counts; strain weed lives in `weedStrains` (decigrams). */
  inv=new Map<string,number>()
  weedStrains=new Map<string,number>()
  rolledGrams=new Map<string,number>()
  shop:string|null=null
  starterKind:CarKind|null=null
  homePaid:Record<string,number>={}
  homeOwned=new Set<string>()
  safeCash=0
  safeItems=new Map<string,number>()
  listing:Listing|null=null
  offer:BuyerOffer|null=null
  private offerIn=18
  dealer:DealerDeal={active:false,x:0,z:0,item:'',qty:0,price:0,name:''}
  buyer:BuyerDeal={active:false,x:0,z:0,item:'',price:0,name:'',resolved:false}
  crew:Crew={kind:'police',x:0,z:0,active:false,spray:false}
  private pending911:{kind:Crew['kind'],msg:string,t:number,stage:number}|null=null
  highT=0
  drunkT=0
  /** Active smoking session while a joint is lit (null when not smoking). */
  smoke:SmokeSession|null=null
  /** Strain rolled into each rolled-item stack, for the smoking session/UI. */
  private rolledStrain=new Map<string,string>()
  fuelWarned=false
  // ---- strain transport / home kitchens / gang orders --------------------------
  carry:CarryLoad|null=null
  private trunks=new Map<number,TrunkCargo>()
  trunkShopId:number|null=null
  kitchens=new Map<string,KitchenState>()
  gangOrders:GangOrder[]=[]
  private gangRotation=0
  private gangBoardAt=0
  acceptedGangOrder:GangOrder|null=null
  // ---- shared 60-dealer market ------------------------------------------------
  market:DealerMarket
  marketMode:MarketMode='offline'
  private marketReqSeq=0
  private pendingMarketBuys=new Map<string,{reqId:string,dealerId:string,offerId:string,qty:number,spent:number,at:number,offer:DealerOffer,dealerName:string}>()
  /** A paid instant refresh waiting for the market authority to rotate. */
  private refreshPaid:{rotation:number,at:number,amount:number}|null=null
  private refreshLockUntil=0
  netMarketBuy:((reqId:string,dealerId:string,offerId:string,qty:number)=>void)|null=null
  netMarketRefresh:(()=>void)|null=null
  netMarketRequest:(()=>void)|null=null
  // ---- real-player trading ----------------------------------------------------
  netTrade:((to:string,msg:TradeWire)=>boolean)|null=null
  peerLookup:(()=>{id:string,name:string}|null)|null=null
  pendingTrades=new Map<string,PendingTrade>()
  private handledTradeEvents=new Set<string>()
  peerNames=new Map<string,string>()
  tradePeer:{id:string,name:string}|null=null
  private tradeSeq=0

  constructor(private g:Game){
    this.starterKind=g.home.kind
    const now=Date.now()
    this.market=createDealerMarket(Math.floor(now/MARKET_ROTATION_MS),now,now+MARKET_ROTATION_MS)
    // Showroom display cars across from Motor Works (parked, never driven off:
    // they are scenery in the glass-fronted showroom).
    for(const [kind,x,z,h,color] of [['coupe',157,91.5,Math.PI/2,0xffb300],['evsedan',157,106.5,Math.PI/2,0x12abad],['supercar',161,99,Math.PI/2,0xc12f41]] as const){
      const c=g.traffic.create({x,z,h},kind,'parked',color)
      c.owner=false;c.hot=false
    }
  }
  // ---- inventory ------------------------------------------------------------
  count(id:string){return this.inv.get(id)??0}
  add(id:string,n=1){
    if(!Number.isFinite(n)||n<=0)return
    this.inv.set(id,(this.inv.get(id)??0)+n);this.rev++
  }
  take(id:string,n=1){
    const have=this.inv.get(id)??0
    if(have<n)return false
    if(have===n)this.inv.delete(id);else this.inv.set(id,have-n)
    this.rev++;return true
  }
  /** Total weed in grams; with a strain id only that strain's jars. */
  weedGrams(strain?:string){
    if(strain)return (this.weedStrains.get(strain)??0)/10
    let dg=this.inv.get('weed')??0
    for(const v of this.weedStrains.values())dg+=v
    return dg/10
  }
  addStrain(strain:string,grams:number){
    if(!STRAIN_BY_ID.has(strain))strain=DEFAULT_STRAIN
    const dg=Math.round(grams*10)
    if(dg<=0)return
    this.weedStrains.set(strain,(this.weedStrains.get(strain)??0)+dg);this.rev++
  }
  takeStrain(strain:string,grams:number){
    const need=Math.round(grams*10)
    if(need<=0)return false
    const have=this.weedStrains.get(strain)??0
    if(have<need)return false
    if(have===need)this.weedStrains.delete(strain);else this.weedStrains.set(strain,have-need)
    this.rev++;return true
  }
  addWeed(grams:number,strain=DEFAULT_STRAIN){this.addStrain(strain,grams)}
  weedStrainRows(){
    const out:{id:string,name:string,grams:number}[]=[]
    for(const [id,dg] of this.weedStrains)
      if(dg>0&&STRAIN_BY_ID.has(id))out.push({id,name:STRAIN_BY_ID.get(id)!.name,grams:dg/10})
    return out.sort((a,b)=>b.grams-a.grams)
  }
  bestStrain(grams=0){
    let best:string|null=null,bestDg=0
    for(const [id,dg] of this.weedStrains)
      if(dg>bestDg&&STRAIN_BY_ID.has(id)){best=id;bestDg=dg}
    return best&&bestDg>=Math.round(grams*10)?best:null
  }
  nameFor(id:string){
    if(ITEMS[id])return ITEMS[id].name
    if(id.startsWith('weed:')){
      const s=STRAIN_BY_ID.get(id.slice(5))
      return s?`${s.name} (weed)`:'Weed'
    }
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
    if(this.g.funds<n){this.g.say('Short on cash','You need $'+n.toLocaleString());this.g.cue('offbeat');return false}
    this.g.funds-=n;this.rev++;return true
  }
  carValue(kind:CarKind){return showroom.find(s=>s.kind===kind)?.price??1000}
  sellStoredCar(kind:CarKind){
    const g=this.g
    if(kind===this.starterKind){g.say('Starter car','Your first car is a keeper. It cannot be sold.');return false}
    if(!g.fleet.stored.has(kind))return false
    const value=Math.round(this.carValue(kind)*.55)
    g.fleet.stored.delete(kind)
    g.funds+=value;g.cue('cash')
    g.say('Car sold',`${models[kind].name} · +$${value.toLocaleString()} (55% of value)`,3)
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
    g.funds-=take;this.safeCash+=take;this.rev++;g.cue('cash');return true
  }
  withdrawCash(n:number){
    const take=Math.min(n,this.safeCash)
    if(take<=0)return false
    this.safeCash-=take;this.g.funds+=take;this.rev++;this.g.cue('cash');return true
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
  linkUpDealer(item:string,qty:number,price:number,extra?:{strain?:string,label?:string}){
    const g=this.g,{x,z}=this.meetSpot()
    this.dealer={active:true,x,z,item,qty,price,name:DEALER_NAMES[Math.floor(Math.random()*DEALER_NAMES.length)],
      ...(extra?.strain?{strain:extra.strain}:{}),...(extra?.label?{label:extra.label}:{})}
    this.rev++
    g.jobs.customRoute({x,z,name:'Link-up · '+this.dealer.name,key:'linkup'})
    g.say('Link up set',`${this.dealer.name} is waiting nearby. Bring cash.`,4)
    g.cue('phone')
  }
  private completeDealer(){
    const g=this.g,d=this.dealer
    if(!d.active)return
    if(d.item.startsWith('weed:')){
      const parsed=parseWeedProduct(d.item),unit=parsed?WEED_UNIT_BY_ID.get(parsed.unit):null
      if(parsed&&unit){
        if(unit.id==='pound'&&this.carry){g.say('Hands full','Put down the pound you are carrying first.');return}
        if(!this.spend(d.price))return
        if(unit.id==='pound'){this.carry={kind:'weed',strain:parsed.strain,grams:WEED_GRAMS_LB};this.rev++}
        else this.addStrain(parsed.strain,unit.grams)
        g.cue('cash')
        g.say('Deal done',`${d.label??`${STRAIN_BY_ID.get(parsed.strain)?.name??parsed.strain} · ${unit.name}`} in your ${unit.id==='pound'?'hands':'pockets'}`,3)
      }
    }else if(d.item==='weed'){
      if(!this.spend(d.price))return
      this.addWeed(d.qty,d.strain??DEFAULT_STRAIN)
      g.cue('cash')
      g.say('Deal done',`${STRAIN_BY_ID.get(d.strain??DEFAULT_STRAIN)?.name??'Weed'} · ${d.qty}g in your pockets`,3)
    }else{
      if(!this.spend(d.price))return
      this.add(d.item,d.qty)
      g.cue('cash')
      g.say('Deal done',`${this.nameFor(d.item)} ×${d.qty} in your pockets`,3)
    }
    d.active=false
    this.rev++
    if(g.goal?.key==='linkup')g.jobs.customRoute(null)
  }
  // ---- listings & buyers -------------------------------------------------------
  listingLabel(l:Listing|null=this.listing){return l?.label??(l?this.nameFor(l.item):'')}
  listingValid(l:Listing|null=this.listing){
    if(!l)return false
    if(l.strain&&l.grams)return this.weedGrams(l.strain)+1e-6>=l.grams
    return this.count(l.item)>=(l.qty??1)
  }
  buyerLabel(b:BuyerDeal){return b.label??this.nameFor(b.item)}
  /** List a strain in one of the seven weed units at an asking price. */
  listWeed(strain:string,unitId:string,price:number){
    const g=this.g,s=STRAIN_BY_ID.get(strain),u=WEED_UNIT_BY_ID.get(unitId)
    if(!s||!u)return false
    if(this.weedGrams(strain)+1e-6<u.grams){g.say('Not enough weed',`You need ${u.grams}g of ${s.name} to list a ${u.name}.`);return false}
    const ask=Number.isFinite(price)?Math.max(1,Math.round(price)):u.price
    const label=`${s.name} · ${u.name} (${u.grams}g)`
    this.listing={item:'weed:'+strain,strain,unit:unitId,grams:u.grams,price:ask,label}
    this.offer=null;this.offerIn=Math.min(this.offerIn,12);this.rev++
    g.cue('phone');g.say('Listed',`${label} · asking $${ask.toLocaleString()}`,3)
    return true
  }
  /** List a stackable pocket item (bricks, flour, wraps…) for sale. */
  listItem(item:string,qty=1,price?:number){
    const g=this.g
    qty=Math.floor(qty)
    if(!Number.isFinite(qty)||qty<1||this.count(item)<qty){g.say('Not enough',`You do not have ${qty} × ${this.nameFor(item)}.`);return false}
    const ask=price!=null&&Number.isFinite(price)?Math.max(1,Math.round(price)):Math.max(1,Math.round(this.sellValue(item)*qty))
    const label=qty>1?`${this.nameFor(item)} ×${qty}`:this.nameFor(item)
    this.listing={item,price:ask,label,...(qty>1?{qty}:{})}
    this.offer=null;this.offerIn=Math.min(this.offerIn,12);this.rev++
    g.cue('phone');g.say('Listed',`${label} · asking $${ask.toLocaleString()}`,3)
    return true
  }
  unlist(){
    if(!this.listing)return
    this.listing=null;this.offer=null;this.rev++
  }
  acceptOffer(){
    const g=this.g,o=this.offer
    if(!o)return
    const {x,z}=this.meetSpot()
    this.buyer={active:true,x,z,item:o.item,price:o.price,name:o.from,resolved:false,
      ...(o.strain?{strain:o.strain}:{}),...(o.grams?{grams:o.grams}:{}),...(o.qty?{qty:o.qty}:{}),...(o.label?{label:o.label}:{})}
    this.offer=null;this.rev++
    g.jobs.customRoute({x,z,name:'Buyer · '+o.from,key:'buyer'})
    g.say('Buyer en route',`${o.from} will meet you nearby with $${o.price.toLocaleString()}.`,4)
    g.cue('phone')
  }
  private resolveScam(){
    const g=this.g,b=this.buyer
    if(!b.active||b.resolved)return
    b.resolved=true;b.active=false;this.rev++
    g.jobs.customRoute(null)
    const takeGoods=()=>b.strain&&b.grams?this.takeStrain(b.strain,b.grams):this.take(b.item,b.qty??1)
    if(Math.random()<.35){
      g.funds+=b.price
      g.cue('cash')
      g.say('You rolled him',`+$${b.price.toLocaleString()} — and you kept the ${this.buyerLabel(b)}`,4)
    }else{
      takeGoods()
      g.say('Bad deal',`${b.name} was carrying too. You wake up at the clinic.`,4)
      g.combat.defeated=1.4
    }
  }
  private completeSale(){
    const g=this.g,b=this.buyer
    if(!b.active||b.resolved)return
    const ok=b.strain&&b.grams?this.takeStrain(b.strain,b.grams):this.take(b.item,b.qty??1)
    if(!ok){g.say('Nothing to sell','You are not carrying it anymore.');b.active=false;this.rev++;return}
    b.resolved=true;b.active=false
    g.funds+=b.price;this.rev++;g.cue('cash')
    g.say('Sold',`${this.buyerLabel(b)} · +$${b.price.toLocaleString()}`,3)
    g.jobs.customRoute(null)
  }
  // ---- rolling & smoking ------------------------------------------------------
  roll(company:string,flavor:string,grams:number,strain?:string){
    const g=this.g
    if(!this.take('shell:'+company,1)){g.say('No wrap','Buy shells at a gas station first.');return false}
    const pick=strain&&STRAIN_BY_ID.has(strain)?strain:this.bestStrain(grams)
    if(!pick||!this.takeStrain(pick,grams)){
      this.add('shell:'+company,1)
      g.say('Not enough weed',`You carry ${this.weedGrams(pick??undefined).toFixed(1)}g${pick?' of '+STRAIN_BY_ID.get(pick)!.name:''}.`)
      return false
    }
    const key=`rolled:${company}:${flavor}`
    this.add(key,1)
    this.rolledGrams.set(key,(this.rolledGrams.get(key)??0)+grams)
    this.rolledStrain.set(key,pick)
    g.cue('latch')
    g.say('Rolled',`${this.nameFor(key)} — ${grams}g of ${STRAIN_BY_ID.get(pick)!.name} in`,3)
    return true
  }
  /** Light a rolled joint from the pockets. The joint stays in the hero's
   * hand until every puff is taken (at least eight per joint). */
  smokeRolled(key:string){
    const g=this.g
    if(this.smoke){g.say('Already smoking','Finish that one first.');return false}
    if(!this.inv.has(key))return false
    const grams=this.rolledGrams.get(key)??1
    const name=this.nameFor(key)
    const strainId=this.rolledStrain.get(key)??this.bestStrain(grams)??undefined
    const strainName=strainId?STRAIN_BY_ID.get(strainId)?.name??'House blend':'House blend'
    this.take(key,1)
    const totalPuffs=clamp(8+Math.floor(grams*.8),8,12)
    // Chaining a joint while still high starts near the top instead of
    // resetting the overlay, leaving room for every puff to raise it further.
    const baseHigh=this.highT>0?Math.min(.9,clamp(this.highT/110,0,1)):0
    this.smoke={
      key,name,strainName,grams,puffs:0,totalPuffs,baseHigh,high:baseHigh,puffSeq:0,puffAnim:0,exhaleT:0,
      startedAt:g.time,lastPuffAt:-99,
    }
    this.rev++
    g.cue('ignite')
    g.say('Joint lit',`${name} · ${strainName} · ${totalPuffs} puffs — press Use to puff`,4)
    return true
  }
  /** Take one puff: raises the high, refreshes the high timer, queues the
   * exhale cloud and advances the session. */
  puffSmoke(){
    const g=this.g,s=this.smoke
    if(!s||g.ride||s.puffs>=s.totalPuffs)return false
    s.puffs++
    const before=s.high
    s.high=clamp(s.baseHigh+(1-s.baseHigh)*(s.puffs/s.totalPuffs),0,1)
    if(s.high<=before)return false
    s.puffSeq++;s.puffAnim=1.1;s.exhaleT=2.6;s.lastPuffAt=g.time
    // Timer rises with every puff, so the high lasts longer as you get higher.
    this.highT=Math.max(this.highT,35+75*s.high,35+75*s.puffs/s.totalPuffs)
    g.jobs.caffeine=Math.max(g.jobs.caffeine,8+s.puffs*4)
    this.rev++
    g.cue('snap')
    g.say(`Puff ${s.puffs}/${s.totalPuffs}`,`High ${Math.round(s.high*100)}% · ${s.strainName}`,1.5)
    if(s.puffs>=s.totalPuffs)g.say('Last puff',`Joint finished · high ${Math.round(s.high*100)}%`,2.4)
    return true
  }
  /** Visual/overlay strength 0..1; strictly rises on every puff while lit. */
  get highStrength(){
    const s=this.smoke
    if(s&&s.puffs>0)return s.high
    return clamp(this.highT/110,0,1)
  }
  /** Standard capacity of a joint in puffs, at least eight. */
  static puffsForGrams(grams:number){return clamp(8+Math.floor(grams*.8),8,12)}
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
    return (this.highT>0?1.15:1)*(this.drunkT>0?.82:1)*(this.carry?.kind==='weed'?.8:1)
  }
  // ---- carried pounds & trunks -------------------------------------------------
  carryLabel(){
    if(!this.carry)return ''
    const s=STRAIN_BY_ID.get(this.carry.strain)
    return `${s?.name??this.carry.strain} pound · ${this.carry.grams}g`
  }
  carryName(){
    if(!this.carry)return ''
    return STRAIN_BY_ID.get(this.carry.strain)?.name??this.carry.strain
  }
  /** Lift a full 454g pound out of your jars and into your hands. */
  pickUpPound(strain:string){
    const g=this.g
    if(g.ride){g.say('Step out first','Pounds are lifted by hand while on foot.',2.5);return false}
    if(this.carry){g.say('Hands full','Put the pound you are carrying in a trunk first.');return false}
    if(!this.takeStrain(strain,WEED_GRAMS_LB)){g.say('Not enough weed','You need a full pound (454g) to pick up.');return false}
    this.carry={kind:'weed',strain,grams:WEED_GRAMS_LB};this.rev++
    g.cue('latch')
    g.say('Pound in hand',`${this.carryName()} · 454g · you move slower — load it into a car trunk`,3.5)
    return true
  }
  /** Put a carried pound back into your jars. */
  stashCarriedPound(){
    const c=this.carry
    if(!c||c.kind!=='weed')return false
    this.carry=null
    this.addStrain(c.strain,c.grams)
    this.rev++;this.g.cue('latch')
    this.g.say('Bagged',`${this.carryName()}? No — ${STRAIN_BY_ID.get(c.strain)?.name??c.strain} · 454g back in your pockets`,2.5)
    return true
  }
  trunkCargo(carId:number){
    let c=this.trunks.get(carId)
    if(!c){c=emptyCargo();this.trunks.set(carId,c)}
    return c
  }
  trunkWeight(carId:number){return cargoWeight(this.trunkCargo(carId))}
  itemWeight(id:string){
    if(id==='brick')return TRUNK_BRICK_WEIGHT
    if(id==='flour')return TRUNK_FLOUR_WEIGHT
    if(id==='weed'||id.startsWith('weed:'))return WEED_GRAMS_LB
    return 100
  }
  trunkShopCar(){
    if(this.trunkShopId==null)return null
    return this.g.autos.find(c=>c.id===this.trunkShopId)??null
  }
  stowCarriedInTrunk(carId:number){
    const g=this.g,c=this.carry
    if(!c||c.kind!=='weed'){g.say('Nothing in hand','You are not carrying a pound.');return false}
    const cargo=this.trunkCargo(carId)
    if(cargoWeight(cargo)+c.grams>MAX_TRUNK_WEIGHT){g.say('Trunk full','There is no room for another pound in there.');return false}
    cargo.weed[c.strain]=(cargo.weed[c.strain]??0)+Math.round(c.grams*10)
    this.carry=null;this.rev++
    g.cue('latch')
    g.say('Loaded',`${STRAIN_BY_ID.get(c.strain)?.name??c.strain} pound · 454g in the trunk`,3)
    return true
  }
  stowItemInTrunk(carId:number,item:string,qty=1){
    const g=this.g
    if(item==='weed'||item.startsWith('weed:')){g.say('Carry pounds by hand','Pick the pound up on foot and place it in the trunk.',3);return false}
    qty=Math.floor(qty)
    if(qty<1||this.count(item)<qty)return false
    const cargo=this.trunkCargo(carId)
    if(cargoWeight(cargo)+this.itemWeight(item)*qty>MAX_TRUNK_WEIGHT){g.say('Trunk full','That load will not fit.');return false}
    if(!this.take(item,qty))return false
    if(item==='brick')cargo.bricks+=qty
    else if(item==='flour')cargo.flour+=qty
    else cargo.items[item]=(cargo.items[item]??0)+qty
    this.rev++;g.cue('latch')
    return true
  }
  takeFromTrunk(carId:number,item:string,qty=1){
    const g=this.g,cargo=this.trunkCargo(carId)
    qty=Math.floor(qty)
    if(qty<1)return false
    if(item==='brick'){
      if(cargo.bricks<qty)return false
      cargo.bricks-=qty;this.add('brick',qty)
    }else if(item==='flour'){
      if(cargo.flour<qty)return false
      cargo.flour-=qty;this.add('flour',qty)
    }else{
      const have=cargo.items[item]??0
      if(have<qty)return false
      if(have===qty)delete cargo.items[item];else cargo.items[item]=have-qty
      this.add(item,qty)
    }
    this.rev++;g.cue('latch')
    return true
  }
  takeAllFromTrunk(carId:number,item:string){
    const cargo=this.trunkCargo(carId)
    const n=item==='brick'?cargo.bricks:item==='flour'?cargo.flour:(cargo.items[item]??0)
    return n>0?this.takeFromTrunk(carId,item,n):false
  }
  takePoundFromTrunk(carId:number,strain:string){
    const g=this.g
    if(this.carry){g.say('Hands full','Put down what you are carrying first.');return false}
    const cargo=this.trunkCargo(carId),have=cargo.weed[strain]??0,need=Math.round(WEED_GRAMS_LB*10)
    if(have<need)return false
    if(have===need)delete cargo.weed[strain];else cargo.weed[strain]=have-need
    this.carry={kind:'weed',strain,grams:WEED_GRAMS_LB};this.rev++
    g.cue('latch')
    g.say('Shouldered',`${STRAIN_BY_ID.get(strain)?.name??strain} pound · 454g in your hands`,3)
    return true
  }
  // ---- home kitchens & stoves ---------------------------------------------------
  kitchenFor(homeId:string){
    let k=this.kitchens.get(homeId)
    if(!k){k={tier:0,batch:null};this.kitchens.set(homeId,k)}
    return k
  }
  stoveCapacity(homeId:string){return STOVE_CAPACITIES[clamp(this.kitchenFor(homeId).tier,0,5)]}
  stoveUpgradeCost(homeId:string){
    const tier=this.kitchenFor(homeId).tier
    return tier>=STOVE_CAPACITIES.length-1?null:STOVE_UPGRADE_COSTS[tier]
  }
  upgradeStove(homeId:string){
    const g=this.g,k=this.kitchenFor(homeId),cost=this.stoveUpgradeCost(homeId)
    if(cost==null){g.say('Top-tier stove','This stove already cooks 6 bricks at a time.');return false}
    if(!this.spend(cost))return false
    k.tier++
    this.rev++;g.cue('cash')
    g.say('Stove upgraded',`${homeName(homeId)} · now cooks ${STOVE_CAPACITIES[k.tier]} brick${k.tier?'s':''} at a time`,3.5)
    return true
  }
  startCook(homeId:string){
    const g=this.g,k=this.kitchenFor(homeId)
    this.advanceKitchen(homeId)
    if(k.batch){
      if(k.batch.phase==='ready')g.say('Bricks ready','Take the finished bricks off the counter first.',3)
      else g.say('Stove busy','Wait for this batch to finish.',2.5)
      return false
    }
    const cap=STOVE_CAPACITIES[clamp(k.tier,0,5)],flour=this.count('flour')
    if(flour<1){g.say('No flour','Buy black-market flour from dealers ($1,700 a bag).');return false}
    if(this.count('lighter')<1){g.say('No lighter','Pick up lighters at any gas station.');return false}
    const bricks=Math.min(cap,flour)
    this.take('flour',bricks);this.take('lighter',1)
    const now=Date.now()
    k.batch={bricks,phase:'cook',startedAt:now,stageStart:now,stageEnd:now+COOK_SECONDS*1000}
    this.rev++;g.cue('ignite')
    g.say('Stove on',`Cooking ${bricks} brick${bricks>1?'s':''} · 2:00 cook → 0:45 pour → 0:10 wrap`,3.5)
    return true
  }
  advanceKitchen(homeId:string){
    const k=this.kitchens.get(homeId),b=k?.batch
    if(!k||!b||b.phase==='ready')return false
    let changed=false,guard=0
    while(b.phase!=='ready'&&Date.now()>=b.stageEnd&&guard++<8){
      changed=true
      if(b.phase==='cook'){b.phase='pour';b.stageStart=b.stageEnd;b.stageEnd+=POUR_SECONDS*1000}
      else if(b.phase==='pour'){b.phase='wrap';b.stageStart=b.stageEnd;b.stageEnd+=WRAP_SECONDS*1000}
      else if(b.phase==='wrap'){b.phase='ready';b.stageStart=b.stageEnd}
    }
    if(changed)this.rev++
    return changed
  }
  private advanceKitchens(){
    let any=false
    for(const id of [...this.kitchens.keys()])if(this.advanceKitchen(id))any=true
    return any
  }
  takeCooked(homeId:string){
    const g=this.g,k=this.kitchenFor(homeId)
    this.advanceKitchen(homeId)
    if(!k.batch||k.batch.phase!=='ready'){g.say('Not ready','Finish cooking, pouring and wrapping first.');return false}
    const n=k.batch.bricks
    k.batch=null
    this.add('brick',n)
    this.rev++;g.cue('cash')
    g.say('Bricks wrapped',`${n} brick${n>1?'s':''} in your pockets · $${(n*BRICK_PRICE).toLocaleString()} street value`,3.5)
    return true
  }
  // ---- gang brick orders (kitchen laptop) ----------------------------------------
  ensureGangOrders(force=false){
    const now=Date.now()
    if(!force&&this.gangOrders.length&&now<this.gangBoardAt+GANG_ORDER_TTL_MS)return
    this.gangRotation++;this.gangBoardAt=now
    const acceptedId=this.acceptedGangOrder?.id
    this.gangOrders=createGangOrders(this.gangRotation,now,now+GANG_ORDER_TTL_MS).filter(o=>o.id!==acceptedId)
    this.rev++
  }
  gangBoardExpiresAt(){return this.gangBoardAt+GANG_ORDER_TTL_MS}
  acceptGangOrder(id:string){
    const g=this.g
    this.ensureGangOrders()
    if(this.acceptedGangOrder){g.say('Order in progress',`Deliver the ${this.acceptedGangOrder.qty} bricks to ${this.acceptedGangOrder.gang} first.`,3);return false}
    const o=this.gangOrders.find(x=>x.id===id)
    if(!o)return false
    this.gangOrders=this.gangOrders.filter(x=>x.id!==id)
    this.acceptedGangOrder={...o,accepted:true,acceptedAt:Date.now()}
    this.rev++;g.cue('phone')
    g.jobs.customRoute({x:o.x,z:o.z,name:`${o.gang} · ${o.meetName}`,key:'gang-meet'})
    g.say('Order accepted',`${o.gang} wants ${o.qty} bricks at $${o.pricePerBrick.toLocaleString()}/brick. Meet at ${o.meetName}.`,4.5)
    return true
  }
  cancelGangOrder(){
    const g=this.g,o=this.acceptedGangOrder
    if(!o)return false
    this.acceptedGangOrder=null;this.rev++
    if(g.goal?.key==='gang-meet')g.jobs.customRoute(null)
    g.say('Order dropped',`${o.gang} will remember that.`,2.5)
    return true
  }
  deliverGangOrder(){
    const g=this.g,o=this.acceptedGangOrder
    if(!o)return false
    const have=this.count('brick')
    if(have<o.qty){
      g.say('Short on bricks',`${o.gang} wants ${o.qty} bricks — you have ${have} in your pockets.`,3.5)
      g.cue('offbeat');return false
    }
    if(!this.take('brick',o.qty))return false
    this.acceptedGangOrder=null
    g.funds+=o.total;this.rev++;g.cue('cash')
    if(g.goal?.key==='gang-meet')g.jobs.customRoute(null)
    g.say('Gang order delivered',`${o.gang} paid $${o.total.toLocaleString()} for ${o.qty} brick${o.qty>1?'s':''}`,4)
    return true
  }
  // ---- shared 60-dealer market ------------------------------------------------------
  /** How many market purchases are waiting on the authority's answer. */
  get pendingMarketBuyCount(){return this.pendingMarketBuys.size}
  findDealer(id:string){return this.market.dealers.find(d=>d.id===id)??null}
  findOffer(dealerId:string,offerId:string){
    const d=this.findDealer(dealerId)
    return d?.offers.find(o=>o.id===offerId)??null
  }
  private rotateLocalMarket(){
    const now=Date.now()
    this.market=createDealerMarket(this.market.rotation+1,now,now+MARKET_ROTATION_MS)
    this.rev++
  }
  /** Adopt the authoritative market pushed by the public server or a P2P host. */
  applyNetMarket(raw:unknown,mode:MarketMode){
    const m=sanitizeDealerMarket(raw)
    if(!m)return
    // Any real rotation answers a paid refresh; an unchanged echo (e.g. a
    // cooldown reply) leaves it pending until the queued rotation or timeout.
    if(this.refreshPaid&&m.rotation!==this.refreshPaid.rotation)this.refreshPaid=null
    this.market=m;this.marketMode=mode;this.rev++
  }
  /** One dealer's stock changed on the authority (another player bought). */
  applyNetMarketUpdate(dealerId:unknown,offers:unknown){
    if(typeof dealerId!=='string')return
    const d=this.findDealer(dealerId)
    if(!d)return
    const clean=sanitizeDealerMarket({rotation:this.market.rotation,updatedAt:this.market.updatedAt,nextRefreshAt:this.market.nextRefreshAt,dealers:[{...d,offers}]})
    const next=clean?.dealers[0]
    if(!next)return
    d.offers=next.offers
    this.rev++
  }
  private refundAllPendingBuys(){
    for(const p of this.pendingMarketBuys.values())this.g.funds+=p.spent
    if(this.pendingMarketBuys.size){
      this.g.say('Purchase cancelled','Dealer sale did not complete — your cash was refunded.',4)
      this.g.cue('offbeat')
    }
    this.pendingMarketBuys.clear()
  }
  /** Drop back to a local, offline market (left room / disconnected). */
  setOfflineMarket(){
    this.refundAllPendingBuys()
    if(this.refreshPaid){
      this.g.funds+=this.refreshPaid.amount;this.refreshPaid=null
      this.g.say('Refresh refunded','The market connection dropped — your $5,000 was returned.',4)
    }
    this.marketMode='offline'
    this.rotateLocalMarket()
  }
  /** Keep the market authority in step with the active transport. */
  syncNetMode(mode:MarketMode){
    if(mode==='offline'){
      if(this.marketMode!=='offline'){
        this.clearAllTrades()
        this.setOfflineMarket()
      }
      return
    }
    if(this.marketMode!==mode){
      this.marketMode=mode
      this.rev++
      this.netMarketRequest?.()
    }
  }
  /** True while a paid instant refresh is waiting on the authority's new stock. */
  get refreshPending(){return !!this.refreshPaid}
  /** Pay $5,000 for an instant rotation (local, or a request to the authority). */
  instantMarketRefresh(){
    const g=this.g,now=Date.now()
    if(now<this.refreshLockUntil){g.say('Just refreshed','Give the dealers a second before refreshing again.',2.5);return false}
    if(g.funds<MARKET_REFRESH_COST){g.say('Short on cash',`An instant refresh costs $${MARKET_REFRESH_COST.toLocaleString()}.`);return false}
    if(this.marketMode==='offline'){
      if(!this.spend(MARKET_REFRESH_COST))return false
      this.refreshLockUntil=now+1600
      this.rotateLocalMarket();g.cue('phone')
      g.say('Market refreshed','New stock across all 60 dealers.',3)
      return true
    }
    if(!this.netMarketRefresh){g.say('Market offline','No market authority is reachable right now.');return false}
    if(this.refreshPending){g.say('Refresh in progress','Waiting for the market to restock.',2.5);return false}
    if(!this.spend(MARKET_REFRESH_COST))return false
    this.refreshLockUntil=now+1600
    this.refreshPaid={rotation:this.market.rotation,at:now,amount:MARKET_REFRESH_COST}
    this.netMarketRefresh();this.rev++;g.cue('phone')
    g.say('Market refreshing','$5,000 paid — new stock hitting the dealers now.',3)
    return true
  }
  private grantOffer(offer:DealerOffer,dealerName:string,qty:number){
    void dealerName
    if(offer.kind==='weed'){
      const parsed=parseWeedProduct(offer.product)
      if(!parsed)return
      const unit=WEED_UNIT_BY_ID.get(parsed.unit)
      if(!unit)return
      if(unit.id==='pound'){
        // Pounds are physical: they go straight into the player's hands. If a
        // purchase lands after they stepped into a car (or picked up another
        // pound), put it in that car's trunk, or fall back to the jar shelf.
        if(!this.carry&&!this.g.ride)this.carry={kind:'weed',strain:parsed.strain,grams:WEED_GRAMS_LB}
        else if(!this.carry&&this.g.ride&&this.g.ride.role==='player'&&
          cargoWeight(this.trunkCargo(this.g.ride.id))+WEED_GRAMS_LB<=MAX_TRUNK_WEIGHT){
          const cargo=this.trunkCargo(this.g.ride.id)
          cargo.weed[parsed.strain]=(cargo.weed[parsed.strain]??0)+Math.round(WEED_GRAMS_LB*10)
          this.g.say('Pound loaded',`${STRAIN_BY_ID.get(parsed.strain)?.name??parsed.strain} pound went into the trunk.`,3)
        }else{
          this.addStrain(parsed.strain,WEED_GRAMS_LB)
          if(this.carry)this.g.say('Hands were full','The pound went into your jars instead.',3)
        }
      }else this.addStrain(parsed.strain,unit.grams*qty)
    }else if(offer.kind==='flour')this.add('flour',qty)
    else if(offer.kind==='lighter')this.add('lighter',qty)
    else if(offer.kind==='brick')this.add('brick',qty)
    else if(offer.kind==='syrup')this.add('syrup',qty)
    else if(offer.kind==='wrap'){
      const co=offer.company??offer.product.split(':')[1]??'backwoods'
      this.add('shell:'+co,qty)
    }
    this.rev++
  }
  /** Buy 1..stock units of one dealer offer. Partial quantities welcome. */
  buyDealerOffer(dealerId:string,offerId:string,qty:number){
    const g=this.g,d=this.findDealer(dealerId),offer=d?.offers.find(o=>o.id===offerId)
    if(!d||!offer){g.say('Sold out','That dealer no longer has that item.');g.cue('offbeat');return false}
    qty=Math.floor(qty)
    if(!Number.isFinite(qty)||qty<1)return false
    if(qty>offer.qty){g.say('Not enough stock',`Only ${offer.qty} left at ${d.name}.`);g.cue('offbeat');return false}
    const parsed=offer.kind==='weed'?parseWeedProduct(offer.product):null
    if(parsed?.unit==='pound'){
      if(qty>1){g.say('One at a time','Pounds are lifted by hand — buy one per trip.');return false}
      if(g.ride){g.say('On foot only','Step out of the car — pounds are carried by hand to a trunk.');return false}
      if(this.carry){g.say('Hands full','Put the pound you are carrying in a trunk first.');return false}
    }
    const total=offer.price*qty
    if(g.funds<total){g.say('Short on cash',`Need $${total.toLocaleString()} for ${offer.label} ×${qty}.`);g.cue('offbeat');return false}
    if(this.marketMode==='offline'){
      if(!deductDealerOffer(this.market,dealerId,offerId,qty)){g.say('Not enough stock','Stock changed — try again.');return false}
      g.funds-=total
      this.grantOffer(offer,d.name,qty)
      this.rev++;g.cue('cash')
      g.say('Bought',`${offer.label} ×${qty} · −$${total.toLocaleString()} · ${d.name}`,3)
      return true
    }
    if(!this.netMarketBuy){g.say('Market offline','No market authority is reachable right now.');return false}
    const reqId='m'+(++this.marketReqSeq)
    g.funds-=total
    this.pendingMarketBuys.set(reqId,{reqId,dealerId,offerId,qty,spent:total,at:Date.now(),offer:{...offer},dealerName:d.name})
    this.rev++
    this.netMarketBuy(reqId,dealerId,offerId,qty)
    return true
  }
  /** Result of a server/host-arbitrated purchase. */
  handleMarketBuyResult(res:DealerBuyResult){
    const reqId=typeof res?.reqId==='string'?res.reqId:''
    const pending=this.pendingMarketBuys.get(reqId)
    if(!pending)return
    this.pendingMarketBuys.delete(reqId)
    const g=this.g
    if(res.ok===true){
      // Keep the local copy in step in case the stock update has not arrived yet.
      deductDealerOffer(this.market,pending.dealerId,pending.offerId,pending.qty)
      this.grantOffer(pending.offer,pending.dealerName,pending.qty)
      this.rev++;g.cue('cash')
      g.say('Bought',`${pending.offer.label} ×${pending.qty} · −$${pending.spent.toLocaleString()} · ${pending.dealerName}`,3)
    }else{
      g.funds+=pending.spent;this.rev++;g.cue('offbeat')
      g.say('Purchase failed',`${res.message??'Stock changed.'} $${pending.spent.toLocaleString()} refunded.`,4)
    }
  }
  // ---- real-player trading -------------------------------------------------------
  private newTradeId(){return `t${Date.now().toString(36)}${(++this.tradeSeq).toString(36)}`}
  private peerName(id:string){return this.peerNames.get(id)??'Player'}
  isWeedTradeItem(item:string){return item.startsWith('weed:')}
  tradeItemLabel(item:string){
    if(item.startsWith('weed:')){
      const s=STRAIN_BY_ID.get(item.slice(5))
      return s?`${s.name} (weed)`:'Weed'
    }
    return this.nameFor(item)
  }
  tradeItemQty(item:string){
    if(item.startsWith('weed:'))return Math.round(this.weedGrams(item.slice(5))*10)/10
    return this.count(item)
  }
  /** Everything in the player's pockets that can be handed to another player. */
  tradeItems(){
    const out:TradeItemRow[]=[]
    for(const row of this.weedStrainRows())
      out.push({id:'weed:'+row.id,label:row.name,qty:row.grams,kind:'grams'})
    for(const [id,n] of [...this.inv.entries()].sort((a,b)=>a[0].localeCompare(b[0]))){
      if(id==='weed'||n<=0)continue
      // Slushy ids contain spaces; keep tradeable goods to the clean wire alphabet.
      if(/[^a-zA-Z0-9:_-]/.test(id))continue
      out.push({id,label:this.nameFor(id),qty:n,kind:'items'})
    }
    return out
  }
  private normalizeTradeQty(item:string,qty:number){
    if(!Number.isFinite(qty)||qty<=0)return null
    if(item.startsWith('weed:')){
      const g=Math.round(qty*10)/10
      return g>0&&g<=10000?g:null
    }
    return Number.isInteger(qty)&&qty>=1&&qty<=10000?qty:null
  }
  private takeTradeItem(item:string,qty:number){
    const q=this.normalizeTradeQty(item,qty)
    if(q==null||this.tradeItemQty(item)+1e-6<q)return false
    if(item.startsWith('weed:'))return this.takeStrain(item.slice(5),q)
    return this.take(item,q)
  }
  private addTradeItem(item:string,qty:number){
    if(item.startsWith('weed:')){this.addStrain(item.slice(5),qty);return}
    this.add(item,qty)
  }
  private sendPeerWire(to:string,wire:TradeWire){
    if(!this.netTrade){this.g.say('No connection','Player trading needs a networked room.');return false}
    const ok=this.netTrade(to,wire)
    if(ok===false){this.g.say('Player unreachable','They may have just left the room.');this.g.cue('offbeat');return false}
    return true
  }
  incomingTrades(){
    return [...this.pendingTrades.values()].filter(p=>p.direction==='in'&&p.status==='pending').sort((a,b)=>a.createdAt-b.createdAt)
  }
  tradesWith(peerId:string){
    return [...this.pendingTrades.values()].filter(p=>p.peerId===peerId).sort((a,b)=>a.createdAt-b.createdAt)
  }
  /** Hand cash straight over. */
  sendMoney(to:string,amount:number,note?:string){
    const g=this.g
    amount=Math.floor(amount)
    if(!Number.isFinite(amount)||amount<1){g.say('Invalid amount','Enter at least $1.');return false}
    if(g.funds<amount){g.say('Short on cash',`You only have $${Math.floor(g.funds).toLocaleString()}.`);return false}
    const wire:TradeWire={kind:'give-money',tradeId:this.newTradeId(),amount,...(note?.trim()?{note:note.trim().slice(0,100)}:{})}
    if(!this.sendPeerWire(to,wire))return false
    g.funds-=amount;this.rev++;g.cue('cash')
    g.say('Money sent',`$${amount.toLocaleString()} to ${this.peerName(to)}`,3)
    return true
  }
  /** Ask another player for cash; they accept or decline from the trade inbox. */
  requestMoney(to:string,amount:number,note?:string){
    const g=this.g
    amount=Math.floor(amount)
    if(!Number.isFinite(amount)||amount<1){g.say('Invalid amount','Enter at least $1.');return false}
    const wire:TradeWire={kind:'request-money',tradeId:this.newTradeId(),amount,...(note?.trim()?{note:note.trim().slice(0,100)}:{})}
    if(!this.sendPeerWire(to,wire))return false
    this.pendingTrades.set(wire.tradeId,{id:wire.tradeId,peerId:to,peerName:this.peerName(to),direction:'out',wire,createdAt:Date.now(),status:'pending'})
    this.rev++;g.cue('phone')
    g.say('Request sent',`Asked ${this.peerName(to)} for $${amount.toLocaleString()}`,3)
    return true
  }
  /** Hand items over to another player. */
  giveItem(to:string,item:string,qty:number,note?:string){
    const g=this.g
    const q=this.normalizeTradeQty(item,qty)
    if(q==null){g.say('Invalid amount',this.isWeedTradeItem(item)?'Enter grams in steps of 0.1.':'Enter a whole number.');return false}
    if(this.tradeItemQty(item)+1e-6<q){g.say('Not enough',`You do not have ${q} of ${this.tradeItemLabel(item)}.`);return false}
    const wire:TradeWire={kind:'give-item',tradeId:this.newTradeId(),item,qty:q,...(note?.trim()?{note:note.trim().slice(0,100)}:{})}
    if(!this.sendPeerWire(to,wire))return false
    if(!this.takeTradeItem(item,q))return false
    g.cue('latch')
    g.say('Item given',`${this.tradeItemLabel(item)} ×${q}${this.isWeedTradeItem(item)?'g':''} to ${this.peerName(to)}`,3)
    return true
  }
  /** Offer an item to another player for cash; they accept or decline. */
  offerSell(to:string,item:string,qty:number,price:number){
    const g=this.g
    const q=this.normalizeTradeQty(item,qty)
    if(q==null){g.say('Invalid amount',this.isWeedTradeItem(item)?'Enter grams in steps of 0.1.':'Enter a whole number.');return false}
    if(this.tradeItemQty(item)+1e-6<q){g.say('Not enough',`You do not have ${q} of ${this.tradeItemLabel(item)}.`);return false}
    price=Math.floor(price)
    if(!Number.isFinite(price)||price<1){g.say('Invalid price','Ask for at least $1.');return false}
    const wire:TradeWire={kind:'sell-item',tradeId:this.newTradeId(),item,qty:q,price}
    if(!this.sendPeerWire(to,wire))return false
    this.pendingTrades.set(wire.tradeId,{id:wire.tradeId,peerId:to,peerName:this.peerName(to),direction:'out',wire,createdAt:Date.now(),status:'pending'})
    this.rev++;g.cue('phone')
    g.say('Offer sent',`${this.tradeItemLabel(item)} ×${q}${this.isWeedTradeItem(item)?'g':''} for $${price.toLocaleString()} to ${this.peerName(to)}`,3.5)
    return true
  }
  /** Accept or decline an incoming money request / sale offer. */
  respondTrade(tradeId:string,accept:boolean){
    const g=this.g,p=this.pendingTrades.get(tradeId)
    if(!p||p.direction!=='in'||p.status!=='pending')return false
    const peer=p.peerId,name=p.peerName
    if(p.wire.kind==='request-money'){
      if(accept){
        if(g.funds<p.wire.amount){
          g.say('Short on cash',`You only have $${Math.floor(g.funds).toLocaleString()}.`);g.cue('offbeat');return false
        }
        // Reuse the request's trade id so paying closes the requester's inbox
        // entry as soon as the transfer lands.
        const wire:TradeWire={kind:'give-money',tradeId,amount:p.wire.amount}
        if(!this.sendPeerWire(peer,wire))return false
        g.funds-=p.wire.amount
        this.pendingTrades.delete(tradeId);this.rev++;g.cue('cash')
        g.say('Request paid',`$${p.wire.amount.toLocaleString()} sent to ${name}`,3)
      }else{
        this.pendingTrades.delete(tradeId);this.sendPeerWire(peer,{kind:'decline',tradeId});this.rev++
        g.say('Request declined',name,2.5)
      }
      return true
    }
    if(p.wire.kind==='sell-item'){
      if(accept){
        if(!this.netTrade){g.say('No connection','Player trading needs a networked room.');return false}
        if(g.funds<p.wire.price){g.say('Short on cash',`Need $${p.wire.price.toLocaleString()} to accept.`);g.cue('offbeat');return false}
        g.funds-=p.wire.price
        p.status='awaiting-delivery';p.paid=p.wire.price;p.acceptedAt=Date.now()
        this.rev++;this.sendPeerWire(peer,{kind:'accept-sell',tradeId})
        g.cue('cash')
        g.say('Payment sent',`$${p.wire.price.toLocaleString()} held for ${name}'s ${this.tradeItemLabel(p.wire.item)}`,4)
      }else{
        this.pendingTrades.delete(tradeId);this.sendPeerWire(peer,{kind:'decline',tradeId});this.rev++
        g.say('Offer declined',name,2.5)
      }
      return true
    }
    return false
  }
  /** Withdraw your own pending request or sale offer. */
  cancelTrade(tradeId:string){
    const p=this.pendingTrades.get(tradeId)
    if(!p||p.direction!=='out'||p.status!=='pending')return false
    this.pendingTrades.delete(tradeId)
    this.sendPeerWire(p.peerId,{kind:'cancel-sell',tradeId})
    this.rev++;this.g.say('Withdrawn',`${p.peerName} was told.`,2.5)
    return true
  }
  /** A remote player left: clear their trades and refund any held payment. */
  peerGone(peerId:string){
    let changed=false
    for(const [id,p] of [...this.pendingTrades]){
      if(p.peerId!==peerId)continue
      if(p.direction==='in'&&p.status==='awaiting-delivery'&&p.paid){
        this.g.funds+=p.paid;this.g.cue('offbeat')
        this.g.say('Trade refunded',`${p.peerName} left — $${p.paid.toLocaleString()} returned`,4)
      }
      this.pendingTrades.delete(id);changed=true
    }
    if(changed)this.rev++
  }
  /** Feed a trade wire message received from another player. */
  receiveTrade(fromId:string,fromName:string,raw:unknown){
    const wire=sanitizeTradeWire(raw)
    if(!wire)return
    const g=this.g
    const name=fromName.replace(/\s+/g,' ').trim().slice(0,18)||'Player'
    this.peerNames.set(fromId,name)
    const key=fromId+'|'+wire.kind+'|'+wire.tradeId
    if(this.handledTradeEvents.has(key))return
    this.handledTradeEvents.add(key)
    if(this.handledTradeEvents.size>512){const first=this.handledTradeEvents.values().next().value;if(first)this.handledTradeEvents.delete(first)}
    const now=Date.now()
    if(wire.kind==='give-money'){
      // Paying a money request reuses its trade id: close our outgoing request.
      const req=this.pendingTrades.get(wire.tradeId)
      if(req&&req.direction==='out'&&req.wire.kind==='request-money'&&req.peerId===fromId){
        this.pendingTrades.delete(wire.tradeId)
      }
      g.funds+=wire.amount;this.rev++;g.cue('cash')
      g.say('Money received',`+$${wire.amount.toLocaleString()} from ${name}${wire.note?' · '+wire.note:''}`,4)
      return
    }
    if(wire.kind==='request-money'){
      if(this.pendingTrades.has(wire.tradeId))return
      this.pendingTrades.set(wire.tradeId,{id:wire.tradeId,peerId:fromId,peerName:name,direction:'in',wire,createdAt:now,status:'pending'})
      this.rev++;g.cue('phone')
      g.say('Money requested',`${name} asks for $${wire.amount.toLocaleString()}${wire.note?' · '+wire.note:''}`,4)
      return
    }
    if(wire.kind==='give-item'){
      const awaiting=this.pendingTrades.get(wire.tradeId)
      const label=this.tradeItemLabel(wire.item),qtyText=`${wire.qty}${this.isWeedTradeItem(wire.item)?'g':''}`
      if(awaiting&&awaiting.direction==='in'&&awaiting.status==='awaiting-delivery'&&awaiting.peerId===fromId){
        this.pendingTrades.delete(wire.tradeId)
        this.addTradeItem(wire.item,wire.qty)
        this.rev++;g.cue('latch')
        g.say('Item delivered',`${label} ×${qtyText} received from ${name}`,4)
        return
      }
      this.addTradeItem(wire.item,wire.qty)
      this.rev++;g.cue('latch')
      g.say('Item received',`${label} ×${qtyText} from ${name}${wire.note?' · '+wire.note:''}`,4)
      return
    }
    if(wire.kind==='sell-item'){
      if(this.pendingTrades.has(wire.tradeId))return
      this.pendingTrades.set(wire.tradeId,{id:wire.tradeId,peerId:fromId,peerName:name,direction:'in',wire,createdAt:now,status:'pending'})
      this.rev++;g.cue('phone')
      g.say('Item offered',`${name} offers ${this.tradeItemLabel(wire.item)} ×${wire.qty}${this.isWeedTradeItem(wire.item)?'g':''} for $${wire.price.toLocaleString()}`,4)
      return
    }
    if(wire.kind==='accept-sell'){
      const p=this.pendingTrades.get(wire.tradeId)
      if(!p||p.direction!=='out'||p.peerId!==fromId)return
      const offer=p.wire
      if(offer.kind!=='sell-item')return
      if(!this.takeTradeItem(offer.item,offer.qty)){
        this.pendingTrades.delete(wire.tradeId)
        this.sendPeerWire(fromId,{kind:'cancel-sell',tradeId:wire.tradeId,reason:'Item no longer available'})
        this.rev++
        g.say('Sale cancelled',`You no longer have ${this.tradeItemLabel(offer.item)}.`,4)
        return
      }
      g.funds+=offer.price;this.pendingTrades.delete(wire.tradeId);this.rev++
      this.sendPeerWire(fromId,{kind:'give-item',tradeId:wire.tradeId,item:offer.item,qty:offer.qty})
      g.cue('cash')
      g.say('Sold to player',`${this.tradeItemLabel(offer.item)} ×${offer.qty}${this.isWeedTradeItem(offer.item)?'g':''} · +$${offer.price.toLocaleString()}`,4)
      return
    }
    if(wire.kind==='cancel-sell'){
      const p=this.pendingTrades.get(wire.tradeId)
      if(!p||p.peerId!==fromId)return
      if(p.direction==='in'&&p.status==='awaiting-delivery'){
        const paid=p.paid??0
        this.pendingTrades.delete(wire.tradeId)
        if(paid>0)g.funds+=paid
        this.rev++;g.cue('offbeat')
        g.say('Trade cancelled',`${name} could not complete the sale${paid>0?` — $${paid.toLocaleString()} refunded`:''}.${wire.reason?' ('+wire.reason+')':''}`,4)
        return
      }
      if(p.direction==='in'&&p.status==='pending'){
        this.pendingTrades.delete(wire.tradeId);this.rev++
        g.say('Request withdrawn',`${name} withdrew their ${p.wire.kind==='sell-item'?'offer':'request'}.`,3)
        return
      }
      if(p.direction==='out'){
        // The buyer's payment timed out (or they withdrew) before delivery:
        // clear our stale offer so the inbox does not wait on an answer forever.
        this.pendingTrades.delete(wire.tradeId);this.rev++
        g.say('Sale cancelled',`${name} could not complete the ${p.wire.kind==='sell-item'?'sale':'request'} — nothing changed hands.`,3.5)
      }
      return
    }
    if(wire.kind==='decline'){
      const p=this.pendingTrades.get(wire.tradeId)
      if(!p||p.direction!=='out'||p.peerId!==fromId)return
      this.pendingTrades.delete(wire.tradeId);this.rev++
      g.say('Declined',`${name} declined${wire.reason?' — '+wire.reason:''}.`,3)
    }
  }
  /** Leaving a room drops every pending trade and refunds held payments. */
  clearAllTrades(){
    if(!this.pendingTrades.size)return
    let refund=0
    for(const p of this.pendingTrades.values())if(p.direction==='in'&&p.status==='awaiting-delivery')refund+=p.paid??0
    this.pendingTrades.clear();this.rev++
    if(refund>0){
      this.g.funds+=refund;this.g.cue('offbeat')
      this.g.say('Trade refunded',`$${refund.toLocaleString()} returned — the trade did not complete.`,4)
    }
  }
  /** Timestamp-driven state: kitchens, market rotation, gang board, timeouts. */
  liveTick(){
    const now=Date.now(),g=this.g
    this.advanceKitchens()
    if(this.marketMode==='offline'&&now>=this.market.nextRefreshAt)this.rotateLocalMarket()
    if(this.gangOrders.length&&now>=this.gangBoardAt+GANG_ORDER_TTL_MS)this.ensureGangOrders()
    for(const [id,p] of [...this.pendingMarketBuys]){
      if(now-p.at>12000){
        this.pendingMarketBuys.delete(id);g.funds+=p.spent;this.rev++;g.cue('offbeat')
        g.say('Purchase timed out',`No answer from the dealer — $${p.spent.toLocaleString()} refunded.`,4)
      }
    }
    if(this.refreshPaid&&now-this.refreshPaid.at>8000){
      const paid=this.refreshPaid;this.refreshPaid=null
      g.funds+=paid.amount;this.rev++;g.cue('offbeat')
      g.say('Refresh timed out',`No new stock arrived — $${paid.amount.toLocaleString()} refunded.`,4)
    }
    for(const [id,p] of [...this.pendingTrades]){
      if(p.direction==='in'&&p.status==='awaiting-delivery'&&now-(p.acceptedAt??p.createdAt)>25000){
        const paid=p.paid??0
        this.pendingTrades.delete(id)
        if(paid>0)g.funds+=paid
        this.rev++;g.cue('offbeat')
        g.say('Trade timed out',`${p.peerName} did not deliver — $${paid.toLocaleString()} refunded.`,4)
        this.sendPeerWire(p.peerId,{kind:'cancel-sell',tradeId:id,reason:'Timed out'})
      }else if(p.status==='pending'&&now-p.createdAt>120000){
        this.pendingTrades.delete(id);this.rev++
      }
    }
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
  /** Open the trunk panel for one nearby car (through its open boot lid). */
  openTrunkShop(carId:number){
    this.trunkShopId=carId
    this.openShop('trunk')
  }
  openTrade(peer:{id:string,name:string}){
    this.tradePeer={id:peer.id,name:peer.name}
    this.peerNames.set(peer.id,peer.name)
    this.openShop('trade:'+peer.id)
  }
  /**
   * The car whose boot the player is standing at, if any: tail-on, on foot and
   * not locked in someone else's vehicle. `open` is true for a raised lid or a
   * pickup bed (which has no tailgate on the hinge channels).
   */
  trunkCarNear(){
    const g=this.g,c=g.nearby
    if(!c||g.ride||c.remote||c.driver!==null||c.role==='rival')return null
    const co=cos(c.h),sn=sin(c.h),dx=g.hero.x-c.x,dz=g.hero.z-c.z
    const front=dz*co-dx*sn,side=dx*co+dz*sn
    const at=nearestLid(front,side,c.model.length*.5,c.model.width*.5)
    if(at!==BOOT)return null
    return {car:c,open:c.kind==='truck'||lidOpen(c,BOOT)}
  }
  poiAction():Action|null{
    const g=this.g,p=g.p
    if(this.shop||g.combat.defeated||g.access||g.panel.active||g.heat>2)return null
    if(this.dealer.active&&!g.ride&&dist(p,this.dealer)<4.2)
      return {label:`Pay $${this.dealer.price} to ${this.dealer.name}`,run:()=>this.completeDealer()}
    if(this.buyer.active&&!g.ride&&dist(p,this.buyer)<4.2)
      return {label:`Sell for $${this.buyer.price}`,run:()=>this.completeSale()}
    if(!g.ride){
      // A lit joint stays in hand; each puff is a deliberate Use press.
      const sm=this.smoke
      if(sm&&sm.puffs<sm.totalPuffs)
        return {label:`Puff the joint (${sm.puffs}/${sm.totalPuffs}) · high ${Math.round(sm.high*100)}%`,run:()=>this.puffSmoke()}
      for(const s of GUN_SHOPS)if(dist(p,s)<4.8)
        return {label:`Enter ${s.name}`,run:()=>this.openShop('guns')}
      const dz=DEALERSHIP.zone
      if(abs(p.x-dz.x)<dz.w/2&&abs(p.z-dz.z)<dz.d/2)
        return {label:'Talk to the salesman',run:()=>this.openShop('dealer')}
      for(const home of HOMES){
        if(dist(p,home)>=4.4)continue
        if(this.safeAccess(home))
          return {label:`Enter ${home.name} — kitchen & safe`,run:()=>this.openShop('home:'+home.id)}
        return {label:`${home.name} · $${home.price.toLocaleString()} — view home`,run:()=>this.openShop('home:'+home.id)}
      }
      // Gang hand-off: meet the buyer in person with the bricks in your pockets.
      // Some gang spots share a corner with a dealer, so an active hand-off
      // takes priority there — stepping onto the pin must never open the dealer
      // counter instead.
      const go=this.acceptedGangOrder
      if(go&&dist(p,go)<6.2)
        return {label:`Deliver ${go.qty} brick${go.qty>1?'s':''} to ${go.gang}`,run:()=>this.deliverGangOrder()}
      // Dealer corners: 60 plugs across both islands, each with their own stock.
      for(const d of this.market.dealers){
        if(distSq(p,d)<3.4*3.4)
          return {label:`${d.name} · dealer counter`,run:()=>this.openShop('dealer:'+d.id)}
      }
      // Carried pounds: set down, or load through an open boot lid.
      const trunk=this.trunkCarNear()
      if(this.carry){
        if(trunk?.open)
          return {label:`Put ${this.carryName()} pound in the trunk`,run:()=>this.stowCarriedInTrunk(trunk.car.id)}
        if(!trunk)
          return {label:`Set down the ${this.carryName()} pound`,run:()=>this.stashCarriedPound()}
      }
      if(trunk?.open&&!this.carry)
        return {label:'Look in the trunk',run:()=>this.openTrunkShop(trunk.car.id)}
      // Real players: walk up to trade cash, requests, gifts and sales.
      const peer=this.peerLookup?.()
      if(peer)return {label:`Trade with ${peer.name}`,run:()=>this.openTrade(peer)}
    }
    for(const s of GAS_STATIONS)if(dist(p,s)<6.8||dist(p,{x:s.doorX,z:s.doorZ})<4.6)
      return {label:s.name+' — fuel & mart',run:()=>this.openShop('gas')}
    return null
  }
  // ---- per-tick ------------------------------------------------------------------
  tick(dt:number){
    const g=this.g
    if(this.highT>0)this.highT=max(0,this.highT-dt)
    if(this.drunkT>0)this.drunkT=max(0,this.drunkT-dt)
    // Smoking session: each puff raises the high immediately; when the joint
    // is finished (at least eight puffs) the high timer lingers and decays.
    const sm=this.smoke
    if(sm){
      sm.puffAnim=max(0,sm.puffAnim-dt)
      sm.exhaleT=max(0,sm.exhaleT-dt)
      if(sm.puffs>=sm.totalPuffs&&sm.exhaleT<=0){
        const done=sm
        this.smoke=null
        this.highT=Math.max(this.highT,45+65*done.high)
        this.rev++
        g.say('High',`${done.strainName} · ${done.puffs} puffs · high ${Math.round(done.high*100)}% — everything's soft and slow.`,4)
        g.cue('sync')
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
        const l=this.listing
        if(this.listingValid(l)){
          // Street buyers pay a flat $3,500 per cocaine brick; other listings
          // get the usual haggle around the asking price.
          const offerPrice=l.item==='brick'?BRICK_PRICE*(l.qty??1):Math.max(1,Math.round(l.price*(0.8+Math.random()*.3)))
          this.offer={item:l.item,price:offerPrice,from:BUYER_NAMES[Math.floor(Math.random()*BUYER_NAMES.length)],life:60,
            ...(l.strain?{strain:l.strain}:{}),...(l.grams?{grams:l.grams}:{}),...(l.qty?{qty:l.qty}:{}),...(l.label?{label:l.label}:{})}
          g.say('Black market offer',`Someone offers $${this.offer.price.toLocaleString()} for your ${this.listingLabel(l)}`,4)
          g.cue('phone')
          this.rev++
        }
      }
    }
    if(this.offer){
      this.offer.life-=dt
      if(this.offer.life<=0){this.offer=null;this.rev++}
    }
    // low fuel warning (once per tank)
    const car=g.ride
    if(car&&car.role==='player'&&car.fuel<15&&!this.fuelWarned){
      this.fuelWarned=true
      g.say('Fuel low','Find a gas station before the tank runs dry.',3.5)
    }
    // wall-clock systems: kitchens, market rotation, gang board, network timeouts
    this.liveTick()
  }
  // ---- save ---------------------------------------------------------------------
  save(){
    const homeTrunk=this.trunks.get(this.g.home.id)
    const trunks:[number,TrunkCargo][]=[]
    for(const [id,c] of this.trunks)if(!cargoEmpty(c))trunks.push([id,c])
    return {
      guns:this.g.combat.kit.saveOwned(),
      inv:Object.fromEntries(this.inv),
      weedStrains:Object.fromEntries(this.weedStrains),
      rolled:Object.fromEntries(this.rolledGrams),
      rolledStrain:Object.fromEntries(this.rolledStrain),
      highT:this.highT,
      paid:{...this.homePaid},ownedHomes:[...this.homeOwned],
      safeCash:this.safeCash,safeItems:Object.fromEntries(this.safeItems),
      starter:this.starterKind,listing:this.listing,
      carry:this.carry?{...this.carry}:null,
      trunkHome:homeTrunk&&!cargoEmpty(homeTrunk)?homeTrunk:null,
      trunks,
      kitchens:Object.fromEntries(this.kitchens),
      gangOrders:this.gangOrders,gangRotation:this.gangRotation,gangBoardAt:this.gangBoardAt,
      acceptedGangOrder:this.acceptedGangOrder,
      market:this.market,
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
    this.weedStrains=new Map()
    if(d.weedStrains&&typeof d.weedStrains==='object')for(const [k,val] of Object.entries(d.weedStrains as Record<string,unknown>))
      if(STRAIN_BY_ID.has(k)&&typeof val==='number'&&val>0)this.weedStrains.set(k,Math.floor(val))
    // legacy saves kept loose weed in `inv.weed` as decigrams
    const legacy=this.inv.get('weed')??0
    if(legacy>0){
      this.inv.delete('weed')
      this.weedStrains.set(DEFAULT_STRAIN,(this.weedStrains.get(DEFAULT_STRAIN)??0)+legacy)
    }
    this.rolledGrams=readMap(d.rolled)
    this.rolledStrain.clear()
    if(d.rolledStrain&&typeof d.rolledStrain==='object')for(const [k,v] of Object.entries(d.rolledStrain as Record<string,unknown>))
      if(typeof v==='string'&&STRAIN_BY_ID.has(v))this.rolledStrain.set(k,v)
    this.smoke=null
    this.highT=typeof d.highT==='number'&&Number.isFinite(d.highT)?clamp(d.highT,0,180):0
    this.safeItems=readMap(d.safeItems)
    if(typeof d.safeCash==='number')this.safeCash=clamp(Math.round(d.safeCash),0,750000)
    if(d.paid&&typeof d.paid==='object')for(const [k,val] of Object.entries(d.paid as Record<string,unknown>))
      if(typeof val==='number'&&val>0&&HOMES.some(h=>h.id===k))this.homePaid[k]=val
    if(Array.isArray(d.ownedHomes))for(const id of d.ownedHomes)
      if(typeof id==='string'&&HOMES.some(h=>h.id===id))this.homeOwned.add(id)
    if(typeof d.starter==='string')this.starterKind=d.starter as CarKind
    this.listing=null
    const l=d.listing as Record<string,unknown>|null
    if(l&&typeof l.item==='string'&&typeof l.price==='number'){
      const strain=typeof l.strain==='string'&&STRAIN_BY_ID.has(l.strain)?l.strain:undefined
      const unit=typeof l.unit==='string'&&WEED_UNIT_BY_ID.has(l.unit)?l.unit:undefined
      const grams=typeof l.grams==='number'&&l.grams>0?l.grams:undefined
      const qty=typeof l.qty==='number'&&l.qty>0?Math.floor(l.qty):undefined
      this.listing={item:l.item,price:Math.max(1,Math.round(l.price)),...(strain?{strain}:{}),...(unit?{unit}:{}),...(grams?{grams}:{}),...(qty?{qty}:{}),...(typeof l.label==='string'?{label:l.label.slice(0,80)}:{})}
    }
    // carried pound
    this.carry=null
    const c=d.carry as Record<string,unknown>|null
    if(c&&c.kind==='weed'&&typeof c.strain==='string'&&STRAIN_BY_ID.has(c.strain))
      this.carry={kind:'weed',strain:c.strain,grams:WEED_GRAMS_LB}
    // car trunks: every loaded trunk from the new save, plus the home-car
    // slot from older saves.
    this.trunks.clear()
    if(Array.isArray(d.trunks))for(const raw of d.trunks){
      if(!Array.isArray(raw)||raw.length!==2)continue
      const id=Number(raw[0])
      if(!Number.isFinite(id))continue
      const cargo=readCargo(raw[1])
      if(cargo)this.trunks.set(id,cargo)
    }
    const cargo=readCargo(d.trunkHome)
    if(cargo&&!this.trunks.has(this.g.home.id))this.trunks.set(this.g.home.id,cargo)
    this.trunkShopId=null
    // kitchens
    this.kitchens.clear()
    if(d.kitchens&&typeof d.kitchens==='object')for(const [id,raw] of Object.entries(d.kitchens as Record<string,unknown>)){
      if(!HOMES.some(h=>h.id===id)||!raw||typeof raw!=='object')continue
      const r=raw as Record<string,unknown>
      const tier=clamp(typeof r.tier==='number'?Math.floor(r.tier):0,0,STOVE_CAPACITIES.length-1)
      let batch:KitchenBatch|null=null
      const b=r.batch as Record<string,unknown>|null
      if(b&&typeof b==='object'){
        const phase=b.phase as KitchenPhase
        if((phase==='cook'||phase==='pour'||phase==='wrap'||phase==='ready')&&
          typeof b.startedAt==='number'&&typeof b.stageStart==='number'&&typeof b.stageEnd==='number'){
          batch={bricks:clamp(Math.round(typeof b.bricks==='number'?b.bricks:1),1,6),phase,startedAt:b.startedAt,stageStart:b.stageStart,stageEnd:b.stageEnd}
        }
      }
      this.kitchens.set(id,{tier,batch})
    }
    // gang board
    this.gangRotation=typeof d.gangRotation==='number'&&d.gangRotation>=0?Math.floor(d.gangRotation):0
    this.gangBoardAt=typeof d.gangBoardAt==='number'?d.gangBoardAt:0
    this.gangOrders=[]
    if(Array.isArray(d.gangOrders))for(const raw of d.gangOrders){
      const o=readGangOrder(raw)
      if(o)this.gangOrders.push({...o,accepted:false,acceptedAt:undefined})
    }
    this.acceptedGangOrder=readGangOrder(d.acceptedGangOrder)
    // dealer market (offline until the transport says otherwise)
    this.pendingMarketBuys.clear()
    this.refreshPaid=null;this.refreshLockUntil=0
    this.pendingTrades.clear();this.handledTradeEvents.clear()
    this.tradePeer=null
    const now=Date.now()
    this.market=sanitizeDealerMarket(d.market)??createDealerMarket(Math.floor(now/MARKET_ROTATION_MS),now,now+MARKET_ROTATION_MS)
    this.marketMode='offline'
    this.trunkShopId=null
    this.shop=null
  }
}
