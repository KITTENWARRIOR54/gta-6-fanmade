// Load the deployed github.io site headless; verify boot + assets under the repo subpath.
import {spawn} from 'child_process'
import {createServer} from 'http'
import fs from 'fs'
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const target=process.argv[2]||'https://kittenwarrior54.github.io/gta-6-fanmade/'
const probe=async p=>{try{return (await fetch('http://127.0.0.1:'+p+'/json/version',{signal:AbortSignal.timeout(1200)})).ok}catch{return false}}
const free=async s=>{for(let p=s;p<s+60;p++){const ok=await new Promise(res=>{const srv=createServer();srv.once('error',()=>res(false));srv.listen(p,'127.0.0.1',()=>srv.close(()=>res(true)))});if(ok)return p}throw new Error('no port')}
const PORT=await free(9451)
spawn(edge,['--headless=new',`--remote-debugging-port=${PORT}`,'--user-data-dir='+`C:\\Users\\Administrator\\AppData\\Local\\Temp\\bwcdp-${PORT}-${Date.now()%100000}`,'--no-first-run','--disable-gpu-sandbox','--enable-unsafe-swiftshader','--window-size=1100,760','about:blank'],{stdio:'ignore',detached:true})
for(let i=0;i<50&&!await probe(PORT);i++)await wait(400)
const page=await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`,{method:'PUT'})).json()
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
let n=0;const pend=new Map();const logs=[]
ws.onmessage=e=>{const m=JSON.parse(e.data)
  if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return}
  if(m.method==='Runtime.exceptionThrown')logs.push('EX '+(m.params.exceptionDetails?.exception?.description??m.params.exceptionDetails?.text))
  if(m.method==='Network.loadingFailed')logs.push('NETFAIL '+JSON.stringify(m.params).slice(0,220))
  if(m.method==='Network.responseReceived'&&m.params.response.status>=400)logs.push('HTTP '+m.params.response.status+' '+m.params.response.url)
}
const rpc=(method,params={})=>new Promise(res=>{const id=++n;pend.set(id,res);ws.send(JSON.stringify({id,method,params}))})
const ev=async expr=>{const r=await rpc('Runtime.evaluate',{expression:'(function(){try{return ('+expr+')}catch(e){return "__ERR__"+e.message}})()',awaitPromise:true,returnByValue:true});return r.result?.result?.value}
await rpc('Page.enable');await rpc('Runtime.enable');await rpc('Network.enable')
const MOBILE=process.env.LIVE_MOBILE==='1'
if(MOBILE){
  await rpc('Emulation.setUserAgentOverride',{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',platform:'iPhone',mobile:true})
  await rpc('Emulation.setDeviceMetricsOverride',{width:390,height:780,deviceScaleFactor:2,mobile:true})
  await rpc('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5})
}else{
  await rpc('Emulation.setDeviceMetricsOverride',{width:1100,height:750,deviceScaleFactor:1,mobile:false})
}
const qParam=process.env.LIVE_QUALITY??(MOBILE?'':'quality=economy')
await rpc('Page.navigate',{url:target+(qParam?(target.includes('?')?'&':'?')+qParam:'')})
await rpc('Page.bringToFront').catch(()=>{})
let booted=false
for(let i=0;i<80;i++){
  booted=await ev(`document.getElementById('splash')?.hidden===true||document.getElementById('splash')?.classList.contains('dismiss')`)===true
  if(booted)break
  await wait(800)
}
await wait(2500)
const shot=await rpc('Page.captureScreenshot',{format:'png'})
fs.writeFileSync(MOBILE?'tools/shots/net-live-mobile.png':'tools/shots/net-live.png',Buffer.from(shot.result.data,'base64'))
console.log('target:',target,'mobile:',MOBILE)
console.log('splash dismissed (game booted):',booted)
console.log('canvas:',await ev(`(()=>{const c=document.getElementById('world');return c?c.width+'x'+c.height+' onlineBtn='+!!document.getElementById('netBtn'):null})()`))
console.log('quality (dev builds):',await ev(`window.bw?window.bw.view.quality.level+' finishActive='+window.bw.view.finish.active:'n/a (prod)'`))
console.log('problems:',logs.filter(l=>l.startsWith('HTTP')||l.startsWith('NETFAIL')||l.startsWith('EX')).slice(0,12).join('\n')||'(none)')
try{const ver=await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();const bws=new WebSocket(ver.webSocketDebuggerUrl);await new Promise(r=>{bws.onopen=r;bws.onerror=r});bws.send(JSON.stringify({id:1,method:'Browser.close'}));await wait(500)}catch{}
console.log(booted?'LIVE-CHECK PASSED':'LIVE-CHECK FAILED')
process.exit(booted?0:1)
