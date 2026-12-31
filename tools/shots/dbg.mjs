// Boot debug: launch headless Edge on a VERIFIED-FREE port (the concurrent
// session steals common debug ports), game URL as the FIRST tab, and report
// visibility/readyState/resource loads/console errors until window.bw.
import {spawn} from 'child_process'
import fs from 'fs'
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const URL='http://localhost:5299/'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const probe=async p=>{try{const r=await fetch('http://127.0.0.1:'+p+'/json/version',{signal:AbortSignal.timeout(1200)});return r.ok}catch{return false}}
const dir='C:\\Users\\Administrator\\AppData\\Local\\Temp\\bwcdp-dbg2'
fs.rmSync(dir,{recursive:true,force:true})
let PORT=0
for(let p=9820;p<9900&&!PORT;p++){
  if(await probe(p))continue
  spawn(edge,['--headless=new','--remote-debugging-port='+p,'--user-data-dir='+dir,'--no-first-run','--disable-gpu-sandbox','--window-size=1280,800',URL],{stdio:'ignore',detached:true})
  for(let i=0;i<40;i++){if(await probe(p))break;await wait(400)}
  if(!await probe(p))continue
  const tabs=await (await fetch('http://127.0.0.1:'+p+'/json/list')).json()
  if(tabs.some(t=>t.url.includes('5299')))PORT=p
  else{console.log('port',p,'served by another browser; restarting my instance on a fresh profile');fs.rmSync(dir,{recursive:true,force:true})}
}
if(!PORT)throw new Error('no free port that served my tab')
console.log('my edge on',PORT)
const tabs=await (await fetch('http://127.0.0.1:'+PORT+'/json/list')).json()
const page=tabs.find(t=>t.type==='page'&&t.url.includes('5299'))
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
let n=0;const pend=new Map();const out=[]
ws.onmessage=e=>{const m=JSON.parse(e.data)
  if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return}
  if(m.method==='Runtime.exceptionThrown')out.push('EX '+JSON.stringify(m.params.exceptionDetails?.exception?.description??m.params.exceptionDetails?.text).slice(0,300))
  if(m.method==='Runtime.consoleAPICalled')out.push('C'+m.params.type+' '+m.params.args.map(a=>a.value??a.description??a.type).join(' ').slice(0,200))
  if(m.method==='Log.entryAdded')out.push('LOG '+m.params.entry.level+' '+m.params.entry.text.slice(0,200))
}
const rpc=(method,params={})=>new Promise(res=>{const id=++n;pend.set(id,res);ws.send(JSON.stringify({id,method,params}))})
const ev=async expr=>{const r=await rpc('Runtime.evaluate',{expression:'(function(){try{return '+expr+'}catch(e){return "__ERR__"+e.message}})()',awaitPromise:true,returnByValue:true});return r.result?.result?.value}
await rpc('Runtime.enable');await rpc('Log.enable')
await rpc('Page.bringToFront').catch(e=>out.push('front fail '+e))
for(let i=0;i<120;i++){
  const st=await ev(`({vis:document.visibilityState,rs:document.readyState,res:performance.getEntriesByType('resource').length,bw:!!(window.bw&&window.bw.game)})`)
  if(i%10===0||st?.bw)console.log(i,JSON.stringify(st))
  if(st?.bw===true){console.log('BOOTED at '+i);break}
  await wait(2000)
}
console.log('--- first 25 log lines ---');console.log(out.slice(0,25).join('\n'))
await rpc('Browser.close').catch(()=>{})
process.exit(0)
