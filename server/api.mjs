import {resolve} from 'node:path'
import {connect} from './db.mjs'
import {list,write,file,overview} from './store.mjs'
const local='00000000-0000-4000-8000-000000000001'
export function api(env,dev=false){
 const dir=resolve(env.MOCKOO_DATA||'.mockoo')
 const hosted=!!env.SUPABASE_URL
 let pending
 async function init(){
 if(!dev&&!hosted)throw Error('Configure Supabase for production')
 if(hosted&&(!env.DATABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY))throw Error('Incomplete Supabase configuration')
 const cloud=hosted?(await import('@supabase/supabase-js')).createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}}):null
 const db=await connect({url:hosted?env.DATABASE_URL:null,dir})
 return {cloud,db}
 }
 async function middleware(req,res,next){
 if(!req.url.startsWith('/api/data/'))return next()
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Content-Type','application/json')
 res.setHeader('X-Content-Type-Options','nosniff')
 try{
 const path=req.url.slice(10)
 if(!hosted&&(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||!/^((127\.0\.0\.1|localhost)(:\d+)?)$/.test(req.headers.host)))throw Error('Local access only')
 if(req.method!=='POST'||req.headers['x-mockoo-request']!=='database'||(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host))throw Error('Invalid request origin')
 const {cloud,db}=await(pending??=init())
 let user=local,email
 if(cloud){
 const token=req.headers.authorization?.replace(/^Bearer /,'')
 if(!token)throw Error('Sign in required')
 const {data,error}=await cloud.auth.getUser(token)
 if(error||!data.user?.email_confirmed_at)throw Error('Sign in required')
 user=data.user.id;email=data.user.email
 }
 const chunks=[];let size=0
 for await(const chunk of req){size+=chunk.length;if(size>(path==='upload'?100:16)*1024*1024)throw Error('Request too large');chunks.push(chunk)}
 const bytes=Buffer.concat(chunks)
 const body=path==='upload'?{}:JSON.parse(bytes.toString())
 if(path==='download'&&!body.id)throw Error('Missing file reference')
 const response=await db.run(user,req.headers['x-workspace'],async(q,w,role)=>{
 switch(path){
 case 'init':return {id:w,role,user,email,hosted,workspaces:await q('select id,name from workspaces')}
 case 'overview':return overview(q,w,body)
 case 'list':return list(q,w,body)
 case 'write':await write(q,w,role,body.changes);return {ok:true}
 case 'upload':case 'download':return file(q,w,role,path==='download'?body.id:null,bytes,req.headers['content-type']||'application/octet-stream',dir,cloud)
 default:throw Error('Unknown request')
 }
 })
 if(path==='download'){res.setHeader('Content-Type',response.type);res.setHeader('Content-Disposition','attachment');res.end(response.bytes)}
 else res.end(JSON.stringify(response))
 }catch(e){
 res.statusCode=400
 const message=e.code==='23505'?'A record with this name or file already exists.':e.code==='23503'?'Missing linked record. Refresh the workspace.':e.code?'Database operation failed ('+e.code+')':e.message
 res.end(JSON.stringify({error:message}))
 }
 }
 return {middleware,close:async()=>{if(pending)await (await pending).db.close()}}
}
