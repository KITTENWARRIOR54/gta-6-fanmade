import {createServer} from 'http'
import {readFile} from 'fs/promises'
import {join,extname,resolve} from 'path'
const root=resolve('tools/shots/dist')
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.json':'application/json','.txt':'text/plain'}
createServer(async(req,res)=>{
  try{
    res.on('error',()=>res.destroy())
    const u=new URL(req.url,'http://x')
    let p=join(root,decodeURIComponent(u.pathname))
    if(!p.startsWith(root)){res.writeHead(403);return res.end()}
    if(!extname(p))p=join(p,'index.html')
    const buf=await readFile(p)
    res.writeHead(200,{'content-type':mime[extname(p)]??'application/octet-stream','cache-control':'no-store'})
    res.end(buf)
  }catch{try{res.writeHead(404);res.end('nope')}catch{res.destroy()}}
}).on('clientError',(_,s)=>s.destroy()).listen(5299,'127.0.0.1',()=>console.log('serving 5299'))
process.on('uncaughtException',e=>console.log('err',e.message))
process.on('unhandledRejection',e=>console.log('rej',e?.message??e))
