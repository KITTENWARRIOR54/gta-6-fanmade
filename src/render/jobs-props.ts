import * as T from 'three'
import type {Game} from '../sim/game'
import {amazonSite} from '../sim/jobs/economy-jobs'
import {Batch,canvasTexture} from './mesh'
import type {Materials} from './materials'

/** Working props for the economy jobs: the Amazon box truck with its load
 * of loader boxes, and the Domino's roof sign for pizza rounds. */
export class JobsProps {
  readonly root=new T.Group()
  private boxes:T.InstancedMesh
  private sign:T.Mesh
  private matrix=new T.Matrix4()
  private quat=new T.Quaternion()
  private pos=new T.Vector3()
  private scl=new T.Vector3()
  constructor(g:Game,m:Materials){
    const truck=amazonSite().truck
    const gy=g.city.ground({x:truck.x,z:truck.z})
    const b=new Batch(m.solid)
    // box truck at the facility: cab east, cargo box west of it, local +x east
    const cx=truck.x,cz=truck.z
    b.box(cx+2.6,gy+.75,cz,1.9,1.5,2.05,0xf2f2f0,0xd8d8d4)
    b.box(cx+3.3,gy+1.02,cz,0.12,0.62,1.8,0x2a3a48)
    b.box(cx+3.62,gy+.42,cz,.1,.3,1.9,0x2c3038)
    // cargo bay: floor, roof, cab-side front and low flanks — open at the
    // rear so the loaders' boxes are visible stacking up inside
    b.box(cx-1.6,gy+.32,cz,6.2,.5,2.34,0x2c3038)
    b.box(cx-1.6,gy+.62,cz,6.2,.12,2.3,0x8a8478)
    b.box(cx-1.6,gy+2.62,cz,6.2,.12,2.3,0xf7f7f5)
    b.box(cx+1.45,gy+1.62,cz,.1,2.1,2.3,0xf7f7f5)
    for(const s of [-1,1]){
      b.box(cx-1.6,gy+1.1,cz+s*1.11,6.2,1.05,.08,0xf7f7f5)
      b.box(cx-1.6,gy+2.12,cz+s*1.11,6.2,1.0,.08,0xf7f7f5)
    }
    // rear header + corner posts frame the open loading bay
    b.box(cx-4.7,gy+2.55,cz,.1,.24,2.3,0xe6e6e2)
    for(const s of [-1,1])b.box(cx-4.7,gy+1.6,cz+s*1.1,.12,2.0,.12,0xd8d8d4)
    for(const [wx,wz] of [[3.1,-.95],[3.1,.95],[-3.4,-.95],[-3.4,.95]] as const)
      b.tube([cx+wx,gy+.38,cz+wz],[cx+wx,gy+.42,cz+wz],.38,0x17181c,14)
    b.finish(this.root,{name:'Amazon truck'})
    // branding on both cargo flanks + the cab doors
    const logo=canvasTexture(1024,320,(c,w,h)=>{
      c.fillStyle='#f7f7f5';c.fillRect(0,0,w,h)
      c.fillStyle='#16181c';c.font='900 150px Arial';c.textAlign='center'
      c.fillText('amazon',w/2,150)
      c.strokeStyle='#f07d1a';c.lineWidth=16;c.beginPath()
      c.arc(w/2,185,210,0.25*Math.PI,0.75*Math.PI)
      c.stroke()
      c.fillStyle='#f07d1a';c.beginPath()
      c.moveTo(w/2+190,215);c.lineTo(w/2+245,185);c.lineTo(w/2+235,245);c.closePath();c.fill()
    })
    for(const s of [-1,1]){
      const p=new T.Mesh(new T.PlaneGeometry(5.4,1.5),new T.MeshBasicMaterial({map:logo,toneMapped:false}))
      p.position.set(cx-1.6,gy+1.42,cz+s*1.16)
      p.rotation.y=s>0?0:Math.PI
      this.root.add(p)
    }
    // the load itself: 15 boxes stacked in the open rear bay
    this.boxes=new T.InstancedMesh(new T.BoxGeometry(.62,.44,.5),
      new T.MeshStandardMaterial({color:0xb98d5f,roughness:.85}),15)
    this.boxes.castShadow=this.boxes.receiveShadow=true
    this.boxes.frustumCulled=false
    this.root.add(this.boxes)
    // Domino's roof sign: blue/red domino tile on a base, both faces branded
    const dominoTex=canvasTexture(512,256,(c,w,h)=>{
      c.fillStyle='#14406e';c.fillRect(0,0,w,h/2)
      c.fillStyle='#d8423a';c.fillRect(0,h/2,w,h/2)
      c.fillStyle='#ffffff'
      for(const [x,y] of [[170,48],[256,80],[342,48],[212,168],[300,200]] as const){
        c.beginPath();c.arc(x,y,17,0,Math.PI*2);c.fill()
      }
      c.font='900 44px Arial';c.textAlign='center'
      c.fillText("DOMINO'S",w/2,140)
    })
    const signMat=new T.MeshBasicMaterial({map:dominoTex,toneMapped:false})
    this.sign=new T.Mesh(new T.BoxGeometry(1,.5,.34),
      [signMat,signMat,signMat,signMat,signMat,signMat])
    this.sign.castShadow=true
    this.sign.visible=false
    this.root.add(this.sign)
  }
  update(g:Game){
    const job=g.jobs.amazon
    this.boxes.count=job.loaded
    const truck=amazonSite().truck
    for(let i=0;i<job.loaded;i++){
      const col=i%5,row=Math.floor(i/5)%3,layer=Math.floor(i/15)
      this.quat.setFromAxisAngle(new T.Vector3(0,1,0),-truck.h)
      this.pos.set(
        truck.x-4.1+col*1.05,
        g.city.ground({x:truck.x,z:truck.z})+.92+layer*.46,
        truck.z-0.75+row*.75)
      this.scl.set(1,1,1)
      this.matrix.compose(this.pos,this.quat,this.scl)
      this.boxes.setMatrixAt(i,this.matrix)
    }
    if(job.loaded)this.boxes.instanceMatrix.needsUpdate=true
    const pizza=g.jobs.pizza
    this.sign.visible=Boolean(pizza.active&&pizza.carrying&&g.ride)
    if(this.sign.visible&&g.ride){
      const r=g.ride
      this.sign.position.set(r.x,r.y+r.model.height+.42,r.z)
      this.sign.rotation.set(0,-r.h,0)
    }
  }
}
