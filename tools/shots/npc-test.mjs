// NPC rig visual test: boot dev build, screenshot spawn crowd, then place
// the player on foot beside the nearest walker for a close-up. Asserts
// pooled rigs engaged (rigSlots>0, some visible) with no page errors.
import {spawn} from 'child_process'
import {createServer} from 'http'
import {readFile} from 'fs/promises'
import {join, extname, resolve} from 'path'
import fs from 'fs'
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const root=resolve('tools/shots/dist')
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.json':'application/json','.txt':'text/plain','.glb':'model/gltf-binary'}
const free=async s=>{for(let p=s;p<s+70;p++){const ok=await new Promise(res=>{const srv=createServer();srv.once('error',()=>res(false));srv.listen(p,'127.0.0.1',()=>srv.close(()=>res(true)))});if(ok)return p}throw new Error('no port')}
const WEB=await free(5381)
const server=createServer(async(req,res)=>{try{const u=new URL(req.url,'http://x');let p=join(root,decodeURIComponent(u.pathname));if(!p.startsWith(root)){res.writeHead(403);return res.end()}if(!extname(p))p=join(p,'index.html');const buf=await readFile(p);res.writeHead(200,{'content-type':mime[extname(p)]??'application/octet-stream','cache-control':'no-store'});res.end(buf)}catch{res.writeHead(404);res.end()}})
await new Promise(r=>server.listen(WEB,'127.0.0.1',r))
const PORT=await free(9481)
spawn(edge,['--headless=new',`--remote-debugging-port=${PORT}`,'--user-data-dir='+`C:\\Users\\Administrator\\AppData\\Local\\Temp\\bwcdp-${PORT}-${Date.now()%100000}`,'--no-first-run','--disable-gpu-sandbox','--enable-unsafe-swiftshader','--window-size=1280,850','about:blank'],{stdio:'ignore',detached:true})
const probe=async()=>{try{return (await fetch(`http://127.0.0.1:${PORT}/json/version`,{signal:AbortSignal.timeout(1200)})).ok}catch{return false}}
for(let i=0;i<50&&!await probe();i++)await wait(400)
const page=await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`,{method:'PUT'})).json()
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
let n=0;const pend=new Map();const logs=[]
ws.onmessage=e=>{const m=JSON.parse(e.data)
  if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return}
  if(m.method==='Runtime.exceptionThrown')logs.push('EX '+(m.params.exceptionDetails?.exception?.description??'').slice(0,300))
}
const rpc=(method,params={})=>new Promise(res=>{const id=++n;pend.set(id,res);ws.send(JSON.stringify({id,method,params}))})
const ev=async expr=>{const r=await rpc('Runtime.evaluate',{expression:'(function(){try{return ('+expr+')}catch(e){return "__ERR__"+e.message}})()',awaitPromise:true,returnByValue:true});return r.result?.result?.value}
const shot=async name=>{const s=await rpc('Page.captureScreenshot',{format:'png'});fs.writeFileSync('tools/shots/'+name,Buffer.from(s.result.data,'base64'));console.log('shot',name)}
let failed=false
const check=(label,ok,extra='')=>{console.log((ok?'ok  ':'FAIL')+' '+label+(extra?' — '+String(extra).slice(0,140):''));if(!ok)failed=true}
await rpc('Page.enable');await rpc('Runtime.enable')
await rpc('Emulation.setDeviceMetricsOverride',{width:1280,height:820,deviceScaleFactor:1,mobile:false})
await rpc('Page.navigate',{url:`http://127.0.0.1:${WEB}/?quality=economy`})
await rpc('Page.bringToFront').catch(()=>{})
let booted=false
for(let i=0;i<240;i++){booted=await ev('!!(window.bw)')===true;if(booted)break;await wait(600)}
check('game booted',booted)
for(let i=0;i<40;i++){if(await ev(`document.getElementById('splash').hidden`)===true)break;await wait(700)}
await wait(3000)
await shot('npc-spawn.png')
const rigInfo=await ev(`(()=>{const p=window.bw.view.people;return {slots:p.rigSlots.length,visible:p.rigSlots.filter(r=>r.mesh.root.visible).length,assigned:p.rigWalker.size}})()`)
console.log('rigs at spawn:',JSON.stringify(rigInfo))
check('rigs created at spawn',rigInfo?.slots>0,JSON.stringify(rigInfo))

// Close-up: stand the hero on foot beside the nearest walking NPC.
const placed=await ev(`(()=>{
  const g=window.bw.game
  let best=null,bd=1e12
  for(const a of g.crowd.people){
    if(a.hidden!==undefined||a.act?.kind==='rest')continue
    const d=(a.x-g.hero.x)**2+(a.z-g.hero.z)**2
    if(d<bd){bd=d;best=a}
  }
  if(!best)return 'none'
  g.ride=null
  Object.assign(g.hero,{x:best.x+1.6*Math.cos(best.h),y:0,z:best.z+1.6*Math.sin(best.h),h:Math.atan2(best.x-(best.x+1.6*Math.cos(best.h)),best.z-(best.z+1.6*Math.sin(best.h))),vy:0,speed:0,swimming:false,grounded:true})
  g.hero.y=g.city.ground(g.hero)
  window.bw.view.camera.yaw=g.hero.h
  return {x:best.x,z:best.z,seed:best.seed}
})()`)
console.log('placed beside walker:',JSON.stringify(placed))
await wait(2600)
await shot('npc-closeup.png')
const rigInfo2=await ev(`(()=>{const p=window.bw.view.people;return {slots:p.rigSlots.length,visible:p.rigSlots.filter(r=>r.mesh.root.visible).length,assigned:p.rigWalker.size}})()`)
console.log('rigs closeup:',JSON.stringify(rigInfo2))
check('rig visible in closeup',rigInfo2?.visible>0,JSON.stringify(rigInfo2))
check('no page errors',logs.length===0,logs.slice(0,3).join(' | '))
try{const ver=await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();const bws=new WebSocket(ver.webSocketDebuggerUrl);await new Promise(r=>{bws.onopen=r;bws.onerror=r});bws.send(JSON.stringify({id:1,method:'Browser.close'}));await wait(500)}catch{}
server.close()
console.log(failed?'NPC-TEST FAILED':'NPC-TEST PASSED')
process.exit(failed?1:0)
