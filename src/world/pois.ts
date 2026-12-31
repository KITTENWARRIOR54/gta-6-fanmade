import { clamp, PI } from '../core/math'
import type { City } from './city'
import { dealership } from './dealership'
import { lotOf } from './landmarks'
import type { Lot } from './landmarks'
import { orlaPoint } from './orla'

/** Reserved parcels for the street-economy POIs. Each entry is captured in
 * city.makeBlock before a generated building would stand there, so these
 * businesses and homes live on real lots with real frontage, collisions and
 * floor levels. The original 'gas' parcel (Canyon District) is reserved in
 * city.ts alongside the other landmark lots. */
export interface PoiLotSpec { key:string; i:number; j:number; face:-1|1; k:number }
export const POI_LOTS: readonly PoiLotSpec[] = [
  // Fuel stations (the existing 'gas' landmark lot completes the four).
  { key:'gas-palmera', i:2, j:5, face:-1, k:0 },
  { key:'gas-westside', i:0, j:7, face:1, k:0 },
  { key:'gas-porto', i:7, j:8, face:-1, k:1 },
  // Homes.
  { key:'home-beach-cottage', i:0, j:5, face:-1, k:2 },
  { key:'home-gulls-cabin', i:1, j:9, face:1, k:0 },
  { key:'home-palmera-house', i:2, j:5, face:-1, k:2 },
  { key:'home-kestrel-loft', i:1, j:1, face:1, k:2 },
  { key:'home-harbour-flat', i:3, j:6, face:-1, k:1 },
  { key:'home-canyon-apt', i:6, j:5, face:-1, k:1 },
  { key:'home-porto-townhouse', i:6, j:9, face:1, k:1 },
  { key:'home-heights-villa', i:8, j:2, face:-1, k:0 },
  // Gun stores.
  { key:'gun-heights', i:7, j:1, face:1, k:3 },
  { key:'gun-gulls', i:2, j:9, face:-1, k:0 },
  // Job storefronts.
  { key:'dominos', i:6, j:7, face:-1, k:1 },
  { key:'depot', i:1, j:6, face:1, k:1 },
]

// ---- fuel stations -----------------------------------------------------------
export interface GasPoint {
  key:string
  name:string
  lotKey:string
  /** Forecourt / pump-canopy anchor: what the map pin points at. */
  x:number
  z:number
  /** Shop entrance on the forecourt. */
  doorX:number
  doorZ:number
}
export const GAS_POINTS: GasPoint[] = [
  { key:'east-bank-fuel', name:'East Bank Fuel', lotKey:'gas', x:0, z:0, doorX:0, doorZ:0 },
  { key:'palmera-fuel', name:'Palmera Fuel', lotKey:'gas-palmera', x:0, z:0, doorX:0, doorZ:0 },
  { key:'westside-fuel', name:'Westside Fuel', lotKey:'gas-westside', x:0, z:0, doorX:0, doorZ:0 },
  { key:'porto-fuel', name:'Porto Fuel', lotKey:'gas-porto', x:0, z:0, doorX:0, doorZ:0 },
]
export interface GasPlan {
  key:string
  name:string
  lot:Lot
  face:1|-1
  y:number
  /** Shop box (centre, size along lot axes). */
  shopX:number
  shopW:number
  shopD:number
  shopFrontX:number
  doorX:number
  doorZ:number
  /** Canopy slab and pump islands over the forecourt. */
  canopyX:number
  canopyHalf:number
  canopyLen:number
  pumpZ:number[]
  colX:number[]
  colZ:number[]
  totemX:number
  totemZ:number
}
export const gasPlans = new Map<string, GasPlan>()

// ---- homes -------------------------------------------------------------------
export interface Home {
  id:string
  name:string
  /** Front door on the porch; updated from the reserved lot at install time. */
  x:number
  z:number
  price:number
  lotKey:string
  floors:1|2
  wallColor:number
  trimColor:number
  roofColor:number
  kitchenX?:number
  kitchenZ?:number
  kitchenYaw?:number
}
export const HOMES: Home[] = [
  { id:'beach-cottage', name:'Beach cottage', x:0, z:0, price:25000, lotKey:'home-beach-cottage', floors:1,
    wallColor:0xf3e2c8, trimColor:0x2c7a7b, roofColor:0xc45c45 },
  { id:'gulls-cabin', name:"Gull's End cabin", x:0, z:0, price:32000, lotKey:'home-gulls-cabin', floors:1,
    wallColor:0xd9c1a3, trimColor:0x5b4636, roofColor:0x6a5140 },
  { id:'palmera-house', name:'Palmera house', x:0, z:0, price:45000, lotKey:'home-palmera-house', floors:2,
    wallColor:0xf7d9c4, trimColor:0xb54a3e, roofColor:0xb0574b },
  { id:'kestrel-loft', name:'Kestrel loft', x:0, z:0, price:55000, lotKey:'home-kestrel-loft', floors:2,
    wallColor:0xe8e2d6, trimColor:0x3b5870, roofColor:0x545d66 },
  { id:'harbour-flat', name:'Harbour flat', x:0, z:0, price:60000, lotKey:'home-harbour-flat', floors:2,
    wallColor:0xd9e7e6, trimColor:0x286a73, roofColor:0x4c6a70 },
  { id:'canyon-apt', name:'Canyon apartment', x:0, z:0, price:85000, lotKey:'home-canyon-apt', floors:2,
    wallColor:0xe6e0db, trimColor:0x454f5b, roofColor:0x4b545c },
  { id:'porto-townhouse', name:'Porto townhouse', x:0, z:0, price:98000, lotKey:'home-porto-townhouse', floors:2,
    wallColor:0xd8a889, trimColor:0x5a3a2c, roofColor:0x8a4e3b },
  { id:'heights-villa', name:'Heights villa', x:0, z:0, price:125000, lotKey:'home-heights-villa', floors:2,
    wallColor:0xf6efe2, trimColor:0xb98b4e, roofColor:0xc47a4a },
]
export interface HousePlan {
  id:string
  name:string
  lot:Lot
  face:1|-1
  y:number
  /** Street-facing house wall. The porch runs from fx out toward the kerb. */
  fx:number
  centerX:number
  centerZ:number
  hw:number
  hd:number
  wallH:number
  floors:1|2
  doorX:number
  doorZ:number
  porchLen:number
  porchW:number
  kitchenX:number
  kitchenZ:number
  kitchenYaw:number
  wallColor:number
  trimColor:number
  roofColor:number
}
export const homePlans = new Map<string, HousePlan>()

// ---- gun stores --------------------------------------------------------------
export interface GunShop { key:string; name:string; lotKey:string; x:number; z:number }
export const GUN_SHOPS: GunShop[] = [
  { key:'heights-arms', name:'Heights Arms', lotKey:'gun-heights', x:0, z:0 },
  { key:'gulls-guns', name:"Gull's End Guns", lotKey:'gun-gulls', x:0, z:0 },
]
export interface StorefrontPlan {
  key:string
  name:string
  lot:Lot
  face:1|-1
  y:number
  /** Street-facing facade plane. */
  fx:number
  centerX:number
  centerZ:number
  hw:number
  hd:number
  wallH:number
  doorX:number
  doorZ:number
}
export const gunPlans = new Map<string, StorefrontPlan>()

// ---- job storefronts ---------------------------------------------------------
export const DOMINOS = {
  x:0, z:0, lotKey:'dominos',
  worker:{ x:0, z:0, h:Math.PI/2 },
}
export const DEPOT = {
  x:0, z:0, lotKey:'depot', label:'Depot · Palmera',
}
export const dominosPlan = new Map<string, StorefrontPlan>()
export const depotPlan = new Map<string, StorefrontPlan>()
export interface SecurityPost { x:number; z:number; label:string; symbol:string; key:string; color:'mint'; radius:number }
export const SECURITY_POSTS: SecurityPost[] = [
  { x:0, z:0, label:'Post 1 · Palmera Fuel', symbol:'◎', key:'post-1', color:'mint', radius:6 },
  { x:178.5, z:99, label:'Post 2 · Vantage Showroom', symbol:'◎', key:'post-2', color:'mint', radius:6 },
  { x:0, z:0, label:'Post 3 · Vista Auto Row', symbol:'◎', key:'post-3', color:'mint', radius:6 },
  { x:0, z:0, label:'Post 4 · St Lume Hospital', symbol:'◎', key:'post-4', color:'mint', radius:6 },
  { x:orlaPoint.x, z:orlaPoint.z, label:'Post 5 · The Meridian', symbol:'◎', key:'post-5', color:'mint', radius:6 },
]

function gasPlan(site:GasPoint, lot:Lot):GasPlan {
  const face=lot.face===1?1 as const:-1 as const
  const frontX=lot.x+face*lot.w/2
  // A short apron of forecourt wraps streetward of the original facade line,
  // still comfortably inside the block's pavement setback.
  const apron=.9
  const shopSetback=1.0
  const forecourt=clamp(lot.w*.38, 8.5, 12.5)
  const shopW=Math.max(8, lot.w-shopSetback-forecourt)
  const shopFrontX=frontX+face*(apron-forecourt)
  const shopX=shopFrontX-face*shopW/2
  const shopD=Math.max(8.5, lot.d-2.6)
  const canopyHalf=clamp(forecourt*.235, 2.0, 2.55)
  const canopyX=frontX+face*(apron-canopyHalf)
  const canopyLen=Math.min(clamp(lot.d*.62, 8, 22), Math.max(6.4, lot.d-1.8))
  const colZ=[-canopyLen*.40, canopyLen*.40]
  return {
    key:site.key, name:site.name, lot, face, y:lot.y,
    shopX, shopW, shopD, shopFrontX,
    doorX:shopFrontX+face*.9, doorZ:lot.z,
    canopyX, canopyHalf, canopyLen,
    pumpZ:[-canopyLen*.30, 0, canopyLen*.30],
    colX:[canopyX-face*(canopyHalf-.42), canopyX+face*(canopyHalf-.42)], colZ,
    totemX:frontX+face*.55, totemZ:lot.z-lot.d*.41,
  }
}

function homePlan(home:Home, lot:Lot):HousePlan {
  const face=lot.face===1?1 as const:-1 as const
  const frontX=lot.x+face*lot.w/2
  const porchLen=2.05
  const apron=.3                                   // porch lip past the facade line
  const back=1.2
  const fx=frontX+face*(apron-porchLen)
  const hw=clamp(lot.w-(porchLen-apron)-back, 7.5, 16)
  const hd=clamp(lot.d-3.2, 7, 18)
  const centerX=fx-face*hw/2
  const centerZ=lot.z
  const wallH=home.floors===2?5.75:3.25
  const porchW=Math.min(hd-.6, 6.8)
  const kitchenL=Math.max(1.35, porchW/2-1.35)
  const kitchenX=fx+face*(porchLen-.62-.25)
  const kitchenZ=centerZ-face*kitchenL
  return {
    id:home.id, name:home.name, lot, face, y:lot.y, fx, centerX, centerZ, hw, hd, wallH, floors:home.floors,
    doorX:fx+face*.85, doorZ:centerZ, porchLen, porchW,
    kitchenX, kitchenZ, kitchenYaw:face*PI/2,
    wallColor:home.wallColor, trimColor:home.trimColor, roofColor:home.roofColor,
  }
}

function storefrontPlan(key:string, name:string, lot:Lot, opts:{front?:number,back?:number,maxDepth:number,maxWidth:number,wallH:number,trimZ?:number}):StorefrontPlan {
  const face=lot.face===1?1 as const:-1 as const
  const frontX=lot.x+face*lot.w/2
  const front=opts.front??.85
  const back=opts.back??1.2
  const fx=frontX+face*front
  const hw=clamp(lot.w-front-back, 8, opts.maxDepth)
  const hd=clamp(lot.d-(opts.trimZ??2.4), 7.5, opts.maxWidth)
  return {
    key, name, lot, face, y:lot.y, fx,
    centerX:fx-face*hw/2, centerZ:lot.z, hw, hd, wallH:opts.wallH,
    doorX:fx+face*.95, doorZ:lot.z,
  }
}

function solidBox(city:City, x:number, z:number, w:number, d:number, top:number, type:'wall'|'prop'|'bollard'|'kerb'='wall', bottom?:number) {
  city.solid({ x, z, w, d, top, bottom, type })
}

/** Resolve every POI from its reserved parcel and install its physical
 * collision footprint. Called once from the City constructor after lots and
 * landmark parcels exist; render/pois.ts builds the matching geometry. */
export function installPois(city:City) {
  gasPlans.clear(); homePlans.clear(); gunPlans.clear(); dominosPlan.clear(); depotPlan.clear()

  for(const site of GAS_POINTS){
    const lot=lotOf(site.lotKey)
    if(!lot)continue
    const plan=gasPlan(site,lot)
    gasPlans.set(site.key,plan)
    site.x=plan.canopyX; site.z=lot.z
    site.doorX=plan.doorX; site.doorZ=plan.doorZ
    solidBox(city, plan.shopX, lot.z, plan.shopW, plan.shopD, plan.y+5.2, 'wall')
    for(const dz of plan.pumpZ){
      solidBox(city, plan.canopyX, lot.z+dz, 1.15, 1.45, plan.y+1.6, 'prop')
    }
    for(const cz of plan.colZ)for(const cx of plan.colX){
      solidBox(city, cx, lot.z+cz, .28, .28, plan.y+4.45, 'bollard')
    }
    solidBox(city, plan.totemX, plan.totemZ, .32, .32, plan.y+4.0, 'bollard')
  }

  for(const home of HOMES){
    const lot=lotOf(home.lotKey)
    if(!lot)continue
    const plan=homePlan(home,lot)
    homePlans.set(home.id,plan)
    home.x=plan.doorX; home.z=plan.doorZ
    home.kitchenX=plan.kitchenX; home.kitchenZ=plan.kitchenZ; home.kitchenYaw=plan.kitchenYaw
    solidBox(city, plan.centerX, plan.centerZ, plan.hw, plan.hd, plan.y+plan.wallH, 'wall')
    // Porch posts frame the porch roof without closing the walk-up.
    const px=plan.fx+plan.face*(plan.porchLen-.15)
    for(const side of [-1,1]){
      solidBox(city, px, plan.centerZ+side*(plan.porchW/2-.14), .14, .14, plan.y+2.55, 'bollard')
    }
    // The exterior kitchen counter sits under the porch roof.
    solidBox(city, plan.kitchenX, plan.kitchenZ, .7, 2.08, plan.y+1.08, 'prop')
  }

  for(const shop of GUN_SHOPS){
    const lot=lotOf(shop.lotKey)
    if(!lot)continue
    const plan=storefrontPlan(shop.key, shop.name, lot, { maxDepth:16, maxWidth:22, wallH:4.75 })
    gunPlans.set(shop.key,plan)
    shop.x=plan.doorX; shop.z=plan.doorZ
    solidBox(city, plan.centerX, plan.centerZ, plan.hw, plan.hd, plan.y+plan.wallH, 'wall')
  }

  {
    const lot=lotOf(DOMINOS.lotKey)
    if(lot){
      const plan=storefrontPlan('dominos', "Domino's Pizza", lot, { maxDepth:22, maxWidth:26, wallH:4.85 })
      dominosPlan.set('dominos',plan)
      DOMINOS.x=plan.doorX; DOMINOS.z=plan.doorZ
      DOMINOS.worker={ x:plan.fx+plan.face*1.35, z:plan.centerZ-plan.hd*.30, h:plan.face*PI/2 }
      solidBox(city, plan.centerX, plan.centerZ, plan.hw, plan.hd, plan.y+plan.wallH, 'wall')
    }
  }
  {
    const lot=lotOf(DEPOT.lotKey)
    if(lot){
      const plan=storefrontPlan('depot', 'City Sanitation Depot', lot, { maxDepth:20, maxWidth:24, wallH:5.1 })
      depotPlan.set('depot',plan)
      DEPOT.x=plan.doorX; DEPOT.z=plan.doorZ
      solidBox(city, plan.centerX, plan.centerZ, plan.hw, plan.hd, plan.y+plan.wallH, 'wall')
    }
  }

  // Security rounds check in at real storefronts, never in the carriageway.
  const palmera=GAS_POINTS.find(g=>g.key==='palmera-fuel')
  if(palmera){
    SECURITY_POSTS[0].x=palmera.doorX; SECURITY_POSTS[0].z=palmera.doorZ
  }
  SECURITY_POSTS[1].x=dealership.door.x; SECURITY_POSTS[1].z=dealership.door.z
  const autoLot=lotOf('dealership')
  if(autoLot){
    const face=autoLot.face===1?1:-1
    SECURITY_POSTS[2].x=autoLot.x+face*(autoLot.w/2+1.2)
    SECURITY_POSTS[2].z=autoLot.z-autoLot.d*.40
  }
  const hospital=lotOf('hospital')
  if(hospital){
    const face=hospital.face===1?1:-1
    SECURITY_POSTS[3].x=hospital.x+face*(hospital.w/2+1.6)
    SECURITY_POSTS[3].z=hospital.z
  }
  SECURITY_POSTS[4].x=orlaPoint.x; SECURITY_POSTS[4].z=orlaPoint.z
}
