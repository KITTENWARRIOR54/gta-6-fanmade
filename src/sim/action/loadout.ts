import {clamp,max,mod} from '../../core/math'
import type {Input} from '../game'

// Street equipment has independent reload clocks. The gallery has its
// own controls and never touches this inventory. The first five entries are
// the original slots (saves and the quick wheel refer to them by position);
// everything after is the gun-shop catalog — you only carry what you own.
export type GunClass='pistol'|'shotgun'|'smg'|'rifle'|'sniper'|'mg'|'rpg'|'throw'
export type Item='revolver'|'shotgun'|'rifle'|'rpg'|'molotov'|'p9'|'vp45'|'desertHawk'|'autoShotgun'|'drumShotgun'|'smg9'|'vecktor'|'carbine'|'dmr'|'akRelic'|'sniper'|'mg'
export interface EquipmentSpec {
  readonly id:Item,name:string,capacity:number,interval:number,refill:number,
  /** Shop price; 0 = not sold in gun shops (molotovs come from the street). */
  readonly price:number,readonly cls:GunClass,
  /** Officer hit force (any hit drops them; this drives the ragdoll toss). */
  readonly power:number,/** Vehicle damage per main pellet/round. */
  readonly veh:number,
}
export const equipment:EquipmentSpec[]=[
  {id:'revolver',name:'Revolver',capacity:6,interval:.42,refill:1.24,price:650,cls:'pistol',power:4.1,veh:34},
  {id:'shotgun',name:'Pump-12 Shotgun',capacity:4,interval:.86,refill:1.49,price:750,cls:'shotgun',power:5.8,veh:26},
  {id:'rifle',name:'Vandal AR',capacity:18,interval:.118,refill:1.39,price:3800,cls:'rifle',power:4.1,veh:14},
  {id:'rpg',name:'RPG',capacity:1,interval:1.12,refill:2.25,price:3950,cls:'rpg',power:0,veh:0},
  {id:'molotov',name:'Molotov cocktail',capacity:2,interval:.87,refill:2.6,price:0,cls:'throw',power:0,veh:0},
  {id:'p9',name:'P9 Compact',capacity:12,interval:.3,refill:1.1,price:400,cls:'pistol',power:3.6,veh:18},
  {id:'vp45',name:'VP45 Tactical',capacity:10,interval:.38,refill:1.2,price:899,cls:'pistol',power:4.1,veh:24},
  {id:'desertHawk',name:'Desert Hawk .50',capacity:7,interval:.5,refill:1.5,price:1299,cls:'pistol',power:5,veh:42},
  {id:'autoShotgun',name:'Scatterjack Auto',capacity:6,interval:.55,refill:1.7,price:1450,cls:'shotgun',power:5.8,veh:22},
  {id:'drumShotgun',name:'Street Sweeper Drum',capacity:12,interval:.62,refill:2.4,price:2600,cls:'shotgun',power:5.8,veh:20},
  {id:'smg9',name:'Buzz9 SMG',capacity:24,interval:.09,refill:1.6,price:1100,cls:'smg',power:3.4,veh:9},
  {id:'vecktor',name:'Vecktor SMG',capacity:30,interval:.075,refill:1.8,price:2150,cls:'smg',power:3.8,veh:11},
  {id:'carbine',name:'Kestrel Carbine',capacity:20,interval:.14,refill:1.3,price:1200,cls:'rifle',power:4.1,veh:15},
  {id:'dmr',name:'Longshot DMR',capacity:10,interval:.32,refill:1.6,price:2400,cls:'rifle',power:4.6,veh:30},
  {id:'akRelic',name:'AK Relic',capacity:24,interval:.13,refill:1.5,price:3100,cls:'rifle',power:4.6,veh:17},
  {id:'sniper',name:'Widowmaker .408',capacity:5,interval:1.05,refill:2.2,price:1899,cls:'sniper',power:99,veh:75},
  {id:'mg',name:'Mauler LMG',capacity:60,interval:.055,refill:3.2,price:4999,cls:'mg',power:4.1,veh:10},
]
export type Gun=Exclude<Item,'rpg'|'molotov'>
export const itemById=(id:string)=>equipment.find(e=>e.id===id)
/** You start with the revolver, the pump and a couple of bottles. */
export const starterGuns:Item[]=['revolver','shotgun','molotov']
export class Loadout {
  slot=0
  reveal=0
  /** Fists selected on the wheel: the last weapon stays equipped but nothing
   * fires and the held model stays down until a slot is chosen again. */
  holstered=false
  /** Guns actually carried. Shop purchases add to this; the wheel and the
   * cycle keys only ever land on owned slots. */
  owned=new Set<Item>(starterGuns)
  private counts:number[]=equipment.map(e=>e.capacity)
  private clocks=equipment.map(()=>0)
  private delay=0
  get item(){return equipment[this.slot]}
  get count(){return this.counts[this.slot]}
  /** Rounds in another slot's chamber, for the quick-select wheel. */
  amount(i:number){return this.counts[i]??0}
  get refill(){return this.count?0:clamp(1-this.clocks[this.slot]/this.item.refill)}
  /** Catalog indices currently carried, in catalog order. */
  ownedSlots(){return equipment.flatMap((e,i)=>this.owned.has(e.id as Item)?[i]:[])}
  owns(id:string){return this.owned.has(id as Item)}
  buy(id:string){
    const spec=itemById(id)
    if(!spec||this.owned.has(id as Item))return false
    this.owned.add(id as Item)
    this.counts[equipment.indexOf(spec)]=spec.capacity
    return true
  }
  restoreOwned(ids:unknown){
    if(!Array.isArray(ids))return
    const fresh=new Set<Item>()
    for(const id of ids)if(typeof id==='string'&&itemById(id))fresh.add(id as Item)
    if(!fresh.size)fresh.add('revolver')
    this.owned=fresh
    if(!this.owned.has(this.item.id as Item))this.slot=equipment.findIndex(e=>this.owned.has(e.id as Item))
  }
  saveOwned(){return [...this.owned]}
  update(dt:number,i?:Input){
    this.reveal=max(0,this.reveal-dt)
    this.delay=max(0,this.delay-dt)
    for(let k=0;k<equipment.length;k++){
      const item=equipment[k]
      if(this.counts[k])continue
      this.clocks[k]-=dt
      if(this.clocks[k]<=0)this.counts[k]=item.capacity
    }
    if(!i)return
    let n=i.slot
    if(n===undefined&&i.cycle){
      const owned=this.ownedSlots()
      if(owned.length>1){
        const at=owned.indexOf(this.slot)
        n=owned[mod((at<0?0:at)+i.cycle,owned.length)]
      }else n=this.slot
    }
    if(n===undefined||!Number.isInteger(n)||!equipment[n]||!this.owned.has(equipment[n].id as Item))return
    this.reveal=1.64
    const changed=n!==this.slot
    this.slot=n
    if(changed)this.holstered=false
    return changed
  }
  spend(){
    if(this.holstered||this.delay||!this.count)return false
    this.delay=this.item.interval
    this.counts[this.slot]--
    if(!this.count)this.clocks[this.slot]=this.item.refill
    return true
  }
}
