import * as T from 'three'
import {dist,PI} from '../core/math'
import type {Game} from '../sim/game'
import {dealership} from '../world/dealership'
import {Batch,canvasTexture} from './mesh'
import type {Materials} from './materials'
import type {Contacts} from './cars'
import {Character} from './cast'

/** Vantage Auto Showroom across from Motor Works: glass-fronted floor with
 * display cars (sim parked vehicles), a sales desk, and the salesman — who
 * greets you out loud the first time you walk in. Purchases run through the
 * same fleet flow as the Motor Works Cars tab. */
export class Dealership {
  readonly root=new T.Group()
  private rep:Character
  private nextVoice=0
  constructor(g:Game,m:Materials){
    const gy=g.city.ground({x:dealership.zone.x,z:dealership.zone.z})
    const {zone}=dealership
    const x0=zone.x-zone.w/2,x1=zone.x+zone.w/2,z0=zone.z-zone.d/2,z1=zone.z+zone.d/2
    const b=new Batch(m.solid)
    // floor + back/side walls + roof slab with fascia
    b.box(zone.x,gy+.03,zone.z,zone.w,0.12,zone.d,0x9aa0a4)
    b.box(x0+.15,gy+2.6,zone.z,.3,5.2,zone.d,0xd8cfc0)
    b.box(zone.x,gy+2.6,z0+.15,zone.w,5.2,.3,0xd8cfc0)
    b.box(zone.x,gy+2.6,z1-.15,zone.w,5.2,.3,0xd8cfc0)
    b.box(zone.x,gy+5.35,zone.z,zone.w+1,.3,zone.d+1,0x44484e)
    b.box(x1-.2,gy+4.9,zone.z,.5,.7,zone.d,0x2c3038)
    for(let i=0;i<6;i++)b.box(zone.x-12+i*4.8,gy+4.9,zone.z,.18,.7,.18,0x2c3038)
    // desk + chair + planters inside
    b.box(172,gy+.55,99,1.1,1.1,3.4,0x5a4230,0x6e5138)
    b.box(173.1,gy+.45,99,.5,.9,.55,0x22262c)
    b.box(154,gy+.4,88,3,0.8,1.2,0xbc7854)
    b.box(154,gy+.4,110,3,0.8,1.2,0xbc7854)
    b.finish(this.root,{name:'Vantage Auto Showroom'})
    // glass front with the door gap aligned to the sim solids
    const glass=new Batch(m.glass)
    glass.box(x1,gy+2.45,(z0+97.5)/2,.06,4.9,97.5-z0,0xbfd9e2)
    glass.box(x1,gy+2.45,(100.5+z1)/2,.06,4.9,z1-100.5,0xbfd9e2)
    glass.finish(this.root,{cast:false,name:'Showroom glass'})
    // fascia sign
    const signTex=canvasTexture(1024,170,(c,w,h)=>{
      c.fillStyle='#20242c';c.fillRect(0,0,w,h)
      c.fillStyle='#ffb35c';c.font='900 64px Arial';c.textAlign='center'
      c.fillText('VANTAGE AUTO SHOWROOM',w/2,78)
      c.fillStyle='#8fd8ff';c.font='700 34px Arial'
      c.fillText('NEW MODELS ARRIVING SOON',w/2,132)
    })
    const sign=new T.Mesh(new T.PlaneGeometry(17,2.8),
      new T.MeshBasicMaterial({map:signTex,toneMapped:false}))
    sign.position.set(x1+.45,gy+4.55,zone.z)
    sign.rotation.y=Math.PI/2
    this.root.add(sign)
    // the salesman, seated at the desk facing the door
    this.rep=new Character(m,{skin:0x8a5a3c,hair:0x1c1712,shirt:0x22304a,trim:0xd8dee8,bottom:0x2c3038,headphones:false,hat:false,glasses:true,hairdo:'fade'})
    this.root.add(this.rep.root)
  }
  update(g:Game,contacts:Contacts){
    const d=dealership.desk
    this.rep.update(g,{x:d.x+1.15,z:d.z},d.h,true,0,contacts,g.city.ground(d)+.42)
    if(g.ride||g.time<this.nextVoice)return
    if(dist(g.hero,d)>7)return
    this.nextVoice=g.time+30
    g.jobs.speak('Salesman','Hi, how are you doing today?',4)
    try{
      const synth=window.speechSynthesis
      if(synth){
        const u=new SpeechSynthesisUtterance('Hi, how are you doing today?')
        const voices=synth.getVoices()
        const voice=voices.find(v=>/male|david|daniel|fred|alex/i.test(v.name))??voices.find(v=>v.lang.startsWith('en'))
        if(voice)u.voice=voice
        u.rate=.98
        synth.speak(u)
      }
    }catch{/* subtitle already carries the line */}
  }
}
