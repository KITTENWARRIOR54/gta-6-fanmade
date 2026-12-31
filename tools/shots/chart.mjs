// Headless Edge CDP: open the pause menu, promote the map node, and capture
// the rebuilt chart at overview, zoomed and hovered so the cartography can be
// inspected without a visible browser.
import {spawn} from 'child_process'
import fs from 'fs'
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const URL='http://127.0.0.1:5233/'
const PORT=9367
const DIR='C:\\Users\\Administrator\\AppData\\Local\\Temp\\bwcdp-chart'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const probe=async()=>{try{const r=await fetch('http://127.0.0.1:'+PORT+'/json/version',{signal:AbortSignal.timeout(1500)});return r.ok}catch{return false}}
if(!await probe()){
  fs.rmSync(DIR,{recursive:true,force:true})
  spawn(edge,['--headless=new','--remote-debugging-port='+PORT,'--user-data-dir='+DIR,'--no-first-run',
    '--disable-gpu-sandbox','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore',detached:true})
  for(let i=0;i<80&&!await probe();i++)await wait(400)
}
if(!await probe())throw new Error('edge did not start')
const page=await (await fetch('http://127.0.0.1:'+PORT+'/json/new?'+encodeURIComponent(URL),{method:'PUT'})).json()
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
let n=0;const pend=new Map();const errors=[]
ws.onmessage=e=>{
  const m=JSON.parse(e.data)
  if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return}
  if(m.method==='Runtime.exceptionThrown')errors.push('EX '+JSON.stringify(m.params.exceptionDetails?.exception?.description??m.params.exceptionDetails?.text).slice(0,400))
}
const rpc=(method,params={})=>new Promise(res=>{const id=++n;pend.set(id,res);ws.send(JSON.stringify({id,method,params}))})
const ev=async expr=>{
  const r=await rpc('Runtime.evaluate',{expression:'(function(){try{return '+expr+'}catch(e){return "__ERR__"+e.message}})()',awaitPromise:true,returnByValue:true})
  const v=r.result?.result?.value
  if(typeof v==='string'&&v.startsWith('__ERR__'))console.log('EVAL',v)
  return v
}
await rpc('Page.enable');await rpc('Runtime.enable')
await rpc('Page.bringToFront').catch(()=>{})
await rpc('Emulation.setDeviceMetricsOverride',{width:1600,height:900,deviceScaleFactor:1,mobile:false})
for(let i=0;i<160;i++){if(await ev('!!(window.bw&&window.bw.game&&window.bw.view)')===true)break;await wait(500)}
if(await ev('typeof window.bw==="undefined"')===true)throw new Error('game never booted')
// The chart only redraws on a gesture or a menu change, so keep the page
// ticking before and after each capture.
const pump=async ms=>{const t=await ev('window.bw.game.time');await wait(ms);return (await ev('window.bw.game.time'))>t}
await pump(1500)
const key=async(code,vk)=>{
  const base={code,key:code.replace('Key',''),windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk}
  await rpc('Input.dispatchKeyEvent',{...base,type:'keyDown'})
  await rpc('Input.dispatchKeyEvent',{...base,type:'keyUp'})
}
const box=async sel=>ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height]})()`)
const click=async(x,y)=>{
  for(const type of ['mousePressed','mouseReleased'])
    await rpc('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1,buttons:type==='mousePressed'?1:0})
}
const shot=async name=>{
  const s=await rpc('Page.captureScreenshot',{format:'png'})
  fs.writeFileSync('tools/shots/'+name,Buffer.from(s.result.data,'base64'))
  console.log('wrote',name)
}
await key('Escape',27)
await pump(1800)
console.log('paused',await ev('document.getElementById("pauseMenu").hidden===false'))
await shot('chart-tiles.png')
const tile=await box('#tileMap')
console.log('tile',tile)
await click(tile[0]+tile[2]*.5,tile[1]+tile[3]*.5)
await pump(1600)
console.log('page',await ev('document.getElementById("pauseMenu").dataset.page'))
await shot('chart-overview.png')
const inBtn=await box('#chartIn')
await click(inBtn[0]+inBtn[2]*.5,inBtn[1]+inBtn[3]*.5)
await pump(900)
await click(inBtn[0]+inBtn[2]*.5,inBtn[1]+inBtn[3]*.5)
await pump(1400)
await shot('chart-zoom.png')
const home=await box('#chartHome')
await click(home[0]+home[2]*.5,home[1]+home[3]*.5)
await pump(1400)
await shot('chart-locate.png')
console.log('pins',await ev('window.bw.game?document.title&&""+document.querySelectorAll("#chart").length:""'))
console.log('state',await ev('JSON.stringify({page:document.getElementById("pauseMenu").dataset.page,factor:Math.round(window.bw.hud?0:1)})'))
console.log('errors',errors.length?errors.join('\n'):'none')
await rpc('Browser.close').catch(()=>{})
