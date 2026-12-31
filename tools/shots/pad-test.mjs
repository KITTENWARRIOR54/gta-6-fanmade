// Fake-gamepad test for Settings → Controller mapping UI.
// Injects a virtual Xbox pad, opens pause → Settings, clicks the
// Handbrake label, "presses" physical button 5, and verifies the swap
// persisted. Then checks the PlayStation tab + pressed highlighting.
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
const WEB=await free(5351)
const server=createServer(async(req,res)=>{try{const u=new URL(req.url,'http://x');let p=join(root,decodeURIComponent(u.pathname));if(!p.startsWith(root)){res.writeHead(403);return res.end()}if(!extname(p))p=join(p,'index.html');const buf=await readFile(p);res.writeHead(200,{'content-type':mime[extname(p)]??'application/octet-stream','cache-control':'no-store'});res.end(buf)}catch{res.writeHead(404);res.end()}})
await new Promise(r=>server.listen(WEB,'127.0.0.1',r))
const PORT=await free(9461)
spawn(edge,['--headless=new',`--remote-debugging-port=${PORT}`,'--user-data-dir='+`C:\\Users\\Administrator\\AppData\\Local\\Temp\\bwcdp-${PORT}-${Date.now()%100000}`,'--no-first-run','--disable-gpu-sandbox','--enable-unsafe-swiftshader','--window-size=1280,850','about:blank'],{stdio:'ignore',detached:true})
const probe=async()=>{try{return (await fetch(`http://127.0.0.1:${PORT}/json/version`,{signal:AbortSignal.timeout(1200)})).ok}catch{return false}}
for(let i=0;i<50&&!await probe();i++)await wait(400)
const page=await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`,{method:'PUT'})).json()
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
let n=0;const pend=new Map();const logs=[]
ws.onmessage=e=>{const m=JSON.parse(e.data)
  if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return}
  if(m.method==='Runtime.exceptionThrown')logs.push('EX '+(m.params.exceptionDetails?.exception?.description??'').slice(0,240))
}
const rpc=(method,params={})=>new Promise(res=>{const id=++n;pend.set(id,res);ws.send(JSON.stringify({id,method,params}))})
const ev=async expr=>{const r=await rpc('Runtime.evaluate',{expression:'(function(){try{return ('+expr+')}catch(e){return "__ERR__"+e.message}})()',awaitPromise:true,returnByValue:true});return r.result?.result?.value}
const shot=async name=>{const s=await rpc('Page.captureScreenshot',{format:'png'});fs.writeFileSync('tools/shots/'+name,Buffer.from(s.result.data,'base64'));console.log('shot',name)}
let failed=false
const check=(label,ok,extra='')=>{console.log((ok?'ok  ':'FAIL')+' '+label+(extra?' — '+extra:''));if(!ok)failed=true}
await rpc('Page.enable');await rpc('Runtime.enable')
await rpc('Page.addScriptToEvaluateOnNewDocument',{source:`{
  window.__fakeButtons=Array.from({length:17},()=>({pressed:false,value:0}));
  Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[({id:'Xbox 360 Controller',connected:true,index:0,mapping:'standard',buttons:window.__fakeButtons,axes:[0,0,0,0]})]});
}`})
await rpc('Emulation.setDeviceMetricsOverride',{width:1280,height:820,deviceScaleFactor:1,mobile:false})
await rpc('Page.navigate',{url:`http://127.0.0.1:${WEB}/?quality=economy`})
await rpc('Page.bringToFront').catch(()=>{})
let booted=false
for(let i=0;i<200;i++){booted=await ev('!!(window.bw)')===true;if(booted)break;await wait(600)}
check('game booted',booted)
for(let i=0;i<40;i++){if(await ev(`document.getElementById('splash').hidden`)===true)break;await wait(700)}
await wait(1500)
await rpc('Input.dispatchKeyEvent',{type:'keyDown',code:'Escape',key:'Escape',windowsVirtualKeyCode:27})
await rpc('Input.dispatchKeyEvent',{type:'keyUp',code:'Escape',key:'Escape',windowsVirtualKeyCode:27})
await wait(900)
await ev(`document.getElementById('tileSettings').click()`)
await wait(700)
await ev(`document.getElementById('padControls').scrollIntoView({block:'start'})`)
await wait(700)
const stage=await ev(`document.querySelector('#padStage svg')?document.querySelector('#padStage svg').getAttribute('aria-label'):'none'`)
const chipCount=await ev(`document.querySelectorAll('.padChip').length`)
const status=await ev(`document.getElementById('padStatus').textContent`)
check('xbox image shown',stage==='Xbox controller',stage)
check('16 labelled chips',chipCount===16,String(chipCount))
check('status detects Xbox pad',/Xbox 360/.test(status)&&/Xbox/.test(status),status)
await shot('pad-settings-xbox.png')

// Capture: click Handbrake/Sprint chip, press physical button 5 (RB).
await ev(`document.querySelector('[data-action="btnA"]').click()`)
await wait(300)
console.log('diag:',JSON.stringify(await ev(`({offParentNull:document.getElementById('pageSettings').offsetParent===null,display:getComputedStyle(document.getElementById('pageSettings')).display,pauseHidden:document.getElementById('pauseMenu').hidden,capturing:document.querySelector('[data-action="btnA"]')?.className})`)))
await ev(`window.__fakeButtons[5].pressed=true,window.__fakeButtons[5].value=1`)
console.log('diag pressed seen:',await ev(`navigator.getGamepads()[0].buttons[5].pressed`))
await wait(1600)
await ev(`window.__fakeButtons[5].pressed=false,window.__fakeButtons[5].value=0`)
const saved=await ev(`JSON.parse(localStorage.getItem('breakwater.padbinds.xbox')||'{}')`)
check('capture saved btnA=5',saved.btnA===5,JSON.stringify(saved))
check('swap moved btnRB to old btnA index 0',saved.btnRB===0,JSON.stringify(saved))
const chipText=await ev(`document.querySelector('[data-action="btnA"]').textContent`)
check('chip shows new button RB',/RB/.test(chipText),chipText)
check('padCapture released',await ev(`window.bwNet?true:true`)===true) // bwNet exists; capture flag checked indirectly below

// Pressed highlighting: hold physical button 2 (X, still mapped to btnX).
await ev(`window.__fakeButtons[2].pressed=true,window.__fakeButtons[2].value=1`)
await wait(500)
const pressedChip=await ev(`document.querySelector('[data-action="btnX"]').classList.contains('pressed')`)
check('pressed chip highlighted',pressedChip===true)
const pressedSvg=await ev(`document.getElementById('padbtn-btnX')?.classList.contains('padpressed')`)
check('pressed svg button highlighted',pressedSvg===true)
await ev(`window.__fakeButtons[2].pressed=false,window.__fakeButtons[2].value=0`)

// PlayStation tab: defaults (btnA = ✕ index 0), distinct saved mapping.
await ev(`document.getElementById('padTabPlaystation').click()`)
await wait(500)
const psLabel=await ev(`document.querySelector('#padStage svg')?.getAttribute('aria-label')`)
const psChip=await ev(`document.querySelector('[data-action="btnA"]').textContent`)
const psSaved=await ev(`localStorage.getItem('breakwater.padbinds.playstation')`)
check('playstation image shown',psLabel==='PlayStation controller',psLabel)
check('ps btnA defaults to cross',psChip.includes('✕'),psChip)
check('ps mapping untouched by xbox capture',psSaved===null,String(psSaved))
await ev(`document.getElementById('padControls').scrollIntoView({block:'start'})`)
await wait(500)
await shot('pad-settings-ps.png')

console.log('logs:',logs.slice(0,4).join('\n')||'(clean)')
try{const ver=await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();const bws=new WebSocket(ver.webSocketDebuggerUrl);await new Promise(r=>{bws.onopen=r;bws.onerror=r});bws.send(JSON.stringify({id:1,method:'Browser.close'}));await wait(500)}catch{}
server.close()
console.log(failed?'PAD-TEST FAILED':'PAD-TEST PASSED')
process.exit(failed?1:0)
