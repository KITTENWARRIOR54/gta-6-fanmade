// Diagnostic: park the player at chosen junctions and shoot the street view.
import {spawn} from 'child_process'
import fs from 'fs'
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const probe=async p=>{try{const r=await fetch('http://127.0.0.1:'+p+'/json/version',{signal:AbortSignal.timeout(1500)});return r.ok}catch{return false}}
let PORT=0
for(let p=9340;p<9380&&!PORT;p++)if(await probe(p))PORT=p
if(!PORT){
  PORT=9340
  spawn(edge,['--headless=new','--remote-debugging-port=9340','--user-data-dir=C:\\Users\\Administrator\\AppData\\Local\\Temp\\bwcdp-diag','--no-first-run','--disable-gpu-sandbox','about:blank'],{stdio:'ignore',detached:true})
  for(let i=0;i<100;i++){if(await probe(PORT))break;await wait(400)}
  if(!await probe(PORT))throw new Error('edge did not start')
}
const page=await (await fetch('http://127.0.0.1:'+PORT+'/json/new?http://localhost:5173/',{method:'PUT'})).json()
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
let n=0;const pend=new Map();const logs=[]
ws.onmessage=e=>{const m=JSON.parse(e.data)
  if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return}
  if(m.method==='Runtime.exceptionThrown')logs.push('EX '+JSON.stringify(m.params.exceptionDetails?.exception?.description??m.params.exceptionDetails?.text).slice(0,300))
  if(m.method==='Runtime.consoleAPICalled'&&['error','warning'].includes(m.params.type))logs.push(m.params.type.toUpperCase()+': '+m.params.args.map(a=>a.value??a.description??a.type).join(' ').slice(0,240))
}
const rpc=(method,params={})=>new Promise(res=>{const id=++n;pend.set(id,res);ws.send(JSON.stringify({id,method,params}))})
const ev=async expr=>{const r=await rpc('Runtime.evaluate',{expression:'(function(){try{return '+expr+'}catch(e){return "__ERR__"+e.message}})()',awaitPromise:true,returnByValue:true});const v=r.result?.result?.value;if(typeof v==='string'&&v.startsWith('__ERR__'))console.log('EVAL',v);return v}
await rpc('Page.enable');await rpc('Runtime.enable')
await rpc('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false})
await rpc('Page.navigate',{url:'http://localhost:5173/'})
await rpc('Page.bringToFront').catch(()=>{})
let ready=false
for(let i=0;i<240;i++){ready=await ev('!!(window.bw&&window.bw.game)');if(ready===true)break;await wait(500)}
if(ready!==true){
  console.log('BOOT FAIL status=',JSON.stringify(await ev(`document.getElementById('status')&&document.getElementById('status').textContent`)),'vis=',await ev('document.visibilityState'))
  console.log(logs.slice(0,14).join('\n')||'(no console errors)')
  const shot=await rpc('Page.captureScreenshot',{format:'png'})
  fs.writeFileSync('tools/shots/diag-fail.png',Buffer.from(shot.result.data,'base64'))
  process.exit(1)
}
await wait(5000)
const name=process.argv[2]??'diag'
const place=process.argv[3]??'296,37,0'
const [px,pz,ph]=place.split(',').map(Number)
for(let i=0;i<40;i++){if(await ev(`!!(window.bw&&window.bw.game)`)===true)break;await wait(600)}
await ev(`(()=>{const g=window.bw.game;const c=g.ride;if(c){c.x=${px};c.z=${pz};c.h=${ph};c.vx=0;c.vz=0;c.speed=0;c.y=0}
  g.hero.x=${px};g.hero.z=${pz};g.hero.h=${ph};return 1})()`)
await wait(2600)
const shot=await rpc('Page.captureScreenshot',{format:'png'})
fs.writeFileSync('tools/shots/'+name+'.png',Buffer.from(shot.result.data,'base64'))
console.log('saved tools/shots/'+name+'.png', logs.slice(0,6).join(' | ')||'(clean)')
await rpc('Target.closeTarget',{targetId:page.id}).catch(()=>{})
process.exit(0)
