// Two-page multiplayer smoke test over headless Edge (one browser, two tabs).
// Serves tools/shots/dist (dev build), hosts a room in tab 1, joins from
// tab 2 through the real PeerJS/WebRTC path, drives around, sends chat,
// then screenshots both views. Run the dev build first:
//   NODE_ENV=development npx vite build --mode development --outDir tools/shots/dist --emptyOutDir
import {spawn} from 'child_process'
import {createServer} from 'http'
import {readFile} from 'fs/promises'
import {join, extname, resolve} from 'path'
import fs from 'fs'

const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const fail=(label,value)=>{console.log('FAIL',label,JSON.stringify(value));process.exitCode=1}

// --- static server for the dev build (own free port) ---
const root=resolve('tools/shots/dist')
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.json':'application/json','.txt':'text/plain','.glb':'model/gltf-binary'}
const freePort=async(start)=>{
  for(let p=start;p<start+80;p++){
    const ok=await new Promise(res=>{
      const s=createServer()
      s.once('error',()=>res(false))
      s.listen(p,'127.0.0.1',()=>s.close(()=>res(true)))
    })
    if(ok)return p
  }
  throw new Error('no free port')
}
const WEB=await freePort(5321)
const server=createServer(async(req,res)=>{
  try{
    const u=new URL(req.url,'http://x')
    let p=join(root,decodeURIComponent(u.pathname))
    if(!p.startsWith(root)){res.writeHead(403);return res.end()}
    if(!extname(p))p=join(p,'index.html')
    const buf=await readFile(p)
    res.writeHead(200,{'content-type':mime[extname(p)]??'application/octet-stream','cache-control':'no-store'})
    res.end(buf)
  }catch{try{res.writeHead(404);res.end('nope')}catch{res.destroy()}}
})
await new Promise(r=>server.listen(WEB,'127.0.0.1',r))
const base=`http://127.0.0.1:${WEB}/`

// --- ONE headless Edge instance, own profile/port (per AGENTS.md) ---
const probe=async p=>{try{const r=await fetch('http://127.0.0.1:'+p+'/json/version',{signal:AbortSignal.timeout(1200)});return r.ok}catch{return false}}
let PORT=0
for(let p=9417;p<9457&&!PORT;p++)if(!await probe(p))PORT=p
if(!PORT)throw new Error('no free CDP port')
const profile=`C:\\Users\\Administrator\\AppData\\Local\\Temp\\bwcdp-${PORT}-${Date.now()%100000}`
const browser=spawn(edge,['--headless=new',`--remote-debugging-port=${PORT}`,'--user-data-dir='+profile,'--no-first-run','--disable-gpu-sandbox','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--window-size=1100,760','about:blank'],{stdio:'ignore',detached:true})
for(let i=0;i<60;i++){if(await probe(PORT))break;await wait(400)}
if(!await probe(PORT))throw new Error('edge did not start')
console.log('web',base,'cdp',PORT)

const mkPage=async()=>{
  const page=await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`,{method:'PUT'})).json()
  const ws=new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
  let n=0;const pend=new Map();const logs=[]
  ws.onmessage=e=>{const m=JSON.parse(e.data)
    if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return}
    if(m.method==='Runtime.exceptionThrown')logs.push('EX '+(m.params.exceptionDetails?.exception?.description??m.params.exceptionDetails?.text))
    if(m.method==='Runtime.consoleAPICalled'&&['error','warning'].includes(m.params.type))logs.push(m.params.type.toUpperCase()+': '+m.params.args.map(a=>a.value??a.description??'').join(' ').slice(0,300))
  }
  const rpc=(method,params={})=>new Promise(res=>{const id=++n;pend.set(id,res);ws.send(JSON.stringify({id,method,params}))})
  const ev=async expr=>{const r=await rpc('Runtime.evaluate',{expression:'(function(){try{return ('+expr+')}catch(e){return "__ERR__"+e.message}})()',awaitPromise:true,returnByValue:true});return r.result?.result?.value}
  const poll=async(expr,timeout=90000)=>{const t0=Date.now();while(Date.now()-t0<timeout){const v=await ev(expr);if(v===true||(v&&v!=='__WAIT__'))return v;await wait(600)}return false}
  await rpc('Page.enable');await rpc('Runtime.enable')
  await rpc('Emulation.setDeviceMetricsOverride',{width:1100,height:750,deviceScaleFactor:1,mobile:false})
  return {page,rpc,ev,poll,logs,ws}
}
const shot=async(p,name)=>{const s=await p.rpc('Page.captureScreenshot',{format:'png'});fs.writeFileSync('tools/shots/'+name,Buffer.from(s.result.data,'base64'));console.log('shot',name)}
const key=async(p,code,down)=>{
  await p.rpc('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code,key:code.replace('Key','').toLowerCase(),windowsVirtualKeyCode:code.charCodeAt(3)})
}

const CODE='BW'+Date.now().toString(36).toUpperCase().slice(-5)
// NET_SERVER=1 runs the same flow over a local public server instead of PeerJS.
const SERVER_MODE=process.env.NET_SERVER==='1'
let netServer=null, netWsUrl=''
if(SERVER_MODE){
  const PORT2=await freePort(5431)
  netWsUrl=`ws://127.0.0.1:${PORT2}/ws`
  netServer=spawn(process.execPath,['server.mjs'],{cwd:resolve('server'),env:{...process.env,PORT:String(PORT2)},stdio:'ignore',detached:true})
  for(let i=0;i<50;i++){try{if((await fetch(`http://127.0.0.1:${PORT2}/health`)).ok)break}catch{}await wait(300)}
  console.log('local public server:',netWsUrl)
}
let ROOM=CODE
const a=await mkPage()
const b=await mkPage()
const pump=async ms=>{const end=Date.now()+ms;while(Date.now()<end){await a.rpc('Page.bringToFront').catch(()=>{});await wait(650);await b.rpc('Page.bringToFront').catch(()=>{});await wait(650)}}
try{
  // Boot sequentially: two software-GL city builds at once starve each other.
  await a.rpc('Page.navigate',{url:base+'?quality=economy'})
  await a.rpc('Page.bringToFront').catch(()=>{})
  const readyA=await a.poll('!!(window.bwNet&&window.bw)',240000)
  console.log('host booted',readyA)
  if(readyA!==true)throw new Error('host page never booted: '+a.logs.slice(0,3).join(' | '))
  await b.rpc('Page.navigate',{url:base+'?quality=economy&room='+CODE})
  await b.rpc('Page.bringToFront').catch(()=>{})
  const readyB=await b.poll('!!(window.bwNet&&window.bw)',240000)
  console.log('guest booted',readyB)
  if(readyB!==true)throw new Error('guest page never booted: '+b.logs.slice(0,3).join(' | '))
  console.log('room code',CODE,'server mode:',SERVER_MODE)
  await a.rpc('Page.bringToFront').catch(()=>{})
  if(SERVER_MODE){
    await a.ev(`window.bwNet.session.connectServer('${netWsUrl}','HostBob')`)
    const inLobby=await a.poll(`window.bwNet.session.serverConnected===true`,30000)
    console.log('host in server lobby:',inLobby)
    await a.ev(`window.bwNet.session.createPublicRoom('HostBob','Net Test Cruise')`)
    ROOM=await a.ev(`window.bwNet.session.roomCode`)
    console.log('public room ->',ROOM,'roster:',JSON.stringify(await a.ev(`window.bwNet.session.roster.map(r=>r.name)`)))
  }else{
    const hosted=await a.ev(`window.bwNet.session.createRoom('HostBob','${CODE}')`)
    console.log('createRoom ->',hosted)
  }
  const hosting=await a.poll(`window.bwNet.session.status==='hosting'`,30000)
  console.log('host status hosting:',hosting)

  await b.rpc('Page.bringToFront').catch(()=>{})
  if(SERVER_MODE){
    await b.ev(`window.bwNet.session.connectServer('${netWsUrl}','GuestAmy')`)
    await b.ev(`window.bwNet.session.joinRoom('GuestAmy','${ROOM}')`)
  }else{
    await b.ev(`window.bwNet.session.joinRoom('GuestAmy','${CODE}')`)
  }
  const joined=await b.poll(`window.bwNet.session.status==='connected'`,45000)
  console.log('guest connected:',joined)
  if(!joined)throw new Error('guest never connected; log='+b.logs.slice(0,4).join(' | '))
  await wait(1800)
  const rosterA=await a.ev(`window.bwNet.session.roster.map(r=>r.name)`)
  const rosterB=await b.ev(`window.bwNet.session.roster.map(r=>r.name)`)
  console.log('roster host:',JSON.stringify(rosterA),'guest:',JSON.stringify(rosterB))
  if(!(rosterA?.includes('GuestAmy')&&rosterB?.includes('HostBob')))fail('roster mismatch',{rosterA,rosterB})

  // Guest spawns in its car at the same start as the host: remotes should
  // appear on both sides even before anyone moves.
  await wait(2800)
  const remotesA=await a.ev(`window.bwNet.remotes.count`)
  const remotesB=await b.ev(`window.bwNet.remotes.count`)
  console.log('remotes host/guest:',remotesA,remotesB)
  if(remotesA!==1)fail('host should see 1 remote',remotesA)
  if(remotesB!==1)fail('guest should see 1 remote',remotesB)
  const peerState=await a.ev(`(()=>{const p=[...window.bwNet.remotes.peers.values()][0];return p?{mode:p.cur?.mode,kind:p.cur?.kind,x:p.cur?.x,z:p.cur?.z,vehicle:!!p.vehicle}:null})()`)
  console.log('host sees guest body:',JSON.stringify(peerState))
  if(peerState?.mode!=='car'||!peerState?.vehicle)fail('remote car/body missing',peerState)

  // Drive the guest forward; the host's copy must follow. Poll: software
  // rendering + background throttling can delay snapshots by seconds.
  const before=await a.ev(`(()=>{const p=[...window.bwNet.remotes.peers.values()][0];return p&&p.cur?{x:p.cur.x,z:p.cur.z}:null})()`)
  await b.rpc('Page.bringToFront').catch(()=>{})
  await key(b,'KeyW',true)
  let after=null,moved=0
  for(let i=0;i<28&&moved<=3;i++){
    await wait(1000)
    after=await a.ev(`(()=>{const p=[...window.bwNet.remotes.peers.values()][0];return p&&p.cur?{x:p.cur.x,z:p.cur.z,mode:p.cur.mode,speed:p.cur.speed}:null})()`)
    if(before&&after)moved=Math.hypot(after.x-before.x,after.z-before.z)
  }
  await key(b,'KeyW',false)
  console.log('guest car on host before/after:',JSON.stringify(before),JSON.stringify(after))
  console.log('guest moved metres (host view):',moved.toFixed(2))
  if(!(moved>3))fail('guest car did not move on host screen',moved)

  // Chat guest -> host.
  await b.ev(`window.bwNet.session.sendChat('hello from the guest')`)
  await wait(2000)
  const logA=await a.ev(`document.getElementById('netLog')?.textContent||''`)
  console.log('host chat log contains guest msg:',String(logA).includes('hello from the guest'))
  if(!String(logA).includes('hello from the guest'))fail('chat did not arrive at host',logA)

  // T quick-chat: guest presses T, types, sends; host must receive it.
  await b.rpc('Page.bringToFront').catch(()=>{})
  await b.rpc('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyT',key:'t',windowsVirtualKeyCode:84})
  await b.rpc('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyT',key:'t',windowsVirtualKeyCode:84})
  await wait(700)
  const quickShown=await b.ev(`!document.getElementById('netChatBar').hidden`)
  console.log('T opened quick chat on guest:',quickShown)
  if(quickShown!==true)fail('T did not open quick chat',quickShown)
  await b.rpc('Input.insertText',{text:'typed with T key'})
  await b.rpc('Input.dispatchKeyEvent',{type:'keyDown',code:'Enter',key:'Enter',windowsVirtualKeyCode:13})
  await b.rpc('Input.dispatchKeyEvent',{type:'keyUp',code:'Enter',key:'Enter',windowsVirtualKeyCode:13})
  await wait(1500)
  const logT=await a.ev(`document.getElementById('netLog')?.textContent||''`)
  console.log('host got T-chat:',String(logT).includes('typed with T key'))
  if(!String(logT).includes('typed with T key'))fail('T chat did not reach host',logT)

  // Friends: guest adds HostBob via the pause-page UI, then opens the page.
  await b.ev(`window.bwNet.ui.addFriend('HostBob')`)
  await wait(400)
  const friendsStored=await b.ev(`JSON.parse(localStorage.getItem('breakwater.net.friends')||'[]')`)
  console.log('guest friends stored:',JSON.stringify(friendsStored))
  if(!(Array.isArray(friendsStored)&&friendsStored.includes('HostBob')))fail('friend not stored',friendsStored)
  await b.ev(`window.bwNet.ui.open()`)
  await wait(1200)
  await shot(b,'net-guest-page.png')
  const friendRow=await b.ev(`document.getElementById('netFriends')?.textContent||''`)
  console.log('guest friends list shows HostBob:',String(friendRow).includes('HostBob'))
  if(!String(friendRow).includes('HostBob'))fail('friend missing from pause page list',friendRow)
  await b.ev(`window.bwNet.ui.close()`).catch(()=>{})

  await a.rpc('Page.bringToFront'); await wait(800); await shot(a,'net-host.png')
  await b.rpc('Page.bringToFront'); await wait(800); await shot(b,'net-guest.png')

  await a.ev(`window.bwNet.session.leave()`).catch(()=>{})
  await wait(1200)
  const gone=await b.ev(`window.bwNet.remotes.count`)
  console.log('guest remotes after host leave:',gone)
  if(gone!==0)fail('remotes not cleared after host left',gone)
}catch(e){
  console.log('ERROR',e.message)
  process.exitCode=1
  try{await shot(a,'net-fail-host.png')}catch{}
  try{await shot(b,'net-fail-guest.png')}catch{}
}finally{
  for(const p of [a,b]){
    try{await p.rpc('Target.closeTarget',{targetId:p.page.id})}catch{}
    console.log('logs:',p.logs.slice(0,6).join('\n')||'(clean)')
  }
  try{
    const ver=await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json()
    const ws=new WebSocket(ver.webSocketDebuggerUrl)
    await new Promise(r=>{ws.onopen=r;ws.onerror=r})
    ws.send(JSON.stringify({id:1,method:'Browser.close'}))
    await wait(600)
  }catch{}
  if(netServer)netServer.kill()
  server.close()
  console.log(process.exitCode?'NET-TEST FAILED':'NET-TEST PASSED')
  process.exit(process.exitCode||0)
}
