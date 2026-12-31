import * as T from 'three'
import type {Game} from '../sim/game'
import {amazonLoadPoint,dominos} from '../sim/jobs/economy-jobs'
import {disposeGeometry} from './mesh'
import {Character} from './cast'
import type {Style} from './cast'
import type {Materials} from './materials'
import type {Contacts} from './cars'

const dealerStyle:Style={skin:0x6e4630,hair:0x141210,shirt:0x2c2f36,trim:0x8a929c,bottom:0x23262c,headphones:false,hat:true,hairdo:'fade'}
const buyerStyle:Style={skin:0xce946b,hair:0x442f20,shirt:0x5c4a2c,trim:0xd8c28a,bottom:0x31363e,hat:true,hairdo:'bob'}
const fireStyle:Style={skin:0xa57254,hair:0x1c1712,shirt:0xc23b2a,trim:0xf7bd32,bottom:0x8a2c20,hat:true,hairdo:'fade'}
const policeStyle:Style={skin:0x91533b,hair:0x141210,shirt:0x28445c,trim:0xd3ae62,bottom:0x18232f,hat:true,hairdo:'fade'}
const medicStyle:Style={skin:0xf3b48b,hair:0x6b3926,shirt:0xe8e2d4,trim:0xc23b2a,bottom:0x314763,hat:false,hairdo:'bob'}
const pizzaStyle:Style={skin:0x734833,hair:0x191714,shirt:0x14406e,trim:0xd8423a,bottom:0x23262c,hat:true,hairdo:'fade',apron:true}
const loaderStyle:Style={skin:0x5b3729,hair:0x141210,shirt:0x3a6ea8,trim:0xf7bd32,bottom:0x31363e,hat:true,hairdo:'fade'}

/** People who only exist for the economy loops: black-market dealer and
 * buyer at their meet spots, the 911 crew (fire/police/medic), the Domino's
 * counter worker, and the Amazon crew at the truck. Visibility and
 * positions are driven from sim/economy.ts state each frame. */
export class EconomyNPCs {
  readonly root=new T.Group()
  private dealer:Character
  private buyer:Character
  private crewA:Character
  private crewB:Character
  private worker:Character
  private loaderA:Character
  private loaderB:Character
  constructor(m:Materials){
    this.mats=m
    this.dealer=new Character(m,dealerStyle)
    this.buyer=new Character(m,buyerStyle)
    this.crewA=new Character(m,fireStyle)
    this.crewB=new Character(m,policeStyle)
    this.worker=new Character(m,pizzaStyle)
    this.loaderA=new Character(m,loaderStyle)
    this.loaderB=new Character(m,loaderStyle)
    this.root.add(this.dealer.root,this.buyer.root,this.crewA.root,this.crewB.root,
      this.worker.root,this.loaderA.root,this.loaderB.root)
  }
  private mats:Materials
  private crewKind=''
  private rebuildCrew(kind:string){
    if(kind===this.crewKind)return
    this.crewKind=kind
    const styles={
      fire:[fireStyle,fireStyle],police:[policeStyle,policeStyle],medic:[medicStyle,medicStyle],
    } as const
    const pair=styles[kind as keyof typeof styles]??styles.fire
    for(const old of [this.crewA,this.crewB]){old.root.removeFromParent();disposeGeometry(old.root)}
    this.crewA=new Character(this.mats,pair[0])
    this.crewB=new Character(this.mats,pair[1])
    this.root.add(this.crewA.root,this.crewB.root)
  }
  private place(c:Character,g:Game,contacts:Contacts,x:number,z:number,h:number,talk:boolean,gesture=0){
    c.root.visible=true
    c.update(g,{x,z},h,talk,gesture,contacts,g.city.ground({x,z}))
  }
  update(g:Game,contacts:Contacts){
    const e=g.econ
    // pizza counter worker, always at the door
    this.place(this.worker,g,contacts,dominos.x+1.5,dominos.z+1.5,2.4,g.jobs.pizza.carrying,.4)
    // warehouse crew by the truck
    this.place(this.loaderA,g,contacts,amazonLoadPoint.x-2.4,amazonLoadPoint.z-1,1.2,false)
    this.place(this.loaderB,g,contacts,amazonLoadPoint.x+2.2,amazonLoadPoint.z-1.4,-.6,false)
    // black market meet-ups
    if(e.dealer.active){
      this.dealer.root.visible=true
      this.dealer.update(g,{x:e.dealer.x,z:e.dealer.z},Math.atan2(g.hero.x-e.dealer.x,e.dealer.z-g.hero.z),true,.3,contacts,g.city.ground(e.dealer))
    }else this.dealer.root.visible=false
    if(e.buyer.active&&!e.buyer.resolved){
      this.buyer.root.visible=true
      this.buyer.update(g,{x:e.buyer.x,z:e.buyer.z},Math.atan2(g.hero.x-e.buyer.x,e.buyer.z-g.hero.z),true,.2,contacts,g.city.ground(e.buyer))
    }else this.buyer.root.visible=false
    // 911 crew
    const on=e.crew.active
    this.crewA.root.visible=on
    this.crewB.root.visible=on
    if(on){
      this.rebuildCrew(e.crew.kind)
      const px=e.crew.x,pz=e.crew.z
      const face=Math.atan2(g.hero.x-px,pz-g.hero.z)
      this.crewA.update(g,{x:px,z:pz},face,true,.5,contacts,g.city.ground({x:px,z:pz}))
      this.crewB.update(g,{x:px+1.6,z:pz+1.2},face,true,.35,contacts,g.city.ground({x:px+1.6,z:pz+1.2}))
      if(e.crew.spray){
        const car=g.ride??g.home
        if(car&&Math.random()<.6)g.impacts.events.push({
          x:car.x,y:car.y+1,z:car.z,ground:car.y,
          vx:(Math.random()-.5)*3,vz:(Math.random()-.5)*3,at:g.time,strength:.8,color:0x9fc4e8,side:0,front:0,carId:-1,glass:false})
      }
    }
  }
}
