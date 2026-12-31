// Screenshot the multiplayer panel in a single headless page (see net-test.mjs).
import {spawn} from 'child_process'
import {createServer} from 'http'
import {readFile} from 'fs/promises'
import {join, extname, resolve} from 'path'
import fs from 'fs'
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const root=resolve('tools/shots/dist')
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.json':'application/json','.txt':'text/plain','.glb':'model/gltf-binary'}
const free=async s=>{for(let p=s;p<s+60;p++){const ok=await new Promise(res=>{const srv=createServer();srv.once('error',()=>res(false));srv.listen(p,'127.0.0.1',()=>srv.close(()=>res(true)))});if(ok)return p}throw new Error('no port')}
const WEB=await free(5341)
const server=createServer(async(req,res)=>{try{const u=new URL(req.url,'http://x');let p=join(root,decodeURIComponent(u.pathname));if(!p.startsWith(root)){res.writeHead(403);return res.end()}if(!extname(p))p=join(p,'index.html');const buf=await readFile(p);res.writeHead(200,{'content-type':mime[extname(p)]??'application/octet-stream','cache-control':'no-store'});res.end(buf)}catch{res.writeHead(404);res.end()}})
await new Promise(r=>server.listen(WEB,'127.0.0.1',r))
const probe=async p=>{try{return (await fetch('http://127.0.0.1:'+p+'/json/version',{signal:AbortSignal.timeout(1200)})).ok}catch{return false}}
const PORT=await free(9431)
spawn(edge,['--headless=new',`--remote-debugging-port=${PORT}`,'--user-data-dir='+`C:\\Users\\Administrator\\AppData\\Local\\Temp\\bwcdp-${PORT}`,'--no-first-run','--disable-gpu-sandbox','--window-size=1100,760','about:blank'],{stdio:'ignore',detached:true})
for(let i=0;i<60&&!await probe(PORT);i++)await wait(400)
const page=await (await fetch(`http://127.0.0.1:${PORT}/json/new?http://127.0.0.1:${WEB}/?quality=economy`,{method:'PUT'})).json()
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
let n=0;const pend=new Map()
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id)}}
const rpc=(method,params={})=>new Promise(res=>{const id=++n;pend.set(id,res);ws.send(JSON.stringify({id,method,params}))})
const ev=async expr=>{const r=await rpc('Runtime.evaluate',{expression:'(function(){try{return ('+expr+')}catch(e){return "__ERR__"+e.message}})()',awaitPromise:true,returnByValue:true});return r.result?.result?.value}
await rpc('Page.enable');await rpc('Runtime.enable')
await rpc('Emulation.setDeviceMetricsOverride',{width:1100,height:750,deviceScaleFactor:1,mobile:false})
await rpc('Page.navigate',{url:`http://127.0.0.1:${WEB}/?quality=economy`})
await rpc('Page.bringToFront').catch(()=>{})
for(let i=0;i<240;i++){if(await ev('!!(window.bwNet&&window.bw)')===true)break;await wait(600)}
await wait(2500)
await ev(`window.bwNet.ui.open()`)
await wait(900)
const shot=await rpc('Page.captureScreenshot',{format:'png'})
fs.writeFileSync('tools/shots/net-panel.png',Buffer.from(shot.result.data,'base64'))
console.log('saved tools/shots/net-panel.png, panel visible:',await ev(`!document.getElementById('netPanel').hidden`))
try{const ver=await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();const bws=new WebSocket(ver.webSocketDebuggerUrl);await new Promise(r=>{bws.onopen=r;bws.onerror=r});bws.send(JSON.stringify({id:1,method:'Browser.close'}));await wait(500)}catch{}
server.close()
process.exit(0)
