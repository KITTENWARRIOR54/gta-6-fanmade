// Headless Edge CDP: drive the live game, hold brake + throttle, prove the
// burnout reaches the renderer (smoke plumes, rear-wheel spin) and the launch.
import {spawn} from 'child_process'
import fs from 'fs'
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const probe=async p=>{try{const r=await fetch('http://127.0.0.1:'+p+'/json/version',{signal:AbortSignal.timeout(1500)});return r.ok}catch{return false}}
let PORT=0
for(let p=9350;p<9390&&!PORT;p++)if(await probe(p))PORT=p
if(!PORT){
  const dir='C:\\Users\\Administrator\\AppData\\Local\\Temp\\bwcdp-burnout'
  PORT=9350
  spawn(edge,['--headless=new','--remote-debugging-port=9350','--user-data-dir='+dir,'--no-first-run','--disable-gpu-sandbox','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore',detached:true})
  for(let i=0;i<100;i++){if(await probe(PORT))break;await wait(400)}
  if(!await probe(PORT))throw new Error('edge did not start')
}
const page=await (await fetch('http://127.0.0.1:'+PORT+'/json/new?http://127.0.0.1:5211/',{method:'PUT'})).json()
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
let n=0;const pend=new Map()
const logs=[]
ws.onmessage=e=>{const m=JSON.parse(e.data)
  if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return}
  if(m.method==='Runtime.exceptionThrown')logs.push('EX '+JSON.stringify(m.params.exceptionDetails?.exception?.description??m.params.exceptionDetails?.text).slice(0,300))
}
const rpc=(method,params={})=>new Promise(res=>{const id=++n;pend.set(id,res);ws.send(JSON.stringify({id,method,params}))})
const ev=async expr=>{const r=await rpc('Runtime.evaluate',{expression:'(function(){try{return '+expr+'}catch(e){return "__ERR__"+e.message}})()',awaitPromise:true,returnByValue:true});const v=r.result?.result?.value;if(typeof v==='string'&&v.startsWith('__ERR__'))console.log('EVAL',v);return v}
await rpc('Page.enable');await rpc('Runtime.enable');await rpc('Page.bringToFront').catch(()=>{})
await rpc('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false})
const waitRunning=async()=>{
  // Vite can full-reload shortly after the first paint (dependency re-optimise),
  // and the sim only ticks once an input activity clears software standby. So
  // require a live clock on a page that has not reloaded underneath us.
  for(let attempt=0;attempt<12;attempt++){
    for(let i=0;i<160;i++){
      if(await ev('!!(window.bw&&window.bw.view&&window.bw.game)')===true)break
      await wait(500)
    }
    if(await ev('typeof window.bw==="undefined"')===true){await wait(1500);continue}
    await ev('window.__mark=1')
    // A no-op scroller key: any activity lifts standby without steering the car.
    await rpc('Input.dispatchKeyEvent',{code:'KeyH',key:'h',windowsVirtualKeyCode:72,type:'keyDown'})
    await rpc('Input.dispatchKeyEvent',{code:'KeyH',key:'h',windowsVirtualKeyCode:72,type:'keyUp'})
    const a=await ev('[window.bw.game.time,window.bw.game.ride?window.bw.game.ride.id:-1]')
    await wait(1200)
    const b=await ev('[window.bw.game.time,window.__mark]')
    if(Array.isArray(a)&&Array.isArray(b)&&b[1]===1&&b[0]>a[0]+.2){await wait(400);return true}
    console.log('not running yet',JSON.stringify(a),JSON.stringify(b))
    await wait(1500)
  }
  return false
}
await rpc('Page.navigate',{url:'http://127.0.0.1:5211/'})
if(!await waitRunning())throw new Error('simulation clock never advanced')
console.log('clock running, ride',await ev('window.bw.game.ride?.kind'))
const key=async(code,keyName,vk)=>{
  const base={code,key:keyName,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk}
  await rpc('Input.dispatchKeyEvent',{...base,type:'keyDown'})
  return async()=>rpc('Input.dispatchKeyEvent',{...base,type:'keyUp'})
}
const shot=async name=>{const s=await rpc('Page.captureScreenshot',{format:'png'});fs.writeFileSync('tools/shots/'+name,Buffer.from(s.result.data,'base64'))}
const peek=()=>ev(`(()=>{
  const g=window.bw.game,v=window.bw.view,c=g.ride
  if(!c)return JSON.stringify({ride:null,hero:g.hero?{x:g.hero.x,z:g.hero.z}:null,overlay:!!document.querySelector('#menu,#pause,[class*=menu]:not([hidden])')})
  const s=Math.sin(c.h),co=Math.cos(c.h)
  // newest tyre smoke, projected onto the car frame: negative forward = behind
  const ring=g.trails.clouds, tails=[],media={}
  for(let i=Math.max(0,ring.length-6);i<ring.length;i++){
    const e=ring.get(i)
    tails.push(+(((e.x-c.x)*s-(e.z-c.z)*co).toFixed(2)))
    media[e.medium]=(media[e.medium]||0)+1
  }
  const o=window.__origin
  return JSON.stringify({
    kind:c.kind,speed:+c.speed.toFixed(2),burn:+c.burn.toFixed(2),slip:+c.slip.toFixed(2),
    rearSpin:+c.rearSpin.toFixed(1),rpm:Math.round(c.rpm),throttle:+c.throttle.toFixed(2),
    steer:+c.steer.toFixed(2),bounce:+c.bounce.toFixed(3),
    brakeLight:c.brake,
    travelled:o?+Math.hypot(c.x-o.x,c.z-o.z).toFixed(2):null,
    clouds:ring.length,live:media,strips:g.trails.strips.length,tailForward:tails,
    plumes:v.effects.vapour.geo.instanceCount,
    heading:+(c.h*180/Math.PI).toFixed(0),time:+g.time.toFixed(1),hidden:document.hidden
  })
})()`)
const line=async(label)=>console.log(label.padEnd(22),await peek())
// Headless software WebGL renders at a few frames a second, so wall-clock waits
// sample a stalled sim. Capture the live Input object and step the sim by hand in
// small batches instead: the physics advances for real and the camera keeps up.
await ev(`(()=>{const g=window.bw.game;if(g.__stepped)return 1
  const o=g.step.bind(g);g.step=(i,dt)=>{g.__inp=i;g.__stepped=1;return o(i,dt)};return 1})()`)
const pump=async(frames,inp)=>{
  for(let b=0;b<frames/20;b++){
    await ev(`(()=>{const g=window.bw.game,i={...g.__inp,gas:${inp.gas?1:0},brake:${inp.brake?1:0},steer:${inp.steer??0},handbrake:false}
      for(let k=0;k<20;k++)g.step(i,1/60);return g.time})()`)
    await wait(140)
  }
}
const hold={gas:1,brake:1},lock={gas:1,brake:1,steer:1},free={gas:1,brake:0}

await wait(1500)
const drive=await ev('(()=>{const g=window.bw.game;return g.ride?g.ride.kind:(window.bw.game.say?"onfoot":"?")})()')
console.log('boot ride:',drive,'| vis',await ev('document.visibilityState'),'hidden',await ev('document.hidden'))
await pump(20,free)
await ev('(()=>{const c=window.bw.game.ride;window.__origin={x:c.x,z:c.z};return 1})()')
await line('idle')
for(const secs of [.5,1,1.5,2,2.5,3]){await pump(30,hold);await line('hold '+secs+'s')}
await shot('burnout-hold.png')
// Same pedal, now with full lock held: the car should carve a donut, not crawl off.
for(const secs of [1,2,3,4,5]){await pump(60,lock);await line('lock '+secs+'s')}
await shot('burnout-donut.png')
await pump(30,free)
await line('launch +0.5s')
await shot('burnout-launch.png')
await pump(48,free)
await line('launch +1.3s')
await pump(36,free)
await line('released')
console.log(logs.slice(0,8).join('\n')||'(no console errors)')
ws.close()
process.exit(0)
