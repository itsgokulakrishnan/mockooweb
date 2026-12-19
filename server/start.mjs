import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {api} from './api.mjs'

if(!process.env.DATABASE_URL)throw Error('Missing DATABASE_URL. Pull the Neon environment or use npm run dev:local.')
const service=api(process.env)
const types={onnx:'application/octet-stream',wasm:'application/wasm',mjs:'text/javascript',js:'text/javascript',css:'text/css',html:'text/html',png:'image/png',svg:'image/svg+xml',woff2:'font/woff2'}
async function frontend(req,res){
 const path=req.url.split('?')[0]
 const name=path==='/'?'index.html':path.slice(1)
 const type=types[name.split('.').pop()]
 if(!['GET','HEAD'].includes(req.method)||!type||! /^(assets\/)?[\w.-]+$/.test(name)){
  res.writeHead(404);res.end();return
 }
 try{
  const data=await readFile(new URL('../dist/'+name,import.meta.url))
  res.writeHead(200,{'Content-Type':type,'X-Content-Type-Options':'nosniff'})
  res.end(data)
 }catch{res.writeHead(404);res.end('Missing built asset. Run npm run build.')}
}
const server=createServer((req,res)=>service.middleware(req,res,()=>frontend(req,res)))
const port=Number(process.env.PORT||3100)
server.listen(port,'127.0.0.1',()=>console.log('Mockoo listening on http://127.0.0.1:'+port))
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>server.close(()=>service.close()))
