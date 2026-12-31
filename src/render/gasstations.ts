import * as T from 'three'
import type {Game} from '../sim/game'
import {GAS_POINTS} from '../world/gasstations'
import {GUN_SHOPS} from '../sim/economy'
import {dominos} from '../sim/jobs/economy-jobs'
import {Batch,canvasTexture} from './mesh'
import type {Materials} from './materials'

/** Static street furniture for the economy POIs: gas-station canopies and
 * pumps, gun-shop frontage signs, and the Domino's storefront sign, all
 * built in world space (one batched draw). Sim solids live in
 * world/gasstations.ts; prompts live in sim/economy.ts. */
function signPlane(text:string,sub:string,w:number,h:number,bg='#20242c',fg='#ffb35c'){
  const tex=canvasTexture(640,Math.round(640*h/w),(c,cw,ch)=>{
    c.fillStyle=bg;c.fillRect(0,0,cw,ch)
    c.fillStyle=fg;c.font=`900 ${Math.round(ch*.42)}px Arial`;c.textAlign='center'
    c.fillText(text,cw/2,ch*.52)
    c.fillStyle='#dfe8f0';c.font=`700 ${Math.round(ch*.24)}px Arial`
    c.fillText(sub,cw/2,ch*.82)
  })
  return new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tex,toneMapped:false,side:T.DoubleSide}))
}

export class GasStations {
  readonly root=new T.Group()
  constructor(g:Game,m:Materials){
    const b=new Batch(m.solid)
    for(const s of GAS_POINTS){
      const gy=g.city.ground({x:s.x,z:s.z})
      // canopy slab + posts + fascia stripe
      b.box(s.x,gy+4.55,s.z,10.5,.3,7.4,0xd8d3c4)
      b.box(s.x,gy+4.28,s.z,10.5,.18,7.4,0xc23b2a)
      for(const [dx,dz] of [[-4.4,-2.9],[4.4,-2.9],[-4.4,2.9],[4.4,2.9]] as const)
        b.tube([s.x+dx,gy,s.z+dz],[s.x+dx,gy+4.4,s.z+dz],.09,0x8a929c,10)
      // pump island + two rounded pump bodies with hose loops
      b.box(s.x,gy+.1,s.z,5,.2,1.3,0xb9b3a6)
      for(const dx of [-1.2,1.2]){
        b.loft([[gy+.18,.24,.3,s.x+dx,s.z],[gy+.75,.26,.32,s.x+dx,s.z],[gy+1.3,.22,.28,s.x+dx,s.z]],0xc23b2a,12,.6)
        b.box(s.x+dx,gy+1.02,s.z+.3,.34,.3,.03,0xe8f2f8)
        b.tube([s.x+dx+.28,gy+.95,s.z],[s.x+dx+.42,gy+.5,s.z+.12],.025,0x1c1e22,8)
        b.tube([s.x+dx+.42,gy+.5,s.z+.12],[s.x+dx+.28,gy+.18,s.z],.025,0x1c1e22,8)
      }
      // ice box at the forecourt edge
      b.box(s.x-4.6,gy+.55,s.z+2.2,1.1,1.1,.7,0xe8f2f8,0xcfe0ea)
      // tall price totem
      b.tube([s.x+4.2,gy,s.z-3],[s.x+4.2,gy+5.6,s.z-3],.07,0x8a929c,8)
      b.box(s.x+4.2,gy+5.2,s.z-3,1.5,1.1,.18,0x20242c)
      const sign=signPlane(s.name.toUpperCase(),'FUEL · MART · SLUSHY',7.5,1.15)
      sign.position.set(s.x,gy+4.95,s.z+3.72)
      this.root.add(sign)
      const totem=signPlane('$4.20','PER GALLON',1.45,1.05,'#17242e','#8fd8ff')
      totem.position.set(s.x+4.2,gy+5.2,s.z-2.88)
      this.root.add(totem)
    }
    b.finish(this.root,{name:'Gas stations'})
    // gun shop frontage signs
    for(const s of GUN_SHOPS){
      const gy=g.city.ground({x:s.x,z:s.z})
      const pole=new Batch(m.detail)
      pole.tube([s.x,gy,s.z],[s.x,gy+3.4,s.z],.07,0x2c3038,8)
      pole.finish(this.root,{name:'Gun shop pole'})
      const sign=signPlane('ARMS & AMMO','GUNS · LICENSED DEALER',3.4,1.05,'#1e2420','#ffd76b')
      sign.position.set(s.x,gy+3.1,s.z)
      sign.rotation.y=.5
      this.root.add(sign)
    }
    // Domino's storefront sign on Canyon Avenue
    {
      const gy=g.city.ground({x:dominos.x,z:dominos.z})
      const sign=signPlane("DOMINO'S",'PIZZA · OPEN LATE',4.6,1.25,'#14406e','#ffffff')
      sign.position.set(dominos.x,gy+3.4,dominos.z)
      sign.rotation.y=.92
      this.root.add(sign)
      const pole=new Batch(m.detail)
      pole.tube([dominos.x,gy,dominos.z],[dominos.x,gy+3.4,dominos.z],.06,0x2c3038,8)
      pole.finish(this.root,{name:'Domino sign pole'})
    }
  }
}
