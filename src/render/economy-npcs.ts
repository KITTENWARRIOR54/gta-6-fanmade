import * as T from 'three'
import type {Game} from '../sim/game'
import {amazonSite} from '../sim/jobs/economy-jobs'
import {DOMINOS,HOMES,homePlans} from '../world/pois'
import {clamp,smooth} from '../core/math'
import {Batch,canvasTexture,disposeGeometry} from './mesh'
import {Character} from './cast'
import type {Style} from './cast'
import type {Materials} from './materials'
import type {Contacts} from './cars'
import {Plumes} from './plumes'

const fract=(n:number)=>n-Math.floor(n)
const hash=(n:number)=>fract(Math.sin(n*127.1+311.7)*43758.5453)

const dealerStyle:Style={skin:0x6e4630,hair:0x141210,shirt:0x2c2f36,trim:0x8a929c,bottom:0x23262c,headphones:false,hat:true,hairdo:'fade'}
const buyerStyle:Style={skin:0xce946b,hair:0x442f20,shirt:0x5c4a2c,trim:0xd8c28a,bottom:0x31363e,hat:true,hairdo:'bob'}
const fireStyle:Style={skin:0xa57254,hair:0x1c1712,shirt:0xc23b2a,trim:0xf7bd32,bottom:0x8a2c20,hat:true,hairdo:'fade'}
const policeStyle:Style={skin:0x91533b,hair:0x141210,shirt:0x28445c,trim:0xd3ae62,bottom:0x18232f,hat:true,hairdo:'fade'}
const medicStyle:Style={skin:0xf3b48b,hair:0x6b3926,shirt:0xe8e2d4,trim:0xc23b2a,bottom:0x314763,hat:false,hairdo:'bob'}
const pizzaStyle:Style={skin:0x734833,hair:0x191714,shirt:0x14406e,trim:0xd8423a,bottom:0x23262c,hat:true,hairdo:'fade',apron:true}
const loaderStyle:Style={skin:0x5b3729,hair:0x141210,shirt:0x3a6ea8,trim:0xf7bd32,bottom:0x31363e,hat:true,hairdo:'fade'}
const gangStyle:Style={skin:0xc58c63,hair:0x18120f,shirt:0x1d1f28,trim:0xd4af37,bottom:0x16171d,hat:false,glasses:true,hairdo:'fade'}
/** Six looks cycled across the dealer-corner pool. */
const dealerPoolStyles:Style[]=[
  dealerStyle,
  {...dealerStyle,skin:0x8a5a3a,shirt:0x3b2f4a,trim:0xd7a75a,hat:false,hair:0x201714},
  {...dealerStyle,skin:0x4f3222,shirt:0x244238,trim:0x9fd6c0,hair:0x0e0d0c,hairdo:'bob',hat:false,earrings:true},
  {...dealerStyle,skin:0xc08a62,shirt:0x512c2c,trim:0xe3c17a,hat:true,hairdo:'puff'},
  {...dealerStyle,skin:0x7a4a30,shirt:0x2c3e58,trim:0x8fd8ff,hair:0x1b1512,hat:false,glasses:true},
  {...dealerStyle,skin:0xd19a71,shirt:0x4b4226,trim:0xf2d58f,hair:0x3a2a1e,hairdo:'bob',hat:true},
]
const DEALER_POOL=6
const DEALER_SIGHT=58

/** People and props that only exist for the economy loops: black-market dealer
 * and buyer, the 911 crew, Domino's counter worker, the Amazon crew, a pool of
 * dealer-corner plugs standing at the nearest of the 60 corners, the gang
 * contact for an accepted brick order, the carried 454g pound in the hero's
 * arms and a kitchen counter (stove + laptop) outside every home. */
export class EconomyNPCs {
  readonly root=new T.Group()
  private dealer:Character
  private buyer:Character
  private crewA:Character
  private crewB:Character
  private worker:Character
  private loaderA:Character
  private loaderB:Character
  private dealerPool:Character[]=[]
  private gang:Character
  private carryGroup:T.Group
  private joint=new T.Group()
  private jointEmber!:T.Mesh
  private emberMat!:T.MeshBasicMaterial
  private emberGlow!:T.Mesh
  private glowMat!:T.MeshBasicMaterial
  private smokePlumes=new Plumes(420)
  private mats:Materials
  private crewKind=''
  private nearestDealers:{d:{x:number,z:number},dist:number}[]=[]
  constructor(g:Game,m:Materials){
    this.mats=m
    this.dealer=new Character(m,dealerStyle)
    this.buyer=new Character(m,buyerStyle)
    this.crewA=new Character(m,fireStyle)
    this.crewB=new Character(m,policeStyle)
    this.worker=new Character(m,pizzaStyle)
    this.loaderA=new Character(m,loaderStyle)
    this.loaderB=new Character(m,loaderStyle)
    this.gang=new Character(m,gangStyle)
    this.root.add(this.dealer.root,this.buyer.root,this.crewA.root,this.crewB.root,
      this.worker.root,this.loaderA.root,this.loaderB.root,this.gang.root)
    for(let i=0;i<DEALER_POOL;i++){
      const c=new Character(m,dealerPoolStyles[i%dealerPoolStyles.length])
      c.root.visible=false
      this.dealerPool.push(c)
      this.root.add(c.root)
    }
    // Wrapped 454g pound carried in the hero's arms while econ.carry is set.
    this.carryGroup=new T.Group()
    this.carryGroup.visible=false
    const bale=new Batch(m.solid)
    bale.box(0,0,0,.36,.2,.25,0x3f7d3a)
    bale.box(0,.06,0,.38,.055,.27,0x2f622d)
    bale.box(0,-.06,0,.38,.055,.27,0x2f622d)
    bale.box(0,0,.128,.16,.11,.012,0xe8dcc0)
    bale.box(0,0,-.128,.16,.11,.012,0xe8dcc0)
    bale.finish(this.carryGroup,{name:'Carried pound'})
    this.root.add(this.carryGroup)
    // Held joint: a rolled paper cone with a tan crutch, longer lit end and a
    // glowing ember. The origin sits at the grip so the sim poses it in the
    // hero's hand; the smoke session drives placement, burn-down and smoke.
    {
      const jb=new Batch(m.solid)
      jb.tube([0,0,-.072],[0,0,.014],.015,0xc9a56e,8,.0155)
      jb.tube([0,0,.014],[0,0,.132],.0155,0xefe5cf,8,.0118)
      jb.tube([0,0,.132],[0,0,.152],.0118,0xd8c8a6,8,.009)
      jb.finish(this.joint,{name:'Joint paper',cast:false})
      this.emberMat=new T.MeshBasicMaterial({color:0xff7a2a,toneMapped:false})
      this.jointEmber=new T.Mesh(new T.SphereGeometry(.018,10,8),this.emberMat)
      this.jointEmber.position.set(0,0,.155)
      this.joint.add(this.jointEmber)
      // Additive halo so the cherry reads as glowing from across the street.
      this.glowMat=new T.MeshBasicMaterial({color:0xff6420,transparent:true,opacity:.4,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false})
      this.emberGlow=new T.Mesh(new T.SphereGeometry(.034,10,8),this.glowMat)
      this.emberGlow.position.set(0,0,.155)
      this.joint.add(this.emberGlow)
      this.joint.visible=false
      this.root.add(this.joint)
    }
    this.smokePlumes.mesh.name='Joint smoke'
    this.smokePlumes.mesh.renderOrder=6
    this.root.add(this.smokePlumes.mesh)
    this.buildKitchens(g,m)
  }
  /** One kitchen counter (stove, pot, laptop, glowing orders screen and sign)
   * on the covered porch of every reserved home parcel. */
  private buildKitchens(g:Game,m:Materials){
    const screenTex=laptopScreenTexture(),signTex=kitchenSignTexture()
    const screenMat=new T.MeshBasicMaterial({map:screenTex,toneMapped:false})
    const signMat=new T.MeshBasicMaterial({map:signTex,toneMapped:false,side:T.DoubleSide,transparent:true})
    for(const home of HOMES){
      const plan=homePlans.get(home.id)
      if(!plan)continue
      const px=plan.kitchenX,pz=plan.kitchenZ,gy=plan.y+.055
      const grp=new T.Group()
      const b=new Batch(m.solid)
      // cabinet, counter top and drawers on the counter half
      b.box(0,.45,0,2.0,.9,.6,0x6b5847)
      b.box(0,.93,0,2.08,.06,.68,0xc9c2b4,0xdcd6c9)
      b.box(.45,.62,.31,.78,.3,.03,0x7a6552)
      b.box(.45,.25,.31,.78,.34,.03,0x7a6552)
      b.box(.45,.62,.335,.2,.03,.03,0xd6c08a)
      b.box(.45,.25,.335,.2,.03,.03,0xd6c08a)
      // range: body, oven door, handle, knobs, hotplate and burners
      b.box(-.62,.48,.03,.78,.86,.62,0x2b2f36)
      b.box(-.62,.42,.345,.62,.42,.04,0x15181c)
      b.box(-.62,.62,.385,.44,.035,.035,0xc8ccd2)
      b.box(-.62,.95,.03,.8,.05,.64,0x11151a)
      for(const x of [-.86,-.62,-.38])b.tube([x,.755,.33],[x,.755,.39],.028,0xd6d9dd,8)
      for(const [x,z] of [[-.83,-.12],[-.83,.17],[-.41,-.12],[-.41,.17]] as const)
        b.sphere(x,.978,z,.09,.012,.09,0x3a3f46,10)
      // pot simmering on the front burner
      b.tube([-.41,.98,.17],[-.41,1.12,.17],.105,0x8f979f,10,.105)
      b.sphere(-.41,1.123,.17,.092,.012,.092,0x3a2a1e,12)
      // flour bag, mug and the laptop (base + upright lid)
      b.loft([[.96,.09,.16,.85,-.08],[1.07,.085,.15,.85,-.08],[1.19,.05,.1,.85,-.08]],0xe6dcc4,8,.5)
      b.tube([.06,1.0,.14],[.06,1.12,.14],.042,0xe9e4da,10,.042)
      b.box(.42,.981,.06,.52,.032,.34,0xb9c0c8)
      b.box(.42,.992,.06,.44,.02,.26,0x222831)
      b.box(.42,1.2,-.12,.5,.36,.03,0x1b1f26)
      b.finish(grp,{name:'Home kitchen'})
      const screen=new T.Mesh(new T.PlaneGeometry(.44,.3),screenMat)
      screen.position.set(.42,1.2,-.102)
      grp.add(screen)
      const sign=new T.Mesh(new T.PlaneGeometry(1.9,.44),signMat)
      sign.position.set(0,2.04,-.34)
      grp.add(sign)
      grp.position.set(px,gy,pz)
      grp.rotation.y=plan.kitchenYaw
      this.root.add(grp)
    }
  }
  /** Held joint pose + real billboard smoke: a smoldering wisp from the ember
   * at all times while lit, and a dense exhaled cloud after every puff. Fed
   * into this view's own Plumes pool before the frame is drawn. */
  private updateSmoke(g:Game){
    const e=g.econ,sm=e.smoke,plumes=this.smokePlumes
    plumes.start()
    if(!sm||g.ride||g.passenger){
      this.joint.visible=false
      plumes.finish()
      return
    }
    const hero=g.hero,h=hero.h,sh=Math.sin(h),ch=Math.cos(h)
    const bob=Math.sin(g.time*8.5)*.012*Math.min(1,hero.speed/3)
    // Basis: right=(ch,sh), forward=(sh,-ch). While resting the joint sits out
    // in the hero's right hand, clear of the torso; a puff lifts it to the lips.
    const rx=ch,rz=sh,fx=sh,fz=-ch
    const toMouth=clamp(smooth(.10,.70,sm.puffAnim),0,1)
    const idleR=.33,idleF=.27,idleY=.98+bob
    const puffR=.20,puffF=.25,puffY=1.38+bob
    const gr=idleR+(puffR-idleR)*toMouth,gf=idleF+(puffF-idleF)*toMouth
    const gx=hero.x+rx*gr+fx*gf,gy=hero.y+idleY+(puffY-idleY)*toMouth,gz=hero.z+rz*gr+fz*gf
    // Idle direction: out to the right, forward and angled up. Puff direction:
    // from the raised hand toward the mouth, so the ember meets the lips.
    const mouthR=.06,mouthF=.20,mouthY=hero.y+1.52
    const mX=hero.x+rx*mouthR+fx*mouthF,mY=mouthY,mZ=hero.z+rz*mouthR+fz*mouthF
    let dx=rx*.78+fx*.54,dy=.30,dz=rz*.78+fz*.54
    const px=mX-gx,py=mY-gy,pz=mZ-gz
    const pl=Math.hypot(px,py,pz)||1
    dx=dx*(1-toMouth)+(px/pl)*toMouth;dy=dy*(1-toMouth)+(py/pl)*toMouth;dz=dz*(1-toMouth)+(pz/pl)*toMouth
    const dl=Math.hypot(dx,dy,dz)||1;dx/=dl;dy/=dl;dz/=dl
    const shrink=1-.26*clamp(sm.puffs/Math.max(1,sm.totalPuffs),0,1)
    this.joint.visible=true
    this.joint.position.set(gx,gy,gz)
    this.joint.scale.set(1,1,shrink)
    this.joint.lookAt(gx+dx,gy+dy,gz+dz)
    const tipX=gx+dx*.155*shrink,tipY=gy+dy*.155*shrink,tipZ=gz+dz*.155*shrink
    const emberPulse=.72+.28*Math.sin(g.time*21)+(g.time-sm.lastPuffAt<.5?.35:0)
    this.emberMat.color.setRGB(1,.40+.32*clamp(emberPulse,0,1),.06+.14*clamp(emberPulse,0,1))
    this.jointEmber.scale.setScalar(.95+.35*clamp(emberPulse,0,1.4))
    this.glowMat.opacity=.2+.28*clamp(emberPulse,0,1.3)
    this.emberGlow.scale.setScalar(.9+.3*clamp(emberPulse,0,1.4))
    const floor=hero.y-1.2

    // ---- smoldering wisp rising from the ember ----
    const wisp=9
    for(let i=0;i<wisp;i++){
      const phase=fract(g.time*.42+i/wisp+hash(i+3)*.08)
      const a=i*2.17+phase*5.4+g.time*.8
      const rad=.012+.09*phase
      const wx=tipX+rx*Math.cos(a)*rad+fx*(Math.sin(a)*rad+.02+phase*.28)
      const wz=tipZ+rz*Math.cos(a)*rad+fz*(Math.sin(a)*rad+.02+phase*.28)
      const wy=tipY+.02+phase*.95
      const w=.045+.30*phase
      const opacity=.34*(1-smooth(.30,1,phase))*smooth(0,.08,phase)
      const tone=.72+.09*hash(i+11)
      plumes.add(wx,wy,wz,w,a*.45,tone,tone*1.02,tone*1.07,opacity,floor)
    }

    // ---- exhaled smoke cloud after each puff ----
    // Staggered wisps leave the lips on their own headings (some hang by the
    // face, some shoot ahead) so the cloud rolls forward as a soft plume
    // instead of pooling into one bright ball in front of the mouth.
    const age=g.time-sm.lastPuffAt
    if(age>=0&&age<2.8){
      const count=52
      for(let i=0;i<count;i++){
        const seed=i*13+sm.puffSeq*131
        const delay=hash(seed+1)*.42
        const t=age-delay
        if(t<0||t>2.35)continue
        const reach=.55+hash(seed+2)*1.35
        const drift=(1-Math.exp(-1.45*t))/1.45
        const lat=(hash(seed+3)-.5)*.95*t+.05*Math.sin(t*2.1+hash(seed+12)*6.283)*t
        const rise=(hash(seed+4)-.12)*.46
        const startF=.13+hash(seed+5)*.12
        const along=startF+reach*drift
        const px=mX+fx*along+rx*lat
        const pz=mZ+fz*along+rz*lat
        const py=mouthY+.01+rise*t+.06*t*t+(hash(seed+6)-.5)*.12
        const w=.13+.34*t+.22*hash(seed+8)
        const angle=hash(seed+9)*6.283+t*.45*(hash(seed+10)-.5)
        const fade=smooth(0,.14,t)*(1-smooth(1.15,2.35,t))
        const opacity=.30*fade*(.7+hash(seed+7)*.3)
        const tone=.58+.16*hash(seed+11)
        plumes.add(px,py,pz,w,angle,tone,tone*1.02,tone*1.05,opacity,floor)
      }
    }
    plumes.finish()
  }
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
    // pizza counter worker, standing outside the real Domino's storefront
    const pw=DOMINOS.worker
    this.place(this.worker,g,contacts,pw.x,pw.z,pw.h,g.jobs.pizza.carrying,.4)
    // warehouse crew at the open rear of the truck
    const load=amazonSite().load
    this.place(this.loaderA,g,contacts,load.x+.6,load.z+1.7,1.2,false)
    this.place(this.loaderB,g,contacts,load.x+.2,load.z-1.8,-.9,false)
    // black market meet-ups
    if(e.dealer.active){
      this.place(this.dealer,g,contacts,e.dealer.x,e.dealer.z,Math.atan2(g.hero.x-e.dealer.x,e.dealer.z-g.hero.z),true,.3)
    }else this.dealer.root.visible=false
    if(e.buyer.active&&!e.buyer.resolved){
      this.place(this.buyer,g,contacts,e.buyer.x,e.buyer.z,Math.atan2(g.hero.x-e.buyer.x,e.buyer.z-g.hero.z),true,.2)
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
    // Dealer corners: only the nearest few corners get a body this frame.
    this.nearestDealers.length=0
    for(const d of e.market.dealers){
      const dd=Math.hypot(d.x-g.hero.x,d.z-g.hero.z)
      if(dd<DEALER_SIGHT)this.nearestDealers.push({d,dist:dd})
    }
    this.nearestDealers.sort((a,b)=>a.dist-b.dist)
    for(let i=0;i<this.dealerPool.length;i++){
      const c=this.dealerPool[i],slot=this.nearestDealers[i]
      if(!slot){c.root.visible=false;continue}
      const d=slot.d
      const face=slot.dist<7.5
        ?Math.atan2(g.hero.x-d.x,d.z-g.hero.z)
        :-Math.PI/4+((i%3)-1)*.35
      c.root.visible=true
      c.update(g,{x:d.x,z:d.z},face,slot.dist<7.5,.22+(i%3)*.08,contacts,g.city.ground({x:d.x,z:d.z}))
    }
    // Gang contact waiting at the agreed hand-off spot with an accepted order.
    const go=e.acceptedGangOrder
    if(go){
      const dist=Math.hypot(go.x-g.hero.x,go.z-g.hero.z)
      if(dist<280){
        // Some gang spots share a corner with a dealer. Stand the contact a
        // step off the exact corner so the two characters do not overlap.
        const gx=go.x+.95,gz=go.z+.55
        this.gang.root.visible=true
        this.gang.update(g,{x:gx,z:gz},Math.atan2(g.hero.x-gx,gz-g.hero.z),dist<16,.35,contacts,g.city.ground({x:gx,z:gz}))
      }else this.gang.root.visible=false
    }else this.gang.root.visible=false
    // Carried 454g pound rides at the hero's hip while on foot.
    const carry=e.carry
    if(carry&&!g.ride){
      const h=g.hero.h,sh=Math.sin(h),ch=Math.cos(h)
      const bob=Math.sin(g.time*11)*.025*Math.min(1,g.hero.speed/3)
      this.carryGroup.visible=true
      this.carryGroup.position.set(g.hero.x+sh*.3+ch*.26,g.hero.y+1.02+bob,g.hero.z-ch*.3+sh*.26)
      this.carryGroup.rotation.y=-h
    }else this.carryGroup.visible=false
    this.updateSmoke(g)
  }
}

function laptopScreenTexture(){
  return canvasTexture(256,160,(c,w,h)=>{
    c.fillStyle='#07131d';c.fillRect(0,0,w,h)
    c.fillStyle='#0d2233';c.fillRect(0,0,w,28)
    c.fillStyle='#8fd8ff';c.font='800 15px Arial';c.textAlign='left';c.fillText('GANG ORDERS',10,20)
    c.fillStyle='#5fe0b0';c.beginPath();c.arc(w-16,14,5,0,Math.PI*2);c.fill()
    c.fillStyle='#d7e7f2';c.font='700 14px Arial';c.fillText('3 bricks · $4,000/ea',10,56)
    c.fillStyle='#9fb4c0';c.font='600 12px Arial';c.fillText('Lume boardwalk · meet in person',10,78)
    c.fillStyle='#d7e7f2';c.font='700 14px Arial';c.fillText('7 bricks · $4,100/ea',10,106)
    c.fillStyle='#9fb4c0';c.font='600 12px Arial';c.fillText('Palmera plaza · meet in person',10,128)
    c.fillStyle='#ffd76b';c.fillRect(10,142,236,4)
  })
}
function kitchenSignTexture(){
  return canvasTexture(512,128,(c,w,h)=>{
    c.clearRect(0,0,w,h)
    c.fillStyle='rgba(10,16,22,.92)';c.fillRect(4,4,w-8,h-8)
    c.strokeStyle='#ffb35c';c.lineWidth=3;c.strokeRect(4,4,w-8,h-8)
    c.fillStyle='#ffd9a8';c.font='800 34px Arial';c.textAlign='center';c.fillText('HOME KITCHEN',w/2,54)
    c.fillStyle='#8fd8ff';c.font='700 19px Arial';c.fillText('STOVE · LAPTOP ORDERS · SAFE',w/2,92)
  })
}
