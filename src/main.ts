import './ui/style.css'
import './ui/menu.css'
import './ui/chart.css'
import './ui/flight.css'
import './ui/surf.css'
import './ui/race.css'
import './ui/garage.css'
import { browserStore, Saves } from './core/saves'
import { Sound } from './audio/sound'
import { Game } from './sim/game'
import { Controls } from './core/input'
import { WorldView } from './render/view'
import { loadAssets } from './render/materials'
import { HUD, el } from './ui/hud'
import { SeatAdjust } from './render/seat-adjust'
import { fitSeat } from './render/driver-pose'
import { Multiplayer } from './net/multiplayer'
import { Remotes } from './net/remotes'
import { captureSnapshot } from './net/protocol'
import type { CaptureExtra } from './net/protocol'
import { RemoteView } from './render/remote-view'
import { MultiplayerUI } from './ui/multiplayer'

// Size the app shell to the *visible* viewport from the first frame: mobile
// browser chrome shrinks it, and fixed layers sized to the layout viewport
// end up cropped under the toolbar ("doesn't fit"). WorldView.resize keeps
// --vh updated on every refit; this covers the splash before the 3D view exists.
const fitViewport=()=>{
  const vv=window.visualViewport
  document.documentElement.style.setProperty('--vh',Math.round(vv?.height||window.innerHeight)+'px')
}
fitViewport()
window.visualViewport?.addEventListener('resize',fitViewport)
window.addEventListener('orientationchange',()=>setTimeout(fitViewport,60))

const frame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
const game=new Game()
const canvas=el<HTMLCanvasElement>('world')
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault()
  game.say('Graphics ran out of memory','Close other tabs and reload — or set Graphics to Economy in the pause menu',10)
})
// Phones keep only the first splash photo decoded (the rest are full-screen
// bitmaps Safari would otherwise hold for the whole session).
if(matchMedia('(pointer:coarse)').matches)
  document.querySelectorAll('#splash .splash-slides img').forEach((img,i)=>{if(i)img.remove()})
// iOS Safari kills the WebGL context under memory pressure instead of throwing,
// which otherwise reads as a frozen/black crashed tab with no explanation.
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault()
  const sp=el('splash')
  sp.hidden=false;sp.classList.remove('dismiss');sp.classList.add('error');sp.style.pointerEvents='auto'
  el('status').textContent='Graphics ran out of memory'
  el('loadTip').textContent='Your phone stopped the 3D view to free memory. Tap anywhere to reload — if it keeps happening, open Graphics after loading and pick Economy.'
  sp.onclick=()=>location.reload()
})
canvas.addEventListener('webglcontextrestored',()=>{
  // A restored context has lost every GPU buffer and three.js cannot reliably
  // rebuild in place, so reload once (guarded against restore loops).
  try{
    const key='bw.ctxRestoredAt',last=Number(sessionStorage.getItem(key)||0)
    if(performance.now()-last>60000){sessionStorage.setItem(key,String(performance.now()));location.reload()}
  }catch{location.reload()}
})
const controls=new Controls(canvas,game.gallery)
const sound=new Sound()
const bar=el('loadTrack').firstElementChild as HTMLElement
const status=el('status')
const splash=el('splash')
const loadPct=el('loadPct')
const loadTrack=el('loadTrack')
const tipWrap=el('loadTipWrap')
const loadTip=el('loadTip')
const bootedAt=performance.now()
function setProgress(pct:number){
  const p=Math.max(0,Math.min(100,Math.round(pct)))
  bar.style.width=p+'%'
  loadPct.textContent=p+'%'
  loadTrack.setAttribute('aria-valuenow',String(p))
  splash.style.setProperty('--load',p+'%')
}
const touchDevice=matchMedia('(pointer:coarse)').matches
const tips=touchDevice?[
  'Follow the GPS to Lume Market, then tap Exit and Use to talk to Jules.',
  'Tap the radar for the city map — the Street guide lists every job, ride and landing pad.',
  'Stand behind a car and tap Use to lift its trunk. Tap the camera icon to change view.',
  'If the frame rate dips, switch Graphics to Economy in the Game settings.',
]:[
  'Follow the GPS to Lume Market, then press F to step out and E to talk to Jules.',
  'Press M for the city map — the Street guide lists every job, ride and landing pad.',
  'Press C to change camera. T toggles rain and N cycles the time of day.',
  'If the frame rate dips, switch Graphics to Economy in the Game settings.',
]
let tipIdx=0
const tipTimer=setInterval(()=>{
  tipWrap.classList.add('swap')
  setTimeout(()=>{
    tipIdx=(tipIdx+1)%tips.length
    loadTip.textContent=tips[tipIdx]
    tipWrap.classList.remove('swap')
  },360)
},4200)
const saves=new Saves(browserStore())
saves.open(game)
window.addEventListener('pagehide',()=>saves.leave(game))
document.addEventListener('visibilitychange',()=>{if(document.hidden)saves.leave(game)})
let introT=0
async function start(){
  const unsupported=(window as any).__bwUnsupported as string|undefined
  if(unsupported){
    clearInterval(tipTimer)
    splash.classList.add('error')
    status.textContent=unsupported
    loadTip.textContent=unsupported
    setProgress(100)
    return
  }
  controls.onActivity=()=>{game.active=true;sound.unlock();introT=1}
  const [assets]=await Promise.all([
    loadAssets(f=>{
      setProgress(6+f*65)
      status.textContent=f<.38?'Loading the coast…':f<.75?'Rolling in textures…':'Building Vespera…'
    }),
    document.fonts.load('400 86px Yellowtail').catch(()=>undefined),
    document.fonts.load('italic 900 52px "Barlow Condensed"').catch(()=>undefined),
  ])
  status.textContent='Warming up the engine…'
  await frame()
  const view=new WorldView(canvas,game,assets)
  if(import.meta.env.DEV)(window as any).bw={game,view}
  // A saved setup may not fit the car the player wakes up in.
  fitSeat(game.home.kind)
  const hud=new HUD(game,controls,view,sound,saves)
  // Online multiplayer (peer-to-peer, see src/net/session.ts). The session
  // streams this player's snapshot; remotes re-pose other players' bodies.
  const session=new Multiplayer()
  const remotes=new Remotes(game)
  const remoteView=new RemoteView(view.m,()=>view.people.michelle)
  view.scene.add(remoteView.root)
  view.people.remoteWalkers=remotes.walkers
  // Passenger seats: resolve a remote driver's car body locally, and which
  // seats other networked passengers already hold so nobody sits on a lap.
  game.remoteCar=id=>remotes.peers.get(id)?.vehicle??null
  game.remoteSeats=id=>remotes.seatsTaken(id)
  // --- networked gunfire ---------------------------------------------------
  // Local shots already emit Combat pulses (from/to/gun). Drain them here,
  // ray-test remote rigs, and address accumulated damage to the victim in
  // our next snapshot; victims apply it through the same injury() path NPC
  // hits use, so knockdown/defeat/respawn all come for free.
  const seenPulses=new Set<object>()
  const lastDmgSeq=new Map<string,number>()
  const pendingDmg=new Map<string,{amt:number,ox:number,oy:number,oz:number}>()
  let fireSeq=0,lastSentFire=0,dmgSeq=0
  let myFire={seq:0,fx:0,fy:0,fz:0,ox:0,oy:0,oz:0}
  const gunDamage=(gun:string|undefined,scatter:boolean)=>gun==='revolver'?18:gun==='shotgun'?(scatter?7:30):gun==='rifle'?11:12
  const raySphere=(fx:number,fy:number,fz:number,tx:number,ty:number,tz:number,cx:number,cy:number,cz:number,r:number)=>{
    const dx=tx-fx,dy=ty-fy,dz=tz-fz
    const a=dx*dx+dy*dy+dz*dz
    if(a<1e-9)return Infinity
    const ox=fx-cx,oy=fy-cy,oz=fz-cz
    const b=2*(ox*dx+oy*dy+oz*dz),c=ox*ox+oy*oy+oz*oz-r*r
    const disc=b*b-4*a*c
    if(disc<0)return Infinity
    return (-b-Math.sqrt(disc))/(2*a)
  }
  function drainShots(){
    const hero=game.hero
    for(const p of game.combat.pulses){
      if(seenPulses.has(p))continue
      seenPulses.add(p)
      const d2=(p.from.x-hero.x)**2+(p.from.y-hero.y)**2+(p.from.z-hero.z)**2
      if(d2>9)continue // an officer's pulse, not our gun
      if(!p.scatter)myFire={seq:++fireSeq,fx:p.to.x,fy:p.to.y,fz:p.to.z,ox:p.from.x,oy:p.from.y,oz:p.from.z}
      const amt=gunDamage(p.gun,!!p.scatter)
      for(const peer of remotes.peers.values()){
        const cur=peer.cur
        if(!cur)continue
        const c=cur.mode==='car'?{x:cur.x,y:cur.y+1.02,z:cur.z,r:.98}
          :cur.mode==='heli'?{x:cur.x,y:cur.y+1.25,z:cur.z,r:2.3}
          :cur.mode==='bike'?{x:cur.x,y:cur.y+1.05,z:cur.z,r:.85}
          :{x:cur.x,y:cur.y+1.02,z:cur.z,r:.62}
        const t=raySphere(p.from.x,p.from.y,p.from.z,p.to.x,p.to.y,p.to.z,c.x,c.y,c.z,c.r)
        if(!Number.isFinite(t))continue
        const glass=p.kind==='glass'
        if(t<0||(glass?t>1.3:t>1))continue
        const prev=pendingDmg.get(peer.id)
        pendingDmg.set(peer.id,{amt:(prev?.amt??0)+amt*(glass?.45:1),ox:p.from.x,oy:p.from.y,oz:p.from.z})
      }
    }
    if(seenPulses.size>64){seenPulses.clear();for(const p of game.combat.pulses)seenPulses.add(p)}
  }
  function netExtras():CaptureExtra{
    const ex:CaptureExtra={female:view.people.femaleActive}
    if(myFire.seq>lastSentFire){
      lastSentFire=myFire.seq
      ex.fireSeq=myFire.seq;ex.fx=myFire.fx;ex.fy=myFire.fy;ex.fz=myFire.fz;ex.ox=myFire.ox;ex.oy=myFire.oy;ex.oz=myFire.oz
    }
    // On the public-server transport the server computes damage itself from
    // shot events; client claims would be stripped there anyway.
    const first=session.usingServer?undefined:pendingDmg.entries().next()
    if(first&&!first.done){
      pendingDmg.delete(first.value[0])
      ex.dmgId=first.value[0];ex.dmgSeq=++dmgSeq;ex.dmgAmt=first.value[1].amt
      ex.ox=first.value[1].ox;ex.oy=first.value[1].oy;ex.oz=first.value[1].oz
    }
    return ex
  }
  session.onRemoteState=(id,name,color,snap)=>{
    remotes.push(id,name,color,snap)
    if(snap.dmgId===session.selfId&&snap.dmgSeq!=null&&snap.dmgSeq>(lastDmgSeq.get(id)??0)){
      lastDmgSeq.set(id,snap.dmgSeq)
      const amt=snap.dmgAmt??0
      if(amt>0)game.combat.injury(game,{x:snap.ox??0,y:snap.oy??0,z:snap.oz??0},amt,amt>=30)
    }
  }
  session.onRemoteGone=id=>{remotes.remove(id);game.econ.peerGone(id)}
  const applyDamage=(amt:number,from:{x:number;y:number;z:number})=>{
    if(amt>0)game.combat.injury(game,from,amt,amt>=30)
  }
  session.onDamage=(_id,amt,from)=>applyDamage(amt,from)
  // Server movement correction: only snap when the clamped position really
  // disagrees with ours (legit play never triggers this).
  session.onCorrection=snap=>{
    const ride=game.ride
    if(snap.mode==='car'&&ride){
      const d2=(snap.x-ride.x)**2+(snap.z-ride.z)**2
      if(d2>9){ride.x=snap.x;ride.z=snap.z;ride.y=snap.y;ride.h=snap.h}
    }else if(snap.mode==='foot'&&!ride){
      const h=game.hero
      const d2=(snap.x-h.x)**2+(snap.z-h.z)**2
      if(d2>9){h.x=snap.x;h.z=snap.z;h.y=snap.y;h.h=snap.h}
    }
  }
  const netUi=new MultiplayerUI(session,controls,()=>hud.paused,(t,s='',l=3)=>game.say(t,s,l),{
    openPage:id=>hud.openPage(id), backToMenu:()=>hud.backToMenu(),
  })
  // --- shared dealer market + player-to-player trades ------------------------
  // The economy never talks to a transport directly: these hooks pick the live
  // authority (public server, P2P host, or this machine when offline).
  const econ=game.econ
  const syncMarketMode=()=>econ.syncNetMode(session.marketMode)
  const uiOnStatus=session.onStatus
  session.onStatus=(status,message)=>{uiOnStatus(status,message);syncMarketMode()}
  session.onMarket=market=>{const mode=session.marketMode;if(mode!=='offline')econ.applyNetMarket(market,mode)}
  session.onMarketUpdate=(dealerId,offers)=>econ.applyNetMarketUpdate(dealerId,offers)
  session.onMarketBuyResult=result=>econ.handleMarketBuyResult(result)
  session.onTrade=(fromId,fromName,wire)=>econ.receiveTrade(fromId,fromName,wire)
  econ.netMarketRequest=()=>session.marketRequest()
  econ.netMarketBuy=(reqId,dealerId,offerId,qty)=>session.marketBuy(reqId,dealerId,offerId,qty)
  econ.netMarketRefresh=()=>session.marketRefresh()
  econ.netTrade=(to,wire)=>session.sendTrade(to,wire)
  econ.peerLookup=()=>{
    const h=game.hero
    let best:{id:string,name:string}|null=null,bestD=3.4
    for(const peer of remotes.peers.values()){
      const cur=peer.cur
      if(!cur||cur.mode!=='foot'||cur.swimming)continue
      const d=Math.hypot(cur.x-h.x,cur.z-h.z)
      if(d<bestD){bestD=d;best={id:peer.id,name:peer.name}}
    }
    return best
  }
  syncMarketMode()
  window.addEventListener('pagehide',()=>session.leave(true))
  if(import.meta.env.DEV)(window as any).bwNet={session,remotes,ui:netUi,remoteView}
  // Public server from ?server= / saved settings / the VITE_NET_SERVER build
  // flag: connect in the background so the lobby is ready when the panel opens.
  const savedServer=session.configuredServer()
  if(savedServer)session.connectServer(savedServer).catch(()=>{})
  // Stream on a timer, not the render loop: a player in the pause menu (or
  // a background tab) is still standing in Vespera for everyone else.
  setInterval(()=>{
    if(session.status==='offline'){if(remotes.count)remotes.clear();return}
    remotes.update()
    if((session.status==='hosting'||session.status==='connected')&&remotes.dueToSend())
      session.sendState(captureSnapshot(game,netExtras()))
  },50)
  const seating=new SeatAdjust(controls)
  setProgress(86)
  await frame()
  function render(dt=0,instant=false) {
    drainShots()
    if(session.status==='offline'&&remotes.count)remotes.clear()
    remotes.update()
    remoteView.update(game,remotes.peers.values(),performance.now(),id=>id===session.selfId?(game.ride??null):(remotes.peers.get(id)?.vehicle??null))
    if((session.status==='hosting'||session.status==='connected')&&remotes.dueToSend())
      session.sendState(captureSnapshot(game,netExtras()))
    // The cabinet fills the screen. Keep the city ticking behind it without
    // running hidden WebGL passes or feeding their cadence into auto quality.
    if(!game.gallery.active)view.draw(dt,controls,instant)
    // The cabin's matrices are current now, so the levers can be cast against and
    // the hand can be retargeted before the head has been posed for the frame.
    seating.update(game,view.camera.view,
      game.ride&&view.camera.carPOV?view.cars.cockpit(game.ride.id):null,dt)
    hud.draw()
    sound.update(game)
    game.cues.length=0
    saves.update(game)
  }
  render(0,true)
  // Opening shot: a slow, skippable camera sail as the title card fades —
  // the city establishes itself before the player takes the wheel.
  const introYaw0=view.camera.yaw,introPitch0=view.camera.pitch
  setProgress(100)
  status.textContent=game.street+', '+game.district
  await frame()
  // Hold the splash briefly even on a warm cache, so the entrance choreography
  // reads as a title card instead of a sub-second flash. On touch devices that
  // forced 4.2s wait just reads as "stuck loading", so keep only a beat.
  const minHold=matchMedia('(pointer:coarse)').matches?700:4200
  const hold=Math.max(0,minHold-(performance.now()-bootedAt))
  if(hold)await new Promise<void>(resolve=>setTimeout(resolve,hold))
  clearInterval(tipTimer)
  splash.classList.add('dismiss')
  setTimeout(()=>splash.hidden=true,980)
  window.addEventListener('resize',()=>{
    view.resize()
    if(hud.paused)hud.refresh()
    render()
  })
  const sample=()=>controls.sample(view.camera.yaw,game.driving)
  function advance(dt:number){
    view.camera.look(controls,dt)
    game.advance(dt,sample)
  }
  let previous=performance.now(),parked=-1
  function animate(now:number){
    const dt=Math.max(0,Math.min(.125,(now-previous)/1000))
    previous=now
    controls.poll(dt,game.driving)
    if(!hud.paused&&!document.hidden&&(!view.quality.standby||game.active)) {
      // A stationary shop view has no running simulation or particles. Only
      // redraw when the preview, viewport or orbit changes.
      if(game.garage.active&&parked===game.garage.revision&&!controls.lookX&&!controls.lookY&&!controls.wheel){
        requestAnimationFrame(animate)
        return
      }
      if(introT<1){
        if(controls.lookX||controls.lookY)introT=1
        else{
          introT=Math.min(1,introT+dt/11)
          const e=introT*introT*(3-2*introT)
          view.camera.yaw=introYaw0+e*.5
          view.camera.pitch=introPitch0+e*.05
        }
      }
      advance(dt)
      render(dt)
      parked=game.garage.active?game.garage.revision:-1
    }
    requestAnimationFrame(animate)
  }
  requestAnimationFrame(animate)
}
start().catch(e=>{
  console.error(e)
  clearInterval(tipTimer)
  splash.classList.add('error')
  loadTip.textContent='Ember Shores needs WebGL 2 and a connection for its textures. Reload the page to try again.'
  status.textContent='Unable to start. '+e.message
})
