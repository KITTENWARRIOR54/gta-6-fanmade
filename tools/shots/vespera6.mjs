// Vespera GTA pass round 2: camera-snapped landmark shots (fresh profile).
import {spawn} from 'child_process'
import fs from 'fs'
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const probe=async p=>{try{const r=await fetch('http://127.0.0.1:'+p+'/json/version',{signal:AbortSignal.timeout(1200)});return r.ok}catch{return false}}
let PORT=0
for(let p=9417;p<9450&&!PORT;p++)if(!await probe(p))PORT=p
if(!PORT)throw new Error('no free CDP port')
const child=spawn(edge,['--headless=new','--remote-debugging-port='+PORT,'--user-data-dir=C:\\Users\\Administrator\\AppData\\Local\\Temp\\bwcdp-fresh7-'+PORT,'--no-first-run','--disable-gpu-sandbox','about:blank'],{stdio:'ignore',detached:true})
child.unref()
for(let i=0;i<60;i++){if(await probe(PORT))break;await wait(400)}
const page=await (await fetch('http://127.0.0.1:'+PORT+'/json/new?http://127.0.0.1:5299/',{method:'PUT'})).json()
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
let n=0;const pend=new Map();const logs=[]
ws.onmessage=e=>{const m=JSON.parse(e.data)
  if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return}
  if(m.method==='Runtime.exceptionThrown')logs.push('EX '+JSON.stringify(m.params.exceptionDetails?.exception?.description??m.params.exceptionDetails?.text).slice(0,600))
  if(m.method==='Runtime.consoleAPICalled'&&['error','warning'].includes(m.params.type))logs.push(m.params.type.toUpperCase()+': '+m.params.args.map(a=>a.value??a.description??a.type).join(' ').slice(0,300))
}
const rpc=(method,params={})=>new Promise(res=>{const id=++n;pend.set(id,res);ws.send(JSON.stringify({id,method,params}))})
const ev=async expr=>{const r=await rpc('Runtime.evaluate',{expression:'(function(){try{return '+expr+'}catch(e){return "__ERR__"+e.message}})()',awaitPromise:true,returnByValue:true});const v=r.result?.result?.value;if(typeof v==='string'&&v.startsWith('__ERR__'))console.log('EVAL',v);return v}
await rpc('Page.enable');await rpc('Runtime.enable')
await rpc('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false})
await rpc('Page.navigate',{url:'http://127.0.0.1:5299/'})
let ready=false
for(let i=0;i<240;i++){ready=await ev('!!(window.bw&&window.bw.game)');if(ready===true)break;await wait(500)}
if(ready!==true){console.log('BOOT FAIL',logs.slice(0,5).join('|'));process.exit(1)}
await wait(13000)
console.log('STATUS',await ev(`document.getElementById('status')&&document.getElementById('status').textContent`))
const snap=async(name,waitMs=700)=>{await wait(waitMs);const s=await rpc('Page.captureScreenshot',{format:'png'});fs.writeFileSync('tools/shots/'+name+'.png',Buffer.from(s.result.data,'base64'));console.log('saved',name)}
const place=async(x,z,h)=>{await ev(`(()=>{const g=window.bw.game;const c=g.ride;if(c){c.x=${x};c.z=${z};c.h=${h};c.vx=0;c.vz=0;c.speed=0}g.hero.x=${x};g.hero.z=${z};g.hero.h=${h};return 1})()`)}
const placeCam=async(x,z,h,waitMs=2000)=>{await place(x,z,h);await ev(`window.bw.view.camera.yaw=${h};window.bw.view.camera.pitch=.17`);await wait(waitMs)}
await placeCam(700,-430,Math.PI/2,800)
await rpc('Input.dispatchKeyEvent',{type:'keyDown',key:'w',code:'KeyW',windowsVirtualKeyCode:87})
await snap('gta4-hillside',3200)
await rpc('Input.dispatchKeyEvent',{type:'keyUp',key:'w',code:'KeyW',windowsVirtualKeyCode:87})
await placeCam(780,60,0); await snap('gta4-gas',600)
await placeCam(393,-175,0); await snap('gta4-hospital',600)
await placeCam(188,185,0); await snap('gta4-fire',600)
await placeCam(672,-520,0,600)
for(let i=0;i<80;i++){
  const head=await ev(`window.bw.view.landmarks.trainUnits[0].position.x`)
  if(typeof head==='number'&&head>690&&head<900)break
  await wait(1000)
}
await snap('gta4-train',900)
const busPose=await ev(`(()=>{const b=window.bw.game.traffic.autos.find(c=>c.kind==='bus');return b?{x:b.x,z:b.z,h:b.h}:null})()`)
console.log('BUS',JSON.stringify(busPose))
if(busPose){
  const bx=Math.round(busPose.x-Math.sin(busPose.h)*24),bz=Math.round(busPose.z+Math.cos(busPose.h)*24)
  await placeCam(bx,bz,busPose.h,500)
  await rpc('Input.dispatchKeyEvent',{type:'keyDown',key:'w',code:'KeyW',windowsVirtualKeyCode:87})
  await snap('gta4-bus',2200)
  await rpc('Input.dispatchKeyEvent',{type:'keyUp',key:'w',code:'KeyW',windowsVirtualKeyCode:87})
}
console.log('LOGS',logs.slice(0,10).join(' | ')||'(clean)')
await rpc('Target.closeTarget',{targetId:page.id}).catch(()=>{})
try{const ver=await (await fetch('http://127.0.0.1:'+PORT+'/json/version')).json();const bws=new WebSocket(ver.webSocketDebuggerUrl);await new Promise((r,j)=>{bws.onopen=r;bws.onerror=j});bws.send(JSON.stringify({id:1,method:'Browser.close'}));await wait(600)}catch{}
console.log('browser closed',PORT)
process.exit(0)
