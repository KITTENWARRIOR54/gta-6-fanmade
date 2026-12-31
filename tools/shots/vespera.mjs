// Vespera remake verification: heights probe + teleported street shots.
// Own headless Edge on a free port (never reuses another session's browser).
import {spawn} from 'child_process'
import fs from 'fs'
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const probe=async p=>{try{const r=await fetch('http://127.0.0.1:'+p+'/json/version',{signal:AbortSignal.timeout(1200)});return r.ok}catch{return false}}
let PORT=0
for(let p=9417;p<9450&&!PORT;p++)if(!await probe(p))PORT=p
if(!PORT)throw new Error('no free CDP port')
const dir='C:\\Users\\Administrator\\AppData\\Local\\Temp\\bwcdp-'+PORT
const child=spawn(edge,['--headless=new','--remote-debugging-port='+PORT,'--user-data-dir='+dir,'--no-first-run','--disable-gpu-sandbox','about:blank'],{stdio:'ignore',detached:true})
child.unref()
for(let i=0;i<60;i++){if(await probe(PORT))break;await wait(400)}
if(!await probe(PORT))throw new Error('edge did not start on '+PORT)
const page=await (await fetch('http://127.0.0.1:'+PORT+'/json/new?http://127.0.0.1:5299/',{method:'PUT'})).json()
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
let n=0;const pend=new Map();const logs=[]
ws.onmessage=e=>{const m=JSON.parse(e.data)
  if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return}
  if(m.method==='Runtime.exceptionThrown')logs.push('EX '+JSON.stringify(m.params.exceptionDetails?.exception?.description??m.params.exceptionDetails?.text).slice(0,400))
  if(m.method==='Runtime.consoleAPICalled'&&['error','warning'].includes(m.params.type))logs.push(m.params.type.toUpperCase()+': '+m.params.args.map(a=>a.value??a.description??a.type).join(' ').slice(0,300))
}
const rpc=(method,params={})=>new Promise(res=>{const id=++n;pend.set(id,res);ws.send(JSON.stringify({id,method,params}))})
const ev=async expr=>{const r=await rpc('Runtime.evaluate',{expression:'(function(){try{return '+expr+'}catch(e){return "__ERR__"+e.message}})()',awaitPromise:true,returnByValue:true});const v=r.result?.result?.value;if(typeof v==='string'&&v.startsWith('__ERR__'))console.log('EVAL',v);return v}
await rpc('Page.enable');await rpc('Runtime.enable')
await rpc('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false})
await rpc('Page.navigate',{url:'http://127.0.0.1:5299/'})
let ready=false
for(let i=0;i<240;i++){ready=await ev('!!(window.bw&&window.bw.game)');if(ready===true)break;await wait(500)}
if(ready!==true){
  console.log('BOOT FAIL',JSON.stringify(await ev(`document.getElementById('status')&&document.getElementById('status').textContent`)))
  console.log(logs.slice(0,14).join('\n')||'(no console errors)')
  const shot=await rpc('Page.captureScreenshot',{format:'png'})
  fs.writeFileSync('tools/shots/vesp-fail.png',Buffer.from(shot.result.data,'base64'))
  await browserClose()
  process.exit(1)
}
await wait(5000)
const heights=await ev(`(()=>{const c=window.bw.game.city;const g=(x,z)=>Math.round(c.ground({x,z})*100)/100;
  const b=c.buildings.find(b=>b.y>10);
  return {hillTop:g(896,-430),hillMid:g(896,-376),hillLow:g(896,-250),ncWest:g(296,-430),ncEast:g(1028,-430),
  bridge:g(488,-430),bridge2:g(488,37),canyon:g(672,37),footDeck:g(296,120),footRamp:g(284.4,109),spawn:g(2.55,120),
  sidewalkHill:g(886.7,-376),hillBuilding:b?{x:Math.round(b.x),z:Math.round(b.z),y:Math.round(b.y*10)/10,ground:g(b.x,b.z)}:null,
  cars:window.bw.game.city==null?0:document.title}})()`)
console.log('HEIGHTS',JSON.stringify(heights))
const snap=async name=>{
  await wait(2400)
  const shot=await rpc('Page.captureScreenshot',{format:'png'})
  fs.writeFileSync('tools/shots/'+name+'.png',Buffer.from(shot.result.data,'base64'))
  console.log('saved',name)
}
await snap('vesp-spawn')
const shots=[
  ['vesp-canyon',672,-120,Math.PI],
  ['vesp-canyon-x',630,37,Math.PI/2],
  ['vesp-hill-up',896,-300,0],
  ['vesp-hill-down',896,-430,Math.PI],
  ['vesp-footbridge',296,175,0],
  ['vesp-junction',672,120,0],
]
for(const [name,px,pz,ph] of shots){
  await ev(`(()=>{const g=window.bw.game;const c=g.ride;if(c){c.x=${px};c.z=${pz};c.h=${ph};c.vx=0;c.vz=0;c.speed=0}
    g.hero.x=${px};g.hero.z=${pz};g.hero.h=${ph};return 1})()`)
  await snap(name)
  const carY=await ev(`(()=>{const g=window.bw.game,c=g.ride||g.hero;return {x:Math.round(c.x),z:Math.round(c.z),y:Math.round((c.y||0)*100)/100,ground:Math.round(g.city.ground(c)*100)/100}})()`)
  console.log(name,'car',JSON.stringify(carY))
}
// Night + rain pass over the canyon: N cycles time of day, T toggles rain.
await ev(`(()=>{const g=window.bw.game;const c=g.ride;if(c){c.x=672;c.z=-120;c.h=Math.PI;c.vx=0;c.vz=0;c.speed=0}g.hero.x=672;g.hero.z=-120;g.hero.h=Math.PI;return 1})()`)
for(let i=0;i<3;i++){await rpc('Input.dispatchKeyEvent',{type:'keyDown',key:'n',code:'KeyN',windowsVirtualKeyCode:78});await rpc('Input.dispatchKeyEvent',{type:'keyUp',key:'n',code:'KeyN',windowsVirtualKeyCode:78});await wait(700)}
await rpc('Input.dispatchKeyEvent',{type:'keyDown',key:'t',code:'KeyT',windowsVirtualKeyCode:84});await rpc('Input.dispatchKeyEvent',{type:'keyUp',key:'t',code:'KeyT',windowsVirtualKeyCode:84})
await snap('vesp-night')
console.log('LOGS',logs.slice(0,10).join(' | ')||'(clean)')
await rpc('Target.closeTarget',{targetId:page.id}).catch(()=>{})
async function browserClose(){
  try{
    const ver=await (await fetch('http://127.0.0.1:'+PORT+'/json/version')).json()
    const bws=new WebSocket(ver.webSocketDebuggerUrl)
    await new Promise((r,j)=>{bws.onopen=r;bws.onerror=j})
    bws.send(JSON.stringify({id:1,method:'Browser.close'}))
    await wait(600)
  }catch{}
}
await browserClose()
console.log('browser closed on port',PORT)
process.exit(0)
