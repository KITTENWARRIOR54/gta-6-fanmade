// Headless Edge CDP: load the live game, park the new kinds in view, screenshot.
import {spawn} from 'child_process'
import fs from 'fs'
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const probe=async p=>{try{const r=await fetch('http://127.0.0.1:'+p+'/json/version',{signal:AbortSignal.timeout(1500)});return r.ok}catch{return false}}
let PORT=0
for(let p=9340;p<9380&&!PORT;p++)if(await probe(p))PORT=p
if(!PORT){
  const dir='C:\\Users\\Administrator\\AppData\\Local\\Temp\\bwcdp-fixed'
  PORT=9340
  spawn(edge,['--headless=new','--remote-debugging-port=9340','--user-data-dir='+dir,'--no-first-run','--disable-gpu-sandbox','about:blank'],{stdio:'ignore',detached:true})
  for(let i=0;i<100;i++){if(await probe(PORT))break;await wait(400)}
  if(!await probe(PORT))throw new Error('edge did not start')
}
const page=await (await fetch('http://127.0.0.1:'+PORT+'/json/new?http://localhost:5173/',{method:'PUT'})).json()
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
let n=0;const pend=new Map()
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id)}}
const logs=[]
ws.onmessage=e=>{const m=JSON.parse(e.data)
  if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return}
  if(m.method==='Runtime.exceptionThrown')logs.push('EX '+JSON.stringify(m.params.exceptionDetails?.exception?.description??m.params.exceptionDetails?.text).slice(0,400))
  if(m.method==='Runtime.consoleAPICalled'&&['error','warning'].includes(m.params.type))logs.push(m.params.type.toUpperCase()+': '+m.params.args.map(a=>a.value??a.description??a.type).join(' ').slice(0,300))
}
const rpc=(method,params={})=>new Promise(res=>{const id=++n;pend.set(id,res);ws.send(JSON.stringify({id,method,params}))})
const ev=async expr=>{const r=await rpc('Runtime.evaluate',{expression:'(function(){try{return '+expr+'}catch(e){return "__ERR__"+e.message}})()',awaitPromise:true,returnByValue:true});const v=r.result?.result?.value;if(typeof v==='string'&&v.startsWith('__ERR__'))console.log('EVAL',v);return v}
await rpc('Page.enable');await rpc('Runtime.enable');await rpc('Page.bringToFront').catch(()=>{})
await rpc('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false})
await rpc('Page.navigate',{url:'http://localhost:5173/'})
let ready=false
for(let i=0;i<160;i++){ready=await ev('!!(window.bw&&window.bw.view)');if(ready===true)break;await wait(500)}
if(ready!==true){
  const st=await ev('document.getElementById("status")&&document.getElementById("status").textContent')
  const vis=await ev('document.visibilityState')
  console.log('STATUS',JSON.stringify(st),'VIS',vis)
  console.log(logs.slice(0,12).join('\n')||'(no console errors)')
  const fp=await rpc('Page.captureScreenshot',{format:'png'})
  fs.writeFileSync('tools/shots/fail.png',Buffer.from(fp.result.data,'base64'))
  throw new Error('game never booted')
}
await wait(4000)
// The page can still full-reload (vite) between boot and placement.
for(let i=0;i<60;i++){if(await ev('!!(window.bw&&window.bw.game)')===true)break;await wait(500)}
const groups=[
  ['a',['evsedan','evsuv','supercar','gtcoupe']],
  ['b',['turbohatch','evcompact','luxsuv','wagon']],
  ['c',['evtruck','van']],
]
const lanes4=[-4.6,-2.3,2.3,4.6],ds4=[7.5,8.2,8.2,7.5],lanes2=[-2.6,2.6],ds2=[8,8]
const snap=async name=>{
  await wait(1800)
  const shot=await rpc('Page.captureScreenshot',{format:'png'})
  fs.writeFileSync('tools/shots/'+name,Buffer.from(shot.result.data,'base64'))
}
for(const [tag,ks] of groups){
  const placed=await ev(`(()=>{
    const g=window.bw.game,src=g.ride||g.hero
    const bearing=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z)
    const lanes=${JSON.stringify(ks.length===2?lanes2:lanes4)},ds=${JSON.stringify(ks.length===2?ds2:ds4)}
    if(window.__parked)for(const c of window.__parked)g.traffic.remove?g.traffic.remove(c):(c.role='loose',c.vx=c.vz=0)
    window.__parked=${JSON.stringify(ks)}.map((k,i)=>{
      const x=src.x+Math.sin(src.h)*ds[i]+Math.cos(src.h)*lanes[i]
      const z=src.z-Math.cos(src.h)*ds[i]+Math.sin(src.h)*lanes[i]
      return g.traffic.create({x,z,h:bearing({x,z},src)},k,'parked')
    })
    return window.__parked.length
  })()`)
  console.log(tag,'parked',placed)
  await snap('close-'+tag+'.png')
  await ev(`window.__parked&&window.__parked.forEach(c=>{c.h+=Math.PI})`)
  await snap('close-'+tag+'r.png')
}
await rpc('Target.closeTarget',{targetId:page.id}).catch(()=>{})
console.log('saved tools/shots/front.png rear.png')
process.exit(0)
