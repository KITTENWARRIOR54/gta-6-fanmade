// Boot debug v3: spawn Edge about:blank, ATTACH + enable domains first, then
// navigate — so no boot-time console/exception line can slip past the listener.
import {spawn} from 'child_process'
import fs from 'fs'
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const URL='http://localhost:5299/'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const probe=async p=>{try{const r=await fetch('http://127.0.0.1:'+p+'/json/version',{signal:AbortSignal.timeout(1200)});return r.ok}catch{return false}}
let PORT=0,page=null
for(let p=9820;p<9900&&!PORT;p++){
  if(!await probe(p))continue
  try{
    const tl=await (await fetch('http://127.0.0.1:'+p+'/json/list',{signal:AbortSignal.timeout(1500)})).json()
    const t=tl.find(x=>x.type==='page'&&x.url.includes('5299'))
    if(t){PORT=p;page=t;console.log('adopt',p);break}
  }catch{}
}
if(!PORT){
  for(let p=9820;p<9900&&!PORT;p++){
    if(await probe(p))continue
    spawn(edge,['--headless=new','--remote-debugging-port='+p,'--user-data-dir=C:\\Users\\Administrator\\AppData\\Local\\Temp\\bwcdp-dbg3-'+p,'--no-first-run','--disable-gpu-sandbox','--window-size=1280,800','about:blank'],{stdio:'ignore',detached:true})
    for(let i=0;i<40;i++){if(await probe(p))break;await wait(400)}
    if(!await probe(p))continue
    const tl=await (await fetch('http://127.0.0.1:'+p+'/json/list')).json()
    const t=tl.find(x=>x.type==='page'&&x.url==='about:blank')
    if(t){PORT=p;page=t;console.log('spawned',p)}
  }
}
if(!PORT)throw new Error('no edge')
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
let n=0;const pend=new Map();const out=[]
ws.onmessage=e=>{const m=JSON.parse(e.data)
  if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return}
  if(m.method==='Runtime.exceptionThrown')out.push('EX '+JSON.stringify(m.params.exceptionDetails?.exception?.description??m.params.exceptionDetails?.text).slice(0,400))
  if(m.method==='Runtime.consoleAPICalled')out.push('C:'+m.params.type+' '+m.params.args.map(a=>a.value??a.description??a.type).join(' ').slice(0,250))
  if(m.method==='Log.entryAdded')out.push('L:'+m.params.entry.level+' '+(m.params.entry.source??'')+' '+m.params.entry.text.slice(0,250))
}
const rpc=(method,params={})=>new Promise(res=>{const id=++n;pend.set(id,res);ws.send(JSON.stringify({id,method,params}))})
const ev=async expr=>{const r=await rpc('Runtime.evaluate',{expression:'(function(){try{return '+expr+'}catch(e){return "__ERR__"+e.message}})()',awaitPromise:true,returnByValue:true});return r.result?.result?.value}
await rpc('Runtime.enable');await rpc('Log.enable');await rpc('Page.enable')
await rpc('Page.bringToFront').catch(()=>{})
await rpc('Page.navigate',{url:URL})
for(let i=0;i<100;i++){
  const st=await ev(`({vis:document.visibilityState,rs:document.readyState,res:performance.getEntriesByType('resource').length,failed:performance.getEntriesByType('resource').filter(e=>e.transferSize===0&&e.responseEnd>0).map(e=>e.name.split('/').pop()).slice(0,4),bw:!!(window.bw&&window.bw.game)})`)
  if(i%5===0||st?.bw)console.log(i,JSON.stringify(st))
  if(st?.bw===true){console.log('BOOTED at '+i);break}
  await wait(2000)
}
console.log('--- log lines ('+out.length+') ---')
console.log(out.slice(0,40).join('\n'))
await rpc('Browser.close').catch(()=>{})
process.exit(0)
