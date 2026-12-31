// Console-browser detection test: spoofs UA + GPU renderer string, then
// checks the auto tier / unsupported message. Cases: PS4 (early message),
// Xbox One (early message), Xbox Series on real GPU (performance),
// Xbox Series on WARP software renderer (economy).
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
const WEB=await free(5371)
const server=createServer(async(req,res)=>{try{const u=new URL(req.url,'http://x');let p=join(root,decodeURIComponent(u.pathname));if(!p.startsWith(root)){res.writeHead(403);return res.end()}if(!extname(p))p=join(p,'index.html');const buf=await readFile(p);res.writeHead(200,{'content-type':mime[extname(p)]??'application/octet-stream','cache-control':'no-store'});res.end(buf)}catch{res.writeHead(404);res.end()}})
await new Promise(r=>server.listen(WEB,'127.0.0.1',r))
const PORT=await free(9471)
spawn(edge,['--headless=new',`--remote-debugging-port=${PORT}`,'--user-data-dir='+`C:\\Users\\Administrator\\AppData\\Local\\Temp\\bwcdp-${PORT}-${Date.now()%100000}`,'--no-first-run','--disable-gpu-sandbox','--enable-unsafe-swiftshader','--window-size=1280,850','about:blank'],{stdio:'ignore',detached:true})
const probe=async()=>{try{return (await fetch(`http://127.0.0.1:${PORT}/json/version`,{signal:AbortSignal.timeout(1200)})).ok}catch{return false}}
for(let i=0;i<50&&!await probe();i++)await wait(400)
const page=await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`,{method:'PUT'})).json()
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
let n=0;const pend=new Map()
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id)}}
const rpc=(method,params={})=>new Promise(res=>{const id=++n;pend.set(id,res);ws.send(JSON.stringify({id,method,params}))})
const ev=async expr=>{const r=await rpc('Runtime.evaluate',{expression:'(function(){try{return ('+expr+')}catch(e){return "__ERR__"+e.message}})()',awaitPromise:true,returnByValue:true});return r.result?.result?.value}
let failed=false
const check=(label,ok,extra='')=>{console.log((ok?'ok  ':'FAIL')+' '+label+(extra?' — '+String(extra).slice(0,120):''));if(!ok)failed=true}
await rpc('Page.enable');await rpc('Runtime.enable')
await rpc('Page.addScriptToEvaluateOnNewDocument',{source:`{
  window.__gpuStr=new URLSearchParams(location.search).get('__gpu')||'unknown gpu';
  const extObj={UNMASKED_VENDOR_WEBGL:37445,UNMASKED_RENDERER_WEBGL:37446};
  for(const C of [window.WebGL2RenderingContext,window.WebGLRenderingContext]){
    if(!C)continue;
    const gp=C.prototype.getParameter;
    C.prototype.getParameter=function(p){if(p===37446)return window.__gpuStr;if(p===37445)return 'vendor';return gp.call(this,p)};
    const ge=C.prototype.getExtension;
    C.prototype.getExtension=function(name){if(name==='WEBGL_debug_renderer_info')return extObj;return ge.call(this,name)};
  }
}`})
await rpc('Emulation.setDeviceMetricsOverride',{width:1280,height:820,deviceScaleFactor:1,mobile:false})
const base=`http://127.0.0.1:${WEB}/`

async function runCase(label, ua, gpu, expect){
  await rpc('Emulation.setUserAgentOverride',{userAgent:ua})
  await rpc('Page.navigate',{url:base+'?__gpu='+encodeURIComponent(gpu)})
  await rpc('Page.bringToFront').catch(()=>{})
  if(expect.message){
    let text=''
    for(let i=0;i<40;i++){text=await ev(`document.getElementById('status')?.textContent||''`);if(String(text).includes(expect.message))break;await wait(500)}
    check(label+' shows unsupported message',String(text).includes(expect.message),text)
    const bw=await ev(`!!window.bw`)
    check(label+' does not boot world',bw===false,String(bw))
    if(label==='ps4'){
      const s=await rpc('Page.captureScreenshot',{format:'png'});fs.writeFileSync('tools/shots/console-ps4.png',Buffer.from(s.result.data,'base64'))
    }
    return
  }
  let level=null
  for(let i=0;i<240;i++){level=await ev(`window.bw?window.bw.view.quality.level:null`);if(level)break;if(i%30===29)console.log('   …waiting',label,await ev(`document.getElementById('status')?.textContent||'(no status)'`));await wait(600)}
  check(label+' tier',level===expect.level,`level=${level} expect=${expect.level}`)
  const extra=await ev(`window.bw?({weak:window.bw.view.quality.weakAuto,canvas:document.getElementById('world').width+'x'+document.getElementById('world').height}):null`)
  console.log('   '+label+' extra:',JSON.stringify(extra))
}

const ONLY=process.env.ONLY||''
const run=async(...args)=>{if(!ONLY||ONLY===args[0])await runCase(...args)}
await run('ps4','Mozilla/5.0 (PlayStation 4 12.02) AppleWebKit/605.1.15 (KHTML, like Gecko)','PlayStation4 GPU',{message:'PlayStation 4'})
await run('xboxone','Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox One) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 Edg/120.0','ANGLE (Microsoft, Microsoft Basic Render Driver)',{message:'Xbox One'})
await run('xboxseries','Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox Series X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 Edg/120.0','ANGLE (AMD, Radeon RX 6700 XT, OpenGL ES 3.0)',{level:'performance'})
await run('xboxwarp','Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox Series X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 Edg/120.0','Microsoft Basic Render Driver WARP',{level:'economy'})
await run('ps5','Mozilla/5.0 (PlayStation 5 24.02) AppleWebKit/605.1.15 (KHTML, like Gecko)','PlayStation 5 AMD RDNA2 GPU',{level:'performance'})

try{const ver=await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();const bws=new WebSocket(ver.webSocketDebuggerUrl);await new Promise(r=>{bws.onopen=r;bws.onerror=r});bws.send(JSON.stringify({id:1,method:'Browser.close'}));await wait(500)}catch{}
server.close()
console.log(failed?'CONSOLE-TEST FAILED':'CONSOLE-TEST PASSED')
process.exit(failed?1:0)
