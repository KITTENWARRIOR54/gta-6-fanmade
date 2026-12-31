// Headless Edge CDP: sit in first person in several car kinds, photograph the
// cabin and report where the steering rim actually lands in the frame.
import {spawn} from 'child_process'
import fs from 'fs'
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const URL=process.env.BWURL||'http://127.0.0.1:5299/'
const portOf=(u)=>(u.match(/:(\d+)\//)||[,0])[1]
const tag=process.argv[2]||'pre'
const kinds=(process.argv[3]||'evsedan,truck,cabrio').split(',')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const probe=async p=>{try{const r=await fetch('http://127.0.0.1:'+p+'/json/version',{signal:AbortSignal.timeout(1500)});return r.ok}catch{return false}}
let PORT=0
for(let p=9350;p<9400&&!PORT;p++)if(await probe(p))PORT=p
if(!PORT){
  PORT=9350
  const dir='C:\\Users\\Administrator\\AppData\\Local\\Temp\\bwcdp-wheel'
  fs.rmSync(dir,{recursive:true,force:true})
  spawn(edge,['--headless=new','--remote-debugging-port=9350','--user-data-dir='+dir,'--no-first-run',
    '--disable-gpu-sandbox','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:'ignore',detached:true})
  for(let i=0;i<100;i++){if(await probe(PORT))break;await wait(400)}
  if(!await probe(PORT))throw new Error('edge did not start')
}
const page=await (await fetch('http://127.0.0.1:'+PORT+'/json/new?about:blank',{method:'PUT'})).json()
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
let n=0;const pend=new Map();const logs=[]
ws.onmessage=e=>{const m=JSON.parse(e.data)
  if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return}
  if(m.method==='Runtime.exceptionThrown')logs.push('EX '+JSON.stringify(m.params.exceptionDetails?.exception?.description??m.params.exceptionDetails?.text).slice(0,300))
}
const rpc=(method,params={})=>new Promise(res=>{const id=++n;pend.set(id,res);ws.send(JSON.stringify({id,method,params}))})
const ev=async expr=>{const r=await rpc('Runtime.evaluate',{expression:'(function(){try{return '+expr+'}catch(e){return "__ERR__"+e.message}})()',awaitPromise:true,returnByValue:true});const v=r.result?.result?.value;if(typeof v==='string'&&v.startsWith('__ERR__'))console.log('EVAL',v);return v}
await rpc('Page.enable');await rpc('Runtime.enable')
await rpc('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false})
await rpc('Page.bringToFront').catch(()=>{})
await rpc('Page.navigate',{url:URL})
const activity=async()=>{
  await rpc('Input.dispatchKeyEvent',{code:'KeyH',key:'h',windowsVirtualKeyCode:72,type:'keyDown'}).catch(()=>{})
  await rpc('Input.dispatchKeyEvent',{code:'KeyH',key:'h',windowsVirtualKeyCode:72,type:'keyUp'}).catch(()=>{})
}
// Boot needs rAF, and the sim only advances once input activity clears standby, so
// require a moving clock rather than a bare window.bw.
let running=false
for(let attempt=0;attempt<14&&!running;attempt++){
  for(let i=0;i<60;i++){if(await ev('!!(window.bw&&window.bw.view&&window.bw.game)')===true)break;await wait(500)}
  if(await ev('typeof window.bw==="undefined"')===true){await wait(1500);continue}
  await ev('window.__mark=1')
  await activity()
  const a=await ev('[window.bw.game.time,window.bw.game.ride?window.bw.game.ride.kind:null]')
  await wait(1500)
  await activity()
  const b=await ev('[window.bw.game.time,window.__mark]')
  if(Array.isArray(a)&&Array.isArray(b)&&b[1]===1&&b[0]>a[0]+.2)running=true
  else console.log('not running yet',JSON.stringify(a),JSON.stringify(b),'vis',await ev('document.visibilityState'))
  await wait(1200)
}
if(!running){console.log(logs.slice(0,12).join('\n'));throw new Error('simulation clock never advanced')}
console.log('booted, ride',await ev('window.bw.game.ride?.kind'),'loader',await ev("document.getElementById('loadTrack')?.style.width"))
await wait(2500)

// Where the rim lands on screen, measured from the live camera matrices.
const measure=`(()=>{
  const g=window.bw.game,v=window.bw.view,cam=v.camera.view,obj=v.cars.near.get(g.ride.id)
  const out={kind:g.ride.kind,fov:+cam.fov.toFixed(1),aspect:+cam.aspect.toFixed(3),pov:v.camera.carPOV}
  const V=cam.position.constructor
  const hub=new V(),tmp=new V(),rig=obj&&obj.steering
  if(!rig)return {...out,note:'no rim mesh'}
  rig.getWorldPosition(hub);hub.project(cam);out.hub=+((1-hub.y)/2).toFixed(3)
  rig.geometry.computeBoundingBox();const bb=rig.geometry.boundingBox
  const cx=(bb.min.x+bb.max.x)/2,cy=(bb.min.y+bb.max.y)/2,cz=(bb.min.z+bb.max.z)/2
  for(const [name,p] of [['top',[cx,bb.max.y,cz]],['bottom',[cx,bb.min.y,cz]],['left',[bb.min.x,cy,cz]],['right',[bb.max.x,cy,cz]]]){
    tmp.set(...p).applyMatrix4(rig.matrixWorld).project(cam)
    out[name]={y:+((1-tmp.y)/2).toFixed(3),x:+((tmp.x+1)/2).toFixed(3)}
  }
  const levers={}
  for(const [id,m] of Object.entries(obj.cockpit?obj.cockpit.levers:{})){
    m.getWorldPosition(tmp);tmp.project(cam)
    levers[id]={y:+((1-tmp.y)/2).toFixed(3),x:+((tmp.x+1)/2).toFixed(3),behind:tmp.z>1}
  }
  out.levers=levers
  return out
})()`

// Analytic geometry table for every kind, from the modules the page actually loaded.
const table=`(async()=>{
  const urls=performance.getEntriesByType('resource').map(e=>e.name)
  const find=(re)=>{const hits=urls.filter(u=>re.test(u));return hits.length?hits[hits.length-1]:'/src/'+re.source}
  const S=await import(find(/vehicle-shape/)),P=await import(find(/driver-pose/))
  const A=await import(find(/sim\\/access/)),V=await import(find(/sim\\/vehicle/))
  const D=Math.PI/180,rows=[]
  for(const kind of Object.keys(V.models)){
    const l=A.accessLayout(kind),col=S.columnPosition(kind,l)
    const eyeY=l.seatY+P.neckJoint.y+P.eyeJoint.y,eyeZ=l.seatZ+P.neckJoint.z+P.eyeJoint.z
    const t=P.steeringTilt(kind),r=P.rimRadius(kind)
    const topY=col.y+r*Math.cos(t),topZ=col.z+r*Math.sin(t)
    const a=P.torsoLean,sh={x:-l.seatX-P.shoulderJoint.x,
      y:l.seatY+P.shoulderJoint.y*Math.cos(a)-P.shoulderJoint.z*Math.sin(a),
      z:l.seatZ+P.shoulderJoint.y*Math.sin(a)+P.shoulderJoint.z*Math.cos(a)}
    rows.push({kind,above:+(col.y-l.seatY).toFixed(3),fwd:+(l.seatZ-col.z).toFixed(3),
      eye:+(Math.atan2(eyeY-col.y,col.z-eyeZ)/D).toFixed(1),top:+(Math.atan2(eyeY-topY,topZ-eyeZ)/D).toFixed(1),
      sh2hub:+Math.hypot(col.x-sh.x,col.y-sh.y,col.z-sh.z).toFixed(3),
      clash:P.seatClashes(kind,{height:0,recline:0,slide:0,tilt:0,reach:0})})
  }
  return {budget:+(P.limb.upper+P.limb.fore).toFixed(3),rows}
})()`

const analytic=await ev(table)
if(analytic&&analytic.rows){
  console.log('arm budget',analytic.budget)
  console.log('kind         hubY  hubZ  eye>hub eye>top sh->hub clash')
  for(const r of analytic.rows)console.log(r.kind.padEnd(13),String(r.above).padStart(5),String(r.fwd).padStart(6),
    String(r.eye).padStart(7),String(r.top).padStart(7),String(r.sh2hub).padStart(7),String(r.clash).padStart(6))
}
for(const kind of kinds){
  await ev(`(()=>{
    const g=window.bw.game,v=window.bw.view,old=g.ride
    const c=g.traffic.create({x:old.x,z:old.z,h:old.h},'${kind}','player')
    c.driver=null
    old.role='loose'
    g.ride=g.lastRide=c
    v.camera.returnToSeat=false;v.camera.mode=3
    return c.id
  })()`)
  await activity()
  await wait(4000)
  console.log(kind,JSON.stringify(await ev(measure)))
  const shot=await rpc('Page.captureScreenshot',{format:'png'})
  fs.writeFileSync(`tools/shots/wheel-${tag}-${kind}.png`,Buffer.from(shot.result.data,'base64'))
}
if(logs.length)console.log('CONSOLE',logs.slice(0,6).join('\n'))
await rpc('Target.closeTarget',{targetId:page.id}).catch(()=>{})
process.exit(0)
