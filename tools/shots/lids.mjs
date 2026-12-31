// Headless capture for the interactive bodywork pass: work each panel with the prompt
// action from beside it, then step back for framed photographs of the result, then hold
// the boarding animation at chosen times so the mid-poses are actually catchable.
import {spawn} from 'child_process'
import fs from 'fs'
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const URL='http://localhost:5299/'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const probe=async p=>{try{const r=await fetch('http://127.0.0.1:'+p+'/json/version',{signal:AbortSignal.timeout(1200)});return r.ok}catch{return false}}
let PORT=0,page=null
for(let p=9820;p<9880&&!PORT;p++){
  if(!await probe(p))continue
  try{
    const tl=await (await fetch('http://127.0.0.1:'+p+'/json/list',{signal:AbortSignal.timeout(1500)})).json()
    const t=tl.find(x=>x.type==='page'&&x.url.includes('5299'))
    if(t){PORT=p;page=t;console.log('adopt port',p);break}
  }catch{}
}
if(!PORT){
  for(let p=9820;p<9880&&!PORT;p++){
    if(await probe(p))continue
    const dir='C:\\Users\\Administrator\\AppData\\Local\\Temp\\bwcdp-'+p
    spawn(edge,['--headless=new','--remote-debugging-port='+p,'--user-data-dir='+dir,'--no-first-run','--disable-gpu-sandbox','--window-size=1280,800',URL],{stdio:'ignore',detached:true})
    for(let i=0;i<40;i++){if(await probe(p))break;await wait(400)}
    if(!await probe(p))continue
    const tl=await (await fetch('http://127.0.0.1:'+p+'/json/list')).json()
    const t=tl.find(x=>x.type==='page'&&x.url.includes('5299'))
    if(t){PORT=p;page=t;console.log('spawned port',p)}
  }
}
if(!PORT)throw new Error('no headless edge serving my game url')
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
let n=0;const pend=new Map();const logs=[]
ws.onmessage=e=>{const m=JSON.parse(e.data)
  if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return}
  if(m.method==='Runtime.exceptionThrown')logs.push('EX '+JSON.stringify(m.params.exceptionDetails?.exception?.description??m.params.exceptionDetails?.text).slice(0,300))
}
const rpc=(method,params={})=>new Promise(res=>{const id=++n;pend.set(id,res);ws.send(JSON.stringify({id,method,params}))})
const ev=async expr=>{const r=await rpc('Runtime.evaluate',{expression:'(function(){try{return '+expr+'}catch(e){return "__ERR__"+e.message}})()',awaitPromise:true,returnByValue:true})
  const v=r.result?.result?.value;if(typeof v==='string'&&v.startsWith('__ERR__'))console.log('EVAL',v);return v}
const lines=[]
const note=(...a)=>{const line=a.join(' ');console.log(line);lines.push(line)}
await rpc('Runtime.enable');await rpc('Page.enable')
await rpc('Page.bringToFront').catch(()=>{})
await rpc('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false})
await rpc('Page.reload',{ignoreCache:true}).catch(()=>{})
let ready=false
for(let i=0;i<240;i++){ready=await ev('!!(window.bw&&window.bw.game&&window.bw.view)');if(ready===true)break;await wait(1000)}
if(ready!==true){console.log(logs.slice(0,6).join('\n'));throw new Error('game never booted')}
await wait(5000)
await ev('(()=>{const g=window.bw.game;g.active=true;if(g.driving)g.interact();return true})()')
for(let i=0;i<160;i++){if(await ev('!window.bw.game.driving&&!window.bw.game.access')===true)break;await wait(250)}
note('  on foot:',await ev('JSON.stringify({driving:window.bw.game.driving,ride:!!window.bw.game.ride})'))
// Hold the vehicle itself, not an id: pooled bodies are handed back and reused.
note('  chosen:',await ev(`(()=>{
  const g=window.bw.game
  g.jobs.current=null;g.jobs.tracking=null;g.active=true
  const free=c=>!c.wreckedAt&&c.ignition===undefined&&c.driver===null&&(c.role==='parked'||c.role==='loose')
  const near=g.autos.filter(free).sort((a,b)=>Math.hypot(a.x-g.hero.x,a.z-g.hero.z)-Math.hypot(b.x-g.hero.x,b.z-g.hero.z))
  const c=near.find(v=>v.kind==='sedan')??near[0]
  if(!c)return 'no car'
  window.__car=c
  return c.kind+' '+c.id+' len '+c.model.length.toFixed(2)+' width '+c.model.width.toFixed(2)
})()`))
await ev(`window.__place=(x,z,look)=>{
  const g=window.bw.game,c=window.__car
  const co=Math.cos(c.h),sn=Math.sin(c.h)
  g.hero.x=c.x+x*co-z*sn;g.hero.z=c.z+x*sn+z*co
  g.hero.y=g.city.ground(g.hero);g.hero.grounded=true;g.hero.swimming=false;g.hero.vy=0;g.hero.speed=0
  const t=look?{x:c.x+look.x*co-look.z*sn,z:c.z+look.x*sn+look.z*co}:{x:c.x,z:c.z}
  g.hero.h=Math.atan2(t.x-g.hero.x,-(t.z-g.hero.z))
  return g.hero.x.toFixed(2)+','+g.hero.z.toFixed(2)
}`)
// Stand within reach of one panel.
await ev(`window.__stand=zone=>{
  const c=window.__car,L=c.model.length*.5,W=c.model.width*.5
  const p=zone==='nose'?{x:.15,z:-L-1.05}:zone==='tail'?{x:.15,z:L+1.05}
    :zone==='left'?{x:-(W+.8),z:-.12}:{x:W+.8,z:-.12}
  return window.__place(p.x,p.z)
}`)
// A three-quarter view of one end, far enough that the panel reads as a shape.
await ev(`window.__frame=zone=>{
  const c=window.__car,L=c.model.length*.5,W=c.model.width*.5
  const p=zone==='nose'?{x:W+3.1,z:-(L+2.9)}:zone==='tail'?{x:-(W+3.1),z:L+2.9}
    :zone==='left'?{x:-(W+3.4),z:-.6}:{x:W+3.4,z:-.6}
  window.bw.view.camera.zoom=1.1
  return window.__place(p.x,p.z,{x:p.x*.25,z:p.z*.25})
}`)
// The director's own arithmetic, so a wrong prompt names the transform rather than the player.
await ev(`window.__where=()=>{
  const g=window.bw.game,c=window.__car
  const co=Math.cos(c.h),sn=Math.sin(c.h),dx=g.p.x-c.x,dz=g.p.z-c.z
  const front=dz*co-dx*sn,side=dx*co+dz*sn,L=c.model.length*.5,W=c.model.width*.5
  const at=Math.abs(side)>W*2.6?-1:Math.abs(front)>L*.52?(front<0?2:3):(side<0?0:1)
  return {front:+front.toFixed(2),side:+side.toFixed(2),
    panel:['door L','door R','bonnet','boot','none'][at<0?4:at],nearby:g.nearby===c}
}`)
const shot=async name=>{
  const r=await rpc('Page.captureScreenshot',{format:'png'})
  fs.writeFileSync('tools/shots/'+name,Buffer.from(r.result.data,'base64'))
  note('  shot tools/shots/'+name)
}
// Read the sim channels and the pivots the renderer is actually turning.
await ev(`window.__read=()=>{
  const g=window.bw.game,c=window.__car
  if(!c||!g.autos.includes(c))return {gone:true}
  const out={lids:Array.from(c.lids).map(v=>+v.toFixed(3)),
    want:Array.from(c.lidWant).map(v=>+v.toFixed(2)),
    limit:Array.from(c.lidLimit).map(v=>+v.toFixed(2)),
    prompt:g.jobs.action?g.jobs.action.label:null,nearby:g.nearby===c,
    ride:g.ride?g.ride.id+'/'+g.ride.kind:null}
  window.bw.view.scene.updateMatrixWorld(true)
  const tally={},v=new (window.bw.view.scene.position.constructor)()
  window.bw.view.scene.traverse(o=>{
    if(o.name!=='Hood'&&o.name!=='Boot'&&o.name!=='Hinge')return
    const at=(tally[o.name]=tally[o.name]||[])
    at.push([+Math.hypot(o.getWorldPosition(v).x-c.x,o.getWorldPosition(v).z-c.z).toFixed(2),o.rotation])
  })
  for(const [name,key] of [['Hood','hood'],['Boot','boot'],['Hinge','door']]){
    const here=(tally[name]||[]).sort((a,b)=>a[0]-b[0])
    const at=here[0]
    out[key]=!at||at[0]>9?{none:here.length}:
      {rot:[+at[1].x.toFixed(3),+at[1].y.toFixed(3),+at[1].z.toFixed(3)],d:at[0]}
  }
  return out
}`)
const read=()=>ev('window.__read()')
// Wait for the prompt to point at the panel being tested, then pull the trigger.
const pressPanel=async(label,tries=10)=>{
  for(let i=0;i<tries;i++){
    const now=await ev('window.bw.game.jobs.action?window.bw.game.jobs.action.label:null')
    if(now===label)return ev('(()=>{const a=window.bw.game.jobs.action;a.run();return a.label})()')
    await settle(400)
  }
  return 'never showed '+label
}
const settle=async ms=>{await wait(ms)}

note('\n== the driver door ==')
note('  reach',await ev('window.__stand("left")'),JSON.stringify(await ev('window.__where()')))
await settle(1400)
note('  press ->',await pressPanel('Open the driver door'))
await settle(1200)
note('  ',JSON.stringify(await read()))
note('  frame',await ev('window.__frame("left")'))
await settle(1800)
note('  ',JSON.stringify(await read()))
await shot('lid-door-wide.png')

note('\n== the bonnet ==')
note('  reach',await ev('window.__stand("nose")'),JSON.stringify(await ev('window.__where()')))
await settle(1400)
note('  press ->',await pressPanel('Lift the bonnet'))
await settle(1200)
note('  ',JSON.stringify(await read()))
note('  frame',await ev('window.__frame("nose")'))
await settle(1800)
note('  ',JSON.stringify(await read()))
await shot('lid-bonnet-wide.png')

note('\n== the boot ==')
note('  reach',await ev('window.__stand("tail")'),JSON.stringify(await ev('window.__where()')))
await settle(1400)
note('  press ->',await pressPanel('Open the boot'))
await settle(1200)
note('  ',JSON.stringify(await read()))
note('  frame',await ev('window.__frame("tail")'))
await settle(1800)
note('  ',JSON.stringify(await read()))
await shot('lid-boot-wide.png')
await ev('window.__stand("left")')
await settle(1200)
await shot('lid-all-panels.png')

note('\n== boarding through the ajar door ==')
note('  ',JSON.stringify(await read()))
note('  F ->',await ev(`(()=>{
  const g=window.bw.game;g.interact()
  const a=g.access;if(!a)return 'refused'
  window.__proto=Object.getPrototypeOf(a)
  a.tick=()=>false
  return 'frozen, duration '+a.duration.toFixed(2)+' ajar '+a.ajar.toFixed(2)+' lid '+window.__car.lids[0].toFixed(2)
})()`))
for(const t of [.18,.42,.62,.8]) {
  note('  pose '+t,await ev(`(()=>{const a=window.bw.game.access;if(!a)return 'over'
    a.age=${t};window.__proto.tick.call(a,window.bw.game,0)
    const c=window.__car
    return 'open '+a.open.toFixed(2)+' seat '+a.seat.toFixed(2)+' lid '+c.lids[0].toFixed(2)+' hinge '+(a.rotation).toFixed(2)
  })()`))
  await shot('lid-board-'+String(t).replace('.','')+'.png')
}
await ev('(()=>{const a=window.bw.game.access;if(a)delete a.tick;return true})()')
for(let i=0;i<120;i++){if(await ev('!window.bw.game.access')===true)break;await settle(200)}
note('  seated',JSON.stringify(await read()))
await ev('window.__frame("left")')
await settle(1500)
await shot('lid-seated.png')

note('\nexceptions:',logs.length?logs.slice(0,5).join('\n'):'none')
fs.writeFileSync('tools/shots/lids.log',lines.join('\n')+'\n')
await rpc('Browser.close').catch(()=>{})
process.exit(0)
