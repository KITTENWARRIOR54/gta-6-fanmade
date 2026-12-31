// Headless Edge CDP: wanted on foot, stand still, photograph the cuff scene.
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
const logs=[]
ws.onmessage=e=>{const m=JSON.parse(e.data)
  if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return}
  if(m.method==='Runtime.exceptionThrown')logs.push('EX '+JSON.stringify(m.params.exceptionDetails?.exception?.description??m.params.exceptionDetails?.text).slice(0,400))
  if(m.method==='Runtime.consoleAPICalled'&&['error','warning'].includes(m.params.type))logs.push(m.params.type.toUpperCase()+': '+m.params.args.map(a=>a.value??a.description??a.type).join(' ').slice(0,300))
}
const rpc=(method,params={})=>new Promise(res=>{const id=++n;pend.set(id,res);ws.send(JSON.stringify({id,method,params}))})
const ev=async expr=>{const r=await rpc('Runtime.evaluate',{expression:'(function(){try{return '+expr+'}catch(e){return "__ERR__"+e.message}})()',awaitPromise:true,returnByValue:true});const v=r.result?.result?.value;if(typeof v==='string'&&v.startsWith('__ERR__'))console.log('EVAL',v);return v}
await rpc('Page.enable');await rpc('Runtime.enable')
await rpc('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false})
await rpc('Page.navigate',{url:'http://localhost:5173/'})
let ready=false
for(let i=0;i<160;i++){ready=await ev('!!(window.bw&&window.bw.game)');if(ready===true)break;await wait(500)}
if(ready!==true){console.log(logs.slice(0,12).join('\n'));throw new Error('game never booted')}
await wait(3500)
// Out of the starting car, then wanted on foot.
await ev(`(()=>{const g=window.bw.game;if(g.driving)g.interact();return true})()`)
for(let i=0;i<80;i++){if(await ev('!window.bw.game.driving&&!window.bw.game.access')===true)break;await wait(250)}
await ev(`(()=>{const g=window.bw.game;g.heat=3;return g.heat})()`)
const snap=async name=>{
  await ev(`window.bw.view.camera&&(window.bw.view.camera.distance=2.9,true)`)
  const shot=await rpc('Page.captureScreenshot',{format:'png'})
  fs.writeFileSync('tools/shots/'+name,Buffer.from(shot.result.data,'base64'))
  console.log('shot',name,JSON.stringify(await ev(`(()=>{const g=window.bw.game,h=g.hero;const o=g.law.units.map(u=>u.officer).filter(Boolean);const b=g.falls.active.get(h)
    return {phase:g.law.cuffPhase,t:+g.law.cuffT.toFixed?.(2)??null,heroDown:!!b,heroGrounded:h.grounded,officers:o.length,holding:o.filter(a=>a.cuff!==undefined).length,dists:o.map(a=>+Math.hypot(a.x-h.x,a.z-h.z).toFixed(2))}})()`)))
}
let grabbed=false,pinned=false,latched=false
const seen=[]
for(let i=0;i<260;i++){
  const s=await ev(`(()=>{const g=window.bw.game;return {phase:g.law.cuffPhase,t:g.law.cuffT,
    grab:(()=>{const a=g.law.units.map(u=>u.officer).find(o=>o&&o.cuff!==undefined);return a?a.grab:0})()}})()`)
  if(!s||!seen.length||JSON.stringify(s)!==JSON.stringify(seen[seen.length-1]))seen.push(s)
  if(s&&s.phase===2){
    if(!grabbed&&s.grab>0.05){grabbed=true;await snap('cuff-1-grab.png');await snap('cuff-1b-grab.png')}
    if(!pinned&&s.grab<=0.05){pinned=true;await wait(500);await snap('cuff-2-kneel.png')}
    if(!latched&&s.t<1.1){latched=true;await snap('cuff-3-cuffed.png')}
  }
  if(s&&s.phase===0&&seen.length>1&&grabbed)break
  await wait(250)
}
console.log('final',JSON.stringify(await ev(`(()=>{const g=window.bw.game;return {heat:g.heat,phase:g.law.cuffPhase,msg:document.querySelector('#hud')?.textContent?.slice(0,60)}})()`)))
if(logs.length)console.log('CONSOLE',logs.slice(0,8).join('\n'))
// Let the scene finish so the bust path is exercised too.
await wait(5000)
console.log('after',JSON.stringify(await ev('({heat:window.bw.game.heat,phase:window.bw.game.law.cuffPhase})')))
await rpc('Target.closeTarget',{targetId:page.id}).catch(()=>{})
process.exit(0)
