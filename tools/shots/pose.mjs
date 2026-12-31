// Headless Edge CDP: wanted on foot; park dispatched cruisers beside the
// hero so the real arrest chain runs fast, then photograph the cuff scene.
import {spawn} from 'child_process'
import fs from 'fs'
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const URL='http://localhost:5299/'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const probe=async p=>{try{const r=await fetch('http://127.0.0.1:'+p+'/json/version',{signal:AbortSignal.timeout(1200)});return r.ok}catch{return false}}
// The concurrent session steals common debug ports. Prefer adopting a live
// headless instance already serving MY game URL; otherwise spawn on a
// verified-dead port with a fresh (never-locked) profile directory.
let PORT=0,page=null
for(let p=9820;p<9900&&!PORT;p++){
  if(!await probe(p))continue
  try{
    const tl=await (await fetch('http://127.0.0.1:'+p+'/json/list',{signal:AbortSignal.timeout(1500)})).json()
    const t=tl.find(x=>x.type==='page'&&x.url.includes('5299'))
    if(t){PORT=p;page=t;console.log('adopt port',p);break}
  }catch{}
}
if(!PORT){
  for(let p=9820;p<9900&&!PORT;p++){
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
if(!PORT)throw new Error('no edge serving my game url')
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
ws.onclose=()=>{console.log('ws closed; aborting');process.exit(3)}
let n=0;const pend=new Map()
const logs=[]
ws.onmessage=e=>{const m=JSON.parse(e.data)
  if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return}
  if(m.method==='Runtime.exceptionThrown')logs.push('EX '+JSON.stringify(m.params.exceptionDetails?.exception?.description??m.params.exceptionDetails?.text).slice(0,400))
}
const rpc=(method,params={})=>new Promise(res=>{const id=++n;pend.set(id,res);ws.send(JSON.stringify({id,method,params}))})
const ev=async expr=>{const r=await rpc('Runtime.evaluate',{expression:'(function(){try{return '+expr+'}catch(e){return "__ERR__"+e.message}})()',awaitPromise:true,returnByValue:true});const v=r.result?.result?.value;if(typeof v==='string'&&v.startsWith('__ERR__'))console.log('EVAL',v);return v}
await rpc('Runtime.enable');await rpc('Page.enable')
await rpc('Page.bringToFront').catch(()=>{})
await rpc('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false})
await rpc('Page.reload',{ignoreCache:true}).catch(()=>{})
let ready=false
for(let i=0;i<300;i++){ready=await ev('!!(window.bw&&window.bw.game&&window.bw.view)');if(ready===true)break;await wait(1000)}
if(ready!==true){console.log(logs.slice(0,10).join('\n'));throw new Error('game never booted')}
await wait(4000)
await ev(`(()=>{const g=window.bw.game;if(g.driving)g.interact();return true})()`)
for(let i=0;i<120;i++){if(await ev('!window.bw.game.driving&&!window.bw.game.access')===true)break;await wait(250)}
await ev(`(()=>{const g=window.bw.game;g.heat=3;g.law.raise(g,3);return true})()`)
// Park every dispatched cruiser ~3 m from the hero until officers deploy.
const parker=`(()=>{
  const g=window.bw.game,L=g.law,h=g.hero
  g.active=true // with no keyboard the animate loop parks itself; keep the sim ticking
  let off=0
  L.units.forEach((u,i)=>{
    const c=u.car,ang=i*2.4+.6
    if(!u.officer&&Math.hypot(c.x-h.x,c.z-h.z)>5.5){
      c.x=h.x+Math.sin(ang)*3.2;c.z=h.z-Math.cos(ang)*3.2
      c.vx=c.vz=0;c.h=ang+Math.PI
    }
    if(u.known){u.known.x=h.x;u.known.z=h.z;u.known.speed=0;u.known.driving=false}
    u.seen=true
    if(u.officer)off++
  })
  const holder=L.units.map(u=>u.officer).find(a=>a&&a.cuff!==undefined)
  const f=g.falls.active.get(h)
  return {cars:L.units.length,off,phase:L.cuffPhase,t:+(L.cuffT||0).toFixed?.(2),grab:holder?+(holder.grab||0).toFixed?.(2):null,
    rag:!!f,age:f?+f.age.toFixed?.(2):null,rest:f?f.rest:null,rise:f?+f.rise.toFixed?.(2):null,
    driv:g.driving,acc:!!g.access,wheel:g.wheel.active,jobs:g.jobs.locked,trav:g.traversal.active,gar:g.garage.active,
    prot:+(((g.falls.protectedUntil?.get?.(h)??0)-g.time).toFixed?.(2)??0)}
})()`
// Freeze the sim (advance is stubbed) so the ~3s software screenshot cannot
// race the 2.9s cuff scene, aim a side-profile camera at the pair, capture, resume.
const snap=async name=>{
  await ev(`(()=>{const b=window.bw,g=b.game,v=b.view,c=v.camera
    b._a=g.advance.bind(g);g.advance=()=>{}
    const h=g.hero,f=g.falls.active.get(h)
    let ox=0,oz=1
    if(f){ox=f.head.x-h.x;oz=f.head.z-h.z}
    else{const a=g.law.units.map(u=>u.officer).find(o=>o&&o.cuff!==undefined);if(a){ox=a.x-h.x;oz=a.z-h.z}}
    const L=Math.hypot(ox,oz)||1
    c.yaw=Math.atan2(-oz/L,-ox/L);c.pitch=.3;c.distance=3.6
    return true})()`)
  const shot=await rpc('Page.captureScreenshot',{format:'png'})
  fs.writeFileSync('tools/shots/'+name,Buffer.from(shot.result.data,'base64'))
  const st=await ev(parker)
  await ev(`(()=>{const b=window.bw;if(b._a){b.game.advance=b._a;delete b._a}return true})()`)
  console.log('shot',name,JSON.stringify(st))
}
let s=null
for(let i=0;i<280;i++){
  s=await ev(parker)
  if(s&&s.phase===2&&s.grab>0&&!fs.existsSync('tools/shots/pose-grab.png'))await snap('pose-grab.png')
  if(s&&s.off>=1&&s.phase===2)break
  await wait(250)
}
console.log('engaged',JSON.stringify(s))
for(let i=0;i<160;i++){
  s=await ev(parker)
  if(!s||s.phase!==2)break
  if(s.grab<=0&&s.t>1.4&&!fs.existsSync('tools/shots/pose-kneel.png')){await snap('pose-kneel.png')}
  else if(s.t>0&&s.t<1.3&&!fs.existsSync('tools/shots/pose-cuffed.png')){await snap('pose-cuffed.png')}
  await wait(180)
}
console.log('end',JSON.stringify(s))
if(logs.length)console.log('CONSOLE',logs.slice(0,6).join('\n'))
await rpc('Target.closeTarget',{targetId:page.id}).catch(()=>{})
process.exit(0)
