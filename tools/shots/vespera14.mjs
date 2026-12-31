// Vespera GTA pass round 2: camera-snapped landmark shots (fresh profile).
import {spawn} from 'child_process'
import fs from 'fs'
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const probe=async p=>{try{const r=await fetch('http://127.0.0.1:'+p+'/json/version',{signal:AbortSignal.timeout(1200)});return r.ok}catch{return false}}
let PORT=0
for(let p=9417;p<9450&&!PORT;p++)if(!await probe(p))PORT=p
if(!PORT)throw new Error('no free CDP port')
const child=spawn(edge,['--headless=new','--remote-debugging-port='+PORT,'--user-data-dir=C:\\Users\\Administrator\\AppData\\Local\\Temp\\bwcdp-fresh15-'+PORT,'--no-first-run','--disable-gpu-sandbox','about:blank'],{stdio:'ignore',detached:true})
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
const key=async(k,code,vk)=>{await rpc('Input.dispatchKeyEvent',{type:'keyDown',key:k,code,windowsVirtualKeyCode:vk});await rpc('Input.dispatchKeyEvent',{type:'keyUp',key:k,code,windowsVirtualKeyCode:vk})}
const hold=async(k,code,vk,ms)=>{await rpc('Input.dispatchKeyEvent',{type:'keyDown',key:k,code,windowsVirtualKeyCode:vk});await wait(ms);await rpc('Input.dispatchKeyEvent',{type:'keyUp',key:k,code,windowsVirtualKeyCode:vk})}
const state=async()=>ev(`(()=>{const g=window.bw.game,h=g.hero,c=g.ride,p=g.p;return {px:Math.round(p.x),pz:Math.round(p.z),hy:Math.round(h.y*100)/100,swim:!!h.swimming,wet:Math.round((h.wet??0)*100)/100,dive:Math.round((h.dive??0)*100)/100,breath:h.breath==null?null:Math.round(h.breath*10)/10,health:h.health,carX:c?Math.round(c.x):null,carY:c?Math.round(c.y*100)/100:null,flood:c?Math.round((c.flood??0)*100)/100:null,carSpeed:c?Math.round(Math.abs(c.speed||0)*10)/10:null}})()`)
// --- Dive test: step out on the beach, wade in, surface-swim, then hold
// Space to dive under and keep swimming submerged.
await placeCam(-38,120,-Math.PI/2,1800)
for(let i=0;i<6;i++){await key('f','KeyF',70);await wait(900);if(!await ev(`window.bw.game.driving`))break}
await wait(2500)
await ev(`(()=>{const g=window.bw.game;g.hero.x=-86;g.hero.z=120;g.hero.h=-Math.PI/2;g.hero.y=-2;g.hero.vy=0;window.bw.view.camera.yaw=-Math.PI/2;window.bw.view.camera.pitch=.17;return 1})()`)
await rpc('Input.dispatchKeyEvent',{type:'keyDown',key:'w',code:'KeyW',windowsVirtualKeyCode:87})
await snap('wet3-swim',3000)
console.log('SWIM-SURFACE',JSON.stringify(await state()))
await rpc('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32})
await snap('wet3-dive',2600)
console.log('SWIM-DIVE',JSON.stringify(await state()))
await rpc('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32})
await snap('wet3-resurface',2600)
console.log('SWIM-RESURFACE',JSON.stringify(await state()))
await rpc('Input.dispatchKeyEvent',{type:'keyUp',key:'w',code:'KeyW',windowsVirtualKeyCode:87})
console.log('LOGS',logs.slice(0,10).join(' | ')||'(clean)')
await rpc('Target.closeTarget',{targetId:page.id}).catch(()=>{})
try{const ver=await (await fetch('http://127.0.0.1:'+PORT+'/json/version')).json();const bws=new WebSocket(ver.webSocketDebuggerUrl);await new Promise((r,j)=>{bws.onopen=r;bws.onerror=j});bws.send(JSON.stringify({id:1,method:'Browser.close'}));await wait(600)}catch{}
console.log('browser closed',PORT)
process.exit(0)
