// Floating-car reproduction: boot dev build, measure every auto's height
// error (car.y vs ground at its centre, with and without height hint),
// list the worst offenders, screenshot the worst one up close.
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
const WEB=await free(5391)
const server=createServer(async(req,res)=>{try{const u=new URL(req.url,'http://x');let p=join(root,decodeURIComponent(u.pathname));if(!p.startsWith(root)){res.writeHead(403);return res.end()}if(!extname(p))p=join(p,'index.html');const buf=await readFile(p);res.writeHead(200,{'content-type':mime[extname(p)]??'application/octet-stream','cache-control':'no-store'});res.end(buf)}catch{res.writeHead(404);res.end()}})
await new Promise(r=>server.listen(WEB,'127.0.0.1',r))
const PORT=await free(9491)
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
await rpc('Page.enable');await rpc('Runtime.enable')
await rpc('Emulation.setDeviceMetricsOverride',{width:1280,height:820,deviceScaleFactor:1,mobile:false})
await rpc('Page.navigate',{url:`http://127.0.0.1:${WEB}/?quality=economy`})
await rpc('Page.bringToFront').catch(()=>{})
let booted=false
for(let i=0;i<240;i++){booted=await ev('!!(window.bw)')===true;if(booted)break;await wait(600)}
console.log('booted',booted)
for(let i=0;i<40;i++){if(await ev(`document.getElementById('splash').hidden`)===true)break;await wait(700)}
await wait(6000)
const report=await ev(`(()=>{
  const g=window.bw.game
  const r2=v=>Math.round(v*100)/100
  const rows=g.autos.map(c=>({
    id:c.id,role:c.role,kind:c.kind,
    x:Math.round(c.x),z:Math.round(c.z),y:r2(c.y),
    gNoHint:r2(g.city.ground({x:c.x,z:c.z})),
    gHint:r2(g.city.ground(c)),
    pitch:r2(c.pitch),roll:r2(c.roll),
  })).map(r=>({...r,err:r2(r.y-r.gNoHint),errHint:r2(r.y-r.gHint)}))
  const bad=rows.filter(r=>Math.abs(r.err)>.3).sort((a,b)=>Math.abs(b.err)-Math.abs(a.err))
  // Per-wheel contact error: tyre bottom (c.y + wheelY) vs ground at each wheel.
  const wheelRows=g.autos.map(c=>{
    const hw=c.model.wheelbase*.5,track=c.model.width*.5-c.model.radius*.322
    const s=Math.sin(c.h),co=Math.cos(c.h)
    let worst=0,wi=-1
    for(let i=0;i<4;i++){
      const side=i<2?-1:1,axle=(i&1)?hw:-hw
      const wx=c.x+side*track*co-axle*s,wz=c.z+side*track*s+axle*co
      const e=(c.y+(c.wheelY[i]??0))-g.city.ground({x:wx,z:wz})
      if(Math.abs(e)>Math.abs(worst)){worst=e;wi=i}
    }
    return {id:c.id,role:c.role,kind:c.kind,x:Math.round(c.x),z:Math.round(c.z),y:r2(c.y),pitch:r2(c.pitch),wheel:wi,wheelErr:r2(worst)}
  }).filter(r=>Math.abs(r.wheelErr)>.18).sort((a,b)=>Math.abs(b.wheelErr)-Math.abs(a.wheelErr))
  return {total:rows.length,bad:bad.length,worst:bad.slice(0,15),playerErr:rows.find(r=>r.role==='player'),wheelBad:wheelRows.length,wheelWorst:wheelRows.slice(0,15)}
})()`)
console.log('total autos:',report?.total,'floating/sunk (>0.3m):',report?.bad)
console.log('player car:',JSON.stringify(report?.playerErr))
for(const r of report?.worst??[])console.log(' BAD',JSON.stringify(r))
console.log('wheel hover/sink >0.18m:',report?.wheelBad)
for(const r of report?.wheelWorst??[])console.log(' WHEEL',JSON.stringify(r))
const elevated=await ev(`(()=>{
  const g=window.bw.game
  return g.autos.filter(c=>c.y>1).map(c=>({id:c.id,role:c.role,kind:c.kind,x:Math.round(c.x),z:Math.round(c.z),y:Math.round(c.y*100)/100,dist:Math.round(Math.hypot(c.x-g.p.x,c.z-g.p.z))})).sort((a,b)=>a.dist-b.dist).slice(0,12)
})()`)
console.log('elevated cars (y>1):',JSON.stringify(elevated))

// Screenshot the worst offender (or nearest elevated car): stand hero beside it.
const targetId=report?.wheelWorst?.[0]?.id??report?.worst?.[0]?.id??elevated?.[0]?.id
if(targetId){
  await ev(`(()=>{
    const g=window.bw.game
    const car=g.autos.find(c=>c.id===${targetId})
    if(!car)return 'nocar'
    g.ride=null
    const hx=car.x+4.5*Math.cos(car.h),hz=car.z+4.5*Math.sin(car.h)
    Object.assign(g.hero,{x:hx,y:0,z:hz,h:Math.atan2(car.x-hx,car.z-hz),vy:0,speed:0,swimming:false,grounded:true})
    g.hero.y=g.city.ground(g.hero)
    window.bw.view.camera.yaw=g.hero.h
    return 'ok'
  })()`)
  await wait(2200)
  await shot('float-car.png')
}
console.log('errors:',logs.slice(0,3).join('\n')||'(clean)')
try{const ver=await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();const bws=new WebSocket(ver.webSocketDebuggerUrl);await new Promise(r=>{bws.onopen=r;bws.onerror=r});bws.send(JSON.stringify({id:1,method:'Browser.close'}));await wait(500)}catch{}
server.close()
process.exit(0)
